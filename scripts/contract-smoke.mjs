import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { protocolExample, protocolExampleFiles, readProtocolFile } from "./protocol-examples.mjs";
import {
  CLIENT_FEATURE_HUD_KILLFEED,
  CLIENT_FEATURE_HUD_KILLFEED_FLASH_ASSIST,
  CLIENT_FEATURE_HUD_KILLFEED_MODIFIERS,
  HUD_KILLFEED_ASSIST_KINDS,
  CLIENT_FEATURE_HUD_MESSAGES,
  CLIENT_FEATURE_HUD_MONEY,
  CLIENT_FEATURE_HUD_SPECTATING,
  CLIENT_FEATURE_HUD_STATUS,
  CLIENT_FEATURE_SCOREBOARD,
  CLIENT_FEATURE_TEAM_SELECT,
  CLIENT_FEATURE_WIN_PANEL,
  HUD_KILL_KINDS,
  HUD_KILLFEED_WEAPONS,
  HUD_RESERVE_ICONS,
  MAX_HUD_KILLFEED_ENTRIES,
  MAX_HUD_SPECTATING_TEXT_LENGTH,
  MAX_TEAM_MENU_SESSION_ID_LENGTH,
  TEAM_SELECT_CHOICES,
  MAX_SCOREBOARD_PLAYERS,
  SCOREBOARD_ROUND_REASONS,
  EventSequenceGuard,
  HUD_TONES,
  INSTANCE_END_REASONS,
  knownInstanceEndReason,
  canUsePlayerScopedFeatures,
  canOpenPlayerScopedStream,
  parseClientFeatures,
  parseSessionOpen,
  parseSessionChallenge,
  parseSessionProof,
  formatGameLogProof,
  findGameLogProof,
  SESSION_PROOF_GAME_LOG,
  parseCommand,
  parseEvent,
  parseEnvelope,
  parseHudKillfeed,
  parseHudMessages,
  parseHudSpectating,
  parseHudStatus,
  parseTeamMenu,
  parseInstanceEnded,
  parseMatchSnapshot,
  parseMinimapPositions,
  parseRoundResult,
  parseRoute,
  parseScoreboardSnapshot,
  parseShopSnapshot,
  parseUpdateManifest,
  toAssetUrl,
  MAX_ASSET_URL_LENGTH,
  compareReleaseVersions,
  UPDATE_PLATFORM,
  endsMatch,
} from "../src/contracts/index.ts";
import { MockSidecarConnection } from "../src/platform/connection.ts";
import { HUD_SCENES, createHudSceneFrame, hudSceneLoopMs, readHudScene } from "../src/mocks/hudScenes.ts";
import {
  CLIENT_FEATURE_REPLAY,
  COMMAND_KINDS,
  REPLAY_COMMAND_KINDS,
  REPLAY_JUMP_MS,
  advanceReplayPosition,
  isReplayCommandKind,
  isReplayJump,
  replayElapsedMs,
  parseCommandResult,
  parseReplayCatalog,
  parseReplayCamera,
  isReplayCameraName,
  MAX_REPLAY_CAMERA_SHOTS,
  MAX_REPLAY_CAMERA_KEYS,
  MAX_REPLAY_CAMERA_PATH_POINTS,
  MAX_REPLAY_CAMERA_SCRIPT_STEPS,
  parseReplayState,
} from "../src/contracts/index.ts";
import {
  clientSessionReducer,
  initialClientSessionState,
  runClientSessionAttempt,
  statusForRouteError,
} from "../src/app/clientSession.ts";
import {
  DevelopmentMockVerifiedProofProvider,
  LocalSteamProofProvider,
  getVerificationState,
} from "../src/platform/identity.ts";
import {
  avatarSource,
  DEFAULT_AVATAR_BY_SIDE,
  hudHealthPercent,
  hudPlayerState,
  playerSlotColors,
  PLAYER_COLORS,
  hudScaleForViewport,
  hudSideForRole,
  resolveHudTeams,
} from "../src/features/hud/presentation.ts";
import {
  HUD_STALE_AFTER_MS,
  formatRoundClock,
  initialRoundHudState,
  phaseLabel,
  remainingMilliseconds,
  roundHudReducer,
  selectRoundHud,
  selectRoundHudClock,
  toHudPhase,
} from "../src/features/hud/model.ts";

assert.equal(hudScaleForViewport(1920, 1080), 1);
assert.equal(hudScaleForViewport(1280, 720), 2 / 3);
// Panorama scales by height at every aspect ratio (16:10, 4:3, 21:9); the canvas width follows in CSS.
assert.equal(hudScaleForViewport(1920, 1200), 1200 / 1080);
assert.equal(hudScaleForViewport(1024, 768), 768 / 1080);
assert.equal(hudScaleForViewport(3440, 1440), 1440 / 1080);
assert.equal(hudScaleForViewport(0, 1080), 1);
{
  // Radar, HUD counter and chat share one slot colour per player: side palette by team-list index.
  const slots = playerSlotColors([
    { role: "ntf", players: [{ player_id: "n0" }, { player_id: "n1" }, { player_id: "n2" }, { player_id: "n3" }, { player_id: "n4" }, { player_id: "n5" }] },
    { role: "scp", players: [{ player_id: "s0" }, { player_id: "s1" }] },
  ]);
  const ntf = PLAYER_COLORS[hudSideForRole("ntf")];
  const scp = PLAYER_COLORS[hudSideForRole("scp")];
  assert.deepEqual([slots.n0, slots.n1, slots.n4, slots.n5], [ntf[0], ntf[1], ntf[4], ntf[0]], "palette wraps after five players");
  assert.deepEqual([slots.s0, slots.s1], [scp[0], scp[1]]);
  assert.equal(new Set(ntf).size, 5, "five distinct teammate colours");
}
assert.equal(hudPlayerState({ player_id: "alive", display_name: "Alive", is_online: true, is_alive: true, health: 63 }), "alive");
assert.equal(hudPlayerState({ player_id: "dead", display_name: "Dead", is_online: true, is_alive: false, health: 0 }), "dead");
assert.equal(hudPlayerState({ player_id: "offline", display_name: "Offline", is_online: false, is_alive: true, health: 100 }), "offline");
assert.equal(hudHealthPercent({ player_id: "healthy", display_name: "Healthy", is_online: true, is_alive: true, health: 130 }), 100);
assert.equal(hudHealthPercent({ player_id: "offline", display_name: "Offline", is_online: false, is_alive: true, health: 100 }), 0);
assert.equal(hudHealthPercent({ player_id: "unknown", display_name: "Unknown", is_online: true, is_alive: true, health: null }), null);
assert.equal(avatarSource({ player_id: "missing", display_name: "Missing", is_online: true, is_alive: true }, "ct"), DEFAULT_AVATAR_BY_SIDE.ct);
assert.equal(avatarSource({ player_id: "steam", display_name: "Steam", avatar_url: "https://avatars.example/player.jpg", is_online: true, is_alive: true }, "t"), "https://avatars.example/player.jpg");
assert.equal(hudSideForRole("ntf"), "t");
assert.equal(hudSideForRole("scp"), "ct");
assert.equal(formatRoundClock(93), "1:33");
assert.equal(formatRoundClock(-10), "0:00");

const baseline = {
  protocol_version: 0,
  schema_version: 1,
  event_id: "baseline-1",
  server_id: "server-a",
  instance_id: "instance-a",
  sequence: 1,
  type: "sidecar.baseline",
  payload: { baseline: true },
};

assert.equal(parseEnvelope(baseline).ok, true);
assert.equal(parseEnvelope({ ...baseline, schema_version: 99 }).ok, false);
assert.equal(parseEnvelope("not-json").ok, false);
assert.equal(parseEnvelope({ ...baseline, unexpected: true }).ok, false);
assert.equal(parseEvent({ ...baseline, type: "sidecar.baseline", payload: { baseline: true } }).ok, true);
assert.equal(parseEvent({ ...baseline, type: "unknown.event", payload: {} }).ok, false);

const hudNow = Date.parse("2026-08-26T08:00:10.000Z");
const makeMatchSnapshot = (overrides = {}) => ({
  viewer_team_id: "team-a",
  state: "ActionPhase",
  round: 7,
  max_rounds: 15,
  phase_remaining_ms: 10_000,
  phase_paused: false,
  teams: [
    {
      team_id: "team-b",
      role: "scp",
      display_name: "Team B",
      score: 2,
      players: [
        { player_id: "enemy", display_name: "Enemy", is_online: true, is_alive: true },
      ],
    },
    {
      team_id: "team-a",
      role: "ntf",
      display_name: "Team A",
      score: 4,
      players: [
        { player_id: "viewer", display_name: "Viewer", is_online: true, is_alive: true, health: 60 },
        { player_id: "unknown", display_name: "Unknown", is_online: true, is_alive: true },
        { player_id: "offline", display_name: "Offline", is_online: false, is_alive: false, health: null },
      ],
    },
  ],
  ...overrides,
});
const makeMatchEvent = (overrides = {}) => ({
  ...baseline,
  event_id: "match-2",
  sequence: 2,
  type: "match.snapshot",
  sent_at: "2026-08-26T08:00:09.000Z",
  payload: makeMatchSnapshot(),
  ...overrides,
});

const validSnapshot = makeMatchSnapshot();
assert.equal(parseMatchSnapshot(validSnapshot).ok, true);
assert.equal(parseMatchSnapshot({
  ...validSnapshot,
  teams: validSnapshot.teams.map((team) => team.team_id === "team-b"
    ? { ...team, players: [{ ...team.players[0], health: 100 }] }
    : team),
}).ok, false, "enemy health must be rejected at the parser boundary");
for (const key of ["max_health", "max_shield", "aux_power", "max_aux_power"]) {
  assert.equal(parseMatchSnapshot({
    ...validSnapshot,
    teams: validSnapshot.teams.map((team) => team.team_id === "team-b"
      ? { ...team, players: [{ ...team.players[0], [key]: 100 }] }
      : team),
  }).ok, false, `enemy ${key} must be rejected like health`);
  for (const value of [-1, Number.NaN, "100"]) {
    assert.equal(parseMatchSnapshot({
      ...validSnapshot,
      teams: validSnapshot.teams.map((team) => team.team_id === "team-a"
        ? { ...team, players: team.players.map((player, index) => index === 0 ? { ...player, [key]: value } : player) }
        : team),
    }).ok, false, `${key} ${String(value)} is not a vital`);
  }
}
assert.equal(parseMatchSnapshot({
  ...validSnapshot,
  teams: [validSnapshot.teams[0], { ...validSnapshot.teams[1], team_id: "team-b" }],
}).ok, false, "team ids must be unique");
assert.equal(parseMatchSnapshot({
  ...validSnapshot,
  teams: [validSnapshot.teams[0], { ...validSnapshot.teams[1], role: "scp" }],
}).ok, false, "team roles must be unique");
assert.equal(parseEvent({ ...makeMatchEvent(), sent_at: undefined }).ok, false, "match snapshots require sent_at");
assert.equal(parseEvent(makeMatchEvent()).ok, true);

{
  // Top-HUD fields (slgo-backend protocol/ipc/README.md "match.snapshot top-HUD fields"): additive and optional.
  const v0Example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/match-snapshot.example.json", import.meta.url), "utf8"));
  const v0Parsed = parseEvent(v0Example);
  assert.equal(v0Parsed.ok, true, "the v0 match snapshot example parses");
  assert.equal(v0Parsed.value.payload.teams[0].players[0].loadout.primary_item_id, "GunE11SR");

  // The plugin's IPC v1 fixture is authoritative for the wire shape; the sibling checkout is optional for this repo.
  const backendFixtureUrl = new URL("../../slgo-backend/protocol/ipc/v1/publish-match-snapshot.example.json", import.meta.url);
  if (existsSync(backendFixtureUrl)) {
    const publish = JSON.parse(readFileSync(backendFixtureUrl, "utf8"));
    const parsed = parseMatchSnapshot(publish.payload);
    assert.equal(parsed.ok, true, "the slgo-backend publish-match-snapshot payload parses");
    assert.equal(parsed.value.generator_remaining_ms, 31_000);
    assert.equal(parsed.value.pause_remaining_ms, null);
    assert.equal(parsed.value.mode_family, "competitive");
    assert.equal(parsed.value.player_limit, 10);
    const viewerTeam = parsed.value.teams.find((team) => team.team_id === parsed.value.viewer_team_id);
    const otherTeam = parsed.value.teams.find((team) => team.team_id !== parsed.value.viewer_team_id);
    assert.deepEqual(viewerTeam.players[0].loadout, {
      money: 4250,
      primary_item_id: "GunE11SR",
      utility_item_ids: ["GrenadeFlash", "Medkit", "SCP207"],
      armor: "combat",
      has_commander_keycard: true,
      has_generator_upgrade: false,
    });
    assert.deepEqual(viewerTeam.players[1].loadout, { money: 1900, primary_item_id: null, utility_item_ids: [], armor: null, has_commander_keycard: false, has_generator_upgrade: false }, "a dead teammate carries money only");
    assert.equal(otherTeam.players.some((player) => Object.hasOwn(player, "loadout")), false);
  } else {
    console.log("contract smoke: slgo-backend checkout not found, backend match.snapshot fixture skipped");
  }

  // Teammate-colour rule inputs (README "Teammate colours"): optional, validated when present.
  assert.equal(v0Parsed.value.payload.mode_family, "competitive");
  assert.equal(v0Parsed.value.payload.player_limit, 10);
  assert.equal("mode_family" in parseMatchSnapshot(validSnapshot).value, false, "older plugins omit mode_family");
  assert.equal(parseMatchSnapshot({ ...validSnapshot, mode_family: "casual", player_limit: 20 }).ok, true);
  assert.equal(parseMatchSnapshot({ ...validSnapshot, mode_family: "competitive" }).ok, true, "each field is optional on its own");
  assert.equal(parseMatchSnapshot({ ...validSnapshot, player_limit: 2 }).ok, true);
  assert.equal(parseMatchSnapshot({ ...validSnapshot, player_limit: 128 }).ok, true);
  for (const bad of ["Casual", "deathmatch", "", null, 0, true]) {
    assert.equal(parseMatchSnapshot({ ...validSnapshot, mode_family: bad }).ok, false, `mode_family ${JSON.stringify(bad)} is rejected`);
  }
  for (const bad of [1, 129, 10.5, "10", null, -2]) {
    assert.equal(parseMatchSnapshot({ ...validSnapshot, player_limit: bad }).ok, false, `player_limit ${JSON.stringify(bad)} is rejected`);
  }

  const loadout = { money: 3100, primary_item_id: "Scp173", utility_item_ids: ["HealthUpgrade2"], armor: null, has_commander_keycard: false, has_generator_upgrade: true };
  const withViewerLoadout = (playerLoadout, overrides = {}) => ({
    ...validSnapshot,
    ...overrides,
    teams: validSnapshot.teams.map((team) => team.team_id === "team-a"
      ? { ...team, players: [{ ...team.players[0], loadout: playerLoadout }, ...team.players.slice(1)] }
      : team),
  });
  assert.equal(parseMatchSnapshot(validSnapshot).value.generator_remaining_ms, undefined, "older plugins omit the clocks");
  assert.equal(parseMatchSnapshot({ ...validSnapshot, generator_remaining_ms: null, pause_remaining_ms: null }).ok, true);
  assert.equal(parseMatchSnapshot({ ...validSnapshot, generator_remaining_ms: 12_000, pause_remaining_ms: 0 }).ok, true);
  for (const bad of ["31000", -1, 1.5, true, {}]) {
    assert.equal(parseMatchSnapshot({ ...validSnapshot, generator_remaining_ms: bad }).ok, false, `generator_remaining_ms ${JSON.stringify(bad)} is rejected`);
    assert.equal(parseMatchSnapshot({ ...validSnapshot, pause_remaining_ms: bad }).ok, false, `pause_remaining_ms ${JSON.stringify(bad)} is rejected`);
  }
  assert.equal(parseMatchSnapshot(withViewerLoadout(loadout)).ok, true);
  assert.equal(parseMatchSnapshot(withViewerLoadout(null)).ok, true, "an offline teammate's loadout is null");
  assert.equal(parseMatchSnapshot(withViewerLoadout({ ...loadout, extra: 1 })).ok, true, "unknown loadout keys are tolerated");
  for (const [key, bad] of [
    ["money", -1], ["money", 1.5], ["money", "100"],
    ["primary_item_id", ""], ["primary_item_id", 7],
    ["utility_item_ids", null], ["utility_item_ids", ["Medkit", ""]], ["utility_item_ids", [1]],
    ["armor", "kevlar"], ["armor", undefined],
    ["has_commander_keycard", "yes"], ["has_generator_upgrade", null],
  ]) {
    assert.equal(parseMatchSnapshot(withViewerLoadout({ ...loadout, [key]: bad })).ok, false, `loadout.${key} ${JSON.stringify(bad)} is rejected`);
  }
  for (const bad of ["money", 0, [], true]) {
    assert.equal(parseMatchSnapshot(withViewerLoadout(bad)).ok, false, `loadout ${JSON.stringify(bad)} is rejected`);
  }
  assert.equal(parseMatchSnapshot({
    ...validSnapshot,
    teams: validSnapshot.teams.map((team) => team.team_id === "team-b"
      ? { ...team, players: [{ ...team.players[0], loadout }] }
      : team),
  }).ok, false, "an opponent loadout is rejected at the parser boundary");
  const spectatorTeams = validSnapshot.teams.map((team) => ({
    ...team,
    players: team.players.map(({ health: _health, shield: _shield, ...player }) => player),
  }));
  assert.equal(parseMatchSnapshot({ ...validSnapshot, viewer_team_id: null, teams: spectatorTeams }).ok, true);
  assert.equal(parseMatchSnapshot({
    ...validSnapshot,
    viewer_team_id: null,
    teams: spectatorTeams.map((team) => team.team_id === "team-a" ? { ...team, players: [{ ...team.players[0], loadout: null }] } : team),
  }).ok, false, "a spectator variant carries no loadout, not even null");
}

