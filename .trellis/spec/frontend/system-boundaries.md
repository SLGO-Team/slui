# SLGO System Boundaries

> Product and cross-layer contracts for the SLUI client.

---

## 1. Scope / Trigger

This specification records the product boundary confirmed for the first SLUI
release. It applies to every client feature that consumes SLGO plugin data or
sends an action back to SLGO.

- SLUI is an SLGO-specific Windows client, not a general game overlay.
- The client is open source for auditability.
- The SLGO Backend is closed source and has two deployable roles:
  - a central control plane for identity, presence, routing, and future server
    management;
  - a low-latency sidecar on the same machine as the SLGO game server process.
- Other servers may fork or modify the client and implement their own Backend;
  generic multi-game or multi-plugin support is out of scope.
- Shop and chat semantics belong to the SLGO plugin. SLUI renders and submits
  the plugin-defined state and commands rather than inventing parallel rules.
- A sidecar may accept multiple SLGO server instances on its host. Different
  hosts may run different sidecar deployments; the control plane tells the
  client which sidecar owns the active player session.
- Identity = claimed SteamID + IP binding at the sidecar (owner decision
  2026-09-27, slgo-backend `docs/decisions.md`). SLUI claims the local SteamID
  (`local-steamid`); the control plane routes it without verification; the
  sidecar admits the WebSocket session only if its source address equals the
  player's game-connection address reported by the plugin, and closes it with
  4004 when the player leaves (4001 when their address changes). No pairing codes. The
  identity provider stays replaceable; the other identity modes are reserved
  for stronger proofs.
- Match HUD snapshots are viewer-scoped payloads. The authenticated viewer's
  stable team controls which player records may carry health; React is never
  the authorization boundary for opponent health.

---

## 2. Signatures

The following interfaces are the client-side boundary. Wire names may evolve,
but feature components must depend on these concepts rather than on raw
Tauri or WebSocket calls.

```ts
type SteamIdentity = {
  steamId: string;
  personaName?: string;
  avatarUrl?: string;
};

interface SteamClientIdentity {
  getCurrentUser(): Promise<SteamIdentity | null>;
}

// Tauri-only discovery command; browser preview uses VITE_STEAM_ID.
declare function get_current_steam_identity(): Promise<{ steam_id: string } | null>;

type SteamIdentityProof =
  | { kind: "local-steamid"; steamId: string }
  | { kind: "session-ticket"; ticket: string; appId: number }
  | { kind: "openid"; claimedId: string }
  | { kind: "device-signature"; deviceId: string; signature: string };

type ServerRoute = {
  serverId: string;
  instanceId: string;
  sidecarEndpoint: string;
  sessionToken: string;
  expiresAt: string;
};

interface SlgoControlPlane {
  // Rejections are ParseResult errors; throws only when unreachable.
  resolveActiveServer(identity: SteamIdentity, proof: SteamIdentityProof): Promise<ParseResult<ServerRoute>>;
}

interface SlgoConnection {
  connect(route: ServerRoute, identity: SteamIdentity): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(listener: (event: SlgoEvent) => void): () => void;
  subscribeStatus(listener: (status: ConnectionStatus) => void): () => void;
  subscribeDiagnostic(listener: (diagnostic: MinimapDiagnostic) => void): () => void;
  // A connected session ended without disconnect(); status listeners fire first.
  subscribeFailure(listener: (failure: ConnectionFailure) => void): () => void;
  send(command: SlgoCommand): Promise<void>;
  getStatus(): ConnectionStatus;
}

type ConnectionFailure = {
  status: "offline" | "not-in-game" | "stale" | "ended" | "unauthorized" | "incompatible";
  detail: string;
  retry: "reroute" | "backoff" | "poll" | "none";
  endReason?: InstanceEndReason | null; // `ended` only, from `instance.ended`
};

type MatchSnapshot = {
  viewer_team_id: "team-a" | "team-b" | null;
  state: RoundState;
  round: number;
  max_rounds: number;
  phase_remaining_ms: number;
  phase_paused: boolean;
  generator_remaining_ms?: number | null; // generator overload countdown, null when none runs
  pause_remaining_ms?: number | null;     // tactical pause countdown, null when none runs
  teams: [MatchTeam, MatchTeam];          // viewer-team players may carry `loadout`
};

type MatchSnapshotEvent = ProtocolEnvelope<MatchSnapshot, "match.snapshot"> & {
  sent_at: string;
};

declare function parseMatchSnapshot(payload: unknown): ParseResult<MatchSnapshot>;
```

These are design-level signatures, not permission to expose Backend secrets
or to let components construct arbitrary commands.

Instance end vs. a lost connection: `offline` / `stale` keep every feature's
state, so a reconnect to the same instance shows the last data until the
replayed snapshots arrive. Close code 4003 (`instanceUnavailable`: the plugin
said `goodbye` on a full or soft round restart, server shutdown or plugin
unload, a new instance replaced it, or it never came back) maps to `ended`:
every feature reducer takes a `connection` action and resets to its initial
state on `ended` (panels vanish, shop and chat close), while the session
resolves a new route by itself (`reroute`).

Why it ended comes from the sidecar's `instance.ended` frame, sent right
before the 4003 (protocol README "Instance end"; never from the close reason
text). The connection keeps the reason of an accepted `instance.ended` and
puts it on the 4003 failure (`ConnectionFailure.endReason`; unknown values
read as `null`). `ClientSessionState.endReason` holds it while the session
looks for the next instance:

- `failed(ended)` sets it (`action.endReason ?? state.endReason`: a reroute
  refused with a bare 4003 at open is the same end);
- `failed(not-in-game)` keeps it and keeps status `ended`: the player is on no
  server because that server is restarting or gone. Without a reason the
  session waits as `not-in-game` as before;
- non-live connection progress and quiet steps keep it; `live`, any other
  failure, and a non-quiet `discover` / `signed-out` (manual retry, account
  change) clear it.

`SessionStatusSnapshot.endReason` carries it to the home window
(`ENDED_STATUS`), and `selectRoundHud(state, nowMs, session.endReason)` to the
HUD (`ENDED_STATUS_LABELS`):

| `endReason` | Home label / hint | HUD |
|---|---|---|
| `null` (older sidecar), `round-restart`, `server-restart` | 正在重启 / 服务器重启后自动重连 | `SERVER RESTARTING` |
| `server-shutdown` | 服务器已关闭 / 等待服务器重新上线 | `SERVER CLOSED` |
| `server-stopped` | 服务器已停止 / 等待服务器重新上线 | `SERVER STOPPED` |
| `plugin-disabled` | SLGO 已停用 / 等待服务器重新启用 SLGO | `SLGO DISABLED` |
| `lost` | 服务器失联 / 等待服务器恢复连接 | `SERVER LOST` |

None has a retry button: the session reroutes (and then polls) by itself. The
reasons' authorities (game exit action to LocalAdmin, plugin lifecycle,
operator declaration, sidecar observation) are in the protocol README; SLUI
only displays them.

Game session lifecycle (2026-10-28). A player's match is over in three cases, each from its own authority, and
`endsMatch(status)` (`src/contracts`) is true for exactly these: `ended` (sidecar 4003), `not-in-game` (control plane
route rejection, or sidecar 4004 after the player left the server) and `game-not-running` (Rust's SCPSL.exe process
probe). Every feature reducer resets to its initial state on `endsMatch` — a new feature must too; branch on the
helper, never on `"ended"` alone. Lost connections (`offline`, `stale`, `unauthorized`) keep the state for a reconnect.

- One SCPSL.exe process run is one game session. The overlay reads the probe through `useGameRunning()` (`null` until
  the first answer; always `true` outside Tauri and in the `mock` mode) and passes it to `useClientSession`. While the
  game is closed an attempt only reads the local Steam identity (errors read as none), then reports
  `game-not-running` to the reducer and through `onStatus`: no `discover` step (home never flashes), no proof, route
  or sidecar socket, and no retry timer. The game starting re-runs the attempt effect at once; every run gets a new
  attempt number, so a stale attempt can never pass as the current one.
- On the game's exit Rust also switches the overlay off (see 3.1); the next connection's auto-enable turns it on.
- Home shows `game-not-running` as muted 「未连接」 with the hint 「启动游戏后自动连接」 and no retry button.

---

## 3. Contracts

Every Backend event must carry enough identity and ordering information to
separate server instances and reject stale data:

```json
{
  "schema_version": 1,
  "event_id": "uuid",
  "server_id": "slgo-server-01",
  "instance_id": "uuid",
  "round_id": "uuid-or-null",
  "sequence": 42,
  "type": "match.snapshot",
  "payload": {}
}
```

Required boundary rules:

- `server_id` identifies the configured SLGO server; `instance_id` changes
  after a server process or plugin session restarts.
- The expected production topology is:

  ```text
  SLGO plugin --loopback--> Backend sidecar --WSS--> SLUI client
                              ▲                  ▲
                              └── control plane ──┘
  ```

  The plugin-to-Backend hop must stay local to the host. It must not be
  designed as a public internet endpoint.
- The client first authenticates with the control plane and asks which
  sidecar currently reports that Steam identity as an active player. Only
  after route resolution does it open the real-time sidecar connection.
- The control plane receives low-frequency presence, registration, and
  heartbeat data. Match snapshots, minimap updates, shop state, and chat
  traffic stay on the sidecar data plane.
- `sequence` is monotonic within an instance. The client ignores older
  sequences and never merges snapshots from different instances.
- `match.snapshot.mode_family` / `player_limit` are optional, validated when
  present (`competitive` / `casual`; integer 2-128), and only feed
  `teammateColorRule`; absent means "as before" (older plugin, demo replay).
- `match.snapshot.viewer_team_id` is the stable `team-a` / `team-b` identity
  authorized for viewer-only fields, or `null` for a spectator. Only players
  on that team may include a `health` key. Opponent health is rejected by
  `parseMatchSnapshot`, not removed later by a component. The same rule
  applies to `loadout` (teammate money and equipment): it may appear only on
  the viewer team (`null` for an offline teammate) and never in the spectator
  variant. The top HUD derives its equipment summaries from these loadouts
  (`topHudPlayerMetaForHud`); mocks feed the same adapter through
  `loadout` in their snapshots, never through a side channel. The one
  exception is a demo replay's omniscient snapshot (`omniscient: true`, which
  requires `viewer_team_id: null`): both teams may carry vitals and loadouts,
  and `selectRoundHud` gives both teams `relation: "observer"` (drawn like the
  viewer's team: detailed rows, health, equipment, scoreboard money). Code that
  hides data from the other side tests `relation === "opponent"`, never
  `relation !== "viewer"`, so an observer sees everything.
- Viewer-team vitals are absolute values on the plugin's scale (SCP health
  runs into the thousands). Bars divide by the snapshot caps `max_health` /
  `max_shield` (`hudHealthPercent` / `hudShieldPercent`); only an older plugin
  without caps falls back to the old 0-100 scale. The detailed bars print the
  absolute value, never the percentage. An alive SCP-079 carries
  `aux_power` / `max_aux_power` instead of health and shield; `hudAuxPower`
  draws it in the health bar's place and hides the shield bar. The parser
  holds all six vitals to the viewer-team-only rule.
- The top-HUD timer mode comes from the snapshot only (`hudClockMode`):
  hidden in `Idle` / `WaitingForPlayers` / `RoundEnd`, else the generator
  indicator (a blinking red commander keycard without digits; the
  interpolated `generator_remaining_ms` only selects the blink tier,
  `generatorPulse`), else the pause countdown, else the phase clock. Absent clock
  fields mean `null` (older plugins). The shop countdown keeps the phase clock
  (`phaseClockSeconds`).
- The top-HUD `detailed` / `compact` variant comes from authoritative data only
  (`hudVariantFor`): detailed in `BuyPhase` / `RoundEnd`, for a spectator
  (`viewer_team_id: null`), and while the local player is dead; compact
  otherwise. The local player is the viewer-team entry whose `player_id`
  equals the session SteamID (the plugin writes SteamID64); with no identity
  or no match there is no local death to detect. Production never hard-codes
  a variant; only the HUD debug harness and the dev `hudVariant` URL parameter
  pin one for visual audits.
- The two match teams must contain exactly one `team-a`, one `team-b`, one
  `ntf`, and one `scp`. Side changes update `role`; stable team identity owns
  score and player grouping.
