import {
  advanceReplayPosition,
  endsMatch,
  isReplayJump,
  type CommandResult,
  type ConnectionStatus,
  type ReplayCamera,
  type ReplayCatalog,
  type ReplayCommand,
  type ReplayControlCommand,
  type ReplayDemo,
  type ReplayHudSettings,
  type ReplayState,
  type ReplayTimeline,
  type Role,
  type SlgoEvent,
  type TeamId,
} from "../../contracts/index.ts";
import type { RoundHudViewModel } from "../hud/model.ts";

/** The events replayReducer reads; App dispatches no others to it (each dispatch re-renders App). */
export const REPLAY_EVENT_TYPES: ReadonlySet<SlgoEvent["type"]> = new Set<SlgoEvent["type"]>([
  "sidecar.baseline", "replay.state", "replay.catalog", "replay.camera", "replay.hud", "command.result",
]);

/** A replay command without a result after this long is dropped with a notice (the sidecar answers within 5 s). */
export const REPLAY_COMMAND_TIMEOUT_MS = 8_000;
/** How long a failure notice stays in the console status line. */
export const REPLAY_NOTICE_MS = 6_000;

export type ReplayTestFilter = "all" | "only" | "exclude";
/** The catalog panel's filters as typed; `since` / `until` are local dates (`YYYY-MM-DD`) or "". */
export type ReplayCatalogFilters = {
  serverId: string;
  player: string;
  test: ReplayTestFilter;
  pinnedOnly: boolean;
  since: string;
  until: string;
};
export const EMPTY_CATALOG_FILTERS: ReplayCatalogFilters = { serverId: "", player: "", test: "all", pinnedOnly: false, since: "", until: "" };

export type PendingReplayCommand = {
  kind: ReplayCommand["kind"];
  /** Chinese label for the status line ("播放", "加载录像"...). */
  label: string;
  sentAtMs: number;
  /** The pov slot (`command.replay.pov`), the match id (load / pin / unpin), else null: the buttons' busy state. */
  target: number | string | null;
};

export type ReplayCurrent = { state: ReplayState; receivedAtMs: number };

export type ReplayFeatureState = {
  connectionStatus: ConnectionStatus;
  /** The latest `replay.state` of this connection and its local receive time (wall clock); null = not in replay mode. */
  current: ReplayCurrent | null;
  /** The latest `replay.camera` of this connection (the camera panel reads it); null before the first. */
  camera: ReplayCamera | null;
  /** The latest `replay.hud` of this connection; null before the first (an older plugin sends none: defaults apply). */
  hud: ReplayHudSettings | null;
  /**
   * HUD settings the menu changed and the plugin has not answered yet: shown at once (optimistic), dropped when every
   * such command is answered (a rejection reverts to `hud`).
   */
  pendingHud: { settings: ReplayHudSettings; ids: readonly string[] } | null;
  catalog: {
    /** The catalog command whose page is awaited or shown; pages of older queries are dropped. */
    commandId: string | null;
    page: ReplayCatalog | null;
    /** Why the latest catalog command was refused (sidecar or plugin text), else null. */
    rejected: string | null;
    filters: ReplayCatalogFilters;
    /** Bumped when a pin or unpin was accepted: the shown page is out of date (the protocol says to query again). */
    revision: number;
  };
  pending: Readonly<Record<string, PendingReplayCommand>>;
  /** The latest failure for the status line (wall clock). */
  notice: { text: string; atMs: number } | null;
  /** A seek sent and not yet answered by a new `replay.state`: the playhead shows this instead of jumping back. */
  pendingSeekMs: number | null;
  /**
   * Play / pause / speed / step sent and not yet shown by a `replay.state`: the bar shows this playback at once (CS2
   * `SetPlaybackSpeedStop` changes the slider, the label and the play button before the demo does).
   */
  pendingPlayback: PendingPlayback | null;
};

export type PendingPlayback = {
  playing: boolean;
  speed: number;
  /** The position at `atMs` (wall clock) the optimistic playback advances from. */
  fromMs: number;
  atMs: number;
  /** The commands still waiting for their result. */
  ids: readonly string[];
  /** Every command was accepted: the next `replay.state` shows the outcome and ends the optimistic playback. */
  settled: boolean;
};

export const initialReplayState: ReplayFeatureState = {
  connectionStatus: "signed-out",
  current: null,
  camera: null,
  hud: null,
  pendingHud: null,
  catalog: { commandId: null, page: null, rejected: null, filters: EMPTY_CATALOG_FILTERS, revision: 0 },
  pending: {},
  notice: null,
  pendingSeekMs: null,
  pendingPlayback: null,
};

