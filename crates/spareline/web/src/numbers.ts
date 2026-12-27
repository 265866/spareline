import { thisSession } from "./account";
import { api, cache, confirmed, type NumberView, send } from "./api";
import { toE164 } from "./phone-number";
import type { Shape } from "./shape";
import { BadAnswer } from "./shape";
import { numberView } from "./shapes";

export const NUMBERS = "/numbers";
export const numberPath = (id: string | number) =>
	`${NUMBERS}/${encodeURIComponent(id)}`;

// Reads one number. An answer about another one is no answer.
export const numberOf =
	(id: number): Shape<NumberView> =>
	(value, at) => {
		const number = numberView(value, at);
		if (number.id !== id)
			throw new BadAnswer("The server answered about another number.");
		return number;
	};

// Finds the record that carries a number written in an address.
export const numberNamed =
	(name: string): Shape<NumberView> =>
	(value, at) => {
		const number = numberView(value, at);
		if (number.e164 !== toE164(name))
			throw new BadAnswer("The server answered about another number.");
		return number;
	};

// Sent on the window with the saved number, for lists that quote it.
export const NUMBER_EVENT = "number-saved";

export type NumberPatch = { note: string } | { e164: string | null };

export function holds(number: NumberView, patch: NumberPatch): boolean {
	if ("note" in patch) return number.note === patch.note;
	if (patch.e164 === null)
		return number.source !== "manual" && number.e164 === number.detectedE164;
	return number.source === "manual" && number.e164 === toE164(patch.e164);
}

// Puts what the server confirmed on screen wherever the number shows.
function show(saved: NumberView): void {
	confirmed<{ numbers: NumberView[] }>(NUMBERS, ({ numbers }) => ({
		numbers: numbers.map((one) => (one.id === saved.id ? saved : one)),
	}));
	confirmed<NumberView>(numberPath(saved.id), () => saved);
	void cache.invalidate("/phones").catch(() => {});
	window.dispatchEvent(
		new CustomEvent<NumberView>(NUMBER_EVENT, { detail: saved }),
	);
}

// What a record's edits wait for each other by.
export const recordOf = (id: number): string => `number:${id}`;

export async function saveNumber(
	id: number,
	patch: NumberPatch,
	turn: number,
): Promise<void> {
	const session = thisSession();
	const saved = await send(
		numberPath(id),
		numberView,
		(answer): answer is NumberView => answer.id === id && holds(answer, patch),
		{ method: "PATCH", body: patch, turn },
	);
	// The screens of a later session read for themselves.
	if (session === thisSession()) show(saved);
}

// What came of an edit whose answer was unclear.
export async function settleNumber(
	id: number,
	patch: NumberPatch,
): Promise<true | null> {
	const number = await api(numberPath(id), numberOf(id));
	show(number);
	return holds(number, patch) ? true : null;
}

// Whether the page on screen is the one of this number.
export const isNumberOpen = (id: number): boolean =>
	location.pathname === numberPath(id);
// Whether the page on screen shows this number's note.
export const isNoteOpen = (id: number): boolean =>
	location.pathname === NUMBERS || isNumberOpen(id);