- A `match.snapshot` envelope requires an ISO `sent_at`. The HUD stores
  `server_id`, `instance_id`, `sequence`, receipt time, and the accepted
  baseline so stale data and restarts remain explicit. Staleness and countdown
  interpolation use only the local receipt time: `sent_at` is on the server
  clock and is never compared with `Date.now()` (a player clock 5 s ahead used
  to mark every shop snapshot stale and refuse all purchases). Missing friendly health
  becomes `null` / unknown; it is never inferred as `100`.
- `match.snapshot`, shop state, chat events, and minimap updates are derived
  from SLGO plugin semantics. The client does not reinterpret game rules.
- `hud.messages` (the four message-zone slots `progress` / `alert` /
  `hint_high` / `hint_low`) and `round.result` (`{ panel }`, the win panel) are
  per-viewer snapshots from the plugin's `HudMessageBoard` and
  `RoundResultModel` (`parseHudMessages` / `parseRoundResult`; wire rules in
  `packages/protocol/v0/README.md` "HUD messages and round result"). Text is
  plugin-resolved plain text: SLUI keeps no catalog and never resolves keys;
  `key` and `tone` (`HUD_TONES`) only pick styles. A countdown stays as the
  literal `{time_remaining}` (`m:ss`) or `{seconds_remaining}` (whole seconds, one kind per text) token with `countdown_remaining_ms`, drawn locally
  as `m:ss`. The win-panel title is viewer-relative and resolved by the plugin
  (up to three audience variants per result); SLUI never re-derives it from
  `winner_team`. Every `*_remaining_ms` is the time left at `sent_at` (required
  for both types) and is interpolated from the local receive time only; the
  client also drops the panel or a message when its remaining time runs out, so
  a lost clearing frame cannot pin it. The sidecar ages replayed snapshots by
  their cache time. Feature names `hud-messages` / `win-panel`
  (`CLIENT_FEATURE_HUD_MESSAGES` / `CLIENT_FEATURE_WIN_PANEL`) join
  `OVERLAY_CLIENT_FEATURES` only once their renderers exist. The mock provider
  plays scripted scenes from `src/mocks/hudScenes.ts`, selected by the HUD debug
  `hudScene=` URL parameter; `hudSceneAt=<ms>` pins a scene moment for captures.
- `hud.status` (`{ ammo, round_kills }`, `parseHudStatus`; wire rules in
  `packages/protocol/v0/README.md` "HUD status") is the local player's own
  bottom-HUD state: the held firearm's `clip` / `clip_max` / `reserve` (rounds,
  not magazines) / `reserve_icon`, or `ammo: null` without a firearm, and one
  `HudKillKind` per kill this round. One recipient, no time fields, sent only to
  clients declaring `hud-status` (`CLIENT_FEATURE_HUD_STATUS`), on every change
  (each shot). The balance and life come from the player's `match.snapshot`
  entry (`loadout.money`, `is_alive`), never from `hud.status`. SLUI also
  declares `hud-money` (`CLIENT_FEATURE_HUD_MONEY`) so the plugin hides its own
  balance hint. `hudStatusReducer` keeps the latest status of the baseline's
  instance (another instance clears it, a reconnect keeps it).
- `hud.spectating` (`{ target }`, `parseHudSpectating`; wire rules in
  `packages/protocol/v0/README.md` "HUD spectating") is whom the viewer watches
  while not alive: `null`, or the target's `player_id`, `money`, plugin-resolved
  `item_name` and the `hud.status` `ammo` / `round_kills` computed for the
  target. One recipient, no time fields, sent only to clients declaring
  `hud-spectating` (`CLIENT_FEATURE_HUD_SPECTATING`). The plugin alone decides
  the target (the game's spectated player, kept only when its observation
  rights allow it, so possibly an opponent in Casual); SLUI never infers it from
  minimap viewpoints. Name, avatar and team come from the target's
  `match.snapshot` entry and the ADR from `scoreboard.snapshot` (`scoreboardAdr`,
  the scoreboard column's rule), so a target outside the roster is not drawn.
  `hudStatusReducer` holds it beside `hud.status` under the same source rules;
  `selectBottomHud` draws the local player while they are alive on the viewer
  team and the watched player otherwise. An older plugin never sends it: the
  bottom HUD stays hidden while dead, as before.
- `scoreboard.snapshot` (`parseScoreboardSnapshot`; wire rules in `packages/protocol/v0/README.md` "Scoreboard") is
  one payload for every client declaring `scoreboard` (`CLIENT_FEATURE_SCOREBOARD`): per-side stats (NTF and SCP
  buckets), ping, bot flag, round history, loss bonus, mode and the match time at `sent_at` (counted on locally).
  Roster, names, avatars, alive / online, scores and the viewer team's money stay in `match.snapshot`; enemy money
  is never sent. `scoreboardReducer` keeps the latest snapshot of the baseline's instance (another instance clears
  it, a reconnect keeps it), and `selectScoreboard` joins it with the round HUD view; without a snapshot (an old
  plugin) the panel stays off and the plugin keeps its hint board. Declaring `scoreboard` makes the plugin ignore its
  own scoreboard key for that player. The plugin's `minimap.positions.scoreboard_visible` then stays false, so the
  overlay tells the minimap store itself (`local-scoreboard`) while SLUI's scoreboard is on screen.
- `team.menu` (`{ menu }`, `parseTeamMenu`; wire rules in `packages/protocol/v0/README.md` "Team menu") is the
  viewer's team select session owned by the plugin: `{ session_id, forced }` or `null`. One recipient, no time
  fields, sent only to clients declaring `team-select` (`CLIENT_FEATURE_TEAM_SELECT`), with the current state as soon
  as the feature is declared and on every change. The plugin alone opens a session (its SSS keybind, M by default, or
  a join without a team while selection is allowed, `forced`) and closes it (a successful choice, its keybind, the
  phase gate); SLUI never opens one and has no team hotkey. SLUI sends `command.team.select` (`ntf` / `scp` /
  `spectator` / `auto`, the same rule path as `.team`) and `command.team.close` (the session id; a forced session
  refuses); a refusal's `reason` is the plugin's text, drawn in the menu's error banner, while success notices stay
  `hud.messages`. Rosters, names and avatars come from `match.snapshot` (an unassigned viewer gets both teams).
  `teamSelectReducer` keeps the latest session of the baseline's instance (another instance or `ended` clears it, a
  reconnect keeps it) and hides a session the player closed or left with an accepted choice before the plugin's
  `menu: null` arrives. An older plugin never sends it and keeps its Hint roster.
- Minimap payloads contain the plugin's actual map layout (the Entrance /
  HeavyContainment rooms of the current map generation) and player positions
  already filtered for the authenticated player's in-game visibility. The
  client must never receive an omniscient player map and hide unauthorized
  markers only with CSS.
- SLUI renders the layout it receives; no client-side map generation, seed or
  game version is involved, so a game update needs no protocol or client
  change. Room names, shapes and prefabs are open strings the client degrades
  when it does not recognize them. The coordinate system, grid and player
  update rate are part of the versioned contract.
- The implemented minimap payload v6, viewer/viewpoint separation, diagnostic
  ordering, and foreground lifecycle are specified in [Minimap Contracts](./minimap.md).
- History: up to v5 SLUI reproduced the layout from the seed with a vendored
  `@scpsl-tools/map-seed` 1.0.0 (commit
  `65c82b8f930eaef3ee30304a23c96af3a75711a3`, 14.2.7 template only), which tied
  every game update to a version bump. v6 (2026-10-18, task
  `10-18-minimap-v6-server-layout`) removed it. Since 2026-11-05 (task
  `11-04-map-seed-decouple`) the static test layouts and the known-prefab table
  come from the game itself: the plugin's Debug-only `MinimapDevExport`
  (SLGO `Features/Sidecar/Minimap/MinimapDevExport.cs`) on a local dedicated server.
- Steam integration only identifies the account currently logged into the
  local Steam client. It is not an SLGO account/password system.
- Steam identity and any proof ticket are exchanged only while establishing a
  session. They must not be attached to every match or minimap update.
- `kind: "local-steamid"` is a claim, not proof. It may open player-scoped
  sidecar sessions only because the sidecar enforces IP binding; it must never
  authorize administrative actions, account recovery, bans or payments.
  Consequence: SLUI must run on the same PC and network connection as the
  game, and reach the sidecar over the same address family.
- The control plane issues a short-lived, server-scoped session token; the
  sidecar validates it locally so real-time updates do not require a
  central-server round trip.

### Demo replay (`src/features/replay`)

Wire rules: `packages/protocol/v0/README.md` "Demo replay". A replay server is an SLGO server that plays recordings
instead of a match; the same session, sidecar and HUD features serve it.

- Declaration: `replay` (`CLIENT_FEATURE_REPLAY`) is in `OVERLAY_CLIENT_FEATURES`. It is not an input feature, so it
  stays declared while input is blocked (elevated game, exclusive fullscreen): the passive bar and the HUD keep
  working. A replay server sends `replay.state`, `replay.catalog` and the omniscient HUD only to players declaring it.
- Mode: replay mode is entered by the first `replay.state` and is a property of the connection, not a setting. After a
  `sidecar.baseline` the next event decides: the sidecar replays the cached `replay.state` first on a replay server;
  any other event first means a match server, and the HUD clock goes back to the wall clock. `endsMatch` statuses
  clear the replay state (filters survive). Outside replay mode no replay UI renders and both replay keys are ignored
  (`replay key ignored: not on a replay server`, `replay-control key ignored: …`), so a match server looks exactly like
  before the feature.
- HUD clock (`replay/clock.ts`, `HudClock`, `hudTimeAt`, `anchorHudClock`): every HUD reducer stamps frames with
  `intake(...).hudMs` and every HUD selector reads HUD time, so `remaining = value - (now - receivedAt)` runs on
  recording time: frozen while paused or with nothing loaded, scaled by the speed, across intro skips, stopped at the
  end. Each `replay.state` re-anchors at its receipt so HUD time is continuous and never goes backwards; a seek does not
  move it (the plugin republishes the HUD at the new position). Components that count down themselves read
  `HudTimeContext` (`MessageZone`, `ProgressCard`, `ChatInput`), never `Date.now()`.
- Recording change (`replayTransition(...).hudReset`: another `match_id`, load or unload) dispatches `replay-reset`
  to the HUD, win panel, killfeed and scoreboard reducers, so the old recording's frames never show over the new one.
  A jump (`jump`) clears the chat lines; the plugin republishes the recorded chat around the new position. The chat
  keys do nothing on a replay server.
- Commands (`replay/commands.ts`): `command.replay.catalog | load | unload | control | pov | pin | unpin`, all through
  `handleReplayCommand`. It first spends a token of the command budget (`createCommandBudget`,
  `REPLAY_COMMAND_BUDGET` burst 8, 100 a minute): the sidecar limits every player to one bucket shared by all commands
  (`SIDECAR_COMMAND_RATE_LIMIT`, slgo-backend `DEFAULT_COMMAND_RATE_LIMIT`: burst 10, 120 a minute) and answers
  `rejected` / `rate-limited` over it, so SLUI keeps inside it: over budget a command is not sent and the status line
  says 操作过于频繁，请稍候 (`REPLAY_TOO_FAST_TEXT`; also the text for a sidecar `rate-limited`). Then it records the
  command as pending (`beginCommand`: busy buttons, an 8 s timeout `REPLAY_COMMAND_TIMEOUT_MS`, the seek target
  the playhead shows) before sending. A rejected or failed result sets `notice` (status line, 6 s,
  `replayFailureText`: `<label>被拒绝：<plugin reason>`; `reason: "unsupported"` = 当前服务器不支持回放). An
  accepted pin / unpin bumps `catalog.revision`, which re-queries the page shown (the protocol does not push a new
  page). A late `replay.catalog` for an older query is dropped (`command_id` must equal `catalog.commandId`).
