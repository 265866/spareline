import { expect, test } from "bun:test";
import type { PhoneView } from "./api-types";
import { BadAnswer } from "./shape";
import * as shapes from "./shapes";

const phone = {
	id: 1,
	serial: "DEMO1",
	site: "demo",
	manufacturer: null,
	model: null,
	androidVersion: null,
	imeis: [],
	status: "resting",
	adbState: "resting",
	firstSeenAt: "2026-01-01T00:00:00.000Z",
	lastOnlineAt: null,
	battery: null,
	slots: [],
	healthAt: null,
	warnings: [],
	probeError: null,
};

test("an answer without what the page needs is refused, and says which part", () => {
	for (const shape of [
		shapes.phones,
		shapes.numbers,
		shapes.numberView,
		shapes.status,
		shapes.messagePage,
		shapes.apiKeys,
		shapes.newApiKey,
		shapes.apiKey,
		shapes.signedIn,
		shapes.checkReport,
		shapes.provisionReport,
		shapes.done,
	])
		for (const answer of [{}, null, [], "text"])
			expect(() => shape(answer, "")).toThrow(BadAnswer);
	expect(() => shapes.phones({ phones: [{ ...phone, slots: 1 }] }, "")).toThrow(
		"phones[0].slots is not a list",
	);
	expect(() => shapes.done({ ok: false }, "")).toThrow(BadAnswer);
	expect(() =>
		shapes.phones({ phones: [{ ...phone, firstSeenAt: "bad" }] }, ""),
	).toThrow("phones[0].firstSeenAt is not a time");
});

test("fields and states the page does not know yet pass as they are", () => {
	const answer = shapes.phones({ phones: [{ ...phone, color: "red" }] }, "");
	expect(answer.phones[0]).toEqual({ ...phone, color: "red" } as never);
	expect(answer.phones[0]?.status as string).toBe("resting");
	const missing: Partial<PhoneView> = { ...(phone as never as PhoneView) };
	delete missing.battery;
	expect(shapes.phones({ phones: [missing] }, "").phones[0]?.battery).toBe(
		null,
	);
});
