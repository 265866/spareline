import { expect, test } from "bun:test";
import { themeScript } from "pergola/theme-script";
import { THEME } from "./theme";

test("index.html sets the theme with Pergola's script and the app's key", async () => {
	const page = await Bun.file(`${import.meta.dir}/../index.html`).text();
	expect(page).toContain(`<script>\n${themeScript(THEME)}</script>`);
});
