import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { matchReplayHudPreset, REPLAY_HUD_COMPONENTS, REPLAY_HUD_PRESETS, type ReplayCommand, type ReplayDemo, type ReplayHudAction, type ReplayHudSettings, type Role } from "../../contracts";
import { useBackdropRef } from "../../platform/backdrop.ts";
import { useOverlayVisible } from "../../platform/overlayVisibility.ts";
import { useOverlayScale } from "../../shared/overlay.ts";
import { ROLE_COLORS } from "../../shared/roleColors.ts";
import type { RoundHudViewModel } from "../hud/model.ts";
import { createSeekPacer, killSeekPositionMs, REPLAY_FRAME_MS, REPLAY_KILL_LEAD_MS, REPLAY_STEP_MS, replayControl, replayPov, replayUnload, type PacedSeek } from "./commands.ts";
import { adjacentCameraKey, createWheelNotches, FINE_SECOND_MS, formatDemoTimePrecise, parseSeekTime, SLOW_DRAG_FACTOR } from "./fineSeek.ts";
import { ReplayFineRuler, type FineRulerHandle, type FineRulerKey } from "./ReplayFineRuler.tsx";
import "./ReplayFineRuler.css";
import {
  actionStartAt,
  currentRoundAt,
  cyclePlayer,
  highlightIntervalAt,
  nextKillAfter,
  REPLAY_HIGHLIGHT_FADE_MS,
  replayIntervalIndexAt,
  replayPlaybackOf,
  replayPlayerOrder,
  replayPlayerRows,
  replayPositionAt,
  replaySlotTeams,
  replayTimelineEvents,
  roundCountAt,
  timelineGeometry,
  type ReplayFeatureState,
  type ReplayPlayerRow,
} from "./model.ts";
import type { ReplayHighlights } from "./useReplayHighlights.ts";
import type { CameraTimelineMarks, ScriptFineStep } from "./camera/model.ts";
import { formatDemoTime, formatSpeedLabel, REPLAY_SPEED_STOP_NORMAL, REPLAY_SPEED_STOPS, REPLAY_TEXT, speedStopFor } from "./presentation.ts";
import { REPLAY_HUD_COMPONENT_NAMES, REPLAY_HUD_PRESET_NAMES, REPLAY_HUD_TEXT } from "../replayhud/presentation.ts";
import "./ReplayController.css";

// A manual React recreation of CS2's demo controller (panorama/layout/hud/huddemocontroller.xml / .css / .js, the
// current game version) on the overlay canvas; ids follow the Panorama ones. Design 11-07-demo-replay-slui §12 and
// 11-17-demo-replay-bar-fixes list what SLGO changes (10 s step, no tick or settings, the recordings button in the
// settings button's place, highlights driven by SLUI, the double-confirmed quit).

export type ReplayBarMode = "minimal" | "full";

export type ReplayControllerProps = {
  mode: ReplayBarMode;
  /**
   * The bar takes the mouse: under the replay control key (task 12-03-replay-input-control), or while the game shows
   * its cursor (task 12-04-replay-direct-click). Without it the full bar still shows everything but takes no input:
   * its popups, tooltip, drag and keys are dropped.
   */
  interactive: boolean;
  /** The bar holds the keyboard too (the replay control key only): its keys work. */
  keyboard: boolean;
  /** A text field opened with the mouse alone: take control (the control key's take) so it can be typed in. */
  onNeedKeyboard?(): void;
  replay: ReplayFeatureState;
  hud: RoundHudViewModel;
  catalogOpen: boolean;
  highlights: ReplayHighlights;
  /** How long until the command budget allows another command (the seek pacer waits for it). */
  commandWaitMs(): number;
  onCommand(command: ReplayCommand, seekMs?: number | null): void;
  onToggleCatalog(): void;
  /** Esc with nothing else to close: control goes back to the game, the bar stays. */
  onRelease(): void;
  /** The lowest status line, shown when nothing else is (how to take control of the full bar). */
  idleHint?: string | null;
  /** The camera panel's selected path shot (`cameraTimelineMarks`): key ticks and its span, drawn on the band row. */
  cameraMarks?: CameraTimelineMarks | null;
  /** The same shot's keys in time (the zoomed timeline's diamonds, the previous / next key buttons). */
  cameraKeys?: readonly FineRulerKey[] | null;
  /** Jumps to the shot's key `index` like a click on the panel's key row (`gotoCameraKey`). */
  onGotoCameraKey?(index: number): void;
  /** The zoomed timeline over the full bar (task 12-03-replay-fine-seek), toggled by the bar's magnifier. */
  fineOpen?: boolean;
  onToggleFine?(): void;
  /** The camera script's cut points on the band row (task 12-04-replay-camera-script), fractions 0-1. */
  scriptMarks?: readonly { at: number; selected: boolean }[] | null;
  /** The same cut points in time with their chips (the zoomed timeline). */
  scriptSteps?: readonly ScriptFineStep[] | null;
  /** The camera panel shows the script: the zoomed timeline's previous / next buttons step through its cut points. */
  scriptPage?: boolean;
  /** Jumps to script step `index` like a click on the panel's step row. */
  onGotoScriptStep?(index: number): void;
  /**
   * The replay HUD settings shown (task 12-04-replay-hud-visibility); null when the plugin sends none (an older one):
   * no HUD button then.
   */
  hudSettings?: ReplayHudSettings | null;
  onHudAction?(action: ReplayHudAction): void;
  /** The viewer follows the camera script: the next-kill jump seeks only and leaves the point of view to the script. */
  directing?: boolean;
};

const STEP_SECONDS = REPLAY_STEP_MS / 1_000;
/** #Slider #SliderThumb width (Panorama HorizontalSlider): the travel is the track minus it. */
const THUMB_PX = 16;
const SPEED_THUMB_PX = 16;
const QUIT_CONFIRM_MS = 3_000;
/** How long a local status line (a refused typed time) stays. */
const HINT_MS = 3_000;

/** `text` PLAY_TIP: the play button's, read when drawn (CS2 `ShowPlayButtonTooltip` updates it on a click). */
type Tooltip = { text: string; x: number; y: number };
type TipHandlers = { onMouseEnter(event: ReactMouseEvent<HTMLElement>): void; onMouseLeave(): void };
const PLAY_TIP = "play";
type Popup = "players" | "round" | "hud" | null;

