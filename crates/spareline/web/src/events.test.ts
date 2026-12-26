import { expect, test } from "bun:test";
import type { DeviceEventView } from "./api-types";
import { EventStream, type Source, withEvent } from "./events";

class FakeSource implements Source {
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	closed = false;
	private listeners = new Map<string, (event: MessageEvent<string>) => void>();
	constructor(readonly path: string) {}
	addEventListener(
		type: string,
		listener: (event: MessageEvent<string>) => void,
	) {
		this.listeners.set(type, listener);
	}
	close() {
		this.closed = true;
	}
	tell(type: "device" | "message", lastEventId: string) {
		this.listeners.get(type)?.({
			data: "{}",
			lastEventId,
		} as MessageEvent<string>);
	}
}

// A stream on sources, waits and a clock the test holds.
function start() {
	const sources: FakeSource[] = [];
	const waits: { run: () => void; ms: number; cancelled: boolean }[] = [];
	const said: string[] = [];
	const clock = { now: 0 };
	const stream = new EventStream(
		{
			onOpen: () => said.push("open"),
			onDown: () => said.push("down"),
			onDevice: () => said.push("device"),
			onText: () => said.push("text"),
		},
		{
			open: (path) => {
				const source = new FakeSource(path);
				sources.push(source);
				return source;
			},
			schedule: (run, ms) => {
				const wait = { run, ms, cancelled: false };
				waits.push(wait);
				return () => {
					wait.cancelled = true;
				};
			},
			now: () => clock.now,
		},
	);
	const last = () => sources.at(-1) as FakeSource;
	// The waits before a next try, and the limits for one to open.
	const isLimit = ({ ms }: { ms: number }) => ms === 15_000;
	const limits = () => waits.filter(isLimit);
	return {
		stream,
		sources,
		limits,
		get waits() {
			return waits.filter((wait) => !isLimit(wait));
		},
		said,
		clock,
		last,
	};
}

test("a stream that fails is opened again after a wait that grows to 30 s", () => {
	const stand = start();
	const { last } = stand;
	for (let turn = 0; turn < 7; turn += 1) {
		last().onerror?.();
		stand.waits.at(-1)?.run();
	}
	expect(stand.waits.map(({ ms }) => ms)).toEqual([
		1000, 2000, 4000, 8000, 16_000, 30_000, 30_000,
	]);
});

test("a stream goes on after the last event it was given", () => {
	const stand = start();
	const { sources, said, last } = stand;
	expect(last().path).toEndWith("&latest=20");
	last().onopen?.();
	last().tell("device", "41:7");
	last().tell("message", "41:8");
	last().onerror?.();
	stand.waits.at(-1)?.run();
	expect(sources[0]?.closed).toBe(true);
	expect(last().path).toEndWith("&after=41%3A8");
	last().onopen?.();
	expect(said).toEqual(["open", "device", "text", "down", "open"]);
});

test("a tab that shows again opens at once, and only a stream that is down", () => {
	const stand = start();
	const { stream, sources, last } = stand;
	last().onerror?.();
	stream.hurry();
	expect(sources).toHaveLength(2);
	expect(stand.waits[0]?.cancelled).toBe(true);
	last().onopen?.();
	stream.hurry();
	expect(sources).toHaveLength(2);
	// Another network may have left it dead without a word.
	stream.renew();
	expect(sources).toHaveLength(3);
});

test("a stream that worked for a while starts with a short wait again", () => {
	const stand = start();
	const { clock, last } = stand;
	last().onerror?.();
	stand.waits.at(-1)?.run();
	last().onopen?.();
	clock.now = 60_000;
	last().onerror?.();
	expect(stand.waits.map(({ ms }) => ms)).toEqual([1000, 1000]);
});

test("what an old source still says is ignored, and a stopped stream stays shut", () => {
	const stand = start();
	const { stream, sources, said, last } = stand;
	const [old] = sources;
	old?.onerror?.();
	stand.waits.at(-1)?.run();
	old?.onopen?.();
	old?.tell("message", "1:1");
	expect(said).toEqual(["down"]);
	stream.stop();
	last().onerror?.();
	stream.hurry();
	expect(sources).toHaveLength(2);
});

test("an event told twice is listed once, and the newest come first", () => {
	const event = (id: number) => ({ id }) as DeviceEventView;
	const list = [event(5), event(3)];
	expect(withEvent(list, event(5))).toBe(list);
	expect(withEvent(list, event(4)).map(({ id }) => id)).toEqual([5, 4, 3]);
});

test("a stream that says nothing is given up after 15 s, and one that opened is not", () => {
	const stand = start();
	const { sources, said, limits, last } = stand;
	expect(limits()).toHaveLength(1);
	limits()[0]?.run();
	expect(sources[0]?.closed).toBe(true);
	expect(said).toEqual(["down"]);
	stand.waits.at(-1)?.run();
	expect(sources).toHaveLength(2);
	last().onopen?.();
	expect(limits()[1]?.cancelled).toBe(true);
	stand.stream.stop();
	const stopped = start();
	stopped.stream.stop();
	expect(stopped.limits()[0]?.cancelled).toBe(true);
});
