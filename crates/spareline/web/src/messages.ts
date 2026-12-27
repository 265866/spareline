import { useCallback, useEffect, useRef, useState } from "react";
import {
	api,
	errorText,
	type MessagePageView,
	type MessageView,
	type NumberView,
} from "./api";
import { MESSAGE_EVENT, STREAM_OPEN_EVENT } from "./events";
import { NUMBER_EVENT } from "./numbers";
import { BadAnswer, type Shape } from "./shape";
import { messagePage } from "./shapes";

// How many texts one answer holds at most.
const MAX_PAGE = 500;
// How long a text that arrived by itself stays marked.
const FRESH_MS = 8_000;

// What a text is known by. Its seq is not that: a text stored before its
// number was known comes back at a higher seq once it is.
export const identity = (m: MessageView): string =>
	JSON.stringify([m.phone, m.provider, m.providerId, m.receivedAt]);

// The texts of both, each once in its newest copy, newest first.
export function merge(
	list: readonly MessageView[],
	incoming: readonly MessageView[],
): MessageView[] {
	const newest = new Map<string, MessageView>();
	for (const message of [...list, ...incoming]) {
		const known = newest.get(identity(message));
		if (!known || known.seq < message.seq)
			newest.set(identity(message), message);
	}
	return [...newest.values()].sort((a, b) => b.seq - a.seq);
}

// Which part of the texts a page was asked for.
export type Part = { limit: number } & (
	| { before?: number }
	| { after: number }
);

// Reads one page, and refuses one that is not what was asked for: out of
// order, too long, about another number, or with a cursor that leads nowhere.
export const pageOf =
	(part: Part, numberId: number | null): Shape<MessagePageView> =>
	(value, at) => {
		const page = messagePage(value, at);
		const refuse = (why: string): never => {
			throw new BadAnswer(
				`The server sent texts this page cannot use: ${why}.`,
			);
		};
		const { messages, cursor } = page;
		if (messages.length > part.limit) refuse("more than were asked for");
		const isAfter = "after" in part;
		messages.forEach(({ seq, number }, index) => {
			const last = messages[index - 1]?.seq;
			if (last !== undefined && (isAfter ? seq <= last : seq >= last))
				refuse("they are out of order");
			if (isAfter ? seq <= part.after : seq >= (part.before ?? Infinity))
				refuse("they are from another part of the list");
			if (numberId !== null && number?.id !== numberId)
				refuse("they are about another number");
		});
		// The cursor of a newest page may be behind its first text, and never
		// that of a page after another cursor.
		if (isAfter && cursor !== (messages.at(-1)?.seq ?? part.after))
			refuse("the cursor does not fit them");
		return page;
	};

export type Messages = {
	messages: MessageView[];
	loaded: boolean;
	error: string | null;
	retry: () => void;
	// Null once the oldest text is there.
	loadOlder: (() => void) | null;
	// Whether there ever were older ones to load.
	hadOlder: boolean;
	loadingOlder: boolean;
	olderError: string | null;
	// Identities of texts that arrived by themselves a moment ago.
	fresh: ReadonlySet<string>;
};

const NONE: ReadonlySet<string> = new Set();

