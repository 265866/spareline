import { onForget, personName, thisTurn } from "./account";
import { type ApiKeyView, api, confirmed, send, Unclear } from "./api";
import * as shapes from "./shapes";
import { createStore } from "./store";
import { dismissTask, runTask, type Work } from "./tasks";

export type Scope = "read" | "full";
export type Keys = { keys: ApiKeyView[] };
export type NewKey = { key: string; apiKey: ApiKeyView };

export const KEYS = "/api-keys";
export const CREATE = "create-key";

const readKeys = () => api<Keys>(KEYS, shapes.apiKeys);
const show = (keys: Keys) => confirmed<Keys>(KEYS, () => keys);

// Keys that were just made, with their values, until the page that shows
// them is left. The server never tells a value again.
export const newKeys = createStore<readonly NewKey[]>([]);
// What may have come of a creation whose answer did not say.
export type LostKey = { name: string; found: ApiKeyView[] };
export const lostKey = createStore<LostKey | null>(null);
onForget(() => {
	newKeys.set([]);
	lostKey.set(null);
});

export type KeyRequest = { name: string; scope: Scope };

// Whether an answer is about the key that was asked for, and a new one.
export function isAsked(
	{ key, apiKey }: NewKey,
	{ name, scope }: KeyRequest,
	known: ReadonlySet<number>,
	user: string | null,
): boolean {
	return (
		apiKey.name === name.trim() &&
		apiKey.scope === scope &&
		apiKey.user === user &&
		apiKey.revokedAt === null &&
		!known.has(apiKey.id) &&
		apiKey.prefix !== "" &&
		key.length > apiKey.prefix.length &&
		key.startsWith(apiKey.prefix)
	);
}

// Makes a key once. While nobody knows whether one was made, no other is.
export function createKey(
	asked: KeyRequest,
	{ done, isSeen }: Pick<Work<NewKey>, "done" | "isSeen">,
): Promise<void> {
	if (lostKey.get()) return Promise.resolve();
	let known: ReadonlySet<number> = new Set();
	const create = async (turn: number): Promise<NewKey> => {
		// Afterwards only a key that was not there before can be the new one.
		known = new Set((await readKeys()).keys.map(({ id }) => id));
		return send(
			KEYS,
			shapes.newApiKey,
			(answer): answer is NewKey => isAsked(answer, asked, known, personName()),
			{ method: "POST", body: asked, turn },
		);
	};
	return runTask<NewKey | LostKey>(CREATE, {
		work: create,
		settle: async () => {
			const keys = await readKeys();
			show(keys);
			return {
				name: asked.name.trim(),
				found: keys.keys.filter(({ id }) => !known.has(id)),
			};
		},
		failed: "Could not create the key",
		isSeen,
		done: (answer) => {
			if ("found" in answer) {
				lostKey.set(answer);
				return;
			}
			newKeys.set([answer, ...newKeys.get()]);
			confirmed<Keys>(KEYS, ({ keys }) => ({
				keys: [
					answer.apiKey,
					...keys.filter(({ id }) => id !== answer.apiKey.id),
				],
			}));
			done?.(answer);
		},
	});
}

export function dismissLostKey(): void {
	lostKey.set(null);
	dismissTask(CREATE);
}

// What the list says about a key that somebody was asked about. Revoked keys
// stay in it, so one that is missing says nothing about its state.
type Standing = "active" | "revoked" | "changed" | "missing";

export function standingOf(asked: ApiKeyView, keys: ApiKeyView[]): Standing {
	const now = keys.find(({ id }) => id === asked.id);
	if (!now) return "missing";
	if (
		now.name !== asked.name ||
		now.prefix !== asked.prefix ||
		now.scope !== asked.scope ||
		now.user !== asked.user ||
		now.createdAt !== asked.createdAt
	)
		return "changed";
	return now.revokedAt === null ? "active" : "revoked";
}

const UNSENT: Record<"changed" | "missing", string> = {
	changed:
		"Nothing was sent. This is another key by now. Close this and look at the list again.",
	missing:
		"Nothing was sent. The key is not in the list, so nobody can say whether it still works.",
};

// Revokes a key. It throws what the question should show, and ends well only
// once the server says that this very key is revoked.
export async function revokeKey(asked: ApiKeyView): Promise<void> {
	const turn = thisTurn();
	const read = async (): Promise<Standing> => {
		const keys = await readKeys();
		show(keys);
		return standingOf(asked, keys.keys);
	};
	// Somebody else, or a try whose answer was lost, may have revoked it.
	const before = await read();
	if (before === "revoked") return;
	if (before !== "active") throw new Error(UNSENT[before]);
	try {
		const { revokedAt } = await send(
			`${KEYS}/${asked.id}`,
			shapes.apiKey,
			(answer): answer is ApiKeyView & { revokedAt: string } =>
				standingOf(asked, [answer]) === "revoked",
			{ method: "DELETE", turn },
		);
		confirmed<Keys>(KEYS, ({ keys }) => ({
			keys: keys.map((one) =>
				one.id === asked.id ? { ...one, revokedAt } : one,
			),
		}));
	} catch (reason) {
		if (!(reason instanceof Unclear)) throw reason;
		const { message } = reason;
		const after = await read().catch(() => null);
		if (after === "revoked") return;
		throw new Error(
			after === "active"
				? `${message} The key is still active.`
				: `${message} Nobody can say whether the key was revoked. Look at the list again.`,
		);
	}
}