- Seek pacing (`createSeekPacer`, `REPLAY_SEEK_WINDOW_MS` 500): ±10 s buttons and held arrow keys merge into one
  `seek delta_ms` per window (at most 2 per second, the sidecar's sustained rate; a sum of 0 sends nothing), and a
  seek also waits for a budget token, merging meanwhile, so none is ever dropped; a timeline drag sends one absolute
  `seek` on release and nothing on Escape or pointer cancel. Frame steps and the queue order: "Fine positioning"
  below.
- Optimistic playback (`pendingPlayback`, `replayPlaybackOf`): `play / pause / toggle / speed / step` change what the
  bar shows at once (CS2 `SetPlaybackSpeedStop`), advancing the playhead from the send at the new speed. It ends when
  every one of its commands was accepted and a `replay.state` shows it (in either order), and at once on a refusal,
  a failed send, a timeout or a baseline; a `replay.state` while results are outstanding only re-anchors it.
- Highlights (`useReplayHighlights`, App-owned so it runs with the bar hidden): CS2's highlight intervals for the
  watched player (`replayHighlightIntervals`: each kill or death −6 s / +2 s, merged when the next starts at or before
  the current end; client.dll `demo_highlight_seconds_before / _after`). While on and playing, SLUI seeks from an
  interval's end to the next start (`replayHighlightStep`), jumps out of a gap at once and pauses after the last: one
  command per interval. The playback is the server's, so every viewer sees the jumps; only this viewer's bar is in
  highlights mode. Off with the free camera, another recording or an unload. WebView2 may throttle timers while the
  overlay is hidden, so a jump can come late there. Jumps go through the command budget like every replay command; one
  it holds back is retried once a token is back (`runReplayHighlightStep`: `replayCommandWaitMs`, at least 100 ms,
  the step worked out afresh from the position then). Without that the driver's inputs never change and the playback
  runs on outside the highlights.
- Playback edges are SLUI's: play after a speed change sends `speed 1` then `play` (CS2's "resume at 1x"); play at the
  end sends `seek 0` then `play`; round stepping is clamped to the first and last round (CS2 `OnStepInterval`), so
  the UI never asks for a round that does not exist.
- Exit (退出) is `unload`, which affects every viewer of the server: it needs a second click within 3 s.
- Bar display and control (task `12-03-replay-input-control`; `replayBarStep` in `features/replay/model.ts` is the
  whole state machine, `App` only feeds it keys and events): two independent switches. The display key (F6) cycles
  minimal → full → hidden and never takes the mouse. The control key (F7) takes the mouse and keyboard like the shop
  (`overlayInteractive`) and shows the full bar if it was minimal or hidden; pressed again it gives them back and the
  display stays. Taking control needs the game in the foreground and a live session (the hook's rule for every
  overlay key). Escape (after any open popup, rename or the recordings panel), losing the foreground, input becoming
  blocked, the session dropping, the overlay switched off and leaving replay mode only release control; the display
  key leaving the full bar releases it too, so nothing unseen holds the mouse. Leaving replay mode resets the bar to
  minimal. Releasing control drops what only means something under it: the bar's popups, tooltip, quit confirmation
  and an unsent timeline drag; the camera panel's menus, rename, armed confirmations and unsent number edits; the
  recordings panel. Without control the full bar and camera panel take no pointer (`data-passive`), matching the
  click-through window in Tauri, and the bar's lowest status line names the control key. With no recording loaded,
  taking control opens the recordings panel, which queries page 1 on its first open. Only a letter key pressed in a
  text field counts as typing (`isTypableHotkey`): an F-key there still acts, in the page's own key path as in the
  Rust hook, so F7 gives control back from a half-typed rename (which is dropped, not committed).
- Direct click (task `12-04-replay-direct-click`): while the game holds the foreground and shows its cursor
  (`cursorFree` in `slgo-game-foreground`), the full bar and the camera panel take the mouse without control
  (`replayPointer` in `App`; their `interactive` prop is control or direct click, the bar's `keyboard` prop control
  only). The page sends the boxes of its `data-hit-region` elements (`.replay-contents`, the bar's popups, the zoomed
  timeline, the camera panel and its menus) with `set_overlay_hit_regions` (`useOverlayHitRegions`, every 100 ms, only
  when changed; an empty list when it ends), and the passive window takes the mouse only over them, never the
  foreground or the keyboard: the bar's keys stay off and the idle hint reads 「按 F7 用键盘操作回放」. Opening a text field
  with the mouse (typed time, rename, typed number) takes control first (`replayBarStep` input `take`), so it can be
  typed in; Escape / F7 give it back as usual. A new `data-hit-region` element is needed for any new replay UI box
  that should take the mouse this way.
