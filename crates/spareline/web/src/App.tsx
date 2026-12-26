import { Smartphone } from "lucide-react";
import { EmptyState, Page, SignInScreen, Spinner, toast } from "pergola";
import type { ReactNode } from "react";
import {
	errorText,
	type StatusView,
	useDeviceEvents,
	useResource,
} from "./api";
import { Shell } from "./components/Shell";
import { LoginPage } from "./pages/Login";
import { MessagesPage } from "./pages/Messages";
import { NumberPage, NumbersPage } from "./pages/Numbers";
import { PhonesPage } from "./pages/Phones";
import { ScreenFocusPage, ScreensPage } from "./pages/Screens";
import { SettingsPage } from "./pages/Settings";
import { useLocation } from "./router";
import { useSession } from "./session";
import * as shapes from "./shapes";
import { StatusContext } from "./status";

export function App() {
	const { session, refresh, signIn, signOut } = useSession();
	switch (session.state) {
		case "loading":
			return (
				<div className="starting">
					<Spinner label="Loading" />
				</div>
			);
		case "failed":
			return (
				<SignInScreen
					brand="spareline"
					title="spareline did not load"
					error={session.error}
					action="Try again"
					onSubmit={refresh}
				/>
			);
		case "signed-out":
			return <LoginPage noUsers={session.noUsers} onSignIn={signIn} />;
		case "signed-in":
			return <SignedIn name={session.name} onSignOut={signOut} />;
	}
}

// A part of the address, or the address's own text when it is not valid.
function decoded(part: string): string {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
}

function SignedIn({
	name,
	onSignOut,
}: {
	name: string;
	onSignOut: () => Promise<void>;
}) {
	const url = useLocation();
	const path = url.pathname;
	const search = url.searchParams.get("q");
	const { connected, recent } = useDeviceEvents();
	const status = useResource<StatusView>("/status", shapes.status);
	const number = /^\/numbers\/([^/]+)$/.exec(path)?.[1];
	const screen = /^\/screens\/([^/]+)$/.exec(path)?.[1];

	let page: ReactNode;
	if (path === "/" || path === "/phones")
		page = (
			<Page title="Phones">
				<PhonesPage recent={recent} />
			</Page>
		);
	else if (number)
		page = (
			<Page title="Number">
				<NumberPage key={number} id={decoded(number)} />
			</Page>
		);
	else if (path === "/numbers")
		page = (
			<Page title="Numbers">
				<NumbersPage search={search} />
			</Page>
		);
	else if (path === "/messages")
		page = (
			<Page title="All messages">
				<MessagesPage search={search} />
			</Page>
		);
	else if (screen)
		page = (
			<Page title="Screen">
				<ScreenFocusPage key={screen} serial={decoded(screen)} />
			</Page>
		);
	else if (path === "/screens")
		page = (
			<Page title="Screens">
				<ScreensPage />
			</Page>
		);
	else if (path === "/settings")
		page = (
			<Page title="Settings">
				<SettingsPage name={name} />
			</Page>
		);
	else
		page = (
			<Page
				title="Page not found"
				headline={
					<EmptyState
						look="page"
						title="Page not found"
						icon={<Smartphone size={32} />}
					/>
				}
			/>
		);

	return (
		<Shell
			name={name}
			path={path}
			adb={status.data?.adb}
			connected={connected}
			onSignOut={() =>
				void onSignOut().catch((reason: unknown) =>
					toast({
						tone: "danger",
						about: "sign-out",
						title: "You are still signed in",
						detail: errorText(reason),
					}),
				)
			}
		>
			<StatusContext value={status}>{page}</StatusContext>
		</Shell>
	);
}
