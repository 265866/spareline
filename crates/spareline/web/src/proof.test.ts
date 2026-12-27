import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	endSession,
	forgetPerson,
	startLeaving,
	startSession,
	stopLeaving,
	thisTurn,
} from "./account";
import { ApiError, api, send, Unclear } from "./api";
import type { ApiKeyView, NumberView, StatusView } from "./api-types";
import { ago } from "./format";
import { isAsked, standingOf } from "./key-actions";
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

test("a key is the one asked about only when all that names it matches", () => {
	const key: ApiKeyView = {
		id: 5,
		user: "demo",
		name: "Backup",
		scope: "read",
		prefix: "sl_abc",
		createdAt: "2026-01-01T00:00:00.000Z",
		lastUsedAt: null,
		revokedAt: null,
	};
	const used = { ...key, lastUsedAt: "2026-01-02T00:00:00.000Z" };
	const revoked = { ...key, revokedAt: "2026-01-02T00:00:00.000Z" };
	expect(standingOf(key, [used])).toBe("active");
	expect(standingOf(key, [revoked])).toBe("revoked");
	expect(standingOf(key, [{ ...revoked, name: "Other" }])).toBe("changed");
	expect(standingOf(key, [{ ...key, prefix: "sl_xyz" }])).toBe("changed");
	expect(standingOf(key, [{ ...key, id: 6 }])).toBe("missing");
	expect(standingOf(key, [])).toBe("missing");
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
			turn: thisTurn(),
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

// Requests the test answers one by one, in any order.
function heldFetch() {
	const calls: { path: string; answer: (body: unknown) => void }[] = [];
	globalThis.fetch = ((path: string) =>
		new Promise<Response>((resolve) => {
			calls.push({
				path,
				answer: (body) => resolve(new Response(JSON.stringify(body))),
			});
		})) as never;
	return calls;
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const record = (note: string) => ({ ...number, note });

test("a read that began before a write ended is dropped and read again", async () => {
	const calls = heldFetch();
	const read = api("/numbers/7", numberOf(7));
	const write = send(
		"/numbers/7",
		numberOf(7),
		(answer): answer is NumberView => answer.note === "new",
		{ method: "PATCH", turn: thisTurn() },
	);
	calls[1]?.answer(record("new"));
	await write;
	calls[0]?.answer(record("old"));
	await settled();
	expect(calls).toHaveLength(3);
	calls[2]?.answer(record("new"));
	expect((await read).note).toBe("new");
});

test("a write whose answer is unclear makes older reads begin again too", async () => {
	const calls = heldFetch();
	const read = api("/numbers", (value) => value);
	const write = send(
		"/numbers/7",
		numberOf(7),
		(answer): answer is NumberView => answer.note === "new",
		{ method: "PATCH", turn: thisTurn() },
	);
	calls[1]?.answer({});
	await expect(write).rejects.toThrow(Unclear);
	calls[0]?.answer("old");
	await settled();
	calls[2]?.answer("new");
	expect(await read).toBe("new" as never);
});

test("of two reads the one that began last wins, whichever ends last", async () => {
	const calls = heldFetch();
	const read = () => api("/status", (value) => value as string);
	const [first, second] = [read(), read()];
	calls[1]?.answer("second");
	expect(await second).toBe("second");
	calls[0]?.answer("first");
	await settled();
	calls[2]?.answer("third");
	expect(await first).toBe("third");
	// The other way round, the older one was right when it came.
	const [older, newer] = [read(), read()];
	calls[3]?.answer("older");
	expect(await older).toBe("older");
	calls[4]?.answer("newer");
	expect(await newer).toBe("newer");
	expect(calls).toHaveLength(5);
});

test("other records, and a refused write, leave a read alone", async () => {
	const calls = heldFetch();
	const read = api("/numbers/7", numberOf(7));
	const other = send(
		"/numbers/8",
		(value) => value,
		(_): _ is unknown => true,
		{
			method: "PATCH",
			turn: thisTurn(),
		},
	);
	calls[1]?.answer({});
	await other;
	calls[0]?.answer(record("old"));
	expect((await read).note).toBe("old");
	expect(calls).toHaveLength(2);
});

test("once a sign-out starts, nothing asked before it is sent, also if it fails", async () => {
	const calls = heldFetch();
	const write = (turn: number) =>
		send("/x", done, (value): value is { ok: true } => value.ok, {
			method: "POST",
			turn,
		});
	const before = thisTurn();
	startLeaving();
	await expect(write(before)).rejects.toThrow("Not sent");
	await expect(write(thisTurn())).rejects.toThrow("Not sent");
	stopLeaving();
	await expect(write(before)).rejects.toThrow("Not sent");
	expect(calls).toHaveLength(0);
	const after = write(thisTurn());
	calls[0]?.answer({ ok: true });
	expect(await after).toEqual({ ok: true });
});

test("reads need no AbortSignal.any, and still end with their caller", async () => {
	const { any } = AbortSignal;
	Reflect.deleteProperty(AbortSignal, "any");
	try {
		globalThis.fetch = ((_: string, init: RequestInit) =>
			new Promise((_resolve, reject) => {
				init.signal?.addEventListener("abort", () => reject(new Error("gone")));
			})) as never;
		const gone = new AbortController();
		const read = api("/status", done, { signal: gone.signal });
		gone.abort();
		await expect(read).rejects.toThrow("gone");
		await expect(api("/status", done, { limit: 1 })).rejects.toThrow(
			"too long",
		);
	} finally {
		AbortSignal.any = any;
	}
});
