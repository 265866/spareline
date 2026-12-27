import { useFormat } from "pergola";
import {
	Fragment,
	type ReactNode,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useAgo } from "../clock";

type Exact = { label: string; at: string };

// Below the time, or above it where there is no room. It is drawn at the
// end of the page, because lists and tables cut off what leaves them.
function Tip({
	id,
	anchor,
	exact,
}: {
	id: string;
	anchor: HTMLElement;
	exact: readonly Exact[];
}) {
	const format = useFormat();
	const box = useRef<HTMLSpanElement>(null);
	useLayoutEffect(() => {
		const tip = box.current;
		if (!tip) return;
		const from = anchor.getBoundingClientRect();
		const { width, height } = tip.getBoundingClientRect();
		const left = Math.min(from.left, innerWidth - width - 8);
		const below = from.bottom + 4;
		const isTight = below + height > innerHeight - 8;
		tip.style.left = `${Math.max(8, left)}px`;
		tip.style.top = `${isTight ? from.top - height - 4 : below}px`;
	}, [anchor]);
	return createPortal(
		<span ref={box} id={id} role="tooltip" className="when-tip">
			{exact.map(({ label, at }) => (
				<Fragment key={label}>
					<span>{label}</span>
					<time dateTime={at}>{format.date(at, "full")}</time>
				</Fragment>
			))}
		</span>,
		document.body,
	);
}

// A short time on one line. The exact one shows under the pointer, with
// focus and after a tap.
export function When({
	exact,
	children,
}: {
	exact: readonly Exact[];
	children: ReactNode;
}) {
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const [isOpen, setOpen] = useState(false);
	useEffect(() => {
		if (!isOpen) return;
		const close = () => setOpen(false);
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") close();
		};
		// A tap elsewhere closes it. On a phone nothing else says so.
		const onPress = (event: PointerEvent) => {
			if (!button.current?.contains(event.target as Node)) close();
		};
		window.addEventListener("scroll", close, { passive: true });
		window.addEventListener("keydown", onKey);
		window.addEventListener("pointerdown", onPress);
		return () => {
			window.removeEventListener("scroll", close);
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointerdown", onPress);
		};
	}, [isOpen]);
	return (
		<button
			ref={button}
			type="button"
			className="when"
			aria-describedby={isOpen ? id : undefined}
			onPointerEnter={(event) => {
				if (event.pointerType === "mouse") setOpen(true);
			}}
			onPointerLeave={(event) => {
				if (
					event.pointerType === "mouse" &&
					document.activeElement !== button.current
				)
					setOpen(false);
			}}
			onFocus={() => setOpen(true)}
			onBlur={() => setOpen(false)}
			onClick={() => setOpen(true)}
		>
			{children}
			{isOpen && button.current && (
				<Tip id={id} anchor={button.current} exact={exact} />
			)}
		</button>
	);
}

function Age({ at }: { at: string }) {
	return <time dateTime={at}>{useAgo(at)}</time>;
}

// How long ago something was, with the moment itself on hover, focus or tap.
export function Ago({
	at,
	label,
	more = [],
}: {
	at: string;
	// What happened then: "Received".
	label: string;
	more?: readonly Exact[];
}) {
	return (
		<When exact={[{ label, at }, ...more]}>
			<Age at={at} />
		</When>
	);
}