- Fine positioning (task `12-03-replay-fine-seek`; keys, wheel and ruler only under control). Every bar seek goes
  through the seek pacer (`createSeekPacer`, `commands.ts`): at most one per 500 ms window and inside the command
  budget; its queue is first in, first out, a new seek merging into the last entry when it can (an absolute target
  clears the queue, a relative step adds to a relative or absolute entry, frames add to frames) and queuing behind it
  otherwise, so a frame step after a 1 s step stays frame-exact. Frames leave as `step` (`frames` omitted for one
  forward, so older servers keep working; more than 600 as several steps). The bar draws where a held seek will land
  at once (`previewRef`), then the playback's `pendingSeekMs`, so nothing snaps back; a frame is estimated at
  `1000 / 60` ms until `replay.state` reports the tick. Frames are never sent as `delta_ms`: recorded ticks are real
  microseconds with jitter, so only the plugin can count them (v0 README `command.replay.control`). A typed time is
  sent as `position_ms`, which the plugin resolves to the frame shown during that millisecond, so typing the shown
  time returns to the same frame. The previous / next key buttons pick the key like the plugin's `key_step` and then
  do what a click on the panel's key row does (`gotoCameraKey`: select it, `key_goto`). On the camera panel's script
  page they step through the script's cut points instead (a step row click: select it, `pause`, `seek position_ms`),
  and the zoomed timeline snaps drags to cut points as to keys, so a cut lines up with a frame by stepping there and
  pressing 设为此刻 (`script_set_now`, the plugin's own position).
- Camera script (task `12-04-replay-camera-script`): `replay.camera` carries the recording's `script` and this
  viewer's `directing`; both may be absent from an older plugin and read as `[]` / `false` (`parseReplayCamera`). The
  plugin owns every switch (a script follower is moved by the plugin as playback passes a step and after a seek or an
  edit, with the same hard cuts as cut keys); SLUI only edits the steps (`script_*` actions), shows the current step
  from its own clock and switches `directing`. A pov command from the bar stops the script for the viewer, so the
  next-kill jump does not spectate while directing; SLUI's highlight jumps only seek and keep it.
- Replay HUD settings (task `12-04-replay-hud-visibility`): the plugin owns them per viewer (`replay.hud`; declared
  with `replay-hud`, `CLIENT_FEATURE_REPLAY_HUD`), changed by `command.replay.hud` (the HUD menu), the console `demo hud`
  and camera script steps carrying a preset. SLUI never applies a preset on its own: a menu click sends the command and
  shows `applyReplayHudAction`'s result as `pendingHud` until answered (a refusal reverts). `selectReplayHudGates`
  (`features/replayhud/model.ts`) gates each component in `App.tsx` only in replay mode (`MATCH_HUD_GATES` otherwise:
  a match server is unchanged); `bar` hidden steps the bar to hidden once (`replayBarStep` `hide`), the display key brings
  it back. Killfeed 只看本人 filters on the first-person target (`hud.spectating` target id). Whether the crosshair is
  drawn is the plugin's decision (`hud.spectating` `crosshair`, SL rules); `hud.hitmarker` events go straight to the
  marker (`createHitmarkerStore`, not a reducer) and the kill variant comes from fresh `hud.killfeed` entries
  (`freshKills`). `pov_hud: player` drops the bottom HUD's spectator panel; the team view of the top bar, radar and
  win panel comes from the plugin's per-viewer events, never from SLUI rules.

#### Camera type and parameter edits

- **Scope**. The camera panel edits the shot named in the latest `replay.camera` snapshot. The plugin owns shot
  identity, persistence, and publication through the sidecar.
- **Signatures**. `command.replay.camera` carries `{ action: "set_path", shot }` or
  `{ action: "orbit_set", shot, radius?, period?, height? }`.
- **Contracts**. `set_path` restores keyframe aim and retains stored keys and script references. `orbit_set`
  applies only the supplied numbers and keeps the orbit's center, aim, phase origin, and smoothing. Apply a
  follow preset with its recorded slot in the same `follow` command. A recorded player can be a camera target
  while absent from the current frame.
- **Validation**. The orbit patch requires at least one number. Radius is 0.1–100 m, period magnitude is
  0.1–600 s, and height is ±50 m. The plugin rejects the whole patch on a validation failure or a non-orbit shot.
  Both commands require a named shot.
- **Cases**. A path with keys can return from follow or orbit and immediately show its key list.
  A path without keys can accept its first key from free view. An empty orbit patch or a patch with a new center
  is malformed.
- **Tests**. Check the command schema and parser against the fixtures. Verify path identity and keys, direct
  preset transitions, and consecutive orbit patches against the published state in the plugin or sidecar simulator.
- **Field edit**. Send `orbit_set` with the changed value even for a fixed-point center. Resending
  `orbit { center: "here" }` captures the current free-camera position and starts the phase again.

### 3.0 Real backend adapters

Wire formats live in `packages/protocol/v0/README.md` ("Control-plane route
request", "Sidecar session handshake", "Security boundary").

- `HttpControlPlane` (`src/platform/route.ts`): `POST {url}/v0/route` with a
  `RouteRequest`. 200 → `parseRoute` (SteamID must equal the requester's);
  400/401/404/429 → `parseRouteRejected` mapped to `ParseErrorCode`
  (`invalid-request` → `invalid-route`; `not-in-game`, `rate-limited`,
  `unsupported-protocol`, `unauthorized` keep their names). Network failure,
  timeout (10 s) or another status throws.
- `WebSocketSidecarConnection` (`src/platform/connection.ts`): connects to the
  route's `sidecarEndpoint`, sends `session.open` (token +
  `minimap_schema_versions: [MINIMAP_SCHEMA_VERSION]`, currently `[5]`) on open, never puts the token in the URL,
  resolves `connect()` on the first accepted baseline, and sends commands as
  bare command frames only while `live`. 10 s open and baseline timeouts.
  `setFeatures` stores the latest `client.features` list; it is sent on change
  while `live` and after every accepted baseline when not empty, so callers
  never resend after a reconnect. `App.tsx` maps overlay `enabled` to
  `["chat-input", "shop-menu", "top-hud", "win-panel", "hud-messages", "hud-money", "hud-status", "hud-spectating", "hud-killfeed", "hud-killfeed-modifiers", "scoreboard"]` / `[]`: a disabled overlay
  keeps the session live, so it must withdraw the features explicitly or the plugin keeps
  ignoring Y, keeps refusing to open its in-game shop from B and keeps its own
  chat feed, top HUD, win panel, message zone (alerts, hints, progress) and balance hidden.
  The list also carries `team-select`; while input is blocked (3.1 "Game conditions") it drops `chat-input`,
  `shop-menu` and `team-select` (`claimedFeatures`, `src/app/gameConditionsModel.ts`).
- Sidecar socket transport: Tauri builds pass `createSocket = createTauriSidecarSocket`
  (`src/platform/sidecarSocket.ts`), so the WebSocket runs in Rust
  (`src-tauri/src/sidecar_socket.rs`, tokio-tungstenite over rustls with ring and
  `webpki-roots`). The TLS handshake sends **no SNI** (`enable_sni = false`), because a
  game host's network resets handshakes naming a domain it has not allowlisted and the
  webview cannot omit SNI; the certificate is still verified against the URL host name,
  with no switch to skip it. Plain `ws://` is accepted only by debug builds and
  local test packages (cargo feature `local-backend`), and only on loopback; a
  release build refuses it (`ALLOW_PLAIN_WS` in `sidecar_socket.rs`). Routes are
  `wss://` in every build (`parseRoute`).
  Rust reports browser close semantics: no close frame (connect, TLS or handshake
  failure, drop) → `1006`, a close frame without a code → `1005`, otherwise the
  sidecar's code and reason, so the close mapping below is unchanged. The adapter
  sends commands through one promise chain to keep frame order and drops all events
  after a local `close()`. Browser previews keep the webview `WebSocket`. The control
  plane stays on webview `fetch` (its host does not filter SNI).
  Liveness and limits (`sidecar_socket.rs`): once open, Rust pings every 10 s and ends the
  socket with `1006` when no frame of any kind (data, pong, the sidecar's own ping) arrived
  for 25 s, so a silently dead connection (Wi-Fi switch, sleep, NAT timeout) reconnects
  with backoff instead of freezing the HUD at `live`. The sidecar (Bun, `idleTimeout: 30`)
  answers pings itself. Every send and closing handshake is bounded (10 s / 2 s), because a
  stuck send blocks the whole select loop, heartbeat included. The command queue holds 64
  frames (also before open); overflow ends the socket with `1006`, never drops silently.
  At most 2 sockets are open (one closing plus its replacement); a third `sidecar_open`
  fails and the adapter reports `1006`. Each socket belongs to the webview that opened it: when
  that webview starts loading a new document (reload, navigation; Tauri `on_page_load`
  `Started`, before the page's scripts run), its sockets leave the table at once and close
  (their command queue ends), so a reloaded overlay never finds its old socket holding a slot.
  Browser previews have no ping API and no heartbeat.
  A received text frame is relayed as its own `Utf8Bytes` buffer (no `String` copy per
  frame) and serialised with `serialize_str`; the channel JSON must stay byte-identical to a
  `String` field (`a_relayed_message_serialises_like_a_string`).
  Manual check of a real sidecar with the production TLS settings:
  `SLUI_SIDECAR_PROBE_URL=wss://<host>:<port>/slgo/sidecar cargo test -p slui -- --ignored probe`.
- Close mapping: 4000/4002 → `incompatible`, no retry; 4001 → `unauthorized`,
  backoff, detail = same-PC/network hint; 4003 → `ended`, reroute; 4004 →
  `not-in-game`, poll; any other close → `offline`, backoff. Before the baseline these reject `connect()` with
  `SidecarConnectionError`; afterwards they go to `subscribeFailure`.
- Session retry (`src/app/clientSession.ts`): `not-in-game`, `rate-limited`,
  an unreachable control plane and lost sessions retry with backoff
  (3 s · 2^(n-1)); 4003 and expired routes reroute (1 s · 2^(n-1)); both are
  capped at 60 s. The failure count resets only after 60 s live, so a sidecar
  that fails right after its baseline cannot cause a fast loop; only the failure
  that ends that same live attempt resets it (`failureCountFor`), never a later
  attempt after an end without retry. `incompatible` and proof rejections wait for
  the player. The 3 s identity poll (`identityPollRetries`) starts no attempt while a
  required update blocks connecting: that attempt reads no identity, so every poll
  would look like an account switch.
- Configuration (`src/platform/backend.ts`): only the Vite `mock` mode
  (`npm run dev:mock`, `npm run tauri:mock`) runs the mocks, and `vite.config.ts`
  refuses to build it. Every other mode needs `VITE_CONTROL_PLANE_URL`; without
  it `vite` refuses to start or build and `readBackendConfig` throws, never
  falling back to mocks. `.env.development` points `npm run dev` / `tauri dev`
  / `build:local` at the local backend and sets `NODE_ENV=development`, so
  `npm run build:local` (and `tauri:build:local`) is a development build.
  `npm run build` (production) fails until a real control plane is configured.
  The URL must be `https://` (or `http://` on loopback). Mock-only debug
  panels and mock player details never render over real data.
  `VITE_DEV_SIDECAR_ENDPOINT` (dev builds, loopback `ws://`/`wss://` only)
  replaces the socket URL because the dev sidecar has no TLS while routes
  always say `wss://`; route validation is unchanged.
- A shop snapshot older than `SHOP_STALE_AFTER_MS` (5 s) disables purchases, so
  the plugin must republish `shop.snapshot` while the buy window is open.
  The same gate covers every shop command (purchase, request, fulfil, refund,
  refund all): `shopReducer` refuses a `command` action unless
  `availabilityForState(state, sentAtMs)` is `live` and the snapshot allows it,
  and `useShopFeature.beginCommand` runs the reducer synchronously and returns
  whether it accepted; App sends only accepted commands (a refused one is logged
  `not sent: refused by the shop model (<availability>)`). Panels gate on the
  view too (`disabled`, `canRequest`, `canRefund`, `canRefundAll`).
- Purchase eligibility is `purchasable` only (via `ShopItemView.disabled` and
  `isShopItemPurchaseBlocked`), for clicks and number keys alike;
  `owned_quantity` is display-only (the white owned outline), so a held but
  still purchasable item such as a second flashbang stays buyable.
- `owner_player_ids` (plugin: every alive holder on the viewer's team, the
  viewer included) draws the CS2 teammate-inventory pips, one per holder in
  team slot order, coloured by `playerSlotColors` (the colour the top HUD, chat
  and radar use), or all grey `#787878` when `teammateColorRule(hud).pips` is
  false (casual); `shopOwnerPipColors` falls back to the viewer's own
  `owned_quantity` for plugins without the field. A refused click or number
  key on an unavailable card puts its `unavailable_reason` in the yellow
  failure banner above the details card, the same banner a plugin rejection
  uses; the details card carries only the name and description.
- `ShopItemView.unavailable` (not `purchasable`, or the shop is not live with
  the buy window open) is what draws a card disabled; `disabled` also blocks
  while a purchase for the item is in flight. An in-flight purchase draws
  nothing: the hover highlight, cursor and label key on `unavailable` too,
  never on `aria-disabled` (dropping the highlight under the pointer read as a
  flash), because the plugin answers well within `SHOP_COMMAND_TIMEOUT_MS`
  (5 s) and a flash of disabled styling looked broken; only a command past the
  timeout shows 等待确认 until its late result arrives.
- Teammate purchase requests (task `10-22-shop-teammate-requests`, protocol v0
  README "Shop teammate requests") stay plugin rules: SLUI never decides who
  may request, see or fulfil a request. `canRequest` is only "some item is
  `requestable`"; R (`event.code === "KeyR"`, over the hovered card) or a
  right-click then sends `command.shop.request` for that card, and an item
  outside the scope comes back `rejected` with the plugin's text in the
  failure banner. A request-area click sends `command.shop.fulfill` only for
  a `purchasable` entry (an unaffordable one denies locally with its
  `unavailable_reason`, like a card). Every shop command goes through
  `shopReducer`'s `command` action; its target (`purchase:` / `request:` /
  `fulfill:` + id) blocks a repeat of the same target while in flight, and a
  rejected or failed result of any kind fills the banner. Success notices
  arrive as `hud.messages`, not in the shop.
- Purchase refunds (task `10-26-shop-refund`, protocol v0 README "Shop
  refunds") stay plugin rules: SLUI offers a refund only where the snapshot
  says `refundable`, and the plugin rechecks every command. The presence of
  `has_refundable` is the capability signal: without it (older plugin) SLUI
  draws no undo buttons and no refund-all button and ignores Backspace and
  Delete. A refundable card's sellback button (whether or not the card is
  purchasable) or Backspace over the hovered card sends `command.shop.refund`
  and plays the `purchase` cue (CS2 SellbackSlot); the navbar's `[DEL]全部退款`
  or Delete sends `command.shop.refund_all` only while `canRefundAll`, with no
  sound (CS2 sellbackall). These keys are SLUI's own because the open shop holds
  the foreground; with the shop closed the plugin's game keys (Backspace /
  Delete) still work. Targets are `refund:<item>` and `refund-all`. The plugin
  answers a refusal the player should read (inventory overflow) with a
  `reason`, which fills the banner; nothing refundable, a closed shop or a
  pending role restore come back `rejected` without a reason and show nothing.
  Success shows no notice: the actor's snapshot (balance, cards) arrives first.

### 3.1 Desktop windows, commands and events

SLUI runs two webview windows from one bundle. `src/main.tsx` picks the root
by window label (`?window=home` in a browser preview).

| Window | Role | Rules |
| --- | --- | --- |
| `home` | Launcher-style home: 首页 (overlay switch, status, in-game keys) and 设置 (radar, hotkeys, audio) | Frameless (`decorations: false`, `maximizable: false`) with a title bar drawn in React. Closing hides it to the tray; only the tray "退出" quits. |
| `overlay` | Game overlay (HUD, radar, shop) | Starts hidden and passive on every launch. Owns the SLGO session. |

- No web-page behaviour. Every window has WebView2's browser accelerator keys off (F5 / Ctrl+R, Ctrl+F, Ctrl+P,
  Alt+Left, F7, F12...; `src-tauri/src/webview_keys.rs`, set on the live settings in `setup`, which applies at
  once). The overlay page also cancels the page's own defaults (`suppressOverlayNativeInput`,
  `src/platform/nativeInput.ts`, capture phase on the window): Tab never moves focus; outside text fields
  Home / End / PageUp / PageDown / arrows, Enter / Space on a focused button and Ctrl+A do nothing; no drag, text
  selection, middle-click autoscroll or back / forward buttons. Only the default is cancelled, so feature key
  handlers still see every key; they must not skip a key because `defaultPrevented` is set for these keys. Both
  windows drop WebView2's page context menu (`src/platform/contextMenu.ts`).
- Home draws its own title bar (`src/app/home/TitleBar.tsx`). Every
  non-interactive element in it carries `data-tauri-drag-region` (Tauri only
  drags from the element that has the attribute). Minimize/close go through
  `createWindowControls()` in `src/platform/desktop.ts`; `close()` raises the
  normal `CloseRequested`, which Rust turns into hiding to the tray. The home
  window needs `core:window:allow-start-dragging`, `allow-minimize` and
  `allow-close` in `src-tauri/capabilities/default.json`.
- Home ships only freely redistributable fonts (Chakra Petch, Barlow, Noto
  Sans SC; system Microsoft YaHei UI for body text). Do not use Stratum2 or DIN
  Next there: both are commercial licences.
- The app/tray/exe icon is generated from `src/app/home/slui-icon.svg` with
  `npx tauri icon src/app/home/slui-icon.svg -o src-tauri/icons`; drop
  the generated `android/`, `ios/` and `64x64.png`, which the Windows app does
  not use.
- Rust owns the overlay `{ enabled, interactive }` state. The home switch and
  the tray menu both call the same Rust path, so they cannot disagree. The
  game's exit (the 2 s process probe going from running to not running, a
  crash included) ends its session: Rust switches an enabled overlay off on
  the main thread through that same path (`disable_overlay_after_game`), so
  the tray label, the home switch and the overlay page follow. While off with
  `autoEnableOnConnect` on, the home switch says 「进入服务器后自动启用」 under
  its button, on a line that is always reserved so the hero keeps its height. While
  disabled, the overlay is hidden, game-window alignment and the `slgo-shortcut`
  keys are skipped, and `set_overlay_interactive(true)` is rejected.
- An enabled overlay is visible only while the game (`SCPSL.exe`) or the
  overlay itself (shop / chat holding the foreground) is the foreground window,
  and only while its session is live (connected to the sidecar; the page reports
  it with `set_overlay_session_live`, 2026-10-28): without the sidecar nothing on
  it is current, a short reconnect included. Any other foreground window hides
  it, and enabling from the home window leaves it hidden until the game comes to
  the front. No panel takes input without a live session (shop, chat, team menu
  and scoreboard each need it, and `overlayInteractive` is gated on it), so a
  hidden overlay never holds the foreground or the right button. Enabled but not
  live, the home switch says 「连接服务器后显示」 under its button. It aligns its rect only to the
  game window. Show/hide runs on the main thread (`sync_overlay_visibility`),
  serialized with the enable / interactive commands and the tray.
- `slgo-game-foreground` / `get_game_foreground` carry `{ focused, overGame, cursorFree, revision }` from one
  foreground sample: `focused` = the game holds the foreground, `overGame` = the visibility rule above (game or overlay;
  a null foreground keeps it), `cursorFree` = the game holds it and shows its cursor (direct click). A panel whose own input takes the foreground must gate on `overGame`, never on `focused`:
  taking the foreground drops `focused`, and a panel that then hides and hands the foreground back loops (the
  team menu did: black flicker from its opening fade, 2026-10-25). Do not rebuild `overGame` in the page from
  `document.hasFocus()`; the webview focus event and the native event race.
- `slgo-overlay-visibility` / `get_overlay_visibility` carry `{ visible, revision }`: whether the overlay window is
  shown, read with `IsWindowVisible` right after each native show (`apply_overlay_input_mode`) and hide
  (`hide_overlay_window`); created hidden at revision 0 (task `10-31-perf-hidden-pause`). WebView2 never learns of
  the native hide: the page stays `visibilityState: "visible"` and its rAF keeps the display rate (measured on
  Windows 2026-11-03: 166/s at 165 Hz, never shown or after `SW_HIDE` alike). So per-frame work must pause on
  this state itself (`src/platform/overlayVisibility.ts`, `useOverlayVisible` / `subscribeOverlayVisible`; a browser
  preview and a failed source count as shown): the radar neither follows the minimap store nor runs its clock while
  hidden (the store still reduces every event), and `backdrop.ts` stops its loop (registrations and removals still
  send at once; showing measures at once and resumes). Do not hide the page through the WebView2 controller's
  `IsVisible` instead: the overlay is also hidden whenever its session is not live, and a hidden page's timers are
  throttled (chained timers to once a minute after five minutes), which would delay the session's connect and retry.
