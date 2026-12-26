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
	Section,
	Skeleton,
	StatusLabel,
} from "pergola";
import { useEffect, useState } from "react";
import { type DeviceEventView, type PhoneView, useResource } from "../api";
import type { SlotView } from "../api-types";
import { MonitorAlerts, PhoneMonitor } from "../components/monitor";
import { PhoneStatusLabel, SignalBars } from "../components/status";
import { Ago } from "../components/when";
import { EVENT_LABEL, formatNumber, SERVICE_LABEL } from "../format";
import { AppLink } from "../router";
import * as shapes from "../shapes";
import { useStatus } from "../status";

// How long the phones wait for the alerts that stand above them, once they
// are there. Together, nothing is pushed down.
const TOGETHER_MS = 700;

function useIsLate(isWaiting: boolean): boolean {
	const [isLate, setLate] = useState(false);
	useEffect(() => {
		if (!isWaiting) return;
		const timer = setTimeout(() => setLate(true), TOGETHER_MS);
		return () => clearTimeout(timer);
	}, [isWaiting]);
	return isLate;
}

export function PhonesPage({ recent }: { recent: DeviceEventView[] }) {
	const phones = useResource<{ phones: PhoneView[] }>("/phones", shapes.phones);
	const list = phones.data?.phones;
	const status = useStatus();
	const hasPhones = list !== undefined || phones.error !== null;
	const hasStatus = status.data !== undefined || status.error !== null;
	const isLate = useIsLate(hasPhones !== hasStatus);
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
			{(hasPhones && hasStatus) || isLate ? (
				<>
					<MonitorAlerts isLate={isLate} />
					{list?.length === 0 && (
						<EmptyState icon={<Smartphone size={32} />} title="No phones yet">
							Plug a phone into the host with USB debugging on. It appears here
							within a second.
						</EmptyState>
					)}
					{hasPhones ? <PhoneCards list={list ?? []} /> : <Placeholders />}
					<Activity recent={recent} />
				</>
			) : (
				<Placeholders />
			)}
		</Page>
	);
}

function Placeholders() {
	return (
		<div className="phones">
			{[1, 2, 3, 4].map((place) => (
				<Skeleton key={place} height={440} />
			))}
		</div>
	);
}

function PhoneCards({ list }: { list: PhoneView[] }) {
	return (
		<div className="phones">
			{list.map((phone) => (
				<PhoneCard key={phone.serial} phone={phone} />
			))}
		</div>
	);
}

function Activity({ recent }: { recent: DeviceEventView[] }) {
	if (recent.length === 0) return null;
	return (
		<Section title="Recent activity">
			<List label="Recent activity">
				{recent.slice(0, 8).map((event) => (
					<ListRow
						key={event.id}
						title={EVENT_LABEL[event.kind] ?? event.kind}
						tags={event.serial && <CodeText muted>{event.serial}</CodeText>}
						end={<Ago at={event.at} label="At" />}
					/>
				))}
			</List>
		</Section>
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
				<span>
					{phone.healthAt ? "Updated" : "First seen"}{" "}
					<Ago
						at={phone.healthAt ?? phone.firstSeenAt}
						label={phone.healthAt ? "Updated" : "First seen"}
					/>
				</span>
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
			{(radio.signalType !== null || radio.signalDbm !== null) && (
				<span className="muted">
					{[
						radio.signalType,
						radio.signalDbm === null ? null : `${radio.signalDbm} dBm`,
					]
						.filter(Boolean)
						.join(" ")}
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
