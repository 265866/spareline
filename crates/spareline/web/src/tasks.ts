import { toast } from "pergola";
import { onForget, SessionOver, thisPerson, thisSession } from "./account";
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

export type Work<T> = {
	work: () => Promise<T>;
	// Finds out what came of a write whose answer was unclear, from a read that
	// begins now: what `work` would have answered, or null when nothing was
	// changed. It throws while it cannot tell. Without it, somebody has to look.
	settle?: () => Promise<T | null>;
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
	{ work, settle, done, failed, isSeen }: Work<T>,
): Promise<void> {
	const before = taskOf(key);
	if (before.running || before.unclear) return;
	const person = thisPerson();
	const isTheirs = () => person === thisPerson();
	put(key, { running: true });
	const end = (task: Partial<Task> | null, told: string | null) => {
		const stays = task?.unclear != null;
		put(key, stays || (task && isSeen()) ? task : null);
		if (told !== null && !isSeen())
			toast({ tone: "danger", about: key, title: failed, detail: told });
	};
	const finish = (answer: T) => {
		put(key, null);
		done?.(answer);
	};
	try {
		const answer = await work();
		if (isTheirs()) finish(answer);
		return;
	} catch (reason) {
		if (!isTheirs()) return;
		if (!(reason instanceof Unclear)) {
			const error = errorText(reason);
			end({ error }, error);
			return;
		}
		const { message } = reason;
		if (!settle) {
			const unclear = `${message} It may have been done all the same.`;
			end({ unclear }, unclear);
			return;
		}
		put(key, {
			running: true,
			unclear: `${message} Finding out whether it was done.`,
		});
		for (let wait = FIRST_CHECK_MS; ; wait = Math.min(MAX_CHECK_MS, wait * 2)) {
			const answer = await settle().catch(() => undefined);
			if (!isTheirs()) return;
			if (answer === undefined) {
				await pause(wait);
				if (!isTheirs()) return;
				continue;
			}
			if (answer !== null) finish(answer);
			else {
				const error = `${message} It was not done.`;
				end({ error }, error);
			}
			return;
		}
	}
}

const turns = new Map<string, Promise<unknown>>();

// Starts `work` once what was asked for the same thing before has ended, so
// two writes to it never cross. Work still waiting when its session ends is
// never sent.
export function inTurn<T>(thing: string, work: () => Promise<T>): Promise<T> {
	const session = thisSession();
	const start = () => {
		if (session !== thisSession())
			throw new SessionOver("The session ended before this was sent.");
		return work();
	};
	const mine = (turns.get(thing) ?? Promise.resolve()).then(start, start);
	turns.set(thing, mine);
	const forget = () => {
		if (turns.get(thing) === mine) turns.delete(thing);
	};
	mine.then(forget, forget);
	return mine;
}
