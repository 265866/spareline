import { beforeEach, expect, test } from "bun:test";
import { forgetPerson, mustCount, startLeaving, stopLeaving } from "./account";
import { Unclear } from "./api";
import {
	closeDraft,
	closeUntouched,
	draftOf,
	openDraft,
	saveDraft,
	typeDraft,
} from "./drafts";
import { runTask, taskOf, Unknown, type Work } from "./tasks";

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
			thing: key,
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

// Two tasks for one record, of which the first is held.
function twoEdits() {
	const first = Promise.withResolvers<string>();
	const sent: string[] = [];
	const task = (
		key: string,
		work: () => Promise<string>,
		settle?: Work<string>["settle"],
	) =>
		runTask(key, {
			work: (turn) => {
				mustCount(turn);
				sent.push(key);
				return work();
			},
			settle,
			thing: "number:1",
			failed: "Could not save",
			isSeen: () => true,
		});
	return { first, sent, task };
}

test("an edit waits until the outcome of the one before is known", async () => {
	const { first, sent, task } = twoEdits();
	const read = Promise.withResolvers<string | null>();
	const note = task(
		"note:1",
		() => first.promise,
		() => read.promise,
	);
	const number = task("e164:1", () => Promise.resolve("saved"));
	await Promise.resolve();
	first.reject(new Unclear("Lost."));
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(sent).toEqual(["note:1"]);
	expect(taskOf("note:1").unclear).toStartWith("Lost.");
	expect(taskOf("e164:1").running).toBe(true);
	read.resolve(null);
	await Promise.all([note, number]);
	expect(sent).toEqual(["note:1", "e164:1"]);
	expect(taskOf("note:1").error).toBe("Lost. It was not done.");
});

test("an edit that waits is dropped once a sign-out starts, and its text stays when that fails", async () => {
	const { first, sent, task } = twoEdits();
	openDraft("e164:1", "");
	typeDraft("e164:1", "+15125550166");
	const note = task("note:1", () => first.promise);
	const number = saveDraft("e164:1", {
		save: () => {
			sent.push("e164:1");
			return Promise.resolve();
		},
		settle: () => Promise.resolve(null),
		thing: "number:1",
		failed: "Could not save",
		isSeen: () => true,
	});
	await Promise.resolve();
	startLeaving();
	first.resolve("saved");
	await note;
	stopLeaving();
	await number;
	expect(sent).toEqual(["note:1"]);
	expect(draftOf("e164:1")?.text).toBe("+15125550166");
	expect(taskOf("e164:1").error).toStartWith("Not sent");
});

test("what can never be found out waits for somebody to look", async () => {
	const { first, task } = twoEdits();
	const running = task(
		"provision:1",
		() => first.promise,
		() => Promise.reject(new Unknown("Nobody can say.")),
	);
	first.reject(new Unclear("Lost."));
	await running;
	expect(taskOf("provision:1")).toEqual({
		running: false,
		unclear: "Nobody can say.",
		error: null,
	});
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