export type ReplayAction =
  | { type: "connection"; status: ConnectionStatus }
  | { type: "event"; event: SlgoEvent; receivedAtMs: number }
  /**
   * A command about to be sent; `seekMs` is the position a seek aims at (the playhead shows it until answered);
   * `hud` the HUD settings a `command.replay.hud` leads to (shown until answered).
   */
  | { type: "command"; command: ReplayCommand; label: string; sentAtMs: number; seekMs?: number | null; hud?: ReplayHudSettings | null }
  /** The send itself failed (no session): resolves the pending command locally. */
  | { type: "send-failed"; commandId: string; reason: string; atMs: number }
  | { type: "tick"; nowMs: number }
  | { type: "filters"; filters: ReplayCatalogFilters }
  /** A local notice for the status line (a command SLUI held back). */
  | { type: "notice"; text: string; atMs: number };

const without = <T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> => {
  const next = { ...record };
  delete next[key];
  return next;
};

/** Status-line text for a refused or failed command; `unsupported` is the sidecar's answer on a match server. */
/** The status line when a command is over the budget (SLUI's own, or the sidecar's `rate-limited`). */
export const REPLAY_TOO_FAST_TEXT = "操作过于频繁，请稍候";

export function replayFailureText(label: string, status: CommandResult["status"], reason: string | undefined): string {
  if (reason === "unsupported") return "当前服务器不支持回放";
  if (reason === "rate-limited") return REPLAY_TOO_FAST_TEXT;
  if (status === "failed") return `${label}未送达${reason ? `：${reason}` : ""}`;
  return `${label}被拒绝${reason ? `：${reason}` : ""}`;
}

function commandTarget(command: ReplayCommand): PendingReplayCommand["target"] {
  switch (command.kind) {
    case "command.replay.pov": return command.slot;
    case "command.replay.load":
    case "command.replay.pin":
    case "command.replay.unpin": return command.match_id;
    default: return null;
  }
}

function resolve(state: ReplayFeatureState, result: CommandResult, atMs: number): ReplayFeatureState {
  const pending = state.pending[result.command_id];
  if (!pending) return state;
  const next: ReplayFeatureState = { ...state, pending: without(state.pending, result.command_id) };
  const ok = result.status === "accepted" || result.status === "duplicate";
  if (pending.kind === "command.replay.control" && !ok) next.pendingSeekMs = null;
  const hud = state.pendingHud;
  if (hud?.ids.includes(result.command_id)) {
    const ids = hud.ids.filter((id) => id !== result.command_id);
    next.pendingHud = !ok || ids.length === 0 ? null : { ...hud, ids };
  }
  const playback = state.pendingPlayback;
  if (playback?.ids.includes(result.command_id)) {
    const ids = playback.ids.filter((id) => id !== result.command_id);
    if (!ok) next.pendingPlayback = null;
    else if (ids.length > 0) next.pendingPlayback = { ...playback, ids };
    else next.pendingPlayback = showsPlayback(state.current?.state.playback ?? null, playback) ? null : { ...playback, ids, settled: true };
  }
  if (pending.kind === "command.replay.catalog" && result.command_id === state.catalog.commandId) {
    next.catalog = ok ? state.catalog : { ...state.catalog, commandId: null, rejected: replayFailureText(pending.label, result.status, result.reason) };
  }
  if (ok && (pending.kind === "command.replay.pin" || pending.kind === "command.replay.unpin")) {
    next.catalog = { ...next.catalog, revision: next.catalog.revision + 1 };
  }
  if (!ok) next.notice = { text: replayFailureText(pending.label, result.status, result.reason), atMs };
  return next;
}

