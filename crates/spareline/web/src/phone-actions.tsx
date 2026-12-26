import { cancelConfirm, confirm, toast } from "pergola";
import { thisSession } from "./account";
import { api, confirmed, type StatusView, send, Unclear } from "./api";
import type { CheckReportView, ProvisionReportView } from "./api-types";
import { needsSetup } from "./phone-status";
import * as shapes from "./shapes";
import { latestStatus } from "./status";
import { dismissTask, isRunning, runTask } from "./tasks";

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

// Sends a check or a set-up. The report that answers it does not name the
// phone, so it counts once the phone's own status has it too.
export function act(serial: string, action: Action): void {
	const other = action === "check" ? "provision" : "check";
	if (isRunning(actionKey(serial, other))) return;
	dismissTask(actionKey(serial, other));
	const path = `/phones/${encodeURIComponent(serial)}/${action}`;
	const before = reportOf(latestStatus.get(), serial, action)?.at;
	const isNew = (report: Report | null): report is Report =>
		report !== null && report.at !== before;
	void runTask<Report>(actionKey(serial, action), {
		work: async () => {
			const report = await send<Report, Report>(
				path,
				action === "check" ? shapes.checkReport : shapes.provisionReport,
				(answer): answer is Report =>
					isNew(answer) &&
					(!("reason" in answer) || answer.reason === "manual"),
				// A JSON body makes the request one a cross-site form cannot send.
				// It waits, because a phone may take minutes.
				{ method: "POST", body: {}, limit: null },
			);
			// Busy until the phone's new state is on screen.
			const status = await readStatus().catch(() => null);
			if (!status) return report;
			show(status);
			if (!isNew(reportOf(status, serial, action)))
				throw new Unclear("The phone's status does not show it.");
			return report;
		},
		settle: async () => {
			const status = await readStatus();
			show(status);
			const report = reportOf(status, serial, action);
			if (isNew(report)) return report;
			// The server queues it behind the phone's other work.
			if (phoneIn(status, serial)?.policy?.busy)
				throw new Error("The phone is still busy.");
			return null;
		},
		failed:
			action === "check"
				? `Could not check ${serial}`
				: `Could not set up ${serial}`,
		isSeen,
		done: (report) => {
			// The phone's card says all of this, where it is on screen.
			if (isSeen()) return;
			const failing = report.results.filter(({ ok }) => !ok).length;
			if (report.error)
				toast({
					tone: "danger",
					about: actionKey(serial, action),
					title:
						action === "check"
							? `The check of ${serial} failed`
							: `Setting up ${serial} failed`,
					detail: report.error,
				});
			else if (failing > 0)
				toast({
					tone: "warning",
					about: actionKey(serial, action),
					title:
						action === "check"
							? `${serial} was checked`
							: `${serial} was set up, and not all of it holds`,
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

const asking = new Set<string>();

// Asks with the server's own words, read before the question and again before
// the answer is sent. If they change, also while the question is open, it
// asks anew, so nobody agrees to what they have not read.
export async function askToSetUp(phone: {
	serial: string;
	title: string;
}): Promise<void> {
	const { serial } = phone;
	if (asking.has(serial)) return;
	asking.add(serial);
	const session = thisSession();
	try {
		let facts = setupFacts(await readStatus(), serial);
		let hasChanged = false;
		while ("profile" in facts) {
			const shown: SetupFacts = facts;
			let changedTo: SetupFacts | null = null;
			const unwatch = latestStatus.subscribe(() => {
				const status = latestStatus.get();
				if (!status || changedTo) return;
				const now = setupFacts(status, serial);
				if (isSameQuestion(now, shown)) return;
				changedTo = now;
				cancelConfirm();
			});
			const askedAt = performance.now();
			const isAgreed = await ask(phone, shown.profile, hasChanged).finally(
				unwatch,
			);
			if (session !== thisSession()) return;
			if (!isAgreed && !changedTo) return;
			const isTooSoon = hasChanged && performance.now() - askedAt < TOO_SOON_MS;
			facts = changedTo ?? setupFacts(await readStatus(), serial);
			if (session !== thisSession()) return;
			if (isAgreed && !isTooSoon && isSameQuestion(facts, shown)) {
				act(serial, "provision");
				return;
			}
			hasChanged = true;
		}
		if ("reason" in facts)
			toast({
				tone: "info",
				about: serial,
				title: `${serial} was not set up`,
				detail: facts.reason,
				duration: 8000,
			});
	} catch (reason) {
		if (session !== thisSession()) return;
		toast({
			tone: "danger",
			about: serial,
			title: `${serial} was not set up`,
			detail: `What Set up phone does could not be read. ${reason instanceof Error ? reason.message : reason}`,
		});
	} finally {
		asking.delete(serial);
	}
}