- `interactive` is derived in the overlay, not toggled by the player:
  `interactive = (shopOpen && window_open) || chatOpen || scoreboard cursor mode`. The shop
  hotkey (default `B`, `settings.hotkeys.shop`) always closes the shop and
  opens it only while the game is foreground and the buy window is open; Esc
  or the buy window closing also closes it. The Rust hook emits
  `slgo-shortcut` for `"shop"` / `"chat-global"` (Y) / `"chat-team"` (U), passes
  every key through to the game, and never decides what opens.
- A press is told from auto-repeat inside the `WH_KEYBOARD_LL` callback with
  `GetAsyncKeyState`: Windows calls low-level hooks before updating the key's
  async state, so "already down" means auto-repeat. Never track key-ups
  yourself: a key-up lost during a foreground switch swallowed the next press.
  The hook thread runs at time-critical priority (Windows skips hooks that miss
  `LowLevelHooksTimeout`), and the event carries `game_foreground` read at the
  press, because the 100ms foreground poll lags right after chat hands the game
  back.
- The hook is not a reliable source for keys typed into the overlay's own
  window. Observed on Windows 11 with Sogou IME in Chinese mode: while the
  overlay holds the foreground (open shop), the hook receives no key events at
  all (B, W, Esc), while the page gets `keydown` normally; the IME consumes them
  ahead of our hook in the chain. So `subscribeShortcut` also listens to page
  `keydown` in Tauri and reports the shop key and Y/U with
  `gameForeground: false` (keys in inputs excluded, as in the preview). Without
  such an IME the hook reports the same press too, so the handler is idempotent:
  the shop key opens the shop only when `gameForeground` is true (or null in the
  preview) and otherwise only closes it; a second chat open is a no-op.
- Chat opens on Y/U only while the game is foreground and the session is
  `live`; it closes the shop. The open shop holds the foreground in the game's
  place, so a key pressed while the shop's window has focus also counts as over
  the game. While chat is open the overlay ignores every `slgo-shortcut` (the
  hook still fires for keys typed into the input).
- A held chat key must not type itself. A Chinese IME in the chat entry takes the key's auto-repeat before the page
  and before the keyboard hook (Sogou in WebView2, measured 11-25: no keydown, not even keyCode 229, no composition
  event, and the hook counted 4 of ~42 key events; the page got only key-ups and one `input` at commit), so holding
  Y typed "yyyy" or converted it ("一样一样…呀呀"). The entry is therefore `readOnly` (no IME) from the open until
  the opening key is up: the page's own key-up of it, or `wait_chat_key_release(team)` resolving (Rust polls
  `GetAsyncKeyState` every 20 ms, at most 30 s, because the release can reach the game before the overlay has the
  keyboard). The repeats then arrive as plain `repeat` key-downs, which `ChatInput` drops. Dropping them in the
  hook, or in the page's keydown, cannot work with such an IME. Task `11-25-chat-ime-held-key`.
- The scoreboard key (default CapsLock, `settings.hotkeys.scoreboard`) is held, not pressed: the hook reports its
  first key-down while the game holds the foreground as `slgo-scoreboard-key { held: true }` and its key-up from any
  window as `{ held: false }` (cursor mode moves the foreground to the overlay; the page's own `keyup` reports the
  release too, for an IME that keeps keys from the hook). Keys are never swallowed, so CapsLock still toggles, as with
  the plugin's binding. While the panel is on screen and passive the overlay sets `set_scoreboard_capture(true)`; a
  `WH_MOUSE_LL` hook on the keyboard hook's thread then swallows the right button (press and its release) while the
  game window (cached by the foreground thread, never a process query inside the hook) holds the foreground, and
  emits `slgo-scoreboard-cursor`. Every other mouse event passes. Swallowing clicks this way keeps them from Unity
  (task `10-02-shop-input-passthrough`, below). Cursor mode then takes the mouse and keyboard like the shop until the
  key goes up; the shop or chat opening over the scoreboard hides it and ends cursor mode. A debug build started with
  `SLUI_SCOREBOARD_SPIKE=1` captures while the key is held even without the panel (in-game check of the capture).
- The shop and scoreboard cursor mode cannot let the player keep walking; this
  is an accepted limitation, not a bug to retry.
  Verified in game (task `10-02-shop-input-passthrough`): a `WH_MOUSE_LL` hook
  blocks clicks and the wheel but not mouse movement, which Unity reads through
  Raw Input, so the camera keeps turning while the game is foreground; and keys
  posted to the background game window with `PostMessage` do not move the
  player. The game takes keyboard and mouse only while it is the foreground
  process, so no state gives it the keys without the mouse. The open shop must
  hold the foreground. Also rejected (task `10-23-overlay-move-while-interactive`):
  - Keeping the game foreground and cancelling every raw mouse delta with an
    opposite `SendInput` move. Never inject input into the game: Windows marks
    injected input (`LLMHF_INJECTED`, raw input `hDevice` 0), injecting mouse
    movement next to a capture of the game window is how external aim tools
    work, and Northwood's anti-cheat looks for behaviour patterns rather than
    known programs; a detection is a publisher ban for every SLUI user.
  - The plugin walking the player with `ServerOverridePosition` every tick from
    keys the overlay reads: a round trip of input latency, positions the client
    snaps to without interpolation, and a fight with the server's own pull
    toward the client-reported position. Judged too inelegant for the gain.
- Interactive mode only changes hit testing; it is never enough on its own.
  A foreground game (SCP:SL is Unity) keeps its cursor locked to the centre and
  turns the camera with mouse movement, so every interactive UI, the shop as
  well as chat, also takes the foreground with
  `set_overlay_keyboard_focus(true)`, which makes the overlay the foreground
  window and remembers the previous one; `false` gives the foreground back if
  the overlay still has it. Against the foreground lock it tries plain
  `SetForegroundWindow`, then after an empty `SendInput` mouse event (no
  movement: this process becomes the last input source, as in PowerToys), then
  under `AttachThreadInput`. Never synthesize keys: the game would get them.
  wry moves focus into WebView2 on `WM_SETFOCUS`; do not also call the
  webview's `set_focus()`, which bounces window focus (blur, focus). Order: interactive on, then keyboard; keyboard
  off, then interactive off, queued in the overlay. If the keyboard cannot be
  taken, the UI stays open (the mouse is the overlay's, a click focuses it);
  the shop hotkey closes the shop and the next chat key closes chat.
- The shop and chat close when the overlay loses the system foreground it has
  held since they opened (`foregroundLoss` in `src/platform/gameForeground.ts`
  over the native `slgo-game-foreground` sample: the overlay holds it while
  `overGame && !focused`): Alt+Tab or another window (`overGame` false), or the
  game taking it back (its cursor is locked again, so the panel would be
  unusable). Before the overlay first holds it the switch is under way (or was
  refused), so nothing closes. Never close on the page's window `blur`: another
  application's overlay showing its own window bounces focus inside the overlay
  window (Tauri window, then the WebView child) without any foreground change.
  NVIDIA App's Alt+R statistics overlay does this 0.1-0.5 s after every
  foreground switch; closing on that blur, and then handing the foreground back
  to the game, was the "B does nothing / shop closes after ~2 s" field bug
  (task `10-30-overlay-foreground-close`). The diagnostic line for such a loss
  (`foreground left the game and the overlay: …`) names the executable and class;
  for a WebView2 window it also names the application that started the runtime
  (`msedgewebview2.exe of SearchHost.exe`): Windows 11's start and search panels,
  and other tools (a proxy client), draw through WebView2, so a bare
  `msedgewebview2.exe` is not evidence that SLUI's own page took the foreground
  (the 11-17 replay live test misread four Windows-key presses that way; native
  `<select>` / date-picker popups of the overlay page do not take the foreground). The 100 ms foreground poll cannot
  see such a bounce; a `SetWinEventHook` recorder of `EVENT_SYSTEM_FOREGROUND`
  and `EVENT_OBJECT_FOCUS` can. Chat refocuses its entry on the window's next
  `focus`.
- An interactive overlay takes every click in its window, transparent pixels
  included, so a click outside the chat panel closes it via the window
  `pointerdown` (reason `outside`) and never reaches the game. Focus moving
  inside the page only refocuses the entry.
  `log_overlay_event(message)` writes overlay diagnostics (close reasons, focus
  failures, shop key decisions) to the diagnostics log below.
- Diagnostics log (`src-tauri/src/diag.rs`, task `10-28-diagnostics-log`): a
  release build has no console, so every Rust diagnostic goes through `diag!`
  (never `eprintln!`), which writes a UTC-timestamped line (the server logs'
  clock) to stderr and to `app_log_dir()/slui.log`
  (`%LOCALAPPDATA%\com.slui.desktop\logs`). `setup` opens it first; each launch
  rotates the previous sessions to `slui.1.log` / `slui.2.log`, a second
  instance exits in the single-instance plugin before that, lines logged
  earlier are buffered, a session stops at 8 MiB, panics are logged. The tray
  item 「打开日志文件夹」 selects the file in Explorer for a player's report.
  It records: the start line (version, Windows build, SLUI elevated), the game
  process's elevation when a new one first holds the foreground (a keyboard
  hook in a non-elevated SLUI does not see keys sent to an elevated game),
  once a minute with the game in the foreground the key and mouse event
  counts the hooks were called for (zero keys = blind or removed hook), a
  handled key's press that the async state calls auto-repeat although it
  cannot be one (`repeat_is_suspect`: the hook's own last event of the key
  was its key-up, it saw none, or the gap exceeds any typematic delay), the
  shop key while the overlay is off, and the window that takes the
  foreground from both the game and the overlay as its executable file name
  and window class (task `10-29-shop-diagnostics`); each keyboard release's
  outcome (handed back, or why not: the overlay no longer in front and what
  is, no return window, window gone, `SetForegroundWindow` error), the game
  window being minimized or restored, each display-mode verdict, each game
  condition change, and why SLUI exits (tray quit, update install, elevated
  relaunch; no exit line means a crash or a kill). From the page: the
  session status and failure detail, reported client features, applied
  hotkeys, shop availability changes and each shop key decision with its
  inputs (session, snapshot, window open, availability, snapshot age); every
  close of an open shop as `shop closed: <reason>` (`ShopCloseReason`, one
  `closeShopFor` in `App.tsx`; a new close path must go through it), the
  shop drawn and hidden with the window's focus and blur while it is drawn,
  each overlay input switch's outcome, each shop command sent, its result
  and latency, a send failure and no result within the command timeout; and
  uncaught errors of both windows (window `error`, unhandled rejections,
  React `onUncaughtError` / `onCaughtError`, `src/platform/pageErrors.ts`,
  capped per line and per page). Never log typed text, window titles, player
  names or the codes of keys other than the overlay's hotkeys: the hooks see
  every key; counts only. Chat keys are not logged while the overlay is off
  (they are typing).
- On Windows, overlay visibility and click-through are set with Win32 calls
  only (`SWP_SHOWWINDOW` / `SW_HIDE`, `WS_EX_TRANSPARENT`). `WS_EX_LAYERED`
  stays on in both modes with `SetLayeredWindowAttributes(255, LWA_ALPHA)`;
  passive adds `WS_EX_TRANSPARENT | WS_EX_NOACTIVATE`, interactive clears only
  those two. Both alternatives were reproduced on Windows 11: a layered window
  without layered attributes fails every hit test (the mouse passes to the game
  while the keyboard works), and clearing `WS_EX_LAYERED` the first time turns
  the webview's transparent pixels opaque white. Do not mix in
  tao's `show()` / `hide()` / `set_ignore_cursor_events()`: tao caches
  visibility, never sees the native show, and would skip the hide or re-hide
  the window when it refreshes styles.
  Visibility is changed only by the enable path; positioning code must not
  pass `SWP_SHOWWINDOW`.
