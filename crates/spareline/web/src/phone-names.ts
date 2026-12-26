import type { PhoneView } from "./api";
import { formatNumber } from "./format";

export function phoneModel(phone: PhoneView | undefined): string {
	return (
		[phone?.manufacturer, phone?.model].filter(Boolean).join(" ") || "Phone"
	);
}

// The numbers of the phone's SIMs.
export function phoneNumbers(phone: PhoneView | undefined): string {
	const numbers = (phone?.slots ?? [])
		.map((slot) => slot.number?.e164)
		.filter((e164): e164 is string => !!e164)
		.map((e164) => formatNumber(e164));
	return numbers.join(", ") || "No number";
}