export function replayReducer(state: ReplayFeatureState, action: ReplayAction): ReplayFeatureState {
  switch (action.type) {
    case "connection":
      if (state.connectionStatus === action.status) return state;
      // The session's match is over: no replay server any more. A lost connection keeps the state until the next
      // baseline decides (a reconnect replays the cached replay.state first).
      if (endsMatch(action.status)) return { ...initialReplayState, connectionStatus: action.status, catalog: { ...initialReplayState.catalog, filters: state.catalog.filters } };
      return { ...state, connectionStatus: action.status };
    case "filters":
      return { ...state, catalog: { ...state.catalog, filters: action.filters } };
    case "notice":
      return { ...state, notice: { text: action.text, atMs: action.atMs } };
    case "command": {
      const { command, label, sentAtMs } = action;
      const next: ReplayFeatureState = {
        ...state,
        pending: { ...state.pending, [command.command_id]: { kind: command.kind, label, sentAtMs, target: commandTarget(command) } },
      };
      if (command.kind === "command.replay.catalog") next.catalog = { ...state.catalog, commandId: command.command_id, rejected: null };
      if (action.seekMs != null) next.pendingSeekMs = action.seekMs;
      if (command.kind === "command.replay.control") next.pendingPlayback = optimisticPlayback(state, command, sentAtMs, action.seekMs ?? null);
      if (command.kind === "command.replay.hud" && action.hud) {
        next.pendingHud = { settings: action.hud, ids: [...(state.pendingHud?.ids ?? []), command.command_id] };
      }
      return next;
    }
    case "send-failed":
      return resolve(state, { command_id: action.commandId, command_kind: state.pending[action.commandId]?.kind ?? "command.replay.control", status: "failed", reason: action.reason }, action.atMs);
    case "tick": {
      const expired = Object.entries(state.pending).filter(([, pending]) => action.nowMs - pending.sentAtMs >= REPLAY_COMMAND_TIMEOUT_MS);
      const noticeOver = state.notice !== null && action.nowMs - state.notice.atMs >= REPLAY_NOTICE_MS;
      if (expired.length === 0 && !noticeOver) return state;
      let next: ReplayFeatureState = noticeOver ? { ...state, notice: null } : state;
      for (const [id, pending] of expired) {
        next = { ...next, pending: without(next.pending, id), notice: { text: `${pending.label}：命令无响应`, atMs: action.nowMs } };
        if (pending.kind === "command.replay.control") next.pendingSeekMs = null;
        if (next.pendingPlayback?.ids.includes(id)) next.pendingPlayback = null;
        if (next.pendingHud?.ids.includes(id)) next.pendingHud = null;
        if (id === next.catalog.commandId && next.catalog.page?.command_id !== id) {
          next.catalog = { ...next.catalog, commandId: null, rejected: "录像列表：命令无响应" };
        }
      }
      return next;
    }
    case "event": {
      const { event, receivedAtMs } = action;
      switch (event.type) {
        // Every connection starts outside replay mode; the sidecar replays replay.state right after the baseline.
        case "sidecar.baseline":
          return { ...state, current: null, camera: null, hud: null, pendingHud: null, pending: {}, pendingSeekMs: null, pendingPlayback: null, notice: null, catalog: { ...state.catalog, commandId: null, page: null, rejected: null } };
        case "replay.state": {
          // Still waiting for a result: keep the optimistic playback, from the position this state reports.
          const playback = state.pendingPlayback;
          const pendingPlayback = playback === null || playback.settled || event.payload.playback === null ? null
            : { ...playback, fromMs: event.payload.playback.position_ms, atMs: receivedAtMs };
          return { ...state, current: { state: event.payload, receivedAtMs }, pendingSeekMs: null, pendingPlayback };
        }
        case "replay.catalog":
          // Only the page of the latest query; it may come before or after the command's result.
          if (event.payload.command_id !== state.catalog.commandId) return state;
          return { ...state, catalog: { ...state.catalog, page: event.payload, rejected: null } };
        case "replay.camera":
          return { ...state, camera: event.payload };
        case "replay.hud":
          return { ...state, hud: event.payload };
        case "command.result":
          return resolve(state, event.payload, receivedAtMs);
        default:
          return state;
      }
    }
  }
}

const SPEED_EPSILON = 1e-6;
/** Whether the server's playback is what the optimistic one shows. */
function showsPlayback(server: ReplayState["playback"], optimistic: Pick<PendingPlayback, "playing" | "speed">): boolean {
  if (server === null) return false;
  return server.playing === optimistic.playing && Math.abs(server.speed - optimistic.speed) < SPEED_EPSILON;
}

