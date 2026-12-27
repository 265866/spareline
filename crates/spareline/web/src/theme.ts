import type { ThemeOptions } from "pergola";

// Where the theme choice is kept. The script in index.html reads the same key
// before the first paint.
export const THEME = {
	storageKey: "spareline.theme",
} as const satisfies ThemeOptions;
