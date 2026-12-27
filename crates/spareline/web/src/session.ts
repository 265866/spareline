import { cancelConfirm, clearToasts } from "pergola";
import { useCallback, useEffect, useState } from "react";
import {
	endSession,
	forgetPerson,
	onForget,
	onSessionEnd,
	personName,
	startLeaving,
	startSession,
	stopLeaving,
	thisSession,
} from "./account";
import {
	ApiError,
	errorText,
	jsonOf,
	recheckSession,
	refusal,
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

type Who = { name: string } | { noUsers: boolean };

// Asks the server who is signed in.
async function readSession(): Promise<Who> {
	const answer = await request("/auth/me");
	if (!answer.ok && answer.status !== 401) throw refusal(answer);
	const value = jsonOf(answer);
	if (!answer.ok) return { noUsers: signedOut(value, "").noUsers === true };
	return { name: shapes.signedIn(value, "").user.name };
}

async function post(path: string, body: unknown): Promise<unknown> {
	const answer = await request(path, { method: "POST", body });
	if (!answer.ok) throw refusal(answer);
	return jsonOf(answer);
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
		const answer = await post("/auth/login", { name, password });
		const { user } = shapes.signedIn(answer, "");
		startSession(user.name);
		setSession({ state: "signed-in", name: user.name });
	}, []);

	const signOut = useCallback(() => {
		leaving ??= (async () => {
			startLeaving();
			try {
				shapes.done(await post("/auth/logout", {}), "");
			} catch (reason) {
				if (!(reason instanceof ApiError && reason.status === 401))
					throw reason;
			} finally {
				stopLeaving();
			}
			endSession();
			forgetPerson();
			setSession({ state: "signed-out", noUsers: false, ranOut: false });
		})().finally(() => {
			leaving = null;
		});
		// A sign-out whose answer was lost may have worked.
		leaving.catch(() => recheckSession());
		return leaving;
	}, []);

	return { session, refresh, signIn, signOut };
}
