import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { REPLAY_HUD_PRESETS, type ReplayCamera, type ReplayCameraInterp, type ReplayCameraKeyField, type ReplayCameraPositionKind, type ReplayCameraScriptTarget,
  type ReplayCameraShot, type ReplayCommand, type ReplayHudPreset, type Role } from "../../../contracts";
import { REPLAY_HUD_PRESET_NAMES, REPLAY_HUD_TEXT } from "../../replayhud/presentation.ts";
import { useBackdropRef } from "../../../platform/backdrop.ts";
import { useOverlayScale } from "../../../shared/overlay.ts";
import { ROLE_COLORS } from "../../../shared/roleColors.ts";
import { REPLAY_FRAME_MS, replayControl } from "../commands.ts";
import { replayPlayerOrder, type ReplayPlayerGroup } from "../model.ts";
import {
  cameraAim, cameraCreate, cameraDelete, cameraFollow, cameraFollowOffsets, cameraKeyAdd, cameraKeyClear, cameraKeyCopy, cameraKeyCut, cameraKeyDelete,
  gotoCameraKey, cameraKeyInterp, cameraKeySetHere, cameraKeySetNow, cameraKeySpeed, cameraKeyValue, cameraLeaveView, cameraOrbit, cameraPathDisplay,
  cameraPreview, cameraRename, cameraScriptAdd, cameraScriptClear, cameraScriptDelete, cameraScriptDirect, cameraScriptPreview, cameraScriptSetHud, cameraScriptSetNow,
  cameraScriptSetTarget, cameraScriptSetTime, cameraSelect, cameraSetOrbit, cameraSetPath, cameraThrows, cameraView, type CameraAimChoice,
} from "./commands.ts";
import {
  CAMERA_AIM_LABELS, CAMERA_INTERP_LABELS, CAMERA_KIND_LABELS, CAMERA_KINDS, CAMERA_PRESET_LABELS, CAMERA_SPEEDS, cameraAimLabel, cameraAimOptions,
  cameraAimValue, cameraTargetSlot, clampField, clampOrbitPeriod, FOLLOW_PRESETS, formatKeyTime, FREE_CAMERA_AIMS, KEY_FIELDS, MOUNT_PRESETS, OFFSET_FIELD,
  ORBIT_FIELDS, parseKeyTime, PITCH_FIELD, sameScriptTarget, scriptAddTarget, scriptTargetKey, selectCameraPanel, selectScriptPanel, shotTargetSlot, shotUsesTarget,
  validateShotName, type CameraNumberField,
} from "./model.ts";
import "./ReplayCameraPanel.css";

// The replay camera panel (task 12-03-replay-campanel-panel, layout confirmed 2026-12-03): docked right above the full
// demo bar, in the bar's CS2 demo-controller language (ReplayController.css). It shows `replay.camera` and sends
// `command.replay.camera`; the plugin decides every rule and answers refusals on the bar's status line.

const INTERPS: readonly ReplayCameraInterp[] = ["smooth", "linear", "hold"];
/** How long an armed delete / clear waits for its second click (like 退出). */
const CONFIRM_MS = 3000;
/** A drag shorter than this (design px) is a click: it opens the text field instead. */
const DRAG_THRESHOLD = 3;
/** A committed number shows its new value until the next replay.camera, or this long (a refusal changes nothing). */
const DRAFT_HOLD_MS = 3000;
const NO_RECORDED_PLAYER = "录像里没有可用玩家";
/** The script page redraws the current step this often while playing. */
const SCRIPT_TICK_MS = 100;
/** A script step's time: dragged a recorded frame per design pixel, typed as mm:ss.fff. */
const STEP_TIME_FIELD: CameraNumberField = { label: "时刻", step: REPLAY_FRAME_MS, digits: 0, min: 0, max: Number.MAX_SAFE_INTEGER };
const STOPPED_TEXT = "脚本已停：你手动切了视角。打开「按脚本播」重新接管";

/** Which page the panel shows: the selected shot, or the camera script (task 12-04-replay-camera-script). */
export type CameraPanelPage = "shot" | "script";
/** Whether the panel takes the mouse (`interactive`); the number fields drop their edits without. */
const InteractiveContext = createContext(true);
/** A number field switched to typing: the panel needs the keyboard (`onNeedKeyboard`). */
const NeedKeyboardContext = createContext<() => void>(() => undefined);

export type ReplayCameraPanelProps = {
  camera: ReplayCamera;
  durationMs: number;
  /** The player list (`replayPlayerRows`): names, faction colours and order. */
  players: readonly ReplayPlayerGroup[];
  povSlot: number | null;
  /** The panel's selected key, by time (App keeps it so the timeline and minimap mark it too). */
  selectedKeyAtMs: number | null;
  onSelectKey(atMs: number | null): void;
  onCommand(command: ReplayCommand): boolean;
  /**
   * The panel takes the mouse: under control (the replay control key, task 12-03-replay-input-control) or while the
   * game shows its cursor (task 12-04-replay-direct-click). Without it the panel stays on screen unchanged but takes no
   * input, and its menus, rename, armed confirmations and unsent number edits are dropped.
   */
  interactive: boolean;
  /** A rename or a typed number opened with the mouse alone: take control so it can be typed in. */
  onNeedKeyboard?(): void;
  /** The bar's zoomed timeline is open: the panel sits above it (task 12-03-replay-fine-seek). */
  raised?: boolean;
  /** The page shown (App keeps it: the timeline marks the script's cut points on the script page). */
  page: CameraPanelPage;
  onPage(page: CameraPanelPage): void;
  /** The script page's selected step, by time (App keeps it so the timelines mark it too). */
  selectedStepAtMs: number | null;
  onSelectStep(atMs: number | null): void;
  /** Where playback is now (the current step), and whether it runs (the page then redraws it). */
  positionMs(): number;
  playing: boolean;
  /** The plugin keeps replay HUD settings (it sent `replay.hud`): steps can carry a HUD preset. */
  hudSupported?: boolean;
};

