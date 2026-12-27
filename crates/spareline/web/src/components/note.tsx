import { Check, Pencil, X } from "lucide-react";
import { Button, IconButton } from "pergola";
import { useLayoutEffect, useRef } from "react";
import type { NumberView } from "../api";
import {
	closeDraft,
	openDraft,
	saveDraft,
	typeDraft,
	useDraft,
} from "../drafts";
import { formatNumber } from "../format";
import { isNoteOpen, recordOf, saveNumber, settleNumber } from "../numbers";
import { useTask } from "../tasks";

export const noteKey = (id: number) => `note:${id}`;

// The note is page text, so the browser's find-in-page sees it; the pencil
// opens a text box. Enter (without Shift) or the check saves, Escape cancels.
export function NoteEditor({
	number,
	placeholder = "Add a note",
}: {
	number: NumberView;
	placeholder?: string;
}) {
	const key = noteKey(number.id);
	const draft = useDraft(key);
	const { running, error, unclear } = useTask(key);
	const pencil = useRef<HTMLButtonElement>(null);
	const box = useRef<HTMLTextAreaElement>(null);
	const wasOpen = useRef(draft !== undefined);
	const isOpen = draft !== undefined;
	// Opening puts the caret in the text. Closing gives focus back, unless it
	// is somewhere else by now.
	useLayoutEffect(() => {
		if (isOpen === wasOpen.current) return;
		wasOpen.current = isOpen;
		if (isOpen) box.current?.focus();
		else if (document.activeElement === document.body) pencil.current?.focus();
	}, [isOpen]);

	if (!draft) {
		const edit = () => openDraft(key, number.note);
		return number.note ? (
			<div className="note">
				<span className="note-text">{number.note}</span>
				<span className="note-pencil">
					<IconButton
						ref={(button) => {
							pencil.current = button as HTMLButtonElement | null;
						}}
						size="sm"
						label="Edit note"
						icon={<Pencil size={12} />}
						onClick={edit}
					/>
				</span>
			</div>
		) : (
			<span className="note-add">
				<Button
					ref={pencil}
					size="sm"
					variant="ghost"
					icon={<Pencil size={12} />}
					onClick={edit}
				>
					{placeholder}
				</Button>
			</span>
		);
	}
	const save = () =>
		void saveDraft(key, {
			save: (note, turn) => saveNumber(number.id, { note }, turn),
			thing: recordOf(number.id),
			settle: (note) => settleNumber(number.id, { note }),
			failed: `Could not save the note of ${formatNumber(number.e164)}`,
			isSeen: () => isNoteOpen(number.id),
		});
	return (
		<div className="note-editor">
			<div className="note">
				<textarea
					ref={box}
					rows={2}
					className="note-box"
					aria-label="Note"
					aria-invalid={error !== null || undefined}
					value={draft.text}
					onChange={(event) => typeDraft(key, event.target.value)}
					onKeyDown={(event) => {
						if (event.nativeEvent.isComposing) return;
						if (event.key === "Enter" && !event.shiftKey) {
							event.preventDefault();
							save();
						}
						if (event.key === "Escape") closeDraft(key);
					}}
				/>
				<IconButton
					size="sm"
					label="Save note"
					icon={<Check size={16} />}
					busy={running}
					onClick={save}
				/>
				<IconButton
					size="sm"
					label="Cancel"
					icon={<X size={16} />}
					onClick={() => closeDraft(key)}
				/>
			</div>
			{(error ?? unclear) && (
				<p role="alert" className="failed">
					{error ?? unclear}
				</p>
			)}
		</div>
	);
}
