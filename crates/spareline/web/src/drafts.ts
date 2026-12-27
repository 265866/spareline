import { onForget } from "./account";
import { createStore } from "./store";
import { dismissTask, isRunning, runTask } from "./tasks";

// What is typed in an open editor. Drafts are kept by what they edit, above
// the pages, so a search, a refresh or another page never loses one.
export type Draft = {
	// Tells an editor from one opened for the same thing later.
	id: number;
	// The text it started from, or that was saved since.
	from: string;
	text: string;
};

const drafts = createStore<ReadonlyMap<string, Draft>>(new Map());
onForget(() => drafts.set(new Map()));
let opened = 0;

function put(key: string, draft: Draft | null): void {
	const next = new Map(drafts.get());
	if (draft) next.set(key, draft);
	else next.delete(key);
	drafts.set(next);
}

const isEdited = (draft: Draft) => draft.text !== draft.from;

export const draftOf = (key: string): Draft | undefined =>
	drafts.get().get(key);
export const useDrafts = drafts.use;
export const useDraft = (key: string): Draft | undefined =>
	drafts.use().get(key);
export const useHasEdits = (): boolean =>
	[...drafts.use().values()].some(isEdited);

export function openDraft(key: string, text: string): void {
	if (drafts.get().has(key)) return;
	dismissTask(key);
	opened += 1;
	put(key, { id: opened, from: text, text });
}

export function typeDraft(key: string, text: string): void {
	const draft = draftOf(key);
	if (draft) put(key, { ...draft, text });
}

export function closeDraft(key: string): void {
	dismissTask(key);
	put(key, null);
}

// Closes the editors nothing was typed in, as their page is left.
export function closeUntouched(): void {
	const kept = [...drafts.get()].filter(
		([key, draft]) => isEdited(draft) || isRunning(key),
	);
	if (kept.length < drafts.get().size) drafts.set(new Map(kept));
}

// Saves what is typed now, and closes the editor unless more was typed
// meanwhile. A failure keeps the text.
export function saveDraft(
	key: string,
	{
		save,
		settle,
		thing,
		failed,
		isSeen,
	}: {
		save: (text: string, turn: number) => Promise<unknown>;
		// See Work: what came of a save whose answer was unclear.
		settle: (text: string) => Promise<true | null>;
		thing: string;
		failed: string;
		isSeen: () => boolean;
	},
): Promise<void> {
	const sent = draftOf(key);
	if (!sent) return Promise.resolve();
	const isSame = () => draftOf(key)?.id === sent.id;
	return runTask<unknown>(key, {
		work: (turn) => save(sent.text.trim(), turn),
		settle: () => settle(sent.text.trim()),
		thing,
		failed,
		isSeen: () => isSame() && isSeen(),
		done: () => {
			const now = draftOf(key);
			if (!now || !isSame()) return;
			put(key, now.text === sent.text ? null : { ...now, from: sent.text });
		},
	});
}
