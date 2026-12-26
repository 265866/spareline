import { useCallback, useEffect, useState } from "react";
import {
	ApiError,
	api,
	cache,
	errorText,
	readJson,
	request,
	SIGNED_OUT_EVENT,
} from "./api";
import { object } from "./shape";
import * as shapes from "./shapes";

export type Session =
	| { state: "loading" }
	| { state: "failed"; error: string }
	| { state: "signed-out"; noUsers: boolean }
	| { state: "signed-in"; name: string };

const signedOut = object<{ noUsers?: boolean }>({});

// Asks the server who is signed in.
async function readSession(): Promise<Session> {
	const response = await request("/auth/me");
	if (!response.ok && response.status !== 401)
		throw new ApiError(
			response.status,
			`The server answered with an error (${response.status}).`,
		);
	const answer = await readJson(response);
	if (!response.ok)
		return {
			state: "signed-out",
			noUsers: signedOut(answer, "").noUsers === true,
		};
	return { state: "signed-in", name: shapes.signedIn(answer, "").user.name };
}

// Who is signed in. Any API call that answers 401 signs the page out, such
// as after the session expired or the password changed elsewhere.
export function useSession() {
	const [session, setSession] = useState<Session>({ state: "loading" });

	const refresh = useCallback(async () => {
		try {
			setSession(await readSession());
		} catch (reason) {
			// A page that is already open stays; its next read asks again.
			setSession((current) =>
				current.state === "loading" || current.state === "failed"
					? { state: "failed", error: errorText(reason) }
					: current,
			);
		}
	}, []);

	useEffect(() => {
		void refresh();
		const signedOut = () => void refresh();
		window.addEventListener(SIGNED_OUT_EVENT, signedOut);
		return () => window.removeEventListener(SIGNED_OUT_EVENT, signedOut);
	}, [refresh]);

	const signIn = useCallback(async (name: string, password: string) => {
		const result = await api("/auth/login", shapes.signedIn, {
			method: "POST",
			body: { name, password },
		});
		cache.clear();
		setSession({ state: "signed-in", name: result.user.name });
	}, []);

	const signOut = useCallback(async () => {
		try {
			await api("/auth/logout", shapes.done, { method: "POST", body: {} });
		} catch (error) {
			if (!(error instanceof ApiError && error.status === 401)) throw error;
		}
		cache.clear();
		setSession({ state: "signed-out", noUsers: false });
	}, []);

	return { session, refresh, signIn, signOut };
}
