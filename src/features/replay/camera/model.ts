import {
  isReplayCameraName,
  MAX_REPLAY_CAMERA_SHOTS,
  REPLAY_CAMERA_MAX_COORDINATE,
  REPLAY_CAMERA_MAX_OFFSET,
  REPLAY_CAMERA_MAX_ORBIT_PERIOD,
  REPLAY_CAMERA_MAX_ORBIT_RADIUS,
  REPLAY_CAMERA_MAX_PITCH,
  REPLAY_CAMERA_MIN_ORBIT_PERIOD,
  REPLAY_CAMERA_MIN_ORBIT_RADIUS,
  type ReplayCamera,
  type ReplayCameraAim,
  type ReplayCameraInterp,
  type ReplayCameraKey,
  type ReplayCameraKeyField,
  type ReplayCameraPositionKind,
  type ReplayCameraPreset,
  type ReplayCameraScriptStep,
  type ReplayCameraScriptTarget,
  type ReplayCameraShot,
  MAX_REPLAY_CAMERA_SCRIPT_STEPS,
} from "../../../contracts/index.ts";
import type { CameraAimChoice } from "./commands.ts";

// The camera panel's view of `replay.camera` (task 12-03-replay-camera-panel design): pure derivations the panel, the
// replay timeline and the minimap draw. The plugin is the authority for every rule; these only pick what to show and
// which actions make sense.

/** The plugin's in-game path display colours (`ReplayCameraPathDisplay`): keys by interp, a cut key red, the path yellow. */
export const CAMERA_KEY_COLORS: Readonly<Record<ReplayCameraInterp | "cut", string>> = {
  smooth: "#ffffff", linear: "#5999ff", hold: "#ff9926", cut: "#ff4040",
};
export const CAMERA_PATH_COLOR = "#ffd94d";
export const cameraKeyColor = (key: Pick<ReplayCameraKey, "interp" | "cut">) => CAMERA_KEY_COLORS[key.cut ? "cut" : key.interp];

export const CAMERA_INTERP_LABELS: Readonly<Record<ReplayCameraInterp, string>> = { smooth: "平滑", linear: "线性", hold: "保持" };
export const CAMERA_KIND_LABELS: Readonly<Record<ReplayCameraPositionKind, string>> = { path: "路径", follow: "跟拍", mount: "枪机位", orbit: "环绕" };
export const CAMERA_KINDS: readonly ReplayCameraPositionKind[] = ["path", "follow", "mount", "orbit"];
export const CAMERA_PRESET_LABELS: Readonly<Record<ReplayCameraPreset, string>> = {
  shoulder: "过肩", behind: "背后", side: "侧面", front: "正面", top: "俯视", gun: "枪口", gunback: "回头",
};
export const FOLLOW_PRESETS: readonly ReplayCameraPreset[] = ["shoulder", "behind", "side", "front", "top"];
export const MOUNT_PRESETS: readonly ReplayCameraPreset[] = ["gun", "gunback"];
export const CAMERA_AIM_LABELS: Readonly<Record<CameraAimChoice, string>> = {
  path: "关键帧", slot: "看向玩家", object: "看向物体", here: "看向此处", heading: "目标朝向", view: "目标视线", view_back: "回看目标",
};
/** The aims that take the sender's free-camera pose or crosshair (the plugin refuses them in first person or camera view). */
export const FREE_CAMERA_AIMS: ReadonlySet<CameraAimChoice> = new Set(["here", "object"]);
/** `key_set_speed` / `throws` speeds offered (null / 0 = playback speed unchanged). */
export const CAMERA_SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

