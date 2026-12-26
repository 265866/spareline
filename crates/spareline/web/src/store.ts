import { useSyncExternalStore } from "react";

// Something that outlasts the page it was made on, until the tab closes:
// work under way, how it ended, what is typed.
export type Store<T> = {
	get: () => T;
	set: (value: T) => void;
	use: () => T;
	subscribe: (listener: () => void) => () => void;
};

export function createStore<T>(initial: T): Store<T> {
	let value = initial;
	const listeners = new Set<() => void>();
	const subscribe = (listener: () => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	};
	const get = () => value;
	return {
		get,
		set(next) {
			value = next;
			for (const listener of [...listeners]) listener();
		},
		use: () => useSyncExternalStore(subscribe, get, () => initial),
		subscribe,
	};
}
