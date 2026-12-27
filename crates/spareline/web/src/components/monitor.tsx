import { CircleAlert, RefreshCw, ShieldCheck, Wand2 } from "lucide-react";
import {
	Button,
	Callout,
	CodeText,
	ErrorState,
	List,
	MetaRow,
	Section,
	SeverityTag,
	Skeleton,
	useFormat,
} from "pergola";
import { useState } from "react";
import type { AlertView } from "../api-types";
import {
	type Action,
	act,
	actionKey,
	askToSetUp,
	dismissAction,
	useFailure,
	useIsAsking,
} from "../phone-actions";
import {
	alertText,
	bannerAlerts,
	needsSetup,
	provisionNote,
	safetyStatus,
} from "../phone-status";
import { useStatus } from "../status";
import { type Task, useTask } from "../tasks";
import { Ago } from "./when";

// One alert in one line, or two where the page is narrow. A sentence that
// does not fit is cut, and pressing it shows all of it.
function Alert({ alert, text }: { alert: AlertView; text: string }) {
	const [isOpen, setOpen] = useState(false);
	return (
		<li className="alert" data-severity={alert.severity}>
			<CircleAlert size={15} />
			<button
				type="button"
				className="alert-text"
				aria-expanded={isOpen}
				title={text}
				onClick={() => setOpen(!isOpen)}
			>
				{text}
			</button>
			<span className="alert-facts">
				<SeverityTag severity={alert.severity} />
				<CodeText muted overflow="nowrap">
					{alert.serial}
				</CodeText>
				<Ago at={alert.since} label="Since" />
			</span>
		</li>
	);
}

// Shown at the top of the Phones page only while there are alerts the phone
// cards do not already show. When they come after the phones, they take the
// one line that was kept for them, and open from there, so nothing moves
// under a finger.
export function MonitorAlerts({ isLate }: { isLate: boolean }) {
	const [isOpen, setOpen] = useState(false);
	const { data, error, reload } = useStatus();
	const resultsFor = (serial: string) =>
		data?.phones.find((phone) => phone.serial === serial)?.policy?.check
			?.results;
	const alerts = bannerAlerts(data?.alerts ?? [], resultsFor);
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
			{isLate && (data || !error) && (
				<div className="late-alerts">
					{!data ? (
						<Skeleton height={20} width={220} />
					) : alerts.length === 0 ? (
						<span className="muted">
							Nothing else needs attention{error && ", as last read"}
						</span>
					) : (
						<Button
							size="sm"
							icon={<CircleAlert size={14} />}
							aria-expanded={isOpen}
							onClick={() => setOpen(!isOpen)}
						>
							{alerts.length === 1
								? "1 thing needs attention"
								: `${alerts.length} things need attention`}
							{error && ", as last read"}
						</Button>
					)}
				</div>
			)}
			{alerts.length > 0 && (!isLate || isOpen) && (
				<Section
					title="What needs attention"
					count={alerts.length}
					stale={error !== null}
				>
					<List label="What needs attention">
						{alerts.map((alert) => (
							<Alert
								key={alert.key}
								alert={alert}
								text={alertText(alert, resultsFor(alert.serial))}
							/>
						))}
					</List>
				</Section>
			)}
		</>
	);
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
	const checking = useTask(actionKey(serial, "check"));
	const provisioning = useTask(actionKey(serial, "provision"));
	const isAsking = useIsAsking(serial);
	if (!monitor.data && !monitor.error) return <Skeleton height={28} />;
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
	const isIdle =
		![checking, provisioning].some((task) => task.running || task.unclear) &&
		!isAsking;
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
						<span className="muted">
							checked <Ago at={check.at} label="Checked" />
						</span>
					)}
				</MetaRow>
				<span className="monitor-actions">
					<Button
						size="sm"
						icon={<RefreshCw size={12} />}
						busy={checking.running || policy?.busy === "check"}
						disabled={!isOnline || !isIdle}
						title="Check every rule now"
						onClick={() => act(serial, "check")}
					>
						Check now
					</Button>
					{showSetup && (
						<Button
							size="sm"
							icon={<Wand2 size={12} />}
							busy={isSettingUp || isAsking}
							disabled={!isOnline || !isIdle}
							title={`Apply the ${profile.name} profile, then check every rule`}
							onClick={() => void askToSetUp({ serial, title })}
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
			{note && provision && (
				<p className="failed">
					{note} (<Ago at={provision.at} label="Set up" />)
				</p>
			)}
			<ActionNote
				action="check"
				serial={serial}
				task={checking}
				shown={check ?? null}
			/>
			<ActionNote
				action="provision"
				serial={serial}
				task={provisioning}
				shown={provision ?? null}
			/>
		</div>
	);
}

// How the last check or set-up somebody asked for ended, where the card does
// not say it already.
function ActionNote({
	action,
	serial,
	task: { running, error, unclear },
	shown,
}: {
	action: Action;
	serial: string;
	task: Task;
	// The report the phone's status has.
	shown: { at: string; error: string | null } | null;
}) {
	const key = actionKey(serial, action);
	const failure = useFailure(key);
	const isTold =
		failure !== undefined &&
		shown?.at === failure.at &&
		shown.error === failure.reason;
	const text = error ?? unclear;
	return (
		<>
			{failure && !isTold && (
				<Callout
					tone="danger"
					look="line"
					announce="soon"
					onDismiss={() => dismissAction(key)}
				>
					{action === "check" ? "The check failed" : "Set up failed"} (
					<Ago at={failure.at} label="Started" />
					): {failure.reason}
				</Callout>
			)}
			{text && (
				<Callout
					tone={error ? "danger" : "warning"}
					look="line"
					announce="soon"
					onDismiss={running ? undefined : () => dismissAction(key)}
				>
					{text}
				</Callout>
			)}
		</>
	);
}
