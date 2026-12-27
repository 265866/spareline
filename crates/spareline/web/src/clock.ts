import { useSyncExternalStore } from "react";
import { ago } from "./format";

// How often ages are looked at. Only those whose words changed are drawn.
const TICK_MS = 10_000;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick(): void {
	for (const listener of [...listeners]) listener();
}

function follow(): void {
	clearInterval(timer);
	if (listeners.size === 0 || document.hidden) return;
	timer = setInterval(tick, TICK_MS);
}

function onVisible(): void {
	if (!document.hidden) tick();
	follow();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	if (listeners.size === 1) {
		document.addEventListener("visibilitychange", onVisible);
		follow();
	}
	return () => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		document.removeEventListener("visibilitychange", onVisible);
		follow();
	};
}

// "5 min ago", kept up to date. All ages share one timer, and a hidden tab
// has none.
export const useAgo = (at: string): string =>
	useSyncExternalStore(subscribe, () => ago(at));