const roundStates = ["Idle", "WaitingForPlayers", "PreRoundWait", "BuyPhase", "ActionPhase", "RoundEnd", "MatchEnd"];
for (const state of roundStates) {
  assert.ok(phaseLabel(state).length > 0, `${state} must have a label`);
  assert.ok(["LIVE", "BUY", "PAUSED"].includes(toHudPhase(state)), `${state} must map to a HUD phase`);
}

let phaseTestState = roundHudReducer(initialRoundHudState, { type: "connection", status: "live" });
phaseTestState = roundHudReducer(phaseTestState, { type: "event", event: baseline, receivedAtMs: hudNow });
for (const [index, state] of roundStates.entries()) {
  phaseTestState = roundHudReducer(phaseTestState, {
    type: "event",
    event: makeMatchEvent({
      event_id: `phase-${state}`,
      sequence: index + 2,
      payload: makeMatchSnapshot({ state }),
    }),
    receivedAtMs: hudNow,
  });
  const phaseHud = selectRoundHud(phaseTestState, hudNow);
  assert.equal(phaseHud.hasSnapshot, true);
  assert.equal(phaseHud.state, state);
  assert.equal(phaseHud.phaseLabel, phaseLabel(state));
}

const withoutBaseline = roundHudReducer(initialRoundHudState, {
  type: "event",
  event: makeMatchEvent(),
  receivedAtMs: hudNow,
});
assert.equal(withoutBaseline.frame, null);
assert.equal(selectRoundHud(withoutBaseline, hudNow).availability, "baseline-required");

let hudState = roundHudReducer(initialRoundHudState, { type: "connection", status: "live" });
hudState = roundHudReducer(hudState, { type: "event", event: baseline, receivedAtMs: hudNow });
assert.equal(selectRoundHud(hudState, hudNow).availability, "no-match");
hudState = roundHudReducer(hudState, { type: "event", event: makeMatchEvent(), receivedAtMs: hudNow });
const liveHud = selectRoundHud(hudState, hudNow);
assert.equal(liveHud.hasSnapshot, true);
assert.equal(liveHud.availability, "live");
assert.equal(selectRoundHudClock(hudState, hudNow).clockSeconds, 10, "sent_at is on the server clock; no transit time is deducted");
assert.equal(liveHud.teams[0].teamId, "team-a", "team-a owns the stable left column");
assert.equal(liveHud.teams[0].score, 4);
assert.equal(liveHud.teams[0].relation, "viewer");
assert.equal(liveHud.teams[0].players[1].health, null, "missing friendly health remains unknown");
assert.equal(liveHud.teams[1].relation, "opponent");
assert.equal(Object.hasOwn(liveHud.teams[1].players[0], "health"), false, "opponent view models cannot expose health");
assert.equal(resolveHudTeams(liveHud).left.teamId, "team-a");
assert.equal(resolveHudTeams(liveHud).right.teamId, "team-b");

const oldHudState = roundHudReducer(hudState, {
  type: "event",
  event: makeMatchEvent({ event_id: "old-match", sequence: 1, payload: makeMatchSnapshot({ round: 1 }) }),
  receivedAtMs: hudNow + 100,
});
assert.equal(oldHudState, hudState, "older sequences must not mutate HUD state");

const swappedEvent = makeMatchEvent({
  event_id: "match-swapped",
  sequence: 3,
  sent_at: "2026-08-26T08:00:10.000Z",
  payload: makeMatchSnapshot({
    teams: [
      { ...validSnapshot.teams[0], role: "ntf", score: 2 },
      { ...validSnapshot.teams[1], role: "scp", score: 4 },
    ],
  }),
});
hudState = roundHudReducer(hudState, { type: "event", event: swappedEvent, receivedAtMs: hudNow });
const swappedHud = selectRoundHud(hudState, hudNow);
assert.equal(resolveHudTeams(swappedHud).left.teamId, "team-a");
assert.equal(resolveHudTeams(swappedHud).left.role, "scp");
assert.equal(resolveHudTeams(swappedHud).left.score, 4, "side swaps must not move stable team scores");
assert.equal(resolveHudTeams(swappedHud).right.role, "ntf");

assert.equal(remainingMilliseconds(hudState.frame, hudNow + 2_500), 7_500);
const pausedFrame = {
  ...hudState.frame,
  snapshot: { ...hudState.frame.snapshot, phase_paused: true, phase_remaining_ms: 8_000 },
};
assert.equal(remainingMilliseconds(pausedFrame, hudNow + 60_000), 8_000, "paused clocks must freeze");
assert.equal(selectRoundHud(hudState, hudNow + HUD_STALE_AFTER_MS + 1).availability, "stale");
const skewedSentAtState = roundHudReducer(
  roundHudReducer(
    roundHudReducer(initialRoundHudState, { type: "connection", status: "live" }),
    { type: "event", event: baseline, receivedAtMs: hudNow },
  ),
  {
    type: "event",
    event: makeMatchEvent({ sent_at: "2026-08-26T07:59:59.000Z" }),
    receivedAtMs: hudNow,
  },
);
assert.equal(selectRoundHud(skewedSentAtState, hudNow).availability, "live", "an old sent_at (player clock ahead) does not make a fresh snapshot stale");
const disconnectedHud = selectRoundHud(roundHudReducer(hudState, { type: "connection", status: "offline" }), hudNow);
assert.equal(disconnectedHud.availability, "disconnected");
assert.equal(disconnectedHud.hasSnapshot, true, "disconnected data remains visible but explicitly marked non-live");

const switchedServerState = roundHudReducer(hudState, {
  type: "event",
  event: { ...baseline, server_id: "server-b", event_id: "baseline-server-b", sequence: 1 },
  receivedAtMs: hudNow + 1,
});
assert.equal(switchedServerState.frame, null, "a different server clears the previous snapshot even when the instance id matches");
assert.equal(switchedServerState.serverId, "server-b");
assert.equal(selectRoundHud(switchedServerState, hudNow + 1).availability, "restarted");

let restartedState = roundHudReducer(hudState, {
  type: "event",
  event: makeMatchEvent({ instance_id: "instance-b", event_id: "wrong-instance", sequence: 1 }),
  receivedAtMs: hudNow + 1,
});
assert.equal(restartedState.frame, null, "new instance data is cleared until a baseline arrives");
assert.equal(selectRoundHud(restartedState, hudNow + 1).availability, "restarted");
restartedState = roundHudReducer(restartedState, {
  type: "event",
  event: { ...baseline, instance_id: "instance-b", event_id: "baseline-b", sequence: 1 },
  receivedAtMs: hudNow + 2,
});
assert.equal(selectRoundHud(restartedState, hudNow + 2).hasSnapshot, false);
assert.equal(selectRoundHud(restartedState, hudNow + 2).availability, "restarted");
restartedState = roundHudReducer(restartedState, { type: "connection", status: "live" });
restartedState = roundHudReducer(restartedState, {
  type: "event",
  event: makeMatchEvent({ instance_id: "instance-b", event_id: "match-b", sequence: 2 }),
  receivedAtMs: hudNow + 3,
});
assert.equal(selectRoundHud(restartedState, hudNow + 3).availability, "live");

const guard = new EventSequenceGuard();
assert.equal(guard.accept(baseline).ok, true);
assert.equal(guard.accept({ ...baseline, event_id: "old", sequence: 1 }).ok, false);
assert.equal(guard.accept({ ...baseline, event_id: "wrong-instance", instance_id: "instance-b", sequence: 2, type: "match.snapshot" }).ok, false);
assert.equal(guard.accept({ ...baseline, event_id: "new-baseline", instance_id: "instance-b", sequence: 1 }).ok, true);

const route = parseRoute({
  protocol_version: 0,
  type: "control.route.resolved",
  identity_mode: "local-steamid",
  steam_id: "76561198000000001",
  server_id: "server-a",
  instance_id: "instance-a",
  sidecar_endpoint: "wss://sidecar.example.invalid",
  session_token: "token",
  expires_at: new Date(Date.now() + 60_000).toISOString(),
});
assert.equal(route.ok, true);
assert.equal(parseRoute({
  protocol_version: 0,
  type: "control.route.resolved",
  identity_mode: "device-signature",
  steam_id: "76561198000000001",
  server_id: "server-a",
  instance_id: "instance-a",
  sidecar_endpoint: "wss://sidecar.example.invalid",
  session_token: "token",
  expires_at: new Date(Date.now() - 1).toISOString(),
}).ok, false);
{
  // Routes always name a TLS sidecar: the client sends the session token there.
  const routeTo = (sidecar_endpoint) => parseRoute({
    protocol_version: 0,
    type: "control.route.resolved",
    identity_mode: "local-steamid",
    steam_id: "76561198000000001",
    server_id: "server-a",
    instance_id: "instance-a",
    sidecar_endpoint,
    session_token: "token",
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });
  for (const endpoint of ["wss://sidecar.example.invalid:7790/slgo/sidecar", "wss://203.0.113.5/slgo/sidecar"]) {
    assert.equal(routeTo(endpoint).value.sidecarEndpoint, endpoint);
  }
  for (const endpoint of ["ws://127.0.0.1:7801/slgo/sidecar", "ws://sidecar.example.invalid/slgo/sidecar", "https://sidecar.example.invalid",
    "wss://", "wss://user:secret@sidecar.example.invalid/slgo/sidecar", "", 7790, null]) {
    assert.equal(routeTo(endpoint).ok, false, `sidecar_endpoint ${JSON.stringify(endpoint)} is refused`);
  }
}
{
  // Server-sent image URLs: https only, bounded; anything else draws the bundled fallback.
  assert.equal(toAssetUrl("https://avatars.example/a.jpg"), "https://avatars.example/a.jpg");
  assert.equal(toAssetUrl("https://avatars.example/a b\")x.jpg"), "https://avatars.example/a%20b%22)x.jpg", "normalised: quotes and spaces cannot leave CSS url(\"…\")");
  assert.equal(toAssetUrl(`https://a.example/${"a".repeat(MAX_ASSET_URL_LENGTH - "https://a.example/".length)}`).length, MAX_ASSET_URL_LENGTH);
  for (const bad of ["http://avatars.example/a.jpg", "data:image/png;base64,AAAA", "javascript:alert(1)", "/assets/slui-svg/Medkit.svg", "", "  ",
    "https://user:secret@avatars.example/a.jpg", `https://a.example/${"a".repeat(MAX_ASSET_URL_LENGTH)}`, 42, {}, null, undefined]) {
    assert.equal(toAssetUrl(bad), null, `${JSON.stringify(bad)?.slice(0, 40)} is not drawn`);
  }

  const withAvatar = (avatar_url) => {
    const snapshot = makeMatchSnapshot();
    snapshot.teams[0].players[0] = { ...snapshot.teams[0].players[0], avatar_url };
    return snapshot;
  };
  const avatarOf = (snapshot) => parseMatchSnapshot(snapshot).value.teams[0].players[0].avatar_url;
  assert.equal(avatarOf(withAvatar("https://avatars.example/enemy.jpg")), "https://avatars.example/enemy.jpg");
  for (const bad of ["http://avatars.example/enemy.jpg", "data:image/svg+xml,<svg/>", "javascript:alert(1)", "x".repeat(600), 7]) {
    const snapshot = withAvatar(bad);
    assert.equal(avatarOf(snapshot), null, "a bad avatar_url becomes null without rejecting the snapshot");
    assert.equal(snapshot.teams[0].players[0].avatar_url, bad, "the input object is not modified");
  }
  assert.equal("avatar_url" in parseMatchSnapshot(validSnapshot).value.teams[0].players[0], false, "an absent avatar_url stays absent");

  const item = { item_id: "armor", name: "Armor", price: 50, quantity: null, purchasable: true };
  const iconOf = (icon_url) => parseShopSnapshot({ balance: 100, window_open: true, items: [{ ...item, icon_url }] }).value.items[0].icon_url;
  assert.equal(iconOf("https://cdn.example/armor.svg"), "https://cdn.example/armor.svg");
  for (const bad of ["http://cdn.example/armor.svg", "data:image/svg+xml,<svg/>", "javascript:alert(1)", "/assets/slui-svg/ArmorCombat.svg", 42]) {
    assert.equal(iconOf(bad), null, `icon_url ${JSON.stringify(bad)} becomes null without rejecting the snapshot`);
  }
}
assert.equal(canUsePlayerScopedFeatures({ kind: "unverified", identity: { steamId: "76561198000000001" } }), false);
assert.equal(canUsePlayerScopedFeatures({ kind: "claimed", identity: { steamId: "76561198000000001" }, mode: "local-steamid" }), true, "the sidecar authorizes claimed SteamIDs by IP binding");
assert.equal(canUsePlayerScopedFeatures({ kind: "verified", identity: { steamId: "76561198000000001" }, mode: "device-signature" }), true);
assert.equal(canUsePlayerScopedFeatures(null), false);

assert.equal(canOpenPlayerScopedStream({ identityMode: "local-steamid" }), true);
assert.equal(canOpenPlayerScopedStream({ identityMode: "device-signature" }), true);
assert.equal(canOpenPlayerScopedStream({ identityMode: "shared-secret" }), false, "unknown identity modes stay refused");
assert.equal(parseCommand({ kind: "command.shop.purchase", command_id: "buy-1", item_id: "armor", quantity: 1 }).ok, true);
assert.equal(parseCommand({ kind: "command.shop.purchase", command_id: "buy-2", item_id: "armor", quantity: -1 }).ok, false);
assert.equal(parseCommand({ kind: "command.chat.send", command_id: "chat-1", scope: "team", body: "" }).ok, false);

// client.features: full list of features the overlay takes over.
const clientFeaturesFixture = JSON.parse(readFileSync(new URL("../packages/protocol/v0/client-features.example.json", import.meta.url), "utf8"));
assert.deepEqual(parseClientFeatures(clientFeaturesFixture).value.features, ["chat-input"]);
assert.equal(parseClientFeatures({ type: "client.features", features: [] }).ok, true, "an empty list withdraws every feature");
assert.equal(parseClientFeatures({ type: "client.features", features: ["Chat-Input"] }).ok, false);
assert.equal(parseClientFeatures({ type: "client.features", features: ["chat-input", "chat-input"] }).ok, false);
assert.equal(parseClientFeatures({ type: "client.features", features: Array.from({ length: 17 }, (_, i) => `f${i}`) }).ok, false);
assert.equal(parseClientFeatures({ type: "client.features", features: ["chat-input"], extra: true }).ok, false);
assert.equal(parseClientFeatures({ type: "client.features" }).ok, false);
assert.equal(parseCommand(clientFeaturesFixture).ok, false, "a features frame is never a command");

