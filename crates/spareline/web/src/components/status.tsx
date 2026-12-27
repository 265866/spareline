import { StatusLabel } from "pergola";
import type { NumberView, PhoneView } from "../api";
import { SERVICE_LABEL } from "../format";
import { Ago } from "./when";

// Four bars, filled up to Android's 0-4 signal level.
export function SignalBars({ level }: { level: number }) {
	return (
		<span
			className="signal"
			role="img"
			aria-label={`signal ${level} of 4`}
			data-level={level}
		>
			{[1, 2, 3, 4].map((bar) => (
				<span key={bar} data-on={bar <= level || undefined} />
			))}
		</span>
	);
}

// A phone's adb state in words.
export function PhoneStatusLabel({ phone }: { phone: PhoneView }) {
	switch (phone.status) {
		case "online":
			return <StatusLabel tone="ok">Online</StatusLabel>;
		case "connecting":
			return <StatusLabel tone="info">Connecting</StatusLabel>;
		case "needs_auth":
			return <StatusLabel tone="warning">Needs approval</StatusLabel>;
		case "no_permissions":
			return <StatusLabel tone="danger">No USB permission</StatusLabel>;
		case "offline":
			return (
				<StatusLabel tone="danger">
					Offline
					{phone.lastOnlineAt && (
						<>
							{" "}
							· seen <Ago at={phone.lastOnlineAt} label="Last online" />
						</>
					)}
				</StatusLabel>
			);
		default:
			return <StatusLabel tone="warning">{phone.adbState}</StatusLabel>;
	}
}

// The service of the phone and SIM slot a number is in.
export function Service({ number }: { number: NumberView }) {
	if (number.phoneStatus === null) return null;
	if (number.phoneStatus !== "online")
		return <StatusLabel tone="danger">Phone offline</StatusLabel>;
	if (!number.radio) return <StatusLabel tone="neutral">Unknown</StatusLabel>;
	return (
		<span className="service">
			<StatusLabel
				tone={number.radio.voice === "in_service" ? "ok" : "warning"}
			>
				{SERVICE_LABEL[number.radio.voice] ?? number.radio.voice}
			</StatusLabel>
			<SignalBars level={number.radio.signalLevel} />
		</span>
	);
}
