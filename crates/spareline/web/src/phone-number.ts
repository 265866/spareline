// How the server writes a number that somebody typed: E.164, where 10 or 11
// digits without a country code are a North American number. Null when it
// would refuse it.
export function toE164(typed: string): string | null {
	const digits = typed.replace(/[\s().-]/g, "");
	if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
	if (/^1\d{10}$/.test(digits)) return `+${digits}`;
	if (/^\d{10}$/.test(digits)) return `+1${digits}`;
	return null;
}

// Whether an address names a number by its record's id, which never changes,
// and not by the number itself, which may move to another record.
export const isRecordId = (key: string): boolean => /^\d{1,9}$/.test(key);
