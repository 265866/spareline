// Reads one value of an answer, and throws a BadAnswer when it is not what
// the page needs. So a wrong answer counts as a failed read, and never
// replaces what is on screen.
export type Shape<T> = (value: unknown, at: string) => T;

export class BadAnswer extends Error {}

export function refuse(at: string, wanted: string): never {
	throw new BadAnswer(
		`The server sent an answer this page cannot read: ${at || "it"} is not ${wanted}.`,
	);
}

export const text: Shape<string> = (value, at) =>
	typeof value === "string" ? value : refuse(at, "text");

export const number: Shape<number> = (value, at) =>
	typeof value === "number" && Number.isFinite(value)
		? value
		: refuse(at, "a number");

// An id, a place in a list or a count.
export const integer: Shape<number> = (value, at) =>
	Number.isSafeInteger(value) && (value as number) >= 0
		? (value as number)
		: refuse(at, "a whole number");

export const time: Shape<string> = (value, at) =>
	typeof value === "string" &&
	/^\d{4}-\d\d-\d\dT/.test(value) &&
	!Number.isNaN(Date.parse(value))
		? value
		: refuse(at, "a time");

export const flag: Shape<boolean> = (value, at) =>
	typeof value === "boolean" ? value : refuse(at, "true or false");

// A state this page may not know yet, which it then shows by its own name.
export const state = <T extends string>() => text as Shape<string> as Shape<T>;

// One of the words the page knows, or `other` for any other word.
export const word =
	<T extends string>(words: readonly T[], other: T): Shape<T> =>
	(value, at) =>
		words.find((one) => one === text(value, at)) ?? other;

export const nullable =
	<T>(shape: Shape<T>): Shape<T | null> =>
	(value, at) =>
		value === null || value === undefined ? null : shape(value, at);

export const list =
	<T>(shape: Shape<T>): Shape<T[]> =>
	(value, at) =>
		Array.isArray(value)
			? value.map((one, index) => shape(one, `${at}[${index}]`))
			: refuse(at, "a list");

// An object with at least these fields. The others stay as they came.
export const object =
	<T>(fields: { [K in keyof T]?: Shape<T[K]> }): Shape<T> =>
	(value, at) => {
		if (typeof value !== "object" || value === null || Array.isArray(value))
			return refuse(at, "an object");
		const given = value as Record<string, unknown>;
		const read: Record<string, unknown> = { ...given };
		for (const [key, shape] of Object.entries(fields))
			read[key] = (shape as Shape<unknown>)(
				given[key],
				at ? `${at}.${key}` : key,
			);
		return read as T;
	};
