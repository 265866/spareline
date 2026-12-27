import {
	Hash,
	LogOut,
	type LucideIcon,
	MessageSquare,
	MonitorSmartphone,
	Settings,
	Smartphone,
} from "lucide-react";
import {
	AppShell,
	Button,
	IconButton,
	type NavItem,
	type PhoneNavItem,
	RouteFocus,
	StatusDot,
	StatusLabel,
	useAppShell,
} from "pergola";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import type { StatusView } from "../api";
import { Ago } from "./when";

// Pergola sizes the icons of its own class, larger on a phone.
const icon = (Icon: LucideIcon) => <Icon size={16} className="pg-icon" />;

const PAGES: NavItem[] = [
	{ label: "Phones", href: "/", icon: icon(Smartphone), matches: ["/phones"] },
	{ label: "Numbers", href: "/numbers", icon: icon(Hash) },
	{ label: "Messages", href: "/messages", icon: icon(MessageSquare) },
	{ label: "Screens", href: "/screens", icon: icon(MonitorSmartphone) },
];
const NAV: NavItem[] = [
	...PAGES,
	{ label: "Settings", href: "/settings", icon: icon(Settings) },
];
export const BRAND = {
	name: "spareline",
	mark: <Smartphone size={14} />,
};
// Settings, the theme and Sign out are in the menu on a phone.
const PHONE_ITEMS: PhoneNavItem[] = [
	...PAGES,
	{ opensMenu: true, label: "Menu" },
];

function Connection({
	adb,
	isPaused,
}: {
	adb: StatusView["adb"] | undefined;
	isPaused: boolean;
}) {
	return (
		<>
			{adb && (
				<StatusLabel tone={adb.reachable ? "ok" : "danger"}>
					{adb.reachable ? "adb connected" : "adb unreachable"}
				</StatusLabel>
			)}
			{isPaused && (
				<StatusLabel tone="warning">Live updates paused</StatusLabel>
			)}
		</>
	);
}

function Account({
	name,
	isFolded,
	onSignOut,
}: {
	name: string;
	isFolded: boolean;
	onSignOut: () => void;
}) {
	const { setMenuOpen } = useAppShell();
	const signOut = () => {
		// Messages wait while a phone's menu is open, and one may say that this
		// failed. It closes before a question opens, which gives the focus back
		// to where it was.
		flushSync(() => setMenuOpen(false));
		onSignOut();
	};
	if (isFolded)
		return (
			<IconButton
				label="Sign out"
				data-tip="Sign out"
				icon={<LogOut size={16} />}
				onClick={signOut}
			/>
		);
	return (
		<div className="account">
			<span>Signed in as {name}</span>
			<Button
				size="sm"
				variant="ghost"
				icon={<LogOut size={14} />}
				onClick={signOut}
			>
				Sign out
			</Button>
		</div>
	);
}

// The frame around every page.
export function Shell({
	name,
	path,
	adb,
	isPaused,
	onSignOut,
	children,
}: {
	name: string;
	path: string;
	adb: StatusView["adb"] | undefined;
	isPaused: boolean;
	onSignOut: () => void;
	children: ReactNode;
}) {
	return (
		<AppShell
			brand={BRAND}
			nav={NAV}
			phoneItems={PHONE_ITEMS}
			currentPath={path}
			collapsedKey="spareline.sidebar"
			sidebarTop={({ collapsed }) =>
				collapsed ? (
					<div className="folded-status">
						{adb && (
							<span
								data-tip={adb.reachable ? "adb connected" : "adb unreachable"}
							>
								<StatusDot
									tone={adb.reachable ? "ok" : "danger"}
									label={adb.reachable ? "adb connected" : "adb unreachable"}
								/>
							</span>
						)}
						{isPaused && (
							<span data-tip="Live updates paused">
								<StatusDot tone="warning" label="Live updates paused" />
							</span>
						)}
					</div>
				) : (
					<div className="sidebar-status">
						<Connection adb={adb} isPaused={isPaused} />
						{adb?.reachable && adb.version !== null && (
							<span>adb protocol {adb.version}</span>
						)}
					</div>
				)
			}
			phoneStatus={<Connection adb={adb} isPaused={isPaused} />}
			banner={
				adb && !adb.reachable ? (
					<div className="adb-banner">
						<b>
							adb unreachable since <Ago at={adb.since} label="Since" />
						</b>
						{adb.error && <span>{adb.error}</span>}
					</div>
				) : null
			}
			sidebarFooter={({ collapsed }) => (
				<Account name={name} isFolded={collapsed} onSignOut={onSignOut} />
			)}
			overlays={
				<>
					{/* Where the page scrolls to is the router's. */}
					<RouteFocus path={path} scroll={false} />
				</>
			}
		>
			{children}
		</AppShell>
	);
}