/** The element's box in canvas units (the canvas is scaled by the overlay scale). */
function canvasBox(element: Element, canvas: HTMLElement | null, scale: number) {
  const box = element.getBoundingClientRect();
  const origin = canvas?.getBoundingClientRect() ?? { left: 0, top: 0 };
  return { left: (box.left - origin.left) / scale, top: (box.top - origin.top) / scale, width: box.width / scale, height: box.height / scale };
}

export const ReplayController = memo(function ReplayController({ mode, interactive, keyboard, onNeedKeyboard, replay, hud, catalogOpen, highlights, commandWaitMs, onCommand, onToggleCatalog, onRelease, idleHint = null, cameraMarks = null, cameraKeys = null, onGotoCameraKey, fineOpen = false, onToggleFine,
  scriptMarks = null, scriptSteps = null, scriptPage = false, onGotoScriptStep, directing = false, hudSettings = null, onHudAction }: ReplayControllerProps) {
  const scale = useOverlayScale();
  const visible = useOverlayVisible();
  const full = mode === "full";
  // The full bar's controls take the mouse only with `interactive`, its keys only with `keyboard`; the display itself
  // follows `full`.
  const operable = full && interactive;
  const keysOn = full && keyboard;
  /** Opens a time field; without the keyboard it takes control first. */
  const openTimeField = (where: "bar" | "fine") => {
    setTooltip(null);
    setEditing(where);
    if (!keyboard) onNeedKeyboard?.();
  };
  const canvasRef = useRef<HTMLDivElement>(null);
  const contents = useBackdropRef();
  const current = replay.current?.state ?? null;
  const demo: ReplayDemo | null = current?.demo ?? null;
  const povSlot = current?.pov_slot ?? null;
  // The playback shown: optimistic while play / pause / speed commands are on their way (no snap back).
  const playback = useMemo(() => replayPlaybackOf(replay), [replay]);
  const paused = playback === null || !playback.playing;
  const highlightsOn = highlights.active;

  // --- Position: painted every animation frame while playing (never through React state) -------------------------
  const sliderRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const roundRef = useRef<HTMLSpanElement>(null);
  const fineTimeRef = useRef<HTMLButtonElement>(null);
  const fineRef = useRef<FineRulerHandle>(null);
  const dragRef = useRef<number | null>(null);
  /** Where a seek the pacer still holds will land: the bar shows it at once (no snap back while it waits). */
  const previewRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const positionNow = useCallback(() => replayPositionAt(replay, Date.now()), [replay]);
  /** The position the bar shows: a drag, then a held seek, then the (optimistic) playback. */
  const shownMs = useCallback(() => dragRef.current ?? previewRef.current ?? positionNow()?.positionMs ?? 0, [positionNow]);
  const paint = useCallback(() => {
    const position = positionNow();
    if (!demo || !position) return;
    const positionMs = dragRef.current ?? previewRef.current ?? position.positionMs;
    sliderRef.current?.style.setProperty("--replay-progress", String(Math.min(1, Math.max(0, positionMs / Math.max(1, demo.duration_ms)))));
    if (timeRef.current) timeRef.current.textContent = `${formatDemoTime(positionMs)} / ${formatDemoTime(demo.duration_ms)}`;
    if (fineTimeRef.current) fineTimeRef.current.textContent = formatDemoTimePrecise(positionMs);
    fineRef.current?.paint(positionMs);
    if (roundRef.current) roundRef.current.textContent = String(roundCountAt(demo.timeline, positionMs));
  }, [demo, positionNow]);
  useLayoutEffect(paint);
  const running = !paused && visible && !dragging;
  useEffect(() => {
    if (!running) return undefined;
    let frame = 0;
    const tick = () => {
      paint();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paint, running]);

  // --- Seeks: drags send on release; steps are merged (≤ 2 seeks a second, within the command budget) --------------
  const positionRef = useRef(positionNow);
  positionRef.current = positionNow;
  const waitRef = useRef(commandWaitMs);
  waitRef.current = commandWaitMs;
  const pacer = useMemo(() => {
    const created = createSeekPacer({
      now: Date.now,
      waitMs: () => waitRef.current(),
      schedule(callback, ms) {
        const timer = window.setTimeout(callback, ms);
        return () => window.clearTimeout(timer);
      },
      send(seek: PacedSeek) {
        const position = positionRef.current();
        const from = position?.positionMs ?? 0;
        // A frame step lands on the server's next recorded tick; the bar estimates it at 60 Hz until told.
        const target = "position_ms" in seek ? seek.position_ms : "delta_ms" in seek ? from + seek.delta_ms : Math.round(from + seek.frames * REPLAY_FRAME_MS);
        const clamped = position ? Math.min(position.durationMs, Math.max(0, target)) : null;
        // Nothing left behind it: the playback's pending seek takes over from the preview.
        if (!created.pending()) previewRef.current = null;
        if ("frames" in seek) onCommand(replayControl(seek.frames === 1 ? { action: "step" } : { action: "step", frames: seek.frames }), clamped);
        else onCommand(replayControl({ action: "seek", ...seek } as Parameters<typeof replayControl>[0]), clamped);
      },
    });
    return created;
  }, [onCommand]);
  useEffect(() => () => pacer.cancel(), [pacer]);
  /** Every bar seek: draw where it lands now, then let the pacer merge and send it. */
  const seek = useCallback((kind: "to" | "by" | "frames", value: number) => {
    const durationMs = demo?.duration_ms ?? 0;
    const from = shownMs();
    const target = kind === "to" ? value : kind === "by" ? from + value : from + value * REPLAY_FRAME_MS;
    previewRef.current = Math.min(durationMs, Math.max(0, target));
    if (kind === "to") pacer.seekTo(Math.round(value));
    else if (kind === "by") pacer.seekBy(value);
    else pacer.stepFrames(value);
    paint();
  }, [demo, pacer, paint, shownMs]);

  // --- Timeline geometry -------------------------------------------------------------------------------------------
  const geometry = useMemo(() => demo ? timelineGeometry(demo, replaySlotTeams(demo, hud)) : null, [demo, hud]);
  const events = useMemo(() => demo ? replayTimelineEvents(demo, povSlot) : [], [demo, povSlot]);
  const fractionAt = useCallback((clientX: number) => {
    const slider = sliderRef.current;
    if (!slider) return 0;
    const box = slider.getBoundingClientRect();
    const thumb = THUMB_PX * scale;
    return Math.min(1, Math.max(0, (clientX - box.left - thumb / 2) / Math.max(1, box.width - thumb)));
  }, [scale]);
  // Drags move by the pointer's distance, a tenth of it with Shift held (R3): without Shift the thumb follows the
  // pointer exactly, and pressing or releasing Shift mid-drag never jumps.
  const dragXRef = useRef(0);
  const onSliderDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!operable || !demo || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = fractionAt(event.clientX) * demo.duration_ms;
    dragXRef.current = event.clientX;
    setDragging(true);
    paint();
  };
  const onSliderMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const slider = sliderRef.current;
    if (dragRef.current === null || !demo || !slider) return;
    const travel = Math.max(1, slider.getBoundingClientRect().width - THUMB_PX * scale);
    const dx = event.clientX - dragXRef.current;
    dragXRef.current = event.clientX;
    dragRef.current = Math.min(demo.duration_ms, Math.max(0, dragRef.current + dx / travel * demo.duration_ms * (event.shiftKey ? SLOW_DRAG_FACTOR : 1)));
    paint();
  };
  const finishDrag = (send: boolean) => {
    const target = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (send && target !== null) seek("to", Math.round(target));
    paint();
  };

  // --- Typed time (R5) and the bar's own status line ---------------------------------------------------------------
  const [editing, setEditing] = useState<"bar" | "fine" | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (hint === null) return undefined;
    const timer = window.setTimeout(() => setHint(null), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [hint]);
  /** Enter in the time field: a valid time seeks (true closes the field); anything else sends nothing and says why. */
  const submitTime = (text: string): boolean => {
    if (!demo) return true;
    const parsed = parseSeekTime(text, demo.duration_ms);
    if (!parsed.ok) {
      setHint(parsed.error);
      return false;
    }
    setHint(null);
    seek("to", parsed.ms);
    return true;
  };
  const timeField = (where: "bar" | "fine") => (
    <TimeField initial={formatDemoTimePrecise(shownMs())} onSubmit={(text) => { if (submitTime(text)) setEditing(null); }}
      onCancel={() => setEditing((open) => open === where ? null : open)} />
  );

  // --- Wheel over the timelines (R2): a notch ±1 s, with Shift ±1 frame ---------------------------------------------
  const fineRootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<(event: WheelEvent) => void>(() => undefined);
  const notchesRef = useRef(createWheelNotches());
  wheelRef.current = (event: WheelEvent) => {
    event.preventDefault();
    if (!demo) return;
    const notches = notchesRef.current(event);
    if (notches !== 0) seek(event.shiftKey ? "frames" : "by", event.shiftKey ? notches : notches * FINE_SECOND_MS);
  };
  const fineShown = full && fineOpen && demo !== null;
  useEffect(() => {
    if (!operable) return undefined;
    const targets = [sliderRef.current, fineRootRef.current].filter((element): element is HTMLDivElement => element !== null);
    const onWheel = (event: WheelEvent) => wheelRef.current(event);
    // Not passive: the page must not scroll or zoom under the bar.
    for (const target of targets) target.addEventListener("wheel", onWheel, { passive: false });
    return () => { for (const target of targets) target.removeEventListener("wheel", onWheel); };
  }, [operable, fineShown]);

  // --- Camera keys (R6): previous / next like a click on the panel's key row; on the script page, its cut points ------
  const keyTimes = useMemo(() => (scriptPage ? scriptSteps : cameraKeys)?.map((key) => key.atMs) ?? [], [cameraKeys, scriptPage, scriptSteps]);
  const gotoMark = scriptPage ? onGotoScriptStep : onGotoCameraKey;
  const stepKey = (direction: "prev" | "next") => {
    const index = adjacentCameraKey(keyTimes, shownMs(), direction);
    if (index !== null) gotoMark?.(index);
  };
  const keysDisabled = demo === null || keyTimes.length === 0 || !gotoMark;
  const prevTip = scriptPage ? REPLAY_TEXT.tooltip.stepPrev : REPLAY_TEXT.tooltip.keyPrev;
  const nextTip = scriptPage ? REPLAY_TEXT.tooltip.stepNext : REPLAY_TEXT.tooltip.keyNext;

  // --- Popups, tooltip, quit confirmation -------------------------------------------------------------------------
  const [popup, setPopup] = useState<{ kind: Popup; left: number; width?: number }>({ kind: null, left: 0 });
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [quitArmed, setQuitArmed] = useState(false);
  useEffect(() => {
    if (!quitArmed) return undefined;
    const timer = window.setTimeout(() => setQuitArmed(false), QUIT_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [quitArmed]);
  // Leaving the full bar or losing control drops its transient state; a drag in progress is cancelled, never sent.
  useEffect(() => {
    if (operable) return;
    setPopup({ kind: null, left: 0 });
    setTooltip(null);
    setQuitArmed(false);
    setEditing(null);
    dragRef.current = null;
    setDragging(false);
  }, [operable]);
  const tip = (text: string): TipHandlers => ({
    onMouseEnter: (event: ReactMouseEvent<HTMLElement>) => {
      const box = canvasBox(event.currentTarget, canvasRef.current, scale);
      setTooltip({ text, x: box.left + box.width / 2, y: box.top });
    },
    onMouseLeave: () => setTooltip(null),
  });
  const openPopup = (kind: Exclude<Popup, null>, anchor: Element, end?: Element) => {
    if (popup.kind === kind) return setPopup({ kind: null, left: 0 });
    const box = canvasBox(anchor, canvasRef.current, scale);
    const right = end ? canvasBox(end, canvasRef.current, scale) : null;
    setPopup({ kind, left: box.left, width: right ? right.left + right.width - box.left : undefined });
    setTooltip(null);
  };

  // --- Players ------------------------------------------------------------------------------------------------------
  const groups = useMemo(() => demo ? replayPlayerRows(demo, hud, povSlot) : [], [demo, hud, povSlot]);
  const order = useMemo(() => replayPlayerOrder(groups), [groups]);
  // SLGO's faction colours (SCP red, NTF blue) where CS2 colours the names CT / T.
  const roleOf = useMemo(() => {
    const roles = new Map<number, Role>();
    for (const group of groups) if (group.role) for (const row of group.rows) roles.set(row.slot, group.role);
    return roles;
  }, [groups]);
  const watched = order.find((row) => row.slot === povSlot) ?? null;
  const lastPovRef = useRef<number | null>(null);
  if (povSlot !== null) lastPovRef.current = povSlot;
  const spectate = useCallback((slot: number | null) => {
    if (slot !== povSlot) onCommand(replayPov(slot));
  }, [onCommand, povSlot]);

  // --- Actions --------------------------------------------------------------------------------------------------------
  const position = () => positionNow()?.positionMs ?? 0;
  const setSpeedStop = useCallback((stop: number) => {
    const speed = REPLAY_SPEED_STOPS[stop];
    if (!playback) return;
    if (speed === 0) {
      if (playback.playing) onCommand(replayControl({ action: "pause" }));
      return;
    }
    if (speed !== playback.speed) onCommand(replayControl({ action: "speed", speed }));
    if (!playback.playing) onCommand(replayControl({ action: "play" }));
  }, [onCommand, playback]);
  // CS2 OnPlayClicked: paused -> 1x and play; playing -> pause. At the end SLGO restarts from the beginning.
  const onPlay = useCallback(() => {
    const now = positionNow();
    if (!now) return;
    if (now.atEnd) {
      onCommand(replayControl({ action: "seek", position_ms: 0 }), 0);
      onCommand(replayControl({ action: "play" }));
      return;
    }
    setSpeedStop(now.playing ? 0 : REPLAY_SPEED_STOP_NORMAL);
  }, [onCommand, positionNow, setSpeedStop]);
  const rounds = demo?.timeline.rounds ?? [];
  const stepRound = useCallback((step: 1 | -1) => {
    if (!demo) return;
    const starts: { round: number; atMs: number }[] = [];
    for (const mark of demo.timeline.rounds) if (starts[starts.length - 1]?.round !== mark.round) starts.push({ round: mark.round, atMs: mark.at_ms });
    if (starts.length === 0) return;
    const at = positionNow()?.positionMs ?? 0;
    const index = starts.findIndex((start) => start.atMs > at) - 1;
    const currentIndex = index < -1 ? starts.length - 1 : index;
    // CS2 OnStepInterval: the neighbouring interval, clamped to the first and the last.
    const target = starts[Math.min(starts.length - 1, Math.max(0, currentIndex + step))];
    onCommand(replayControl({ action: "round", round: target.round }), target.atMs);
  }, [demo, onCommand, positionNow]);
  // Highlights mode (CS2 `bIsPlayingHighlights`): the round controls step through the highlight intervals.
  const stepHighlight = (step: -1 | 0 | 1) => {
    const list = highlights.intervals;
    if (list.length === 0) return;
    const index = replayIntervalIndexAt(list, position());
    seek("to", list[Math.min(list.length - 1, Math.max(0, index + step))].startMs);
  };
  const restartRound = () => {
    if (!demo) return;
    const round = currentRoundAt(demo.timeline, position());
    if (round === null) seek("to", demo.timeline.warmup?.start_ms ?? 0);
    else onCommand(replayControl({ action: "round", round }), demo.timeline.rounds.find((mark) => mark.round === round)?.at_ms ?? null);
  };
  const nextEvent = () => {
    if (!demo) return;
    if (highlightsOn) {
      // CS2 OnGotoNextHighlightEvent: the watched player's next kill or death, 2 s before it, without changing player.
      const at = position();
      const next = events.find((event) => event.atMs - REPLAY_KILL_LEAD_MS > at);
      if (next) seek("to", killSeekPositionMs(next.atMs));
      return;
    }
    const next = nextKillAfter(demo.timeline, position(), REPLAY_KILL_LEAD_MS);
    if (!next) return;
    seek("to", next.seekMs);
    // Following the camera script: the script picks the view (a pov command would stop it).
    if (next.killerSlot !== null && !directing) spectate(next.killerSlot);
  };
  const toggleCamera = () => {
    if (povSlot !== null) return spectate(null);
    const selectable = order.filter((row) => row.selectable);
    const previous = selectable.find((row) => row.slot === lastPovRef.current);
    const target = previous ?? selectable[0];
    if (target) spectate(target.slot);
  };
  const quit = () => {
    if (!quitArmed) return setQuitArmed(true);
    setQuitArmed(false);
    onCommand(replayUnload());
  };

  // --- Keys inside the console (fixed, design §5.2); the console holds the keyboard -------------------------------
  const keysRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keysRef.current = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (catalogOpen && event.key !== "Escape") return;
    const handled = (() => {
      switch (event.key) {
        case "Escape":
          if (dragRef.current !== null) finishDrag(false);
          else if (popup.kind !== null) setPopup({ kind: null, left: 0 });
          else if (catalogOpen) return false; // the catalog panel closes itself
          else onRelease();
          return true;
        case " ": if (!event.repeat) onPlay(); return true;
        // Shift: ±1 s (R1); auto-repeat adds up in the pacer.
        case "ArrowLeft": seek("by", event.shiftKey ? -FINE_SECOND_MS : -REPLAY_STEP_MS); return true;
        case "ArrowRight": seek("by", event.shiftKey ? FINE_SECOND_MS : REPLAY_STEP_MS); return true;
        case "ArrowUp":
        case "ArrowDown": {
          if (!playback || event.repeat) return true;
          const stop = playback.playing ? speedStopFor(playback.speed) : 0;
          setSpeedStop(Math.min(REPLAY_SPEED_STOPS.length - 1, Math.max(0, stop + (event.key === "ArrowUp" ? 1 : -1))));
          return true;
        }
        case "PageUp": if (!event.repeat) { if (highlightsOn) stepHighlight(-1); else stepRound(-1); } return true;
        case "PageDown": if (!event.repeat) { if (highlightsOn) stepHighlight(1); else stepRound(1); } return true;
        default:
          // `,` / `.` one frame back / forward (by key position, so Shift or a layout's `<` / `>` change nothing).
          if ((event.code === "Comma" || event.code === "Period") && !event.ctrlKey && !event.altKey && !event.metaKey) {
            seek("frames", event.code === "Comma" ? -1 : 1);
            return true;
          }
          return false;
      }
    })();
    if (handled) event.preventDefault();
  };
  useEffect(() => {
    if (!keysOn) return undefined;
    const onKey = (event: KeyboardEvent) => keysRef.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keysOn]);

  // --- Status line (SLGO's own: CS2 has no load states) ------------------------------------------------------------
  const status = replay.notice?.text
    ?? hint
    ?? (current?.loading ? REPLAY_TEXT.loading(current.loading.match_id) : null)
    ?? (current?.load_error ? REPLAY_TEXT.loadFailed(current.load_error.match_id, current.load_error.reason) : null)
    ?? (demo === null ? REPLAY_TEXT.noDemo : null)
    ?? idleHint;

  const speedStop = playback ? (playback.playing ? speedStopFor(playback.speed) : 0) : 0;
  const speedLabel = formatSpeedLabel(playback?.playing ? playback.speed : 0);
  const actionStart = demo ? actionStartAt(demo.timeline, position()) : null;
  const playerPrevRef = useRef<HTMLButtonElement>(null);
  const playerNextRef = useRef<HTMLButtonElement>(null);
  const noDemo = demo === null;

  return (
    <section className="replay-overlay" aria-label="回放控制">
      <div ref={canvasRef} className="replay-canvas" data-mode={mode} data-passive={interactive ? undefined : true} data-highlights={highlightsOn || undefined} style={{ "--replay-scale": scale } as CSSProperties}>
        <div className="replay-root">
          {status ? <div className="replay-status" role="status">{status}</div> : null}
          {operable && popup.kind === "players" ? (
            <div className="replay-popup replay-player-list" data-hit-region style={{ left: popup.left, width: popup.width }}>
              {order.map((row) => <PlayerEntry key={row.slot} row={row} role={roleOf.get(row.slot) ?? null}
                onSelect={() => { spectate(row.slot); setPopup({ kind: null, left: 0 }); }} />)}
            </div>
          ) : null}
          {operable && popup.kind === "round" ? (
            <div className="replay-popup replay-round-menu" data-hit-region style={{ left: popup.left }}>
              {highlightsOn ? (
                <button type="button" className="replay-popup__entry" onClick={() => { stepHighlight(0); setPopup({ kind: null, left: 0 }); }}>{REPLAY_TEXT.highlightStart}</button>
              ) : <button type="button" className="replay-popup__entry" onClick={() => { restartRound(); setPopup({ kind: null, left: 0 }); }}>{REPLAY_TEXT.roundStart}</button>}
              {!highlightsOn && actionStart !== null ? (
                <button type="button" className="replay-popup__entry" onClick={() => { seek("to", actionStart); setPopup({ kind: null, left: 0 }); }}>{REPLAY_TEXT.actionStart}</button>
              ) : null}
            </div>
          ) : null}
          {operable && popup.kind === "hud" && hudSettings && onHudAction ? (
            <HudMenu settings={hudSettings} left={popup.left} onAction={onHudAction} />
          ) : null}
          {fineShown && demo ? (
            <ReplayFineRuler ref={fineRef} rootRef={fineRootRef} durationMs={demo.duration_ms} scale={scale} keys={cameraKeys} steps={scriptSteps} operable={operable}
              shownMs={shownMs} onScrub={(positionMs) => seek("to", positionMs)}
              start={<>
                {editing === "fine" ? timeField("fine") : (
                  <button ref={fineTimeRef} type="button" className="replay-fine__time" aria-label="输入时刻" {...tip(REPLAY_TEXT.tooltip.typeTime)}
                    onClick={() => openTimeField("fine")} />
                )}
                <button type="button" className="replay-interactive" disabled={keysDisabled} aria-label={prevTip}
                  {...tip(prevTip)} onClick={() => stepKey("prev")}>
                  <span className="replay-icon replay-icon--key-step" data-mirrored />
                </button>
                <button type="button" className="replay-interactive" aria-label={REPLAY_TEXT.tooltip.frameBack}
                  {...tip(REPLAY_TEXT.tooltip.frameBack)} onClick={() => seek("frames", -1)}>
                  <span className="replay-icon replay-icon--frame-step" data-mirrored />
                </button>
              </>}
              end={<>
                <button type="button" className="replay-interactive" aria-label={REPLAY_TEXT.tooltip.frameForward}
                  {...tip(REPLAY_TEXT.tooltip.frameForward)} onClick={() => seek("frames", 1)}>
                  <span className="replay-icon replay-icon--frame-step" />
                </button>
                <button type="button" className="replay-interactive" disabled={keysDisabled} aria-label={nextTip}
                  {...tip(nextTip)} onClick={() => stepKey("next")}>
                  <span className="replay-icon replay-icon--key-step" />
                </button>
              </>} />
          ) : null}
          <div ref={contents} className="replay-contents" data-hit-region>
            <div ref={sliderRef} className="replay-slider-row" data-dragging={dragging || undefined}
              onPointerDown={onSliderDown} onPointerMove={onSliderMove}
              onPointerUp={() => finishDrag(true)} onPointerCancel={() => finishDrag(false)}>
              <div className="replay-round-markers">
                {geometry?.warmup ? <span className="replay-round-marker replay-round-marker--warmup"
                  style={{ "--start": geometry.warmup.start, "--end": geometry.warmup.end } as CSSProperties} /> : null}
                {geometry?.rounds.map((band, index) => (
                  <span key={`${band.round}-${band.atMs}`} className={`replay-round-marker replay-round-marker--${index % 2 === 0 ? "even" : "odd"}`}
                    data-first={index === 0 && !geometry.warmup ? true : undefined} data-last={index === geometry.rounds.length - 1 ? true : undefined}
                    style={{ "--start": band.start, "--end": band.end } as CSSProperties} />
                ))}
              </div>
              {cameraMarks ? (
                <div className="replay-camera-marks" aria-hidden="true">
                  {cameraMarks.span ? <span className="replay-camera-span"
                    style={{ "--start": cameraMarks.span.start, "--end": cameraMarks.span.end } as CSSProperties} /> : null}
                  {cameraMarks.ticks.map((tick, index) => <span key={index} className="replay-camera-tick" data-selected={tick.selected || undefined}
                    style={{ "--at": tick.at, "--tick-color": tick.color } as CSSProperties} />)}
                </div>
              ) : null}
              {scriptMarks ? (
                <div className="replay-camera-marks" aria-hidden="true">
                  {scriptMarks.map((mark, index) => <span key={index} className="replay-script-step" data-selected={mark.selected || undefined}
                    style={{ "--at": mark.at } as CSSProperties} />)}
                </div>
              ) : null}
              {highlightsOn && demo ? (
                <div className="replay-highlight-markers">
                  {highlights.intervals.map((interval) => (
                    <span key={interval.startMs} className="replay-highlight-marker" style={{
                      "--start": interval.startMs / Math.max(1, demo.duration_ms), "--end": interval.endMs / Math.max(1, demo.duration_ms),
                    } as CSSProperties} />
                  ))}
                </div>
              ) : null}
              <div className="replay-highlight-icons">
                {events.map((event, index) => (
                  <button key={`${event.atMs}-${index}`} type="button" tabIndex={-1} className={`replay-highlight-icon replay-highlight-icon--${event.kind}`}
                    style={{ "--at": event.at } as CSSProperties} aria-label={event.kind === "kill" ? "击杀" : "死亡"}
                    onPointerDown={(pointer) => pointer.stopPropagation()}
                    onClick={() => seek("to", killSeekPositionMs(event.atMs))} />
                ))}
              </div>
              {demo ? <span className="replay-slider-thumb" /> : null}
            </div>
            {full ? (
              <div className="replay-control-row">
                <button type="button" className="replay-play" data-paused={paused || undefined} disabled={noDemo}
                  aria-label={paused ? REPLAY_TEXT.tooltip.play : REPLAY_TEXT.tooltip.pause} onClick={onPlay} {...tip(PLAY_TIP)}>
                  <span className="replay-play__icon replay-play__icon--play" />
                  <span className="replay-play__icon replay-play__icon--pause" />
                </button>
                <div className="replay-speed">
                  <SpeedSlider stop={speedStop} disabled={noDemo} scale={scale} onStop={setSpeedStop} />
                  <span className="replay-speed__label">{speedLabel}</span>
                </div>
                <div className="replay-time">
                  <span>{REPLAY_TEXT.timeLabel}</span>
                  {editing === "bar" ? timeField("bar") : (
                    <span ref={timeRef} className="replay-time__value" data-editable={operable && !noDemo ? true : undefined}
                      onClick={() => { if (operable && !noDemo) openTimeField("bar"); }} {...tip(REPLAY_TEXT.tooltip.typeTime)} />
                  )}
                </div>
                <div className="replay-group replay-time-controls">
                  <Interactive label={REPLAY_TEXT.minusSeconds(STEP_SECONDS)} disabled={noDemo} tip={tip(REPLAY_TEXT.tooltip.stepBackward(STEP_SECONDS))}
                    onClick={() => seek("by", -REPLAY_STEP_MS)} />
                  <span className="replay-icon replay-icon--clock" aria-hidden="true" />
                  <Interactive label={REPLAY_TEXT.plusSeconds(STEP_SECONDS)} disabled={noDemo} tip={tip(REPLAY_TEXT.tooltip.stepForward(STEP_SECONDS))}
                    onClick={() => seek("by", REPLAY_STEP_MS)} />
                  {/* SLGO: the zoomed timeline (task 12-03-replay-fine-seek). */}
                  <button type="button" className="replay-interactive replay-interactive--icon replay-fine-toggle" data-active={fineOpen || undefined}
                    aria-pressed={fineOpen} aria-label={REPLAY_TEXT.tooltip.fineTimeline} disabled={noDemo}
                    {...tip(REPLAY_TEXT.tooltip.fineTimeline)} onClick={() => onToggleFine?.()}>
                    <span className="replay-icon replay-icon--zoom" />
                  </button>
                </div>
                <div className="replay-group replay-round-controls">
                  <Interactive icon="skip" mirrored disabled={noDemo || (highlightsOn ? highlights.intervals.length === 0 : rounds.length === 0)}
                    label={REPLAY_TEXT.tooltip.roundPrev} iconOnly tip={tip(REPLAY_TEXT.tooltip.roundPrev)}
                    onClick={() => highlightsOn ? stepHighlight(-1) : stepRound(-1)} />
                  <button type="button" className="replay-interactive replay-round-restart" disabled={noDemo}
                    onClick={(event) => openPopup("round", event.currentTarget)}>
                    {/* CS2 #IntervalLabel: 「高光时刻」 with the number hidden in highlights mode. */}
                    <span>{highlightsOn ? REPLAY_TEXT.highlight : REPLAY_TEXT.round}</span>
                    <span ref={roundRef} className="replay-round-number" hidden={highlightsOn} />
                  </button>
                  <Interactive icon="skip" disabled={noDemo || (highlightsOn ? highlights.intervals.length === 0 : rounds.length === 0)}
                    label={REPLAY_TEXT.tooltip.roundNext} iconOnly tip={tip(REPLAY_TEXT.tooltip.roundNext)}
                    onClick={() => highlightsOn ? stepHighlight(1) : stepRound(1)} />
                </div>
                <div className="replay-group replay-player-controls">
                  <button ref={playerPrevRef} type="button" className="replay-interactive replay-player-step" disabled={noDemo} aria-label={REPLAY_TEXT.tooltip.playerPrev}
                    {...tip(REPLAY_TEXT.tooltip.playerPrev)} onClick={() => spectate(cyclePlayer(order, povSlot, -1))}>
                    <span className="replay-icon replay-icon--arrow" />
                  </button>
                  <button type="button" className="replay-interactive replay-player-name" disabled={noDemo}
                    style={nameColor(watched ? roleOf.get(watched.slot) ?? null : null)} {...tip(REPLAY_TEXT.tooltip.playerList)}
                    onClick={(event) => playerPrevRef.current && playerNextRef.current ? openPopup("players", playerPrevRef.current, playerNextRef.current) : openPopup("players", event.currentTarget)}>
                    {watched?.name ?? REPLAY_TEXT.playerNone}
                  </button>
                  <button ref={playerNextRef} type="button" className="replay-interactive replay-player-step replay-player-step--next" disabled={noDemo}
                    aria-label={REPLAY_TEXT.tooltip.playerNext} {...tip(REPLAY_TEXT.tooltip.playerNext)} onClick={() => spectate(cyclePlayer(order, povSlot, 1))}>
                    <span className="replay-icon replay-icon--arrow" />
                  </button>
                </div>
                <button type="button" className="replay-interactive replay-next-event" disabled={noDemo} aria-label={REPLAY_TEXT.tooltip.nextEvent}
                  {...tip(REPLAY_TEXT.tooltip.nextEvent)} onClick={nextEvent}>
                  <span className="replay-icon replay-icon--double-arrows" />
                  <span className="replay-icon replay-icon--crosshair" />
                </button>
                <span className="replay-spacer" />
                <button type="button" className="replay-interactive replay-camera" disabled={noDemo} {...tip(REPLAY_TEXT.tooltip.cameraMode)} onClick={toggleCamera}>
                  <span className="replay-icon replay-icon--camera" />
                  <span className="replay-camera__label">{povSlot === null ? REPLAY_TEXT.cameraFree : REPLAY_TEXT.cameraFirstPerson}</span>
                </button>
                <button type="button" className="replay-interactive replay-square replay-highlights" data-active={highlightsOn || undefined}
                  data-disabled={noDemo || highlights.disabled || undefined} aria-label={REPLAY_TEXT.tooltip.highlights} aria-pressed={highlightsOn}
                  {...tip(REPLAY_TEXT.tooltip.highlights)} onClick={() => { if (!noDemo && !highlights.disabled) highlights.toggle(); }}>
                  <span className="replay-icon replay-icon--film" />
                </button>
                {/* SLGO's recordings list where CS2 has its settings button (SLUI has no settings popup). */}
                <button type="button" className="replay-interactive replay-square replay-catalog-button" data-active={catalogOpen || undefined} aria-label={REPLAY_TEXT.tooltip.catalog}
                  {...tip(REPLAY_TEXT.tooltip.catalog)} onClick={onToggleCatalog}>
                  <span className="replay-icon replay-icon--list" />
                </button>
                {hudSettings && onHudAction ? (
                  <button type="button" className="replay-interactive replay-hud-button" data-active={popup.kind === "hud" || undefined} aria-label={REPLAY_HUD_TEXT.tooltip}
                    aria-expanded={popup.kind === "hud"} {...tip(REPLAY_HUD_TEXT.tooltip)}
                    onClick={(event) => {
                      if (popup.kind === "hud") return setPopup({ kind: null, left: 0 });
                      const box = canvasBox(event.currentTarget, canvasRef.current, scale);
                      setPopup({ kind: "hud", left: Math.max(0, box.left + box.width - HUD_MENU_WIDTH) });
                      setTooltip(null);
                    }}>{REPLAY_HUD_TEXT.button}</button>
                ) : null}
                <button type="button" className="replay-interactive replay-end" data-armed={quitArmed || undefined} disabled={noDemo}
                  {...tip(REPLAY_TEXT.tooltip.endPlaybackAll)} onClick={quit}>
                  {quitArmed ? REPLAY_TEXT.quitConfirm : REPLAY_TEXT.quit}
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {operable && tooltip ? (
          <div className="replay-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
            {tooltip.text === PLAY_TIP ? (paused ? REPLAY_TEXT.tooltip.play : REPLAY_TEXT.tooltip.pause) : tooltip.text}
          </div>
        ) : null}
      </div>
    </section>
  );
});

/** The HUD menu's width (design px); it opens right-aligned with its button. */
const HUD_MENU_WIDTH = 440;

/**
 * The replay HUD settings menu (task 12-04-replay-hud-visibility, design §4.7): presets, per-component display, the
 * killfeed filter, the substitute crosshair and hit marker, the first-person HUD style. Each click is one
 * `command.replay.hud`; the menu stays open.
 */
function HudMenu({ settings, left, onAction }: { settings: ReplayHudSettings; left: number; onAction(action: ReplayHudAction): void }) {
  const preset = matchReplayHudPreset(settings);
  const hidden = new Set(settings.hidden);
  const entry = (key: string, label: string, checked: boolean, action: ReplayHudAction, radio = false) => (
    <button key={key} type="button" className="replay-popup__entry replay-hud-menu__entry" role={radio ? "menuitemradio" : "menuitemcheckbox"}
      aria-checked={checked} data-checked={checked || undefined} onClick={() => onAction(action)}>
      <span className="replay-hud-menu__check" aria-hidden="true" />{label}
    </button>
  );
  return (
    <div className="replay-popup replay-hud-menu" data-hit-region role="menu" aria-label={REPLAY_HUD_TEXT.tooltip} style={{ left, width: HUD_MENU_WIDTH }}>
      <div className="replay-hud-menu__column">
        <div className="replay-hud-menu__title">{REPLAY_HUD_TEXT.presets}{preset === null ? `（${REPLAY_HUD_TEXT.custom}）` : ""}</div>
        {REPLAY_HUD_PRESETS.map((name) => entry(`preset-${name}`, REPLAY_HUD_PRESET_NAMES[name], preset === name, { action: "preset", preset: name }, true))}
        <div className="replay-hud-menu__title">{REPLAY_HUD_TEXT.killfeed}</div>
        {entry("killfeed-all", REPLAY_HUD_TEXT.killfeedAll, settings.killfeed === "all", { action: "killfeed", filter: "all" }, true)}
        {entry("killfeed-self", REPLAY_HUD_TEXT.killfeedSelf, settings.killfeed === "self", { action: "killfeed", filter: "self" }, true)}
        <div className="replay-hud-menu__title">{REPLAY_HUD_TEXT.substitutes}</div>
        {entry("crosshair", REPLAY_HUD_TEXT.crosshair, settings.crosshair, { action: "crosshair", on: !settings.crosshair })}
        {entry("hitmarker", REPLAY_HUD_TEXT.hitmarker, settings.hitmarker, { action: "hitmarker", on: !settings.hitmarker })}
        <div className="replay-hud-menu__title">{REPLAY_HUD_TEXT.pov}</div>
        {entry("pov-player", REPLAY_HUD_TEXT.povPlayer, settings.pov_hud === "player", { action: "pov_hud", mode: "player" }, true)}
        {entry("pov-spectator", REPLAY_HUD_TEXT.povSpectator, settings.pov_hud === "spectator", { action: "pov_hud", mode: "spectator" }, true)}
      </div>
      <div className="replay-hud-menu__column">
        <div className="replay-hud-menu__title">{REPLAY_HUD_TEXT.components}</div>
        {REPLAY_HUD_COMPONENTS.map((component) => entry(`component-${component}`, REPLAY_HUD_COMPONENT_NAMES[component], !hidden.has(component),
          { action: "component", component, visible: hidden.has(component) }))}
      </div>
    </div>
  );
}

/** The typed-time field (R5): `mm:ss.fff` selected on open; Enter submits, Esc or leaving it cancels. */
function TimeField({ initial, onSubmit, onCancel }: { initial: string; onSubmit(text: string): void; onCancel(): void }) {
  const [text, setText] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  return (
    <input className="replay-time-input" aria-label="输入时刻" aria-invalid={invalid} value={text} autoFocus spellCheck={false}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => { setText(event.target.value); setInvalid(false); }}
      onBlur={onCancel}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          setInvalid(true);
          onSubmit(text);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }} />
  );
}

