import { cancelConfirm, confirm, toast } from "pergola";
import { onForget, thisTurn } from "./account";
import {
	api,
	confirmed,
	errorText,
	type StatusView,
	send,
	Unclear,
} from "./api";
import type { CheckReportView, ProvisionReportView } from "./api-types";
import { watchAnswers } from "./freshness";
import { needsSetup } from "./phone-status";
import * as shapes from "./shapes";
import { latestStatus } from "./status";
import { createStore } from "./store";
import { dismissTask, isRunning, runTask, taskOf, Unknown } from "./tasks";

export type Action = "check" | "provision";
export const actionKey = (serial: string, action: Action) =>
	`${action}:${serial}`;

const isSeen = () =>
	location.pathname === "/" || location.pathname === "/phones";
const readStatus = () => api<StatusView>("/status", shapes.status);
// Puts a status that was just read on screen.
const show = (status: StatusView) =>
	confirmed<StatusView>("/status", () => status);
const phoneIn = (status: StatusView | undefined, serial: string) =>
	status?.phones.find((phone) => phone.serial === serial);

type Report = CheckReportView | ProvisionReportView;

function reportOf(
	status: StatusView | undefined,
	serial: string,
	action: Action,
): Report | null {
	return phoneIn(status, serial)?.policy?.[action] ?? null;
}

const timeOf = (report: Report | null | undefined): number =>
	report ? Date.parse(report.at) : 0;

// Why the last try failed on the phone, by the action's key. The action says
// so itself, and no later read takes it back. Somebody has to dismiss it.
export type Failure = { at: string; reason: string };
const failures = createStore<ReadonlyMap<string, Failure>>(new Map());
onForget(() => failures.set(new Map()));
export const useFailure = (key: string): Failure | undefined =>
	failures.use().get(key);

export function dismissAction(key: string): void {
	const next = new Map(failures.get());
	next.delete(key);
	failures.set(next);
	dismissTask(key);
}

const WORDS = {
	check: {
		failed: (serial: string) => `The check of ${serial} failed`,
		unsent: (serial: string) => `Could not check ${serial}`,
		partly: (serial: string) => `${serial} was checked`,
	},
	provision: {
		failed: (serial: string) => `Setting up ${serial} failed`,
		unsent: (serial: string) => `Could not set up ${serial}`,
		partly: (serial: string) => `${serial} was set up, and not all of it holds`,
	},
};

// How often a status may miss a report the server gave, before nobody can
// say any more whether it holds.
const MAX_MISSES = 5;

// Sends a check or a set-up. The report that answers it does not name the
// phone, so a good one counts once the phone's own status has it, or a later
// one. A report of a failure is told whatever the status says.
export function act(serial: string, action: Action): void {
	const key = actionKey(serial, action);
	const other = actionKey(serial, action === "check" ? "provision" : "check");
	if (isRunning(other) || isRunning(key) || taskOf(key).unclear) return;
	dismissAction(other);
	dismissAction(key);
	const words = WORDS[action];
	const before = timeOf(reportOf(latestStatus.get(), serial, action));
	let given: Report | null = null;
	let misses = 0;

	const verify = async (): Promise<Report> => {
		const status = await readStatus();
		show(status);
		const known = reportOf(status, serial, action);
		if (given && timeOf(known) >= timeOf(given)) return given;
		// Without a report of its own, any set-up since then settles it, and only
		// a check that somebody asked for.
		if (
			!given &&
			known &&
			timeOf(known) > before &&
			(!("reason" in known) || known.reason === "manual")
		)
			return known;
		// The server queues it behind the phone's other work.
		if (phoneIn(status, serial)?.policy?.busy) throw new Error("Still busy.");
		misses += 1;
		if (misses < MAX_MISSES) throw new Error("Not there yet.");
		throw new Unknown(
			given
				? "The server answered that it was done, and the phone's status does not show it."
				: "Nobody can say whether it was done, wholly or in part. Look at the phone's rules before you try again.",
		);
	};
	void runTask<Report>(key, {
		work: async (at) => {
			given = await send<Report, Report>(
				`/phones/${encodeURIComponent(serial)}/${action}`,
				action === "check" ? shapes.checkReport : shapes.provisionReport,
				(answer): answer is Report =>
					timeOf(answer) > before &&
					(!("reason" in answer) || answer.reason === "manual"),
				// A JSON body makes the request one a cross-site form cannot send.
				// It waits, because a phone may take minutes.
				{ method: "POST", body: {}, limit: null, turn: at },
			);
			if (given.error) {
				// Busy until the phone's new state is on screen, if it can be read.
				await readStatus().then(show, () => {});
				return given;
			}
			return verify().catch(() => {
				throw new Unclear("The phone's status does not show it yet.");
			});
		},
		settle: verify,
		failed: words.unsent(serial),
		isSeen,
		done: (report) => {
			if (report.error) {
				failures.set(
					new Map(failures.get()).set(key, {
						at: report.at,
						reason: report.error,
					}),
				);
				if (!isSeen())
					toast({
						tone: "danger",
						about: key,
						title: words.failed(serial),
						detail: report.error,
					});
				return;
			}
			const failing = report.results.filter(({ ok }) => !ok).length;
			// The phone's card says this, where it is on screen.
			if (failing > 0 && !isSeen())
				toast({
					tone: "warning",
					about: key,
					title: words.partly(serial),
					detail: `${failing} rule${failing === 1 ? "" : "s"} failed.`,
				});
		},
	});
}

