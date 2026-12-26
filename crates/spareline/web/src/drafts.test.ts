import { beforeEach, expect, test } from "bun:test";
import {
	closeDraft,
	closeUntouched,
	draftOf,
	forgetDrafts,
	openDraft,
	saveDraft,
	typeDraft,
} from "./drafts";
import { forgetTasks, runTask, taskOf } from "./tasks";

// A save that ends when the test says so.
function heldSave(isSeen = () => true) {
	const sent: string[] = [];
	const { promise, resolve, reject } = Promise.withResolvers<void>();
	const start = (key: string) =>
		saveDraft(key, {
			save: (text) => {
				sent.push(text);
				return promise;
			},
			failed: "Could not save",
			isSeen,
		});
	return { sent, start, resolve, reject };
}

beforeEach(() => {
	forgetDrafts();
	forgetTasks();
});

test("a save sends once, however often it is asked for, and closes the editor", async () => {
	openDraft("note:1", "old");
	typeDraft("note:1", " new ");
	const save = heldSave();
	const saving = save.start("note:1");
	await save.start("note:1");
	expect(save.sent).toEqual(["new"]);
	expect(taskOf("note:1").running).toBe(true);
	save.resolve();
	await saving;
	expect(draftOf("note:1")).toBeUndefined();
});

test("what is typed during a save stays open, as an edit of what was saved", async () => {
	openDraft("note:1", "old");
	typeDraft("note:1", "new");
	const save = heldSave();
	const saving = save.start("note:1");
	typeDraft("note:1", "new and more");
	save.resolve();
	await saving;
	expect(draftOf("note:1")).toMatchObject({
		from: "new",
		text: "new and more",
	});
});

test("a failed save keeps the text and says why", async () => {
	openDraft("note:1", "old");
	typeDraft("note:1", "new");
	const save = heldSave();
	const saving = save.start("note:1");
	save.reject(new Error("disk full"));
	await saving;
	expect(draftOf("note:1")?.text).toBe("new");
	expect(taskOf("note:1")).toEqual({ running: false, error: "disk full" });
});

test("a late answer never touches an editor opened since", async () => {
	openDraft("note:1", "old");
	const save = heldSave();
	const saving = save.start("note:1");
	closeDraft("note:1");
	openDraft("note:1", "old");
	save.resolve();
	await saving;
	expect(draftOf("note:1")?.text).toBe("old");
});

test("leaving a page closes only the editors nothing was typed in", () => {
	openDraft("note:1", "one");
	openDraft("note:2", "two");
	typeDraft("note:2", "two, edited");
	closeUntouched();
	expect(draftOf("note:1")).toBeUndefined();
	expect(draftOf("note:2")?.text).toBe("two, edited");
});

test("what one account asked for never reaches the next", async () => {
	const { promise, resolve } = Promise.withResolvers<string>();
	const answers: string[] = [];
	const running = runTask("create-key", {
		work: () => promise,
		done: (answer) => answers.push(answer),
		failed: "Could not create the key",
		isSeen: () => true,
	});
	forgetTasks();
	resolve("secret");
	await running;
	expect(answers).toEqual([]);
	expect(taskOf("create-key").running).toBe(false);
});
