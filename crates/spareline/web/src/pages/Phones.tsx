import {
	AlertTriangle,
	BatteryCharging,
	BatteryFull,
	BatteryLow,
	BatteryMedium,
	Plug,
	ShieldAlert,
	Smartphone,
	Thermometer,
	Usb,
} from "lucide-react";
import {
	Callout,
	Card,
	CodeText,
	Collapsible,
	EmptyState,
	ErrorState,
	List,
	ListRow,
	MetaRow,
	Page,
	RelativeTime,
	Section,
	Skeleton,
	StatusLabel,
	Timeline,
} from "pergola";
import { type DeviceEventView, type PhoneView, useResource } from "../api";
import type { SlotView } from "../api-types";
import { MonitorAlerts, PhoneMonitor } from "../components/monitor";
import { PhoneStatusLabel, SignalBars } from "../components/status";
import { EVENT_LABEL, formatNumber, SERVICE_LABEL } from "../format";
import { AppLink } from "../router";
import * as shapes from "../shapes";
import { useStatus } from "../status";

export function PhonesPage({ recent }: { recent: DeviceEventView[] }) {
	const phones = useResource<{ phones: PhoneView[] }>("/phones", shapes.phones);
	const list = phones.data?.phones;
	const status = useStatus();
	// The alerts stand above the phones, so both show at once. Otherwise the
	// later one would push the other down.
	const isReady =
		(list !== undefined || phones.error !== null) &&
		(status.data !== undefined || status.error !== null);
	const online = list?.filter((phone) => phone.status === "online").length ?? 0;
	return (
		<Page
			title="Phones"
			meta={
				list
					? `${online} of ${list.length} online`
					: phones.error
						? undefined
						: "Loading…"
			}
		>
			{phones.error && (
				<ErrorState
					look="line"
					title="Could not load phones"
					error={phones.error}
					onRetry={phones.reload}
				/>
			)}
			{isReady ? (
				<Loaded list={list} recent={recent} />
			) : (
				<div className="phones">
					{[1, 2, 3, 4].map((place) => (
						<Skeleton key={place} height={440} />
					))}
				</div>
			)}
		</Page>
	);
}

function Loaded({
	list,
	recent,
}: {
	list: PhoneView[] | undefined;
	recent: DeviceEventView[];
}) {
	return (
		<>
			<MonitorAlerts />
			{list?.length === 0 && (
				<EmptyState icon={<Smartphone size={32} />} title="No phones yet">
					Plug a phone into the host with USB debugging on. It appears here
					within a second.
				</EmptyState>
			)}
			{list && list.length > 0 && (
				<div className="phones">
					{list.map((phone) => (
						<PhoneCard key={phone.serial} phone={phone} />
					))}
				</div>
			)}
			{recent.length > 0 && (
				<Section title="Recent activity">
					<Timeline
						label="Recent activity"
						time="both"
						exact="short"
						items={recent.slice(0, 8).map((event) => ({
							id: String(event.id),
							at: event.at,
							title: EVENT_LABEL[event.kind] ?? event.kind,
							detail: event.serial && <CodeText>{event.serial}</CodeText>,
						}))}
					/>
				</Section>
			)}
		</>
	);
}

function BatteryLine({ phone }: { phone: PhoneView }) {
	const battery = phone.battery;
	if (!battery) return <span className="muted">No battery reading</span>;
	const Icon =
		battery.status === "charging"
			? BatteryCharging
			: battery.level > 70
				? BatteryFull
				: battery.level > 30
					? BatteryMedium
					: BatteryLow;
	return (
		<span className="battery">
			<span data-bad={battery.level <= 15 || undefined}>
				<Icon size={16} />
				{battery.level}%{" "}
				<span className="muted">{battery.status.replaceAll("_", " ")}</span>
			</span>
			<span data-bad={battery.temperatureC >= 45 || undefined}>
				<Thermometer size={16} />
				{battery.temperatureC.toFixed(1)} °C
			</span>
			{battery.plugged.length > 0 && (
				<span className="muted">
					<Plug size={14} />
					{battery.plugged.join(", ").toUpperCase()}
				</span>
			)}
		</span>
	);
}

