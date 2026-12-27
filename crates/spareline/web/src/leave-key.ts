// The key that leaves the live screen, which sends every other key to the
// phone. The page never sends a key held with Control, so the phone loses
// nothing by it.
export const LEAVE_KEYS = "Control+m";

type Key = Pick<
	KeyboardEvent,
	"key" | "code" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey"
>;

export function isLeaveKey(event: Key): boolean {
	if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
		return false;
	// Where the keyboard writes another script, the key in M's place counts.
	return /^[a-z]$/i.test(event.key)
		? event.key.toLowerCase() === "m"
		: event.code === "KeyM";
}
