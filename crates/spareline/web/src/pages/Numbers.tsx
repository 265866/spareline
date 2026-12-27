import { Hash, MessageSquare, Search } from "lucide-react";
import {
	Button,
	Card,
	CodeText,
	DataTable,
	EmptyState,
	ErrorState,
	FilterBar,
	FormField,
	Page,
	SearchField,
	Section,
	Skeleton,
	type TableColumn,
	TextField,
} from "pergola";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";
import { type NumberView, useResource } from "../api";
import { NoteEditor, noteKey } from "../components/note";
import { Service } from "../components/status";
import { TextList } from "../components/texts";
import { Ago } from "../components/when";
import {
	closeDraft,
	closeUntouched,
	openDraft,
	saveDraft,
	typeDraft,
	useDraft,
	useDrafts,
} from "../drafts";
import { formatNumber } from "../format";
import { useMessages } from "../messages";
import {
	isNumberOpen,
	NUMBERS,
	numberNamed,
	numberOf,
	numberPath,
	recordOf,
	saveNumber,
	settleNumber,
} from "../numbers";
import { isRecordId } from "../phone-number";
import { AppLink, replacePath, setQuery } from "../router";
import { visibleNumbers } from "../search";
import * as shapes from "../shapes";
import { runTask, useTask } from "../tasks";

function Where({ number }: { number: NumberView }) {
	if (!number.phone) return <span className="muted">No SIM linked</span>;
	const phone = `${number.phone.model ?? "Phone"} · SIM ${number.phone.slot + 1}`;
	return (
		<span className="where">
			{number.phone.removedAt ? (
				<span className="warned">
					SIM removed <Ago at={number.phone.removedAt} label="Removed" /> (was
					in {phone})
				</span>
			) : (
				<span>{phone}</span>
			)}
			<CodeText muted>{number.phone.serial}</CodeText>
		</span>
	);
}

const COLUMNS: TableColumn<NumberView>[] = [
	{
		id: "number",
		header: "Number",
		width: "160px",
		cell: (number) => (
			<AppLink className="number" href={`/numbers/${number.id}`}>
				{number.e164 ? formatNumber(number.e164) : "Not detected"}
			</AppLink>
		),
		card: { line: 1 },
	},
	{
		id: "e164",
		header: "E.164",
		width: "130px",
		wrap: true,
		cell: (number) => (
			<span className="where">
				{number.e164 && <CodeText muted>{number.e164}</CodeText>}
				{number.source === "manual" && (
					<span className="muted">(set by hand)</span>
				)}
			</span>
		),
		card: { line: 2, side: "full" },
	},
	{
		id: "note",
		header: "Note",
		width: "2fr",
		wrap: true,
		cell: (number) => <NoteEditor number={number} />,
		card: { line: 3, side: "full" },
	},
	{
		id: "where",
		header: "Where",
		width: "1.2fr",
		wrap: true,
		cell: (number) => <Where number={number} />,
		card: { line: 4, side: "full" },
	},
	{
		id: "service",
		header: "Service",
		width: "150px",
		cell: (number) => <Service number={number} />,
		card: { line: 1, side: "end" },
	},
];

function countOf(shown: number, all: number): string {
	return shown === all
		? `${all} number${all === 1 ? "" : "s"}`
		: `${shown} of ${all} numbers`;
}

