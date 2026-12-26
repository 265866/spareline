import { Smartphone } from "lucide-react";
import {
	Button,
	EmptyState,
	ErrorBoundary,
	ErrorState,
	Page,
	SignInScreen,
	Spinner,
	toast,
} from "pergola";
import { lazy, type ReactNode, Suspense } from "react";
import {
	errorText,
	type StatusView,
	useDeviceEvents,
	useResource,
} from "./api";
import { BRAND, Shell } from "./components/Shell";
import { LoginPage } from "./pages/Login";
import { MessagesPage } from "./pages/Messages";
import { NumberPage, NumbersPage } from "./pages/Numbers";
import { PhonesPage } from "./pages/Phones";
import { loadScreenPage, ScreensPage } from "./pages/Screens";
import { SettingsPage } from "./pages/Settings";
import { useLocation } from "./router";
import { useSession } from "./session";
import * as shapes from "./shapes";
import { StatusContext } from "./status";

const ScreenPage = lazy(loadScreenPage);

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
					brand={BRAND}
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

// A page that broke, or whose script the server no longer has.
function Broken() {
	return (
		<Page title="This page did not load">
			<ErrorState
				title="This page did not load"
				error="spareline may have been updated since you opened it."
				action={<Button onClick={() => location.reload()}>Reload</Button>}
			/>
		</Page>
	);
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
	if (path === "/" || path === "/phones") page = <PhonesPage recent={recent} />;
	else if (number) page = <NumberPage key={number} id={decoded(number)} />;
	else if (path === "/numbers") page = <NumbersPage search={search} />;
	else if (path === "/messages") page = <MessagesPage search={search} />;
	else if (screen) page = <ScreenPage key={screen} serial={decoded(screen)} />;
	else if (path === "/screens") page = <ScreensPage />;
	else if (path === "/settings") page = <SettingsPage name={name} />;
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
			<StatusContext value={status}>
				<ErrorBoundary resetKey={path} fallback={() => <Broken />}>
					<Suspense fallback={<Page title="Screen" meta="Loading…" />}>
						{page}
					</Suspense>
				</ErrorBoundary>
			</StatusContext>
		</Shell>
	);
}
