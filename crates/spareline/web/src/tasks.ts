import { toast } from "pergola";
import { errorText } from "./api";
import { createStore } from "./store";

// Something asked of the server. It is kept by what it is about, above the
// pages, so leaving one neither sends it twice nor hides how it ended.
export type Task = { running: boolean; error: string | null };

const IDLE: Task = { running: false, error: null };
const tasks = createStore<ReadonlyMap<string, Task>>(new Map());
// Counts sign-outs, so what one account asked for never reaches the next.
let account = 0;

function put(key: string, task: Task | null): void {
	const next = new Map(tasks.get());
	if (task) next.set(key, task);
	else next.delete(key);
	tasks.set(next);
}

export const taskOf = (key: string): Task => tasks.get().get(key) ?? IDLE;
export const useTask = (key: string): Task => tasks.use().get(key) ?? IDLE;
export const isRunning = (key: string): boolean => taskOf(key).running;

// Forgets why the last try failed.
export function dismissTask(key: string): void {
	if (!isRunning(key)) put(key, null);
}

export function forgetTasks(): void {
	account += 1;
	tasks.set(new Map());
}

// Does `work`, unless it is still under way. A failure shows where it was
// asked for while that is on screen, and in a toast otherwise.
export async function runTask<T>(
	key: string,
	{
		work,
		done,
		failed,
		isSeen,
	}: {
		work: () => Promise<T>;
		done?: (answer: T) => void;
		// The toast's title: "Could not check DEMO1".
		failed: string;
		isSeen: () => boolean;
	},
): Promise<void> {
	if (isRunning(key)) return;
	const mine = account;
	put(key, { running: true, error: null });
	try {
		const answer = await work();
		if (mine !== account) return;
		put(key, null);
		done?.(answer);
	} catch (reason) {
		if (mine !== account) return;
		const error = errorText(reason);
		if (isSeen()) {
			put(key, { running: false, error });
			return;
		}
		put(key, null);
		toast({ tone: "danger", about: key, title: failed, detail: error });
	}
}

const turns = new Map<string, Promise<unknown>>();

// Starts `work` once what was asked for the same thing before has ended, so
// two writes to it never cross.
export function inTurn<T>(thing: string, work: () => Promise<T>): Promise<T> {
	const mine = (turns.get(thing) ?? Promise.resolve()).then(work, work);
	turns.set(thing, mine);
	const forget = () => {
		if (turns.get(thing) === mine) turns.delete(thing);
	};
	mine.then(forget, forget);
	return mine;
}
