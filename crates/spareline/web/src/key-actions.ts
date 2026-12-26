import { onForget, personName } from "./account";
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
	const create = async (): Promise<NewKey> => {
		// Afterwards only a key that was not there before can be the new one.
		known = new Set((await readKeys()).keys.map(({ id }) => id));
		return send(
			KEYS,
			shapes.newApiKey,
			(answer): answer is NewKey => isAsked(answer, asked, known, personName()),
			{ method: "POST", body: asked },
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

// Revokes a key. It throws what the question should show, and ends well only
// once the server says that this very key is revoked.
export async function revokeKey(asked: ApiKeyView): Promise<void> {
	const isRevoked = async (): Promise<boolean> => {
		const keys = await readKeys();
		show(keys);
		const now = keys.keys.find(({ id }) => id === asked.id);
		return now === undefined || now.revokedAt !== null;
	};
	// Somebody else, or a try whose answer was lost, may have done it.
	if (await isRevoked()) return;
	try {
		const { revokedAt } = await send(
			`${KEYS}/${asked.id}`,
			shapes.apiKey,
			(answer): answer is ApiKeyView & { revokedAt: string } =>
				answer.id === asked.id &&
				answer.name === asked.name &&
				answer.prefix === asked.prefix &&
				answer.revokedAt !== null,
			{ method: "DELETE" },
		);
		confirmed<Keys>(KEYS, ({ keys }) => ({
			keys: keys.map((one) =>
				one.id === asked.id ? { ...one, revokedAt } : one,
			),
		}));
	} catch (reason) {
		if (!(reason instanceof Unclear)) throw reason;
		const revoked = await isRevoked().catch(() => {
			throw new Error(
				`${reason.message} The key may be revoked, and the list cannot be read now.`,
			);
		});
		if (!revoked) throw new Error(`${reason.message} The key is still active.`);
	}
}