/** `mm:ss.fff` (minutes past 99 keep counting). */
export function formatKeyTime(ms: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(ms) ? ms : 0));
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}.${(safe % 1000).toString().padStart(3, "0")}`;
}

/** Reads `m:ss.fff`, `m:ss` or plain seconds (`12.5`) as milliseconds; null for anything else. */
export function parseKeyTime(text: string): number | null {
  const match = /^\s*(?:(\d+):)?(\d+(?:\.\d{0,3})?)\s*$/.exec(text);
  if (!match) return null;
  const minutes = match[1] === undefined ? 0 : Number(match[1]);
  const seconds = Number(match[2]);
  if (match[1] !== undefined && seconds >= 60) return null;
  return Math.round((minutes * 60 + seconds) * 1000);
}

/** What the 朝向 menu shows as the shot's current aim; a fixed point reads as `here` (where it was set). */
export function cameraAimValue(aim: ReplayCameraAim): CameraAimChoice {
  switch (aim.kind) {
    case "path": return "path";
    case "target_heading": return "heading";
    case "target_view": return aim.reverse ? "view_back" : "view";
    case "look_at": return aim.target.kind === "slot" ? "slot" : aim.target.kind === "object" ? "object" : "here";
  }
}
export function cameraAimLabel(aim: ReplayCameraAim): string {
  if (aim.kind === "look_at" && aim.target.kind === "point") return "看向固定点";
  return CAMERA_AIM_LABELS[cameraAimValue(aim)];
}

/** The player a shot is about: who it follows or mounts on, the orbit's centre, or who it looks at; else null. */
export function shotTargetSlot(shot: ReplayCameraShot): number | null {
  const { position, aim } = shot;
  if (position.kind === "follow" || position.kind === "mount") return position.slot;
  if (position.kind === "orbit" && position.center.kind === "slot") return position.center.slot;
  if (aim.kind === "look_at" && aim.target.kind === "slot") return aim.target.slot;
  return null;
}

/** The aims the plugin accepts for a shot (v0 README "Camera commands"), in menu order. */
export function cameraAimOptions(shot: ReplayCameraShot): CameraAimChoice[] {
  switch (shot.position.kind) {
    case "path": return ["path", "slot", "object", "here"];
    case "follow":
    case "mount": return ["heading", "view", "view_back", "slot", "object", "here"];
    case "orbit": return shot.position.center.kind === "slot" ? ["slot", "heading", "object", "here"] : ["slot", "object", "here"];
  }
}

/** Whether the shot's target player row applies: following / mounted / orbiting a player, or looking at one. */
export function shotUsesTarget(shot: ReplayCameraShot): boolean {
  const { position, aim } = shot;
  return position.kind === "follow" || position.kind === "mount"
    || (position.kind === "orbit" && position.center.kind === "slot")
    || (aim.kind === "look_at" && aim.target.kind === "slot");
}

/**
 * Prefer the shot's configured slot, then the first-person target, then a roster entry.
 * The roster is capped, so a configured target can be valid without appearing in the roster.
 */
export function cameraTargetSlot(shot: ReplayCameraShot | null, povSlot: number | null, slots: readonly number[]): number | null {
  const own = shot ? shotTargetSlot(shot) : null;
  return own ?? povSlot ?? slots[0] ?? null;
}

export type CameraKeyRow = {
  index: number;
  atMs: number;
  time: string;
  interp: ReplayCameraInterp;
  cut: boolean;
  speed: number | null;
  color: string;
};

export type CameraTab = { name: string; selected: boolean; viewing: boolean };

export type CameraPanelView = {
  /** Status line: reading the camera file, saving failed, tracks still building; null when all is well. */
  status: string | null;
  /** Edits are refused while the camera file is read. */
  loading: boolean;
  tabs: CameraTab[];
  canCreate: boolean;
  shot: ReplayCameraShot | null;
  /** This viewer watches through the selected shot. */
  viewingSelected: boolean;
  pathDisplay: boolean;
  keys: CameraKeyRow[];
  /** The selected key's index in `shot.keys`, or null. */
  selectedKey: number | null;
};

/** `selectedKeyAtMs` is the panel's own selection, kept by time (unique within a shot) so a re-sort keeps it. */
export function selectCameraPanel(camera: ReplayCamera, selectedKeyAtMs: number | null): CameraPanelView {
  const shot = camera.shots.find((candidate) => candidate.name === camera.selected) ?? null;
  const notes = [
    camera.loading ? "正在读取镜头文件…" : null,
    camera.save_failed ? "镜头文件保存失败，正在重试" : null,
    camera.tracks_loading ? "轨迹准备中：跟拍与环绕暂未平滑" : null,
  ].filter((note): note is string => note !== null);
  const keys = shot ? shot.keys.map((key, index): CameraKeyRow => ({
    index, atMs: key.at_ms, time: formatKeyTime(key.at_ms), interp: key.interp, cut: key.cut, speed: key.speed, color: cameraKeyColor(key),
  })) : [];
  const selectedKey = selectedKeyAtMs === null ? null : keys.find((key) => key.atMs === selectedKeyAtMs)?.index ?? null;
  return {
    status: notes.length > 0 ? notes.join("；") : null,
    loading: camera.loading,
    tabs: camera.shots.map((candidate) => ({ name: candidate.name, selected: candidate.name === camera.selected, viewing: candidate.name === camera.viewing })),
    canCreate: !camera.loading && camera.shots.length < MAX_REPLAY_CAMERA_SHOTS,
    shot,
    viewingSelected: shot !== null && camera.viewing === shot.name,
    pathDisplay: camera.path_display,
    keys,
    selectedKey,
  };
}

/** A new name for `rename`: valid (`isReplayCameraName`) and unique ignoring case among the other shots. */
export function validateShotName(camera: Pick<ReplayCamera, "shots">, current: string, text: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = text.trim();
  if (!isReplayCameraName(name)) return { ok: false, error: "名字为 1-16 个字母、数字、_ 或 -，且不能是 free / all / here / now" };
  const taken = camera.shots.some((shot) => shot.name !== current && shot.name.toLowerCase() === name.toLowerCase());
  return taken ? { ok: false, error: "已有同名镜头" } : { ok: true, name };
}

/** The selected path shot on the timeline: key ticks and the span from the first key to the last (fractions 0-1). */
export type CameraTimelineMarks = {
  ticks: { at: number; color: string; selected: boolean }[];
  span: { start: number; end: number } | null;
};
export function cameraTimelineMarks(shot: ReplayCameraShot | null, durationMs: number, selectedKey: number | null): CameraTimelineMarks | null {
  // Only a path shot uses its keys and has a span (v0 README); other kinds keep keys from before a switch, unused.
  if (shot === null || shot.position.kind !== "path" || shot.keys.length === 0) return null;
  const duration = Math.max(1, durationMs);
  const at = (ms: number) => Math.min(1, Math.max(0, ms / duration));
  const first = shot.keys[0].at_ms;
  const last = shot.keys[shot.keys.length - 1].at_ms;
  return {
    ticks: shot.keys.map((key, index) => ({ at: at(key.at_ms), color: cameraKeyColor(key), selected: index === selectedKey })),
    span: last > first ? { start: at(first), end: at(last) } : null,
  };
}

/**
 * The selected path shot's keys in time for the bar's zoomed timeline and previous / next key buttons (task
 * 12-03-replay-fine-seek); null where `cameraTimelineMarks` draws nothing (no shot, not a path, no keys).
 */
export function cameraFineKeys(shot: ReplayCameraShot | null, selectedKey: number | null): { atMs: number; color: string; selected: boolean }[] | null {
  if (shot === null || shot.position.kind !== "path" || shot.keys.length === 0) return null;
  return shot.keys.map((key, index) => ({ atMs: key.at_ms, color: cameraKeyColor(key), selected: index === selectedKey }));
}

/** The selected shot on the minimap, in world coordinates: the plugin's preview polyline and, for a path shot, its keys. */
export type CameraRadarPath = {
  points: { x: number; z: number }[];
  keys: { x: number; z: number; number: number; color: string; selected: boolean }[];
};
export function cameraRadarPath(shot: ReplayCameraShot | null, selectedKey: number | null): CameraRadarPath | null {
  if (shot === null) return null;
  const keys = shot.position.kind === "path"
    ? shot.keys.map((key, index) => ({ x: key.x, z: key.z, number: index + 1, color: cameraKeyColor(key), selected: index === selectedKey })) : [];
  const points = shot.preview_path.map((point) => ({ x: point.x, z: point.z }));
  return points.length === 0 && keys.length === 0 ? null : { points, keys };
}

/** One numeric field of the panel: label, drag step per pixel, shown decimals and the protocol's range. */
export type CameraNumberField = { label: string; step: number; digits: number; min: number; max: number; unit?: string };
export const KEY_FIELDS: readonly (CameraNumberField & { field: ReplayCameraKeyField })[] = [
  { field: "x", label: "X", step: 0.05, digits: 2, min: -REPLAY_CAMERA_MAX_COORDINATE, max: REPLAY_CAMERA_MAX_COORDINATE },
  { field: "y", label: "Y", step: 0.05, digits: 2, min: -REPLAY_CAMERA_MAX_COORDINATE, max: REPLAY_CAMERA_MAX_COORDINATE },
  { field: "z", label: "Z", step: 0.05, digits: 2, min: -REPLAY_CAMERA_MAX_COORDINATE, max: REPLAY_CAMERA_MAX_COORDINATE },
  // The protocol takes +/-720 and normalises; the field wraps into [0, 360) itself.
  { field: "yaw", label: "水平角", step: 0.5, digits: 1, min: -720, max: 720, unit: "°" },
  { field: "pitch", label: "俯仰", step: 0.5, digits: 1, min: -REPLAY_CAMERA_MAX_PITCH, max: REPLAY_CAMERA_MAX_PITCH, unit: "°" },
  { field: "at_ms", label: "时刻", step: 10, digits: 0, min: 0, max: Number.MAX_SAFE_INTEGER },
];
export const OFFSET_FIELD: CameraNumberField = { label: "", step: 0.02, digits: 2, min: -REPLAY_CAMERA_MAX_OFFSET, max: REPLAY_CAMERA_MAX_OFFSET, unit: "m" };
export const PITCH_FIELD: CameraNumberField = { label: "俯仰", step: 0.5, digits: 1, min: -REPLAY_CAMERA_MAX_PITCH, max: REPLAY_CAMERA_MAX_PITCH, unit: "°" };
export const ORBIT_FIELDS: Readonly<Record<"radius" | "period" | "height", CameraNumberField>> = {
  radius: { label: "半径", step: 0.05, digits: 2, min: REPLAY_CAMERA_MIN_ORBIT_RADIUS, max: REPLAY_CAMERA_MAX_ORBIT_RADIUS, unit: "m" },
  // Negative = the other way; the plugin refuses a magnitude under the minimum (clampOrbitPeriod keeps the sign).
  period: { label: "周期", step: 0.1, digits: 1, min: -REPLAY_CAMERA_MAX_ORBIT_PERIOD, max: REPLAY_CAMERA_MAX_ORBIT_PERIOD, unit: "s" },
  height: { label: "高度", step: 0.02, digits: 2, min: -REPLAY_CAMERA_MAX_OFFSET, max: REPLAY_CAMERA_MAX_OFFSET, unit: "m" },
};

/** Clamps to the field's range and rounds to its decimals (the plugin keeps 3). */
export function clampField(field: CameraNumberField, value: number): number {
  const factor = 10 ** field.digits;
  return Math.round(Math.min(field.max, Math.max(field.min, value)) * factor) / factor;
}
/** An orbit period keeps its sign and at least the minimum magnitude (0 has no direction: the positive one). */
export function clampOrbitPeriod(value: number): number {
  const magnitude = Math.max(REPLAY_CAMERA_MIN_ORBIT_PERIOD, Math.abs(clampField(ORBIT_FIELDS.period, value)));
  return value < 0 ? -magnitude : magnitude;
}

// --- The camera script (task 12-04-replay-camera-script) -----------------------------------------------------------

/** The step the plugin puts a script follower on at `positionMs`: the last one at or before it; null before the first. */
export function scriptCurrentIndex(script: readonly ReplayCameraScriptStep[], positionMs: number): number | null {
  let current: number | null = null;
  for (let index = 0; index < script.length && script[index].at_ms <= positionMs; index++) current = index;
  return current;
}

export const sameScriptTarget = (a: ReplayCameraScriptTarget, b: ReplayCameraScriptTarget): boolean =>
  a.kind === b.kind && (a.kind !== "shot" || a.shot === (b as { shot: string }).shot) && (a.kind !== "player" || a.slot === (b as { slot: number }).slot);

/** A stable key for a target (menus, React keys). */
export const scriptTargetKey = (target: ReplayCameraScriptTarget): string =>
  target.kind === "shot" ? `shot:${target.shot}` : target.kind === "player" ? `player:${target.slot}` : "free";

export type ScriptStepRow = { index: number; atMs: number; time: string; target: ReplayCameraScriptTarget; current: boolean };

export type ScriptPanelView = {
  rows: ScriptStepRow[];
  /** The selected step's index in `script`, or null. */
  selectedStep: number | null;
  /** The step playback is on (the one a follower watches), or null before the first. */
  currentStep: number | null;
  directing: boolean;
  /** Another step fits (a step at the current position replaces instead, the plugin decides). */
  full: boolean;
};

/** `selectedStepAtMs` is the panel's own selection, kept by time (unique within the script) so a re-sort keeps it. */
export function selectScriptPanel(camera: Pick<ReplayCamera, "script" | "directing">, positionMs: number, selectedStepAtMs: number | null): ScriptPanelView {
  const currentStep = scriptCurrentIndex(camera.script, positionMs);
  const rows = camera.script.map((step, index): ScriptStepRow => ({
    index, atMs: step.at_ms, time: formatKeyTime(step.at_ms), target: step.target, current: index === currentStep,
  }));
  const selectedStep = selectedStepAtMs === null ? null : rows.find((row) => row.atMs === selectedStepAtMs)?.index ?? null;
  return { rows, selectedStep, currentStep, directing: camera.directing, full: camera.script.length >= MAX_REPLAY_CAMERA_SCRIPT_STEPS };
}

/** 「加一步」: what the viewer watches now — the shot of camera view, the first-person player, else the free camera. */
export function scriptAddTarget(viewing: string | null, povSlot: number | null): ReplayCameraScriptTarget {
  if (viewing !== null) return { kind: "shot", shot: viewing };
  if (povSlot !== null) return { kind: "player", slot: povSlot };
  return { kind: "free" };
}

/** The script's cut points on the bar's timeline (fractions 0-1); null without steps. */
export function scriptTimelineMarks(script: readonly ReplayCameraScriptStep[], durationMs: number, selectedStep: number | null): { at: number; selected: boolean }[] | null {
  if (script.length === 0) return null;
  const duration = Math.max(1, durationMs);
  return script.map((step, index) => ({ at: Math.min(1, Math.max(0, step.at_ms / duration)), selected: index === selectedStep }));
}

/** A cut point on the zoomed timeline: a full-height line with a 「序号 · 目标」 chip (a player's name in their colour). */
export type ScriptFineStep = { atMs: number; number: number; text: string; color: string | null; selected: boolean };
export function scriptFineSteps(script: readonly ReplayCameraScriptStep[], selectedStep: number | null,
  describe: (target: ReplayCameraScriptTarget) => { text: string; color: string | null }): ScriptFineStep[] | null {
  if (script.length === 0) return null;
  return script.map((step, index) => ({ atMs: step.at_ms, number: index + 1, ...describe(step.target), selected: index === selectedStep }));
}
