import { PergolaProvider } from "pergola";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppLink } from "./router";
import { THEME } from "./theme";

const root = document.getElementById("root");
if (!root) throw new Error("the page has no #root");
createRoot(root).render(
	<PergolaProvider link={AppLink} theme={THEME}>
		<App />
	</PergolaProvider>,
);
// index.html offers Reload when this is missing once the page has loaded.
document.documentElement.dataset.started = "";
