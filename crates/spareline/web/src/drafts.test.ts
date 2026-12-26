import { beforeEach, expect, test } from "bun:test";
import { endSession, forgetPerson } from "./account";
import { Unclear } from "./api";
import {
	closeDraft,
	closeUntouched,
	draftOf,
	openDraft,
	saveDraft,
	typeDraft,
} from "./drafts";
import { inTurn, runTask, taskOf } from "./tasks";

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
			settle: () => Promise.resolve(null),
			failed: "Could not save",
			isSeen,
		});
	return { sent, start, resolve, reject };
}

beforeEach(() => {
	forgetPerson();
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
	expect(taskOf("note:1")).toEqual({
		running: false,
		unclear: null,
		error: "disk full",
	});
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
	forgetPerson();
	resolve("secret");
	await running;
	expect(answers).toEqual([]);
	expect(taskOf("create-key").running).toBe(false);
});

test("a write that waits its turn is never sent once its session ended", async () => {
	const first = Promise.withResolvers<void>();
	const sent: string[] = [];
	const running = inTurn("number:1", () => first.promise);
	const waiting = inTurn("number:1", async () => {
		sent.push("correction");
	});
	// The first is on its way when the session ends.
	await Promise.resolve();
	endSession();
	first.resolve();
	await running;
	await expect(waiting).rejects.toThrow("before this was sent");
	expect(sent).toEqual([]);
	// The next session's work goes on.
	await inTurn("number:1", async () => {
		sent.push("later");
	});
	expect(sent).toEqual(["later"]);
});

test("while an outcome is unclear, nothing repeats the write", async () => {
	const settled = Promise.withResolvers<string | null>();
	const calls: string[] = [];
	const start = () =>
		runTask<string>("create-key", {
			work: () => {
				calls.push("work");
				return Promise.reject(new Unclear("Lost."));
			},
			settle: () => settled.promise,
			done: (answer) => calls.push(answer),
			failed: "Could not create the key",
			isSeen: () => true,
		});
	const running = start();
	await Promise.resolve();
	await start();
	expect(calls).toEqual(["work"]);
	expect(taskOf("create-key").unclear).toStartWith("Lost.");
	settled.resolve("found");
	await running;
	expect(calls).toEqual(["work", "found"]);
	expect(taskOf("create-key").running).toBe(false);
});

test("an unclear outcome that nothing can settle waits for somebody to look", async () => {
	let calls = 0;
	const start = () =>
		runTask("password", {
			work: () => {
				calls += 1;
				return Promise.reject(new Unclear("Lost."));
			},
			failed: "Could not change the password",
			isSeen: () => true,
		});
	await start();
	await start();
	expect(calls).toBe(1);
	expect(taskOf("password").unclear).toContain("may have been done");
});