// Handshake: session.open proofs and the game-log challenge.
const protocolFixture = (name) => JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}.example.json`, import.meta.url), "utf8"));
const sessionOpenFixture = protocolFixture("session-open");
assert.equal(parseSessionOpen(sessionOpenFixture).ok, true, "proofs is optional");
assert.equal(parseSessionOpen({ ...sessionOpenFixture, proofs: [SESSION_PROOF_GAME_LOG] }).ok, true);
assert.equal(parseSessionOpen(JSON.stringify({ ...sessionOpenFixture, proofs: [] })).ok, true);
assert.equal(parseSessionOpen({ ...sessionOpenFixture, proofs: ["game-log", "game-log"] }).ok, false);
assert.equal(parseSessionOpen({ ...sessionOpenFixture, proofs: ["Game-Log"] }).ok, false);
assert.equal(parseSessionOpen({ ...sessionOpenFixture, proofs: "game-log" }).ok, false);
assert.equal(parseSessionOpen({ ...sessionOpenFixture, proofs: Array.from({ length: 9 }, (_, i) => `p${i}`) }).ok, false);
const challengeFixture = protocolFixture("session-challenge");
assert.deepEqual(parseSessionChallenge(JSON.stringify(challengeFixture)).value, challengeFixture);
assert.equal(parseSessionChallenge({ ...challengeFixture, method: "openid" }).ok, false, "an unknown method cannot be answered");
assert.equal(parseSessionChallenge({ ...challengeFixture, expires_in_ms: 0 }).ok, false);
assert.equal(parseSessionChallenge({ ...challengeFixture, challenge_id: "short" }).ok, false);
assert.equal(parseSessionChallenge({ ...challengeFixture, nonce: "never-on-the-socket" }).ok, false);
assert.equal(parseSessionChallenge("not json").ok, false);
const proofFixture = protocolFixture("session-proof");
assert.deepEqual(parseSessionProof(proofFixture).value, proofFixture);
assert.equal(parseSessionProof({ ...proofFixture, response: "has space in it" }).ok, false);
assert.equal(parseSessionProof({ ...proofFixture, extra: 1 }).ok, false);
assert.equal(parseSessionProof(sessionOpenFixture).ok, false);
const proofLine = formatGameLogProof(proofFixture.challenge_id, proofFixture.response);
assert.equal(proofLine, "SLGO-PROOF q8Zc1rT0aXw Vb3kN9sQ2LmP7xYt0cRw4e");
const gameLog = [
  "[FROM SERVER] 初始资金 +$800",
  `[FROM SERVER] ${formatGameLogProof("oldChallenge1", "AAAAAAAAAAAAAAAAAAAAAA")}`,
  `[FROM SERVER] ${proofLine}`,
  "Unloading 3 Unused Serialized files",
].join("\r\n");
assert.equal(findGameLogProof(gameLog, proofFixture.challenge_id), proofFixture.response, "the line of this challenge, not an older one");
assert.equal(findGameLogProof(gameLog, "unknownChall"), null);
assert.equal(findGameLogProof(gameLog, proofFixture.challenge_id), proofFixture.response, "repeatable: the pattern keeps no state between calls");

// Chat history events.
const chatEnvelope = (type, payload) => ({ protocol_version: 0, schema_version: 1, event_id: "evt-chat", server_id: "s", instance_id: "i", sequence: 3, type, sent_at: "2026-09-29T08:00:00Z", payload });
const chatMessage = { message_id: "chat-1", scope: "team", sender_id: "76561198000000002", sender_name: "Vega", team_id: "team-a", role: "ntf", body: "B <site>", sent_at: "2026-09-29T08:00:00Z" };
assert.equal(parseEvent(chatEnvelope("chat.message", chatMessage)).ok, true, "command_id is optional");
assert.equal(parseEvent(chatEnvelope("chat.message", { ...chatMessage, command_id: null })).ok, true);
assert.equal(parseEvent(chatEnvelope("chat.message", { ...chatMessage, command_id: "chat-7f3a" })).value.payload.command_id, "chat-7f3a");
assert.equal(parseEvent(chatEnvelope("chat.message", { ...chatMessage, command_id: " " })).ok, false);
const notice = { notice_id: "notice-1", segments: [{ text: "击杀奖励 ", tone: "default" }, { text: "+300$", tone: "money" }], sent_at: "2026-09-29T08:00:00Z" };
assert.equal(parseEvent(chatEnvelope("chat.notice", notice)).value.type, "chat.notice");
assert.equal(parseEvent(chatEnvelope("chat.notice", { ...notice, segments: [] })).ok, false);
assert.equal(parseEvent(chatEnvelope("chat.notice", { ...notice, segments: Array.from({ length: 9 }, () => ({ text: "a", tone: "default" })) })).ok, false);
assert.equal(parseEvent(chatEnvelope("chat.notice", { ...notice, segments: [{ text: "", tone: "default" }] })).ok, false);
assert.equal(parseEvent(chatEnvelope("chat.notice", { ...notice, segments: [{ text: "a", tone: "gold" }] })).ok, false);
assert.equal(parseEvent(chatEnvelope("chat.notice", { ...notice, segments: [{ text: "a".repeat(300), tone: "default" }, { text: "a".repeat(213), tone: "muted" }] })).ok, false, "at most 512 characters");
assert.equal(parseEvent(chatEnvelope("chat.notice", { ...notice, notice_id: "" })).ok, false);
assert.equal(parseEvent(chatEnvelope("future.event", {})).error.code, "unsupported-event-type");

{
  // hud.messages / round.result (packages/protocol/v0/README.md "HUD messages and round result").
  const readExample = (name) => JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}.example.json`, import.meta.url), "utf8"));
  const hudExample = readExample("hud-messages");
  const resultExample = readExample("round-result");
  const parsedHud = parseEvent(hudExample);
  assert.equal(parsedHud.ok, true, "the v0 hud.messages example parses");
  assert.equal(parsedHud.value.payload.alert.countdown_remaining_ms, 58_000);
  assert.deepEqual(parsedHud.value.payload.progress.progress, { remaining_ms: 2765, total_ms: 7000 });
  const parsedResult = parseEvent(resultExample);
  assert.equal(parsedResult.ok, true, "the v0 round.result example parses");
  assert.equal(parsedResult.value.payload.panel.mvp.reason_text, "最多击杀MVP（3杀）");
  assert.deepEqual(HUD_TONES, ["default", "success", "warning", "info", "gold", "match_point", "final_round", "ntf_team", "scp_team"]);
  assert.equal(CLIENT_FEATURE_HUD_MESSAGES, "hud-messages");
  assert.equal(CLIENT_FEATURE_WIN_PANEL, "win-panel");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_MESSAGES, CLIENT_FEATURE_WIN_PANEL] }).ok, true);

  const hud = hudExample.payload;
  const withHud = (payload) => ({ ...hudExample, payload });
  const withAlert = (alert) => withHud({ ...hud, alert: { ...hud.alert, ...alert } });
  const withProgress = (progress) => withHud({ ...hud, progress: { ...hud.progress, progress } });
  assert.equal(parseEvent({ ...hudExample, sent_at: undefined }).error.code, "invalid-envelope", "hud.messages requires sent_at");
  assert.equal(parseEvent(withHud({ progress: null, alert: null, hint_high: null, hint_low: null })).ok, true, "an empty board is valid");
  assert.equal(parseHudMessages({ progress: null, alert: null, hint_high: null }).ok, false, "every slot is required");
  assert.equal(parseHudMessages({ ...hud, extra: null }).ok, false, "unknown slot");
  assert.equal(parseEvent(withAlert({ extra: 1 })).ok, false, "unknown message field");
  assert.equal(parseEvent(withHud({ ...hud, alert: { ...hud.alert, progress: { remaining_ms: 1, total_ms: 2 } } })).ok, false, "only the progress slot carries a progress bar");
  assert.equal(parseEvent(withHud({ ...hud, progress: { ...hud.progress, progress: undefined } })).ok, false, "the progress slot needs its bar");
  assert.equal(parseEvent(withProgress({ remaining_ms: 1, total_ms: 2, extra: 0 })).ok, false, "unknown progress field");
  assert.equal(parseEvent(withAlert({ tone: "gold" })).ok, true);
  assert.equal(parseEvent(withAlert({ tone: "red" })).ok, false, "bad tone");
  assert.equal(parseEvent(withAlert({ tone: "matchPoint" })).ok, false, "tones are snake_case");
  assert.equal(parseEvent(withAlert({ countdown_remaining_ms: null })).ok, false, "token without countdown");
  assert.equal(parseEvent(withAlert({ text: "比赛开始", countdown_remaining_ms: 5000 })).ok, false, "countdown without token");
  assert.equal(parseEvent(withAlert({ text: "比赛开始", countdown_remaining_ms: null })).ok, true);
  assert.equal(parseEvent(withProgress({ remaining_ms: 7001, total_ms: 7000 })).ok, false, "progress remaining > total");
  assert.equal(parseEvent(withProgress({ remaining_ms: 0, total_ms: 0 })).ok, false, "total_ms must be positive");
  assert.equal(parseEvent(withProgress({ remaining_ms: 0, total_ms: 7000 })).ok, true);
  for (const bad of [1.5, -1, 86_400_001, "100", true]) {
    assert.equal(parseEvent(withAlert({ countdown_remaining_ms: bad })).ok, false, `countdown ${JSON.stringify(bad)} is rejected`);
    assert.equal(parseEvent(withAlert({ visible_remaining_ms: bad })).ok, false, `visible ${JSON.stringify(bad)} is rejected`);
    assert.equal(parseEvent(withProgress({ remaining_ms: bad, total_ms: 7000 })).ok, false, `progress remaining ${JSON.stringify(bad)} is rejected`);
  }
  assert.equal(parseEvent(withProgress({ remaining_ms: 1000, total_ms: 2000.5 })).ok, false, "non-integer total_ms");
  assert.equal(parseEvent(withAlert({ text: "" })).ok, false, "empty text");
  assert.equal(parseEvent(withAlert({ text: "   " })).ok, false, "blank text");
  assert.equal(parseEvent(withAlert({ text: "赛".repeat(257), countdown_remaining_ms: null })).ok, false, "overlong text");
  assert.equal(parseEvent(withAlert({ text: "赛".repeat(256), countdown_remaining_ms: null })).ok, true, "256 characters fit");
  assert.equal(parseEvent(withAlert({ text: "发电机已被启动。\n离过载还剩 40 秒。", countdown_remaining_ms: null })).ok, true, "line breaks are allowed");
  // Seconds countdown ({seconds_remaining}): same field, one token kind per text.
  assert.equal(parseEvent(withAlert({ text: "离过载还剩 {seconds_remaining} 秒", countdown_remaining_ms: 34_000 })).ok, true, "seconds token with countdown");
  assert.equal(parseEvent(withAlert({ text: "离过载还剩 {seconds_remaining} 秒", countdown_remaining_ms: null })).ok, false, "seconds token without countdown");
  assert.equal(parseEvent(withAlert({ text: "{time_remaining} / {seconds_remaining}", countdown_remaining_ms: 34_000 })).ok, false, "both token kinds");
  assert.equal(parseEvent(withAlert({ key: "SLGO-Alert" })).ok, false, "key outside the catalog pattern");
  assert.equal(parseEvent(withAlert({ key: "A".repeat(97) })).ok, false, "overlong key");
  assert.equal(parseEvent(withAlert({ message_id: "" })).ok, false, "empty message id");

  const panel = resultExample.payload.panel;
  const withPanel = (overrides) => ({ ...resultExample, payload: { panel: { ...panel, ...overrides } } });
  assert.equal(parseEvent({ ...resultExample, sent_at: undefined }).error.code, "invalid-envelope", "round.result requires sent_at");
  assert.equal(parseEvent({ ...resultExample, payload: { panel: null } }).value.payload.panel, null, "panel null ends the panel");
  assert.equal(parseRoundResult({}).ok, false, "panel is required");
  assert.equal(parseRoundResult({ panel: null, extra: 1 }).ok, false, "unknown result field");
  assert.equal(parseEvent(withPanel({ extra: 1 })).ok, false, "unknown panel field");
  assert.equal(parseEvent(withPanel({ mvp: null, subtitle_text: null })).ok, true, "a win without MVP or subtitle");
  assert.equal(parseEvent(withPanel({ title: { text: "回合败北", outcome: "lost" }, mvp: null })).ok, true);
  assert.equal(parseEvent(withPanel({ title: { text: "NTF获胜", outcome: "observer" } })).ok, true);
  assert.equal(parseEvent(withPanel({ title: { text: "回合胜利", outcome: "victory" } })).ok, false, "bad outcome");
  assert.equal(parseEvent(withPanel({ title: { text: "回合胜利", outcome: "won", extra: 1 } })).ok, false, "unknown title field");
  assert.equal(parseEvent(withPanel({ title: { text: "", outcome: "won" } })).ok, false, "empty title");
  assert.equal(parseEvent(withPanel({ winner_team: "team-a" })).ok, false, "winner is a side, not a match team");
  assert.equal(parseEvent(withPanel({ winner_team: null, is_match_end: true, title: { text: "平局", outcome: "draw" } })).ok, true, "a match can end in a draw");
  assert.equal(parseEvent(withPanel({ winner_team: null, is_match_end: false, title: { text: "平局", outcome: "draw" } })).ok, false, "a round cannot be a draw");
  assert.equal(parseEvent(withPanel({ winner_team: null, is_match_end: true })).ok, false, "a draw needs the draw outcome");
  assert.equal(parseEvent(withPanel({ title: { text: "平局", outcome: "draw" } })).ok, false, "the draw outcome needs a draw");
  assert.equal(parseEvent(withPanel({ subtitle_text: "" })).ok, false, "an absent subtitle is null, not empty");
  assert.equal(parseEvent(withPanel({ visible_remaining_ms: 7000.5 })).ok, false, "non-integer hold time");
  assert.equal(parseEvent(withPanel({ visible_remaining_ms: null })).ok, false, "the panel always has a hold time");
  assert.equal(parseEvent(withPanel({ mvp: { ...panel.mvp, display_name: "" } })).ok, false, "mvp with empty name");
  assert.equal(parseEvent(withPanel({ mvp: { ...panel.mvp, reason_text: " " } })).ok, false, "mvp with blank reason");
  assert.equal(parseEvent(withPanel({ mvp: { ...panel.mvp, player_id: "" } })).ok, false, "mvp without player");
  assert.equal(parseEvent(withPanel({ mvp: { ...panel.mvp, music_kit_name: "" } })).ok, false, "an absent music kit is null");
  assert.equal(parseEvent(withPanel({ mvp: { ...panel.mvp, music_kit_name: "收容失效" } })).ok, true);
  assert.equal(parseEvent(withPanel({ mvp: { ...panel.mvp, extra: 1 } })).ok, false, "unknown mvp field");
}

{
  // hud.status (packages/protocol/v0/README.md "HUD status").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/hud-status.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, "the v0 hud.status example parses");
  assert.deepEqual(parsed.value.payload.round_kills, ["default", "grenade", "default"]);
  assert.equal(parseEvent({ ...example, sent_at: undefined }).ok, true, "hud.status has no time fields");
  assert.deepEqual(HUD_RESERVE_ICONS, ["bullet", "shotgun_shell", "revolver_loader"]);
  assert.deepEqual(HUD_KILL_KINDS, ["default", "grenade", "shock"]);
  assert.equal(CLIENT_FEATURE_HUD_MONEY, "hud-money");
  assert.equal(CLIENT_FEATURE_HUD_STATUS, "hud-status");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_MONEY, CLIENT_FEATURE_HUD_STATUS] }).ok, true);
  const status = example.payload;
  const withAmmo = (ammo) => ({ ...status, ammo: { ...status.ammo, ...ammo } });
  assert.equal(parseHudStatus({ ammo: null, round_kills: [] }).ok, true, "unarmed, no kills");
  assert.equal(parseHudStatus({ ammo: null }).ok, false, "round_kills is required");
  assert.equal(parseHudStatus({ round_kills: [] }).ok, false, "ammo is required");
  assert.equal(parseHudStatus({ ...status, extra: 1 }).ok, false, "unknown field");
  assert.equal(parseHudStatus(withAmmo({ extra: 1 })).ok, false, "unknown ammo field");
  assert.equal(parseHudStatus(withAmmo({ clip_max: 0 })).ok, false, "capacity is at least 1");
  assert.equal(parseHudStatus(withAmmo({ clip: 31 })).ok, true, "a chambered round may exceed the capacity");
  assert.equal(parseHudStatus(withAmmo({ clip: -1 })).ok, false);
  assert.equal(parseHudStatus(withAmmo({ reserve: 1.5 })).ok, false);
  assert.equal(parseHudStatus(withAmmo({ reserve: 65_536 })).ok, false);
  assert.equal(parseHudStatus(withAmmo({ reserve_icon: "magazine" })).ok, false);
  assert.equal(parseHudStatus(withAmmo({ reserve_icon: "shotgun_shell" })).ok, true);
  assert.equal(parseHudStatus({ ...status, round_kills: ["headshot"] }).ok, false, "only the three SLGO kinds");
  assert.equal(parseHudStatus({ ...status, round_kills: Array(64).fill("shock") }).ok, true);
  assert.equal(parseHudStatus({ ...status, round_kills: Array(65).fill("default") }).ok, false, "at most 64 kills");
}

