import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from "react";
import { FINE_HALF_WINDOW_MS, FINE_SNAP_PX, fineRulerTicks, formatRulerSecond, quantizeToFrames, snapToKey } from "./fineSeek.ts";
import type { ScriptFineStep } from "./camera/model.ts";

// SLGO's zoomed timeline (task 12-03-replay-fine-seek, layout approved 2026-12-04): a 44px strip over the full bar,
// ±5 s around a fixed playhead, 100 ms ticks, the selected path shot's keys as diamonds. CS2 has no such control; it
// keeps the bar's language (the bar's fill, white marks, no text shadow).

/** Ticks are built for this long either side of a base; the base moves when the playhead gets this close to an end. */
const TICK_SPAN_MS = 15_000;
const REBASE_MS = 7_000;
/** A press that moves less than this is a click (jump to the frame under the pointer), not a drag. */
const CLICK_SLOP_PX = 3;

export type FineRulerHandle = {
  /** Moves the ruler under the playhead (called every animation frame while playing, and after every change). */
  paint(positionMs: number): void;
};

export type FineRulerKey = { atMs: number; color: string; selected: boolean };

export type ReplayFineRulerProps = {
  ref?: Ref<FineRulerHandle>;
  durationMs: number;
  /** The overlay scale: pointer distances are screen pixels, the ruler is laid out in canvas units. */
  scale: number;
  /** The selected path shot's keys (sorted by time), or null. */
  keys: readonly FineRulerKey[] | null;
  /** The camera script's cut points (task 12-04-replay-camera-script), or null. */
  steps?: readonly ScriptFineStep[] | null;
  operable: boolean;
  /** The position the bar shows (an optimistic or previewed one included). */
  shownMs(): number;
  /** A drag or click on the ruler: the frame to show; `final` on release. */
  onScrub(positionMs: number, final: boolean): void;
  /** Left of the ruler: the time readout and the back controls; right: the forward controls. */
  start: ReactNode;
  end: ReactNode;
  /** Receives the root element (the bar attaches its wheel listener to it). */
  rootRef?: Ref<HTMLDivElement>;
};

export function ReplayFineRuler({ ref, durationMs, scale, keys, steps = null, operable, shownMs, onScrub, start, end, rootRef }: ReplayFineRulerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [widthPx, setWidthPx] = useState(0);
  const [baseMs, setBaseMs] = useState(() => Math.round(shownMs() / 1_000) * 1_000);
  const baseRef = useRef(baseMs);
  baseRef.current = baseMs;
  const pxPerMs = widthPx / (2 * FINE_HALF_WINDOW_MS);
  const pxPerMsRef = useRef(pxPerMs);
  pxPerMsRef.current = pxPerMs;

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    // clientWidth is in canvas units (the canvas is scaled with a transform).
    const measure = () => setWidthPx(track.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const paint = (positionMs: number) => {
    if (Math.abs(positionMs - baseRef.current) > REBASE_MS) {
      const next = Math.round(positionMs / 1_000) * 1_000;
      baseRef.current = next;
      setBaseMs(next);
    }
    if (stripRef.current) stripRef.current.style.transform = `translateX(${(baseRef.current - positionMs) * pxPerMsRef.current}px)`;
  };
  useImperativeHandle(ref, () => ({ paint }));
  // A rebase or a resize moves the strip's origin: repaint at once, not on the next frame.
  useLayoutEffect(() => paint(shownMs()));

  const ticks = useMemo(() => fineRulerTicks(baseMs - TICK_SPAN_MS, baseMs + TICK_SPAN_MS, durationMs), [baseMs, durationMs]);
  // Drags snap to camera keys and to the script's cut points alike.
  const keyTimes = useMemo(() => [...(keys?.map((key) => key.atMs) ?? []), ...(steps?.map((step) => step.atMs) ?? [])], [keys, steps]);
  const span = keys && keys.length > 1 ? { start: keys[0].atMs, end: keys[keys.length - 1].atMs } : null;
  const at = (ms: number) => ({ "--x": `${(ms - baseMs) * pxPerMs}px` }) as CSSProperties;

  // Drag (tape-like: the marks follow the pointer, dragging left moves later), whole frames from where it started,
  // snapping to a key within FINE_SNAP_PX; a click jumps to the frame under the pointer.
  const dragRef = useRef<{ pointerId: number; startX: number; startMs: number; moved: boolean } | null>(null);
  const target = (startMs: number, deltaMs: number) => {
    const k = Math.max(1e-6, pxPerMsRef.current);
    const snapped = snapToKey(quantizeToFrames(startMs, deltaMs), keyTimes, FINE_SNAP_PX / k);
    return Math.min(durationMs, Math.max(0, snapped));
  };
  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!operable || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startMs: shownMs(), moved: false };
  };
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = (event.clientX - drag.startX) / scale;
    if (!drag.moved && Math.abs(dx) < CLICK_SLOP_PX) return;
    drag.moved = true;
    onScrub(target(drag.startMs, -dx / Math.max(1e-6, pxPerMsRef.current)), false);
  };
  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const k = Math.max(1e-6, pxPerMsRef.current);
    if (drag.moved) {
      onScrub(target(drag.startMs, -(event.clientX - drag.startX) / scale / k), true);
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const fromCenter = (event.clientX - (box.left + box.width / 2)) / scale;
    onScrub(target(drag.startMs, fromCenter / k), true);
  };

  return (
    <div ref={rootRef} className="replay-fine" data-hit-region data-operable={operable || undefined}>
      <div className="replay-fine__side">{start}</div>
      <div ref={trackRef} className="replay-fine__track" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onPointerCancel={() => { dragRef.current = null; }}>
        <div ref={stripRef} className="replay-fine__strip" aria-hidden="true">
          <span className="replay-fine__void replay-fine__void--before" style={at(0)} />
          <span className="replay-fine__void replay-fine__void--after" style={at(durationMs)} />
          {ticks.map((tick) => (
            <span key={tick.atMs} className={`replay-fine__tick replay-fine__tick--${tick.kind}`} style={at(tick.atMs)}>
              {tick.kind === "second" ? <span className="replay-fine__label">{formatRulerSecond(tick.atMs)}</span> : null}
            </span>
          ))}
          {span ? <span className="replay-fine__span" style={{ ...at(span.start), "--w": `${(span.end - span.start) * pxPerMs}px` } as CSSProperties} /> : null}
          {keys?.map((key, index) => (
            <span key={`${key.atMs}-${index}`} className="replay-fine__key" data-selected={key.selected || undefined}
              style={{ ...at(key.atMs), "--key-color": key.color } as CSSProperties} />
          ))}
          {steps?.map((step) => (
            <span key={`step-${step.atMs}`} className="replay-fine__step" data-selected={step.selected || undefined} style={at(step.atMs)}>
              <span className="replay-fine__step-chip">{step.number} · <span style={step.color ? { color: step.color } : undefined}>{step.text}</span></span>
            </span>
          ))}
        </div>
        <span className="replay-fine__playhead" aria-hidden="true" />
      </div>
      <div className="replay-fine__side">{end}</div>
    </div>
  );
}
