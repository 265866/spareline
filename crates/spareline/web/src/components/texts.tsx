import { Paperclip } from "lucide-react";
import {
	ErrorState,
	List,
	LoadMore,
	RelativeTime,
	Skeleton,
	useFormat,
} from "pergola";
import type { ReactNode } from "react";
import type { AttachmentView, MessageView } from "../api";
import { formatNumber } from "../format";
import type { Messages } from "../messages";
import { AppLink } from "../router";

// Senders are leads' numbers, which stay visible; short codes and names are
// shown as the phone reports them.
function sender(from: string | null): string {
	if (!from) return "Unknown sender";
	return /^\+\d{8,15}$/.test(from) ? formatNumber(from) : from;
}

function Attachment({ attachment }: { attachment: AttachmentView }) {
	const format = useFormat();
	if (/^image\/(png|jpeg|gif|webp|bmp)$/.test(attachment.contentType))
		return (
			<a href={attachment.url} target="_blank" rel="noreferrer">
				<img
					src={attachment.url}
					alt={attachment.filename ?? "Picture"}
					loading="lazy"
					className="text-picture"
				/>
			</a>
		);
	return (
		<a href={attachment.url} className="text-file">
			<Paperclip size={12} />
			{attachment.filename ?? attachment.contentType} ·{" "}
			{format.bytes(attachment.size)}
		</a>
	);
}

// The carrier holds texts while a phone is out of service; a long gap
// between sending and receiving is worth showing.
function Held({ message }: { message: MessageView }) {
	const format = useFormat();
	if (!message.sentAt) return null;
	const received = Date.parse(message.receivedAt);
	if (!(received - Date.parse(message.sentAt) >= 10 * 60_000)) return null;
	return (
		<span className="warned">
			sent{" "}
			<RelativeTime
				at={message.sentAt}
				now={received}
				style="bare"
				dateAfter={false}
			/>{" "}
			before it arrived, at {format.date(message.sentAt, "short")}
		</span>
	);
}

// When the server got it, once that is another minute than the phone's clock
// says it arrived.
function Stored({ message }: { message: MessageView }) {
	const format = useFormat();
	const [stored, received] = [message.ingestedAt, message.receivedAt].map(
		(time) => format.date(time, "short"),
	);
	if (stored === received) return null;
	return <span className="muted">stored {stored}</span>;
}

function To({ message: { number } }: { message: MessageView }) {
	return (
		<span className="muted">
			to{" "}
			{number ? (
				<AppLink className="link" href={`/numbers/${number.id}`}>
					{number.e164 ? formatNumber(number.e164) : "number not detected"}
				</AppLink>
			) : (
				"unassigned SIM, not known yet"
			)}
			{number?.note && <span className="text-note">{number.note}</span>}
		</span>
	);
}

function Text({
	message,
	isFresh,
	showNumber,
}: {
	message: MessageView;
	isFresh: boolean;
	showNumber: boolean;
}) {
	return (
		<li className="text" data-fresh={isFresh || undefined}>
			<div className="text-from">
				<div className="text-times">
					{" "}
					<RelativeTime
						className="muted"
						at={message.receivedAt}
						exact="short"
						titlePrefix="Received"
					/>
					<Stored message={message} />
				</div>{" "}
				<b>{sender(message.from)}</b>
				{showNumber && <To message={message} />}
			</div>
			<div className="text-main">
				{message.subject && <b>{message.subject}</b>}
				{message.body && <p className="text-body">{message.body}</p>}
				{message.attachments.length > 0 && (
					<div className="text-files">
						{message.attachments.map((attachment) => (
							<Attachment key={attachment.id} attachment={attachment} />
						))}
					</div>
				)}
				<Held message={message} />
			</div>
		</li>
	);
}

// A live list of texts, newest first, with what it says when there are none
// and when it could not load.
export function TextList({
	texts,
	label,
	failed,
	empty,
	showNumber,
}: {
	texts: Messages;
	label: string;
	failed: string;
	empty: ReactNode;
	showNumber: boolean;
}) {
	return (
		<>
			{texts.error && (
				<ErrorState
					look={texts.loaded ? "line" : "panel"}
					title={failed}
					error={texts.error}
					onRetry={texts.retry}
				/>
			)}
			{!texts.loaded && !texts.error && <Skeleton lines={8} />}
			{texts.loaded && texts.messages.length === 0 && empty}
			{texts.messages.length > 0 && (
				<List framed label={label}>
					{texts.messages.map((message) => (
						<Text
							key={message.seq}
							message={message}
							isFresh={texts.fresh.has(message.seq)}
							showNumber={showNumber}
						/>
					))}
				</List>
			)}
			{texts.loadOlder && (
				<LoadMore
					label="Show older texts"
					onMore={texts.loadOlder}
					busy={texts.loadingOlder}
					error={texts.olderError}
				/>
			)}
		</>
	);
}
