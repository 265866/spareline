// Who this tab works for, and since when. Reads, queued work and what was
// typed all ask here before they change anything.

// One per session: it moves on when a session starts, and when it ends.
let session = 0;
// One per person: the same person who signs in again after a session ran
// out is still the same. A sign-out, or another name, makes a new one.
let person = 0;
let name: string | null = null;

// One for all that was asked for up to a sign-out, and for each session.
let turn = 0;
let isLeaving = false;

type Forget = () => void;
const forgets = new Set<Forget>();
const endings = new Set<Forget>();

// The session that asked is over, so its answer or its turn means nothing.
export class SessionOver extends Error {}

// Something the person asked for was not sent, because they were leaving.
export class NotSent extends Error {}

// What a press or a key belongs to. Whoever sends for it later asks first
// whether it still counts.
export const thisTurn = (): number => turn;
export function mustCount(asked: number): void {
	if (isLeaving || asked !== turn)
		throw new NotSent(
			"Not sent, because the session ended or you were signing out.",
		);
}

// From the start of a sign-out nothing more is sent, also when it fails.
export function startLeaving(): void {
	isLeaving = true;
	turn += 1;
}
export function stopLeaving(): void {
	isLeaving = false;
}

export const thisSession = (): number => session;
export const thisPerson = (): number => person;
export const personName = (): string | null => name;

// Runs when what a person typed and did must be gone.
export const onForget = (forget: Forget): void => void forgets.add(forget);
// Runs when any session ends, also one that only ran out.
export const onSessionEnd = (end: Forget): void => void endings.add(end);

export function endSession(): void {
	session += 1;
	turn += 1;
	for (const end of endings) end();
}

export function forgetPerson(): void {
	person += 1;
	name = null;
	for (const forget of forgets) forget();
}

export function startSession(as: string): void {
	endSession();
	if (name !== null && name !== as) forgetPerson();
	name = as;
}