/** The playback a control command will lead to, from the one shown when it is sent (a jump only moves its anchor). */
function optimisticPlayback(state: ReplayFeatureState, command: ReplayControlCommand, sentAtMs: number, seekMs: number | null): PendingPlayback | null {
  const previous = state.pendingPlayback;
  const shown = replayPositionAt(state, sentAtMs);
  if (shown === null) return previous;
  let playing = shown.playing;
  let speed = shown.speed;
  switch (command.action) {
    case "play": playing = true; break;
    case "pause":
    case "step": playing = false; break;
    case "toggle": playing = !shown.playing; break;
    case "speed": speed = command.speed; break;
    case "seek":
    case "round":
      return previous === null ? null : { ...previous, fromMs: seekMs ?? shown.positionMs, atMs: sentAtMs };
  }
  return { playing, speed, fromMs: shown.positionMs, atMs: sentAtMs, ids: [...(previous?.ids ?? []), command.command_id], settled: false };
}

/** The playback the bar shows: the optimistic one while its commands are on their way, else the server's. */
export function replayPlaybackOf(state: ReplayFeatureState): { playing: boolean; speed: number } | null {
  const server = state.current?.state.playback ?? null;
  if (server === null) return null;
  const optimistic = state.pendingPlayback;
  return optimistic ? { playing: optimistic.playing, speed: optimistic.speed } : { playing: server.playing, speed: server.speed };
}

/** Whether a replay command still waits for its result (the reducer then needs the clock for timeouts). */
export function hasTimedReplayState(state: ReplayFeatureState): boolean {
  return state.notice !== null || Object.keys(state.pending).length > 0;
}

/**
 * A replayed chat line's recording age at its publish (README "Replay HUD"): the envelope `sent_at` minus the payload
 * `sent_at`, both on the plugin's clock; 0 for anything else or unparseable times.
 */
export function replayLineAgeMs(event: SlgoEvent): number {
  if (event.type !== "chat.message" && event.type !== "chat.notice") return 0;
  const age = Date.parse(event.sent_at ?? "") - Date.parse(event.payload.sent_at);
  return Number.isFinite(age) ? Math.max(0, age) : 0;
}

/** R18's one switch: the overlay is in replay mode exactly while this connection has received a `replay.state`. */
export function selectReplayMode(state: ReplayFeatureState): boolean {
  return state.current !== null;
}

/** What the demo bar shows. Entering replay mode shows the minimal bar. */
export type ReplayBarDisplay = "minimal" | "full" | "hidden";

/**
 * The demo bar's two independent switches (task 12-03-replay-input-control): what it shows, and whether the mouse and
 * keyboard are SLUI's (`control`). Control implies the full bar: taking it shows the full bar, and the display key
 * leaving the full bar releases it, so nothing unseen holds the mouse. Releasing it never changes the display.
 */
export type ReplayBarState = { display: ReplayBarDisplay; control: boolean };

export const INITIAL_REPLAY_BAR: ReplayBarState = { display: "minimal", control: false };

export type ReplayBarInput =
  /** The display key: minimal -> full -> hidden -> minimal. */
  | { type: "display-key" }
  /** The control key. `canTake`: the game holds the foreground and the session is live (the overlay keys' rule). */
  | { type: "control-key"; canTake: boolean }
  /**
   * Control taken without its key: a text field opened with the mouse while the game shows its cursor (task
   * 12-04-replay-direct-click). Like the key's take, never a release.
   */
  | { type: "take"; reason: string }
  /** Control ends without a key of its own: Escape, the foreground lost, input blocked, the session not live. */
  | { type: "release"; reason: string }
  /** Replay mode left: back to the initial state. */
  | { type: "reset" }
  /** The replay HUD settings hid the bar (task 12-04-replay-hud-visibility): hidden once; the display key brings it back. */
  | { type: "hide"; reason: string };

const NEXT_DISPLAY: Readonly<Record<ReplayBarDisplay, ReplayBarDisplay>> = { minimal: "full", full: "hidden", hidden: "minimal" };

/** The demo bar's next state and the diagnostics line for it (null: nothing changed worth logging). */
export function replayBarStep(state: ReplayBarState, input: ReplayBarInput): { state: ReplayBarState; log: string | null } {
  switch (input.type) {
    case "display-key": {
      const display = NEXT_DISPLAY[state.display];
      const control = state.control && display === "full";
      return { state: { display, control }, log: `replay bar ${display}${state.control && !control ? "; replay control released: display hidden" : ""}` };
    }
    case "control-key":
      if (state.control) return { state: { ...state, control: false }, log: "replay control released: control key" };
      if (!input.canTake) return { state, log: null };
      return { state: { display: "full", control: true }, log: `replay control taken${state.display === "full" ? "" : " (bar full)"}` };
    case "take":
      return state.control ? { state, log: null } : { state: { display: "full", control: true }, log: `replay control taken: ${input.reason}` };
    case "release":
      return state.control ? { state: { ...state, control: false }, log: `replay control released: ${input.reason}` } : { state, log: null };
    case "reset":
      return { state: INITIAL_REPLAY_BAR, log: null };
    case "hide":
      return state.display === "hidden" ? { state, log: null } : { state: { display: "hidden", control: false }, log: `replay bar hidden: ${input.reason}` };
  }
}