function PhoneCard({ phone }: { phone: PhoneView }) {
	const title =
		[phone.manufacturer, phone.model].filter(Boolean).join(" ") ||
		"Unknown phone";
	return (
		<Card
			as="article"
			title={title}
			headingLevel={2}
			subtitle={
				<MetaRow>
					<CodeText>{phone.serial}</CodeText>
					{phone.androidVersion && `Android ${phone.androidVersion}`}
				</MetaRow>
			}
			end={<PhoneStatusLabel phone={phone} />}
			footer={
				<MetaRow>
					<RelativeTime
						at={phone.healthAt ?? phone.firstSeenAt}
						prefix={phone.healthAt ? "Updated" : "First seen"}
					/>
					{phone.status === "offline" && phone.lastOnlineAt && (
						<RelativeTime
							at={phone.lastOnlineAt}
							prefix="Last online"
							dateAfter={0}
							exact="short"
						/>
					)}
				</MetaRow>
			}
		>
			<div className="phone">
				{phone.status === "needs_auth" && (
					<Callout tone="warning" icon={<ShieldAlert size={16} />}>
						On the phone, tap <b>Allow</b> on “Allow USB debugging?” and tick{" "}
						<b>Always allow from this computer</b>.
					</Callout>
				)}
				{phone.status === "no_permissions" && (
					<Callout tone="danger" announce="off" icon={<Usb size={16} />}>
						The host's adb server cannot open this USB device. Check the udev
						rules and the plugdev group.
					</Callout>
				)}
				<PhoneMonitor serial={phone.serial} title={title} />
				{(phone.battery || phone.status === "online") && (
					<BatteryLine phone={phone} />
				)}
				{phone.slots.length === 0 ? (
					<EmptyState look="line" title="No SIM information yet" />
				) : (
					<List framed label={`SIMs of ${title}`}>
						{phone.slots.map((slot) => (
							<SimRow key={slot.slot} slot={slot} />
						))}
					</List>
				)}
				{phone.imeis.length > 0 && (
					<MetaRow className="ids">
						{phone.imeis.map((imei, index) => (
							<CodeText
								muted
								key={imei}
							>{`IMEI ${index + 1} ${imei}`}</CodeText>
						))}
					</MetaRow>
				)}
				{(phone.probeError || phone.warnings.length > 0) && (
					<Collapsible
						look="text"
						summary={
							<span className="warned">
								{phone.probeError
									? "Probe failed"
									: `${phone.warnings.length} probe warning${phone.warnings.length > 1 ? "s" : ""}`}
							</span>
						}
					>
						<ul className="bullets warned">
							{phone.probeError && <li>{phone.probeError}</li>}
							{phone.warnings.map((warning) => (
								<li key={warning}>{warning}</li>
							))}
						</ul>
					</Collapsible>
				)}
			</div>
		</Card>
	);
}

function Radio({
	radio,
	carrier,
}: {
	radio: NonNullable<SlotView["radio"]>;
	carrier: string | null | undefined;
}) {
	return (
		<>
			<StatusLabel
				tone={
					radio.voice === "in_service"
						? "ok"
						: radio.voice === "out_of_service"
							? "warning"
							: "neutral"
				}
			>
				{SERVICE_LABEL[radio.voice] ?? radio.voice}
			</StatusLabel>
			<SignalBars level={radio.signalLevel} />
			{radio.signalDbm !== null && (
				<span className="muted">
					{radio.signalType} {radio.signalDbm} dBm
				</span>
			)}
			{radio.operator && radio.operator !== carrier && (
				<span className="muted">on {radio.operator}</span>
			)}
			{radio.dataEnabled === true && (
				<StatusLabel tone="danger" icon={<AlertTriangle size={12} />}>
					Mobile data on
				</StatusLabel>
			)}
			{radio.dataEnabled === false && (
				<StatusLabel tone="neutral">Mobile data off</StatusLabel>
			)}
		</>
	);
}

function SimRow({ slot }: { slot: SlotView }) {
	return (
		<ListRow
			title={
				<>
					SIM {slot.slot + 1}
					{slot.sim?.carrier && (
						<span className="muted"> · {slot.sim.carrier}</span>
					)}
				</>
			}
			tags={
				slot.simState === "ABSENT" ? (
					<span className="muted">Empty</span>
				) : (
					slot.radio && <Radio radio={slot.radio} carrier={slot.sim?.carrier} />
				)
			}
			detail={
				<div className="sim">
					{slot.number && (
						<AppLink className="number" href={`/numbers/${slot.number.id}`}>
							{slot.number.e164
								? formatNumber(slot.number.e164)
								: "Number not detected — set it"}
							{slot.number.source === "manual" && (
								<span className="muted"> (set by hand)</span>
							)}
						</AppLink>
					)}
					{slot.sim && <CodeText muted>{`ICCID ${slot.sim.iccid}`}</CodeText>}
					{!slot.sim && slot.simState && slot.simState !== "ABSENT" && (
						<span>SIM state: {slot.simState}</span>
					)}
				</div>
			}
		/>
	);
}