- The passive overlay has a third state for direct click (`pointer_regions.rs`): `WS_EX_TRANSPARENT` cleared while
  `WS_EX_NOACTIVATE` stays, so a click reaches the page and the game keeps the foreground. The `WH_MOUSE_LL` hook
  decides it on each move and button event (cursor in a registered box, or a button pressed there and not yet
  released; only while the game's cursor is free, boxes are registered and the overlay is not interactive) and hands
  the switch to the main thread (`apply_overlay_pointer`), where `apply_overlay_input_mode` also runs and keeps it in
  its passive style. The game's cursor is Windows' own record, read by the foreground thread while the game holds the
  foreground: `GetCursorInfo` `CURSOR_SHOWING` with a non-null cursor (each change is logged with the clip rect).
  Over a box the cursor is the overlay's; a game that locks its cursor re-centres it out of the box, so the next
  sample sees the game's again.
- The overlay window config sets `"shadow": false`. Tauri's default undecorated
  shadow keeps the resize frame out of the client area (measured 8px left,
  right and bottom, 1px top), so the webview misses the edges of a borderless
  fullscreen game and DWM draws a 1px border there.
- A second launch exits through `tauri-plugin-single-instance` and surfaces
  the running home window, flashing its taskbar button.
- Game conditions (task `10-30-overlay-elevated-exclusive-fullscreen`): `slgo-game-conditions` (both windows) /
  `get_game_conditions` carry `{ elevatedGame, exclusiveFullscreen, hidesWhenUnfocused, revision }` (`src-tauri/src/game_conditions.rs`,
  page `src/platform/gameConditions.ts`, listen-then-query like the foreground state). `elevatedGame`: the game
  process runs elevated and SLUI does not (UIPI: the hook sees no keys sent to it, `SetForegroundWindow` is refused).
  `exclusiveFullscreen`: `SHQueryUserNotificationState` reads `QUNS_RUNNING_D3D_FULL_SCREEN`, sampled every 300 ms
  only while the game holds the foreground and is not minimized, adopted after 1 s of continuous agreement
  (`DisplayModeLatch`; transients of other states last <= ~0.25 s, borderless reads a steady `QUNS_BUSY`); such a
  game minimizes itself whenever it loses the foreground. Both reset to false (unknown) on a new game process and on
  the game's exit. `hidesWhenUnfocused` (task `11-08-hide-when-unfocused-hint`): SL's own display setting is
  「无边窗口化 - 后台时隐藏窗口」, whose `FullscreenWindowManager.OnFocusChanged(false)` calls
  `ShowWindow(GetActiveWindow(), SW_SHOWMINIMIZED)` (disassembled 11-08; only for setting value 2), so every SLUI panel
  that takes the foreground minimizes the game. Read by the game-process thread every 2 s while the game runs from
  `%APPDATA%\SCP Secret Laboratory\registry.txt`, line `07UserSettings_0A50_2000::-%(|::<value>` (values in menu order:
  0 独占全屏, 1 始终可见, 2 后台时隐藏窗口, 3 窗口化), re-parsed only when the file's modified time changes (a version is
  settled only by a read that found the line: a failed or half-written read is retried next poll); logged as
  `game display setting: …`; false without the game, the file or the line. It only warns: it does not block input.
  Rust only detects; while elevated or exclusive holds ("input blocked", `inputBlockedBy`) the overlay stops
  claiming `chat-input`, `shop-menu` and `team-select` (`claimedFeatures`), closes an open shop, chat and team menu,
  ignores the shop key and Y/U, keeps the scoreboard passive without right-click capture and never turns
  `interactive` on; the plugin's own UI takes those keys again on the presence change. The passive features stay.
  Home shows one warn banner per condition (`gameConditionBanners`); the elevated one's 「以管理员身份重启 SLUI」 calls
  `relaunch_elevated` (`ShellExecuteExW` `runas` on the running exe with `--after-pid <pid>`, `Err("cancelled")` on
  a declined UAC prompt; on success SLUI logs and exits). A relaunched instance waits up to 10 s for that pid before
  the single-instance plugin is registered. The overlay shows one passive in-game notice per condition per run in
  the message zone's high-hint slot (`withConditionHint`, 6 s, only while the plugin's high hint is empty). Home is
  never brought to the front for a condition: that alone minimizes an exclusive-fullscreen game. Browser preview:
  `?gameConditions=elevated|exclusive|both|unfocused&relaunch=busy|cancelled|failed` (home, DEV only).
  Triage: a report that "looks like" the NVIDIA focus bounce (shop or chat closing, keys not opening anything) is
  first checked against `game process … elevated:` (UIPI: every `hotkey` line says `game foreground false`,
  `SetForegroundWindow refused (5)`) and `game display mode` / `game window minimized` (exclusive fullscreen: the
  foreground jumps to the next window in z-order, often `slui.exe (class Tauri Window)`, without input). `game window
  minimized` on every foreground loss with `not exclusive fullscreen` is 后台时隐藏窗口: check `game display setting`
  (players misremember their mode; the 11-08 reporter first claimed 始终可见). Players do not
  know their game is elevated (inherited from Steam or a launcher). An elevated retry while a non-elevated SLUI still
  sits in the tray only hands off to it and exits without a log line: quit from the tray first.
- Settings live in `app_config_dir()/settings.json` as
  `{ "version": 1, "overlay": { "autoEnableOnConnect": boolean }, "radar": RadarPreferences, "hotkeys": { "shop": HotkeyCode, "scoreboard": HotkeyCode, "chatGlobal": HotkeyCode, "chatTeam": HotkeyCode, "replay": HotkeyCode }, "audio": { "shopVolume": number } }`.
  A block missing from an older version-1 file falls back to its defaults.
  `autoEnableOnConnect` (default `true`; a file without the block, older ones included, gets it on) lets the overlay window, which owns
  the session, switch the overlay on through the same `set_overlay_enabled`
  path as the home switch, once per session attempt when it first reaches
  `live` (`shouldAutoEnableOverlay`); a manual disable holds until the next
  connection. Turning the setting on while already live enables at once.
  `shopVolume` (0-1, default 0.15) scales the shop's CS2 cue volumes, so 1 is
  the CS2 buy menu level; `normalizeAudioSettings()` clamps it and recovers
  non-numbers to the default. The overlay applies a change from the next cue.
  Rust only guarantees a JSON
  object and atomic replacement (temporary file written and `sync_all`ed, then renamed), backing up unreadable files as
  `settings.json.bad-<unix-seconds>`. The frontend parses with
  `parseSettings()`, which delegates to `normalizeRadarPreferences()` and
  `normalizeHotkeys()`. Six keys are configurable: shop (B), scoreboard
  (CapsLock), global chat (Y), team chat (U), the demo bar's display (F6) and
  its control (F7) (the SCP:SL client keeps F1, F3 (debug screen) and F4
  (debug log)).
  The shop, chat and replay keys are
  letters except R and F1-F12; digits (item selection) and R (teammate
  request) are reserved for the open shop. The
  scoreboard key adds CapsLock (Tab is the SCP:SL inventory). All six differ: a
  key that is invalid or taken by an earlier action (`HOTKEY_ACTIONS` order)
  recovers to its default, and if that default is taken too every key recovers.
  A key added after release must not cost a player their existing keys: the
  replay keys, missing from older files, are not under that rule but take the
  first key of their own list in `HOTKEY_FALLBACKS` no earlier action uses
  (display `REPLAY_HOTKEY_FALLBACKS` F6-F11, control
  `REPLAY_CONTROL_HOTKEY_FALLBACKS` F7-F11 then F6), so a file that already put
  another action on F6 keeps it and gets F7 (and the control key F8). A future
  key follows the same pattern (its own list in `HOTKEY_FALLBACKS`, appended
  last to `HOTKEY_ACTIONS`, a `settings-smoke` case for an old file and for a
  file whose user took its default).
  `hotkeys.ts` and the Rust `is_bindable_hotkey()` /
  `is_bindable_scoreboard_hotkey()` / `validate_hotkeys()` must accept the same
  sets, and `overlayShortcutFor()` must match the hook's `overlay_shortcut()`.
  A `HotkeyCode` (`KeyB`, `F5`, `CapsLock`) names a Windows **virtual key**, not
  a physical position: SCP:SL runs Unity's legacy Input with `m_UsePhysicalKeys`
  off (read from `SCPSL_Data/globalgamemanagers`), so the game, the Rust hook
  (`KBDLLHOOKSTRUCT.vkCode`) and SLUI all mean "the key that types B in the
  current layout". Page key handling never compares `KeyboardEvent.code`
  against a hotkey or a letter/digit key: it uses `hotkeyFromEvent()` /
  `eventDigit()` (WebView2's `keyCode` is the virtual key; during IME
  composition, `keyCode` 229, they fall back to `code`, which matches on the
  QWERTY letter layout IMEs use). Layout-independent keys (Escape, Backspace,
  Delete, Enter) may use `code` / `key`.
  Action state (`alternateZoomActive`) is never saved.
- The home Steam tile shows the account in the overlay's session snapshot
  (`steamId`) with the persona name and avatar the local Steam client keeps for
  it (`src-tauri/src/steam_profile.rs`): `<SteamPath>/config/loginusers.vdf`
  `users.<SteamID64>.PersonaName` (files over 1 MiB or nested deeper than 8 levels
  give no name) and `config/avatarcache/<SteamID64>.png`,
  `SteamPath` from `HKCU\Software\Valve\Steam`. No Web API key and no request
  to steamcommunity.com (often unreachable from mainland China). Home re-reads
  them when the SteamID changes and whenever it is shown again; a profile read
  for another SteamID is never shown, and each missing part has its own state
  (placeholder avatar, SteamID as the title). Browser previews pick a fixed tile
  with `?steam=<scene>` (`src/mocks/steamPreview.ts`).
- Home is the only settings writer. It applies edits locally, saves with a
  150ms debounce, and does not consume `slgo-settings-changed` (that would
  echo stale values back during a slider drag).
- Debug builds with any `minimap*` URL parameter keep URL preferences and
  ignore saved settings so visual audits stay deterministic.

| Command | Caller | Result |
| --- | --- | --- |
| `set_overlay_enabled(enabled)` / `get_overlay_state()` | home | `{ enabled, interactive }` |
| `set_overlay_interactive(interactive)` | overlay | error while disabled; called only from derived UI state |
| `set_overlay_hit_regions(regions)` | overlay | `{x, y, w, h}[]` overlay CSS px; the passive overlay takes the mouse over them while the game's cursor is free (empty: never) |
| `set_overlay_keyboard_focus(focused)` | overlay | `true` errors unless interactive or when Windows refuses the foreground |
| `set_hotkeys(shop, scoreboard, chatGlobal, chatTeam, replay)` | overlay | virtual-key codes; error for keys outside the bindable sets or any key used twice |
| `set_overlay_session_live(live)` | overlay | `live` = session status `live`; an enabled overlay is shown only while true |
| `set_scoreboard_capture(capture)` | overlay | right-click goes to the scoreboard while true and the game is foreground |
| `wait_chat_key_release(team)` | overlay | resolves once the global (`team` false) or team chat key is up, at once if it already is; the chat entry is read-only until then |
| `load_settings()` / `save_settings(contents)` | both / home | `string \| null` / broadcasts on success |
| `get_game_running()` | home, overlay | `boolean` (SCPSL process present, independent of focus) |
| `get_steam_profile(steamId)` | home (via `steamProfile.ts`) | `{ personaName, avatarUrl }`, each `string \| null`; `avatarUrl` is a PNG/JPEG `data:` URL; error unless `steamId` is 17 digits |
| `sidecar_open(url, onEvent: Channel)` / `sidecar_send(id, data)` / `sidecar_close(id, code, reason)` | overlay (via `sidecarSocket.ts`) | socket id; `onEvent` gets `{kind:"open"}`, `{kind:"message",data}`, then exactly one `{kind:"close",code,reason}`; send/close on a closed id are dropped |
| `updater_start()` | home (via `updater.ts`) | `UpdateState`; the first call starts the check loop against the build's control plane (`slui-build.json`), later calls only return the state; error (and `failed { unavailable }`) when the build has no valid address |
| `get_update_state()` | both | `UpdateState` |
| `updater_check_now()` / `updater_install()` | home | check: ignored while checking / downloading / installing, error when the checks never started; install: error unless `ready` |