type Profile = NonNullable<StatusView["profile"]>;

// What the question is about, or why there is nothing to ask.
export type SetupFacts = { profile: Profile } | { reason: string };

export function setupFacts(
	status: StatusView | undefined,
	serial: string,
): SetupFacts {
	const phone = phoneIn(status, serial);
	if (phone?.status !== "online") return { reason: "The phone is not online." };
	if (!status?.profile) return { reason: "The server has no profile now." };
	if (phone.policy?.busy === "provision")
		return { reason: "It is being set up already." };
	const check = phone.policy?.check;
	if (check && !needsSetup(check.results))
		return { reason: "It is set up already." };
	const { name, setUp, removesApps } = status.profile;
	return { profile: { name, setUp: [...setUp], removesApps } };
}

export const isSameQuestion = (a: SetupFacts, b: SetupFacts): boolean =>
	JSON.stringify(a) === JSON.stringify(b);

function ask(
	phone: { serial: string; title: string },
	profile: Profile,
	hasChanged: boolean,
): Promise<boolean> {
	return confirm({
		title: `Set up this phone with the ${profile.name} profile?`,
		facts: [{ label: "Phone", value: `${phone.title}, ${phone.serial}` }],
		body: (
			<>
				{hasChanged && (
					<p>
						<b>What this does has changed. Read it again.</b>
					</p>
				)}
				<p>It applies the profile, then checks every rule:</p>
				<ul className="bullets">
					{profile.setUp.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</>
		),
		warning: profile.removesApps
			? "Removing an app deletes its data. The app can be reinstalled later, but its data cannot be restored."
			: undefined,
		action: "Set up phone",
		tone: profile.removesApps ? "danger" : "normal",
	});
}

// A press this soon after a question changed was meant for the one before.
const TOO_SOON_MS = 600;

// The phones whose question is open, or is being read.
const asking = createStore<ReadonlySet<string>>(new Set());
export const useIsAsking = (serial: string): boolean =>
	asking.use().has(serial);

function setAsking(serial: string, isAsking: boolean): void {
	const next = new Set(asking.get());
	if (isAsking) next.add(serial);
	else next.delete(serial);
	asking.set(next);
}

// Asks with the server's own words, and sends only what was agreed to. From
// the first read until the request goes out it hears every status that comes,
// also one that is older than another. One that says something else has it
// read again, and a question whose words no longer hold is asked anew.
export async function askToSetUp(phone: {
	serial: string;
	title: string;
}): Promise<void> {
	const { serial } = phone;
	if (asking.get().has(serial)) return;
	setAsking(serial, true);
	const turn = thisTurn();
	const isOver = () => turn !== thisTurn();
	const readFacts = async () => setupFacts(await readStatus(), serial);

	let shown: SetupFacts | null = null;
	// Something contradicted the question since it was last read.
	let isDoubted = false;
	let onDoubt = () => {};
	const unwatch = watchAnswers("status", (answer) => {
		const now = setupFacts(answer as StatusView, serial);
		if (!shown || isSameQuestion(now, shown)) return;
		isDoubted = true;
		onDoubt();
	});

	// The question's answer: whether somebody agreed, or what it is now.
	const answerTo = async (
		profile: Profile,
		hasChanged: boolean,
	): Promise<boolean | SetupFacts> => {
		let changedTo: SetupFacts | null = null;
		let isReading = false;
		onDoubt = () => {
			if (isReading) return;
			isReading = true;
			readFacts()
				.then((now) => {
					if (!shown || isSameQuestion(now, shown)) return;
					changedTo = now;
					cancelConfirm();
				})
				// The question stays, and is read again before anything is sent.
				.catch(() => {})
				.finally(() => {
					isReading = false;
				});
		};
		const askedAt = performance.now();
		const isAgreed = await ask(phone, profile, hasChanged);
		onDoubt = () => {};
		if (changedTo) return changedTo;
		// Too soon to have been read, so it is asked once more.
		if (isAgreed && hasChanged && performance.now() - askedAt < TOO_SOON_MS)
			return { profile };
		return isAgreed;
	};

	try {
		let facts = await readFacts();
		let hasChanged = false;
		while ("profile" in facts && !isOver()) {
			shown = facts;
			const answer = await answerTo(facts.profile, hasChanged);
			if (answer === false || isOver()) return;
			hasChanged = true;
			if (answer !== true) {
				facts = answer;
				continue;
			}
			do {
				isDoubted = false;
				facts = await readFacts();
				if (isOver()) return;
			} while (isDoubted && isSameQuestion(facts, shown));
			if (isSameQuestion(facts, shown)) {
				act(serial, "provision");
				return;
			}
		}
		if ("reason" in facts && !isOver())
			toast({
				tone: "info",
				about: serial,
				title: `${serial} was not set up`,
				detail: facts.reason,
				duration: 8000,
			});
	} catch (reason) {
		if (isOver()) return;
		toast({
			tone: "danger",
			about: serial,
			title: `${serial} was not set up`,
			detail: `What Set up phone does could not be read. ${errorText(reason)}`,
		});
	} finally {
		unwatch();
		setAsking(serial, false);
	}
}