/**
 * What a new `replay.state` means for the rest of the HUD, against the previous one of this connection:
 * - `hudReset`: the recording changed (another one, or unloaded). A v1.0 recording sends only world payloads, so the
 *   previous recording's match.snapshot / scoreboard / killfeed / round.result must go (design §11.6).
 * - `jump`: the position is not what the replay clock explains (`isReplayJump`): the chat area is cleared and the plugin
 *   republishes the lines still visible there (README "Replay HUD").
 */
export function replayTransition(previous: ReplayCurrent | null, next: ReplayState, receivedAtMs: number): { hudReset: boolean; jump: boolean } {
  if (previous === null) return { hudReset: false, jump: false };
  const before = previous.state.demo;
  const hudReset = before !== null && (next.demo === null || next.demo.match_id !== before.match_id);
  return { hudReset, jump: isReplayJump(previous.state, Math.max(0, receivedAtMs - previous.receivedAtMs), next) };
}

export type ReplayPosition = {
  positionMs: number;
  durationMs: number;
  playing: boolean;
  speed: number;
  /** At the end: the play button restarts from 0. */
  atEnd: boolean;
};

/**
 * The playback position at `nowMs` (wall clock), interpolated from the receive time; an optimistic playback advances
 * from its own anchor; a pending seek wins.
 */
export function replayPositionAt(state: ReplayFeatureState, nowMs: number): ReplayPosition | null {
  const current = state.current;
  if (current === null || current.state.demo === null || current.state.playback === null) return null;
  const { demo } = current.state;
  const optimistic = state.pendingPlayback;
  const advanced = optimistic
    ? advanceReplayPosition({ position_ms: optimistic.fromMs, playing: optimistic.playing, speed: optimistic.speed }, demo.timeline.skips, demo.duration_ms, nowMs - optimistic.atMs)
    : advanceReplayPosition(current.state.playback, demo.timeline.skips, demo.duration_ms, nowMs - current.receivedAtMs);
  const positionMs = state.pendingSeekMs !== null ? Math.min(demo.duration_ms, Math.max(0, state.pendingSeekMs)) : advanced.position_ms;
  return {
    positionMs,
    durationMs: demo.duration_ms,
    playing: advanced.playing,
    speed: optimistic?.speed ?? current.state.playback.speed,
    atEnd: !advanced.playing && positionMs >= demo.duration_ms,
  };
}

/** The recorded round at a position (CS2 TicksToRound): the last round mark at or before it; null before any (warmup). */
export function currentRoundAt(timeline: Pick<ReplayTimeline, "rounds">, positionMs: number): number | null {
  let round: number | null = null;
  for (const mark of timeline.rounds) {
    if (mark.at_ms > positionMs) break;
    round = mark.round;
  }
  return round;
}

/** Whether a position lies in the recorded warmup (before the first round mark). */
export function inWarmupAt(timeline: Pick<ReplayTimeline, "warmup" | "rounds">, positionMs: number): boolean {
  const warmup = timeline.warmup;
  if (warmup === null || positionMs < warmup.start_ms) return false;
  const end = warmup.end_ms ?? timeline.rounds[0]?.at_ms ?? Number.POSITIVE_INFINITY;
  return positionMs < end;
}

/** A span of the timeline as fractions of the duration (0-1). */
export type TimelineSpan = { start: number; end: number };
export type TimelineGeometry = {
  warmup: TimelineSpan | null;
  /** One band per recorded round, from its first mark to the next round's (CS2 alternates the shading). */
  rounds: (TimelineSpan & { round: number; odd: boolean; atMs: number })[];
  /** `team`: the killer's match team (from `slotTeams`), null for a death without a killer or an unknown side. */
  kills: { at: number; atMs: number; killerSlot: number | null; victimSlot: number; team: TeamId | null }[];
  generators: { at: number; atMs: number; label: string | null; state: "activated" | "completed" }[];
  pauses: TimelineSpan[];
  skips: TimelineSpan[];
};

