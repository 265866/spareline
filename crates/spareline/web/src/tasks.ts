import { toast } from "pergola";
import {
	mustCount,
	onForget,
	SessionOver,
	thisPerson,
	thisTurn,
} from "./account";
import { errorText, Unclear } from "./api";
import { createStore } from "./store";

// Something asked of the server. It is kept by what it is about, above the
// pages, so leaving one neither sends it twice nor hides how it ended.
export type Task = {
	// Under way, or its outcome is being found out. None that repeats it starts.
	running: boolean;
	// Nobody knows what came of it. While it runs, the page finds out itself.
	// Afterwards somebody has to look, and it starts again once they did.
	unclear: string | null;
	error: string | null;
};

const IDLE: Task = { running: false, unclear: null, error: null };
const tasks = createStore<ReadonlyMap<string, Task>>(new Map());
onForget(() => tasks.set(new Map()));

function put(key: string, task: Partial<Task> | null): void {
	const next = new Map(tasks.get());
	if (task) next.set(key, { ...IDLE, ...task });
	else next.delete(key);
	tasks.set(next);
}

export const taskOf = (key: string): Task => tasks.get().get(key) ?? IDLE;
export const useTask = (key: string): Task => tasks.use().get(key) ?? IDLE;
export const isRunning = (key: string): boolean => taskOf(key).running;
// Whether something is under way whose outcome a sign-out would hide.
export const isAnyOpen = (): boolean =>
	[...tasks.get().values()].some((task) => task.running || task.unclear);

// Forgets how the last try ended, which somebody has read.
export function dismissTask(key: string): void {
	if (!isRunning(key)) put(key, null);
}

const FIRST_CHECK_MS = 1_000;
const MAX_CHECK_MS = 15_000;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// What came of a write cannot be found out any more, so somebody has to look.
export class Unknown extends Error {}

export type Work<T> = {
	// Gets the turn it was asked in, which every write has to name.
	work: (turn: number) => Promise<T>;
	// Finds out what came of a write whose answer was unclear, from a read that
	// begins now: what `work` would have answered, or null when nothing was
	// changed. It throws while it cannot tell, and Unknown once it never will.
	// Without it, somebody has to look.
	settle?: () => Promise<T | null>;
	// What it changes. Tasks for the same thing go one after another, each
	// once the outcome of the one before is known.
	thing?: string;
	done?: (answer: T) => void;
	// The toast's title: "Could not check DEMO1".
	failed: string;
	// Whether the place that shows this task is on screen.
	isSeen: () => boolean;
};

// Does `work`, unless it is still under way or its last outcome is unclear.
// A failure shows where it was asked for while that is on screen, and in a
// toast otherwise.
export async function runTask<T>(
	key: string,
	{ work, settle, thing, done, failed, isSeen }: Work<T>,
): Promise<void> {
	const before = taskOf(key);
	if (before.running || before.unclear) return;
	const [person, turn] = [thisPerson(), thisTurn()];
	const isTheirs = () => person === thisPerson();
	put(key, { running: true });

	const findOut = async (message: string): Promise<T> => {
		if (!settle)
			throw new Unknown(`${message} It may have been done all the same.`);
		if (isTheirs())
			put(key, {
				running: true,
				unclear: `${message} Finding out whether it was done.`,
			});
		for (let wait = FIRST_CHECK_MS; ; wait = Math.min(MAX_CHECK_MS, wait * 2)) {
			if (!isTheirs()) throw new SessionOver("The session ended.");
			const answer = await settle().catch((reason: unknown) => {
				if (reason instanceof Unknown) throw reason;
				return undefined;
			});
			if (answer === null) throw new Error(`${message} It was not done.`);
			if (answer !== undefined) return answer;
			await pause(wait);
		}
	};
	const perform = () => {
		mustCount(turn);
		return work(turn).catch((reason: unknown) => {
			if (!(reason instanceof Unclear)) throw reason;
			return findOut(reason.message);
		});
	};

	try {
		const answer = await (thing === undefined
			? perform()
			: inTurn(thing, perform));
		if (!isTheirs()) return;
		put(key, null);
		done?.(answer);
	} catch (reason) {
		if (!isTheirs()) return;
		const told = errorText(reason);
		const isUnknown = reason instanceof Unknown;
		if (isUnknown) put(key, { unclear: told });
		else put(key, isSeen() ? { error: told } : null);
		if (!isSeen())
			toast({ tone: "danger", about: key, title: failed, detail: told });
	}
}

const turns = new Map<string, Promise<unknown>>();

// Starts `work` once what was asked for the same thing before has ended.
export function inTurn<T>(thing: string, work: () => Promise<T>): Promise<T> {
	const mine = (turns.get(thing) ?? Promise.resolve()).then(work, work);
	turns.set(thing, mine);
	const forget = () => {
		if (turns.get(thing) === mine) turns.delete(thing);
	};
	mine.then(forget, forget);
	return mine;
}
