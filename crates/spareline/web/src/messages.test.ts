import { expect, test } from "bun:test";
import type { MessageView } from "./api-types";
import { merge } from "./messages";

const text = (seq: number, providerId = seq): MessageView => ({
	seq,
	provider: "sms",
	providerId,
	phone: "DEMO1",
	subId: 1,
	simId: 1,
	number: null,
	from: "+15125550100",
	body: `text ${seq}`,
	subject: null,
	sentAt: null,
	receivedAt: `2026-01-01T00:00:${String(providerId).padStart(2, "0")}.000Z`,
	ingestedAt: "2026-01-01T00:01:00.000Z",
	attachments: [],
});
const seqs = (list: MessageView[]) => list.map((m) => m.seq);

test("new texts go on top, and one the list has is not added twice", () => {
	const next = merge([text(2), text(1)], [text(3), text(2)], "top");
	expect(seqs(next.list)).toEqual([3, 2, 1]);
	expect(seqs(next.added)).toEqual([3]);
});

test("a text that comes back with a new seq replaces its older copy", () => {
	const next = merge([text(2), text(1)], [text(5, 1)], "top");
	expect(seqs(next.list)).toEqual([5, 2]);
});

test("older texts go to the bottom", () => {
	const next = merge([text(5), text(4)], [text(4), text(3)], "bottom");
	expect(seqs(next.list)).toEqual([5, 4, 3]);
});
