import { afterEach, beforeEach, expect, test } from "bun:test";
import { endSession, forgetPerson, startSession } from "./account";
import { ApiError, api, send, Unclear } from "./api";
import type { ApiKeyView, NumberView, StatusView } from "./api-types";
import { ago } from "./format";
import { isAsked } from "./key-actions";
import { holds, numberNamed, numberOf } from "./numbers";
import { isSameQuestion, setupFacts } from "./phone-actions";
import { isRecordId, toE164 } from "./phone-number";
import { done } from "./shapes";

const number: NumberView = {
	id: 7,
	e164: "+15125550101",
	source: "detected",
	note: "old",
	detectedE164: "+15125550101",
	confirmedBy: null,
	createdAt: "2026-01-01T00:00:00.000Z",
	sim: null,
	phone: null,
	phoneStatus: null,
	radio: null,
	messageCount: 0,
	lastMessage: null,
};

test("an answer about another number is refused", () => {
	expect(numberOf(7)(number, "").id).toBe(7);
	expect(() => numberOf(8)(number, "")).toThrow("another number");
	expect(numberNamed("+1 512 555 0101")(number, "").id).toBe(7);
	expect(() => numberNamed("+15125550102")(number, "")).toThrow(
		"another number",
	);
});

test("an edit is done only when the number holds what was typed", () => {
	expect(holds(number, { note: "old" })).toBe(true);
	expect(holds(number, { note: "new" })).toBe(false);
	const manual = { ...number, source: "manual", e164: "+15125550145" } as const;
	expect(holds(manual, { e164: "(512) 555-0145" })).toBe(true);
	expect(holds(manual, { e164: "5125550146" })).toBe(false);
	expect(holds(manual, { e164: null })).toBe(false);
	expect(holds(number, { e164: null })).toBe(true);
});

test("a typed number is read as the server reads it", () => {
	expect(toE164("+44 20 7946 0958")).toBe("+442079460958");
	expect(toE164("1-512-555-0101")).toBe("+15125550101");
	expect(toE164("512.555.0101")).toBe("+15125550101");
	expect(toE164("12")).toBeNull();
	expect(isRecordId("12")).toBe(true);
	expect(isRecordId("+15125550101")).toBe(false);
	expect(isRecordId("5125550101")).toBe(false);
});

test("a new key counts only as the one that was asked for", () => {
	const apiKey: ApiKeyView = {
		id: 5,
		user: "demo",
		name: "Backup",
		scope: "read",
		prefix: "sl_abc",
		createdAt: "2026-01-01T00:00:00.000Z",
		lastUsedAt: null,
		revokedAt: null,
	};
	const asked = { name: " Backup ", scope: "read" } as const;
	const isGood = (change: Partial<ApiKeyView>, key = "sl_abcdef") =>
		isAsked(
			{ key, apiKey: { ...apiKey, ...change } },
			asked,
			new Set([4]),
			"demo",
		);
	expect(isGood({})).toBe(true);
	expect(isGood({ scope: "full" })).toBe(false);
	expect(isGood({ name: "Other" })).toBe(false);
	expect(isGood({ user: "somebody" })).toBe(false);
	expect(isGood({ id: 4 })).toBe(false);
	expect(isGood({ revokedAt: apiKey.createdAt })).toBe(false);
	expect(isGood({}, "")).toBe(false);
	expect(isGood({}, "other")).toBe(false);
});

const status = (removesApps: boolean, isOnline = true): StatusView =>
	({
		phones: [
			{
				serial: "DEMO1",
				status: isOnline ? "online" : "offline",
				policy: null,
			},
		],
		profile: { name: "Safe", setUp: ["Dim display"], removesApps },
	}) as unknown as StatusView;

test("a question changes with the profile, its warning and the phone", () => {
	const asked = setupFacts(status(false), "DEMO1");
	expect(isSameQuestion(asked, setupFacts(status(false), "DEMO1"))).toBe(true);
	expect(isSameQuestion(asked, setupFacts(status(true), "DEMO1"))).toBe(false);
	expect(setupFacts(status(false, false), "DEMO1")).toEqual({
		reason: "The phone is not online.",
	});
	expect(setupFacts(undefined, "DEMO1")).toHaveProperty("reason");
});

test("ages never count seconds, and round as they did", () => {
	const at = "2026-01-02T00:00:00.000Z";
	const after = (ms: number) => ago(at, Date.parse(at) + ms);
	const minute = 60_000;
	expect(after(0)).toBe("just now");
	expect(after(59_000)).toBe("just now");
	expect(after(minute)).toBe("1 min ago");
	expect(after(95 * minute)).toBe("2 h ago");
	expect(after(24 * 60 * minute + 25 * minute)).toBe("24 h ago");
	expect(after(26 * 24 * 60 * minute)).toBe("26 d ago");
});

const realFetch = globalThis.fetch;
let hints = 0;
beforeEach(() => {
	hints = 0;
	forgetPerson();
	startSession("demo");
	globalThis.window = {
		dispatchEvent: () => {
			hints += 1;
			return true;
		},
	} as never;
});
afterEach(() => {
	globalThis.fetch = realFetch;
	Reflect.deleteProperty(globalThis, "window");
});
const answer = (response: Promise<Response>) => {
	globalThis.fetch = (() => response) as never;
};

test("a 401 to an older session says nothing about this one", async () => {
	const held = Promise.withResolvers<Response>();
	answer(held.promise);
	const read = api("/status", done);
	endSession();
	startSession("demo");
	held.resolve(new Response("{}", { status: 401 }));
	await expect(read).rejects.toThrow("session ended");
	expect(hints).toBe(0);
	answer(Promise.resolve(new Response("{}", { status: 401 })));
	await expect(api("/status", done)).rejects.toThrow(ApiError);
	expect(hints).toBe(1);
});

test("only a refusal says that a write changed nothing", async () => {
	const write = () =>
		send("/x", done, (value): value is { ok: true } => value.ok, {
			method: "POST",
		});
	answer(Promise.resolve(new Response('{"error":"no"}', { status: 409 })));
	await expect(write()).rejects.toThrow(ApiError);
	answer(Promise.resolve(new Response('{"error":"disk"}', { status: 500 })));
	await expect(write()).rejects.toThrow(Unclear);
	answer(Promise.resolve(new Response("{}")));
	await expect(write()).rejects.toThrow(Unclear);
	answer(Promise.reject(new TypeError("cut off")));
	await expect(write()).rejects.toThrow(Unclear);
	answer(Promise.resolve(new Response('{"ok":true}')));
	expect(await write()).toEqual({ ok: true });
});