// A live list of texts for `path` (a messages endpoint): the newest page
// first, then anything after the cursor whenever a text arrives or the
// stream reconnects, and older pages on request. The server applies the
// filters, so a text for another number simply adds nothing.
export function useMessages(
	path: string,
	{
		numberId = null,
		query = "",
		pageSize = 50,
	}: { numberId?: number | null; query?: string; pageSize?: number } = {},
): Messages {
	const [messages, setMessages] = useState<MessageView[]>([]);
	const [loaded, setLoaded] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [hasOlder, setHasOlder] = useState(false);
	const [hadOlder, setHadOlder] = useState(false);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const [olderError, setOlderError] = useState<string | null>(null);
	const [fresh, setFresh] = useState(NONE);
	const now = useRef({ retry: () => {}, loadOlder: () => {} });
	useEffect(() => {
		const gone = new AbortController();
		const { signal } = gone;
		const timers = new Set<ReturnType<typeof setTimeout>>();
		let list: MessageView[] = [];
		// Where the next newer and the next older texts start. A page moves
		// them, also one whose texts were all known by newer copies.
		let newest: number | null = null;
		let oldest: number | null = null;
		let busy = false;
		let again = false;
		// The list quotes a number that has changed, so it is read as a whole.
		let anew = false;
		// Moves on when the whole list is read, so a page asked for before that
		// is asked for again, also when it would start at the same text.
		let generation = 0;
		let older = false;
		let missed = false;
		const read = (part: Part) => {
			const params = new URLSearchParams(query ? { q: query } : {});
			for (const [name, value] of Object.entries(part))
				if (value !== undefined) params.set(name, String(value));
			return api(`${path}?${params}`, pageOf(part, numberId), { signal }).then(
				(page) => {
					signal.throwIfAborted();
					return page;
				},
			);
		};
		const show = (next: MessageView[]) => {
			list = next;
			setMessages(next);
		};
		const setOlder = (page: MessagePageView, limit: number) => {
			oldest = page.messages.at(-1)?.seq ?? oldest;
			const isMore = page.messages.length === limit;
			setHasOlder(isMore);
			if (isMore) setHadOlder(true);
		};
		const mark = (texts: MessageView[]) => {
			const marked = texts.map(identity);
			setFresh((set) => new Set([...set, ...marked]));
			const timer = setTimeout(() => {
				timers.delete(timer);
				setFresh((set) => new Set([...set].filter((m) => !marked.includes(m))));
			}, FRESH_MS);
			timers.add(timer);
		};
		const loadNewest = async (): Promise<void> => {
			const limit = Math.min(MAX_PAGE, Math.max(pageSize, list.length));
			anew = false;
			const page = await read({ limit }).catch((reason: unknown) => {
				anew = true;
				throw reason;
			});
			if (list.length > limit && limit < MAX_PAGE) {
				// Older texts came meanwhile, and stay part of the list.
				anew = true;
				again = true;
				return;
			}
			generation += 1;
			newest = page.cursor;
			show(page.messages);
			setOlder(page, limit);
			setLoaded(true);
			// A text may have arrived during the read.
			again = true;
		};
		const loadNewer = async (after: number): Promise<void> => {
			const page = await read({ after, limit: MAX_PAGE });
			newest = page.cursor;
			if (page.messages.length === 0) return;
			show(merge(list, page.messages));
			mark(page.messages);
			if (page.messages.length === MAX_PAGE) again = true;
		};
		const catchUp = async (): Promise<void> => {
			if (busy) {
				again = true;
				return;
			}
			busy = true;
			try {
				do {
					again = false;
					await (newest === null || anew ? loadNewest() : loadNewer(newest));
				} while (again);
				setError(null);
			} catch (reason) {
				if (!signal.aborted) setError(errorText(reason));
			} finally {
				busy = false;
			}
		};
		const loadOlder = async (): Promise<void> => {
			if (oldest === null || older) return;
			older = true;
			setLoadingOlder(true);
			setOlderError(null);
			try {
				let page: MessagePageView;
				let asked: number;
				do {
					asked = generation;
					page = await read({ before: oldest, limit: pageSize });
				} while (asked !== generation);
				setOlder(page, pageSize);
				show(merge(list, page.messages));
			} catch (reason) {
				if (!signal.aborted) setOlderError(errorText(reason));
			} finally {
				older = false;
				if (!signal.aborted) setLoadingOlder(false);
			}
		};
		// A hidden tab reads once it shows.
		const onChange = () => {
			missed = document.hidden && newest !== null;
			if (!missed) void catchUp();
		};
		const onVisible = () => {
			if (!document.hidden && missed) onChange();
		};
		const onNumber = (event: Event) => {
			const { id, e164, note } = (event as CustomEvent<NumberView>).detail;
			if (numberId !== null) return;
			show(
				list.map((message) =>
					message.number?.id === id
						? { ...message, number: { id, e164, note } }
						: message,
				),
			);
			// The number and its note are among what a search looks through.
			if (query === "") return;
			anew = true;
			onChange();
		};
		show([]);
		setLoaded(false);
		setError(null);
		setHasOlder(false);
		setHadOlder(false);
		setLoadingOlder(false);
		setOlderError(null);
		setFresh(NONE);
		now.current = {
			retry: () => void catchUp(),
			loadOlder: () => void loadOlder(),
		};
		void catchUp();
		window.addEventListener(MESSAGE_EVENT, onChange);
		window.addEventListener(STREAM_OPEN_EVENT, onChange);
		window.addEventListener(NUMBER_EVENT, onNumber);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			gone.abort();
			for (const timer of timers) clearTimeout(timer);
			window.removeEventListener(MESSAGE_EVENT, onChange);
			window.removeEventListener(STREAM_OPEN_EVENT, onChange);
			window.removeEventListener(NUMBER_EVENT, onNumber);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [path, numberId, query, pageSize]);
	const retry = useCallback(() => now.current.retry(), []);
	const loadOlder = useCallback(() => now.current.loadOlder(), []);
	return {
		messages,
		loaded,
		error,
		retry,
		loadOlder: hasOlder ? loadOlder : null,
		hadOlder,
		loadingOlder,
		olderError,
		fresh,
	};
}