/** The timeline's marks as fractions of the duration; the component only multiplies by its width. */
export function timelineGeometry(demo: Pick<ReplayDemo, "duration_ms" | "timeline">, slotTeams: ReadonlyMap<number, TeamId> = new Map()): TimelineGeometry {
  const duration = Math.max(1, demo.duration_ms);
  const at = (ms: number) => Math.min(1, Math.max(0, ms / duration));
  const { timeline } = demo;
  const firstRoundMs = timeline.rounds[0]?.at_ms ?? null;
  // One band per round number: from the round's first mark to the first mark of the next round (or the end).
  const starts: { round: number; atMs: number }[] = [];
  for (const mark of timeline.rounds) {
    if (starts.length === 0 || starts[starts.length - 1].round !== mark.round) starts.push({ round: mark.round, atMs: mark.at_ms });
  }
  return {
    warmup: timeline.warmup === null ? null
      : { start: at(timeline.warmup.start_ms), end: at(timeline.warmup.end_ms ?? firstRoundMs ?? duration) },
    rounds: starts.map((start, index) => ({
      start: at(start.atMs),
      end: at(starts[index + 1]?.atMs ?? duration),
      round: start.round,
      odd: index % 2 === 0,
      atMs: start.atMs,
    })),
    kills: timeline.kills.map((kill) => ({
      at: at(kill.at_ms),
      atMs: kill.at_ms,
      killerSlot: kill.killer_slot,
      victimSlot: kill.victim_slot,
      team: kill.killer_slot === null ? null : slotTeams.get(kill.killer_slot) ?? null,
    })),
    generators: timeline.generators.map((generator) => ({ at: at(generator.at_ms), atMs: generator.at_ms, label: generator.label, state: generator.state })),
    pauses: timeline.pauses.map((pause) => ({ start: at(pause.start_ms), end: at(pause.end_ms ?? duration) })),
    skips: timeline.skips.map((skip) => ({ start: at(skip.start_ms), end: at(skip.end_ms) })),
  };
}

/** Recorded slot -> match team, joined by `player_id` with the replay's match.snapshot. */
export function replaySlotTeams(demo: Pick<ReplayDemo, "players">, hud: RoundHudViewModel): Map<number, TeamId> {
  const teams = new Map<number, TeamId>();
  if (!hud.hasSnapshot) return teams;
  const teamOf = new Map<string, TeamId>();
  for (const team of hud.teams) for (const player of team.players) teamOf.set(player.player_id, team.teamId);
  for (const player of demo.players) {
    const team = teamOf.get(player.player_id);
    if (team !== undefined) teams.set(player.slot, team);
  }
  return teams;
}

export type ReplayPlayerRow = {
  slot: number;
  playerId: string;
  name: string;
  alive: boolean;
  /** 0-100, null without vitals (no snapshot, SCP-079, dead). */
  healthPercent: number | null;
  isPov: boolean;
  /** Online and alive in the snapshot: the plugin refuses a first-person target it cannot spectate. */
  selectable: boolean;
};
export type ReplayPlayerGroup = {
  /** A match team, `absent` (recorded but not in the snapshot) or `recorded` (no snapshot at all, e.g. a v1.0 recording). */
  key: TeamId | "absent" | "recorded";
  title: string;
  role: Role | null;
  rows: ReplayPlayerRow[];
};

/** The player list: one column per match team (snapshot order), recorded slots missing from it in an `absent` group. */
export function replayPlayerRows(demo: Pick<ReplayDemo, "players">, hud: RoundHudViewModel, povSlot: number | null): ReplayPlayerGroup[] {
  const slotOf = new Map(demo.players.map((player) => [player.player_id, player]));
  if (!hud.hasSnapshot) {
    const rows = demo.players.map((player): ReplayPlayerRow => ({
      slot: player.slot, playerId: player.player_id, name: player.display_name, alive: true, healthPercent: null, isPov: player.slot === povSlot, selectable: true,
    }));
    return rows.length > 0 ? [{ key: "recorded", title: "录像玩家", role: null, rows }] : [];
  }
  const placed = new Set<string>();
  const groups: ReplayPlayerGroup[] = hud.teams.map((team) => ({
    key: team.teamId,
    title: team.displayName,
    role: team.role,
    rows: team.players.flatMap((player): ReplayPlayerRow[] => {
      const recorded = slotOf.get(player.player_id);
      if (!recorded) return [];
      placed.add(player.player_id);
      const health = "health" in player && player.health !== null && player.is_alive
        ? Math.round(Math.min(100, Math.max(0, (player.health / Math.max(1, player.max_health ?? 100)) * 100))) : null;
      return [{
        slot: recorded.slot,
        playerId: player.player_id,
        name: player.display_name,
        alive: player.is_alive,
        healthPercent: health,
        isPov: recorded.slot === povSlot,
        selectable: player.is_online && player.is_alive,
      }];
    }),
  }));
  const absent = demo.players.filter((player) => !placed.has(player.player_id)).map((player): ReplayPlayerRow => ({
    slot: player.slot, playerId: player.player_id, name: player.display_name, alive: false, healthPercent: null, isPov: player.slot === povSlot, selectable: false,
  }));
  if (absent.length > 0) groups.push({ key: "absent", title: "不在场", role: null, rows: absent });
  return groups;
}

