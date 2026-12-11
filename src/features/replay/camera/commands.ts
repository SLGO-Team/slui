import {
  createCommandId,
  type ReplayCameraAction,
  type ReplayCameraCommand,
  type ReplayCameraInterp,
  type ReplayCameraKeyField,
  type ReplayCameraOrbitPatch,
  type ReplayCameraPreset,
  type ReplayCameraScriptTarget,
  type ReplayHudPreset,
  type ReplayPovCommand,
} from "../../../contracts/index.ts";

// Constructors for `command.replay.camera` (v0 README "Replay camera", "Camera commands"); each one is a valid
// SlgoCommand (replay-model-smoke runs every one through parseCommand). `index` addresses the keys of the latest
// replay.camera, 0-based.

const camera = (action: ReplayCameraAction): ReplayCameraCommand =>
  ({ kind: "command.replay.camera", command_id: createCommandId("replay"), ...action }) as ReplayCameraCommand;

export const cameraCreate = (position: "path" | "follow" | "orbit") => camera({ action: "create", position });
export const cameraSetPath = (shot: string) => camera({ action: "set_path", shot });
export const cameraSelect = (shot: string) => camera({ action: "select", shot });
export const cameraRename = (shot: string, name: string) => camera({ action: "rename", shot, name });
export const cameraDelete = (shot: string) => camera({ action: "delete", shot });
export const cameraView = (shot: string) => camera({ action: "view", shot });
/** Leaves camera view (and first person): the free camera. */
export const cameraLeaveView = (): ReplayPovCommand => ({ kind: "command.replay.pov", command_id: createCommandId("replay"), slot: null });
export const cameraPreview = (shot: string) => camera({ action: "preview", shot });
export const cameraPathDisplay = (on: boolean) => camera({ action: "path_display", on });

export const cameraKeyAdd = (shot: string, interp: ReplayCameraInterp = "smooth", cut = false) => camera({ action: "key_add", shot, interp, cut });
export const cameraKeyGoto = (shot: string, index: number) => camera({ action: "key_goto", shot, index });
/**
 * Jumping to a key the way a click on the panel's key row does: select it (by time) and `key_goto` it. The bar's
 * previous / next key buttons use the same function (task 12-03-replay-fine-seek R6).
 */
export function gotoCameraKey(send: (command: ReplayCameraCommand) => void, selectKey: (atMs: number) => void, shot: string, index: number, atMs: number): void {
  selectKey(atMs);
  send(cameraKeyGoto(shot, index));
}
export const cameraKeySetHere = (shot: string, index: number) => camera({ action: "key_set_here", shot, index });
export const cameraKeySetNow = (shot: string, index: number) => camera({ action: "key_set_now", shot, index });
export const cameraKeyCopy = (shot: string, index: number) => camera({ action: "key_copy", shot, index });
export const cameraKeyDelete = (shot: string, index: number) => camera({ action: "key_delete", shot, index });
export const cameraKeyClear = (shot: string) => camera({ action: "key_clear", shot });
export const cameraKeyInterp = (shot: string, index: number, interp: ReplayCameraInterp) => camera({ action: "key_set_interp", shot, index, interp });
export const cameraKeyCut = (shot: string, index: number, cut: boolean) => camera({ action: "key_set_cut", shot, index, cut });
export const cameraKeySpeed = (shot: string, index: number, speed: number | null) => camera({ action: "key_set_speed", shot, index, speed });
export const cameraKeyValue = (shot: string, index: number, field: ReplayCameraKeyField, value: number) =>
  camera({ action: "key_set_value", shot, index, field, value: field === "at_ms" ? Math.max(0, Math.round(value)) : value });

/** Follow `slot`: with a preset (which also picks follow or mount), or keeping a following shot's offsets. */
export const cameraFollow = (shot: string, slot: number, preset?: ReplayCameraPreset) =>
  camera(preset ? { action: "follow", shot, slot, preset } : { action: "follow", shot, slot });
export const cameraFollowOffsets = (shot: string, slot: number, back: number, up: number, side: number) =>
  camera({ action: "follow", shot, slot, back, up, side });
export const cameraThrows = (shot: string, throws: boolean, throwSpeed?: number) =>
  camera(throws ? (throwSpeed === undefined ? { action: "throws", shot, throws } : { action: "throws", shot, throws, throw_speed: throwSpeed })
    : { action: "throws", shot, throws });
export const cameraOrbit = (shot: string, center: number | "here", numbers: { radius?: number; period?: number; height?: number } = {}) =>
  camera({ action: "orbit", shot, center, ...numbers });
export const cameraSetOrbit = (shot: string, numbers: ReplayCameraOrbitPatch) => camera({ action: "orbit_set", shot, ...numbers });

/** The aim choices of the panel's 朝向 menu (`aim` action values; `view_back` = `view` with `reverse`). */
export type CameraAimChoice = "path" | "slot" | "object" | "here" | "heading" | "view" | "view_back";
export function cameraAim(shot: string, aim: CameraAimChoice, slot: number | null = null, pitch?: number): ReplayCameraCommand {
  switch (aim) {
    case "path":
    case "object":
    case "here": return camera({ action: "aim", shot, aim });
    case "slot": return camera({ action: "aim", shot, aim, slot: slot ?? 0 });
    case "heading": return camera(pitch === undefined ? { action: "aim", shot, aim } : { action: "aim", shot, aim, pitch });
    case "view": return camera({ action: "aim", shot, aim: "view", reverse: false });
    case "view_back": return camera({ action: "aim", shot, aim: "view", reverse: true });
  }
}

// The camera script (task 12-04-replay-camera-script): `index` addresses `script` of the latest replay.camera.
export const cameraScriptAdd = (target: ReplayCameraScriptTarget) => camera({ action: "script_add", target });
export const cameraScriptSetNow = (index: number) => camera({ action: "script_set_now", index });
export const cameraScriptSetTime = (index: number, atMs: number) => camera({ action: "script_set_time", index, at_ms: Math.max(0, Math.round(atMs)) });
export const cameraScriptSetTarget = (index: number, target: ReplayCameraScriptTarget) => camera({ action: "script_set_target", index, target });
export const cameraScriptDelete = (index: number) => camera({ action: "script_delete", index });
/** The step's HUD preset, or null to clear it (task 12-04-replay-hud-visibility). */
export const cameraScriptSetHud = (index: number, preset: ReplayHudPreset | null) => camera({ action: "script_set_hud", index, preset });
export const cameraScriptClear = () => camera({ action: "script_clear" });
/** Follow the script (the plugin puts the sender on the current step at once) or stop. */
export const cameraScriptDirect = (on: boolean) => camera({ action: "script_direct", on });
export const cameraScriptPreview = () => camera({ action: "script_preview" });