{
  // hud.spectating (packages/protocol/v0/README.md "HUD spectating").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/hud-spectating.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, "the v0 hud.spectating example parses");
  assert.equal(parsed.value.payload.target.player_id, "76561198000000002");
  assert.equal(parseEvent({ ...example, sent_at: undefined }).ok, true, "hud.spectating has no time fields");
  assert.equal(CLIENT_FEATURE_HUD_SPECTATING, "hud-spectating");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_STATUS, CLIENT_FEATURE_HUD_SPECTATING] }).ok, true);
  const target = example.payload.target;
  const withTarget = (fields) => ({ target: { ...target, ...fields } });
  assert.deepEqual(parseHudSpectating({ target: null }), { ok: true, value: { target: null } }, "watching nobody");
  assert.equal(parseHudSpectating({}).ok, false, "target is required");
  assert.equal(parseHudSpectating({ target: null, extra: 1 }).ok, false, "unknown field");
  assert.equal(parseHudSpectating(withTarget({ extra: 1 })).ok, false, "unknown target field");
  for (const key of Object.keys(target)) {
    const { [key]: _, ...rest } = target;
    assert.equal(parseHudSpectating({ target: rest }).ok, false, `${key} is required`);
  }
  assert.equal(parseHudSpectating(withTarget({ player_id: " " })).ok, false, "blank player id");
  assert.equal(parseHudSpectating(withTarget({ player_id: "7".repeat(MAX_HUD_SPECTATING_TEXT_LENGTH + 1) })).ok, false, "long player id");
  assert.equal(parseHudSpectating(withTarget({ money: 0 })).ok, true);
  assert.equal(parseHudSpectating(withTarget({ money: -1 })).ok, false);
  assert.equal(parseHudSpectating(withTarget({ money: 1.5 })).ok, false);
  assert.equal(parseHudSpectating(withTarget({ money: "800" })).ok, false);
  assert.equal(parseHudSpectating(withTarget({ item_name: null })).ok, true, "empty hands");
  assert.equal(parseHudSpectating(withTarget({ item_name: "SCP-939" })).ok, true);
  assert.equal(parseHudSpectating(withTarget({ item_name: "" })).ok, false, "blank item name");
  assert.equal(parseHudSpectating(withTarget({ item_name: "x".repeat(MAX_HUD_SPECTATING_TEXT_LENGTH + 1) })).ok, false, "long item name");
  assert.equal(parseHudSpectating(withTarget({ ammo: null })).ok, true, "no firearm");
  assert.equal(parseHudSpectating(withTarget({ ammo: { ...target.ammo, clip_max: 0 } })).ok, false, "ammo follows hud.status");
  assert.equal(parseHudSpectating(withTarget({ ammo: { ...target.ammo, extra: 1 } })).ok, false);
  assert.equal(parseHudSpectating(withTarget({ round_kills: ["headshot"] })).ok, false, "kills follow hud.status");
  assert.equal(parseHudSpectating(withTarget({ round_kills: Array(65).fill("default") })).ok, false);
}

