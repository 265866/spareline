import { KeyRound, Trash2 } from "lucide-react";
import {
	Button,
	Callout,
	CodeText,
	CopyButton,
	confirm,
	ErrorState,
	FormField,
	List,
	ListRow,
	MetaRow,
	Section,
	Select,
	TextField,
	toast,
} from "pergola";
import { type FormEvent, useEffect, useState } from "react";
import { type ApiKeyView, useResource } from "../api";
import {
	CREATE,
	createKey,
	dismissLostKey,
	KEYS,
	type Keys,
	lostKey,
	newKeys,
	revokeKey,
	type Scope,
} from "../key-actions";
import * as shapes from "../shapes";
import { dismissTask, useTask } from "../tasks";
import { Ago } from "./when";

const SCOPES = [
	{ value: "read", label: "Read only" },
	{ value: "full", label: "Full" },
] as const satisfies { value: Scope; label: string }[];

function askToRevoke(key: ApiKeyView): void {
	void confirm({
		title: `Revoke "${key.name}" (${key.prefix}…)?`,
		body: "Scripts using it stop working at once.",
		action: "Revoke key",
		tone: "danger",
		onConfirm: () => revokeKey(key),
	});
}

// A creation whose answer was lost, once the list was read again.
function LostKeyNote() {
	const lost = lostKey.use();
	if (!lost) return null;
	const { name, found } = lost;
	return (
		<Callout
			tone="warning"
			announce="soon"
			title={
				found.length > 0
					? `A key may have been created, and its value was lost`
					: `Nobody knows whether "${name}" was created`
			}
			action={
				<Button size="sm" onClick={dismissLostKey}>
					I have looked
				</Button>
			}
		>
			{found.length > 0 ? (
				<>
					New since you tried:{" "}
					{found.map((key) => `"${key.name}" (${key.prefix}…)`).join(", ")}. If
					nobody else made it, revoke it, then create another.
				</>
			) : (
				"No new key is in the list. Look again in a moment before you create another."
			)}
		</Callout>
	);
}

// Creating, listing, and revoking API keys. A new key is shown once.
export function ApiKeys({ isSeen }: { isSeen: () => boolean }) {
	const keys = useResource<Keys>(KEYS, shapes.apiKeys, 60_000);
	const [name, setName] = useState("");
	const [scope, setScope] = useState<Scope>("read");
	const { running, error, unclear } = useTask(CREATE);
	const created = newKeys.use();
	const lost = lostKey.use();
	useEffect(
		() => () => {
			newKeys.set([]);
			if (!lostKey.get()) dismissTask(CREATE);
		},
		[],
	);

	const create = (event: FormEvent) => {
		event.preventDefault();
		void createKey(
			{ name, scope },
			{
				isSeen,
				done: ({ apiKey }) => {
					setName((now) => (now === name ? "" : now));
					if (!isSeen())
						toast({
							tone: "warning",
							about: CREATE,
							title: `Key "${apiKey.name}" created`,
							detail: "It is shown once, on the Settings page.",
							action: { id: "open", label: "Show it", href: "/settings" },
						});
				},
			},
		);
	};

	const active = keys.data?.keys.filter((key) => !key.revokedAt) ?? [];
	return (
		<Section title="API keys" frame="padded">
			<div className="form">
				<p className="muted">
					For scripts: send a key as{" "}
					<CodeText look="chip">Authorization: Bearer &lt;key&gt;</CodeText>. A
					read key can read texts, events, and the inventory; a full key can
					also edit, set phones up, and open screens. Keys cannot manage keys or
					passwords.
				</p>
				{created.map(({ key, apiKey }) => (
					<Callout
						key={apiKey.id}
						tone="ok"
						announce="soon"
						title={`Key "${apiKey.name}" created. Copy it now: it is not shown again.`}
						action={<CopyButton value={key} label="Copy the key" showLabel />}
					>
						<CodeText selectAll>{key}</CodeText>
					</Callout>
				))}
				<LostKeyNote />
				<form onSubmit={create} className="form-row">
					<div className="form-name">
						<FormField label="Name">
							<TextField
								required
								maxLength={64}
								placeholder="What uses it"
								value={name}
								onValueChange={setName}
							/>
						</FormField>
					</div>
					<div>
						<FormField label="Access">
							<Select value={scope} onChange={setScope} options={SCOPES} />
						</FormField>
					</div>
					<Button
						type="submit"
						variant="primary"
						icon={<KeyRound size={14} />}
						busy={running}
						disabled={lost !== null}
					>
						Create key
					</Button>
				</form>
				{error && <Callout tone="danger">{error}</Callout>}
				{unclear && (
					<Callout tone="warning" announce="soon">
						{unclear}
					</Callout>
				)}
				{keys.error && (
					<ErrorState
						look="line"
						title="Could not load keys"
						error={keys.error}
						onRetry={keys.reload}
					/>
				)}
				{active.length > 0 && (
					<List framed label="API keys">
						{active.map((key) => (
							<ListRow
								key={key.id}
								title={key.name}
								tags={<CodeText muted>{`${key.prefix}…`}</CodeText>}
								detail={
									<MetaRow>
										{key.scope === "read" ? "read only" : key.scope}
										{key.user}
										{key.lastUsedAt ? (
											<span>
												used <Ago at={key.lastUsedAt} label="Last used" />
											</span>
										) : (
											"never used"
										)}
									</MetaRow>
								}
								actions={
									<Button
										size="sm"
										icon={<Trash2 size={12} />}
										onClick={() => askToRevoke(key)}
									>
										Revoke
									</Button>
								}
							/>
						))}
					</List>
				)}
			</div>
		</Section>
	);
}
