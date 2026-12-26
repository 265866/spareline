// Which answers still count. A read is about something, such as "numbers/7".
// When something newer has happened to that since the read began, its answer
// is dropped and the read starts again (see api).

// Moves on with every read that begins and every write that ends.
let moment = 0;
// When a write last ended, and when the newest answer taken so far had begun.
const written = new Map<string, number>();
const taken = new Map<string, number>();

// "numbers" is about every record, "numbers/7" about one.
const touches = (a: string, b: string): boolean =>
	a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

function last(moments: ReadonlyMap<string, number>, topics: string[]): number {
	let latest = 0;
	for (const [topic, at] of moments)
		if (at > latest && topics.some((one) => touches(one, topic))) latest = at;
	return latest;
}

export type Topics = {
	// What the answer quotes, so what makes it old.
	about: string[];
	// What a newer answer than this one is newer about. A page of texts is one
	// part of many, and says nothing about the others.
	tells: string | null;
};

// What the answer of an address is about.
export function topicsOf(path: string): Topics {
	const [, root = "", id = "", part = ""] =
		/^\/([^/?]+)(?:\/([^/?]+))?(?:\/([^/?]+))?/.exec(path) ?? [];
	switch (root) {
		case "numbers": {
			// A number in an address may be any record's.
			const isRecord = /^\d+$/.test(id);
			const topic = isRecord ? `numbers/${id}` : "numbers";
			const isWhole = part === "" && (isRecord || id === "");
			return { about: [topic], tells: isWhole ? topic : null };
		}
		case "messages":
			return { about: ["numbers"], tells: null };
		// A check and a set-up change what the status says of the phone.
		case "phones":
			return part
				? { about: ["status"], tells: null }
				: { about: ["phones", "numbers"], tells: "phones" };
		default:
			return { about: [root], tells: root };
	}
}

export function begin(): number {
	moment += 1;
	return moment;
}

// A write ended, well or in doubt, so whatever began before it is old.
export function wrote(path: string): void {
	const now = begin();
	for (const topic of topicsOf(path).about) written.set(topic, now);
}

export const isOvertaken = ({ about }: Topics, began: number): boolean =>
	last(written, about) > began || last(taken, about) > began;

export function take({ tells }: Topics, began: number): void {
	if (tells) taken.set(tells, Math.max(began, taken.get(tells) ?? 0));
}

type Watcher = (answer: unknown) => void;
const watchers = new Map<string, Set<Watcher>>();

// Tells of every answer about something, those that are dropped too: for a
// step that cannot be undone, any contradiction is a reason to read again.
export function watchAnswers(topic: string, watcher: Watcher): () => void {
	const all = watchers.get(topic) ?? new Set();
	watchers.set(topic, all.add(watcher));
	return () => void all.delete(watcher);
}

export function tell({ tells }: Topics, answer: unknown): void {
	for (const watcher of [...(watchers.get(tells ?? "") ?? [])]) watcher(answer);
}
