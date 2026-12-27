import { expect, test } from "bun:test";
import { isLeaveKey } from "./leave-key";

const press = (key: string, code: string, held: object = { ctrlKey: true }) =>
	isLeaveKey({
		key,
		code,
		ctrlKey: false,
		altKey: false,
		metaKey: false,
		shiftKey: false,
		...held,
	});

test("Control and M leave the screen, whatever the keyboard writes", () => {
	expect(press("m", "KeyM")).toBe(true);
	expect(press("M", "KeyM")).toBe(true);
	// AZERTY has M beside L, and a Cyrillic layout has no M.
	expect(press("m", "Semicolon")).toBe(true);
	expect(press("ь", "KeyM")).toBe(true);
});

test("every other key stays the phone's or the browser's", () => {
	expect(press("m", "KeyM", {})).toBe(false);
	expect(press("m", "KeyM", { ctrlKey: true, shiftKey: true })).toBe(false);
	expect(press("m", "KeyM", { ctrlKey: true, altKey: true })).toBe(false);
	expect(press("v", "KeyV")).toBe(false);
	expect(press("Tab", "Tab", {})).toBe(false);
	expect(press("Escape", "Escape", {})).toBe(false);
});
