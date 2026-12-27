import { Smartphone } from "lucide-react";
import {
	Button,
	ConfirmHost,
	confirm,
	EmptyState,
	ErrorBoundary,
	ErrorState,
	hasUnsaved,
	Page,
	SignInScreen,
	Spinner,
	ToastHost,
	toast,
	useUnsavedGuard,
} from "pergola";
import { lazy, type ReactNode, Suspense, useLayoutEffect } from "react";
import { errorText, type StatusView, useResource } from "./api";
import { BRAND, Shell } from "./components/Shell";
import { useHasEdits } from "./drafts";
import { useDeviceEvents } from "./events";
import { LoginPage } from "./pages/Login";
import { MessagesPage } from "./pages/Messages";
import { NumberPage, NumbersPage } from "./pages/Numbers";
import { PhonesPage } from "./pages/Phones";
import { loadScreenPage, ScreensPage } from "./pages/Screens";
import { SettingsPage } from "./pages/Settings";
import { useLocation } from "./router";
import { type Session, useSession } from "./session";
import * as shapes from "./shapes";
import { latestStatus, StatusContext } from "./status";
import { isAnyOpen } from "./tasks";

const ScreenPage = lazy(loadScreenPage);

export function App() {
	const { session, refresh, signIn, signOut } = useSession();
	// Drafts outlast a change of page and a session that ran out, and not the
	// tab.
	useUnsavedGuard(useHasEdits(), { what: "a half-typed edit", when: "close" });
	return (
		<>
			{pageFor(session, refresh, signIn, signOut)}
			<ToastHost />
			<ConfirmHost />
		</>
	);
}

function pageFor(
	session: Session,
	refresh: () => Promise<void>,
	signIn: (name: string, password: string) => Promise<void>,
	signOut: () => Promise<void>,
): ReactNode {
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
			return (
				<LoginPage
					noUsers={session.noUsers}
					ranOut={session.ranOut}
					onSignIn={signIn}
				/>
			);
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

async function leave(signOut: () => Promise<void>): Promise<void> {
	const loses = hasUnsaved("close");
	const isWorking = isAnyOpen();
	if (
		(loses || isWorking) &&
		!(await confirm({
			title: loses
				? "Sign out and lose what you typed?"
				: "Sign out before this has ended?",
			body: [
				loses && "A note or a number is not saved yet.",
				isWorking &&
					"Something you asked for is still under way. How it ends will not be shown.",
			]
				.filter(Boolean)
				.join(" "),
			action: "Sign out",
			tone: "danger",
		}))
	)
		return;
	try {
		await signOut();
	} catch (reason) {
		toast({
			tone: "danger",
			about: "sign-out",
			title: "You are still signed in",
			detail: errorText(reason),
		});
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
	const { isPaused, recent } = useDeviceEvents();
	const status = useResource<StatusView>("/status", shapes.status);
	const { data } = status;
	useLayoutEffect(() => {
		if (data) latestStatus.set(data);
	}, [data]);
	const number = /^\/numbers\/([^/]+)$/.exec(path)?.[1];
	const screen = /^\/screens\/([^/]+)$/.exec(path)?.[1];

	let page: ReactNode;
	if (path === "/" || path === "/phones") page = <PhonesPage recent={recent} />;
	else if (number) page = <NumberPage name={decoded(number)} />;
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
			isPaused={isPaused}
			onSignOut={() => void leave(onSignOut)}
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