function Interactive({ label, icon, iconOnly, mirrored, disabled, tip, onClick }: {
  label: string;
  icon?: "skip";
  iconOnly?: boolean;
  mirrored?: boolean;
  disabled?: boolean;
  tip: TipHandlers;
  onClick(): void;
}): ReactNode {
  return (
    <button type="button" className={`replay-interactive${icon ? " replay-interactive--icon" : ""}`} disabled={disabled}
      aria-label={iconOnly ? label : undefined} onClick={onClick} {...tip}>
      {icon ? <span className={`replay-icon replay-icon--${icon}`} data-mirrored={mirrored || undefined} /> : label}
    </button>
  );
}

function nameColor(role: Role | null): CSSProperties | undefined {
  return role === null ? undefined : { "--replay-name-color": ROLE_COLORS[role] } as CSSProperties;
}

function PlayerEntry({ row, role, onSelect }: { row: ReplayPlayerRow; role: Role | null; onSelect(): void }) {
  return (
    <button type="button" className="replay-popup__entry replay-player-entry" style={nameColor(role)}
      data-dead={!row.alive || undefined} data-selected={row.isPov || undefined} disabled={!row.selectable} onClick={onSelect}>
      <span className="replay-player-entry__skull" aria-hidden="true" />
      <span className="replay-player-entry__name">{row.name}</span>
    </button>
  );
}

