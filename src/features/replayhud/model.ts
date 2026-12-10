import {
  DEFAULT_REPLAY_HUD_SETTINGS,
  matchReplayHudPreset,
  REPLAY_HUD_PRESET_SETTINGS,
  type HudHitmarker,
  type HudKillfeedEntry,
  type HudSpectatingTarget,
  type ReplayHudAction,
  type ReplayHudComponent,
  type ReplayHudPreset,
  type ReplayHudSettings,
  type SlgoEvent,
} from "../../contracts/index.ts";

/** The events the hit marker reads (App hands them to the marker directly; they are not state). */
export const HITMARKER_EVENT_TYPES: ReadonlySet<SlgoEvent["type"]> = new Set<SlgoEvent["type"]>(["hud.hitmarker"]);

/**
 * Replay HUD settings on SLUI's side (task 12-04-replay-hud-visibility, design §4): the plugin owns them (`replay.hud`);
 * SLUI shows a command's outcome at once and draws what they say. Everything here applies on a replay server only.
 */

/** The settings shown: the optimistic ones while a menu change is unanswered, else the plugin's, else the defaults. */
export function effectiveReplayHud(hud: ReplayHudSettings | null, pending: { settings: ReplayHudSettings } | null): ReplayHudSettings {
  return pending?.settings ?? hud ?? DEFAULT_REPLAY_HUD_SETTINGS;
}

/** What `command.replay.hud` with this action leads to (the plugin applies the same rules). */
export function applyReplayHudAction(settings: ReplayHudSettings, action: ReplayHudAction): ReplayHudSettings {
  switch (action.action) {
    case "preset": return { ...settings, ...REPLAY_HUD_PRESET_SETTINGS[action.preset], hidden: [...REPLAY_HUD_PRESET_SETTINGS[action.preset].hidden] };
    case "component": {
      const hidden = settings.hidden.filter((component) => component !== action.component);
      return { ...settings, hidden: action.visible ? hidden : [...hidden, action.component] };
    }
    case "killfeed": return { ...settings, killfeed: action.filter };
    case "crosshair": return { ...settings, crosshair: action.on };
    case "hitmarker": return { ...settings, hitmarker: action.on };
    case "pov_hud": return { ...settings, pov_hud: action.mode };
  }
}

export type ReplayHudGates = {
  /** Per component: drawn. */
  visible: Readonly<Record<ReplayHudComponent, boolean>>;
  /** Only the first-person target's killfeed entries. */
  killfeedSelf: boolean;
  crosshair: boolean;
  hitmarker: boolean;
  /** First person as the watched player saw it. */
  playerPov: boolean;
  preset: ReplayHudPreset | null;
};

const ALL_VISIBLE: Readonly<Record<ReplayHudComponent, boolean>> = {
  top: true, bottom: true, killfeed: true, radar: true, messages: true, winpanel: true, chat: true, fade: true, bar: true,
};
/** Outside replay mode (a match server): everything drawn, nothing substituted (D2: match servers are unchanged). */
export const MATCH_HUD_GATES: ReplayHudGates = { visible: ALL_VISIBLE, killfeedSelf: false, crosshair: false, hitmarker: false, playerPov: false, preset: "all" };

export function selectReplayHudGates(settings: ReplayHudSettings, replayMode: boolean): ReplayHudGates {
  if (!replayMode) return MATCH_HUD_GATES;
  const hidden = new Set(settings.hidden);
  const visible = { ...ALL_VISIBLE };
  for (const component of hidden) visible[component] = false;
  return {
    visible,
    killfeedSelf: settings.killfeed === "self",
    crosshair: settings.crosshair,
    hitmarker: settings.hitmarker,
    playerPov: settings.pov_hud === "player",
    preset: matchReplayHudPreset(settings),
  };
}

/** `bar` became hidden (or the first settings already hide it): hide the replay bar once (the display key brings it back). */
export const hidesReplayBar = (previous: ReplayHudSettings | null, next: ReplayHudSettings): boolean =>
  next.hidden.includes("bar") && !(previous?.hidden.includes("bar") ?? false);

/** Killfeed "only self": entries whose killer, victim or assister is the first-person target; none without one. */
export function killfeedInvolves(entry: Pick<HudKillfeedEntry, "killer" | "victim" | "assister">, targetId: string | null): boolean {
  if (targetId === null) return false;
  return entry.killer?.player_id === targetId || entry.victim.player_id === targetId || entry.assister?.player_id === targetId;
}

/** The substitute crosshair the first-person target has (SL rules, decided by the plugin): drawn or not. */
export function crosshairShown(gates: ReplayHudGates, target: HudSpectatingTarget | null): boolean {
  return gates.crosshair && target !== null && (target.crosshair === "firearm" || target.crosshair === "other");
}

export type HitmarkerKind = HudHitmarker["kind"] | "kill";
export type HitmarkerHit = { kind: HitmarkerKind; size: number; atMs: number; id: number };

/** The killfeed lifetime when the recipient is the killer (README "HUD killfeed": 7.5 s). */
const KILLER_ENTRY_MS = 7_500;
/** An entry arriving with less of its lifetime left is an old one republished (a seek, a reconnect): no kill marker. */
export const FRESH_KILL_MS = 500;

/**
 * Kills of the first-person target among the entries not seen before: their hit marker turns into the kill marker
 * (The Finals / COD style). Only fresh entries count.
 */
export function freshKills(entries: readonly HudKillfeedEntry[], seen: ReadonlySet<string>, targetId: string | null): HudKillfeedEntry[] {
  if (targetId === null) return [];
  return entries.filter((entry) => !seen.has(entry.entry_id) && !entry.suicide && entry.killer?.player_id === targetId
    && entry.visible_remaining_ms >= KILLER_ENTRY_MS - FRESH_KILL_MS);
}

type Listener = (hit: HitmarkerHit) => void;
/** Hit markers as they arrive (not state: each one starts an animation). */
export function createHitmarkerStore() {
  const listeners = new Set<Listener>();
  let next = 0;
  return {
    push(kind: HitmarkerKind, size: number, atMs = Date.now()) {
      const hit: HitmarkerHit = { kind, size, atMs, id: ++next };
      for (const listener of listeners) listener(hit);
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export type HitmarkerStore = ReturnType<typeof createHitmarkerStore>;