type Menu =
  | { kind: "create" }
  | { kind: "tab"; shot: string }
  | { kind: "aim" }
  | { kind: "player" }
  | { kind: "row"; index: number }
  | { kind: "key-speed"; index: number }
  | { kind: "throw-speed" }
  | { kind: "step-row"; index: number }
  | { kind: "step-target"; index: number | null }
  | { kind: "step-hud"; index: number };
type MenuState = { menu: Menu; left: number; top?: number; bottom?: number } | null;

const speedLabel = (speed: number | null) => speed === null || speed === 0 ? "不变" : `${speed}×`;
/** A script step's HUD preset (task 12-04-replay-hud-visibility); none = the step leaves the HUD alone. */
const stepHudLabel = (preset: ReplayHudPreset | undefined) => preset ? REPLAY_HUD_PRESET_NAMES[preset] : REPLAY_HUD_TEXT.stepKeep;

export const ReplayCameraPanel = memo(function ReplayCameraPanel({ camera, durationMs, players, povSlot, selectedKeyAtMs, onSelectKey, onCommand, interactive, onNeedKeyboard,
  raised = false, page, onPage, selectedStepAtMs, onSelectStep, positionMs, playing, hudSupported = false }: ReplayCameraPanelProps) {
  const scale = useOverlayScale();
  const backdrop = useBackdropRef();
  const boxRef = useRef<HTMLElement | null>(null);
  const panelRef = useCallback((element: HTMLElement | null) => {
    boxRef.current = element;
    return backdrop(element);
  }, [backdrop]);
  const view = useMemo(() => selectCameraPanel(camera, selectedKeyAtMs), [camera, selectedKeyAtMs]);
  const { shot } = view;
  const order = useMemo(() => replayPlayerOrder(players), [players]);
  const roleOf = useMemo(() => {
    const roles = new Map<number, Role | null>();
    for (const group of players) for (const row of group.rows) roles.set(row.slot, group.role);
    return roles;
  }, [players]);
  const nameOf = useCallback((slot: number | null) => slot === null ? "—" : order.find((row) => row.slot === slot)?.name ?? `#${slot}`, [order]);
  const freeCamera = povSlot === null && camera.viewing === null;
  const editable = !view.loading && shot !== null;
  const isPath = shot?.position.kind === "path";
  const following = shot && (shot.position.kind === "follow" || shot.position.kind === "mount") ? shot.position : null;
  const targetSlot = cameraTargetSlot(shot, povSlot, order.map((row) => row.slot));
  const assignedSlot = shot ? shotTargetSlot(shot) : null;
  const usesTarget = shot !== null && shotUsesTarget(shot);
  const emptyTargetRoster = usesTarget && order.length === 0;
  const targetEditable = editable && usesTarget && order.length > 0;

  // --- Menus, rename, armed confirmations, a local hint ---------------------------------------------------------
  const [menu, setMenu] = useState<MenuState>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  // A rename closed without Enter or a click away (Escape, control given back) is dropped, never committed by its blur.
  const renameCancelledRef = useRef(false);
  const needKeyboard = useCallback(() => onNeedKeyboard?.(), [onNeedKeyboard]);
  const startRename = (name: string) => {
    renameCancelledRef.current = false;
    setRenaming(name);
    needKeyboard();
  };
  const cancelRename = () => {
    renameCancelledRef.current = true;
    setRenaming(null);
  };
  // Control back to the game: what only means something under control closes, nothing is sent.
  useEffect(() => {
    if (interactive) return;
    setMenu(null);
    setArmed(null);
    renameCancelledRef.current = true;
    setRenaming(null);
  }, [interactive]);
  useEffect(() => {
    if (armed === null) return undefined;
    const timer = window.setTimeout(() => setArmed(null), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [armed]);
  useEffect(() => setHint(null), [camera]);
  const send = (command: ReplayCommand) => {
    setMenu(null);
    setHint(null);
    onCommand(command);
  };
  const openMenu = (menuToOpen: Menu, anchor: HTMLElement) => {
    const box = boxRef.current;
    if (!box) return;
    const at = anchor.getBoundingClientRect();
    const panel = box.getBoundingClientRect();
    const left = Math.max(0, Math.min((at.left - panel.left) / scale, 400 - 180));
    const top = (at.bottom - panel.top) / scale;
    // Low in the panel the menu opens upward so it stays on screen.
    setMenu(top > panel.height / scale * 0.55 ? { menu: menuToOpen, left, bottom: (panel.bottom - at.top) / scale } : { menu: menuToOpen, left, top });
  };
  useEffect(() => {
    if (menu === null) return undefined;
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(".replay-campanel-menu, [data-menu-anchor]")) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      setMenu(null);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [menu]);
  // A shot switch drops the key selection (keys are per shot).
  const shotName = shot?.name ?? null;
  const lastShot = useRef(shotName);
  useEffect(() => {
    if (lastShot.current !== shotName) onSelectKey(null);
    lastShot.current = shotName;
  }, [onSelectKey, shotName]);

  // --- The camera script ------------------------------------------------------------------------------------------
  const scripting = page === "script";
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!scripting || !playing) return undefined;
    const timer = window.setInterval(() => setTick((tick) => tick + 1), SCRIPT_TICK_MS);
    return () => window.clearInterval(timer);
  }, [playing, scripting]);
  const script = selectScriptPanel(camera, positionMs(), selectedStepAtMs);
  const selectedStep = script.selectedStep === null ? null : script.rows[script.selectedStep];
  // The plugin stops the script when the viewer picks a view of their own: say so until they switch it back on.
  const [stopped, setStopped] = useState(false);
  const directingRef = useRef(camera.directing);
  const switchingOffRef = useRef(false);
  useEffect(() => {
    if (directingRef.current && !camera.directing && !switchingOffRef.current) setStopped(true);
    if (camera.directing) setStopped(false);
    if (!camera.directing) switchingOffRef.current = false;
    directingRef.current = camera.directing;
  }, [camera.directing]);
  const toggleDirecting = () => {
    switchingOffRef.current = camera.directing;
    setStopped(false);
    send(cameraScriptDirect(!camera.directing));
  };
  const gotoStep = (atMs: number) => {
    onSelectStep(atMs);
    setMenu(null);
    onCommand(replayControl({ action: "pause" }));
    onCommand(replayControl({ action: "seek", position_ms: atMs }));
  };
  const targetText = (target: ReplayCameraScriptTarget) => target.kind === "shot" ? target.shot : target.kind === "player" ? nameOf(target.slot) : "自由视角";
  const renderTarget = (target: ReplayCameraScriptTarget) => target.kind === "shot"
    ? <><span className="replay-campanel__icon replay-campanel__icon--video replay-campanel__icon--small" aria-hidden="true" /><span>{target.shot}</span></>
    : target.kind === "player"
      ? <><span style={nameStyle(roleOf.get(target.slot) ?? null)}>{nameOf(target.slot)}</span><span className="replay-campanel__script-pov">第一视角</span></>
      : <span>自由视角</span>;
  const addStepTarget = scriptAddTarget(camera.viewing, povSlot);
  const scriptStatus = view.status ?? hint ?? (stopped ? STOPPED_TEXT : null);

  // --- Actions --------------------------------------------------------------------------------------------------
  const switchKind = (kind: ReplayCameraPositionKind) => {
    if (!shot || shot.position.kind === kind) return;
    if (kind === "path") send(cameraSetPath(shot.name));
    else if (kind === "orbit") {
      if (targetSlot !== null || freeCamera) send(cameraOrbit(shot.name, targetSlot ?? "here"));
    } else if (targetSlot !== null) {
      send(cameraFollow(shot.name, targetSlot, kind === "follow" ? "behind" : "gun"));
    }
  };
  const setTarget = (slot: number) => {
    if (!shot) return;
    const { position, aim } = shot;
    if (position.kind === "follow" || position.kind === "mount") send(cameraFollow(shot.name, slot));
    else if (position.kind === "orbit" && position.center.kind === "slot") send(cameraOrbit(shot.name, slot));
    else if (aim.kind === "look_at" && aim.target.kind === "slot") send(cameraAim(shot.name, "slot", slot));
  };
  const stepTarget = (step: 1 | -1) => {
    if (order.length === 0) return;
    const index = order.findIndex((row) => row.slot === assignedSlot);
    const next = index < 0 ? (step > 0 ? 0 : order.length - 1) : (index + step + order.length) % order.length;
    setTarget(order[next].slot);
  };
  const toggleView = () => {
    if (!shot) return;
    send(view.viewingSelected ? cameraLeaveView() : cameraView(shot.name));
  };
  const commitRename = (from: string, text: string) => {
    if (renameCancelledRef.current) return;
    const checked = validateShotName(camera, from, text);
    setRenaming(null);
    if (!checked.ok) return setHint(checked.error);
    if (checked.name !== from) send(cameraRename(from, checked.name));
  };
  const confirm = (key: string, act: () => void) => {
    if (armed !== key) return setArmed(key);
    setArmed(null);
    act();
  };
  const gotoKey = (index: number, atMs: number) => {
    if (shot) gotoCameraKey(send, onSelectKey, shot.name, index, atMs);
  };
  const setKeyValue = (index: number, field: ReplayCameraKeyField, value: number) => {
    if (!shot) return;
    const next = field === "yaw" ? ((value % 360) + 360) % 360 : field === "at_ms" ? Math.min(durationMs, Math.max(0, Math.round(value))) : value;
    if (field === "at_ms") onSelectKey(next);
    send(cameraKeyValue(shot.name, index, field, next));
  };
  const addKey = () => {
    if (!shot) return;
    send(cameraKeyAdd(shot.name));
  };

  const addKeyBlocked = !editable ? "未选中镜头" : !isPath ? "只有路径镜头使用关键帧" : !freeCamera ? "先回自由视角（按自由视角的机位打关键帧）" : null;
  const selectedRow = view.selectedKey === null ? null : view.keys[view.selectedKey];
  const selectedKey = shot && view.selectedKey !== null ? shot.keys[view.selectedKey] : null;

  return <InteractiveContext.Provider value={interactive}><NeedKeyboardContext.Provider value={needKeyboard}><section className="replay-campanel-overlay" aria-label="运镜">
    <div className="replay-campanel-canvas" style={{ "--replay-scale": scale } as CSSProperties}>
      <section ref={panelRef} className="replay-campanel" data-hit-region data-passive={interactive ? undefined : true} data-raised={raised || undefined}>
        {/* 1. Shot tabs and the camera-view switch */}
        <header className="replay-campanel__tabs">
          <button type="button" className="replay-campanel__tab replay-campanel__tab--script" data-selected={scripting || undefined} disabled={view.loading}
            onClick={() => onPage("script")}>
            <span className="replay-campanel__icon replay-campanel__icon--film" aria-hidden="true" />脚本
          </button>
          <div className="replay-campanel__tab-list" onWheel={(event) => { event.currentTarget.scrollLeft += event.deltaY; }}>
            {view.tabs.map((tab) => renaming === tab.name
              ? <input key={tab.name} className="replay-campanel__rename" defaultValue={tab.name} maxLength={16} autoFocus
                onBlur={(event) => commitRename(tab.name, event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); cancelRename(); }
                }} />
              : <button key={tab.name} type="button" className="replay-campanel__tab" data-selected={(!scripting && tab.selected) || undefined} data-menu-anchor
                disabled={view.loading} title={tab.viewing ? "正在通过此镜头观看" : undefined}
                onClick={() => {
                  onPage("shot");
                  if (!tab.selected) send(cameraSelect(tab.name));
                }}
                onDoubleClick={() => startRename(tab.name)}
                onContextMenu={(event) => { event.preventDefault(); openMenu({ kind: "tab", shot: tab.name }, event.currentTarget); }}>
                {tab.viewing ? <span className="replay-campanel__icon replay-campanel__icon--video" aria-hidden="true" /> : null}
                {tab.name}
              </button>)}
          </div>
          <button type="button" className="replay-campanel__tab replay-campanel__tab--add" aria-label="新建镜头" data-menu-anchor disabled={!view.canCreate}
            onClick={(event) => openMenu({ kind: "create" }, event.currentTarget)}>＋</button>
          {scripting
            ? <button type="button" className="replay-campanel__switch-row" disabled={view.loading || (!camera.directing && script.rows.length === 0)}
              onClick={toggleDirecting} aria-pressed={camera.directing} title={script.rows.length === 0 ? "脚本是空的" : undefined}>
              按脚本播
              <Switch on={camera.directing} />
            </button>
            : <button type="button" className="replay-campanel__switch-row" disabled={!editable} onClick={toggleView}
              aria-pressed={view.viewingSelected}>
              <span className="replay-campanel__icon replay-campanel__icon--video" aria-hidden="true" />
              镜头视角
              <Switch on={view.viewingSelected} />
            </button>}
        </header>
        {scripting
          ? scriptStatus ? <div className="replay-campanel__status" role="status">{scriptStatus}</div> : null
          : view.status || hint ? <div className="replay-campanel__status" role="status">{hint ?? view.status}</div> : null}

        {scripting ? <>
          {/* The camera script: steps, the selected step, add / preview */}
          <div className="replay-campanel__section replay-campanel__section--script">
            <span>步骤 {script.rows.length} / 64</span>
            <span className="replay-campanel__spacer" />
            <button type="button" className="replay-campanel__link" disabled={view.loading || script.rows.length === 0} data-armed={armed === "script-clear" || undefined}
              onClick={() => confirm("script-clear", () => send(cameraScriptClear()))}>{armed === "script-clear" ? "确认清空？" : "清空"}</button>
          </div>
          <div className="replay-campanel__keys" role="listbox" aria-label="脚本步骤">
            {script.rows.length === 0 ? <div className="replay-campanel__keys-empty">把画面停在要切换的时刻，点「加一步」：目标取你此刻看的镜头 / 玩家 / 自由视角</div> : null}
            {script.rows.map((row) => <div key={row.atMs} role="option" aria-selected={row.index === script.selectedStep}
              className="replay-campanel__key replay-campanel__script-row" data-selected={row.index === script.selectedStep || undefined} data-current={row.current || undefined}
              onClick={() => !view.loading && gotoStep(row.atMs)}>
              <span className="replay-campanel__key-number">{row.index + 1}</span>
              <span className="replay-campanel__key-time">{row.time}</span>
              <span className="replay-campanel__script-target">{renderTarget(row.target)}</span>
              {hudSupported && camera.script[row.index]?.hud ? (
                <span className="replay-campanel__script-hud" title={`HUD：${stepHudLabel(camera.script[row.index]?.hud)}`}>{stepHudLabel(camera.script[row.index]?.hud)}</span>
              ) : null}
              {row.current ? <span className="replay-campanel__script-now" aria-label="当前步" /> : null}
              <button type="button" className="replay-campanel__more" aria-label="步骤菜单" disabled={view.loading} data-menu-anchor
                onClick={(event) => { event.stopPropagation(); onSelectStep(row.atMs); openMenu({ kind: "step-row", index: row.index }, event.currentTarget); }}>
                <span className="replay-campanel__dots" aria-hidden="true" />
              </button>
            </div>)}
          </div>
          <div className="replay-campanel__editor" data-empty={selectedStep === null || undefined}>
            {selectedStep === null ? <div className="replay-campanel__editor-empty">单击步骤跳转并编辑</div> : <>
              <div className="replay-campanel__editor-title">步骤 {selectedStep.index + 1}</div>
              <div className="replay-campanel__script-line">
                <NumberField field={{ ...STEP_TIME_FIELD, max: durationMs }} value={selectedStep.atMs} revision={camera} disabled={view.loading}
                  format={formatKeyTime} parse={parseKeyTime}
                  onCommit={(value) => {
                    const atMs = Math.min(durationMs, Math.max(0, Math.round(value)));
                    onSelectStep(atMs);
                    send(cameraScriptSetTime(selectedStep.index, atMs));
                  }} />
                <button type="button" className="replay-campanel__button replay-campanel__button--small" disabled={view.loading}
                  title="移到画面此刻（逐帧或输入时刻后对齐）"
                  onClick={() => { onSelectStep(Math.round(positionMs())); send(cameraScriptSetNow(selectedStep.index)); }}>设为此刻</button>
              </div>
              <div className="replay-campanel__field replay-campanel__script-target-field">
                <span className="replay-campanel__field-label">目标</span>
                <button type="button" className="replay-campanel__select" disabled={view.loading} data-menu-anchor
                  onClick={(event) => openMenu({ kind: "step-target", index: selectedStep.index }, event.currentTarget)}>
                  <span className="replay-campanel__script-target">{renderTarget(selectedStep.target)}</span>
                  <span className="replay-campanel__chevron" aria-hidden="true" />
                </button>
              </div>
              {hudSupported ? (
                <div className="replay-campanel__field replay-campanel__script-target-field">
                  <span className="replay-campanel__field-label">HUD</span>
                  <button type="button" className="replay-campanel__select" disabled={view.loading} data-menu-anchor
                    title="跟随脚本的人切到这一步时套用的 HUD 预设"
                    onClick={(event) => openMenu({ kind: "step-hud", index: selectedStep.index }, event.currentTarget)}>
                    <span>{stepHudLabel(camera.script[selectedStep.index]?.hud)}</span>
                    <span className="replay-campanel__chevron" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </>}
          </div>
          <footer className="replay-campanel__footer">
            <button type="button" className="replay-campanel__button replay-campanel__button--primary" disabled={view.loading || script.full}
              title={script.full ? "脚本最多 64 步" : `此刻切到：${targetText(addStepTarget)}`}
              onClick={() => { onSelectStep(Math.round(positionMs())); send(cameraScriptAdd(addStepTarget)); }}>
              <span className="replay-campanel__plus" aria-hidden="true">＋</span>加一步
            </button>
            <button type="button" className="replay-campanel__button" disabled={view.loading || script.rows.length === 0} onClick={() => send(cameraScriptPreview())}>
              <span className="replay-campanel__icon replay-campanel__icon--play" aria-hidden="true" />预览脚本
            </button>
            <span className="replay-campanel__spacer" />
          </footer>
        </> : shot === null ? <div className="replay-campanel__empty">{view.loading ? "正在读取镜头…" : view.tabs.length === 0 ? "还没有镜头：点 ＋ 新建" : "点上方标签选择镜头"}</div> : <>
          {/* 2. Shot settings */}
          <div className="replay-campanel__rows">
            <Row label="类型">
              <div className="replay-campanel__segments">
                {CAMERA_KINDS.map((kind) => {
                  const missingTarget = kind !== "path" && targetSlot === null && (kind !== "orbit" || !freeCamera);
                  return <button key={kind} type="button" className="replay-campanel__segment"
                    data-on={shot.position.kind === kind || undefined}
                    disabled={!editable || missingTarget}
                    title={missingTarget ? kind === "orbit" ? "没有录像玩家可作中心，请先回自由视角" : NO_RECORDED_PLAYER : undefined}
                    onClick={() => switchKind(kind)}>{CAMERA_KIND_LABELS[kind]}</button>;
                })}
              </div>
            </Row>
            <Row label="朝向">
              <button type="button" className="replay-campanel__select" disabled={!editable} data-menu-anchor
                onClick={(event) => openMenu({ kind: "aim" }, event.currentTarget)}>
                <span>{cameraAimLabel(shot.aim)}</span><span className="replay-campanel__chevron" aria-hidden="true" />
              </button>
            </Row>
            <Row label="目标" dim={!usesTarget}>
              <div className="replay-campanel__player" title={emptyTargetRoster ? "录像玩家列表为空" : undefined}>
                <button type="button" className="replay-campanel__step" aria-label="上一名玩家" disabled={!targetEditable}
                  onClick={() => stepTarget(-1)}><span className="replay-campanel__arrow" /></button>
                <button type="button" className="replay-campanel__player-name" disabled={!targetEditable} data-menu-anchor
                  style={nameStyle(roleOf.get(assignedSlot ?? -1) ?? null)}
                  onClick={(event) => openMenu({ kind: "player" }, event.currentTarget)}>
                  {usesTarget ? nameOf(assignedSlot) : "—"}{emptyTargetRoster ? "（录像玩家列表为空）" : null}
                </button>
                <button type="button" className="replay-campanel__step replay-campanel__step--next" aria-label="下一名玩家" disabled={!targetEditable}
                  onClick={() => stepTarget(1)}><span className="replay-campanel__arrow" /></button>
              </div>
            </Row>
            <Row label="预设" dim={following === null}>
              <div className="replay-campanel__segments">
                {(shot.position.kind === "mount" ? MOUNT_PRESETS : FOLLOW_PRESETS).map((preset) => <button key={preset} type="button"
                  className="replay-campanel__segment" disabled={!editable || targetSlot === null || following === null}
                  title={following !== null && targetSlot === null ? NO_RECORDED_PLAYER : undefined}
                  data-on={following?.preset === preset || undefined}
                  onClick={() => targetSlot !== null && send(cameraFollow(shot.name, targetSlot, preset))}>{CAMERA_PRESET_LABELS[preset]}</button>)}
              </div>
            </Row>
            {following ? <Row label="投掷物">
              <button type="button" className="replay-campanel__check" disabled={!editable} aria-pressed={following.throws}
                onClick={() => send(cameraThrows(shot.name, !following.throws))}>
                <span className="replay-campanel__box" data-on={following.throws || undefined} />跟投掷物
              </button>
              <button type="button" className="replay-campanel__select replay-campanel__select--small" data-menu-anchor
                disabled={!editable || !following.throws} onClick={(event) => openMenu({ kind: "throw-speed" }, event.currentTarget)}>
                <span>倍速 {speedLabel(following.throw_speed)}</span><span className="replay-campanel__chevron" aria-hidden="true" />
              </button>
            </Row> : null}
          </div>

          {/* 3-4. Keys and the selected key, or the shot's own parameters */}
          {isPath ? <>
            <div className="replay-campanel__section">
              <span>关键帧 {view.keys.length} / 256</span>
              <span className="replay-campanel__spacer" />
              <button type="button" className="replay-campanel__link" disabled={!editable || view.keys.length === 0} data-armed={armed === "clear" || undefined}
                onClick={() => confirm("clear", () => send(cameraKeyClear(shot.name)))}>{armed === "clear" ? "确认清空？" : "清空"}</button>
            </div>
            <div className="replay-campanel__keys" role="listbox" aria-label="关键帧">
              {view.keys.length === 0 ? <div className="replay-campanel__keys-empty">在自由视角摆好机位，点「打关键帧」</div> : null}
              {view.keys.map((row) => <div key={row.atMs} role="option" aria-selected={row.index === view.selectedKey}
                className="replay-campanel__key" data-selected={row.index === view.selectedKey || undefined}
                onClick={() => editable && gotoKey(row.index, row.atMs)}>
                <span className="replay-campanel__key-number">{row.index + 1}</span>
                <span className="replay-campanel__key-time">{row.time}</span>
                <span className="replay-campanel__tag" style={{ color: row.color }}>{CAMERA_INTERP_LABELS[row.interp]}</span>
                <span className="replay-campanel__key-flags">
                  {row.cut ? <span className="replay-campanel__flag" style={{ color: row.color }}>切入</span> : null}
                  {row.speed !== null ? <span className="replay-campanel__flag">{speedLabel(row.speed)}</span> : null}
                </span>
                <button type="button" className="replay-campanel__more" aria-label="关键帧菜单" disabled={!editable} data-menu-anchor
                  onClick={(event) => { event.stopPropagation(); onSelectKey(row.atMs); openMenu({ kind: "row", index: row.index }, event.currentTarget); }}>
                  <span className="replay-campanel__dots" aria-hidden="true" />
                </button>
              </div>)}
            </div>
            <div className="replay-campanel__editor" data-empty={selectedKey === null || undefined}>
              {selectedKey === null || selectedRow === null ? <div className="replay-campanel__editor-empty">单击关键帧跳转并编辑</div> : <>
                <div className="replay-campanel__editor-title">关键帧 {selectedRow.index + 1}</div>
                <div className="replay-campanel__fields">
                  {KEY_FIELDS.map((field) => <NumberField key={field.field} field={field.field === "at_ms" ? { ...field, max: durationMs } : field}
                    value={field.field === "at_ms" ? selectedKey.at_ms : selectedKey[field.field]} revision={camera} disabled={!editable}
                    format={field.field === "at_ms" ? formatKeyTime : undefined} parse={field.field === "at_ms" ? parseKeyTime : undefined}
                    onCommit={(value) => setKeyValue(selectedRow.index, field.field, value)} />)}
                </div>
                <div className="replay-campanel__key-options">
                  <div className="replay-campanel__segments replay-campanel__segments--interp">
                    {INTERPS.map((interp) => <button key={interp} type="button" className="replay-campanel__segment" disabled={!editable}
                      data-on={selectedKey.interp === interp || undefined}
                      onClick={() => selectedKey.interp !== interp && send(cameraKeyInterp(shot.name, selectedRow.index, interp))}>{CAMERA_INTERP_LABELS[interp]}</button>)}
                  </div>
                  <button type="button" className="replay-campanel__check" disabled={!editable} aria-pressed={selectedKey.cut}
                    onClick={() => send(cameraKeyCut(shot.name, selectedRow.index, !selectedKey.cut))}>
                    <span className="replay-campanel__box" data-on={selectedKey.cut || undefined} />切入
                  </button>
                  <button type="button" className="replay-campanel__select replay-campanel__select--small" disabled={!editable} data-menu-anchor
                    onClick={(event) => openMenu({ kind: "key-speed", index: selectedRow.index }, event.currentTarget)}>
                    <span>倍速 {speedLabel(selectedKey.speed)}</span><span className="replay-campanel__chevron" aria-hidden="true" />
                  </button>
                </div>
              </>}
            </div>
          </> : <ShotParameters key={`${camera.match_id}:${shot.name}:${shot.position.kind}`} shot={shot} editable={editable} revision={camera} onCommand={send} />}

          {/* 5. Footer */}
          <footer className="replay-campanel__footer">
            <button type="button" className="replay-campanel__button replay-campanel__button--primary" disabled={addKeyBlocked !== null}
              title={addKeyBlocked ?? undefined} onClick={addKey}>
              <span className="replay-campanel__icon replay-campanel__icon--key" aria-hidden="true" />打关键帧
            </button>
            <button type="button" className="replay-campanel__button" disabled={!editable} onClick={() => send(cameraPreview(shot.name))}>
              <span className="replay-campanel__icon replay-campanel__icon--play" aria-hidden="true" />预览
            </button>
            <span className="replay-campanel__spacer" />
            <button type="button" className="replay-campanel__switch-row" disabled={view.loading} aria-pressed={view.pathDisplay}
              onClick={() => send(cameraPathDisplay(!view.pathDisplay))}>
              显示轨迹<Switch on={view.pathDisplay} />
            </button>
          </footer>
        </>}

        {menu ? <div className="replay-campanel-menu" data-hit-region style={{ left: menu.left, top: menu.top, bottom: menu.bottom }}>
          {renderMenu(menu.menu)}
        </div> : null}
      </section>
    </div>
  </section></NeedKeyboardContext.Provider></InteractiveContext.Provider>;

  function renderMenu(open: Menu): ReactNode {
    const entry = (label: string, act: () => void, options: { disabled?: boolean; on?: boolean; title?: string; style?: CSSProperties; key?: string } = {}) =>
      <button key={options.key ?? label} type="button" className="replay-campanel-menu__entry" disabled={options.disabled} data-on={options.on || undefined}
        title={options.title} style={options.style} onClick={act}>{label}</button>;
    switch (open.kind) {
      case "create":
        return (["path", "follow", "orbit"] as const).map((kind) => entry(`${CAMERA_KIND_LABELS[kind]}镜头`, () => send(cameraCreate(kind))));
      case "tab":
        return [
          entry("重命名", () => { setMenu(null); startRename(open.shot); }),
          entry(armed === `delete:${open.shot}` ? "确认删除？" : "删除", () => confirm(`delete:${open.shot}`, () => send(cameraDelete(open.shot)))),
        ];
      case "aim": {
        if (!shot) return null;
        const current = cameraAimValue(shot.aim);
        return cameraAimOptions(shot).map((choice: CameraAimChoice) => entry(CAMERA_AIM_LABELS[choice], () => {
          const slot = choice === "slot" ? targetSlot : null;
          send(cameraAim(shot.name, choice, slot));
        }, {
          on: choice === current,
          disabled: (FREE_CAMERA_AIMS.has(choice) && !freeCamera) || (choice === "slot" && targetSlot === null),
          title: FREE_CAMERA_AIMS.has(choice) && !freeCamera ? "需要自由视角" : undefined,
        }));
      }
      case "player":
        return order.map((row) => entry(row.name, () => setTarget(row.slot), {
          key: String(row.slot), on: row.slot === assignedSlot, style: nameStyle(roleOf.get(row.slot) ?? null),
        }));
      case "row":
        if (!shot) return null;
        return [
          entry("改成此刻机位", () => send(cameraKeySetHere(shot.name, open.index)), { disabled: !freeCamera, title: freeCamera ? undefined : "需要自由视角" }),
          entry("改成此刻时间", () => send(cameraKeySetNow(shot.name, open.index))),
          entry("复制到此刻", () => send(cameraKeyCopy(shot.name, open.index))),
          entry(shot.keys[open.index]?.cut ? "取消切入" : "切入", () => send(cameraKeyCut(shot.name, open.index, !shot.keys[open.index]?.cut))),
          entry("删除", () => send(cameraKeyDelete(shot.name, open.index))),
        ];
      case "key-speed": {
        if (!shot) return null;
        const current = shot.keys[open.index]?.speed ?? null;
        return [null, ...CAMERA_SPEEDS].map((speed) => entry(speedLabel(speed), () => send(cameraKeySpeed(shot.name, open.index, speed)),
          { key: String(speed), on: speed === current }));
      }
      case "step-row": {
        const step = camera.script[open.index];
        if (!step) return null;
        return [
          entry("设为此刻", () => { onSelectStep(Math.round(positionMs())); send(cameraScriptSetNow(open.index)); }),
          entry("删除", () => { onSelectStep(null); send(cameraScriptDelete(open.index)); }),
        ];
      }
      case "step-target": {
        const index = open.index;
        const current = index === null ? null : camera.script[index]?.target ?? null;
        const choose = (target: ReplayCameraScriptTarget) => index !== null && send(cameraScriptSetTarget(index, target));
        const option = (target: ReplayCameraScriptTarget, label: string, style?: CSSProperties) =>
          entry(label, () => choose(target), { key: scriptTargetKey(target), on: current !== null && sameScriptTarget(current, target), style });
        return [
          <div key="shots" className="replay-campanel-menu__title">镜头</div>,
          ...camera.shots.map((candidate) => option({ kind: "shot", shot: candidate.name }, candidate.name)),
          <div key="sep-1" className="replay-campanel-menu__separator" />,
          <div key="players" className="replay-campanel-menu__title">第一视角</div>,
          ...order.map((row) => option({ kind: "player", slot: row.slot }, row.name, nameStyle(roleOf.get(row.slot) ?? null))),
          <div key="sep-2" className="replay-campanel-menu__separator" />,
          option({ kind: "free" }, "自由视角"),
        ];
      }
      case "step-hud": {
        const current = camera.script[open.index]?.hud ?? null;
        return [null, ...REPLAY_HUD_PRESETS].map((preset) => entry(stepHudLabel(preset ?? undefined), () => send(cameraScriptSetHud(open.index, preset)),
          { key: preset ?? "keep", on: preset === current }));
      }
      case "throw-speed": {
        if (!shot || !following) return null;
        const current = following.throw_speed;
        return [0, ...CAMERA_SPEEDS].map((speed) => entry(speedLabel(speed), () => send(cameraThrows(shot.name, true, speed)),
          { key: String(speed), on: speed === current }));
      }
    }
  }
});

