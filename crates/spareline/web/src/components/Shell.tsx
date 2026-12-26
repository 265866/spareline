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
	ConfirmHost,
	IconButton,
	type NavItem,
	type PhoneNavItem,
	RelativeTime,
	RouteFocus,
	StatusDot,
	StatusLabel,
	ToastHost,
} from "pergola";
import type { ReactNode } from "react";
import type { StatusView } from "../api";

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
	connected,
}: {
	adb: StatusView["adb"] | undefined;
	connected: boolean;
}) {
	return (
		<>
			{adb && (
				<StatusLabel tone={adb.reachable ? "ok" : "danger"}>
					{adb.reachable ? "adb connected" : "adb unreachable"}
				</StatusLabel>
			)}
			{!connected && (
				<StatusLabel tone="warning">Live updates paused</StatusLabel>
			)}
		</>
	);
}

// The frame around every page.
export function Shell({
	name,
	path,
	adb,
	connected,
	onSignOut,
	children,
}: {
	name: string;
	path: string;
	adb: StatusView["adb"] | undefined;
	connected: boolean;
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
						{!connected && (
							<span data-tip="Live updates paused">
								<StatusDot tone="warning" label="Live updates paused" />
							</span>
						)}
					</div>
				) : (
					<div className="sidebar-status">
						<Connection adb={adb} connected={connected} />
						{adb?.reachable && adb.version !== null && (
							<span>adb protocol {adb.version}</span>
						)}
					</div>
				)
			}
			phoneStatus={<Connection adb={adb} connected={connected} />}
			banner={
				adb && !adb.reachable ? (
					<div className="adb-banner">
						<b>
							adb unreachable since <RelativeTime at={adb.since} />
						</b>
						{adb.error && <span>{adb.error}</span>}
					</div>
				) : null
			}
			sidebarFooter={({ collapsed }) =>
				collapsed ? (
					<IconButton
						label="Sign out"
						data-tip="Sign out"
						icon={<LogOut size={16} />}
						onClick={onSignOut}
					/>
				) : (
					<div className="account">
						<span>Signed in as {name}</span>
						<Button
							size="sm"
							variant="ghost"
							icon={<LogOut size={14} />}
							onClick={onSignOut}
						>
							Sign out
						</Button>
					</div>
				)
			}
			overlays={
				<>
					{/* Where the page scrolls to is the router's. */}
					<RouteFocus path={path} scroll={false} />
					<ToastHost />
					<ConfirmHost />
				</>
			}
		>
			{children}
		</AppShell>
	);
}