{
  // team.menu and the team commands (packages/protocol/v0/README.md "Team menu").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/team-menu.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, "the v0 team.menu example parses");
  assert.deepEqual(parsed.value.payload, { menu: { session_id: "7", forced: false } });
  assert.equal(parseEvent({ ...example, sent_at: undefined }).ok, true, "team.menu has no time fields");
  assert.equal(CLIENT_FEATURE_TEAM_SELECT, "team-select");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_SCOREBOARD, CLIENT_FEATURE_TEAM_SELECT] }).ok, true);
  assert.deepEqual(parseTeamMenu({ menu: null }), { ok: true, value: { menu: null } }, "closed");
  assert.equal(parseTeamMenu({ menu: { session_id: "12", forced: true } }).ok, true, "forced");
  assert.equal(parseTeamMenu({}).ok, false, "menu is required");
  assert.equal(parseTeamMenu({ menu: null, extra: 1 }).ok, false, "unknown field");
  assert.equal(parseTeamMenu({ menu: { session_id: "7", forced: false, extra: 1 } }).ok, false, "unknown session field");
  assert.equal(parseTeamMenu({ menu: { session_id: "7" } }).ok, false, "forced is required");
  assert.equal(parseTeamMenu({ menu: { forced: false } }).ok, false, "session id is required");
  assert.equal(parseTeamMenu({ menu: { session_id: 7, forced: false } }).ok, false, "session id is a string");
  assert.equal(parseTeamMenu({ menu: { session_id: "", forced: false } }).ok, false, "blank session id");
  assert.equal(parseTeamMenu({ menu: { session_id: "7a", forced: false } }).ok, false, "decimal digits only");
  assert.equal(parseTeamMenu({ menu: { session_id: "9".repeat(MAX_TEAM_MENU_SESSION_ID_LENGTH), forced: false } }).ok, true);
  assert.equal(parseTeamMenu({ menu: { session_id: "9".repeat(MAX_TEAM_MENU_SESSION_ID_LENGTH + 1), forced: false } }).ok, false, "long session id");
  assert.equal(parseTeamMenu({ menu: { session_id: "7", forced: "no" } }).ok, false, "forced is a boolean");
  assert.deepEqual(TEAM_SELECT_CHOICES, ["ntf", "scp", "spectator", "auto"]);
  for (const name of ["command-team-select", "command-team-close"]) {
    const command = JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}.example.json`, import.meta.url), "utf8"));
    assert.equal(parseCommand(command).ok, true, name);
    const result = parseEvent({ protocol_version: 0, schema_version: 1, event_id: "evt-t", server_id: "s", instance_id: "i", sequence: 9, type: "command.result", payload: { command_id: command.command_id, command_kind: command.kind, status: "rejected", reason: "SCP队伍人数已满。" } });
    assert.equal(result.ok, true, `${name} result`);
  }
  for (const team of TEAM_SELECT_CHOICES) assert.equal(parseCommand({ kind: "command.team.select", command_id: `t-${team}`, team }).ok, true, team);
  assert.equal(parseCommand({ kind: "command.team.select", command_id: "t-1", team: "ct" }).ok, false, "unknown team");
  assert.equal(parseCommand({ kind: "command.team.select", command_id: "t-2" }).ok, false, "team is required");
  assert.equal(parseCommand({ kind: "command.team.close", command_id: "c-1" }).ok, false, "session id is required");
  assert.equal(parseCommand({ kind: "command.team.close", command_id: "c-2", session_id: "x" }).ok, false, "decimal session id");
  assert.equal(parseCommand({ kind: "command.team.close", command_id: "c-3", session_id: "1".repeat(33) }).ok, false, "long session id");
}

{
  // hud.killfeed (packages/protocol/v0/README.md "HUD killfeed").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/hud-killfeed.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, "the v0 hud.killfeed example parses");
  assert.deepEqual(parsed.value.payload.entries.map((entry) => entry.entry_id), ["kill-11", "kill-12", "kill-13", "kill-14"]);
  assert.equal(parseEvent({ ...example, sent_at: undefined }).ok, false, "hud.killfeed needs sent_at");
  assert.equal(CLIENT_FEATURE_HUD_KILLFEED, "hud-killfeed");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_STATUS, CLIENT_FEATURE_HUD_KILLFEED] }).ok, true);
  assert.equal(HUD_KILLFEED_WEAPONS.length, 26, "every SCP:SL kill source plus other");
  assert.equal(new Set(HUD_KILLFEED_WEAPONS).size, HUD_KILLFEED_WEAPONS.length);
  assert.equal(MAX_HUD_KILLFEED_ENTRIES, 16);

  const [scpKill, kill, suicide, selfKill] = example.payload.entries;
  const feed = (...entries) => ({ entries });
  const withKill = (patch) => feed({ ...kill, ...patch });
  const withSuicide = (patch) => feed({ ...suicide, ...patch });
  const player = (patch) => ({ ...kill.killer, ...patch });
  assert.equal(parseHudKillfeed(feed()).ok, true, "a cleared feed");
  assert.equal(parseHudKillfeed({}).ok, false, "entries is required");
  assert.equal(parseHudKillfeed({ entries: [], extra: 1 }).ok, false, "unknown field");
  assert.equal(parseHudKillfeed(feed(...Array.from({ length: 16 }, (_, i) => ({ ...scpKill, entry_id: `kill-${i}` })))).ok, true);
  assert.equal(parseHudKillfeed(feed(...Array.from({ length: 17 }, (_, i) => ({ ...scpKill, entry_id: `kill-${i}` })))).ok, false, "at most 16 entries");
  assert.equal(parseHudKillfeed(feed(kill, { ...scpKill, entry_id: kill.entry_id })).ok, false, "entry ids are unique");
  assert.equal(parseHudKillfeed(withKill({ extra: 1 })).ok, false, "unknown entry field");
  assert.equal(parseHudKillfeed(withKill({ entry_id: "" })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ weapon: "knife" })).ok, false, "weapon is a closed set");
  for (const weapon of HUD_KILLFEED_WEAPONS) assert.equal(parseHudKillfeed(withKill({ weapon })).ok, true, weapon);
  assert.equal(parseHudKillfeed(withKill({ headshot: "yes" })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ viewer: "assister" })).ok, false, "viewer is killer, victim or null");
  assert.equal(parseHudKillfeed(withKill({ viewer: "victim" })).ok, true);
  assert.equal(parseHudKillfeed(withKill({ visible_remaining_ms: 0 })).ok, false, "an entry still on screen has time left");
  assert.equal(parseHudKillfeed(withKill({ visible_remaining_ms: 1.5 })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ killer: player({ player_id: "123" }) })).ok, false, "player ids are SteamID64");
  assert.equal(parseHudKillfeed(withKill({ killer: player({ player_id: null }) })).ok, true, "a dummy has no SteamID");
  assert.equal(parseHudKillfeed(withKill({ killer: player({ display_name: "" }) })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ killer: player({ display_name: "x".repeat(65) }) })).ok, false, "names are at most 64");
  assert.equal(parseHudKillfeed(withKill({ killer: player({ team: "tutorial" }) })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ killer: player({ team: null }) })).ok, true, "an unassigned player");
  assert.equal(parseHudKillfeed(withKill({ killer: player({ extra: 1 }) })).ok, false, "unknown player field");
  assert.equal(parseHudKillfeed(withKill({ killer: { player_id: null, display_name: "x" } })).ok, false, "team is required");
  assert.equal(parseHudKillfeed(withKill({ assister: { ...kill.victim } })).ok, false, "the assister is not the victim");
  assert.equal(parseHudKillfeed(withKill({ victim: { ...kill.killer } })).ok, false, "the killer is not the victim");
  assert.equal(parseHudKillfeed(withSuicide({ assister: kill.assister })).ok, false, "a suicide has no assist");
  assert.equal(CLIENT_FEATURE_HUD_KILLFEED_FLASH_ASSIST, "hud-killfeed-flash-assist");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_KILLFEED, CLIENT_FEATURE_HUD_KILLFEED_FLASH_ASSIST] }).ok, true);
  assert.equal(parseHudKillfeed(withKill({ assisted_flash: true })).ok, true, "a flash assist (optional key)");
  assert.equal(parseHudKillfeed(withKill({ assisted_flash: false })).ok, false, "assisted_flash is written only as true");
  assert.equal(parseHudKillfeed(withKill({ assisted_flash: "yes" })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ assister: null, assisted_flash: true })).ok, false, "a flash assist needs an assister");
  assert.equal(parseHudKillfeed(withSuicide({ assisted_flash: true })).ok, false, "a suicide has no assist");
  assert.equal(parseHudKillfeed(withKill({ assisted_flash: true, extra: 1 })).ok, false, "other unknown keys stay rejected");
  assert.equal(CLIENT_FEATURE_HUD_KILLFEED_MODIFIERS, "hud-killfeed-modifiers");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_KILLFEED, CLIENT_FEATURE_HUD_KILLFEED_MODIFIERS] }).ok, true);
  assert.deepEqual([...HUD_KILLFEED_ASSIST_KINDS], ["flash", "scp173", "scp3114", "scp079"]);
  for (const assist_kind of HUD_KILLFEED_ASSIST_KINDS) assert.equal(parseHudKillfeed(withKill({ assist_kind })).ok, true, `assist_kind ${assist_kind}`);
  assert.equal(parseHudKillfeed(withKill({ assist_kind: "damage" })).ok, false, "assist_kind is a closed set; a damage assist has none");
  assert.equal(parseHudKillfeed(withKill({ assist_kind: null })).ok, false, "assist_kind is omitted, not null");
  assert.equal(parseHudKillfeed(withKill({ assister: null, assist_kind: "scp173" })).ok, false, "an assist icon needs an assister");
  assert.equal(parseHudKillfeed(withSuicide({ assist_kind: "flash" })).ok, false, "a suicide has no assist icon");
  assert.equal(parseHudKillfeed(withKill({ assist_kind: "flash", assisted_flash: true })).ok, false, "assist_kind and the legacy assisted_flash never appear together");
  assert.equal(parseHudKillfeed(withKill({ attacker_blind: true })).ok, true, "a blind killer (optional key)");
  assert.equal(parseHudKillfeed(withKill({ attacker_blind: false })).ok, false, "attacker_blind is written only as true");
  assert.equal(parseHudKillfeed(withSuicide({ attacker_blind: true })).ok, false, "a suicide has no blind killer");
  assert.equal(parseHudKillfeed(feed({ ...selfKill, attacker_blind: true })).ok, false, "a self-kill has no blind killer");
  assert.equal(parseHudKillfeed(withKill({ attacker_blind: true, assist_kind: "scp3114", headshot: true })).ok, true, "every modifier at once");
  assert.equal(parseHudKillfeed(withKill({ attacker_blind: true, assisted_flash: true })).ok, true, "blind with the legacy flash assist");
  assert.equal(parseHudKillfeed(withSuicide({ headshot: true })).ok, false, "a suicide has no headshot");
  assert.equal(parseHudKillfeed(withSuicide({ weapon: "ak" })).ok, false, "a suicide has no weapon");
  assert.equal(parseHudKillfeed(withSuicide({ viewer: "killer" })).ok, false, "a suicide has no killer to be");
  assert.equal(parseHudKillfeed(withSuicide({ viewer: "victim" })).ok, true);
  assert.equal(parseHudKillfeed(feed(selfKill)).ok, true, "a self-kill names the victim as its killer");
  assert.equal(parseHudKillfeed(feed({ ...selfKill, killer: scpKill.killer })).ok, false, "a suicide's killer is the victim themself");
  assert.equal(parseHudKillfeed(feed({ ...selfKill, killer: { ...selfKill.victim, team: "scp" } })).ok, false);
  assert.equal(parseHudKillfeed(withKill({ killer: null })).ok, false, "only a suicide may have no killer");
  assert.equal(parseHudKillfeed(withKill({ suicide: "no" })).ok, false);
  const { suicide: _dropped, ...withoutFlag } = kill;
  assert.equal(parseHudKillfeed(feed(withoutFlag)).ok, false, "suicide is required");
}

{
  // scoreboard.snapshot (packages/protocol/v0/README.md "Scoreboard").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/scoreboard-snapshot.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, "the v0 scoreboard.snapshot example parses");
  assert.equal(parsed.value.payload.players.length, 2);
  assert.equal(parseEvent({ ...example, sent_at: undefined }).ok, false, "scoreboard.snapshot needs sent_at");
  assert.equal(CLIENT_FEATURE_SCOREBOARD, "scoreboard");
  assert.equal(parseClientFeatures({ type: "client.features", features: [CLIENT_FEATURE_HUD_KILLFEED, CLIENT_FEATURE_SCOREBOARD] }).ok, true);
  assert.deepEqual(SCOREBOARD_ROUND_REASONS, ["elimination", "generator_activated", "generator_deactivated", "time_expired"]);

  const board = example.payload;
  const [human, bot] = board.players;
  const ok = (patch) => parseScoreboardSnapshot({ ...board, ...patch }).ok;
  const withStats = (patch) => ok({ players: [{ ...human, ntf: { ...human.ntf, ...patch } }] });
  const withPlayer = (patch) => ok({ players: [{ ...human, ...patch }] });
  const withRound = (patch) => ok({ rounds: [{ ...board.rounds[0], ...patch }] });
  assert.equal(ok({ rounds: [], players: [], loss_bonus: null, halftime_after_round: null }), true, "a match before its first round, casual rules");
  assert.equal(ok({ extra: 1 }), false, "unknown field");
  const { players: _players, ...withoutPlayers } = board;
  assert.equal(parseScoreboardSnapshot(withoutPlayers).ok, false, "players is required");
  assert.equal(ok({ mode_name: "" }), false);
  assert.equal(ok({ mode_name: "x".repeat(65) }), false, "mode name is at most 64");
  assert.equal(ok({ mode_icon: "wingman" }), false, "mode icon is a closed set");
  assert.equal(ok({ elapsed_ms: -1 }), false);
  assert.equal(ok({ elapsed_ms: 1.5 }), false);
  assert.equal(ok({ max_rounds: 0 }), false);
  assert.equal(ok({ max_rounds: 65 }), false, "at most 64 rounds");
  assert.equal(ok({ max_rounds: 14 }), true, "rounds within max_rounds");
  assert.equal(ok({ max_rounds: 13, score_to_win: 7 }), false, "a round beyond max_rounds");
  assert.equal(ok({ score_to_win: 0 }), false);
  assert.equal(ok({ score_to_win: 25 }), false, "score to win within max_rounds");
  assert.equal(ok({ halftime_after_round: 24 }), false, "halftime before the last round");
  assert.equal(ok({ halftime_after_round: 0 }), false);
  assert.equal(ok({ rounds: [board.rounds[1], board.rounds[0]] }), false, "rounds in increasing order");
  assert.equal(ok({ rounds: [board.rounds[0], board.rounds[0]] }), false, "round numbers are unique");
  assert.equal(withRound({ round: 0 }), false);
  assert.equal(withRound({ winner_team_id: "team-c" }), false);
  assert.equal(withRound({ winner_role: "spectator" }), false);
  for (const reason of SCOREBOARD_ROUND_REASONS) assert.equal(withRound({ reason }), true, reason);
  assert.equal(withRound({ reason: "bomb" }), false, "reason is a closed set");
  assert.equal(withRound({ extra: 1 }), false, "unknown round field");
  assert.equal(ok({ loss_bonus: { "team-a": 4, "team-b": 0 } }), true);
  assert.equal(ok({ loss_bonus: { "team-a": 5, "team-b": 0 } }), false, "loss bonus levels 0-4");
  assert.equal(ok({ loss_bonus: { "team-a": 1 } }), false, "both teams");
  assert.equal(ok({ players: [human, { ...bot, player_id: human.player_id }] }), false, "player ids are unique");
  assert.equal(ok({ players: Array.from({ length: MAX_SCOREBOARD_PLAYERS }, (_, i) => ({ ...bot, player_id: `dummy-${i}` })) }), true);
  assert.equal(ok({ players: Array.from({ length: MAX_SCOREBOARD_PLAYERS + 1 }, (_, i) => ({ ...bot, player_id: `dummy-${i}` })) }), false, "at most 64 players");
  assert.equal(withPlayer({ player_id: "" }), false);
  assert.equal(withPlayer({ ping_ms: null }), true, "unknown ping");
  assert.equal(withPlayer({ ping_ms: 1000 }), false, "ping is at most 999");
  assert.equal(withPlayer({ ping_ms: 12.5 }), false);
  assert.equal(withPlayer({ is_bot: "no" }), false);
  assert.equal(withPlayer({ extra: 1 }), false, "unknown player field");
  assert.equal(withStats({ shots_hit: human.ntf.shots_fired + 1 }), false, "hits within shots");
  assert.equal(withStats({ shots_fired: 0, shots_hit: 0 }), true, "no shots fired");
  assert.equal(withStats({ utility_damage: human.ntf.damage + 1 }), false, "utility damage within damage");
  assert.equal(withStats({ deaths: -1 }), false);
  assert.equal(withStats({ mvps: 0.5 }), false);
  assert.equal(withStats({ extra: 1 }), false, "unknown stats field");
  const { enemies_flashed: _flashed, ...partialStats } = human.ntf;
  assert.equal(withPlayer({ scp: partialStats }), false, "every stat is required");

  // The plugin's IPC v1 fixtures are authoritative for the wire shape; the sibling checkout is optional for this repo.
  const backendDir = new URL("../../slgo-backend/protocol/ipc/v1/", import.meta.url);
  if (existsSync(backendDir)) {
    for (const name of ["publish-scoreboard-snapshot.example.json", "publish-scoreboard-snapshot-casual.example.json"]) {
      const publish = JSON.parse(readFileSync(new URL(name, backendDir), "utf8"));
      assert.equal(parseScoreboardSnapshot(publish.payload).ok, true, `slgo-backend ${name} parses`);
    }
    const semantic = new URL("invalid/semantic/", backendDir);
    const invalid = readdirSync(semantic).filter((name) => name.startsWith("publish-scoreboard-"));
    assert.ok(invalid.length >= 5, "slgo-backend scoreboard semantic fixtures");
    for (const name of invalid) {
      const publish = JSON.parse(readFileSync(new URL(name, semantic), "utf8"));
      assert.equal(parseScoreboardSnapshot(publish.payload).ok, false, `slgo-backend ${name} is rejected`);
    }
  }
}

{
  // instance.ended (packages/protocol/v0/README.md "Instance end").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/instance-ended.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, "the v0 instance.ended example parses");
  assert.equal(parsed.value.payload.reason, "server-restart");
  assert.equal(parseEvent({ ...example, sent_at: undefined }).ok, false, "instance.ended needs sent_at");
  assert.deepEqual(INSTANCE_END_REASONS, ["round-restart", "server-restart", "server-shutdown", "server-stopped", "plugin-disabled", "lost"]);
  assert.equal(parseInstanceEnded({ reason: "a-future-reason" }).ok, true, "an unknown reason is still a valid frame");
  assert.equal(knownInstanceEndReason("a-future-reason"), null, "and reads as unspecified");
  assert.equal(knownInstanceEndReason("server-shutdown"), "server-shutdown");
  assert.equal(parseInstanceEnded({ reason: "" }).ok, false);
  assert.equal(parseInstanceEnded({ reason: "x".repeat(65) }).ok, false, "at most 64 characters");
  assert.equal(parseInstanceEnded({}).ok, false, "reason is required");
  assert.equal(parseInstanceEnded({ reason: "lost", extra: 1 }).ok, false, "unknown field");
}

{
  // Every scripted mock HUD scene is a valid plugin frame at any moment, for both sides.
  for (const viewerRole of ["ntf", "scp"]) {
    for (const scene of HUD_SCENES) {
      const loopMs = hudSceneLoopMs(scene, viewerRole);
      for (const elapsedMs of [0, 999, 1_500, 2_999, 3_000, 5_000, 6_999, 7_000, 9_000, 45_000, 60_000]) {
        const frame = createHudSceneFrame(scene, viewerRole, elapsedMs, 3);
        assert.equal(parseHudMessages(frame.messages).ok, true, `${scene} messages at ${elapsedMs} ms (${viewerRole})`);
        assert.equal(parseRoundResult(frame.result).ok, true, `${scene} result at ${elapsedMs} ms (${viewerRole})`);
        assert.equal(parseHudKillfeed(frame.killfeed).ok, true, `${scene} killfeed at ${elapsedMs} ms (${viewerRole})`);
      }
      if (scene === "none") assert.equal(loopMs, null);
    }
  }
  assert.equal(readHudScene("timeout"), "timeout");
  assert.equal(readHudScene("bogus"), "none");
  assert.equal(readHudScene(null), "none");
  const win = createHudSceneFrame("win-mvp-kills", "scp", 0);
  assert.equal(win.result.panel.winner_team, "scp");
  assert.equal(win.result.panel.visible_remaining_ms, 7_000);
  assert.equal(createHudSceneFrame("win-mvp-kills", "scp", 2_500).result.panel.visible_remaining_ms, 4_500);
  assert.equal(createHudSceneFrame("win-mvp-kills", "scp", 7_000).result.panel, null, "the panel ends after the plugin hold time");
  assert.equal(createHudSceneFrame("lost", "ntf", 0).result.panel.winner_team, "scp");
  assert.equal(createHudSceneFrame("match-draw", "ntf", 0).result.panel.title.outcome, "draw");
  const timeout = createHudSceneFrame("timeout", "ntf", 1_500).messages.alert;
  assert.equal(timeout.countdown_remaining_ms, 56_500);
  assert.notEqual(timeout.message_id, createHudSceneFrame("timeout", "ntf", 2_500).messages.alert.message_id, "a countdown rewrite is a new board write");
  const progress = createHudSceneFrame("generator-shutdown-progress", "scp", 4_235).messages.progress;
  assert.deepEqual(progress.progress, { remaining_ms: 2_765, total_ms: 7_000 });
  assert.equal(createHudSceneFrame("hint-low-keycard", "ntf", 6_000).messages.hint_low, null, "a low hint lives six seconds");
}

const minimapFrame = {
  minimap_schema_version: 6, map_id: "map-1", visibility_revision: 1,
  viewer: { player_id: "p1", team_id: "team-a", is_alive: true },
  viewpoint: null, scoreboard_visible: false,
  positions: [{ player_id: "p1", team_id: "team-a", role: "ntf", visibility: "self", status: "live", status_age_ms: 0, has_commander_keycard: false, x: 0, y: -100, z: 0, yaw_degrees: 0, zone: "HeavyContainment", room_id: null }],
  commander_keycard: null,
};
const minimap = parseMinimapPositions(minimapFrame);
assert.equal(minimap.ok, true);
assert.equal(parseMinimapPositions({ ...minimapFrame, positions: [{ ...minimapFrame.positions[0], visibility: "omniscient" }] }).ok, false);
assert.equal(parseMinimapPositions({ ...minimapFrame, positions: [{ ...minimapFrame.positions[0], x: Number.NaN }] }).ok, false);
assert.equal(parseShopSnapshot({ balance: 100, window_open: true, items: [{ item_id: "bad", name: "Bad", price: -1, quantity: 1, purchasable: true }] }).ok, false);
assert.equal(parseShopSnapshot({
  balance: 100,
  window_open: true,
  categories: [{ id: "equipment", label: "装备", order: 1 }],
  items: [{ item_id: "armor", name: "Armor", price: 50, quantity: null, category_id: "unknown", owned_quantity: 0, purchasable: true }],
}).ok, true, "unknown category assignment remains a valid plugin payload");
{
  const item = { item_id: "armor", name: "Armor", price: 50, quantity: null, purchasable: true };
  assert.equal(parseShopSnapshot({ balance: 100, window_open: true, items: [{ ...item, owner_player_ids: ["7656119"] }] }).ok, true, "owner ids are a string list");
  assert.equal(parseShopSnapshot({ balance: 100, window_open: true, items: [{ ...item, owner_player_ids: null }] }).ok, true, "owner ids may be null");
  assert.equal(parseShopSnapshot({ balance: 100, window_open: true, items: [{ ...item, owner_player_ids: [""] }] }).ok, false, "owner ids must be non-empty");
  assert.equal(parseShopSnapshot({ balance: 100, window_open: true, items: [{ ...item, owner_player_ids: "7656119" }] }).ok, false, "owner ids must be a list");
}
{
  // Teammate requests (packages/protocol/v0/README.md "Shop teammate requests").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/shop-snapshot-requests.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  assert.deepEqual(parsed.value.payload.requests, example.payload.requests, "requests survive parsing");
  assert.equal(parsed.value.payload.items[1].requested, true);
  const base = example.payload;
  const request = base.requests[0];
  const withRequests = (requests) => parseShopSnapshot({ ...base, requests });
  assert.equal(parseShopSnapshot({ ...base, requests: undefined }).value.requests, undefined, "requests stay optional");
  assert.equal(withRequests([]).ok, true);
  assert.equal(withRequests([{ ...request, extra: 1 }]).ok, false, "request entries refuse unknown keys");
  assert.equal(withRequests([request, { ...request }]).ok, false, "request ids are unique");
  assert.equal(withRequests([{ ...request, request_id: "x".repeat(33) }]).ok, false);
  assert.equal(withRequests([{ ...request, requester_name: " " }]).ok, false);
  assert.equal(withRequests([{ ...request, requester_name: "n".repeat(65) }]).ok, false);
  assert.equal(withRequests([{ ...request, price: -1 }]).ok, false);
  assert.equal(withRequests([{ ...request, purchasable: "yes" }]).ok, false);
  assert.equal(withRequests([{ ...request, category_id: null, icon_url: null, unavailable_reason: null }]).ok, true);
  for (const [icon_url, expected] of [["https://cdn.example/a.svg", "https://cdn.example/a.svg"], ["http://cdn.example/a.svg", null], [false, null]]) {
    const requests = [{ ...request, icon_url }];
    assert.equal(withRequests(requests).value.requests[0].icon_url, expected, `request icon_url ${JSON.stringify(icon_url)}`);
    assert.equal(requests[0].icon_url, icon_url, "the input request is not modified");
  }
  assert.equal(withRequests(Array.from({ length: 65 }, (_, index) => ({ ...request, request_id: String(index) }))).ok, false);
  assert.equal(withRequests({}).ok, false);
  assert.equal(parseShopSnapshot({ ...base, items: [{ ...base.items[0], requestable: "true" }] }).ok, false);
  assert.equal(parseShopSnapshot({ ...base, items: [{ ...base.items[0], requested: 1 }] }).ok, false);
  for (const name of ["command-shop-request", "command-shop-fulfill"]) {
    const command = JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}.example.json`, import.meta.url), "utf8"));
    assert.equal(parseCommand(command).ok, true, name);
    const result = parseEvent({ protocol_version: 0, schema_version: 1, event_id: "evt-r", server_id: "s", instance_id: "i", sequence: 9, type: "command.result", payload: { command_id: command.command_id, command_kind: command.kind, status: "rejected", reason: "资金不足" } });
    assert.equal(result.ok, true, `${name} result`);
  }
  assert.equal(parseCommand({ kind: "command.shop.request", command_id: "r-1", item_id: "" }).ok, false);
  assert.equal(parseCommand({ kind: "command.shop.fulfill", command_id: "f-1" }).ok, false);
  assert.equal(parseCommand({ kind: "command.shop.fulfill", command_id: "f-2", request_id: "1".repeat(33) }).ok, false);
}
{
  // Refunds (packages/protocol/v0/README.md "Shop refunds").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/shop-snapshot-refunds.example.json", import.meta.url), "utf8"));
  const parsed = parseEvent(example);
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  assert.equal(parsed.value.payload.has_refundable, true, "has_refundable survives parsing");
  assert.deepEqual(parsed.value.payload.items.map((item) => item.refundable === true), [false, true, true]);
  const base = example.payload;
  assert.equal(parseShopSnapshot({ ...base, has_refundable: false }).value.has_refundable, false);
  assert.equal("has_refundable" in parseShopSnapshot({ ...base, has_refundable: undefined }).value, false, "older plugins send no flag");
  assert.equal(parseShopSnapshot({ ...base, has_refundable: "true" }).ok, false);
  assert.equal(parseShopSnapshot({ ...base, items: [{ ...base.items[1], refundable: 1 }] }).ok, false);
  for (const name of ["command-shop-refund", "command-shop-refund-all"]) {
    const command = JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}.example.json`, import.meta.url), "utf8"));
    assert.equal(parseCommand(command).ok, true, name);
    for (const result of [{ status: "accepted" }, { status: "rejected" }, { status: "rejected", reason: "退款后背包将超出容量" }]) {
      const event = parseEvent({ protocol_version: 0, schema_version: 1, event_id: "evt-r", server_id: "s", instance_id: "i", sequence: 9, type: "command.result", payload: { command_id: command.command_id, command_kind: command.kind, ...result } });
      assert.equal(event.ok, true, `${name} result`);
    }
  }
  assert.equal(parseCommand({ kind: "command.shop.refund", command_id: "rf-1" }).ok, false, "a refund names its item");
  assert.equal(parseCommand({ kind: "command.shop.refund", command_id: "rf-2", item_id: "" }).ok, false);
  assert.equal(parseCommand({ kind: "command.shop.refund_all", command_id: "" }).ok, false);
}
assert.equal(parseShopSnapshot({
  balance: 100,
  window_open: true,
  categories: [{ id: "equipment", label: "装备", order: 1 }, { id: "equipment", label: "重复", order: 2 }],
  items: [],
}).ok, false, "category ids must be unique");
assert.equal(parseShopSnapshot({
  balance: 100,
  window_open: true,
  categories: [{ id: "equipment", label: "装备", order: 1.5 }],
  items: [],
}).ok, false, "category order must be an integer");

const connection = new MockSidecarConnection();
const verifiedRoute = {
  protocolVersion: 0,
  identityMode: "device-signature",
  steamId: "76561198000000001",
  serverId: "server-a",
  instanceId: "instance-a",
  sidecarEndpoint: "wss://sidecar.example.invalid",
  sessionToken: "token",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
};
await connection.connect(verifiedRoute, { steamId: verifiedRoute.steamId });
assert.equal(connection.receive({ ...baseline, server_id: "server-b" }).ok, false);
assert.equal(connection.receive({ ...baseline, instance_id: "instance-b" }).ok, false);
assert.equal(connection.receive(baseline).ok, true);
await assert.rejects(
  connection.send({ kind: "command.shop.purchase", command_id: "invalid-buy", item_id: "armor", quantity: 0 }),
  /invalid-payload/,
);

const localConnection = new MockSidecarConnection();
await localConnection.connect({ ...verifiedRoute, identityMode: "local-steamid" }, { steamId: verifiedRoute.steamId });
assert.equal(localConnection.getStatus(), "baseline-required", "local-steamid routes open the sidecar stream");
await assert.rejects(localConnection.send({ kind: "command.chat.send", command_id: "early", scope: "team", body: "hi" }), /connection-not-live/);
assert.equal(localConnection.receive(baseline).ok, true);
await localConnection.send({ kind: "command.chat.send", command_id: "local-chat", scope: "team", body: "hi" });
const unknownModeConnection = new MockSidecarConnection();
await assert.rejects(
  unknownModeConnection.connect({ ...verifiedRoute, identityMode: "shared-secret" }, { steamId: verifiedRoute.steamId }),
  /unauthorized/,
);
assert.equal(unknownModeConnection.getStatus(), "unauthorized");
await assert.rejects(
  new MockSidecarConnection().connect(verifiedRoute, { steamId: "76561198000000002" }),
  /route-identity-mismatch/,
);

const discovery = clientSessionReducer(initialClientSessionState, { type: "discover", attempt: 2 });
assert.equal(discovery.status, "discovering");
const routePending = clientSessionReducer(discovery, {
  type: "identity-found",
  attempt: 2,
  identity: { steamId: "76561198000000001" },
});
assert.equal(routePending.status, "route-pending");
assert.equal(clientSessionReducer(routePending, { type: "signed-out", attempt: 1 }), routePending);
assert.equal(statusForRouteError("unsupported-schema"), "incompatible");
assert.equal(statusForRouteError("expired-route"), "stale");

const previewIdentity = { steamId: "76561198000000001", personaName: "Nova" };
const previewControlPlane = {
  async resolveActiveServer(identity, proof) {
    return parseRoute({
      protocol_version: 0,
      type: "control.route.resolved",
      identity_mode: proof.kind,
      steam_id: identity.steamId,
      server_id: "slgo-demo",
      instance_id: "instance-demo-1",
      sidecar_endpoint: "wss://mock.sidecar.invalid/slgo",
      session_token: "mock-session-token",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    });
  },
};
const localProofProvider = new LocalSteamProofProvider();
const localProof = await localProofProvider.getProof(previewIdentity);
assert.equal(getVerificationState(previewIdentity, localProof, localProofProvider)?.kind, "claimed");
assert.equal(getVerificationState(previewIdentity, { kind: "local-steamid", steamId: "76561198000000002" }, localProofProvider)?.kind, "unverified", "a claim for another account is not this player's");
assert.equal(getVerificationState(previewIdentity, null, localProofProvider)?.kind, "unverified");
const verifiedProofProvider = new DevelopmentMockVerifiedProofProvider();
const verifiedProof = await verifiedProofProvider.getProof(previewIdentity);
assert.equal(getVerificationState(previewIdentity, verifiedProof, verifiedProofProvider)?.kind, "verified");

const signedOutActions = [];
await runClientSessionAttempt({
  identity: { getCurrentUser: async () => null },
  proof: localProofProvider,
  controlPlane: previewControlPlane,
  connection: new MockSidecarConnection(),
}, 1, {
  dispatch: (action) => signedOutActions.push(action),
  onEvent: () => undefined,
  isCurrent: () => true,
});
assert.deepEqual(signedOutActions.map((action) => action.type), ["discover", "signed-out"]);

const localActions = [];
await runClientSessionAttempt({
  identity: { getCurrentUser: async () => previewIdentity },
  proof: localProofProvider,
  controlPlane: previewControlPlane,
  connection: new MockSidecarConnection(),
}, 1, {
  dispatch: (action) => localActions.push(action),
  onEvent: () => undefined,
  isCurrent: () => true,
});
assert.equal(localActions.at(-1)?.type, "connected", "a local-steamid session reaches the sidecar");
assert.equal(localActions.at(-1)?.status, "baseline-required");

const liveActions = [];
await runClientSessionAttempt({
  identity: { getCurrentUser: async () => previewIdentity },
  proof: verifiedProofProvider,
  controlPlane: previewControlPlane,
  connection: new MockSidecarConnection([{
    ...baseline,
    server_id: "slgo-demo",
    instance_id: "instance-demo-1",
  }]),
}, 1, {
  dispatch: (action) => liveActions.push(action),
  onEvent: () => undefined,
  isCurrent: () => true,
});
assert.deepEqual(liveActions.map((action) => action.type), ["discover", "identity-found", "route-resolved", "connection-status", "connection-status", "connection-status", "connected"]);
assert.deepEqual(liveActions.filter((action) => action.type === "connection-status").map((action) => action.status), ["connecting", "baseline-required", "live"]);
assert.equal(liveActions.at(-1)?.status, "live");

// The match is over when the instance ended, the player is on no server, or the game is closed; a lost connection keeps it.
for (const status of ["ended", "not-in-game", "game-not-running"]) assert.equal(endsMatch(status), true, status);
for (const status of ["live", "stale", "offline", "unauthorized", "incompatible", "signed-out", "connecting", "baseline-required"]) {
  assert.equal(endsMatch(status), false, status);
}

console.log("contract smoke: ok");

{
  // Update manifest (packages/protocol/v0/README.md "Update manifest").
  const example = JSON.parse(readFileSync(new URL("../packages/protocol/v0/update-manifest.example.json", import.meta.url), "utf8"));
  assert.equal(parseUpdateManifest(example).ok, true, "update manifest example parses");
  const withTarget = (target) => ({ ...example, platforms: { [UPDATE_PLATFORM]: { ...example.platforms[UPDATE_PLATFORM], ...target } } });
  const { min_version: _min, notes: _notes, pub_date: _date, ...minimal } = example;
  assert.equal(parseUpdateManifest(minimal).ok, true, "min_version, notes and pub_date are optional");
  for (const [name, manifest] of [
    ["min_version above version", { ...example, min_version: "0.9.0" }],
    ["pre-release version", { ...example, version: "0.8.0-beta.1" }],
    ["leading zero", { ...example, version: "0.08.0" }],
    ["unknown field", { ...example, channel: "beta" }],
    ["other platform", { ...example, platforms: { ...example.platforms, "darwin-aarch64": example.platforms[UPDATE_PLATFORM] } }],
    ["http url", withTarget({ url: "http://downloads.example.com/slui/SLUI-Setup-0.8.0.exe" })],
    ["empty signature", withTarget({ signature: " " })],
    ["bad pub_date", { ...example, pub_date: "yesterday" }],
  ]) {
    const result = parseUpdateManifest(manifest);
    assert.equal(result.ok, false, `update manifest rejects ${name}`);
    assert.equal(result.error.code, "invalid-update-manifest");
  }
  assert.equal(compareReleaseVersions("0.10.0", "0.9.9"), 1, "versions compare numerically");
  assert.equal(compareReleaseVersions("1.2.3", "1.2.3"), 0);
  assert.equal(compareReleaseVersions("0.7.0", "0.7.1"), -1);
  assert.equal(compareReleaseVersions("0.7", "0.7.0"), null);
}

{
  // Demo replay (packages/protocol/v0/README.md "Demo replay").
  const v0 = (name) => JSON.parse(readFileSync(new URL(`../packages/protocol/v0/${name}`, import.meta.url), "utf8"));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  assert.equal(CLIENT_FEATURE_REPLAY, "replay");

  // replay.state: every example parses as a full event; sent_at is required.
  const stateEvents = ["replay-state.example.json", "replay-state-idle.example.json", "replay-state-loading.example.json", "replay-state-warmup.example.json"].map(v0);
  for (const event of stateEvents) assert.equal(parseEvent(event).ok, true, `${event.event_id} parses`);
  assert.equal(parseEvent({ ...stateEvents[0], sent_at: undefined }).error.code, "invalid-envelope", "replay.state requires sent_at");
  const state = stateEvents[0].payload;
  const rejectsState = (name, mutate) => {
    const payload = clone(state);
    mutate(payload);
    assert.equal(parseReplayState(payload).ok, false, `replay.state rejects ${name}`);
  };
  rejectsState("a missing field", (s) => { delete s.load_error; });
  rejectsState("an unknown field", (s) => { s.extra = 1; });
  rejectsState("playback without a demo", (s) => { s.demo = null; s.pov_slot = null; });
  rejectsState("a demo without playback", (s) => { s.playback = null; });
  rejectsState("a position past the end", (s) => { s.playback = { playing: false, speed: 1, position_ms: s.demo.duration_ms + 1 }; });
  rejectsState("playing at the end", (s) => { s.playback.position_ms = s.demo.duration_ms; });
  rejectsState("a speed below 0.25", (s) => { s.playback.speed = 0.2; });
  rejectsState("a speed above 4", (s) => { s.playback.speed = 4.5; });
  rejectsState("a fractional position", (s) => { s.playback.position_ms = 1.5; });
  rejectsState("a point of view outside the players", (s) => { s.pov_slot = 9; });
  rejectsState("a duplicate slot", (s) => { s.demo.players[1].slot = 0; });
  rejectsState("slot 255", (s) => { s.demo.players[0].slot = 255; });
  rejectsState("a blank name", (s) => { s.demo.players[0].display_name = " "; });
  rejectsState("a kill of an unknown slot", (s) => { s.demo.timeline.kills[0].victim_slot = 9; });
  rejectsState("a killer outside the players", (s) => { s.demo.timeline.kills[0].killer_slot = 9; });
  rejectsState("markers out of order", (s) => { s.demo.timeline.rounds.reverse(); });
  rejectsState("a marker after the end", (s) => { s.demo.timeline.kills[1].at_ms = s.demo.duration_ms + 1; });
  rejectsState("round 0", (s) => { s.demo.timeline.rounds[0].round = 0; });
  rejectsState("an unknown phase", (s) => { s.demo.timeline.rounds[0].phase = "warmup"; });
  rejectsState("a lower-case bombsite", (s) => { s.demo.timeline.generators[0].label = "a"; });
  rejectsState("an unknown generator state", (s) => { s.demo.timeline.generators[0].state = "deactivated"; });
  rejectsState("a pause ending before it starts", (s) => { s.demo.timeline.pauses[0].end_ms = s.demo.timeline.pauses[0].start_ms - 1; });
  rejectsState("overlapping skips", (s) => { s.demo.timeline.skips.push({ start_ms: 11000, end_ms: 20000 }); });
  rejectsState("an empty skip", (s) => { s.demo.timeline.skips[0].end_ms = s.demo.timeline.skips[0].start_ms; });
  rejectsState("a bad match start", (s) => { s.demo.started_at = "yesterday"; });
  rejectsState("a blank load error", (s) => { s.load_error = { match_id: "x", reason: " " }; });
  // The warmup segment (README "Demo replay": timeline.warmup).
  rejectsState("a timeline without warmup", (s) => { delete s.demo.timeline.warmup; });
  rejectsState("a warmup overlapping the first round", (s) => { s.demo.timeline.warmup = { start_ms: 0, end_ms: s.demo.timeline.rounds[0].at_ms + 1 }; });
  rejectsState("an open warmup with rounds", (s) => { s.demo.timeline.warmup = { start_ms: 0, end_ms: null }; });
  rejectsState("a warmup ending before it starts", (s) => { s.demo.timeline.warmup = { start_ms: 5000, end_ms: 4000 }; });
  rejectsState("a warmup past the end", (s) => { s.demo.timeline.warmup = { start_ms: 0, end_ms: s.demo.duration_ms + 1 }; s.demo.timeline.rounds = []; });
  rejectsState("a warmup with an unknown field", (s) => { s.demo.timeline.warmup = { start_ms: 0, end_ms: 1000, label: "warmup" }; });
  rejectsState("a warmup without end_ms", (s) => { s.demo.timeline.warmup = { start_ms: 0 }; });
  const warmupState = stateEvents[3].payload;
  assert.ok(warmupState.demo.timeline.warmup.end_ms <= warmupState.demo.timeline.rounds[0].at_ms, "the warmup example ends before round 1");
  const touching = clone(state);
  touching.demo.timeline.warmup = { start_ms: 0, end_ms: touching.demo.timeline.rounds[0].at_ms };
  assert.equal(parseReplayState(touching).ok, true, "a warmup may end exactly where round 1 starts");
  const inWarmup = clone(state);
  inWarmup.demo.timeline = { ...inWarmup.demo.timeline, warmup: { start_ms: 0, end_ms: null }, rounds: [], kills: [], generators: [], pauses: [] };
  assert.equal(parseReplayState(inWarmup).ok, true, "a recording that ended in warmup has an open warmup and no rounds");
  const paused = clone(state);
  paused.playback = { playing: false, speed: 1, position_ms: paused.demo.duration_ms };
  paused.pov_slot = null;
  paused.demo.timeline.pauses.push({ start_ms: paused.demo.duration_ms - 10, end_ms: null });
  assert.equal(parseReplayState(paused).ok, true, "paused at the end, free camera and an open pause are valid");

  // advanceReplayPosition: the shared clock of the client and the sidecar's cache age.
  const skips = [{ start_ms: 0, end_ms: 12000 }, { start_ms: 50000, end_ms: 60000 }];
  const at = (position_ms, playing = true, speed = 1) => ({ playing, speed, position_ms });
  assert.deepEqual(advanceReplayPosition(at(20000, false), skips, 100000, 5000), at(20000, false), "paused stays put");
  assert.deepEqual(advanceReplayPosition(at(20000), skips, 100000, 0), at(20000), "no time, no change");
  assert.deepEqual(advanceReplayPosition(at(20000, true, 2), skips, 100000, 5000), at(30000, true, 2), "speed scales elapsed time");
  assert.deepEqual(advanceReplayPosition(at(20000, true, 0.25), skips, 100000, 1000), at(20250, true, 0.25), "slow motion");
  assert.deepEqual(advanceReplayPosition(at(0), skips, 100000, 1000), at(13000), "starts after the intro skip");
  assert.deepEqual(advanceReplayPosition(at(45000), skips, 100000, 10000), at(65000), "jumps over a skip on the way");
  assert.deepEqual(advanceReplayPosition(at(45000), skips, 100000, 5000), at(60000), "a skip reached exactly continues at its end");
  assert.deepEqual(advanceReplayPosition(at(95000), skips, 100000, 60000), at(100000, false), "stops at the end");
  assert.deepEqual(advanceReplayPosition(at(95000), [{ start_ms: 98000, end_ms: 100000 }], 100000, 4000), at(100000, false), "a skip to the end stops there");
  assert.deepEqual(advanceReplayPosition(at(20000), [], 100000, 1.7), at(20001), "positions stay whole milliseconds");

  // replayElapsedMs: recording time for HUD durations on a replay server (README "Replay clock").
  assert.equal(replayElapsedMs(at(20000, false), skips, 100000, 5000), 0, "paused: HUD clocks freeze");
  assert.equal(replayElapsedMs(at(20000), skips, 100000, 5000), 5000, "1x runs with the wall clock");
  assert.equal(replayElapsedMs(at(20000, true, 4), skips, 100000, 1000), 4000, "4x runs four times as fast");
  assert.equal(replayElapsedMs(at(20000, true, 0.25), skips, 100000, 1000), 250, "slow motion");
  assert.equal(replayElapsedMs(at(45000), skips, 100000, 10000), 20000, "crossing a skip counts the jump over it");
  assert.equal(replayElapsedMs(at(98000), skips, 100000, 10000), 2000, "nothing past the end");
  assert.equal(replayElapsedMs(at(100000, false), skips, 100000, 10000), 0, "stopped at the end");
  assert.equal(replayElapsedMs(at(20000), skips, 100000, -5), 0, "no negative time");

  // isReplayJump: when clients clear their chat area and the plugin republishes recent chat.
  assert.equal(REPLAY_JUMP_MS, 1000);
  const withPlayback = (base, playback) => ({ ...base, playback: { ...base.playback, ...playback } });
  const playing = withPlayback(state, { playing: true, speed: 2, position_ms: 61000 });
  assert.equal(isReplayJump(playing, 3000, withPlayback(state, { playing: true, speed: 2, position_ms: 67000 })), false, "playing on is no jump");
  assert.equal(isReplayJump(playing, 3000, withPlayback(state, { playing: false, speed: 2, position_ms: 67400 })), false, "pausing (with some latency) is no jump");
  assert.equal(isReplayJump(playing, 3000, withPlayback(state, { playing: true, speed: 2, position_ms: 68000 })), true, "1 s off the clock is a jump");
  assert.equal(isReplayJump(playing, 0, withPlayback(state, { playing: true, speed: 2, position_ms: 51000 })), true, "a seek back 10 s");
  const paused61 = withPlayback(state, { playing: false, speed: 1, position_ms: 61000 });
  assert.equal(isReplayJump(paused61, 60000, withPlayback(paused61, { position_ms: 61008 })), false, "a single step is no jump");
  const idle = stateEvents[1].payload;
  assert.equal(isReplayJump(idle, 0, state), true, "loading a demo is a jump");
  assert.equal(isReplayJump(state, 0, idle), true, "unloading is a jump");
  assert.equal(isReplayJump(idle, 5000, idle), false, "nothing loaded stays put");
  assert.equal(isReplayJump(state, 0, warmupState), true, "another demo is a jump");

  // replay.catalog.
  const catalogEvent = v0("replay-catalog.example.json");
  assert.equal(parseEvent(catalogEvent).ok, true, "the replay.catalog example parses");
  const catalog = catalogEvent.payload;
  const rejectsCatalog = (name, mutate) => {
    const payload = clone(catalog);
    mutate(payload);
    assert.equal(parseReplayCatalog(payload).ok, false, `replay.catalog rejects ${name}`);
  };
  rejectsCatalog("a page past the last", (c) => { c.page = 2; });
  rejectsCatalog("more entries than the page size", (c) => { c.page_size = 2; });
  rejectsCatalog("more entries than the total", (c) => { c.total = 2; });
  rejectsCatalog("a page size above 50", (c) => { c.page_size = 51; });
  rejectsCatalog("entries with an error", (c) => { c.error = "failed"; });
  rejectsCatalog("a duplicate match", (c) => { c.entries[1].match_id = c.entries[0].match_id; });
  rejectsCatalog("an entry without readable", (c) => { delete c.entries[0].readable; });
  rejectsCatalog("a score of one team", (c) => { c.entries[1].score = { "team-a": 1 }; });
  rejectsCatalog("pinned: false in the query", (c) => { c.query.pinned = false; });
  rejectsCatalog("a bad since", (c) => { c.query.since = "last week"; });
  rejectsCatalog("an unknown query field", (c) => { c.query.map = "hid"; });
  assert.equal(parseReplayCatalog({ ...catalog, entries: [], total: 0, error: "读取失败" }).ok, true, "a failed scan has an error and no entries");

  // Commands: every example parses; field rules.
  assert.deepEqual(COMMAND_KINDS.filter(isReplayCommandKind), [...REPLAY_COMMAND_KINDS], "replay kinds are command kinds");
  for (const name of ["catalog", "load", "unload", "control-seek", "control-speed", "control-round", "control-step", "pov", "pov-free", "pin", "unpin"]) {
    const command = v0(`command-replay-${name}.example.json`);
    assert.equal(parseCommand(command).ok, true, `command-replay-${name} parses`);
    assert.equal(parseCommandResult({ command_id: command.command_id, command_kind: command.kind, status: "accepted" }).ok, true, `${command.kind} results parse`);
  }
  const control = (fields) => parseCommand({ kind: "command.replay.control", command_id: "c-1", ...fields }).ok;
  for (const action of ["play", "pause", "toggle", "step"]) assert.equal(control({ action }), true, `${action} needs no fields`);
  assert.equal(control({ action: "play", speed: 1 }), false, "play takes no speed");
  assert.equal(control({ action: "step", frames: -1 }), true, "step back one frame");
  assert.equal(control({ action: "step", frames: 600 }), true);
  assert.equal(control({ action: "step", frames: -600 }), true);
  assert.equal(control({ action: "step", frames: 0 }), false, "zero frames");
  assert.equal(control({ action: "step", frames: 601 }), false, "more than 600 frames");
  assert.equal(control({ action: "step", frames: 1.5 }), false, "whole frames only");
  assert.equal(control({ action: "play", frames: 1 }), false, "only step takes frames");
  assert.equal(control({ action: "speed", speed: 0.25 }), true);
  assert.equal(control({ action: "speed", speed: 4 }), true);
  assert.equal(control({ action: "speed", speed: 5 }), false, "speed above 4");
  assert.equal(control({ action: "speed" }), false, "speed needs a value");
  assert.equal(control({ action: "seek", position_ms: 0 }), true);
  assert.equal(control({ action: "seek", delta_ms: 10000 }), true);
  assert.equal(control({ action: "seek", delta_ms: 0 }), false, "a zero delta");
  assert.equal(control({ action: "seek", position_ms: 1, delta_ms: 1 }), false, "seek takes exactly one target");
  assert.equal(control({ action: "seek", position_ms: -1 }), false, "a negative position");
  assert.equal(control({ action: "round", round: 3 }), true);
  assert.equal(control({ action: "round", round: "prev" }), true);
  assert.equal(control({ action: "round", round: 0 }), false, "round 0");
  assert.equal(control({ action: "round", round: "last" }), false, "an unknown round selector");
  assert.equal(control({ action: "rewind" }), false, "an unknown action");
  const command = (kind, fields) => parseCommand({ kind, command_id: "c-1", ...fields }).ok;
  assert.equal(command("command.replay.pov", { slot: 254 }), true);
  assert.equal(command("command.replay.pov", { slot: 255 }), false, "slot 255");
  assert.equal(command("command.replay.pov", {}), false, "pov needs slot (null for the free camera)");
  assert.equal(command("command.replay.load", { match_id: " " }), false, "a blank match id");
  assert.equal(command("command.replay.unload", { match_id: "x" }), false, "unload takes no fields");
  assert.equal(command("command.replay.pin", { match_id: "x", reason: "a\nb" }), false, "a pin reason is one line");
  assert.equal(command("command.replay.pin", { match_id: "x", reason: "x".repeat(129) }), false, "a pin reason of 129 characters");
  assert.equal(command("command.replay.pin", { match_id: "x" }), false, "pin needs a reason");
  assert.equal(command("command.replay.catalog", { query: {} }), false, "a catalog query needs a page");
  assert.equal(command("command.replay.seek", { position_ms: 1 }), false, "an unknown replay kind");

  // replay.camera (README "Replay camera"): every example parses; cross-field rules and limits.
  for (const name of ["replay-camera.example.json", "replay-camera-idle.example.json"]) assert.equal(parseEvent(v0(name)).ok, true, `${name} parses`);
  const camera = v0("replay-camera.example.json").payload;
  const cameraWith = (mutate) => {
    const payload = structuredClone(camera);
    mutate(payload);
    return parseReplayCamera(payload).ok;
  };
  const rejectsCamera = (label, mutate) => assert.equal(cameraWith(mutate), false, `replay.camera rejects ${label}`);
  const acceptsCamera = (label, mutate) => assert.equal(cameraWith(mutate), true, `replay.camera accepts ${label}`);
  rejectsCamera("a selection that is no shot", (c) => { c.selected = "cam9"; });
  rejectsCamera("a viewed shot named in another case", (c) => { c.viewing = "CAM1"; });
  rejectsCamera("names equal ignoring case", (c) => { c.shots[1].name = "CAM1"; });
  rejectsCamera("a reserved name", (c) => { c.shots[0].name = "Free"; c.selected = "Free"; });
  rejectsCamera("a 17-character name", (c) => { c.shots[1].name = "a".repeat(17); });
  rejectsCamera("a name with a space", (c) => { c.shots[1].name = "cam 2"; });
  rejectsCamera("shots without a recording", (c) => { c.match_id = null; });
  rejectsCamera("shots while the camera file loads", (c) => { c.loading = true; });
  rejectsCamera("keys out of order", (c) => { c.shots[0].keys.reverse(); });
  rejectsCamera("a yaw of 360", (c) => { c.shots[0].keys[0].yaw = 360; });
  rejectsCamera("a pitch of 89", (c) => { c.shots[0].keys[0].pitch = 89; });
  rejectsCamera("a key speed of 0 (null means unchanged)", (c) => { c.shots[0].keys[0].speed = 0; });
  rejectsCamera("a fractional key time", (c) => { c.shots[0].keys[0].at_ms = 58000.5; });
  rejectsCamera("a key without cut", (c) => { delete c.shots[0].keys[0].cut; });
  rejectsCamera("a coordinate past 5000 m", (c) => { c.shots[0].keys[0].x = 5000.5; });
  rejectsCamera("an unknown interp", (c) => { c.shots[0].keys[0].interp = "ease"; });
  rejectsCamera("path aim on a follow shot", (c) => { c.shots[1].aim = { kind: "path" }; });
  rejectsCamera("target_view on an orbit", (c) => { c.shots[3].aim = { kind: "target_view", reverse: false }; });
  rejectsCamera("a follow without throw_speed", (c) => { delete c.shots[1].position.throw_speed; });
  rejectsCamera("a throw speed of 0.1", (c) => { c.shots[1].position.throw_speed = 0.1; });
  rejectsCamera("slot 255", (c) => { c.shots[1].position.slot = 255; });
  rejectsCamera("an orbit period of 0", (c) => { c.shots[3].position.period = 0; });
  rejectsCamera("an orbit around nothing", (c) => { c.shots[3].position.center = { kind: "none" }; });
  rejectsCamera("an object serial of 0", (c) => { c.shots[3].aim.target = { kind: "object", object: "pickup", serial: 0 }; });
  rejectsCamera("an unknown object", (c) => { c.shots[3].aim.target = { kind: "object", object: "ragdoll", serial: 5 }; });
  rejectsCamera("path points out of order", (c) => { c.shots[0].preview_path.reverse(); });
  rejectsCamera("a path point without y", (c) => { delete c.shots[0].preview_path[0].y; });
  rejectsCamera("too many shots", (c) => { c.shots = Array.from({ length: MAX_REPLAY_CAMERA_SHOTS + 1 }, (_, i) => ({ ...camera.shots[2], name: `s${i}` })); c.selected = null; });
  rejectsCamera("too many keys", (c) => { c.shots[0].keys = Array.from({ length: MAX_REPLAY_CAMERA_KEYS + 1 }, (_, i) => ({ ...camera.shots[0].keys[0], at_ms: i })); });
  rejectsCamera("too many path points", (c) => { c.shots[0].preview_path = Array.from({ length: MAX_REPLAY_CAMERA_PATH_POINTS + 1 }, (_, i) => ({ at_ms: i, x: 0, y: 0, z: 0 })); });
  acceptsCamera("the limits exactly", (c) => {
    c.shots = Array.from({ length: MAX_REPLAY_CAMERA_SHOTS }, (_, i) => ({ ...camera.shots[2], name: `s${i}` }));
    c.shots[0] = {
      ...camera.shots[0],
      name: "s0",
      keys: Array.from({ length: MAX_REPLAY_CAMERA_KEYS }, (_, i) => ({ ...camera.shots[0].keys[0], at_ms: i })),
      preview_path: Array.from({ length: MAX_REPLAY_CAMERA_PATH_POINTS }, (_, i) => ({ at_ms: i, x: 0, y: 0, z: 0 })),
    };
    c.selected = "s0";
    c.script = [];
  });
  acceptsCamera("two keys in the same millisecond", (c) => { c.shots[0].keys[1].at_ms = c.shots[0].keys[0].at_ms; });
  acceptsCamera("keys on a follow shot (kept from an earlier path)", (c) => { c.shots[1].keys = structuredClone(camera.shots[0].keys); });
  acceptsCamera("a point and an object target", (c) => {
    c.shots[3].position.center = { kind: "point", x: 1, y: 2, z: 3 };
    c.shots[3].aim.target = { kind: "object", object: "projectile", serial: 65535 };
  });
  acceptsCamera("viewing a shot", (c) => { c.viewing = "orbit-a"; });
  // The camera script (README "Replay camera"): strictly increasing times, shot targets name a shot exactly.
  rejectsCamera("script steps out of order", (c) => { c.script.reverse(); });
  rejectsCamera("two script steps at the same time", (c) => { c.script[1].at_ms = c.script[0].at_ms; });
  rejectsCamera("a step on a shot that does not exist", (c) => { c.script[0].target.shot = "cam9"; });
  rejectsCamera("a step on a shot named in another case", (c) => { c.script[0].target.shot = "CAM1"; });
  rejectsCamera("a step on slot 255", (c) => { c.script[2].target.slot = 255; });
  rejectsCamera("an unknown step target", (c) => { c.script[3].target = { kind: "map" }; });
  rejectsCamera("a free step with a slot", (c) => { c.script[3].target = { kind: "free", slot: 1 }; });
  rejectsCamera("a fractional step time", (c) => { c.script[0].at_ms = 58000.5; });
  rejectsCamera("a step without a target", (c) => { delete c.script[0].target; });
  rejectsCamera("too many script steps", (c) => {
    c.script = Array.from({ length: MAX_REPLAY_CAMERA_SCRIPT_STEPS + 1 }, (_, i) => ({ at_ms: i, target: { kind: "free" } }));
  });
  rejectsCamera("a non-boolean directing", (c) => { c.directing = 1; });
  rejectsCamera("directing without a recording", (c) => { c.match_id = null; c.shots = []; c.selected = null; c.script = []; c.directing = true; });
  rejectsCamera("a script while the camera file loads", (c) => { c.loading = true; c.shots = []; c.selected = null; });
  acceptsCamera("the script limit exactly, directing", (c) => {
    c.script = Array.from({ length: MAX_REPLAY_CAMERA_SCRIPT_STEPS }, (_, i) => ({ at_ms: i * 10, target: { kind: "player", slot: 2 } }));
    c.directing = true;
  });
  {
    // An older plugin sends neither field: [] and false.
    const old = structuredClone(camera);
    delete old.script;
    delete old.directing;
    const parsed = parseReplayCamera(old);
    assert.equal(parsed.ok, true, "replay.camera without script and directing parses");
    assert.deepEqual(parsed.ok && [parsed.value.script, parsed.value.directing], [[], false], "missing script and directing default to [] and false");
    const full = parseReplayCamera(structuredClone(camera));
    assert.equal(full.ok && full.value.script.length, 4, "the example's script survives parsing");
  }
  assert.equal(isReplayCameraName("cam_1-B"), true);
  for (const name of ["", "all", "HERE", "now", "a b", "镜头"]) assert.equal(isReplayCameraName(name), false, `camera name ${JSON.stringify(name)}`);

  // command.replay.camera: every example parses; field rules per action.
  const cameraCommands = readdirSync(new URL("../packages/protocol/v0/", import.meta.url)).filter((file) => file.startsWith("command-replay-camera-"));
  assert.ok(cameraCommands.length >= 9, "camera command examples");
  for (const name of cameraCommands) {
    const command = v0(name);
    assert.equal(parseCommand(command).ok, true, `${name} parses`);
    assert.equal(parseCommandResult({ command_id: command.command_id, command_kind: command.kind, status: "accepted" }).ok, true, `${name} results parse`);
  }
  const cam = (fields) => parseCommand({ kind: "command.replay.camera", command_id: "c-1", ...fields }).ok;
  assert.equal(cam({ action: "create" }), true, "create needs nothing");
  assert.equal(cam({ action: "create", position: "mount" }), false, "create makes path, follow or orbit shots");
  assert.equal(cam({ action: "create", name: "now" }), false, "a reserved name");
  for (const action of ["select", "delete", "view", "preview", "key_clear", "set_path"]) {
    assert.equal(cam({ action, shot: "cam1" }), true, `${action} takes a shot`);
    assert.equal(cam({ action }), false, `${action} needs a shot`);
  }
  for (const action of ["key_goto", "key_set_here", "key_set_now", "key_copy", "key_delete"]) {
    assert.equal(cam({ action, shot: "cam1", index: 0 }), true, `${action} takes an index`);
    assert.equal(cam({ action, shot: "cam1" }), false, `${action} needs an index`);
    assert.equal(cam({ action, shot: "cam1", index: -1 }), false, `${action}: a negative index`);
    assert.equal(cam({ action, shot: "cam1", index: MAX_REPLAY_CAMERA_KEYS }), false, `${action}: an index past the key limit`);
  }
  assert.equal(cam({ action: "rename", shot: "cam1", name: "intro" }), true);
  assert.equal(cam({ action: "rename", shot: "cam1" }), false, "rename needs a name");
  assert.equal(cam({ action: "key_add", shot: "cam1", interp: "hold", cut: true }), true);
  assert.equal(cam({ action: "key_add", shot: "cam1", interp: "hold" }), false, "key_add needs cut");
  assert.equal(cam({ action: "key_step", shot: "cam1", direction: "next" }), true);
  assert.equal(cam({ action: "key_step", shot: "cam1", direction: 1 }), false, "direction is prev or next");
  assert.equal(cam({ action: "key_set_cut", shot: "cam1", index: 0, cut: false }), true);
  assert.equal(cam({ action: "key_set_interp", shot: "cam1", index: 0, interp: "cut" }), false, "cut is not an interp");
  assert.equal(cam({ action: "key_set_speed", shot: "cam1", index: 0, speed: 4 }), true);
  assert.equal(cam({ action: "key_set_speed", shot: "cam1", index: 0, speed: 0 }), false, "speed off is null");
  assert.equal(cam({ action: "key_set_speed", shot: "cam1", index: 0 }), false, "key_set_speed needs speed");
  const setValue = (field, value) => cam({ action: "key_set_value", shot: "cam1", index: 0, field, value });
  assert.equal(setValue("x", -5000), true);
  assert.equal(setValue("x", 5001), false, "x past 5000 m");
  assert.equal(setValue("yaw", -720), true);
  assert.equal(setValue("pitch", 88), true);
  assert.equal(setValue("pitch", 89), false, "pitch past 88");
  assert.equal(setValue("at_ms", 61000), true);
  assert.equal(setValue("at_ms", 1.5), false, "a fractional key time");
  assert.equal(setValue("t", 1), false, "an unknown field");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: 3 }), true, "follow without preset or offsets");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: 3, back: 2, up: 0.5, side: 0 }), true, "follow with offsets");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: 3, back: 2 }), false, "offsets come together");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: 3, preset: "gun", back: 2, up: 0, side: 0 }), false, "a preset or offsets, not both");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: 3, preset: "drone" }), false, "an unknown preset");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: null }), false, "follow needs a slot");
  assert.equal(cam({ action: "throws", shot: "cam1", throws: true }), true, "throws keeps its speed");
  assert.equal(cam({ action: "throws", shot: "cam1", throws: true, throw_speed: 0 }), true, "throw speed 0 = unchanged");
  assert.equal(cam({ action: "throws", shot: "cam1", throws: false, throw_speed: 1 }), false, "no speed when off");
  assert.equal(cam({ action: "orbit", shot: "cam1", center: "here" }), true);
  assert.equal(cam({ action: "orbit", shot: "cam1", center: 1, period: 0.05 }), false, "a period under 0.1 s");
  assert.equal(cam({ action: "orbit", shot: "cam1", center: "there" }), false, "center is a slot or here");
  assert.equal(cam({ action: "set_path", shot: "cam1", aim: "path" }), false, "set_path takes only the shot");
  assert.equal(cam({ action: "set_path", shot: "hErE" }), false, "shot names exclude reserved words regardless of case");
  const orbitSet = { action: "orbit_set", shot: "orbit-a" };
  assert.equal(cam({ ...orbitSet, radius: 0.1, period: -600, height: 50 }), true, "orbit_set accepts file limits");
  assert.equal(cam({ ...orbitSet, height: 0 }), true, "zero height is an edit");
  assert.equal(cam(orbitSet), false, "orbit_set needs at least one number");
  assert.equal(cam({ ...orbitSet, radius: 4, center: 1 }), false, "orbit_set keeps the existing center");
  assert.equal(cam({ ...orbitSet, radius: 4, period: -0.05 }), false, "all members of a patch must be valid");
  assert.equal(cam({ ...orbitSet, height: -50.01 }), false, "the height must fit the file range");
  for (const aim of ["path", "here", "object"]) assert.equal(cam({ action: "aim", shot: "cam1", aim }), true, `aim ${aim}`);
  assert.equal(cam({ action: "aim", shot: "cam1", aim: "slot", slot: 2 }), true);
  assert.equal(cam({ action: "aim", shot: "cam1", aim: "slot" }), false, "aim slot needs a slot");
  assert.equal(cam({ action: "aim", shot: "cam1", aim: "heading" }), true, "heading keeps its pitch");
  assert.equal(cam({ action: "aim", shot: "cam1", aim: "heading", pitch: -12 }), true);
  assert.equal(cam({ action: "aim", shot: "cam1", aim: "view" }), false, "aim view needs reverse");
  assert.equal(cam({ action: "aim", shot: "cam1", aim: "here", slot: 1 }), false, "aim here takes no slot");
  assert.equal(cam({ action: "path_display", on: false }), true);
  assert.equal(cam({ action: "path_display", on: false, shot: "cam1" }), false, "path_display is not per shot");
  assert.equal(cam({ action: "script_add", target: { kind: "shot", shot: "cam1" } }), true);
  assert.equal(cam({ action: "script_add", target: { kind: "player", slot: 3 } }), true);
  assert.equal(cam({ action: "script_add", target: { kind: "free" } }), true);
  assert.equal(cam({ action: "script_add" }), false, "script_add needs a target");
  assert.equal(cam({ action: "script_add", target: { kind: "shot", shot: "now" } }), false, "a reserved shot name");
  assert.equal(cam({ action: "script_add", target: { kind: "free" }, shot: "cam1" }), false, "script actions name no shot");
  for (const action of ["script_set_now", "script_delete"]) {
    assert.equal(cam({ action, index: 0 }), true, `${action} takes an index`);
    assert.equal(cam({ action }), false, `${action} needs an index`);
    assert.equal(cam({ action, index: MAX_REPLAY_CAMERA_SCRIPT_STEPS }), false, `${action}: an index past the step limit`);
  }
  assert.equal(cam({ action: "script_set_time", index: 1, at_ms: 62000 }), true);
  assert.equal(cam({ action: "script_set_time", index: 1, at_ms: -1 }), false, "a negative step time");
  assert.equal(cam({ action: "script_set_time", index: 1 }), false, "script_set_time needs at_ms");
  assert.equal(cam({ action: "script_set_target", index: 1, target: { kind: "free" } }), true);
  assert.equal(cam({ action: "script_set_target", index: 1, target: { kind: "player" } }), false, "a player target needs a slot");
  for (const action of ["script_clear", "script_preview"]) {
    assert.equal(cam({ action }), true, `${action} takes nothing`);
    assert.equal(cam({ action, index: 0 }), false, `${action} takes no index`);
  }
  assert.equal(cam({ action: "script_direct", on: true }), true);
  assert.equal(cam({ action: "script_direct" }), false, "script_direct needs on");
  assert.equal(cam({ action: "play" }), false, "a playback action is not a camera action");
  assert.equal(parseCommand({ kind: "command.replay.control", command_id: "c-1", action: "key_add" }).ok, false, "a camera action is not a playback action");

  // match.snapshot omniscient: both teams' vitals, only without a viewer team; otherwise the old rules.
  const omniscient = v0("match-snapshot-omniscient.example.json");
  assert.equal(parseEvent(omniscient).ok, true, "the omniscient match snapshot parses");
  assert.equal(parseMatchSnapshot({ ...omniscient.payload, viewer_team_id: "team-a" }).ok, false, "omniscient needs viewer_team_id null");
  assert.equal(parseMatchSnapshot({ ...omniscient.payload, omniscient: "yes" }).ok, false, "omniscient is a boolean");
  assert.equal(parseMatchSnapshot({ ...omniscient.payload, omniscient: false }).ok, false, "without omniscient, vitals stay viewer-team only");
  const { omniscient: _flag, ...plain } = omniscient.payload;
  assert.equal(parseMatchSnapshot(plain).ok, false, "absent omniscient is false");
  const teamView = v0("match-snapshot.example.json").payload;
  assert.equal(parseMatchSnapshot({ ...teamView, omniscient: false }).ok, true, "omniscient: false keeps a team view valid");

  // The plugin's IPC v1 fixtures, when the sibling checkout is present.
  const backendDir = new URL("../../slgo-backend/protocol/ipc/v1/", import.meta.url);
  if (existsSync(backendDir)) {
    const examples = readdirSync(backendDir).filter((name) => /^publish-(replay-|match-snapshot-omniscient)/.test(name));
    assert.ok(examples.length >= 6, "slgo-backend replay publish fixtures");
    for (const name of examples) {
      const publish = JSON.parse(readFileSync(new URL(name, backendDir), "utf8"));
      const parse = { "replay.state": parseReplayState, "replay.catalog": parseReplayCatalog, "replay.camera": parseReplayCamera, "match.snapshot": parseMatchSnapshot,
        "replay.hud": (payload) => parseEvent({ ...v0("replay-hud.example.json"), payload }) }[publish.event_type];
      assert.equal(parse(publish.payload).ok, true, `slgo-backend ${name} parses`);
    }
    const semantic = new URL("invalid/semantic/", backendDir);
    const invalid = readdirSync(semantic).filter((name) => /^publish-(replay-|match-snapshot-omniscient)/.test(name));
    assert.ok(invalid.length >= 13, "slgo-backend replay semantic fixtures");
    for (const name of invalid) {
      const publish = JSON.parse(readFileSync(new URL(name, semantic), "utf8"));
      const parse = { "replay.state": parseReplayState, "replay.catalog": parseReplayCatalog, "replay.camera": parseReplayCamera, "match.snapshot": parseMatchSnapshot }[publish.event_type];
      assert.equal(parse(publish.payload).ok, false, `slgo-backend ${name} is rejected`);
    }
  }
  console.log("contract smoke (demo replay): ok");
}

// Every example in packages/protocol/v0 parses with the parser for its kind, not only those a section above names
// (command, control-route, route-request, route-rejected and shop-snapshot had no test). protocol-schema-check adds
// the schemas.
{
  const files = protocolExampleFiles();
  assert.ok(files.length >= 50, `read ${files.length} examples`);
  for (const name of files) {
    const example = readProtocolFile(name);
    const how = protocolExample(name, example);
    assert.ok(how, `${name}: no parser mapping in scripts/protocol-examples.mjs`);
    const result = how.parse(example);
    assert.equal(result.ok, true, `${name}: ${result.ok ? "" : result.error.message}`);
  }
}

// A team score is a count of won rounds.
{
  const snapshot = readProtocolFile("match-snapshot.example.json");
  const negative = structuredClone(snapshot);
  negative.payload.teams[0].score = -1;
  assert.equal(parseEvent(negative).ok, false, "a negative team score is refused");
  const zero = structuredClone(snapshot);
  zero.payload.teams[0].score = 0;
  assert.equal(parseEvent(zero).ok, true, "a zero score is fine");
}

console.log("contract smoke (every v0 example, team scores): ok");

// Replay HUD settings (README "Replay HUD settings", "HUD hitmarker").
{
  const hud = await import("../src/contracts/index.ts");
  const settings = readProtocolFile("replay-hud.example.json").payload;
  const hudOk = (patch) => hud.parseReplayHud({ ...structuredClone(settings), ...patch }).ok;
  assert.equal(hudOk({}), true, "the example parses");
  assert.equal(hudOk({ hidden: ["top", "top"] }), false, "duplicate hidden component");
  assert.equal(hudOk({ hidden: ["scoreboard"] }), false, "unknown component");
  assert.equal(hudOk({ killfeed: "mine" }), false, "unknown killfeed filter");
  assert.equal(hudOk({ crosshair: 1 }), false, "crosshair is a boolean");
  assert.equal(hudOk({ pov_hud: "free" }), false, "unknown pov mode");
  assert.equal(hud.parseReplayHud({ hidden: [], killfeed: "all", crosshair: false, hitmarker: false }).ok, false, "pov_hud is required");
  assert.equal(hud.parseReplayHud({ ...settings, extra: 1 }).ok, false, "unknown field");
  assert.deepEqual(hud.parseReplayHud(hud.DEFAULT_REPLAY_HUD_SETTINGS), { ok: true, value: hud.DEFAULT_REPLAY_HUD_SETTINGS }, "defaults parse");

  for (const preset of hud.REPLAY_HUD_PRESETS) {
    const applied = { ...hud.REPLAY_HUD_PRESET_SETTINGS[preset], pov_hud: "spectator" };
    assert.equal(hud.parseReplayHud(applied).ok, true, `${preset} settings parse`);
    assert.equal(hud.matchReplayHudPreset(applied), preset, `${preset} matches itself`);
    assert.equal(hud.matchReplayHudPreset({ ...applied, hidden: [...applied.hidden].reverse() }), preset, `${preset}: hidden order does not matter`);
  }
  assert.equal(hud.matchReplayHudPreset(settings), "film-pov", "the example is film-pov");
  assert.equal(hud.matchReplayHudPreset({ ...settings, crosshair: false }), null, "film-pov without the crosshair is custom");
  assert.equal(hud.matchReplayHudPreset(hud.DEFAULT_REPLAY_HUD_SETTINGS), "all", "defaults are all");
  assert.deepEqual(hud.REPLAY_HUD_PRESET_SETTINGS.none.hidden, [...hud.REPLAY_HUD_COMPONENTS], "none hides every component");

  const hit = (payload) => hud.parseHudHitmarker(payload).ok;
  assert.equal(hit({ kind: "regular", size: 1 }), true);
  assert.equal(hit({ kind: "blocked", size: 2.55 }), true, "the native maximum");
  assert.equal(hit({ kind: "regular", size: 0 }), false, "size 0 draws nothing and is not sent");
  assert.equal(hit({ kind: "regular", size: 2.56 }), false, "above the native maximum");
  assert.equal(hit({ kind: "none", size: 1 }), false, "native None is not sent");
  assert.equal(hit({ kind: "regular" }), false, "size is required");

  const spectating = readProtocolFile("hud-spectating-replay.example.json").payload;
  assert.equal(hud.parseHudSpectating(spectating).ok, true, "a target with crosshair parses");
  assert.equal(hud.parseHudSpectating({ target: { ...spectating.target, crosshair: "dot" } }).ok, false, "unknown crosshair");
  const { crosshair: _crosshair, ...withoutCrosshair } = spectating.target;
  assert.equal(hud.parseHudSpectating({ target: withoutCrosshair }).ok, true, "crosshair may be absent");
  const { money: _money, ...withoutMoney } = spectating.target;
  assert.equal(hud.parseHudSpectating({ target: withoutMoney }).ok, false, "the other target fields stay required");

  const camera = readProtocolFile("replay-camera.example.json").payload;
  assert.equal(hud.parseReplayCamera(camera).ok, true, "steps with hud presets parse");
  const badStep = structuredClone(camera);
  badStep.script[2].hud = "film";
  assert.equal(hud.parseReplayCamera(badStep).ok, false, "unknown step hud preset");
  const nullStep = structuredClone(camera);
  nullStep.script[2].hud = null;
  assert.equal(hud.parseReplayCamera(nullStep).ok, false, "a step without a preset omits hud");

  const command = (fields) => hud.parseCommand({ kind: "command.replay.hud", command_id: "h-1", ...fields }).ok;
  for (const preset of hud.REPLAY_HUD_PRESETS) assert.equal(command({ action: "preset", preset }), true, `preset ${preset}`);
  assert.equal(command({ action: "preset", preset: "behind" }), false, "a camera preset is not a HUD preset");
  assert.equal(command({ action: "preset" }), false, "preset needs a preset");
  assert.equal(command({ action: "component", component: "radar", visible: false }), true);
  assert.equal(command({ action: "component", component: "radar" }), false, "component needs visible");
  assert.equal(command({ action: "component", component: "scoreboard", visible: true }), false, "unknown component");
  assert.equal(command({ action: "killfeed", filter: "self" }), true);
  assert.equal(command({ action: "killfeed", filter: true }), false);
  for (const action of ["crosshair", "hitmarker"]) {
    assert.equal(command({ action, on: true }), true, `${action} on`);
    assert.equal(command({ action }), false, `${action} needs on`);
  }
  assert.equal(command({ action: "pov_hud", mode: "spectator" }), true);
  assert.equal(command({ action: "pov_hud", mode: "free" }), false);
  assert.equal(command({ action: "preset", preset: "all", on: true }), false, "unknown field");
  assert.equal(command({ action: "play" }), false, "unknown action");
  const cam = (fields) => hud.parseCommand({ kind: "command.replay.camera", command_id: "c-1", ...fields }).ok;
  assert.equal(cam({ action: "script_set_hud", index: 1, preset: "film-pov" }), true);
  assert.equal(cam({ action: "script_set_hud", index: 1, preset: null }), true, "null clears the step's preset");
  assert.equal(cam({ action: "script_set_hud", index: 1 }), false, "script_set_hud needs a preset or null");
  assert.equal(cam({ action: "script_set_hud", index: 1, preset: "shoulder" }), false, "a follow preset is not a HUD preset");
  assert.equal(cam({ action: "follow", shot: "cam1", slot: 2, preset: "film-pov" }), false, "a HUD preset is not a follow preset");
}

console.log("contract smoke (replay HUD settings): ok");
