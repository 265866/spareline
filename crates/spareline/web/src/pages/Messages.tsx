import { MessageSquare, Search } from "lucide-react";
import { EmptyState, FilterBar, Page, SearchField } from "pergola";
import { TextList } from "../components/texts";
import { useMessages } from "../messages";
import { setQuery } from "../router";

// Every incoming text across all numbers, newest first, live. The search
// waits for a pause in typing.
export function MessagesPage({ search }: { search: string | null }) {
	const query = search?.trim() ?? "";
	const texts = useMessages(
		`/messages${query ? `?q=${encodeURIComponent(query)}` : ""}`,
	);
	return (
		<Page
			title="All messages"
			meta="Every incoming text, newest first. New ones appear as they arrive."
		>
			<FilterBar
				label="Filter messages"
				search={
					<SearchField
						label="Search messages"
						placeholder="Text, sender, number, or note"
						value={search ?? ""}
						settle={300}
						onChange={(value) => setQuery("q", value.trim() ? value : null)}
					/>
				}
			/>
			<TextList
				texts={texts}
				label="Messages"
				failed="Could not load messages"
				showNumber
				empty={
					query ? (
						<EmptyState
							kind="no-match"
							icon={<Search size={32} />}
							title="No texts match"
						>
							Try another search.
						</EmptyState>
					) : (
						<EmptyState icon={<MessageSquare size={32} />} title="No texts yet">
							Texts appear here within seconds of reaching a phone.
						</EmptyState>
					)
				}
			/>
		</Page>
	);
}
