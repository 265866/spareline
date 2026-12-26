import { createPollCache, usePoll } from "pergola";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
	mustCount,
	onSessionEnd,
	SessionOver,
	thisPerson,
	thisSession,
} from "./account";
import { begin, isOvertaken, take, tell, topicsOf, wrote } from "./freshness";
import { BadAnswer, type Shape } from "./shape";

export type {
	ApiKeyView,
	AttachmentView,
	DeviceEventView,
	MessagePageView,
	MessageView,
	NumberView,
	PhoneView,
	StatusView,
} from "./api-types";

// Something changed on the server, so every read on screen is out of date.
const CHANGED_EVENT = "device-event";
// The session of this tab was refused (see useSession).
export const SIGNED_OUT_EVENT = "signed-out";

export class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

// A write whose answer does not say what came of it: lost, broken, or about
// something else than was asked for.
export class Unclear extends Error {}

export const errorText = (reason: unknown): string =>
	reason instanceof Error ? reason.message : String(reason);

export type Init = {
	method?: string;
	body?: unknown;
	signal?: AbortSignal;
	// Milliseconds until the server counts as out of reach. Null waits.
	limit?: number | null;
};

// An answer with all of its body, so nothing can stall after it.
export type Answer = { ok: boolean; status: number; text: string };

const LIMIT_MS = 20_000;

