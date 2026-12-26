import {
	Hash,
	LogOut,
	MessageSquare,
	MonitorSmartphone,
	Settings,
	Smartphone,
} from "lucide-react";
import { SignInScreen, Spinner } from "pergola";
import type { ReactNode } from "react";
import { type StatusView, useDeviceEvents, useResource } from "./api";
import { Badge, Empty } from "./components/ui";
import { ago, EVENT_LABEL } from "./format";
import { LoginPage } from "./pages/Login";
import { MessagesPage } from "./pages/Messages";
import { NumberPage, NumbersPage } from "./pages/Numbers";
import { PhonesPage } from "./pages/Phones";
import { ScreenFocusPage, ScreensPage } from "./pages/Screens";
import { SettingsPage } from "./pages/Settings";
import { linkProps, useLocation } from "./router";
import { useSession } from "./session";
import * as shapes from "./shapes";
import { StatusContext } from "./status";

const NAV = [
	{ path: "/", label: "Phones", icon: Smartphone },
	{ path: "/numbers", label: "Numbers", icon: Hash },
	{ path: "/messages", label: "Messages", icon: MessageSquare },
	{ path: "/screens", label: "Screens", icon: MonitorSmartphone },
] as const;

export function App() {
	const { session, refresh, signIn, signOut } = useSession();
	if (session.state === "loading")
		return (
			<div className="grid min-h-screen place-items-center">
				<Spinner label="Loading" />
			</div>
		);
	if (session.state === "failed")
		return (
			<SignInScreen
				brand="spareline"
				title="spareline did not load"
				error={session.error}
				action="Try again"
				onSubmit={refresh}
			/>
		);
	if (session.state === "signed-out")
		return <LoginPage noUsers={session.noUsers} onSignIn={signIn} />;
	return <Shell name={session.name} onSignOut={signOut} />;
}

function Shell({
	name,
	onSignOut,
}: {
	name: string;
	onSignOut: () => Promise<void>;
}) {
	const url = useLocation();
	const path = url.pathname;
	const { connected, recent } = useDeviceEvents();
	const status = useResource<StatusView>("/status", shapes.status);
	const adb = status.data?.adb;
	const numberMatch = /^\/numbers\/([^/]+)$/.exec(path);
	const screenMatch = /^\/screens\/([^/]+)$/.exec(path);

	let page: ReactNode;
	if (path === "/" || path === "/phones") page = <PhonesPage />;
	else if (numberMatch?.[1])
		page = <NumberPage id={decodeURIComponent(numberMatch[1])} />;
	else if (path === "/numbers")
		page = <NumbersPage search={url.searchParams.get("q")} />;
	else if (path === "/messages")
		page = <MessagesPage search={url.searchParams.get("q")} />;
	else if (screenMatch?.[1])
		page = <ScreenFocusPage serial={decodeURIComponent(screenMatch[1])} />;
	else if (path === "/screens") page = <ScreensPage />;
	else if (path === "/settings") page = <SettingsPage name={name} />;
	else page = <Empty icon={<Smartphone size={32} />} title="Page not found" />;

	return (
		<div className="min-h-screen">
			<header className="sticky top-0 z-10 border-b bg-white/90 backdrop-blur dark:bg-zinc-950/90">
				<div className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
					<span className="font-semibold">spareline</span>
					<nav className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
						{NAV.map((item) => {
							const active =
								item.path === "/"
									? path === "/" || path === "/phones"
									: path.startsWith(item.path);
							const Icon = item.icon;
							return (
								<a
									key={item.path}
									{...linkProps(item.path)}
									className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm ${
										active
											? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
											: "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
									}`}
								>
									<Icon size={15} />
									{item.label}
								</a>
							);
						})}
					</nav>
					<div className="ml-auto flex items-center gap-2 text-xs">
						{adb && (
							<Badge
								tone={adb.reachable ? "good" : "bad"}
								title={adb.error ?? `adb protocol ${adb.version}`}
							>
								{adb.reachable
									? "adb connected"
									: `adb unreachable since ${ago(adb.since)}`}
							</Badge>
						)}
						{!connected && <Badge tone="warn">Live updates paused</Badge>}
						<a
							{...linkProps("/settings")}
							title="Settings"
							className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
								path === "/settings"
									? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
									: "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
							}`}
						>
							<Settings size={14} /> {name}
						</a>
						<button
							type="button"
							onClick={() => void onSignOut()}
							title="Sign out"
							className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
						>
							<LogOut size={14} /> Sign out
						</button>
					</div>
				</div>
			</header>
			<main className="mx-auto flex max-w-screen-2xl flex-col gap-8 px-4 py-6">
				<StatusContext value={status}>{page}</StatusContext>
				{(path === "/" || path === "/phones") && recent.length > 0 && (
					<section className="flex flex-col gap-2">
						<h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
							Recent activity
						</h2>
						<ul className="divide-y rounded-xl border bg-white text-sm dark:bg-zinc-900">
							{recent.slice(0, 8).map((event) => (
								<li
									key={event.id}
									className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2"
								>
									<span
										className="w-20 shrink-0 text-xs text-zinc-500"
										title={event.at}
									>
										{ago(event.at)}
									</span>
									<span className="font-medium">
										{EVENT_LABEL[event.kind] ?? event.kind}
									</span>
									{event.serial && (
										<span className="font-mono text-xs text-zinc-500">
											{event.serial}
										</span>
									)}
								</li>
							))}
						</ul>
					</section>
				)}
			</main>
		</div>
	);
}
