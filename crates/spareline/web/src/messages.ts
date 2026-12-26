import { useCallback, useEffect, useRef, useState } from "react";
import {
	api,
	errorText,
	MESSAGE_EVENT,
	type MessagePageView,
	type MessageView,
	STREAM_OPEN_EVENT,
} from "./api";
import { messagePage } from "./shapes";

// How many texts one catch-up answer holds at most.
const CATCH_UP = 500;
// How long a text that arrived by itself stays marked, once the tab shows.
const FRESH_MS = 8_000;

// A text stored before its number was known comes back at a higher seq once
// it is; the newer copy replaces the older one.
const identity = (m: MessageView) =>
	`${m.phone}|${m.provider}|${m.providerId}|${m.receivedAt}`;

// Puts texts the list does not have yet at one end of it.
export function merge(
	list: MessageView[],
	incoming: MessageView[],
	at: "top" | "bottom",
): { list: MessageView[]; added: MessageView[] } {
	const known = new Set(list.map((m) => m.seq));
	const added = incoming.filter((m) => !known.has(m.seq));
	if (at === "bottom") return { list: [...list, ...added], added };
	const replaced = new Set(added.map(identity));
	const rest = list.filter((m) => !replaced.has(identity(m)));
	return { list: [...added, ...rest], added };
}

export type Messages = {
	messages: MessageView[];
	loaded: boolean;
	error: string | null;
	retry: () => void;
	// Null once the oldest text is there.
	loadOlder: (() => void) | null;
	loadingOlder: boolean;
	olderError: string | null;
	// Seqs that arrived by themselves a moment ago.
	fresh: ReadonlySet<number>;
};

// A live list of texts for `path` (a messages endpoint with its filters):
// the newest page first, then anything after the cursor whenever a text
// arrives or the stream reconnects, and older pages on request. The server
// applies the filters, so a text for another number simply adds nothing.
export function useMessages(path: string, pageSize = 50): Messages {
	const [messages, setMessages] = useState<MessageView[]>([]);
	const [loaded, setLoaded] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [hasOlder, setHasOlder] = useState(false);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const [olderError, setOlderError] = useState<string | null>(null);
	const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
	const now = useRef({ retry: () => {}, loadOlder: () => {} });
	useEffect(() => {
		const join = path.includes("?") ? "&" : "?";
		let list: MessageView[] = [];
		let cancelled = false;
		let cursor: number | null = null;
		let busy = false;
		let again = false;
		let older = false;
		const read = (query: string) =>
			api<MessagePageView>(`${path}${join}${query}`, messagePage);
		const show = (next: MessageView[]) => {
			list = next;
			setMessages(next);
		};
		const timers = new Set<ReturnType<typeof setTimeout>>();
		// Marked while the tab was hidden, so nobody has seen them yet.
		let unseen: number[] = [];
		const fade = (seqs: number[]) => {
			const timer = setTimeout(() => {
				timers.delete(timer);
				setFresh((set) => new Set([...set].filter((s) => !seqs.includes(s))));
			}, FRESH_MS);
			timers.add(timer);
		};
		const mark = (seqs: number[]) => {
			setFresh((set) => new Set([...set, ...seqs]));
			if (document.hidden) unseen.push(...seqs);
			else fade(seqs);
		};
		const onVisible = () => {
			if (document.hidden || unseen.length === 0) return;
			fade(unseen);
			unseen = [];
		};
		const loadFirst = async (): Promise<void> => {
			const page = await read(`limit=${pageSize}`);
			if (cancelled) return;
			cursor = page.cursor;
			show(page.messages);
			setHasOlder(page.messages.length === pageSize);
			setLoaded(true);
			// A text may have arrived during the read.
			again = true;
		};
		const loadNewer = async (after: number): Promise<void> => {
			const page = await read(`after=${after}&limit=${CATCH_UP}`);
			if (cancelled) return;
			cursor = page.cursor;
			const next = merge(list, page.messages.slice().reverse(), "top");
			show(next.list);
			if (next.added.length > 0) mark(next.added.map((m) => m.seq));
			if (page.messages.length === CATCH_UP) again = true;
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
					await (cursor === null ? loadFirst() : loadNewer(cursor));
				} while (again && !cancelled);
				if (!cancelled) setError(null);
			} catch (reason) {
				if (!cancelled) setError(errorText(reason));
			} finally {
				busy = false;
			}
		};
		const loadOlder = async (): Promise<void> => {
			const oldest = list.at(-1)?.seq;
			if (oldest === undefined || older) return;
			older = true;
			setLoadingOlder(true);
			setOlderError(null);
			try {
				const page = await read(`before=${oldest}&limit=${pageSize}`);
				if (cancelled) return;
				setHasOlder(page.messages.length === pageSize);
				show(merge(list, page.messages, "bottom").list);
			} catch (reason) {
				if (!cancelled) setOlderError(errorText(reason));
			} finally {
				older = false;
				if (!cancelled) setLoadingOlder(false);
			}
		};
		show([]);
		setLoaded(false);
		setError(null);
		setHasOlder(false);
		setLoadingOlder(false);
		setOlderError(null);
		setFresh(new Set());
		const onChange = () => void catchUp();
		now.current = { retry: onChange, loadOlder: () => void loadOlder() };
		onChange();
		window.addEventListener(MESSAGE_EVENT, onChange);
		window.addEventListener(STREAM_OPEN_EVENT, onChange);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			cancelled = true;
			for (const timer of timers) clearTimeout(timer);
			document.removeEventListener("visibilitychange", onVisible);
			window.removeEventListener(MESSAGE_EVENT, onChange);
			window.removeEventListener(STREAM_OPEN_EVENT, onChange);
		};
	}, [path, pageSize]);
	const retry = useCallback(() => now.current.retry(), []);
	const loadOlder = useCallback(() => now.current.loadOlder(), []);
	return {
		messages,
		loaded,
		error,
		retry,
		loadOlder: hasOlder ? loadOlder : null,
		loadingOlder,
		olderError,
		fresh,
	};
}
