import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCommand, parseEvent } from "../packages/protocol/src/index.ts";
import { replayCommandLabel } from "../src/features/replay/commands.ts";
import {
  cameraAim, cameraCreate, cameraDelete, cameraFollow, cameraFollowOffsets, cameraKeyAdd, cameraKeyClear, cameraKeyCopy, cameraKeyCut, cameraKeyDelete,
  cameraKeyGoto, cameraKeyInterp, cameraKeySetHere, cameraKeySetNow, cameraKeySpeed, cameraKeyValue, cameraLeaveView, cameraOrbit, cameraPathDisplay,
  cameraPreview, cameraRename, cameraScriptAdd, cameraScriptClear, cameraScriptDelete, cameraScriptDirect, cameraScriptPreview, cameraScriptSetNow,
  cameraScriptSetTarget, cameraScriptSetTime, cameraSelect, cameraSetOrbit, cameraSetPath, cameraThrows, cameraView,
} from "../src/features/replay/camera/commands.ts";
import {
  CAMERA_KEY_COLORS, cameraAimLabel, cameraAimOptions, cameraAimValue, cameraRadarPath, cameraTargetSlot, cameraTimelineMarks, clampField, clampOrbitPeriod,
  FOLLOW_PRESETS, formatKeyTime, KEY_FIELDS, MOUNT_PRESETS, parseKeyTime, sameScriptTarget, scriptAddTarget, scriptCurrentIndex, scriptFineSteps,
  scriptTargetKey, scriptTimelineMarks,
  selectCameraPanel, selectScriptPanel, shotTargetSlot, shotUsesTarget, validateShotName,
} from "../src/features/replay/camera/model.ts";

// The replay camera panel (task 12-03-replay-camera-panel): the view the panel, the timeline and the radar draw from
// replay.camera, and every command.replay.camera constructor as a valid command.