// Every number is page text (no paging), so the browser's find-in-page
// searches all of them; the search box narrows the rows.
export function NumbersPage({ search }: { search: string | null }) {
	const { data, error, reload } = useResource<{ numbers: NumberView[] }>(
		NUMBERS,
		shapes.numbers,
	);
	const list = data?.numbers;
	const query = search ?? "";
	const drafts = useDrafts();
	const shown = useMemo(
		() =>
			list &&
			visibleNumbers(
				list,
				query,
				new Set(
					list.map(({ id }) => id).filter((id) => drafts.has(noteKey(id))),
				),
			),
		[list, query, drafts],
	);
	useEffect(() => closeUntouched, []);
	return (
		<Page title="Numbers">
			<FilterBar
				label="Filter numbers"
				search={
					<SearchField
						label="Search numbers"
						placeholder="Number in any format, note, or phone"
						value={query}
						onChange={(value) => setQuery("q", value || null)}
					/>
				}
				result={
					list && shown
						? countOf(shown.length, list.length)
						: error
							? ""
							: "Loading…"
				}
			/>
			{error && (
				<ErrorState
					look="line"
					title="Could not load numbers"
					error={error}
					onRetry={reload}
				/>
			)}
			{list?.length === 0 ? (
				<EmptyState icon={<Hash size={32} />} title="No numbers yet">
					A number appears when a phone with a SIM comes online.
				</EmptyState>
			) : list && shown?.length === 0 ? (
				<EmptyState
					kind="no-match"
					icon={<Search size={32} />}
					title="No numbers match"
				>
					Search by any part of a number in any format, such as (512) 555 or
					+1512, its note, or its phone and SIM slot.
				</EmptyState>
			) : (
				(shown || !error) && (
					<Section aria-label="Numbers">
						<DataTable
							label="Numbers"
							columns={COLUMNS}
							rows={shown ?? []}
							rowKey={(number) => String(number.id)}
							loading={!shown}
							stale={error !== null}
							cardsBelow={960}
						/>
					</Section>
				)
			)}
		</Page>
	);
}

// An address may name a number by its record's id, or by the number itself,
// which can move to another record. The second is only a way to the first.
export function NumberPage({ name }: { name: string }) {
	return isRecordId(name) ? (
		<RecordPage key={name} id={Number(name)} />
	) : (
		<NamedNumberPage key={name} name={name} />
	);
}

function NamedNumberPage({ name }: { name: string }) {
	const { data, error, errorStatus, reload } = useResource<NumberView>(
		numberPath(name),
		numberNamed(name),
	);
	useEffect(() => {
		if (data) replacePath(numberPath(data.id));
	}, [data]);
	return (
		<NumberFrame title="Number">
			{error ? (
				<ErrorState
					title="Could not load this number"
					error={error}
					onRetry={errorStatus === 404 ? undefined : reload}
				/>
			) : (
				<Skeleton lines={6} />
			)}
		</NumberFrame>
	);
}

function NumberFrame({
	title,
	status,
	children,
}: {
	title: string;
	status?: ReactNode;
	children: ReactNode;
}) {
	return (
		<Page
			title={title}
			crumbs={[{ label: "Numbers", href: NUMBERS }]}
			back={{ href: NUMBERS, label: "Numbers" }}
			status={status}
		>
			{children}
		</Page>
	);
}

function RecordPage({ id }: { id: number }) {
	const { data, error, errorStatus, reload } = useResource<NumberView>(
		numberPath(id),
		numberOf(id),
	);
	useEffect(() => closeUntouched, []);
	const name = data?.e164 ? formatNumber(data.e164) : "Number not detected";
	return (
		<NumberFrame
			title={data ? name : "Number"}
			status={data && <Service number={data} />}
		>
			{error && (
				<ErrorState
					look={data ? "line" : "panel"}
					title={
						data
							? "Could not refresh this number"
							: "Could not load this number"
					}
					error={error}
					onRetry={errorStatus === 404 ? undefined : reload}
				/>
			)}
			{!data && !error && <Skeleton lines={6} />}
			{data && (
				<>
					<Card as="div">
						<div className="number-card">
							<Where number={data} />
							{data.sim && (
								<CodeText muted>{`ICCID ${data.sim.iccid}`}</CodeText>
							)}
							<NumberOverride number={data} />
							<NoteEditor
								number={data}
								placeholder="Add a note, such as where this number is advertised"
							/>
						</div>
					</Card>
					<NumberTexts id={id} />
				</>
			)}
		</NumberFrame>
	);
}

