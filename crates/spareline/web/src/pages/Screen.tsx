import { AndroidMotionEventAction } from "@yume-chan/scrcpy";
import { ChevronLeft, Circle, RotateCw, Square } from "lucide-react";
import {
	Button,
	CodeText,
	Keys,
	MetaRow,
	Page,
	StatusLabel,
	useMediaQuery,
} from "pergola";
import {
	type CSSProperties,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { type PhoneView, useResource } from "../api";
import { isLeaveKey, LEAVE_KEYS } from "../leave-key";
import { phoneModel, phoneNumbers } from "../phone-names";
import { ScreenStream, type StreamState } from "../screen-stream";
import * as shapes from "../shapes";

// Android key codes for the navigation buttons and the keys that are not
// typed as text.
const KEY = { back: 4, home: 3, recents: 187 } as const;
const SPECIAL_KEYS: Record<string, number> = {
	Enter: 66,
	NumpadEnter: 66,
	Backspace: 67,
	Delete: 112,
	Tab: 61,
	Escape: 111,
	ArrowUp: 19,
	ArrowDown: 20,
	ArrowLeft: 21,
	ArrowRight: 22,
	Home: 122,
	End: 123,
	PageUp: 92,
	PageDown: 93,
};

// The phone's stream on the canvas. A browser that cannot play the video
// gets a stream in the "unsupported" state that says so.
function useStream(serial: string): {
	canvas: RefObject<HTMLCanvasElement | null>;
	stream: RefObject<ScreenStream | null>;
	state: StreamState | null;
} {
	const canvas = useRef<HTMLCanvasElement>(null);
	const stream = useRef<ScreenStream | null>(null);
	const [state, setState] = useState<StreamState | null>(null);
	useEffect(() => {
		if (!canvas.current) return;
		const current = new ScreenStream(canvas.current, serial, setState);
		stream.current = current;
		return () => {
			current.dispose();
			stream.current = null;
			setState(null);
		};
	}, [serial]);
	return { canvas, stream, state };
}

function StreamBadge({
	phone,
	state,
}: {
	phone: PhoneView | undefined;
	state: StreamState | null;
}) {
	if (phone && phone.status !== "online")
		return <StatusLabel tone="danger">Offline</StatusLabel>;
	switch (state?.phase) {
		case "live":
			return <StatusLabel tone="ok">Live</StatusLabel>;
		case "starting":
		case "connecting":
			return <StatusLabel tone="info">Starting</StatusLabel>;
		case "restarting":
			return <StatusLabel tone="warning">Restarting</StatusLabel>;
		case "offline":
			return <StatusLabel tone="danger">Offline</StatusLabel>;
		case "failed":
			return (
				<StatusLabel tone="danger">
					{state.stopped ? "Failed" : "Failed, retrying"}
				</StatusLabel>
			);
		case "unsupported":
			return <StatusLabel tone="danger">Can't play video</StatusLabel>;
		default:
			return <StatusLabel tone="neutral">Paused</StatusLabel>;
	}
}

export function ScreenPage({ serial }: { serial: string }) {
	const phones = useResource<{ phones: PhoneView[] }>("/phones", shapes.phones);
	const phone = phones.data?.phones.find((p) => p.serial === serial);
	const { canvas, stream, state } = useStream(serial);
	const surface = useRef<HTMLDivElement>(null);
	const controls = useRef<HTMLButtonElement>(null);
	const lead = useRef<HTMLDivElement>(null);
	const pressed = useRef(new Set<number>());

	const toVideo = (event: { clientX: number; clientY: number }) => {
		const rect = canvas.current?.getBoundingClientRect();
		if (!rect || !state?.width || !state.height || rect.width === 0)
			return null;
		return {
			x: ((event.clientX - rect.left) / rect.width) * state.width,
			y: ((event.clientY - rect.top) / rect.height) * state.height,
		};
	};
	const pointer = (
		event: ReactPointerEvent<HTMLCanvasElement>,
		action: AndroidMotionEventAction,
	) => {
		const point = toVideo(event);
		if (!point) return;
		const id =
			event.pointerType === "touch" ? BigInt(event.pointerId) : undefined;
		stream.current?.touch(action, point.x, point.y, id);
	};

	// React's wheel listener is passive, so it cannot stop the page scrolling.
	useEffect(() => {
		const element = canvas.current;
		if (!element) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const point = toVideo(event);
			if (point)
				stream.current?.scroll(point.x, point.y, event.deltaX, event.deltaY);
		};
		element.addEventListener("wheel", onWheel, { passive: false });
		return () => element.removeEventListener("wheel", onWheel);
	});

	const onKeyDown = (event: React.KeyboardEvent) => {
		// Not a key for the page, whatever the phone makes of it.
		event.stopPropagation();
		if (isLeaveKey(event.nativeEvent)) {
			event.preventDefault();
			controls.current?.focus();
			return;
		}
		// Until the phone takes keys, they are the browser's.
		if (state?.phase !== "live") return;
		const current = stream.current;
		if (!current || event.metaKey || (event.ctrlKey && event.key === "v"))
			return;
		const code = SPECIAL_KEYS[event.code];
		if (code !== undefined) current.key(code);
		else if (event.key.length === 1 && !event.ctrlKey && !event.altKey)
			current.text(event.key);
		else return;
		event.preventDefault();
	};

	const isLive = state?.phase === "live";
	const press = (label: string, icon: ReactNode, code: number) => (
		<Button
			ref={code === KEY.back ? controls : undefined}
			icon={icon}
			disabled={!isLive}
			onClick={() => {
				stream.current?.key(code);
				surface.current?.focus();
			}}
		>
			{label}
		</Button>
	);

	// Where the screen starts, so that all of it fits above what is below.
	const [top, setTop] = useState(0);
	useLayoutEffect(() => {
		const above = lead.current;
		if (!above) return;
		const measure = () => {
			const box = surface.current?.getBoundingClientRect();
			if (box) setTop(Math.round(box.top + window.scrollY));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(above);
		observer.observe(document.documentElement);
		return () => observer.disconnect();
	}, []);
	// A phone on its side has no room for the bar under the screen.
	const isShort = useMediaQuery("(max-height: 520px)");

	return (
		<Page
			hidePhoneBar={isShort}
			title={phoneModel(phone)}
			crumbs={[{ label: "Screens", href: "/screens" }]}
			back={{ href: "/screens", label: "All screens" }}
			status={<StreamBadge phone={phone} state={state} />}
			meta={
				<MetaRow>
					<CodeText>{serial}</CodeText>
					{phoneNumbers(phone)}
					{isLive &&
						`${state.width}×${state.height} · ${state.fps.toFixed(0)} fps · ${state.kbps} kbps`}
				</MetaRow>
			}
		>
			<div
				className="screen"
				style={{ "--screen-top": `${top}px` } as CSSProperties}
			>
				<div ref={lead} className="screen-controls">
					{press("Back", <ChevronLeft size={15} />, KEY.back)}
					{press("Home", <Circle size={13} />, KEY.home)}
					{press("Recents", <Square size={13} />, KEY.recents)}
					<span id="screen-leave" className="screen-help">
						<Keys keys={LEAVE_KEYS} /> leaves the screen
					</span>
				</div>
				<div
					ref={surface}
					role="application"
					aria-label="Phone screen"
					aria-describedby="screen-leave"
					data-pg-keys="own"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: the remote screen must take focus to receive typed keys.
					tabIndex={0}
					onKeyDown={onKeyDown}
					onPaste={(event) => {
						const text = event.clipboardData.getData("text");
						if (text) stream.current?.text(text);
						event.preventDefault();
					}}
					className="screen-surface"
				>
					<canvas
						ref={canvas}
						onPointerDown={(event) => {
							surface.current?.focus();
							event.currentTarget.setPointerCapture(event.pointerId);
							pressed.current.add(event.pointerId);
							pointer(event, AndroidMotionEventAction.Down);
						}}
						onPointerMove={(event) => {
							if (pressed.current.has(event.pointerId))
								pointer(event, AndroidMotionEventAction.Move);
						}}
						onPointerUp={(event) => {
							if (!pressed.current.delete(event.pointerId)) return;
							pointer(event, AndroidMotionEventAction.Up);
						}}
						onPointerCancel={(event) => {
							if (!pressed.current.delete(event.pointerId)) return;
							pointer(event, AndroidMotionEventAction.Up);
						}}
						onContextMenu={(event) => event.preventDefault()}
						style={
							state?.width && state.height
								? { aspectRatio: `${state.width} / ${state.height}` }
								: { width: 270, height: 600 }
						}
					/>
					{!isLive && (
						<div className="screen-over">
							{state?.message ?? "Connecting…"}
							{state?.stopped && (
								<Button
									icon={<RotateCw size={14} />}
									onClick={() => stream.current?.retry()}
								>
									Retry
								</Button>
							)}
						</div>
					)}
				</div>
				<p className="screen-help">
					Click or drag on the screen to touch, scroll to swipe. Click the
					screen first to type; paste works. Enter, Backspace, Delete, Tab,
					Escape, the arrows, Home, End, Page up and Page down go to the phone,
					also while you hold Ctrl, Alt or Shift. Letters, digits and signs go
					there too, unless you hold Ctrl or Alt. What you hold Command with
					stays in the browser.
				</p>
			</div>
		</Page>
	);
}