function nameStyle(role: Role | null): CSSProperties | undefined {
  return role ? { color: ROLE_COLORS[role] } : undefined;
}

function Row({ label, dim, children }: { label: string; dim?: boolean; children: ReactNode }) {
  return <div className="replay-campanel__row" data-dim={dim || undefined}>
    <span className="replay-campanel__label">{label}</span>
    {children}
  </div>;
}

function Switch({ on }: { on: boolean }) {
  return <span className="replay-campanel__switch" data-on={on || undefined} aria-hidden="true"><span /></span>;
}

/** Follow / mount offsets (and the heading pitch), or the orbit's numbers. */
function ShotParameters({ shot, editable, revision, onCommand }: { shot: ReplayCameraShot; editable: boolean; revision: unknown; onCommand(command: ReplayCommand): void }) {
  const { position, aim } = shot;
  if (position.kind === "follow" || position.kind === "mount") {
    const offsets = (patch: Partial<Record<"back" | "up" | "side", number>>) => {
      const next = { back: position.back, up: position.up, side: position.side, ...patch };
      onCommand(cameraFollowOffsets(shot.name, position.slot, next.back, next.up, next.side));
    };
    return <div className="replay-campanel__editor">
      <div className="replay-campanel__editor-title">{CAMERA_KIND_LABELS[position.kind]}偏移</div>
      <div className="replay-campanel__fields">
        <NumberField field={{ ...OFFSET_FIELD, label: "后" }} value={position.back} revision={revision} disabled={!editable} onCommit={(back) => offsets({ back })} />
        <NumberField field={{ ...OFFSET_FIELD, label: "上" }} value={position.up} revision={revision} disabled={!editable} onCommit={(up) => offsets({ up })} />
        <NumberField field={{ ...OFFSET_FIELD, label: "侧" }} value={position.side} revision={revision} disabled={!editable} onCommit={(side) => offsets({ side })} />
        {aim.kind === "target_heading" ? <NumberField field={PITCH_FIELD} value={aim.pitch} revision={revision} disabled={!editable}
          onCommit={(pitch) => onCommand(cameraAim(shot.name, "heading", null, pitch))} /> : null}
        <ReadOnly label="平滑" value={`${position.tau.toFixed(2)} s`} />
      </div>
    </div>;
  }
  if (position.kind === "orbit") {
    const { center } = position;
    return <div className="replay-campanel__editor">
      <div className="replay-campanel__editor-title">环绕{center.kind === "slot" ? "" : center.kind === "point" ? "（中心为固定点）" : "（中心为物体）"}</div>
      <div className="replay-campanel__fields">
        <NumberField field={ORBIT_FIELDS.radius} value={position.radius} revision={revision} disabled={!editable}
          onCommit={(radius) => onCommand(cameraSetOrbit(shot.name, { radius }))} />
        <NumberField field={ORBIT_FIELDS.period} value={position.period} revision={revision} disabled={!editable} clamp={clampOrbitPeriod}
          onCommit={(period) => onCommand(cameraSetOrbit(shot.name, { period }))} />
        <NumberField field={ORBIT_FIELDS.height} value={position.height} revision={revision} disabled={!editable}
          onCommit={(height) => onCommand(cameraSetOrbit(shot.name, { height }))} />
        <ReadOnly label="起点" value={formatKeyTime(position.t0_ms)} />
      </div>
    </div>;
  }
  return null;
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return <div className="replay-campanel__field" data-readonly>
    <span className="replay-campanel__field-label">{label}</span>
    <span className="replay-campanel__field-value">{value}</span>
  </div>;
}