const fixture = (name) => {
  const result = parseEvent(JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}`, import.meta.url), "utf8")));
  assert.equal(result.ok, true, `${name}: ${JSON.stringify(result.error)}`);
  return result.value;
};
const camera = fixture("replay-camera.example.json").payload;
const [path, follow, mount, orbit] = camera.shots;

// Times: mm:ss.fff and back.
assert.equal(formatKeyTime(58_000), "00:58.000");
assert.equal(formatKeyTime(3_723_045), "62:03.045", "minutes keep counting past the hour");
assert.equal(formatKeyTime(-5), "00:00.000");
for (const ms of [0, 1, 999, 61_250, 3_723_045]) assert.equal(parseKeyTime(formatKeyTime(ms)), ms, `time ${ms} round-trips`);
assert.equal(parseKeyTime("12.5"), 12_500, "plain seconds");
assert.equal(parseKeyTime("1:05"), 65_000);
assert.equal(parseKeyTime("1:75"), null, "seconds past 59 with minutes");
assert.equal(parseKeyTime("abc"), null);

// The panel view.
const view = selectCameraPanel(camera, 60_500);
assert.deepEqual(view.tabs.map((tab) => [tab.name, tab.selected, tab.viewing]),
  [["cam1", true, false], ["kestrel", false, false], ["gunback", false, false], ["orbit-a", false, false]]);
assert.equal(view.shot?.name, "cam1");
assert.equal(view.selectedKey, 1, "the selection is kept by time");
assert.deepEqual(view.keys.map((key) => [key.time, key.color]),
  [["00:58.000", CAMERA_KEY_COLORS.smooth], ["01:00.500", CAMERA_KEY_COLORS.linear], ["01:02.000", CAMERA_KEY_COLORS.cut]],
  "keys coloured like the in-game display, a cut key red");
assert.equal(view.status, null);
assert.equal(view.canCreate, true);
assert.equal(selectCameraPanel(camera, 12_345).selectedKey, null, "a time no key has selects nothing");
const busy = selectCameraPanel({ ...camera, loading: true, save_failed: true, tracks_loading: true, shots: [], selected: null }, null);
assert.equal(busy.status, "正在读取镜头文件…；镜头文件保存失败，正在重试；轨迹准备中：跟拍与环绕暂未平滑");
assert.equal(busy.canCreate, false, "no edits while the camera file is read");
assert.equal(busy.shot, null);
assert.equal(selectCameraPanel({ ...camera, viewing: "cam1" }, null).viewingSelected, true);
assert.equal(selectCameraPanel({ ...camera, viewing: "kestrel" }, null).viewingSelected, false, "watching another shot");

// Aims, targets and names follow the contract's rules.
assert.deepEqual(cameraAimOptions(path), ["path", "slot", "object", "here"]);
assert.deepEqual(cameraAimOptions(follow), ["heading", "view", "view_back", "slot", "object", "here"]);
assert.deepEqual(cameraAimOptions(orbit), ["slot", "heading", "object", "here"], "a player centre allows the heading");
assert.deepEqual(cameraAimOptions({ ...orbit, position: { ...orbit.position, center: { kind: "point", x: 1, y: 2, z: 3 } } }), ["slot", "object", "here"]);
assert.deepEqual([path, follow, mount, orbit].map((shot) => cameraAimValue(shot.aim)), ["path", "heading", "view_back", "slot"]);
assert.equal(cameraAimLabel({ kind: "look_at", target: { kind: "point", x: 0, y: 0, z: 0 } }), "看向固定点");
assert.deepEqual([path, follow, mount, orbit].map(shotTargetSlot), [null, 2, 2, 1]);
assert.deepEqual([path, follow, orbit].map(shotUsesTarget), [false, true, true]);
assert.equal(cameraTargetSlot(follow, 0, [5]), 2, "the shot's own player first");
assert.equal(cameraTargetSlot(path, 3, [5]), 3, "then the first-person target");
const limitedRoster = Array.from({ length: 64 }, (_, slot) => slot);
const targetOutsideRoster = { ...follow, position: { ...follow.position, slot: 77 } };
assert.equal(cameraTargetSlot(targetOutsideRoster, 3, limitedRoster), 77, "a capped roster must not change the shot's target");
assert.equal(cameraTargetSlot(path, null, [5, 6]), 5, "then the first recorded player");
assert.equal(cameraTargetSlot(null, null, []), null);
assert.deepEqual(validateShotName(camera, "cam1", " cam9 "), { ok: true, name: "cam9" });
assert.equal(validateShotName(camera, "cam1", "Kestrel").ok, false, "unique ignoring case");
assert.equal(validateShotName(camera, "kestrel", "KESTREL").ok, true, "a shot may take its own name in another case");
assert.equal(validateShotName(camera, "cam1", "free").ok, false, "reserved");
assert.equal(validateShotName(camera, "cam1", "镜头").ok, false, "ASCII only");

// Timeline marks: only a path shot, first key to last.
const marks = cameraTimelineMarks(path, 100_000, 1);
assert.deepEqual(marks.ticks.map((tick) => [tick.at, tick.selected]), [[0.58, false], [0.605, true], [0.62, false]]);
assert.deepEqual(marks.span, { start: 0.58, end: 0.62 });
assert.equal(cameraTimelineMarks(follow, 100_000, null), null, "only a path shot has keys on the timeline");
assert.equal(cameraTimelineMarks({ ...follow, keys: path.keys }, 100_000, null), null, "keys kept from before a switch are not drawn");
assert.equal(cameraTimelineMarks({ ...path, keys: [path.keys[0]] }, 100_000, null).span, null, "one key has no span");
assert.equal(cameraTimelineMarks(null, 100_000, null), null);

// The radar: the preview polyline, and a path shot's numbered keys.
const radar = cameraRadarPath(path, 2);
assert.equal(radar.points.length, 4);
assert.deepEqual(radar.keys.map((key) => [key.number, key.selected, key.color]), [[1, false, "#ffffff"], [2, false, "#5999ff"], [3, true, "#ff4040"]]);
assert.deepEqual(cameraRadarPath(follow, null).keys, [], "a follow shot shows only its preview polyline");
assert.equal(cameraRadarPath(mount, null), null, "nothing to draw without a preview or keys");

// Number fields stay in the protocol's ranges.
assert.equal(clampField(KEY_FIELDS.find((field) => field.field === "yaw"), 1000), 720);
assert.equal(clampField(KEY_FIELDS.find((field) => field.field === "pitch"), -95.04), -88);
assert.equal(clampField(KEY_FIELDS[0], 1.23456), 1.23, "rounded to the field's decimals");
assert.equal(clampOrbitPeriod(0), 0.1, "no direction: the positive one at the minimum");
assert.equal(clampOrbitPeriod(-0.04), -0.1, "keeps the sign");
assert.equal(clampOrbitPeriod(-1200), -600);

// Every constructor builds a command parseCommand accepts.
const commands = [
  cameraCreate("path"), cameraCreate("orbit"), cameraSelect("cam1"), cameraSetPath("cam1"), cameraRename("cam1", "intro"), cameraDelete("cam1"), cameraView("cam1"),
  cameraLeaveView(), cameraPreview("cam1"), cameraPathDisplay(false), cameraKeyAdd("cam1"), cameraKeyAdd("cam1", "hold", true),
  cameraKeyGoto("cam1", 0), cameraKeySetHere("cam1", 1), cameraKeySetNow("cam1", 1), cameraKeyCopy("cam1", 2), cameraKeyDelete("cam1", 2),
  cameraKeyClear("cam1"), cameraKeyInterp("cam1", 0, "linear"), cameraKeyCut("cam1", 0, true), cameraKeySpeed("cam1", 0, 0.5), cameraKeySpeed("cam1", 0, null),
  cameraKeyValue("cam1", 0, "x", -12.5), cameraKeyValue("cam1", 0, "at_ms", 61_000.6), cameraFollow("kestrel", 2),
  ...[...FOLLOW_PRESETS, ...MOUNT_PRESETS].map((preset) => cameraFollow("kestrel", 2, preset)),
  cameraFollowOffsets("kestrel", 2, 1.4, 0.1, -0.55), cameraThrows("kestrel", true), cameraThrows("kestrel", true, 0), cameraThrows("kestrel", true, 0.5),
  cameraThrows("kestrel", false), cameraOrbit("orbit-a", 1), cameraOrbit("orbit-a", 1, { radius: 6, period: -12 }), cameraOrbit("orbit-a", "here"),
  cameraSetOrbit("orbit-a", { radius: 0.1 }), cameraSetOrbit("orbit-a", { period: -0.1 }), cameraSetOrbit("orbit-a", { height: 50 }),
  ...["path", "slot", "object", "here", "heading", "view", "view_back"].map((aim) => cameraAim("cam1", aim, 3)), cameraAim("kestrel", "heading", null, -8),
  cameraScriptAdd({ kind: "shot", shot: "cam1" }), cameraScriptAdd({ kind: "player", slot: 2 }), cameraScriptAdd({ kind: "free" }), cameraScriptSetNow(1),
  cameraScriptSetTime(0, 65_500.4), cameraScriptSetTarget(2, { kind: "free" }), cameraScriptDelete(3), cameraScriptClear(), cameraScriptDirect(true),
  cameraScriptDirect(false), cameraScriptPreview(),
];
for (const command of commands) {
  const parsed = parseCommand(command);
  assert.equal(parsed.ok, true, `${JSON.stringify(command)}: ${JSON.stringify(parsed.error)}`);
}
assert.equal(new Set(commands.map((command) => command.command_id)).size, commands.length, "fresh command ids");
assert.equal(cameraKeyValue("cam1", 0, "at_ms", 61_000.6).value, 61_001, "times go out as whole milliseconds");
const back = cameraAim("kestrel", "view_back");
assert.deepEqual([back.aim, back.reverse], ["view", true]);
assert.equal("throw_speed" in cameraThrows("kestrel", false), false, "off sends no speed");
assert.equal(replayCommandLabel(cameraKeyAdd("cam1")), "运镜");
assert.equal(cameraScriptSetTime(0, 65_500.4).at_ms, 65_500, "step times go out as whole milliseconds");
assert.equal("shot" in cameraScriptAdd({ kind: "free" }), false, "script actions name no shot");

// The camera script (task 12-04-replay-camera-script): 58 s cam1 → 62 s kestrel → 65.5 s slot 2 → 70 s free.
const script = camera.script;
assert.deepEqual(script.map((step) => step.at_ms), [58_000, 62_000, 65_500, 70_000]);
assert.equal(scriptCurrentIndex(script, 57_999), null, "nothing before the first step");
assert.equal(scriptCurrentIndex(script, 58_000), 0, "a step counts from its own millisecond");
assert.equal(scriptCurrentIndex(script, 64_000), 1);
assert.equal(scriptCurrentIndex(script, 999_000), 3);
const scriptView = selectScriptPanel(camera, 64_000, 65_500);
assert.deepEqual(scriptView.rows.map((row) => [row.time, row.current]),
  [["00:58.000", false], ["01:02.000", true], ["01:05.500", false], ["01:10.000", false]]);
assert.equal(scriptView.selectedStep, 2, "the selection is kept by time");
assert.equal(scriptView.currentStep, 1);
assert.equal(scriptView.directing, false);
assert.equal(scriptView.full, false);
assert.equal(selectScriptPanel(camera, 0, 1).selectedStep, null, "a time no step has selects nothing");
assert.equal(selectScriptPanel({ script: Array.from({ length: 64 }, (_, i) => ({ at_ms: i, target: { kind: "free" } })), directing: true }, 0, null).full, true);
assert.deepEqual(scriptAddTarget("kestrel", 2), { kind: "shot", shot: "kestrel" }, "camera view first");
assert.deepEqual(scriptAddTarget(null, 2), { kind: "player", slot: 2 });
assert.deepEqual(scriptAddTarget(null, null), { kind: "free" });
assert.equal(sameScriptTarget({ kind: "player", slot: 2 }, { kind: "player", slot: 2 }), true);
assert.equal(sameScriptTarget({ kind: "shot", shot: "cam1" }, { kind: "shot", shot: "kestrel" }), false);
assert.equal(sameScriptTarget({ kind: "free" }, { kind: "player", slot: 0 }), false);
assert.deepEqual(script.map((step) => scriptTargetKey(step.target)), ["shot:cam1", "shot:kestrel", "player:2", "free"]);
assert.deepEqual(scriptTimelineMarks(script, 100_000, 1), [
  { at: 0.58, selected: false }, { at: 0.62, selected: true }, { at: 0.655, selected: false }, { at: 0.7, selected: false },
]);
assert.equal(scriptTimelineMarks([], 100_000, null), null, "no steps, no marks");
assert.deepEqual(scriptFineSteps(script, 2, (target) => ({ text: target.kind === "free" ? "自由" : target.kind === "shot" ? target.shot : "Kestrel", color: target.kind === "player" ? "red" : null }))
  ?.map((step) => [step.atMs, step.number, step.text, step.color, step.selected]), [
  [58_000, 1, "cam1", null, false], [62_000, 2, "kestrel", null, false], [65_500, 3, "Kestrel", "red", true], [70_000, 4, "自由", null, false],
]);

console.log("replay camera smoke: times, panel view, aims, targets, names, timeline marks, radar path, fields, commands and the camera script ok");