| Event | Direction | Payload |
| --- | --- | --- |
| `slgo-overlay-state` | Rust → all | `{ enabled, interactive }` |
| `slgo-shortcut` | Rust → overlay | `{ shortcut: "shop" \| "chat-global" \| "chat-team", game_foreground: boolean }`, first key-down only, while enabled |
| `slgo-scoreboard-key` | Rust → overlay | `{ held: boolean }`: first key-down over the game, then the key-up anywhere |
| `slgo-scoreboard-cursor` | Rust → overlay | `null`: a right-click swallowed for the scoreboard's cursor mode |
| `slgo-settings-changed` | Rust → all | saved settings JSON text |
| `slgo-game-running` | Rust → all | `boolean`, on change (2s poll) |
| `slgo-session-status` | overlay → home | `{ status: ConnectionStatus, steamId: string \| null, detail: string \| null }` |
| `slgo-session-status-request` / `slgo-session-retry` | home → overlay | `null` |
| `slui://update-state` | Rust → all | `UpdateState` (see 3.2), on every change |

React components reach all of these only through `src/platform/desktop.ts`,
`src/platform/settings.ts`, `src/platform/steamProfile.ts` and `src/platform/updater.ts`. Browser previews use a
`BroadcastChannel` and `localStorage` so a home tab and an overlay tab still drive
each other.

#### Overlay area (`src-tauri/src/overlay_area.rs`, `src/platform/gameAspect.ts`)

`align_overlay_to` sizes the overlay window to the game's **client** area (`GetClientRect` + `ClientToScreen`),
never `GetWindowRect`: a windowed game's title bar and borders are not its picture. When the game draws at
another aspect than its window, Unity letterboxes it inside the window (16:9 in full-screen window mode on a
16:10 laptop), and nothing outside the game process reports that: no Win32 rect, and the `Screenmanager
Resolution *` registry values are not live. Do not guess it from captured pixels (SL has many all-black
scenes). The player declares it instead: `overlay.gameAspect` (`fill` | `16:9` | `16:10` | `4:3`) in the
settings; the overlay page passes it to `set_game_aspect` (`[w, h]` or `null`), and `overlay_area::fit`
keeps the overlay to the largest centred rectangle of that aspect. Everything positioned from the overlay
window (world blur offset, pointer regions, the page's own viewport scaling) follows with no extra mapping.

#### World blur (`src-tauri/src/backdrop.rs`, `src/platform/backdrop.ts`)

CS2 blurs the world under many HUD panels. The overlay cannot read the game, and
DWM's accent blur (`SetWindowCompositionAttribute`) refreshes at only ~30 Hz over a
running game, which stutters while the camera turns: do not use it. SLUI blurs the
game itself:

- A third window, `SLUI world blur`: `WS_POPUP`, ex `NOREDIRECTIONBITMAP | TOPMOST |
  TOOLWINDOW | NOACTIVATE | LAYERED | TRANSPARENT`, `WM_NCHITTEST → HTTRANSPARENT`
  (click-through, never activated), content a DirectComposition swap chain
  (premultiplied alpha). It has the overlay's rect and sits directly under the
  overlay (`SetWindowPos(insert_after = overlay)`); `apply_overlay_input_mode`,
  `hide_overlay_window`, `align_overlay_to` and `sync_overlay_visibility` refresh it.
- Windows.Graphics.Capture of the game HWND (the window the overlay aligns to,
  reported by the foreground thread), borderless (`SetIsBorderRequired(false)`, Windows
  11), started on the first non-empty region list, stopped after 5 s without a
  visible blurred panel. Each captured frame is blurred per region on the GPU (copy
  with a 3σ margin, mips to 1/4, separable Gaussian, upscale into the region's bounds
  with a rounded-rect mask turned by its `angle`, its `fade` profile and its opacity)
  and presented. σ = 20 / 30 / 40 px at 1080p (strength
  1-3), scaled with the height.
- A frame's px are its ContentSize bounded by its texture's own size (`frame_extent`), never
  ContentSize alone: a ContentSize change recreates the pool, but the frame reporting it still holds
  the old pool's texture. When the game minimizes while the shop holds the foreground (seen in 0.12.0
  field logs from a reporter on 「始终可见」; why it minimized there is not yet known), the pool is
  recreated at the minimized size (e.g. 334x48) and the first frame after the restore reports the full
  window in that tiny texture. Copying by ContentSize read outside it (undefined in
  D3D11) and killed SLUI with no `panic:` line (0.12.0 field logs; a probe got `DXGI_ERROR_DEVICE_REMOVED`).
- Shown only when the overlay may show and is visible, the setting is on, the blur is
  available, a region exists and a frame with the current regions was presented.
  Hiding is immediate. All window work runs on the main thread (`backdrop::refresh`);
  the capture callback only draws and presents. Close a capture session outside the
  engine lock (closing may wait for a frame callback that waits for the lock).
- Available = device, shaders and window created, borderless capture allowed, and no
  capture failure for the current game window. Windows 10 and failures fall back to
  the panels' dense fills.

| Command / event | Direction | Payload |
| --- | --- | --- |
| `set_backdrop_regions` | overlay → Rust | `{ regions: { x, y, w, h, radius, alpha, angle?, fade? }[] }` in overlay CSS px, sent only on change; ≤ 64 kept. `x, y, w, h` is the box before `angle` (radians, clockwise, about its centre) turns it; `fade` `{ offset, length, stops }` is 2-16 opacity samples evenly spaced from `offset` to `offset + length` px down the box (its own frame); an unusable fade is dropped |
| `set_backdrop_options` | overlay → Rust | `{ enabled: boolean, strength: 1 \| 2 \| 3 }` from `overlay.worldBlur` / `overlay.worldBlurStrength` |
| `get_backdrop_available` | overlay → Rust | → `boolean` |
| `slgo-backdrop-available` | Rust → all | `{ available: boolean }`, on change |

Panels register with the callback ref `useBackdropRef({ enabled?, fade? })` (attached
while mounted, so conditionally rendered elements work); one animation-frame loop reads
each element's box and turn (its transforms down from the root), CSS corner radius,
effective opacity and `inset()` clip-path, so motion, turns, reveals and fades are
followed. Unregistering re-sends at the end of the commit (microtask): a leaving panel
takes its blur at once, and one remounted under a new key keeps it.

The loop measures a frame only after a signal (`needsMeasure` in `backdrop.ts`): an
attribute change on a registered panel or any ancestor (`MutationObserver`, attributes
only, rebuilt on every register/unregister), a running animation or transition whose
target is a panel or an ancestor (`document.getAnimations()`), a panel's
`getBoundingClientRect`/`offsetWidth`/`offsetHeight` differing from the last measured
frame, or a registration. The signalled frame and the next one measure (a transition's
end state); a full measure runs at least every 500 ms for anything the signals cannot
see. Descendant DOM writes (the radar's markers every frame) are no signal by design.
A new way for a panel's region to change must raise one of these signals; a style rule
keyed on `:hover`, a sibling or `:has()` that changes a property `measure` reads would
lag up to 500 ms. In the mock preview, `window.__SLUI_BACKDROP_DEBUG__ = { measured,
skipped, stale, check }` (build-time `MODE === "mock"` only): with `check: true` every
skipped frame is measured anyway and `stale` counts frames whose regions differed from
the last sent list. `.trellis/tasks/10-31-overlay-perf/research/backdrop-check.cjs`
drives panels through opening, scenes, scoreboard, resize and radar blur and requires
`stale === 0`; run it after changing panel animations or the loop. `<html data-world-blur="on|off">` (setting × availability) picks each
panel's fill.

State a command reads with `state::<T>()` is registered on the `tauri::Builder`
(`.manage`), never in `setup`: Tauri builds the `tauri.conf.json` windows before
`setup` runs, and a release build's embedded page can invoke a command while the
next window is still being built (the release exe aborted at launch in
`updater_start` this way; dev builds load from Vite too late to show it). State
created in `setup` (the tray items) is read only through `try_state`.

### 3.2 Auto-update

The update manifest is `UpdateManifest` in `@slgo/protocol`
(`packages/protocol/v0/update-manifest.schema.json`): the Tauri updater static
format (`version`, `notes`, `pub_date`, `platforms["windows-x86_64"] { url,
signature }`) plus `min_version`. The control plane serves it at
`GET {controlPlaneUrl}/v0/update` (`UPDATE_PATH`): `200` manifest or `204` none.

- **Rust owns the state** (`src-tauri/src/updater.rs`), so it survives the hidden
  home window and drives the tray. `UpdateState { current, phase, required,
  lastChecked }`, `phase.kind` one of `idle | checking | downloading {version,
  received, total} | ready {version, notes} | installing {version} | failed
  {reason: network | signature | launch | unavailable}`.
- The home window calls `updater_start` once (mock mode never does). The address
  is the build's, never the caller's: the Vite build writes `slui-build.json`
  (`{ controlPlaneUrl }`, scripts/vite-build-info.mjs) next to index.html, Rust
  reads the embedded copy and applies `readBackendConfig`'s rule (https, http only
  on loopback). `tauri dev` embeds no frontend and reads `dist/` (the last
  `vite build`); without it the checks are `failed { unavailable }`, logged, and
  `updater_check_now` is refused. Checks run at start and every 6 h + 0–30 min jitter.
