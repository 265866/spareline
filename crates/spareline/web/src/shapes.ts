// What each answer must hold before the page takes it. Fields the page only
// passes on, or does not read, are left out.
import type {
	AlertView,
	ApiKeyView,
	AttachmentView,
	BatteryView,
	CheckReportView,
	DeviceEventView,
	MessagePageView,
	MessageView,
	NumberSummaryView,
	NumberView,
	PhonePolicyView,
	PhoneView,
	ProvisionReportView,
	RadioView,
	RuleResultView,
	Severity,
	SimUsageView,
	SlotView,
	StatusView,
} from "./api-types";
import {
	flag,
	integer,
	list,
	nullable,
	number,
	object,
	refuse,
	state,
	text,
	time,
	word,
} from "./shape";

const severity = word<Severity>(["critical", "warning", "info"], "warning");

const radio = object<RadioView>({
	slot: integer,
	voice: state<RadioView["voice"]>(),
	operator: nullable(text),
	signalLevel: number,
	signalType: nullable(text),
	signalDbm: nullable(number),
	dataEnabled: nullable(flag),
});

const battery = object<BatteryView>({
	level: number,
	temperatureC: number,
	status: state<BatteryView["status"]>(),
	plugged: list(state<BatteryView["plugged"][number]>()),
});

const numberSummary = {
	id: integer,
	e164: nullable(text),
	source: state<NumberSummaryView["source"]>(),
	note: text,
};

const slot = object<SlotView>({
	slot: integer,
	simState: nullable(text),
	radio: nullable(radio),
	sim: nullable(
		object<NonNullable<SlotView["sim"]>>({
			iccid: text,
			carrier: nullable(text),
		}),
	),
	number: nullable(object<NumberSummaryView>(numberSummary)),
});

const phone = object<PhoneView>({
	serial: text,
	manufacturer: nullable(text),
	model: nullable(text),
	androidVersion: nullable(text),
	imeis: list(text),
	status: state<PhoneView["status"]>(),
	adbState: text,
	firstSeenAt: time,
	lastOnlineAt: nullable(time),
	battery: nullable(battery),
	slots: list(slot),
	healthAt: nullable(time),
	warnings: list(text),
	probeError: nullable(text),
});

export const phones = object<{ phones: PhoneView[] }>({ phones: list(phone) });

export const numberView = object<NumberView>({
	...numberSummary,
	detectedE164: nullable(text),
	confirmedBy: nullable(text),
	sim: nullable(
		object<NonNullable<NumberView["sim"]>>({
			iccid: text,
			carrier: nullable(text),
		}),
	),
	phone: nullable(
		object<NonNullable<NumberView["phone"]>>({
			serial: text,
			model: nullable(text),
			slot: integer,
			removedAt: nullable(time),
		}),
	),
	phoneStatus: nullable(state<NonNullable<NumberView["phoneStatus"]>>()),
	radio: nullable(radio),
});

export const numbers = object<{ numbers: NumberView[] }>({
	numbers: list(numberView),
});

const rule = object<RuleResultView>({
	id: text,
	describe: text,
	severity,
	autoFix: flag,
	instruction: nullable(text),
	fixable: flag,
	ok: flag,
	observed: text,
});

export const checkReport = object<CheckReportView>({
	at: time,
	reason: state<CheckReportView["reason"]>(),
	results: list(rule),
	usage: list(
		object<SimUsageView>({
			subId: integer,
			slot: nullable(integer),
			rx: integer,
			tx: integer,
			over: flag,
		}),
	),
	error: nullable(text),
});

export const provisionReport = object<ProvisionReportView>({
	at: time,
	results: list(rule),
	ok: flag,
	error: nullable(text),
});

const alert = object<AlertView>({
	key: text,
	kind: state<AlertView["kind"]>(),
	serial: text,
	severity,
	message: text,
	since: time,
});

export const status = object<StatusView>({
	adb: object<StatusView["adb"]>({
		reachable: flag,
		version: nullable(number),
		since: time,
		error: nullable(text),
	}),
	phones: list(
		object<StatusView["phones"][number]>({
			serial: text,
			status: state<PhoneView["status"]>(),
			policy: nullable(
				object<PhonePolicyView>({
					busy: nullable(state<NonNullable<PhonePolicyView["busy"]>>()),
					check: nullable(checkReport),
					provision: nullable(provisionReport),
					dataAlarm: flag,
				}),
			),
		}),
	),
	alerts: list(alert),
	profile: nullable(
		object<NonNullable<StatusView["profile"]>>({
			name: text,
			setUp: list(text),
			removesApps: flag,
		}),
	),
});

export const deviceEvent = object<DeviceEventView>({
	id: integer,
	serial: nullable(text),
	at: time,
	kind: text,
});

const message = object<MessageView>({
	seq: integer,
	provider: state<MessageView["provider"]>(),
	providerId: integer,
	phone: text,
	number: nullable(
		object<NonNullable<MessageView["number"]>>({
			id: integer,
			e164: nullable(text),
			note: text,
		}),
	),
	from: nullable(text),
	body: text,
	subject: nullable(text),
	sentAt: nullable(time),
	receivedAt: time,
	ingestedAt: time,
	attachments: list(
		object<AttachmentView>({
			id: integer,
			contentType: text,
			size: integer,
			filename: nullable(text),
			url: text,
		}),
	),
});

export const messagePage = object<MessagePageView>({
	messages: list(message),
	cursor: integer,
});

export const apiKey = object<ApiKeyView>({
	id: integer,
	user: text,
	name: text,
	scope: state<ApiKeyView["scope"]>(),
	prefix: text,
	createdAt: time,
	lastUsedAt: nullable(time),
	revokedAt: nullable(time),
});

export const apiKeys = object<{ keys: ApiKeyView[] }>({ keys: list(apiKey) });

export const newApiKey = object<{ key: string; apiKey: ApiKeyView }>({
	key: text,
	apiKey,
});

export const signedIn = object<{ user: { name: string } }>({
	user: object<{ name: string }>({ name: text }),
});

// What a write that only succeeds or fails answers.
export const done = object<{ ok: true }>({
	ok: (value, at) => (value === true ? value : refuse(at, "true")),
});
