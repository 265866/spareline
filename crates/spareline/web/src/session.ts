import { cancelConfirm, clearToasts } from "pergola";
import { useCallback, useEffect, useState } from "react";
import {
	endSession,
	forgetPerson,
	onForget,
	onSessionEnd,
	personName,
	startSession,
	thisSession,
} from "./account";
import {
	ApiError,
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
	// Somebody was signed in, and the session ended without a sign-out.
	| { state: "signed-out"; noUsers: boolean; ranOut: boolean }
	| { state: "signed-in"; name: string };

onSessionEnd(cancelConfirm);
onForget(clearToasts);

const signedOut = object<{ noUsers?: boolean }>({});

type Answer = { name: string } | { noUsers: boolean };

// Asks the server who is signed in.
async function readSession(): Promise<Answer> {
	const response = await request("/auth/me");
	if (!response.ok && response.status !== 401)
		throw new ApiError(
			response.status,
			`The server answered with an error (${response.status}).`,
		);
	const answer = await readJson(response);
	if (!response.ok) return { noUsers: signedOut(answer, "").noUsers === true };
	return { name: shapes.signedIn(answer, "").user.name };
}

async function post(path: string, body: unknown): Promise<Response> {
	const response = await request(path, { method: "POST", body });
	if (response.ok) return response;
	const answer = object<{ error?: unknown }>({})(await readJson(response), "");
	throw new ApiError(
		response.status,
		typeof answer.error === "string" ? answer.error : response.statusText,
	);
}

// One question or sign-out at a time. Who asks meanwhile gets its answer.
let asking: Promise<void> | null = null;
let leaving: Promise<void> | null = null;

// Who is signed in. Any API call that answers 401 has this ask again, such
// as after the session ran out or the password changed elsewhere.
export function useSession() {
	const [session, setSession] = useState<Session>({ state: "loading" });

	const refresh = useCallback(() => {
		// The event stream ends with the session, before the sign-out answers.
		if (leaving) return leaving.catch(() => {});
		asking ??= (async () => {
			const asked = thisSession();
			// A sign-in or sign-out meanwhile knows better.
			const isOld = () => asked !== thisSession();
			try {
				const answer = await readSession();
				if (isOld()) return;
				if ("name" in answer) {
					if (personName() !== answer.name) startSession(answer.name);
					setSession({ state: "signed-in", name: answer.name });
					return;
				}
				const ranOut = personName() !== null;
				endSession();
				setSession({ state: "signed-out", noUsers: answer.noUsers, ranOut });
			} catch (reason) {
				if (isOld()) return;
				// A page that is already open stays; its next read asks again.
				setSession((current) =>
					current.state === "loading" || current.state === "failed"
						? { state: "failed", error: errorText(reason) }
						: current,
				);
			}
		})().finally(() => {
			asking = null;
		});
		return asking;
	}, []);

	useEffect(() => {
		void refresh();
		const onHint = () => void refresh();
		window.addEventListener(SIGNED_OUT_EVENT, onHint);
		return () => window.removeEventListener(SIGNED_OUT_EVENT, onHint);
	}, [refresh]);

	const signIn = useCallback(async (name: string, password: string) => {
		const response = await post("/auth/login", { name, password });
		const { user } = shapes.signedIn(await readJson(response), "");
		startSession(user.name);
		setSession({ state: "signed-in", name: user.name });
	}, []);

	const signOut = useCallback(() => {
		leaving ??= (async () => {
			try {
				const response = await post("/auth/logout", {});
				shapes.done(await readJson(response), "");
			} catch (reason) {
				if (!(reason instanceof ApiError && reason.status === 401))
					throw reason;
			}
			endSession();
			forgetPerson();
			setSession({ state: "signed-out", noUsers: false, ranOut: false });
		})().finally(() => {
			leaving = null;
		});
		return leaving;
	}, []);

	return { session, refresh, signIn, signOut };
}
