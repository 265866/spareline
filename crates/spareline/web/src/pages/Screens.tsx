import { MonitorPlay, MonitorSmartphone } from "lucide-react";
import { Card, EmptyState, ErrorState, Page, Skeleton } from "pergola";
import { useEffect } from "react";
import { type PhoneView, useResource } from "../api";
import { PhoneStatusLabel } from "../components/status";
import { phoneModel, phoneNumbers } from "../phone-names";
import * as shapes from "../shapes";

// The live screen brings the video code, which no other page needs.
export const loadScreenPage = () =>
	import("./Screen").then(({ ScreenPage }) => ({ default: ScreenPage }));

// Every phone as a static tile. Nothing streams until a tile is opened.
export function ScreensPage() {
	const { data, error, reload } = useResource<{ phones: PhoneView[] }>(
		"/phones",
		shapes.phones,
	);
	const list = data?.phones;
	// So a tile opens at once. One that cannot load says so when it is opened.
	useEffect(() => void loadScreenPage().catch(() => {}), []);
	const online = list?.filter((phone) => phone.status === "online") ?? [];
	const others = list?.filter((phone) => phone.status !== "online") ?? [];
	return (
		<Page
			title="Screens"
			meta={
				list
					? `${online.length} of ${list.length} phones online. Open a phone to see and control its screen.`
					: error
						? undefined
						: "Loading…"
			}
		>
			{error && (
				<ErrorState
					look="line"
					title="Could not load phones"
					error={error}
					onRetry={reload}
				/>
			)}
			{!list && !error && <Skeleton height={120} />}
			{list?.length === 0 && (
				<EmptyState
					icon={<MonitorSmartphone size={32} />}
					title="No phones yet"
				>
					Plug a phone into the host with USB debugging on.
				</EmptyState>
			)}
			<div className="tiles">
				{[...online, ...others].map((phone) => (
					<Card
						key={phone.serial}
						href={`/screens/${encodeURIComponent(phone.serial)}`}
						title={phoneModel(phone)}
						headingLevel={2}
						subtitle={phone.serial}
						monoSubtitle
						end={<PhoneStatusLabel phone={phone} />}
					>
						<span className="muted">{phoneNumbers(phone)}</span>
						{phone.status === "online" && (
							<span className="view-screen">
								<MonitorPlay size={15} />
								View screen
							</span>
						)}
					</Card>
				))}
			</div>
		</Page>
	);
}