export async function request(
	path: string,
	{ method = "GET", body, signal, limit = LIMIT_MS }: Init = {},
): Promise<Answer> {
	signal?.throwIfAborted();
	// By hand, because AbortSignal.any needs a newer Firefox than the rest.
	const gone = new AbortController();
	const giveUp = () => gone.abort();
	let isLate = false;
	const timer =
		limit === null
			? undefined
			: setTimeout(() => {
					isLate = true;
					giveUp();
				}, limit);
	signal?.addEventListener("abort", giveUp);
	try {
		const response = await fetch(`/api/v1${path}`, {
			method,
			signal: gone.signal,
			headers: body === undefined ? {} : { "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		const text = await response.text();
		return {
			ok: response.ok,
			status: response.status,
			text: text || (response.ok ? "" : response.statusText),
		};
	} catch (reason) {
		if (signal?.aborted) throw reason;
		throw new ApiError(
			0,
			isLate
				? "The server took too long to answer."
				: "The server cannot be reached.",
		);
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", giveUp);
	}
}

export function jsonOf({ text }: Answer): unknown {
	try {
		return JSON.parse(text);
	} catch {
		throw new BadAnswer("The server sent an answer this page cannot read.");
	}
}

export function refusal(answer: Answer): ApiError {
	let message = answer.text;
	try {
		const { error } = JSON.parse(answer.text) as { error?: unknown };
		if (typeof error === "string") message = error;
	} catch {
		// Not JSON; keep the text.
	}
	return new ApiError(
		answer.status,
		message || `The server answered with an error (${answer.status}).`,
	);
}

// Has the page ask who is signed in (see useSession), when something hints
// that the session ended.
export const recheckSession = (): void =>
	void window.dispatchEvent(new Event(SIGNED_OUT_EVENT));

// A refusal of an older session says nothing about this one.
function refused(session: number): void {
	if (session === thisSession()) recheckSession();
}

// Reads what the server answers, once it holds what the page needs. The
// answer counts only while nothing newer has happened to what it is about:
// after a write or a newer answer the read starts again, and one of an older
// session changes nothing.
export async function api<T>(
	path: string,
	shape: Shape<T>,
	init: { signal?: AbortSignal; limit?: number | null } = {},
): Promise<T> {
	const session = thisSession();
	const topics = topicsOf(path);
	for (;;) {
		const began = begin();
		const answer = await request(path, init);
		init.signal?.throwIfAborted();
		if (session !== thisSession())
			throw new SessionOver("The session ended before the answer came.");
		if (!answer.ok) {
			if (answer.status === 401) refused(session);
			throw refusal(answer);
		}
		const value = shape(jsonOf(answer), "");
		tell(topics, value);
		if (isOvertaken(topics, began)) continue;
		take(topics, began);
		return value;
	}
}

// Asks for a change, if what it was asked in still counts. It is done only
// when `prove` finds in the answer what was asked for. Only a refusal, from
// 400 to 499, says that nothing changed.
export async function send<T, Done extends T>(
	path: string,
	shape: Shape<T>,
	prove: (answer: T) => answer is Done,
	{ turn, ...init }: Init & { method: string; turn: number },
): Promise<Done> {
	mustCount(turn);
	const [session, person] = [thisSession(), thisPerson()];
	const answer = await request(path, init).catch((reason: unknown) => {
		wrote(path);
		throw new Unclear(errorText(reason));
	});
	const isRefused = answer.status >= 400 && answer.status < 500;
	if (!isRefused) wrote(path);
	if (person !== thisPerson())
		throw new SessionOver("The session ended before the answer came.");
	if (answer.status === 401) refused(session);
	if (isRefused) throw refusal(answer);
	if (!answer.ok) throw new Unclear(refusal(answer).message);
	try {
		const value = shape(jsonOf(answer), "");
		if (prove(value)) return value;
	} catch (reason) {
		if (!(reason instanceof BadAnswer)) throw reason;
	}
	throw new Unclear("The server's answer does not confirm it.");
}

// Every answer read so far, by its path. In memory only.
export const cache = createPollCache();
onSessionEnd(() => cache.clear());

export type Resource<T> = {
	data: T | undefined;
	error: string | null;
	// The status of the failed answer: 404, or 0 for a server out of reach.
	errorStatus: number | null;
	reload: () => void;
};

// What a hidden tab was told and did not read.
let missed = false;

// Has every read on screen start anew. In a hidden tab, once it shows.
export function readAgain(): void {
	if (document.hidden) missed = true;
	else window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function readMissed(): void {
	if (document.hidden || !missed) return;
	missed = false;
	window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: "shown" }));
}

// A poll reads by itself when its tab shows again, unless it read this
// recently.
const RECENT_MS = 10_000;

type Shown = { data: unknown; set: (data: unknown) => void };
const onScreen = new Map<string, Shown>();

// Puts what a write answered into a read, by its path, so no older answer
// replaces it. A read that is not on screen starts anew when it next is.
export function confirmed<T>(path: string, change: (data: T) => T): void {
	const shown = onScreen.get(path);
	if (shown?.data === undefined) {
		void cache.invalidate(path).catch(() => {});
		return;
	}
	shown.data = change(shown.data as T);
	shown.set(shown.data);
}

// Fetches `path`, refetches `every` so many milliseconds while the tab
// shows, and whenever the server says that something changed.
export function useResource<T>(
	path: string,
	shape: Shape<T>,
	every = 15_000,
): Resource<T> {
	const poll = usePoll<T>({
		key: path,
		read: ({ signal }) => api(path, shape, { signal, limit: null }),
		every,
		cache,
	});
	const { data, set, reload } = poll;
	const checkedAt = useRef(poll.checkedAt);
	useLayoutEffect(() => {
		checkedAt.current = poll.checkedAt;
	}, [poll.checkedAt]);
	useLayoutEffect(() => {
		const shown: Shown = { data, set: set as Shown["set"] };
		onScreen.set(path, shown);
		return () => {
			if (onScreen.get(path) === shown) onScreen.delete(path);
		};
	}, [path, data, set]);
	useEffect(() => {
		const onChange = (event: Event) => {
			const justShown = event instanceof CustomEvent;
			const age = Date.now() - (checkedAt.current ?? 0);
			if (justShown && age >= RECENT_MS) return;
			reload().catch(() => {});
		};
		window.addEventListener(CHANGED_EVENT, onChange);
		return () => window.removeEventListener(CHANGED_EVENT, onChange);
	}, [reload]);
	return {
		data,
		error: poll.error && errorText(poll.error),
		errorStatus: poll.error instanceof ApiError ? poll.error.status : null,
		reload: () => void reload().catch(() => {}),
	};
}