// Every text to this number, newest first, live.
function NumberTexts({ id }: { id: number }) {
	const texts = useMessages(`${numberPath(id)}/messages`, { numberId: id });
	return (
		<Section
			title="Texts"
			frame="none"
			count={
				texts.loaded
					? `${texts.messages.length}${texts.loadOlder ? "+" : ""}`
					: undefined
			}
		>
			<div className="texts">
				<TextList
					texts={texts}
					label="Texts"
					failed="Could not load texts"
					showNumber={false}
					empty={
						<EmptyState icon={<MessageSquare size={32} />} title="No texts yet">
							Texts to this number appear here within seconds of reaching the
							phone.
						</EmptyState>
					}
				/>
			</div>
		</Section>
	);
}

// The detected number is used unless the owner types a correction.
function NumberOverride({ number }: { number: NumberView }) {
	const { id } = number;
	const key = `e164:${id}`;
	const draft = useDraft(key);
	const { running, error, unclear } = useTask(key);
	const start = useRef<HTMLButtonElement>(null);
	const isOpen = draft !== undefined;
	const wasOpen = useRef(isOpen);
	// Closing gives focus back, unless it is somewhere else by now.
	useLayoutEffect(() => {
		if (wasOpen.current && !isOpen && document.activeElement === document.body)
			start.current?.focus();
		wasOpen.current = isOpen;
	}, [isOpen]);
	const isSeen = () => isNumberOpen(id);
	const failed = `Could not change ${formatNumber(number.e164)}`;
	const isManual = number.source === "manual";
	const trouble = error ?? unclear;
	return (
		<div className="override">
			<div className="override-line">
				{isManual ? (
					<>
						<span className="muted">
							Set by hand{number.confirmedBy ? ` by ${number.confirmedBy}` : ""}
							; the SIM reports{" "}
							{number.detectedE164
								? formatNumber(number.detectedE164)
								: "nothing"}
							.
						</span>
						<Button
							ref={start}
							variant="link"
							busy={running}
							onClick={() =>
								void runTask<unknown>(key, {
									work: (turn) => saveNumber(id, { e164: null }, turn),
									thing: recordOf(id),
									settle: () => settleNumber(id, { e164: null }),
									failed,
									isSeen,
								})
							}
						>
							Use the detected number
						</Button>
					</>
				) : (
					<>
						<span className="muted">
							{number.source === "detected"
								? "Detected from the SIM."
								: "The SIM does not report its number."}
						</span>
						{!draft && (
							<Button
								ref={start}
								variant="link"
								onClick={() => openDraft(key, "")}
							>
								{number.source === "none" ? "Enter the number" : "Correct it"}
							</Button>
						)}
					</>
				)}
			</div>
			{draft && (
				<form
					className="form-row override-form"
					onSubmit={(event) => {
						event.preventDefault();
						void saveDraft(key, {
							save: (e164, turn) => saveNumber(id, { e164 }, turn),
							thing: recordOf(id),
							settle: (e164) => settleNumber(id, { e164 }),
							failed,
							isSeen,
						});
					}}
				>
					<div className="form-name">
						<FormField label="Correct number" hideLabel error={trouble}>
							<TextField
								// Not when a page with a half-typed number opens again.
								autoFocus={draft.text === ""}
								inputMode="tel"
								placeholder="+1 512 555 0101"
								value={draft.text}
								onValueChange={(value) => typeDraft(key, value)}
								onKeyDown={(event) => {
									if (event.key === "Escape") closeDraft(key);
								}}
							/>
						</FormField>
					</div>
					<Button type="submit" variant="primary" busy={running}>
						Save
					</Button>
					<Button variant="ghost" onClick={() => closeDraft(key)}>
						Cancel
					</Button>
				</form>
			)}
			{trouble && !draft && (
				<p role="alert" className="failed">
					{trouble}
				</p>
			)}
		</div>
	);
}