- tauri-plugin-updater downloads into memory and verifies the minisign signature
  against `plugins.updater.pubkey` before returning any byte. The signature's
  trusted comment must name `SLUI-Setup-<manifest version>.exe` (the comment is
  signed; the manifest's `version` is not), so release and publish steps must keep
  that exact file name, and since 1.0 also carry `version:<manifest version>`
  (`plugins.updater.requireSignedVersion`; release.yml signs with
  `tauri signer sign --app-version`). A mismatch is `failed { signature }`; nothing
  is written. A download past 150 MB (`MAX_INSTALLER_BYTES`) is aborted as
  `failed { signature }` instead of being read into memory.
- A verified installer stays installable until a newer one verifies: a newer
  release that fails to download or verify falls back to `ready` with the old one
  (an announced release older than it means it was withdrawn and drops it).
- Install: the verified bytes go to a fresh `%TEMP%\slui-update-<16 hex>\`, the
  branded installer starts with `--update --after-pid <pid>` and SLUI exits. The
  shell waits for that pid (only if it is `slui.exe`, 15 s), skips the welcome
  screen and runs the NSIS package elevated with `/S /UPDATE`; UAC declined shows
  重试 / 打开 SLUI, failure shows 重试 / 打开 SLUI, success relaunches SLUI
  non-elevated. Leftover `slui-update-*` directories are removed at the next start.
- **Fail-open.** An unreachable endpoint, a non-2xx answer (404 before the backend
  ships it) or a bad manifest is a quiet `failed { network }` in the 关于 row;
  no dialog, the next check retries. `required` starts unknown (`null`) at every
  launch and is set only by a successful check, so a broken update server never
  blocks play.
- **`required`** = `min_version` while the running version is below it. The
  overlay (`src/App.tsx`) then holds the client session back
  (`useClientSession(..., updateRequired)` → status `incompatible`, retry `none`)
  and the home server tile shows 「需要更新」. The server-side hard gate stays
  `protocol_version`; the route request carries no client version.
- Update UI lives only in the home window and the tray: the title-bar button
  「更新到 X.Y.Z」 (only while `ready`), the settings page's 关于 group (version, status,
  「检查更新」), the home banner while `required`, and the tray item while `ready`. It does not
  belong in the connection-status section. The in-game overlay never shows update UI.

---

## 4. Validation & Error Matrix

| Condition | Required client behavior |
|---|---|
| No Steam client identity is available | Show signed-out state and do not open a Backend stream |
| Local SteamID cannot be read or Steam is not running | Show signed-out/Steam-offline state and retry on process/account change |
| Sidecar closes with 4001 (bad token, address is not the game connection, address changed) | Show `unauthorized` with the same-PC/network hint; retry with backoff |
| Sidecar closes with 4004 (the roster does not list the player: they left, or are not on it yet) | Status `not-in-game` (home 「等待中」), every feature drops its match (`endsMatch`), poll the route every 5 s; never the same-PC hint. An older sidecar sends 4001 instead |
| The game process exits (or is not running) | Rust switches the overlay off; the session reports `game-not-running` (features drop their match), reads only the Steam identity and sends no control-plane request until the game starts |
| Control plane answers `not-in-game` | Expected before the player joins a server, not an error: status `not-in-game`, home shows blue "等待中" with the Chinese hint "等待进入游戏服务器" (never the raw English detail, no retry button); poll the route every 5 s (`retry: "poll"`, `NOT_IN_GAME_POLL_MS`), never backing off, so joining a server is noticed within seconds; the poll resets the failure count. Keep the interval inside the control plane's 30 route requests per minute per address |
| Any timer-driven retry (`poll`, `backoff`, `reroute`) | Runs `quiet`: its progress steps (`discovering`, `route-pending`, `connecting`) only bump `attempt` and clear `retry`; status, detail and Steam identity keep the last outcome until the attempt reaches a new one, so the home cards never flash every poll. A manual "重试" or an account change is not quiet and shows its progress |
| Control plane answers `rate-limited`, or is unreachable | Show offline with the reason; retry with backoff; never guess a sidecar endpoint |
| Sidecar closes with 4003 (instance ended) | Status `ended` labelled by the preceding `instance.ended` reason (none: "正在重启" / `SERVER RESTARTING`), reset feature state, resolve a new route (`reroute`); a later `not-in-game` keeps the reason; never branch on the close reason text |
| Sidecar closes with 4000/4002 | Show `incompatible`; no automatic retry |
| Route/session token is expired or bound to another server instance | Refuse the sidecar connection and request a fresh route |
| Backend event has unknown `schema_version` | Reject the event and show an incompatible-client status |
| Routed event has an unknown `type` | Skip the frame (`unsupported-event-type`): it consumes its sequence, the stream stays live, no rejectGlobal |
| Event has a different `instance_id` | Reset live round state, accept only a new baseline snapshot, and show reconnect/restarted status |
| Event `sequence` is older than the accepted sequence | Ignore it without mutating feature state |
| Minimap seed version or coordinate version is unknown | Reject map updates, keep the last valid map if safe, and show an incompatible-map status |
| Minimap payload contains unauthorized entities | Treat the payload as invalid, discard it, and record a diagnostic; never render the entities |
| Shop or chat command is rejected by SLGO | Keep the current authoritative state and show the plugin-provided failure reason |
| Backend connection is lost | Mark data stale, disable commands that require authority, and permit reconnect |
| Match snapshot contains health for a team other than `viewer_team_id` | Reject the payload as `invalid-payload`; do not pass it to the HUD |
| Match snapshot contains `loadout` (even `null`) for a team other than `viewer_team_id` | Reject the payload as `invalid-payload` |
| `generator_remaining_ms` / `pause_remaining_ms` / a `loadout` key has the wrong type | Reject the payload as `invalid-payload` |
| A loadout item id has no icon | Skip that icon; never draw a placeholder |
| Match snapshot repeats a team id or role | Reject the payload as `invalid-payload` |
| Match snapshot omits `sent_at` | Reject the event as `invalid-envelope` |
| `hud.messages` / `round.result` omits `sent_at` | Reject the event as `invalid-envelope` |
| HUD message has an unknown field or tone, text blank or over 256 UTF-16 units, a countdown token (`{time_remaining}` / `{seconds_remaining}`) without `countdown_remaining_ms` (or the reverse), both token kinds in one text, non-integer or out-of-range ms, or progress `remaining_ms > total_ms` | Reject the payload as `invalid-payload` |
| `hud.status` has an unknown field, a missing field, a count outside `0..65535`, `clip_max` 0, an unknown `reserve_icon` or kill kind, or more than 64 kills | Reject the payload as `invalid-payload` |
| `hud.spectating` has an unknown or missing field, a blank or over-64 `player_id` / `item_name`, `money` not a non-negative safe integer, or `ammo` / `round_kills` breaking the `hud.status` rules | Reject the payload as `invalid-payload` |
| Round result is a draw outside a match end, or `outcome` is `draw` without a null `winner_team` (or the reverse) | Reject the payload as `invalid-payload` |
| Friendly health is absent or null | Render an explicit unknown state; never infer a numeric value |
| HUD source changes by `server_id` or `instance_id` | Clear the prior frame, require a new baseline, and show restarted/syncing state |
| `settings.json` is missing, not JSON, not an object, or has an unknown `version` | Back up unreadable files, fall back to radar defaults, keep running |
| A saved radar value is out of range or mistyped | Clamp or restore that field only via `normalizeRadarPreferences()` |
| Saving settings fails | Keep the edit applied for this run, show the error on the home page, retry on the next edit |
| Overlay is disabled | Keep it hidden and click-through; ignore overlay shortcuts; reject interactive mode; close the shop and chat |
| Shop hotkey pressed outside the game or buy window | Ignore it; never take the mouse |
| Replay key on a match server, or while the game is not in front | Ignore it (logged); no replay UI renders outside replay mode |
| Replay command rejected / failed / unanswered in 8 s | Status line `<label>被拒绝：<reason>` (or 未送达 / 命令无响应) for 6 s; a pending seek target is dropped |
| `replay.catalog` for an older query | Drop it; only the page of `catalog.commandId` is shown |
| Saved shop hotkey is not bindable | Fall back to `B` via `normalizeHotkeys()` |
| Update endpoint unreachable, non-2xx, or manifest malformed | `failed { network }` in the 关于 row only; keep the last known `required`; retry at the next check |
| Update signature does not verify, or its signed `file:` is not `SLUI-Setup-<version>.exe` | `failed { signature }`; never write or run the file |
| Manifest `min_version` above the running version | `required` set: the overlay does not connect, home shows 「需要更新」 and the install action once the download is verified |
| The update installer cannot be written or started | `failed { launch }`; SLUI keeps running; 重试 re-checks and reuses the verified bytes |

---

## 5. Good / Base / Bad Cases

- **Good**: Two plugin instances on one host send events through the same
  sidecar. Their `server_id`/`instance_id` streams remain isolated, and a
  reconnect with a new `instance_id` starts from a complete baseline snapshot.
- **Good**: The control plane sees a player heartbeat from one server, returns
  that sidecar route, and the client moves to the sidecar without receiving
  high-frequency match data through the control plane.
- **Base**: The client is in browser preview with a mock provider; the same
  contracts and stale-state transitions are exercised without Tauri or a live
  Backend.
- **Bad**: The Backend sends all players to the client and relies on React to
  hide enemies that the player cannot see. This leaks authoritative data and
  is forbidden even if the screen appears correct.
- **Good**: A team-a viewer receives health only for team-a players; the parser
  accepts the snapshot and the opponent HUD view type has no health field.
- **Base**: A friendly health field is absent; the selector produces `null`
  and the HUD renders unknown without guessing a value.
- **Bad**: Both teams receive optional health and the component decides which
  bars to hide. The forbidden data has already crossed the trust boundary.

---

## 6. Tests Required

- Steam identity adapter: current user, no Steam client, account switch, malformed local data, and API failure.
- Identity boundary: a local-steamid route opens the sidecar stream and sends
  commands once live; an unknown identity mode or a route for another SteamID
  is refused (`scripts/contract-smoke.mjs`).
- Real adapters (`scripts/backend-connection-smoke.mjs`): route request shape,
  each rejection reason and HTTP failure, handshake frame, close codes before
  and after the baseline, timeouts, stream rejection, local disconnect, config
  validation and retry delays.
- Event envelope: valid event, unknown schema, stale sequence, and instance
  transition.
- Match HUD contract: unique team ids and roles, viewer-only health, missing
  friendly health, required `sent_at`, stable team score across role swap,
  server/instance baseline transitions, stale/disconnected state, and clock
  interpolation from the accepted snapshot frame. Top-HUD fields
  (`scripts/contract-smoke.mjs`, `scripts/hud-model-smoke.mjs`): the
  slgo-backend publish fixture parses, wrong-typed clocks/loadouts and
  opponent/spectator loadouts are rejected, clock-mode priority and
  interpolation, and the loadout-to-equipment adapter.
- Demo replay (`scripts/replay-model-smoke.mjs`, `event-routing-smoke`, `hud-model-smoke`, `scoreboard-model-smoke`,
  `settings-smoke`): replay mode enters on `replay.state` and leaves on a baseline without one; `endsMatch` clears;
  late catalog pages dropped; result before / after page; pending timeout; the seek pacer (release-only drag, merged
  arrow repeats, at most 2 per second, zero sum not sent, Escape cancels, waits for the budget); the command budget
  never lets the sidecar refuse; optimistic playback in both result / state orders; highlight intervals and the
  driver's steps; no timeline icons in the free camera; HUD clock pause / speed / skip / end and
  continuity across anchors; omniscient snapshots give both teams `observer` with money; old settings files get the
  replay key without losing theirs. End to end: fake-plugin `--replay` checklist in task `11-07-demo-replay-slui`
  `research/e2e.md`.
- Visibility boundary: an unauthorized minimap marker is rejected before the
  React map component receives it.
- Multi-instance routing: events from two server instances sharing one sidecar
  cannot overwrite each other's accepted state.
- Presence routing: a player heartbeat creates a route with a lease/TTL;
  expiry removes the route and prevents stale server selection.
- Session binding: a route token for player X and instance A is rejected by
  sidecar instance B.
- Map resolution: a supported seed/version produces the expected map geometry
  and coordinate transform; an unsupported version is rejected.
- Generator regression: fixed fixture seeds produce stable room identities,
  positions, rotations, zone bounds, and connectivity for each supported
  template version.
- Sidecar latency: the loopback plugin path does not depend on the public
  client connection and remains usable while a client reconnects.
- Shop and chat: plugin success, plugin rejection, connection loss, and
  reconnect without duplicate command application.
- Windows smoke test: passive click-through and interactive mode must remain
  independent from Backend connection state.
- `scripts/settings-smoke.mjs`: settings fallback, version, clamping,
  per-field recovery, hotkey validation and virtual-key mapping, round trip.
- `scripts/desktop-adapters-smoke.mjs`: overlay state, game process and the
  session status bridge, including invalid payloads and event routing.
- Game session lifecycle: `endsMatch` (`scripts/contract-smoke.mjs`), each feature model smoke resets on
  `not-in-game` and `game-not-running`, the closed-game attempt (no discover, no route, no retry, identity kept) and
  4004 in a live session (`scripts/backend-connection-smoke.mjs`).
- `src-tauri/src/settings.rs` unit tests: atomic save, rejection of non-objects,
  and backup of corrupt or non-UTF-8 files.
- Auto-update: `scripts/contract-smoke.mjs` (manifest fixture and rejections),
  `scripts/update-model-smoke.mjs` (state parsing, title bar, 关于 row, required banner and gating,
  adapter), `src-tauri/src/updater.rs` unit tests (state machine, `min_version`,
  signed file name, temp directories, installer arguments),
  `scripts/installer-model-smoke.mjs` and `installer/src-tauri/src/lib.rs` tests
  (unattended update flow and `--update --after-pid` parsing).

---

## 7. Wrong vs Correct

### Wrong

```ts
// The UI receives an omniscient snapshot and hides enemies locally.
const visiblePlayers = snapshot.players.filter((player) =>
  player.team === myTeam || player.isSpotted,
);
```

### Correct

```ts
// The Backend/plugin sends only entities this player may know about.
const visiblePlayers = event.payload.visiblePlayers;
```

The visibility decision belongs to SLGO's authoritative data path. SLUI may
render the filtered result, but it must not be the security boundary.

### HUD health: Wrong

```ts
// The generic payload exposes opponent health and leaves authorization to JSX.
const health = player.health ?? 100;
return isOpponent ? null : <HealthBar value={health} />;
```

### HUD health: Correct

```ts
const parsed = parseMatchSnapshot(payload); // rejects opponent health
const hud = selectRoundHud(state, nowMs);    // opponent view has no health
const health = viewerPlayer.health;          // number | null; null is unknown
```

---

## Pending Decisions

These are the remaining implementation questions that cannot be safely
inferred from the product boundary:

1. Resolved 2026-09-27: claimed SteamID + sidecar IP binding. Stronger proofs
   (Steam session ticket, OpenID, device signature) remain reserved identity
   modes in case the IP-binding trade-offs stop being acceptable.
2. How does a sidecar discover/register `server_id` values and isolate several
  plugin instances on the same host?
3. Resolved 2026-10-18: no game version is pinned. The plugin sends the
   actual layout (minimap v6); coordinates are Unity world XZ at 15 Hz.
4. Resolved: the control plane returns the sidecar endpoint in the route
   (sidecars register their public endpoint); UI components never choose it.