/** A timeline icon (CS2 `HighlightIcons`): the watched player's kills and deaths. */
export type ReplayTimelineEvent = { at: number; atMs: number; kind: "kill" | "death" };

/**
 * CS2 draws the spectated player's own timeline events (`TimelineEvents` follow `nSpectatingPlayerId`): a kill
 * (crosshair) or a death (skull). The free camera has no spectated player and so no icons (client.dll: the observer
 * target is null in OBS_MODE_ROAMING, and the events are looked up by its account id).
 */
export function replayTimelineEvents(demo: Pick<ReplayDemo, "duration_ms" | "timeline">, povSlot: number | null): ReplayTimelineEvent[] {
  if (povSlot === null) return [];
  const duration = Math.max(1, demo.duration_ms);
  const at = (ms: number) => Math.min(1, Math.max(0, ms / duration));
  const events: ReplayTimelineEvent[] = [];
  for (const kill of demo.timeline.kills) {
    if (kill.killer_slot === povSlot) events.push({ at: at(kill.at_ms), atMs: kill.at_ms, kind: "kill" });
    else if (kill.victim_slot === povSlot) events.push({ at: at(kill.at_ms), atMs: kill.at_ms, kind: "death" });
  }
  return events;
}

/** CS2 `demo_highlight_seconds_before` / `_after` (client.dll defaults 6 and 2). */
export const REPLAY_HIGHLIGHT_BEFORE_MS = 6_000;
export const REPLAY_HIGHLIGHT_AFTER_MS = 2_000;
/** CS2 `demo_highlight_fade_duration`: the fade out before a highlight jump and the fade in after it, each. */
export const REPLAY_HIGHLIGHT_FADE_MS = 250;

export type ReplayHighlightInterval = { startMs: number; endMs: number };

/**
 * CS2's highlight intervals for a player (client.dll, the builder of `HighlightIntervals`): each of their kills and
 * deaths, in time order, spans 6 s before to 2 s after it; an event starting at or before the current interval's end
 * extends it to its own end, else the interval is closed and a new one starts. The first interval begins no earlier
 * than 0 and the last ends no later than the recording.
 */
export function replayHighlightIntervals(demo: Pick<ReplayDemo, "duration_ms" | "timeline">, slot: number): ReplayHighlightInterval[] {
  const times = demo.timeline.kills.filter((kill) => kill.killer_slot === slot || kill.victim_slot === slot)
    .map((kill) => kill.at_ms).sort((a, b) => a - b);
  const intervals: ReplayHighlightInterval[] = [];
  let startMs = 0;
  let endMs = 0;
  const close = () => {
    const end = Math.min(demo.duration_ms, endMs);
    if (end > startMs) intervals.push({ startMs, endMs: end });
  };
  for (const atMs of times) {
    const from = atMs - REPLAY_HIGHLIGHT_BEFORE_MS;
    const to = atMs + REPLAY_HIGHLIGHT_AFTER_MS;
    if (from <= endMs) {
      endMs = Math.max(endMs, to);
      continue;
    }
    close();
    startMs = from;
    endMs = to;
  }
  close();
  return intervals;
}

/** CS2 `GetIntervalIndexAtTick`: the last interval starting at or before the position; -1 before the first. */
export function replayIntervalIndexAt(intervals: readonly ReplayHighlightInterval[], positionMs: number): number {
  const next = intervals.findIndex((interval) => interval.startMs > positionMs);
  return (next < 0 ? intervals.length : next) - 1;
}