/**
 * CS2 #SpeedSliderContainer: a stop slider over its tick row (pause glyph, widening ticks, 1 / 2 / 4 arrows). Only the
 * slider strip (track and thumb) takes the pointer; the ticks are a label row, as in CS2. Like CS2's
 * `SliderValueChanged`, every new stop under the pointer applies at once; the bar then shows the optimistic playback,
 * so releasing never snaps back.
 */
function SpeedSlider({ stop, disabled, scale, onStop }: { stop: number; disabled: boolean; scale: number; onStop(stop: number): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? stop;
  const choose = (next: number) => {
    setPreview(next);
    if (next !== shown) onStop(next);
  };
  const last = REPLAY_SPEED_STOPS.length - 1;
  const stopAt = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return stop;
    const thumb = SPEED_THUMB_PX * scale;
    return Math.round(Math.min(1, Math.max(0, (clientX - box.left - thumb / 2) / Math.max(1, box.width - thumb))) * last);
  };
  return (
    <div ref={ref} className="replay-speed__slider" data-disabled={disabled || undefined} style={{ "--stop": shown / last } as CSSProperties}>
      <div className="replay-speed__ticks" aria-hidden="true">
        {REPLAY_SPEED_STOPS.map((speed, index) => (
          <span key={speed} className="replay-speed__tick" style={{ "--at": index / last } as CSSProperties}>
            {speed === 0 ? <span className="replay-speed__pause" />
              : speed >= 1 ? Array.from({ length: speed }, (_, arrow) => <span key={arrow} className="replay-speed__arrow" />)
                : <span className="replay-speed__bar" style={{ width: index }} />}
          </span>
        ))}
      </div>
      <span className="replay-speed__track" />
      <span className="replay-speed__thumb" />
      <span className="replay-speed__hit"
        onPointerDown={(event) => {
          if (disabled || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          choose(stopAt(event.clientX));
        }}
        onPointerMove={(event) => { if (preview !== null) choose(stopAt(event.clientX)); }}
        onPointerUp={() => setPreview(null)}
        onPointerCancel={() => setPreview(null)} />
    </div>
  );
}

/**
 * CS2 `demo_highlight_fade_duration` (0.25 s): black over the game before a highlight jump and back after it, under
 * every HUD element. Painted per frame from the playback position while highlights play; clear when paused.
 */
export function ReplayHighlightFade({ replay, highlights }: { replay: ReplayFeatureState; highlights: ReplayHighlights }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useOverlayVisible();
  const running = highlights.active && highlights.intervals.length > 0 && visible;
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    if (!running) {
      element.style.opacity = "0";
      return undefined;
    }
    const list = highlights.intervals;
    let frame = 0;
    const tick = () => {
      const position = replayPositionAt(replay, Date.now());
      let opacity = 0;
      if (position !== null && position.playing) {
        const index = highlightIntervalAt(list, position.positionMs);
        const speed = Math.max(0.01, position.speed);
        if (index < 0) opacity = 1;
        else {
          const sinceStart = (position.positionMs - list[index].startMs) / speed;
          const untilEnd = (list[index].endMs - position.positionMs) / speed;
          const fadeIn = 1 - sinceStart / REPLAY_HIGHLIGHT_FADE_MS;
          const fadeOut = index + 1 < list.length ? 1 - untilEnd / REPLAY_HIGHLIGHT_FADE_MS : 0;
          opacity = Math.min(1, Math.max(0, fadeIn, fadeOut));
        }
      }
      element.style.opacity = String(opacity);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [highlights.intervals, replay, running]);
  return <div ref={ref} className="replay-highlight-fade" aria-hidden="true" />;
}
