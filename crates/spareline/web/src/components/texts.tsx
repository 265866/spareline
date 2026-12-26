import { Paperclip } from "lucide-react";
import { ErrorState, List, LoadMore, Skeleton, useFormat } from "pergola";
import type { ReactNode } from "react";
import type { AttachmentView, MessageView } from "../api";
import { ago, formatNumber } from "../format";
import { identity, type Messages } from "../messages";
import { AppLink } from "../router";
import { Ago, When } from "./when";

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
	const { sentAt, receivedAt } = message;
	if (!sentAt) return null;
	const received = Date.parse(receivedAt);
	if (received - Date.parse(sentAt) < 10 * 60_000) return null;
	return (
		<span className="warned">
			sent{" "}
			<When exact={[{ label: "Sent", at: sentAt }]}>
				{ago(sentAt, received).replace(" ago", "")}
			</When>{" "}
			before it arrived
		</span>
	);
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
				<span className="muted">
					<Ago
						at={message.receivedAt}
						label="Received (phone clock)"
						more={[{ label: "Stored", at: message.ingestedAt }]}
					/>
				</span>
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
							key={identity(message)}
							message={message}
							isFresh={texts.fresh.has(identity(message))}
							showNumber={showNumber}
						/>
					))}
				</List>
			)}
			{texts.hadOlder && (
				<LoadMore
					label="Show older texts"
					end="That was the oldest text"
					onMore={texts.loadOlder}
					busy={texts.loadingOlder}
					error={texts.olderError}
				/>
			)}
		</>
	);
}