/** CS2 `TicksToRound`: how many rounds have started by the position (0 before the first: warmup). */
export function roundCountAt(timeline: Pick<ReplayTimeline, "rounds">, positionMs: number): number {
  return currentRoundAt(timeline, positionMs) ?? 0;
}

/** The `action` mark of the round under the position (CS2 round menu「动作开始」), or null. */
export function actionStartAt(timeline: Pick<ReplayTimeline, "rounds">, positionMs: number): number | null {
  const round = currentRoundAt(timeline, positionMs);
  if (round === null) return null;
  return timeline.rounds.find((mark) => mark.round === round && mark.phase === "action")?.at_ms ?? null;
}

/**
 * CS2 「跳转到任意玩家的下一次击杀」: the first kill whose lead-in (2 s before it) is still ahead of the position, with
 * its killer (null for a death without one).
 */
export function nextKillAfter(timeline: Pick<ReplayTimeline, "kills">, positionMs: number, leadMs: number): { seekMs: number; killerSlot: number | null } | null {
  const kill = timeline.kills.find((candidate) => candidate.at_ms - leadMs > positionMs);
  return kill ? { seekMs: Math.max(0, kill.at_ms - leadMs), killerSlot: kill.killer_slot } : null;
}

/**
 * CS2's player list order (team, then name, case-insensitively) over the player rows, with the slot ◀ / ▶ moves to:
 * the previous / next alive one, wrapping; from the free camera ▶ starts at the first and ◀ at the last.
 */
export function replayPlayerOrder(groups: readonly ReplayPlayerGroup[]): ReplayPlayerRow[] {
  return groups.flatMap((group) => [...group.rows].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())));
}
export function cyclePlayer(order: readonly ReplayPlayerRow[], povSlot: number | null, step: 1 | -1): number | null {
  const selectable = order.filter((row) => row.selectable);
  if (selectable.length === 0) return null;
  const index = selectable.findIndex((row) => row.slot === povSlot);
  if (index < 0) return (step > 0 ? selectable[0] : selectable[selectable.length - 1]).slot;
  return selectable[(index + step + selectable.length) % selectable.length].slot;
}

/** The highlight interval holding the position (start inclusive, end exclusive), or -1. */
export function highlightIntervalAt(intervals: readonly ReplayHighlightInterval[], positionMs: number): number {
  return intervals.findIndex((interval) => interval.startMs <= positionMs && positionMs < interval.endMs);
}

/**
 * What highlights mode does next while playing: wait (wall ms) until the current interval's end and then `jump` to
 * the interval after it; from a gap jump to the next interval at once; past the last one, pause. `jump` index -1 =
 * pause. Null while paused or with no intervals.
 */
export function replayHighlightStep(intervals: readonly ReplayHighlightInterval[], position: Pick<ReplayPosition, "positionMs" | "playing" | "speed">):
  { waitMs: number; jump: number } | null {
  if (intervals.length === 0 || !position.playing) return null;
  const inside = highlightIntervalAt(intervals, position.positionMs);
  if (inside < 0) return { waitMs: 0, jump: intervals.findIndex((interval) => interval.startMs > position.positionMs) };
  const jump = inside + 1 < intervals.length ? inside + 1 : -1;
  return { waitMs: (intervals[inside].endMs - position.positionMs) / Math.max(0.01, position.speed), jump };
}

/** The shortest wait before a highlights jump the command budget held back is tried again. */
export const REPLAY_HIGHLIGHT_RETRY_MIN_MS = 100;

/**
 * Carries out one `replayHighlightStep`: after `step.waitMs` it calls `jump`, which returns false when the command
 * budget held the command back. Nothing else would try again (the driver's inputs did not change), so the playback
 * would run on outside the highlights: `retry` is scheduled for when a token is back (`budgetWaitMs`, at least
 * REPLAY_HIGHLIGHT_RETRY_MIN_MS) and should work the step out afresh from the position then. Returns a cancel function.
 */
export function runReplayHighlightStep(
  step: { waitMs: number },
  jump: () => boolean,
  budgetWaitMs: () => number,
  schedule: (callback: () => void, ms: number) => () => void,
  retry: () => void,
): () => void {
  let cancel: (() => void) | null = null;
  const attempt = () => {
    cancel = null;
    if (!jump()) cancel = schedule(retry, Math.max(REPLAY_HIGHLIGHT_RETRY_MIN_MS, budgetWaitMs()));
  };
  if (step.waitMs <= 0) attempt();
  else cancel = schedule(attempt, step.waitMs);
  return () => cancel?.();
}