/**
 * A number the user drags left / right (`field.step` per design pixel) or clicks to type. Dragging only changes what
 * is shown; release sends one command. The committed value stays shown until the next replay.camera (`revision`) or
 * DRAFT_HOLD_MS, so it does not flick back while the command is on its way.
 */
function NumberField({ field, value, revision, disabled, format, parse, clamp, onCommit }: {
  field: CameraNumberField; value: number; revision: unknown; disabled?: boolean;
  format?(value: number): string; parse?(text: string): number | null; clamp?(value: number): number; onCommit(value: number): void;
}) {
  const scale = useOverlayScale();
  const interactive = useContext(InteractiveContext);
  const needKeyboard = useContext(NeedKeyboardContext);
  const [draft, setDraft] = useState<number | null>(null);
  const [dragPreview, setDragPreview] = useState<number | null>(null);
  const [typingFrom, setTypingFrom] = useState<number | null>(null);
  const drag = useRef<{ x: number; start: number; moved: boolean; pointer: number } | null>(null);
  const typingCancelledRef = useRef(false);
  // Losing control or editability cancels the active edit.
  useEffect(() => {
    if (interactive && !disabled) return;
    if (drag.current !== null) {
      drag.current = null;
      setDragPreview(null);
    }
    if (typingFrom !== null) {
      typingCancelledRef.current = true;
      setTypingFrom(null);
    }
  }, [disabled, interactive, typingFrom]);
  const fit = useCallback((raw: number) => clamp ? clamp(raw) : clampField(field, raw), [clamp, field]);
  const show = (number: number) => format ? format(number) : `${number.toFixed(field.digits)}${field.unit ?? ""}`;
  useEffect(() => setDraft(null), [revision, value]);
  useEffect(() => {
    if (draft === null) return undefined;
    const timer = window.setTimeout(() => setDraft(null), DRAFT_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const commit = (next: number, start: number) => {
    const fitted = fit(next);
    if (Math.abs(fitted - start) < 10 ** -(field.digits + 1)) return;
    setDraft(fitted);
    onCommit(fitted);
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (disabled || !interactive || event.button !== 0 || drag.current !== null) return;
    // Capture keeps the drag past the field's edge; a pointer that is already gone (released mid-frame) cannot be captured.
    if (event.currentTarget.isConnected) {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* not an active pointer: the drag still works inside the field */ }
    }
    drag.current = { x: event.clientX, start: draft ?? value, moved: false, pointer: event.pointerId };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = drag.current;
    if (!state || state.pointer !== event.pointerId) return;
    const dx = (event.clientX - state.x) / scale;
    if (!state.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    state.moved = true;
    setDragPreview(fit(state.start + Math.round(dx) * field.step));
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const state = drag.current;
    if (!state || state.pointer !== event.pointerId) return;
    drag.current = null;
    setDragPreview(null);
    if (disabled || !interactive) return;
    const dx = (event.clientX - state.x) / scale;
    if (!state.moved && Math.abs(dx) < DRAG_THRESHOLD) {
      typingCancelledRef.current = false;
      needKeyboard();
      return setTypingFrom(state.start);
    }
    commit(state.start + Math.round(dx) * field.step, state.start);
  };
  const onPointerCancel = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    setDragPreview(null);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      event.currentTarget.dataset.cancelled = "1";
      event.currentTarget.blur();
    }
  };
  const shown = dragPreview ?? draft ?? value;
  return <div className="replay-campanel__field" data-disabled={disabled || undefined}>
    <span className="replay-campanel__field-label">{field.label}</span>
    {typingFrom !== null ? <input className="replay-campanel__field-input" autoFocus defaultValue={format ? format(typingFrom) : typingFrom.toFixed(field.digits)}
      onFocus={(event) => event.currentTarget.select()} onKeyDown={onKeyDown}
      onBlur={(event) => {
        setTypingFrom(null);
        if (disabled || !interactive || event.currentTarget.dataset.cancelled || typingCancelledRef.current) return;
        const text = event.currentTarget.value;
        const parsed = parse ? parse(text) : Number(text.replace(/[°ms\s]/g, ""));
        if (parsed !== null && Number.isFinite(parsed) && text.trim() !== "") commit(parsed, typingFrom);
      }} />
      : <span className="replay-campanel__field-value" data-dragging={dragPreview !== null || draft !== null || undefined}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel} onLostPointerCapture={onPointerCancel}>{show(shown)}</span>}
  </div>;
}
