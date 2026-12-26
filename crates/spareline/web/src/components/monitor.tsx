import { CircleAlert, RefreshCw, ShieldCheck, Wand2 } from "lucide-react";
import {
	Button,
	Callout,
	confirm,
	ErrorState,
	MetaRow,
	NeedsYouList,
	RelativeTime,
	useFormat,
} from "pergola";
import { cache, type StatusView, send } from "../api";
import {
	alertText,
	bannerAlerts,
	needsSetup,
	provisionNote,
	safetyStatus,
} from "../phone-status";
import { checkReport, provisionReport } from "../shapes";
import { useStatus } from "../status";
import { dismissTask, runTask, useTask } from "../tasks";

// Shown at the top of the Phones page only while there are alerts the phone
// cards do not already show.
export function MonitorAlerts() {
	const { data, error, reload } = useStatus();
	const resultsFor = (serial: string) =>
		data?.phones.find((phone) => phone.serial === serial)?.policy?.check
			?.results;
	return (
		<>
			{error && (
				<ErrorState
					look="line"
					title="Could not load the phone status"
					error={error}
					onRetry={reload}
				/>
			)}
			<NeedsYouList
				title="What needs attention"
				empty={null}
				stale={error !== null}
				items={bannerAlerts(data?.alerts ?? [], resultsFor).map((alert) => ({
					id: alert.key,
					severity: alert.severity,
					code: alert.serial,
					since: alert.since,
					title: alertText(alert, resultsFor(alert.serial)),
				}))}
			/>
		</>
	);
}

type Action = "check" | "provision";
const taskOf = (serial: string, action: Action) => `${action}:${serial}`;
const isSeen = () =>
	location.pathname === "/" || location.pathname === "/phones";

function act(serial: string, action: Action): void {
	const other = action === "check" ? "provision" : "check";
	dismissTask(taskOf(serial, other));
	void runTask(taskOf(serial, action), {
		work: async () => {
			// A JSON body makes the request one a cross-site form cannot send.
			const path = `/phones/${encodeURIComponent(serial)}/${action}`;
			const init = { method: "POST", body: {} };
			try {
				await (action === "check"
					? send(path, checkReport, init)
					: send(path, provisionReport, init));
			} finally {
				// Busy until the phone's new state is on screen.
				await cache.invalidate("/status").catch(() => {});
			}
		},
		failed:
			action === "check"
				? `Could not check ${serial}`
				: `Could not set up ${serial}`,
		isSeen,
	});
}

// What Set up does comes from the server's profile, the loss of data too.
async function askToSetUp(
	phone: { serial: string; title: string },
	profile: NonNullable<StatusView["profile"]>,
): Promise<void> {
	const isConfirmed = await confirm({
		title: `Set up this phone with the ${profile.name} profile?`,
		facts: [{ label: "Phone", value: `${phone.title}, ${phone.serial}` }],
		body: (
			<ul className="bullets">
				{profile.setUp.map((line) => (
					<li key={line}>{line}</li>
				))}
			</ul>
		),
		warning: profile.removesApps
			? "Removing an app deletes its data. The app can be reinstalled later, but its data cannot be restored."
			: undefined,
		action: "Set up phone",
		tone: profile.removesApps ? "danger" : "normal",
	});
	if (isConfirmed) act(phone.serial, "provision");
}

// The monitor's part of a phone card: the data alarm, "Policy OK" or only
// the rules the phone fails, and Set up phone while it is not set up yet.
export function PhoneMonitor({
	serial,
	title,
}: {
	serial: string;
	title: string;
}) {
	const monitor = useStatus();
	const format = useFormat();
	const checking = useTask(taskOf(serial, "check"));
	const provisioning = useTask(taskOf(serial, "provision"));
	const entry = monitor.data?.phones.find((phone) => phone.serial === serial);
	const profile = monitor.data?.profile ?? null;
	if (!entry || !profile) return null;
	const policy = entry.policy;
	const check = policy?.check;
	const status = safetyStatus(check);
	const over = check?.usage.filter((sim) => sim.over) ?? [];
	const provision = policy?.provision;
	const note = provisionNote(provision);
	const isOnline = entry.status === "online";
	const isIdle = !checking.running && !provisioning.running;
	const isSettingUp = provisioning.running || policy?.busy === "provision";
	const showSetup =
		isSettingUp || (isOnline && check != null && needsSetup(check.results));
	return (
		<div className="monitor">
			{policy?.dataAlarm && (
				<Callout tone="danger" solid>
					Mobile data used:{" "}
					{over
						.map(
							(sim) =>
								`SIM ${sim.slot === null ? `sub ${sim.subId}` : sim.slot + 1} ${format.bytes(sim.rx + sim.tx)}`,
						)
						.join(", ")}{" "}
					in 24 h. Data was turned off again.
				</Callout>
			)}
			<div className="monitor-line">
				<MetaRow>
					{status.kind === "unchecked" ? (
						<span className="muted">Policy not checked yet</span>
					) : status.kind === "ok" ? (
						<span className="policy-ok">
							<ShieldCheck size={15} /> Policy OK
						</span>
					) : (
						<b>
							Policy: {status.problems.length} problem
							{status.problems.length === 1 ? "" : "s"}
						</b>
					)}
					{status.kind === "ok" && (
						<span className="muted">{status.rules} rules pass</span>
					)}
					{check && (
						<RelativeTime className="muted" at={check.at} prefix="checked" />
					)}
				</MetaRow>
				<span className="monitor-actions">
					<Button
						size="sm"
						icon={<RefreshCw size={12} />}
						busy={checking.running || policy?.busy === "check"}
						disabled={!isOnline || !isIdle}
						onClick={() => act(serial, "check")}
					>
						Check now
					</Button>
					{showSetup && (
						<Button
							size="sm"
							icon={<Wand2 size={12} />}
							busy={isSettingUp}
							disabled={!isOnline || !isIdle}
							onClick={() => void askToSetUp({ serial, title }, profile)}
						>
							Set up phone
						</Button>
					)}
				</span>
			</div>
			{status.kind === "problems" && (
				<ul className="problems">
					{status.problems.map((problem) => (
						<li key={problem.id} data-severity={problem.severity}>
							<CircleAlert size={15} />
							<span>{problem.text}</span>
						</li>
					))}
				</ul>
			)}
			{note && (
				<p className="failed">
					{note} (<RelativeTime at={provision?.at} />)
				</p>
			)}
			{(["check", "provision"] as const).map((action) => {
				const { error } = action === "check" ? checking : provisioning;
				return (
					error && (
						<Callout
							key={action}
							tone="danger"
							look="line"
							onDismiss={() => dismissTask(taskOf(serial, action))}
						>
							{error}
						</Callout>
					)
				);
			})}
		</div>
	);
}
