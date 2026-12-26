import { cache, confirmed, type NumberView, send } from "./api";
import { numberView } from "./shapes";
import { inTurn } from "./tasks";

export const NUMBERS = "/numbers";
export const numberPath = (id: string | number) =>
	`${NUMBERS}/${encodeURIComponent(id)}`;

// Edits a number, one edit after another, and puts the server's answer on
// screen wherever the number shows.
export function saveNumber(
	id: number,
	patch: { note?: string; e164?: string | null },
): Promise<void> {
	return inTurn(`number:${id}`, async () => {
		const saved = await send(numberPath(id), numberView, {
			method: "PATCH",
			body: patch,
		});
		confirmed<{ numbers: NumberView[] }>(NUMBERS, ({ numbers }) => ({
			numbers: numbers.map((one) => (one.id === id ? saved : one)),
		}));
		confirmed<NumberView>(numberPath(id), () => saved);
		void cache.invalidate("/phones").catch(() => {});
	});
}

// Whether the page on screen shows this number.
export const showsNumber = (id: number): boolean =>
	location.pathname === NUMBERS || location.pathname === numberPath(id);
