import {
	Button,
	Callout,
	Card,
	FormField,
	Page,
	SettingsLayout,
	TextField,
	toast,
} from "pergola";
import { type FormEvent, useEffect, useState } from "react";
import { send } from "../api";
import { ApiKeys } from "../components/keys";
import { done } from "../shapes";
import { createStore } from "../store";
import { dismissTask, runTask, taskOf, useTask } from "../tasks";

const isSeen = () => location.pathname === "/settings";

export function SettingsPage({ name }: { name: string }) {
	return (
		<Page title="Settings">
			<SettingsLayout>
				<PasswordForm name={name} />
				<ApiKeys isSeen={isSeen} />
			</SettingsLayout>
		</Page>
	);
}

const PASSWORD = "password";
const CHANGED = "Password changed. Other browsers were signed out.";
const changed = createStore(false);

function PasswordForm({ name }: { name: string }) {
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const { running, error, unclear } = useTask(PASSWORD);
	const isChanged = changed.use();
	useEffect(
		() => () => {
			changed.set(false);
			if (!taskOf(PASSWORD).unclear) dismissTask(PASSWORD);
		},
		[],
	);

	const submit = (event: FormEvent) => {
		event.preventDefault();
		changed.set(false);
		void runTask(PASSWORD, {
			work: (turn) =>
				send(
					"/auth/password",
					done,
					(answer): answer is { ok: true } => answer.ok,
					{
						method: "POST",
						body: { current, next },
						turn,
					},
				),
			failed: "Could not change the password",
			isSeen,
			done: () => {
				// What was typed since is another try.
				setCurrent((now) => (now === current ? "" : now));
				setNext((now) => (now === next ? "" : now));
				if (isSeen()) changed.set(true);
				else toast({ tone: "ok", title: CHANGED });
			},
		});
	};

	return (
		<Card title={`Password for ${name}`} headingLevel={2}>
			<form onSubmit={submit} className="form">
				<input
					type="text"
					name="username"
					autoComplete="username"
					value={name}
					readOnly
					hidden
				/>
				<FormField label="Current password" width="lg">
					<TextField
						type="password"
						autoComplete="current-password"
						required
						value={current}
						onValueChange={setCurrent}
					/>
				</FormField>
				<FormField label="New password (at least 12 characters)" width="lg">
					<TextField
						type="password"
						autoComplete="new-password"
						required
						minLength={12}
						value={next}
						onValueChange={setNext}
					/>
				</FormField>
				{error && (
					<Callout tone="danger" announce="soon">
						{error}
					</Callout>
				)}
				{isChanged && (
					<Callout tone="ok" announce="soon">
						{CHANGED}
					</Callout>
				)}
				{unclear && (
					<Callout
						tone="warning"
						announce="soon"
						action={
							<Button size="sm" onClick={() => dismissTask(PASSWORD)}>
								I understand
							</Button>
						}
					>
						{unclear} To find out, sign out and sign in with the new password.
					</Callout>
				)}
				<Button
					type="submit"
					variant="primary"
					busy={running}
					disabled={unclear !== null}
				>
					Change password
				</Button>
			</form>
		</Card>
	);
}
