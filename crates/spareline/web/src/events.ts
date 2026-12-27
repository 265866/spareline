import { useEffect, useState } from "react";
import { readAgain, readMissed, recheckSession } from "./api";
import type { DeviceEventView } from "./api-types";
import type { Shape } from "./shape";
import { deviceEvent } from "./shapes";

// Window events re-dispatched from the one event stream.
export const MESSAGE_EVENT = "message-event";
export const STREAM_OPEN_EVENT = "stream-open";

const PATH = "/api/v1/events?types=device,message";
// How many device events the first stream starts with, and the page keeps.
const LATEST = 20;
const FIRST_WAIT_MS = 1_000;
const MAX_WAIT_MS = 30_000;
// How long a stream may take to open. A stalled one says nothing at all.
const OPEN_LIMIT_MS = 15_000;
// A stream that was open this long works, so the next wait is short again.
const STEADY_MS = 10_000;

// The part of an EventSource the stream uses.
export type Source = {
	onopen: (() => void) | null;
	onerror: (() => void) | null;
	addEventListener(
		type: "device" | "message",
		listener: (event: MessageEvent<string>) => void,
	): void;
	close(): void;
};

export type StreamDeps = {
	open: (path: string) => Source;
	schedule: (run: () => void, ms: number) => () => void;
	now: () => number;
};

const browserDeps: StreamDeps = {
	open: (path) => new EventSource(path) as unknown as Source,
	schedule: (run, ms) => {
		const timer = setTimeout(run, ms);
		return () => clearTimeout(timer);
	},
	now: () => performance.now(),
};

export type StreamHandlers = {
	onOpen: () => void;
	// The stream stopped, or did not open. It is on its way back.
	onDown: () => void;
	onDevice: (data: string) => void;
	onText: () => void;
};

// One event stream that always comes back. The browser gives up after an
// answer such as a proxy's 502, so this opens the next stream itself, after
// a wait that grows, from the last event it was given.
export class EventStream {
	private source: Source | null = null;
	private cancelWait = () => {};
	private cancelLimit = () => {};
	private wait = FIRST_WAIT_MS;
	private openedAt: number | null = null;
	private last = "";
	private stopped = false;

	constructor(
		private readonly handlers: StreamHandlers,
		private readonly deps: StreamDeps = browserDeps,
	) {
		this.open();
	}

	stop(): void {
		this.stopped = true;
		this.drop();
	}

	// The tab shows or the network is back: no more waiting.
	hurry(): void {
		if (!this.stopped && this.openedAt === null) this.open();
	}

	// The network changed, so a stream that looks open may be dead.
	renew(): void {
		if (!this.stopped) this.open();
	}

	private drop(): void {
		this.cancelWait();
		this.cancelLimit();
		this.source?.close();
		this.source = null;
	}

	private open(): void {
		this.drop();
		this.openedAt = null;
		const from = this.last
			? `&after=${encodeURIComponent(this.last)}`
			: `&latest=${LATEST}`;
		const source = this.deps.open(PATH + from);
		this.source = source;
		this.cancelLimit = this.deps.schedule(() => this.reopen(), OPEN_LIMIT_MS);
		const heard = (event: MessageEvent<string>) => {
			if (event.lastEventId) this.last = event.lastEventId;
		};
		source.onopen = () => {
			if (this.source !== source) return;
			this.cancelLimit();
			this.openedAt = this.deps.now();
			this.handlers.onOpen();
		};
		source.onerror = () => {
			if (this.source === source) this.reopen();
		};
		source.addEventListener("device", (event) => {
			if (this.source !== source) return;
			heard(event);
			this.handlers.onDevice(event.data);
		});
		source.addEventListener("message", (event) => {
			if (this.source !== source) return;
			heard(event);
			this.handlers.onText();
		});
	}

	private reopen(): void {
		if (this.openedAt !== null && this.deps.now() - this.openedAt >= STEADY_MS)
			this.wait = FIRST_WAIT_MS;
		this.drop();
		this.openedAt = null;
		this.handlers.onDown();
		this.cancelWait = this.deps.schedule(() => this.open(), this.wait);
		this.wait = Math.min(MAX_WAIT_MS, this.wait * 2);
	}
}

// Puts an event into the newest ones. A stream that came back may tell it
// a second time.
export function withEvent(
	events: DeviceEventView[],
	event: DeviceEventView,
): DeviceEventView[] {
	if (events.some(({ id }) => id === event.id)) return events;
	return [event, ...events].sort((a, b) => b.id - a.id).slice(0, LATEST);
}

function parsed<T>(data: string, shape: Shape<T>): T | null {
	try {
		return shape(JSON.parse(data), "");
	} catch {
		return null;
	}
}

// How long the first stream may take to open before the page says that live
// updates are not there.
const PATIENCE_MS = 3_000;

// The one stream of the page, carrying device events and texts. A burst of
// either makes every useResource refetch once; each text also sends a
// MESSAGE_EVENT, and STREAM_OPEN_EVENT tells message lists to catch up.
export function useDeviceEvents(): {
	// Whether to say that live updates are paused.
	isPaused: boolean;
	recent: DeviceEventView[];
} {
	const [isPaused, setPaused] = useState(false);
	const [recent, setRecent] = useState<DeviceEventView[]>([]);
	useEffect(() => {
		let refetch: ReturnType<typeof setTimeout> | undefined;
		// One refetch for a burst of events, such as the replay.
		const refetchSoon = () => {
			clearTimeout(refetch);
			refetch = setTimeout(readAgain, 100);
		};
		const patience = setTimeout(() => setPaused(true), PATIENCE_MS);
		let isFirst = true;
		const stream = new EventStream({
			onOpen: () => {
				clearTimeout(patience);
				setPaused(false);
				window.dispatchEvent(new Event(STREAM_OPEN_EVENT));
				if (!isFirst) refetchSoon();
				isFirst = false;
			},
			onDown: () => {
				clearTimeout(patience);
				setPaused(true);
				isFirst = false;
				// The stream does not say why, and a session that ended is one reason.
				recheckSession();
			},
			onDevice: (data) => {
				const event = parsed(data, deviceEvent);
				if (event) setRecent((events) => withEvent(events, event));
				refetchSoon();
			},
			onText: () => {
				window.dispatchEvent(new Event(MESSAGE_EVENT));
				refetchSoon();
			},
		});
		const onVisible = () => {
			if (document.hidden) return;
			stream.hurry();
			readMissed();
		};
		const onOnline = () => stream.renew();
		document.addEventListener("visibilitychange", onVisible);
		window.addEventListener("online", onOnline);
		return () => {
			document.removeEventListener("visibilitychange", onVisible);
			window.removeEventListener("online", onOnline);
			clearTimeout(patience);
			clearTimeout(refetch);
			stream.stop();
		};
	}, []);
	return { isPaused, recent };
}
