import { CodeText, FormField, SignInScreen, TextField } from "pergola";
import { useState } from "react";
import { BRAND } from "../components/Shell";
import { useHasEdits } from "../drafts";

export function LoginPage({
	noUsers,
	ranOut,
	onSignIn,
}: {
	noUsers: boolean;
	// The last session ended without a sign-out.
	ranOut: boolean;
	onSignIn: (name: string, password: string) => Promise<void>;
}) {
	const hasEdits = useHasEdits();
	const [name, setName] = useState("");
	const [password, setPassword] = useState("");
	return (
		<SignInScreen
			brand={BRAND}
			title="Sign in"
			onSubmit={() => onSignIn(name, password)}
			error={
				ranOut
					? `Your session ended. Sign in again.${hasEdits ? " What you typed is kept." : ""}`
					: null
			}
			notice={
				noUsers && (
					<>
						Nobody can sign in yet. On the server, run{" "}
						<CodeText look="chip">spareline users add NAME</CodeText> (in the
						container:{" "}
						<CodeText look="chip">
							podman exec spareline spareline users add NAME
						</CodeText>
						) and sign in with the password it prints.
					</>
				)
			}
			fields={
				<>
					<FormField label="Name">
						<TextField
							name="username"
							autoComplete="username"
							autoCapitalize="none"
							required
							value={name}
							onValueChange={setName}
						/>
					</FormField>
					<FormField label="Password">
						<TextField
							name="password"
							type="password"
							autoComplete="current-password"
							required
							value={password}
							onValueChange={setPassword}
						/>
					</FormField>
				</>
			}
		>
			Sign in to see your phones and their texts.
		</SignInScreen>
	);
}
