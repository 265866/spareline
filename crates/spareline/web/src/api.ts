import { createPollCache, usePoll } from "pergola";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DeviceEventView } from "./api-types";
import { BadAnswer, type Shape } from "./shape";
import { deviceEvent } from "./shapes";

export type {
	ApiKeyView,
	AttachmentView,
	DeviceEventView,
	MessagePageView,
	MessageView,
	NumberView,
	PhoneView,
	StatusView,
} from "./api-types";

// Window events re-dispatched from the one EventSource (useDeviceEvents).
export const MESSAGE_EVENT = "message-event";
export const STREAM_OPEN_EVENT = "stream-open";
// Something changed on the server, so every read on screen is out of date.
const CHANGED_EVENT = "device-event";
// A request was refused for want of a session (see useSession).
export const SIGNED_OUT_EVENT = "signed-out";

export class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

export const errorText = (reason: unknown): string =>
	reason instanceof Error ? reason.message : String(reason);

type Init = { method?: string; body?: unknown; signal?: AbortSignal };

export async function request(
	path: string,
	{ method = "GET", body, signal }: Init = {},
): Promise<Response> {
	try {
		return await fetch(`/api/v1${path}`, {
			method,
			signal,
			headers: body === undefined ? {} : { "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	} catch (reason) {
		if (signal?.aborted) throw reason;
		throw new ApiError(0, "The server cannot be reached.");
	}
}

export function readJson(response: Response): Promise<unknown> {
	return response.json().catch(() => {
		throw new BadAnswer("The server sent an answer this page cannot read.");
	});
}

// What the server answers, once it holds what the page needs.
export async function api<T>(
	path: string,
	shape: Shape<T>,
	init: Init = {},
): Promise<T> {
	const response = await request(path, init);
	if (!response.ok) {
		if (response.status === 401 && path !== "/auth/login")
			window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
		const text = await response.text();
		let message = text;
		try {
			message = (JSON.parse(text) as { error?: string }).error ?? text;
		} catch {
			// Not JSON; keep the text.
		}
		throw new ApiError(response.status, message || response.statusText);
	}
	return shape(await readJson(response), "");
}

// Asks for a change. An answer that does not confirm it is a failure that
// may still have changed something, so the page says that and reads again.
export async function send<T>(
	path: string,
	shape: Shape<T>,
	init: Init & { method: string },
): Promise<T> {
	try {
		return await api(path, shape, init);
	} catch (reason) {
		if (!(reason instanceof BadAnswer)) throw reason;
		readAgain();
		throw new Error(
			"The server's answer does not say whether it worked. It may have changed something.",
		);
	}
}

// Every answer read so far, by its path. In memory only.
export const cache = createPollCache();

export type Resource<T> = {
	data: T | undefined;
	error: string | null;
	// The status of the failed answer: 404, or 0 for a server out of reach.
	errorStatus: number | null;
	reload: () => void;
};

// What a hidden tab was told and did not read.
let missed = false;

// Has every read on screen start anew. In a hidden tab, once it shows.
export function readAgain(): void {
	if (document.hidden) missed = true;
	else window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function watchVisibility(): () => void {
	const onChange = () => {
		if (document.hidden || !missed) return;
		missed = false;
		window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: "shown" }));
	};
	document.addEventListener("visibilitychange", onChange);
	return () => document.removeEventListener("visibilitychange", onChange);
}

// A poll reads by itself when its tab shows again, unless it read this
// recently.
const RECENT_MS = 10_000;

type Shown = { data: unknown; set: (data: unknown) => void };
const onScreen = new Map<string, Shown>();

// Puts what a write answered into a read, by its path, so no older answer
// replaces it. A read that is not on screen starts anew when it next is.
export function confirmed<T>(path: string, change: (data: T) => T): void {
	const shown = onScreen.get(path);
	if (shown?.data === undefined) {
		void cache.invalidate(path).catch(() => {});
		return;
	}
	shown.data = change(shown.data as T);
	shown.set(shown.data);
}

// Fetches `path`, refetches `every` so many milliseconds while the tab
// shows, and whenever a device event or a text arrives (see useDeviceEvents).
export function useResource<T>(
	path: string,
	shape: Shape<T>,
	every = 15_000,
): Resource<T> {
	const poll = usePoll<T>({
		key: path,
		read: ({ signal }) => api(path, shape, { signal }),
		every,
		cache,
	});
	const { data, set, reload } = poll;
	const checkedAt = useRef(poll.checkedAt);
	useLayoutEffect(() => {
		checkedAt.current = poll.checkedAt;
	}, [poll.checkedAt]);
	useLayoutEffect(() => {
		const shown: Shown = { data, set: set as Shown["set"] };
		onScreen.set(path, shown);
		return () => {
			if (onScreen.get(path) === shown) onScreen.delete(path);
		};
	}, [path, data, set]);
	useEffect(() => {
		const onChange = (event: Event) => {
			const justShown = event instanceof CustomEvent;
			const age = Date.now() - (checkedAt.current ?? 0);
			if (justShown && age >= RECENT_MS) return;
			reload().catch(() => {});
		};
		window.addEventListener(CHANGED_EVENT, onChange);
		return () => window.removeEventListener(CHANGED_EVENT, onChange);
	}, [reload]);
	return {
		data,
		error: poll.error && errorText(poll.error),
		errorStatus: poll.error instanceof ApiError ? poll.error.status : null,
		reload: () => void reload().catch(() => {}),
	};
}

// The event's data, or nothing when the page cannot read it.
function parsed<T>(event: Event, shape: Shape<T>): T | null {
	try {
		return shape(JSON.parse((event as MessageEvent<string>).data), "");
	} catch {
		return null;
	}
}

// One EventSource for the whole page, carrying device events and texts. A
// burst of either makes every useResource refetch once; each text also sends
// a MESSAGE_EVENT, and STREAM_OPEN_EVENT tells message lists to catch up
// after a reconnect.
export function useDeviceEvents(): {
	// False once the stream stopped, and not while it first opens.
	connected: boolean;
	recent: DeviceEventView[];
} {
	const [connected, setConnected] = useState(true);
	const [recent, setRecent] = useState<DeviceEventView[]>([]);
	useEffect(() => {
		// The stream starts with the newest 20 device events and new texts; on
		// reconnect the browser sends Last-Event-ID ("<deviceEventId>:<seq>")
		// and the server resumes both after it.
		const source = new EventSource(
			"/api/v1/events?types=device,message&latest=20",
		);
		let refetch: ReturnType<typeof setTimeout> | undefined;
		// One refetch for a burst of events, such as the replay.
		const refetchSoon = () => {
			clearTimeout(refetch);
			refetch = setTimeout(readAgain, 100);
		};
		source.onopen = () => {
			setConnected(true);
			window.dispatchEvent(new Event(STREAM_OPEN_EVENT));
		};
		source.onerror = () => setConnected(false);
		source.addEventListener("device", (message) => {
			const event = parsed(message, deviceEvent);
			if (event) setRecent((events) => [event, ...events].slice(0, 20));
			refetchSoon();
		});
		source.addEventListener("message", () => {
			window.dispatchEvent(new Event(MESSAGE_EVENT));
			refetchSoon();
		});
		const unwatch = watchVisibility();
		return () => {
			unwatch();
			clearTimeout(refetch);
			source.close();
		};
	}, []);
	return { connected, recent };
}
