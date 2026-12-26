import type { LinkProps } from "pergola";
import { type MouseEvent, useSyncExternalStore } from "react";

// A tiny pathname router: the server answers every non-API path with the SPA.
const listeners = new Set<() => void>();

function changed(): void {
	for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	window.addEventListener("popstate", listener);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("popstate", listener);
	};
}

// A new page starts at its top. Back and Forward are the browser's, which
// puts the page where it was.
export function navigate(path: string, scroll: "top" | "keep" = "top"): void {
	if (path !== location.pathname + location.search) {
		history.pushState(null, "", path);
		changed();
	}
	if (scroll === "top") window.scrollTo({ top: 0, behavior: "instant" });
}

export function useLocation(): URL {
	return new URL(useSyncExternalStore(subscribe, () => location.href));
}

// Sets or clears one query parameter without adding a history entry.
export function setQuery(name: string, value: string | null): void {
	const url = new URL(location.href);
	if (value === null) url.searchParams.delete(name);
	else url.searchParams.set(name, value);
	history.replaceState(null, "", url);
	changed();
}

export function linkProps(path: string) {
	return {
		href: path,
		onClick: (event: MouseEvent) => {
			if (
				event.metaKey ||
				event.ctrlKey ||
				event.shiftKey ||
				event.altKey ||
				event.button !== 0
			)
				return;
			event.preventDefault();
			navigate(path);
		},
	};
}

// The link that every part of Pergola draws, and the pages use for their own.
export function AppLink({ href, scroll, onClick, ...rest }: LinkProps) {
	return (
		<a
			{...rest}
			href={href}
			onClick={(event) => {
				onClick?.(event);
				if (
					event.defaultPrevented ||
					event.metaKey ||
					event.ctrlKey ||
					event.shiftKey ||
					event.altKey ||
					event.button !== 0
				)
					return;
				event.preventDefault();
				navigate(href, scroll);
			}}
		/>
	);
}
