import { Copy, KeyRound, Trash2 } from "lucide-react";
import {
	Button,
	Callout,
	CodeText,
	confirm,
	ErrorState,
	FormField,
	List,
	ListRow,
	MetaRow,
	RelativeTime,
	Section,
	Select,
	TextField,
	toast,
} from "pergola";
import { type FormEvent, useEffect, useState } from "react";
import { type ApiKeyView, confirmed, send, useResource } from "../api";
import * as shapes from "../shapes";
import { createStore } from "../store";
import { dismissTask, runTask, useTask } from "../tasks";

type Scope = "read" | "full";
type Keys = { keys: ApiKeyView[] };

const PATH = "/api-keys";
const CREATE = "create-key";
const SCOPES = [
	{ value: "read", label: "Read only" },
	{ value: "full", label: "Full" },
] as const satisfies { value: Scope; label: string }[];

// A key that was just made. The server never tells it again, so it waits
// here until the page that shows it is left.
const created = createStore<{ key: string; name: string } | null>(null);

export const forgetNewKey = () => created.set(null);

function askToRevoke(key: ApiKeyView): void {
	void confirm({
		title: `Revoke "${key.name}" (${key.prefix}…)?`,
		body: "Scripts using it stop working at once.",
		action: "Revoke key",
		tone: "danger",
		onConfirm: async () => {
			const path = `${PATH}/${key.id}`;
			const { revokedAt } = await send(path, shapes.revokedApiKey, {
				method: "DELETE",
			});
			confirmed<Keys>(PATH, ({ keys }) => ({
				keys: keys.map((one) =>
					one.id === key.id ? { ...one, revokedAt } : one,
				),
			}));
		},
	});
}

// Creating, listing, and revoking API keys. A new key is shown once.
export function ApiKeys({ isSeen }: { isSeen: () => boolean }) {
	const keys = useResource<Keys>(PATH, shapes.apiKeys, 60_000);
	const [name, setName] = useState("");
	const [scope, setScope] = useState<Scope>("read");
	const { running, error } = useTask(CREATE);
	const newKey = created.use();
	useEffect(
		() => () => {
			forgetNewKey();
			dismissTask(CREATE);
		},
		[],
	);

	const create = (event: FormEvent) => {
		event.preventDefault();
		void runTask(CREATE, {
			work: () =>
				send(PATH, shapes.newApiKey, {
					method: "POST",
					body: { name, scope },
				}),
			failed: "Could not create the key",
			isSeen,
			done: ({ key, apiKey }) => {
				created.set({ key, name: apiKey.name });
				setName((now) => (now === name ? "" : now));
				confirmed<Keys>(PATH, (list) => ({
					keys: [apiKey, ...list.keys.filter((one) => one.id !== apiKey.id)],
				}));
				if (!isSeen())
					toast({
						tone: "warning",
						about: CREATE,
						title: `Key "${apiKey.name}" created`,
						detail: "It is shown once, on the Settings page.",
						action: { id: "open", label: "Show it", href: "/settings" },
					});
			},
		});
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
				{newKey && (
					<Callout
						tone="ok"
						announce="soon"
						title={`Key "${newKey.name}" created. Copy it now: it is not shown again.`}
						action={
							<Button
								size="sm"
								icon={<Copy size={14} />}
								onClick={() => void navigator.clipboard.writeText(newKey.key)}
							>
								Copy the key
							</Button>
						}
					>
						<CodeText selectAll>{newKey.key}</CodeText>
					</Callout>
				)}
				<form onSubmit={create} className="form-row">
					<FormField label="Name" width="md">
						<TextField
							required
							maxLength={64}
							placeholder="What uses it"
							value={name}
							onValueChange={setName}
						/>
					</FormField>
					<FormField label="Access" width="sm">
						<Select value={scope} onChange={setScope} options={SCOPES} />
					</FormField>
					<Button
						type="submit"
						variant="primary"
						icon={<KeyRound size={14} />}
						busy={running}
					>
						Create key
					</Button>
				</form>
				{error && <Callout tone="danger">{error}</Callout>}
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
										<RelativeTime
											at={key.lastUsedAt}
											prefix="used"
											fallback="never used"
										/>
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
