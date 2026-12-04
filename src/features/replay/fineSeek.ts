import { formatKeyTime, parseKeyTime } from "./camera/model.ts";
import { REPLAY_FRAME_MS } from "./commands.ts";

// Fine positioning for key framing (task 12-03-replay-fine-seek): the zoomed ruler, typed times, frame steps and
// the wheel. Pure functions; the bar (`ReplayController`, `ReplayFineRuler`) only draws and sends.

/** The ruler shows this long either side of the playhead. */
export const FINE_HALF_WINDOW_MS = 5_000;
/** Ticks: every 100 ms, a mid tick every 500 ms, a labelled one every second. */
export const FINE_TICK_MS = 100;
/** A drag or click this close to a camera key (in pixels) lands on the key. */
export const FINE_SNAP_PX = 6;
/** Shift + drag on the main timeline moves this fraction of the pointer's distance. */
export const SLOW_DRAG_FACTOR = 0.1;
/** ±1 s: Shift + ← / →, a wheel notch. */
export const FINE_SECOND_MS = 1_000;

/** `mm:ss.fff`: the ruler's readout and the typed-time field (the camera panel's key time format). */
export const formatDemoTimePrecise = formatKeyTime;

export type FineTick = { atMs: number; kind: "minor" | "half" | "second" };

/** The ruler ticks between `fromMs` and `toMs`, kept inside the recording. */
export function fineRulerTicks(fromMs: number, toMs: number, durationMs: number): FineTick[] {
  const ticks: FineTick[] = [];
  const first = Math.max(0, Math.ceil(fromMs / FINE_TICK_MS)) * FINE_TICK_MS;
  const last = Math.min(durationMs, toMs);
  for (let atMs = first; atMs <= last; atMs += FINE_TICK_MS) {
    ticks.push({ atMs, kind: atMs % 1_000 === 0 ? "second" : atMs % 500 === 0 ? "half" : "minor" });
  }
  return ticks;
}

/** `mm:ss` for a labelled second tick. */
export function formatRulerSecond(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1_000);
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

/** A target `deltaMs` away from `startMs`, moved by whole frames (the ruler drag). */
export const quantizeToFrames = (startMs: number, deltaMs: number) => startMs + Math.round(deltaMs / REPLAY_FRAME_MS) * REPLAY_FRAME_MS;

/** The nearest key time within `thresholdMs` of `ms`, else `ms`. */
export function snapToKey(ms: number, keyTimes: readonly number[], thresholdMs: number): number {
  let best = ms;
  let bestDistance = thresholdMs;
  for (const at of keyTimes) {
    const distance = Math.abs(at - ms);
    if (distance <= bestDistance) {
      best = at;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The previous / next camera key from `positionMs`, like the plugin's `key_step` (`ReplayCameraService.StepKey`): next
 * is the first key after the position, else the last; previous is the last key before it, else the first. Null
 * without keys. Keys are sorted by time (the plugin keeps them so).
 */
export function adjacentCameraKey(keyTimes: readonly number[], positionMs: number, direction: "prev" | "next"): number | null {
  if (keyTimes.length === 0) return null;
  if (direction === "next") {
    const index = keyTimes.findIndex((at) => at > positionMs);
    return index < 0 ? keyTimes.length - 1 : index;
  }
  for (let index = keyTimes.length - 1; index >= 0; index -= 1) if (keyTimes[index] < positionMs) return index;
  return 0;
}

/** Typed time (`mm:ss.fff`, `m:ss`, or seconds): the target, or why it is refused (nothing is sent then). */
export function parseSeekTime(text: string, durationMs: number): { ok: true; ms: number } | { ok: false; error: string } {
  const ms = parseKeyTime(text);
  if (ms === null) return { ok: false, error: "时间格式：分:秒.毫秒，例如 01:00.517" };
  if (ms > durationMs) return { ok: false, error: `超出录像长度（${formatDemoTimePrecise(durationMs)}）` };
  return { ok: true, ms };
}

/** Pixels, lines or pages per wheel notch (WheelEvent.deltaMode 0 / 1 / 2): Chromium sends 100 px a notch. */
const NOTCH = [100, 3, 1] as const;

export type WheelInput = { deltaX: number; deltaY: number; deltaMode: number };

/**
 * Turns wheel events into whole notches (positive = later): a precision touchpad's small deltas add up to a notch.
 * The larger axis counts, so Shift + wheel (which Windows sends as horizontal) works the same; down / right = later.
 */
export function createWheelNotches(): (event: WheelInput) => number {
  let carry = 0;
  return (event) => {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    carry += delta / (NOTCH[event.deltaMode] ?? NOTCH[0]);
    const notches = Math.trunc(carry);
    carry -= notches;
    return notches;
  };
}
