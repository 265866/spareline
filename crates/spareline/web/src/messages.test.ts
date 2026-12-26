import { expect, test } from "bun:test";
import type { MessageView } from "./api-types";
import { merge, pageOf } from "./messages";
import { BadAnswer } from "./shape";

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

test("each text is there once, in its newest copy, newest first", () => {
	expect(seqs(merge([text(2), text(1)], [text(3), text(2)]))).toEqual([
		3, 2, 1,
	]);
	// Its number became known, so it came back at a higher seq.
	expect(seqs(merge([text(2), text(1)], [text(5, 1)]))).toEqual([5, 2]);
});

test("an older page that was on its way never brings back a replaced text", () => {
	const list = merge([text(9), text(8)], [text(10, 3)]);
	expect(seqs(merge(list, [text(4), text(3), text(2)]))).toEqual([
		10, 9, 8, 4, 2,
	]);
});

const refused = (
	part: Parameters<typeof pageOf>[0],
	messages: unknown[],
	cursor: number,
	numberId: number | null = null,
) =>
	expect(() => pageOf(part, numberId)({ messages, cursor }, "")).toThrow(
		BadAnswer,
	);

test("a page is taken when it is the part that was asked for", () => {
	const newest = { messages: [text(9), text(7)], cursor: 8 };
	expect(pageOf({ limit: 2 }, null)(newest, "").cursor).toBe(8);
	const newer = { messages: [text(8), text(9)], cursor: 9 };
	expect(pageOf({ after: 7, limit: 2 }, null)(newer, "").cursor).toBe(9);
	const none = { messages: [], cursor: 7 };
	expect(pageOf({ after: 7, limit: 2 }, null)(none, "").cursor).toBe(7);
});

test("a page that leads nowhere, or is another part, is refused", () => {
	refused({ after: 7, limit: 2 }, [text(8), text(9)], 7);
	refused({ after: 7, limit: 2 }, [], 9);
	refused({ after: 7, limit: 2 }, [text(9), text(8)], 8);
	refused({ after: 7, limit: 2 }, [text(6), text(8)], 8);
	refused({ before: 7, limit: 2 }, [text(8)], 9);
	refused({ limit: 2 }, [text(8), text(9)], 9);
	refused({ limit: 1 }, [text(9), text(8)], 9);
	refused({ limit: 1 }, [{ ...text(9), seq: 9.5 }], 9);
	refused({ limit: 1 }, [{ ...text(9), receivedAt: "bad" }], 9);
});

test("a page with another number's text is refused", () => {
	const to = (id: number) => ({
		...text(9),
		number: { id, e164: null, note: "" },
	});
	expect(
		pageOf({ limit: 1 }, 3)({ messages: [to(3)], cursor: 9 }, "").messages,
	).toHaveLength(1);
	refused({ limit: 1 }, [to(4)], 9, 3);
	refused({ limit: 1 }, [text(9)], 9, 3);
});
