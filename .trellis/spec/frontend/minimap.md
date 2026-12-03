# Minimap Contracts

## 1. Scope / Trigger

Apply these rules to radar contracts, map resolution, connection diagnostics,
viewpoint/camera changes, mock streams, and game foreground integration.
The client displays only Entrance and HeavyContainment. Backend LOS filtering
remains authoritative; the client validates structural and relationship errors.

## 2. Signatures

```ts
type RadarPreferences = {
  alwaysCentered: boolean; orientation: "fixed" | "heading-up";
  mapBlend: boolean; blurBackground: boolean; backgroundAlpha: number;
  hudScale: number; mapScale: number; alternateMapScale: number;
  squareWithScoreboard: boolean; forceSquare: boolean; dynamicZoom: boolean;
};
type GameForegroundState = { focused: boolean; revision: number };

resolveMinimap(init: MinimapInit): Promise<MapGeometry>;
minimapReducer(state: MinimapState, action: MinimapAction): MinimapState;
normalizeRadarPreferences(value?: Partial<RadarPreferences> | null): RadarPreferences;
useMinimapFeature(options?: {
  preferences?: Partial<RadarPreferences>;
  controls?: Partial<{ alternateZoomActive: boolean }>;
  now?: () => number;
});
selectMinimap(state: MinimapState, nowMs: number,
  preferences?: Partial<RadarPreferences>): MinimapViewModel;
subscribeGameForeground(listener: (state: GameForegroundState) => void): () => void;

interface SlgoConnection {
  subscribe(listener: (event: SlgoEvent) => void): () => void;
  subscribeStatus(listener: (status: ConnectionStatus) => void): () => void;
  subscribeDiagnostic(listener: (diagnostic: MinimapDiagnostic) => void): () => void;
}
```

The feature hook receives all three notifications through the session callbacks.
App must forward status changes immediately; a React effect observing only the
last batched status can miss a connecting/baseline-required reset.

## 3. Contracts

- Envelope remains protocol 0 / schema 1. Both minimap events require nonempty
  `round_id`, valid `sent_at`, and payload `minimap_schema_version` 6, 7 (demo replay, free camera) or 8 (match
  servers, `speaking`). SLUI declares all three in `session.open` (`MINIMAP_SCHEMA_VERSIONS`); the sidecar sends a
  client that lacks 8 a v6 copy without `speaking`.
- Markers (since v3) carry `status` (`live` / `last-known` / `dead`) and
  `status_age_ms` instead of `is_alive`. The SLGO plugin runs the CS2 radar
  state machine (last-known 6000 ms, death 4000 ms); the client never keeps an
  omitted marker or invents a last-known pose. `last-known` is opponent-only,
  `self` is `live` exactly when the viewer is alive, and the viewpoint must
  match a `live` marker. `status` is part of the authorization key, so any
  status change needs a new `visibility_revision`.
- `observed` markers come from the plugin's observation rights (the same rule as
  nametags and first-person spectating: e.g. a dead Casual player, an authorized
  team-less spectator, Overwatch). They are never self, never a teammate of an
  assigned viewer, never `last-known`, and are the only markers a team-less viewer
  may receive. A viewer that is not alive may follow a `live` teammate or
  `observed` player (including an opponent). The client never infers these rights.
  Markers on the other team than the viewer use the red enemy style; a team-less
  viewer sees team colors. The followed marker shows its view sector and heading.
- Friendly markers (self included, death X too) use the CS2 five-colour slot
  colour from `playerSlotColors` (hud/presentation.ts), the same source as the top
  HUD counter and the chat dot, so one player keeps one colour everywhere. The
  role colours are a fallback before a match snapshot, and what a team-less
  observer sees (CS2 never washes an observer's dots with teammate colours; it
  keeps the side colours, here SLGO's role colours NTF `#1ed2ff` / SCP `#ec6972`,
  user decision 2026-11-17). CS2 also falls back to side colours for a playing
  member outside competitive modes or on servers for more than 10 players:
  `teammateColorRule(hud).slots` false (cs2-visual-replication.md "Teammate
  colours") reaches `MinimapRadar` as `teammateColors={false}`, and every friendly
  marker, self included, takes the `ntf` / `scp` wash (no white `self`). Opponents and
  last-known ghosts stay red. The heading tip is never washed: it keeps the
  original white image with its black outline (the wash rule `.minimap-marker img`
  must not outrank the `filter: none` on `__heading` / `__ghost`; give those a
  selector at least as specific, e.g. `.minimap-marker .minimap-marker__heading`).
  The heading box is 12.375×12.375 at top -13.75 over CS2's native 11px dot: the
  9×9-over-8px ratio tuned in game (~4px of white tip beyond the disc), scaled to
  the native dot when the markers moved to CS2 sizes plus the icon scale. The source wedge's axis is at x=16.5 of
  32, so it is centred with `transform: translateX(-51.5625%)`, never a
  fractional `left` (browsers snap that to device pixels and the tip drifts off
  the dot's axis).
- v4 commander keycard (SLGO's C4) follows the CS2 radar bomb (CS:GO
  `sfhudradar.cpp`: `player_has_c4` on spotted players, `m_fBombSeenTime`,
  `BOMB_FADE_TIME = 8`). `has_commander_keycard` may be true on any `live`
  marker (an opponent spotted while carrying it included), at most one per
  frame. `commander_keycard` is null or `{ x, y, z, zone, room_id, team_id,
  status, status_age_ms, state }`, the card as a radar item when no marker holds
  it; `team_id` is the match team currently playing NTF (the plugin takes it
  from `MatchTeamManager`, never from marker roles) and decides the enemy colour.
  `state` is `carried` / `dropped` / `planted` (planted = in the generator the NTF
  side started, fixed there like the CS2 planted bomb). `live` (age 0, `dropped`
  or `planted`) = seen now; `last-known` = where the viewer's side last knew it
  (any state), `age < MINIMAP_KEYCARD_FADE_MS` (8000). The plugin alone decides
  knowledge (NTF side and NTF observers always know a dropped or planted card,
  SCP side only with line of sight); the client never infers it. Both are in
  `authorizationKey` (holder flag per marker + item `[status, state]`), mirroring the plugin `Signature`, so a
  change needs a new `visibility_revision`; age changes reuse it. The item room
  must belong to its zone (`validRooms`).
- Keycard rendering follows CS2 `RI_BombDefuserPackage` (client.dll, task
  `11-17-minimap-cs2-slui` research). That package is not icon-scaled, so it keeps its
  native size: the holder gets `KeycardNTFCommander.svg` (16×16 box, black drop shadow)
  centred *over* its dot like the CS2 bomb pack over its carrier, undoing the marker's
  icon scale (`scale(calc(1 / var(--radar-icon-scale)))`). Wash as CS2 `CreateBombPack`:
  the carrier's marker wash (slot colour; red for an opponent), but the neutral wash
  (`${id}-commander`, via `--pack-wash`) for a viewer on no team (`observer`) and for a
  friendly carrier while teammate colours are off. CS2's neutral wash is orange `#ff9b25`;
  SLGO uses the SL NTF Captain (指挥官) role colour `#003dca` (user decision 2026-11-17).
  The item is the same icon, white for its own side (neutral with teammate colours off),
  neutral for observers and red when `team_id` is not the viewer's team. On the ground it shows the `#DroppedBomb` pulse ring (110px,
  2px `#880000`); once `planted` it adds the `#PlantedBomb` ring (70px, 2px `#D10000`),
  so a planted card shows both, as CS2's visibility mask does. Both screen blend with
  `DroppedBomb--Animate` 0.75s. A planted card also pulses CS2 `PlantedBombAnimateRed`
  (red drop-shadow 1px `#71060666` / 2px `#af0707aa` / 3px `#d50808ee`, 0.65s). The
  24px `BombPlantedIcon*` panels are never shown by CS2 and are not drawn. A `last-known` item fades as
  `1 - age/8000` with age advanced by the local clock (`keycardOpacity`) and is not
  drawn once expired. It uses the markers' projection and edge clamp
  (`clampToRadar`), shows only the icon at the edge, renders beneath every player
  marker and never drives the camera; dynamic zoom fits it while it shows. The item wash goes through
  `--keycard-wash` with an empty fallback (`var(--keycard-wash,)`), never `none`:
  `none drop-shadow(...)` is an invalid filter list and silently drops the
  shadow. Mock preview:
  `?minimapKeycard=carried`, `=dropped`, `=planted` or `=lost` (8 s fade loop); with
  `viewerTeam=team-b` the carried card sits on the spotted NTF enemy.
- While a generator overload runs (HUD `clockMode === "generator"`, SLGO's planted and
  not defused bomb; App passes `generatorActive`), the round frame turns `#ff0000` and
  pulses CS2 `RadarBombPlantPulse` (opacity 0.1 / 0.6 / 0.8 / 0.6 / 0.1, 0.65s linear). It
  is HUD knowledge every player has, like CS2's game-rules flag, not radar visibility.
  Mock preview: `?hudClock=generator`.
- v5 bombsites (CS2 radar `BombZoneA/B`, SLGO generator sites) live in
  `minimap.init.bombsites`: a required array (empty allowed, at most 26) of
  `{ label, x, y, z, zone, room_id }`, a heading-less pose with the marker
  zone/room rules and `label` one uppercase letter (`typeof` string and
  `/^[A-Z]$/`, never coerced), unique in the init. The order carries no meaning.
  The plugin alone decides the set (its configured generator rooms in config
  order = A, B, ..., a missing room skipped without shifting later letters) with
  the same calculation that places the generators; the client never derives
  sites from rooms. `positions` is unchanged apart from the version.
- Bombsites are committed together with the geometry (`MinimapState.bombsites`)
  on `resolved`. Since v6 the parser itself rejects an init whose non-null
  bombsite `room_id` is not one of its `rooms` in the same zone, so the reducer
  never sees such sites. They are static map data: shown
  whenever the geometry is (warmup with no frame, stale / invalid positions and a
  dropped connection that retains the geometry included). Every path that drops
  the geometry drops them too (spread `NO_MAP`, never a bare `geometry: null`),
  so they cannot outlive or mismatch the map they were validated against; they
  return only with the next init's resolution. Never part of `authorizationKey`; they never drive
  the camera or dynamic zoom. `selectMinimap().bombsites` uses `clampToRadar`
  (the markers' projection and edge clamp); the full map fits them unclamped.
- Bombsite rendering follows CS2 `.BombZone`: SLUI-drawn white `A` / `B`
  letters (`bombsite-a/b.svg`, after `icon-bomb-zone-a/b_png.png`), washed `#ffcc00` through the shared
  sRGB `ColorWash` (`${id}-bombzone`) via `--bombsite-wash` with an empty
  fallback, plus two 1px `#111` drop-shadows. Width follows the source aspect,
  centred on the site with `translate(-50%, -50%)`. Clamped to the edge: 18px
  high (6% of the 300px panel), opacity 0.7; in range: 12px (`.BombZone_OnMap`,
  4%), opacity 0.4. That tiering is inferred from the class names (user accepted
  2026-10-02). Letters from C on are heavy `#ffcc00` text with the same outline.
  They are always upright (the HTML layer never rotates) and render first in
  `.minimap-radar__markers`, beneath the keycard item and every player marker.
  Mock preview: the init carries A = Hcz939, B = HczNuke (`HczWarhead`) computed
  with mock-only copies of the plugin `GeneratorConstants` offsets;
  `?minimapBombsites=0` sends an empty list (toggling it sends a new init).
- CS2 marker rendering (CS2 `client.dll` / CS:GO `sfhudradar.cpp` timings):
  `last-known` is the red ghost `?` (upright, 6.6×11, opacity 0.8) and fades as
  `1 - age/6000`; `dead` is the death `X` (14×14, washed red for enemies, white for
  self, team color for friends) and fades as `1 - age/4000`. Age = the frame's
  `status_age_ms` + local monotonic time since receipt; an expired marker is not
  drawn even while its frame is fresh. At the edge a ghost uses the offscreen
  arrow, a death `X` stays an `X`. Frozen markers render beneath live ones, are
  never interpolated, and never drive the camera or viewpoint; dynamic zoom fits them
  while they fade (they are drawn elements).
- Player markers are CS2 `PlayerIcons` at native Panorama sizes (OnMap 11, EnemyOnMap
  13, OffMap 22 at y -1, Death 19, Ghost 9×15, ViewFrustrum 128×64 at y -12; the
  heading tip keeps its tuned ratio to the disc) scaled as one by
  `radarIconScale(zoom) = 0.6 + 0.65 · clamp(zoom, 0, 1)` (CS2
  `cl_radar_icon_scale_min` default 0.6, not a setting). `zoom` (`radarZoom`) is the
  active map scale when following, the overview's equivalent map scale on a round
  overview, and CS2's fixed `1 / 2.4` on the square radar. `selectMinimap().iconScale`
  feeds `--radar-icon-scale` on the marker layer; `.minimap-marker` scales from its
  0×0 origin, so positions and the edge clamp stay in unscaled radar pixels. The old
  "~0.73" marker scale was this formula at mapScale 0.25 (0.7625).
- CS2 `#Selected` (client.dll, task `11-17-minimap-spectate-number`): `RadarMarker.selected` =
  `followed && viewer.is_alive === false && !edge`. CS2 sets it only while the local player is an observer, on the
  player it follows in first or third person (`GetLocalOrInEyeCSPlayer`), never in free roam, never on a death /
  ghost / off-map icon. So a living viewer (whose followed marker is self) never has one, a dead team member
  following a teammate, a team-less spectator and a replay viewer following a player do, and a v7 free camera
  (`player_id: null`) follows and selects nobody. Drawn as the SLUI-drawn white `selected.svg` (teardrop ring on the
  dot plus a forward glow), 42×36 at `left -21px; top -28px` (centred, y -10), in a second rotated
  `minimap-marker__direction` after the dot (CS2 lists it last in `#PI_FirstRotated`: over the dot, turning with the
  heading), `filter: none` with a selector as specific as the wash rule, scaled with the marker. `data-selected`.
- CS2 `#PlayerNumber`: drawn only for a team-less observer (`MinimapViewModel.observer`; CS2: Spectator team, GOTV
  or demo playback, never a playing alive or dead player) on live in-range markers (`radarMarkerNumber`). The
  numbers come from `playerObserverNumbers(hud.teams)` (hud/presentation.ts), App passes them as `playerNumbers`:
  CS2's team-counter list, CT side (SLGO SCP) then T side (NTF), each in match.snapshot order like the slot colours,
  contiguous, position i = `(i + 1) % 10` (six SCP players: 1-6, NTF from 7). CS2 draws no number at all on a
  server for more than 10 players: `playerObserverNumbers(teams, teammateColorRule(hud).numbers)`, which reads
  match.snapshot `player_limit`, or the roster size from a plugin without it. `.minimap-marker__number`: 500 10px `Stratum2 Radar`, black, no shadow, upright (outside any rotated
  span), centred on the dot with CS2's 1px top / right margins (net 0.5px down, 0.5px left), scaled with the marker.
  `PlayerLetter`, footstep rings and team-counter numbers are not drawn. Mock preview: `?minimapViewer=observer`
  (team-less, every marker observed, opponents from the roster's SCP players, following `minimapSpectate`).
- Demo replay camera path (SLGO, task `12-03-replay-camera-panel`; SLGO design 11-30-replay-camera §7.2): while the
  replay camera panel shows, `MinimapRadar` takes `cameraPath` (`RadarCameraPath`, from `cameraRadarPath`) and draws
  one SVG between the map and the markers, clipped to the radar shape: the shot's `preview_path` as a 2px `#ffd94d`
  polyline in projected world space under `cameraToRadar` (`vector-effect: non-scaling-stroke`), and a `path` shot's
  keys as numbered diamonds placed per frame with `worldToRadar` (6px half-diagonal, 7.5 selected with a white
  outline; fill by interp like the in-game display). Keys are diamonds, never discs: observer numbers already draw
  players as numbered discs. Not in the radar's own state; the radar's data and camera are unchanged.
- CS2 `#SpeakingOnMap` / `#SpeakingOffMap` (client.dll, task `11-17-minimap-speaking`): v8 markers carry a required
  boolean `speaking`, which the parser allows to be true only on a `live` `teammate` (never self, an opponent, an
  observed player, a death X or a ghost, so never for a team-less viewer or a replay). The plugin sets it when the
  server delivered that teammate's voice to this viewer within 0.2 s (CS2: playing their voice and allowed by
  `m_AudiblePlayers`; SL: `VoiceTransceiver.OnVoiceMessageReceiving` after SLGO's voice routing; SCP-939 mimicry
  excluded). It is not authorization: it stays out of `authorizationKey` (and the plugin `Signature`) and toggles
  under one `visibility_revision`. `RadarMarker.speaking` comes from the newest frame, never interpolated or faded
  (CS2 just sets the mask bit). Drawn in the marker's first rotated `minimap-marker__direction`, after the view
  sector and before the heading / dot / edge arrow (CS2 lists them right after `#ViewFrustrum`): in range
  `speaking-onmap.svg` 18×18 at `left/top -9px`, at the edge `speaking-offmap.svg` 26×24 at `left -13px; top -15px`
  (y -3) under the edge arrow, turning with the edge angle. Both keep their source fill `#68ac4b` and get the
  `${id}-speaking` wash `#78ff00` (sRGB multiply, inline `filter` so it beats the marker wash), scaled with the
  marker. `data-speaking`. Mock preview: `?minimapSpeaking=on|off`; the default `cycle` (1.5 s on / off) runs only
  while the preview moves, so still audits stay deterministic.
- v6 init carries the plugin's actual layout and pins no game version:
  `coordinate_system: "unity-world-xz"`, `grid` `{ x, z }` (the game's room
  cell, finite and positive) and `rooms` (1-256 `{ room_id, zone, name, shape,
  prefab, x, y, z, yaw_degrees }`, unique ids). `name` / `shape` / `prefab` are
  the game's open identifiers (non-blank, at most 64 characters): never reject
  an init for an unknown value; degrade it. There is no client-side map
  generator, seed or holiday (removed 2026-10-18 with the vendored map-seed).
- `map_id` identifies a physical generation. Geometry caches use the full
  layout descriptor (`mapDescriptorKey`: schema, coordinate system, grid,
  rooms), and the same `map_id` arriving with another layout is
  `incompatible`. A cache hit does not authorize a new session, round, or map
  without baseline/init.
- Positions atomically replace viewer, viewpoint, scoreboard, and markers.
  Viewer is the authenticated route SteamID and stable team. A dead viewer may
  follow an authorized living teammate without reducing the shared marker set.
- Every nested object uses an explicit field whitelist. Enum validation checks
  the primitive string type before membership; never coerce untrusted values.
  Positions/yaw/rate are finite; sequence/revision are nonnegative safe integers.
- The viewpoint must exactly match a living self/teammate pose in the same frame.
  Null viewpoint fits both zones in fixed orientation while retaining fresh
  authorized markers. No historical death position supplies the camera.
- `visibility_revision` tracks membership/team/visibility changes. Same revision
  permits only movement, headings, scoreboard, and authorized viewpoint changes.
  Room references must validate before committing the revision or authorization
  key; a pending frame is not an accepted authorization state.
- Renderer projects world `(x, -z)`. Yaw 0 is +Z; yaw 90 is +X. Following camera
  and followed marker consume the same interpolated pose, with shortest-angle
  interpolation and no extrapolation or interpolation from dead markers.
- Live poses play out on the plugin's capture timeline (envelope `sent_at`),
  never by arrival time. In game, captures were 67 ms apart (sd 1.9 ms) but
  arrived 61/61/80 ms apart; a window anchored at each arrival held or jumped
  on ~90% of turning frames. The playout instant is `now + min(sent - received)
  - max(capture gap, 1000/hz)` over the last 3 s: the worst recent transit plus
  one capture gap, so the next frame is normally already buffered. When the
  target moves, the playout clock slews at most 5% off real time; it snaps only
  beyond 250 ms, and restarts with the stream (stale, reset, a backwards
  capture time). Past the newest capture it holds; it never extrapolates.
  Buffered frames supply poses only for players the latest frame authorizes,
  with the same live status, zone, visibility and team; frames the playout
  has passed are dropped. Frozen markers, fades and staleness stay on receipt time.
- Radar uses a stable 300px design panel with a 250px circle or 290px square
  within the shared 1920x1080 overlay scale, multiplied by radar-only `hudScale`.
  Shape is `forceSquare || (fullMap && squareWithScoreboard)`. Camera projection,
  SVG clipping, offscreen markers and full-map fitting must share that shape
  and view size. Items clamp to the edge at 98 % of the half size (CS2
  `(VisSize · 0.98 · 0.5)²`, `RADAR_EDGE_CLAMP`; the square keeps its Chebyshev metric).
  The marker layer is not clipped to the viewport (CS2 clips only the 300px panel at
  `rect(4px, 295px, 295px, 4px)`), so an off-map icon may reach past the round frame.
  Only the round radar draws its 1px frame (CS2 `#Radar__Square--Border` is
  collapsed). The radar fades in over 0.1s linear on mount (CS2 `.hud-radar`).
  Full map fits both zones with 12px inset (SLUI's own fit) and never changes
  overlay input mode. At mapScale=0.70 the circular radius is 45 world units;
  otherwise it is `45 * 0.70 / mapScale`. Square mode preserves the same
  world-to-design-pixel scale and uses the additional visible area.
- Room placement uses the plugin's actual room centers and rotations.
  Room artwork is the maintained SCP-079 room SVG set in
  `public/assets/minimap/rooms/`. Resolve by `prefab` using the explicit
  `byPrefabName` mapping in `room-artwork.json`; neither
  `Unnamed` nor the shared checkpoint display name identifies the artwork.
  A prefab missing there (a room added by a game update) uses the explicit
  `byZoneShape[zone][shape]` generic artwork (`artwork.generic`, diagnostic
  `unknown-room-artwork`); every known prefab of a shape opens toward that
  artwork's sides. A room of an unknown shape has no artwork and is not drawn
  (`MapRooms` skips it) but stays in `roomById` with its grid-cell footprint
  for bounds and the location title. Wire names (prefab, zone, shape, room
  name) resolve only through own keys, never inherited ones like
  `constructor`.
  Preserve the source paths and opacity layers. Keep provenance and asset hashes
  with the bundled files; production and tests use only repository files.
  Pin the hashed room-art mapping and SVGs to `text eol=lf` in
  `.gitattributes` so Windows checkout does not change their source hashes.
- Each supported room's full 256x256 SVG canvas occupies its world grid
  cell (`init.grid`, currently 15x15) with the center anchor. In projected world `(x,-z)`, the equivalent
  image transform is `translate(x,-z) rotate(rotationY) scale(15/256)` with
  image origin `(-128,-128)`. That transform is static (`roomArtworkToWorld`);
  the camera is one `cameraToRadar` transform on the `.minimap-map__camera`
  group above the memoized rooms, so a camera move rewrites one attribute. The
  zone colour wash is baked into the image, never an SVG `filter`:
  `resolveMinimap` loads each artwork file once and gives every room
  `artwork.washedHref`, the file with each `fill="#rrggbb"` multiplied by
  `ZONE_WASH[zone]` as a data URL (`roomWash.ts`; the room keeps the file path in
  `artwork.href` / `data-artwork`, and draws the file itself if its load failed).
  Each room also gets `artwork.blendHref`, washed with `BLEND_WASH` (the zone wash
  divided by `ZONE_WASH_PEAK` = 96/255, so its brightest channel is 255) for the
  `mapBlend` layers below.
  The artwork paints with flat 6-digit fills only (`minimap-wash-smoke` checks it),
  so this gives an sRGB colour-matrix filter's pixels. Measured on WebView2's GPU
  path (task `10-31-perf-radar-zone-filters`): a filter per room is re-rasterized
  on every camera move (GPU 6.5-7.2% vs 5.3-5.4% baked); one filtered group per
  zone costs the same as baked but drew hairlines in game, along each group's
  filter-region edge and where the two layers meet at the Entrance / Heavy
  Containment border; headless software raster ranks these structures
  differently, so measure such changes in WebView2. Do not add the artwork's native 180-degree
  correction after changing projections or stretch the drawn area to the
  grid. Full-map bounds
  must include rotated full-canvas corners, not the former chamber squares.
- No adjacency or connector topology is kept: the radar never drew it.
  Source artwork supplies room illustrations, not collision walls or
  connectivity. Some special rooms explicitly share artwork in the mapping;
  document that reuse. The checkpoint halves' SVG exits already meet at their
  shared grid boundary (smoke-tested on the static layouts); draw no center
  lines through the room artwork.
- The user's approved CS2 visual update removes all per-room labels from inside
  the map. Do not retain an unused label layout function or reintroduce text in
  the SVG layer. The sole location title below the radar uses validated
  viewpoint room identity and the explicit Chinese vocabulary, falling back
  to its zone when unnamed. No internal prefab identifiers appear as text.
  Sources are in `public/assets/minimap/SOURCE-MAP.md`.
- All eleven radar preferences have centralized defaults and normalization.
  `backgroundAlpha` clamps to [0,1], `hudScale` to [0.8,1.3], base/alternate map
  scales to [0.25,1]. Wrong types and non-finite numbers fall back to defaults;
  do not coerce strings or overwrite caller objects. Partial orientation-only
  inputs remain supported. The user's `cs2-reference` preset (heading-up,
  mapScale=0.25, alpha=0.63, hudScale=1) is distinct from SLUI defaults and is
  not claimed to be CS2 factory settings.
- Alternate-zoom activation is a separate transient control, not scoreboard
  visibility and not a mutation of base mapScale. Focus loss/stale/source reset
  suppress it; an old held-true input must not silently reactivate on recovery.
  Full-map/absent-viewpoint overview takes precedence over manual/dynamic zoom.
- Dynamic zoom is CS2 `cl_radar_scale_dynamic` (client.dll; `dynamicZoom.ts`). It runs
  only on the round radar, while focused, with a fresh frame and a viewpoint, never on
  the full map. Target = the largest horizontal distance from the viewpoint to every
  drawn element: live markers at their displayed (interpolated) poses, fading
  last-known / death markers and the keycard item while it shows; no zone filter
  (Entrance and Heavy Containment are one level); bombsites are not fitted. The
  reducer keeps a smoothed distance: a target at or above it applies at once and
  clears the hold; a smaller one starts a 4 s hold at its first frame (not restarted
  by later smaller targets), after which the distance approaches the target at
  13.208 m/s (CS2 520 units/s at 1 unit = 0.0254 m). The selector uses
  `max(target, stored)`, so growth never waits for a tick. Scale =
  `dynamicZoomScale`: the farthest element at 95 % of the half size, within
  [0.25, selected scale]. Identity (viewer, team, followed player, shape,
  orientation, centring, selected scale) or a backwards clock restarts it; the
  followed player crossing zones does not. Keep only scalar/time state, never
  retained enemy poses; clear it when its source/context stops applying.
- Camera cost: `createRadarCamera` runs on every displayed frame. So
  `camera.ts` caches, per `MapGeometry` object (`WeakMap`), each zone's corners in
  projected `(x, -z)` (`Float64Array`) and the overview `farthest` per shape.
  `MapGeometry` is immutable once `resolveMinimapSync` built it: derive a new
  object instead of mutating `rooms`, `footprint` or `bounds`, or the cache serves
  the old extent. Key caches by the geometry object only, never by descriptor
  string. A caller building many cameras from one preference set normalizes once
  and calls `radarCameraFor(geometry, viewpoint, normalizedSettings, fullMap, scale)`;
  `createRadarCamera` keeps normalizing its `Partial` input. Camera output stays
  bit-identical to the uncached algorithm (same rotation products and order;
  min/max folded with `Math.min`/`Math.max`, so `-0` matches the spread form).
- The radar blur is SLUI's world blur (cs2-visual-replication "World blur",
  system-boundaries 3.1): with `blurBackground` on, the viewport (circle or
  square, its own corner radius) registers through `useBackdropRef`, and the
  game behind it blurs at the shared world-blur strength (CS2's radar uses the
  same `hudWorldBlur` as every HUD panel). Never a page `backdrop-filter` (the
  transparent WebView cannot sample the game); the mock preview shows the
  world-blur stand-in. The blur sits under the whole viewport, so the artwork and
  markers stay sharp.
- `mapBlend` is CS2 `cl_hud_radar_map_additive` (Panorama `-s2-mix-blend-mode:
  additive` on `Radar__*--InnerTransform`): the map adds to the blurred world
  under the black fill, M + (1 - a)·W. The page can never blend with the game (a
  `mix-blend-mode` only sees the radar's own layers; screen over the black fill was
  a no-op until 2026-11-03); DWM composites the page over it as C + (1 - α)·W
  (premultiplied). So the radar outputs α = a and C = M (`mapBlendLayers` in
  `roomWash.ts`): `.minimap-radar__base` (opacity a) holds an opaque black fill,
  the `blendHref` rooms, and `.minimap-radar__dim`, black at `1 - roomOpacity`
  over the rooms, which scales the map as one picture (per-room opacity misdrew the
  antialiased seams between rooms). Exact while the wash fits under a (a >=
  `ZONE_WASH_PEAK`, default 0.63). Below that no premultiplied pixel can carry it
  (C <= α): `.minimap-radar__lift` draws the rooms once more at `liftOpacity`,
  keeping C = M and raising α inside rooms only to the peak; a partly covered pixel
  comes out at most 3/255 brighter. Outside rooms the fill stays a either way.
  With `mapBlend` off the rooms cover the fill opaquely as before. No filters (task
  `11-03-radar-map-blend`).
- The radar draws no SLUI status text (no live/sync/stale/offline row, no
  "队伍视野", no centred empty-state text, no zone caption): CS2 has none. The
  availability stays in `data-availability` and diagnostics.
- The location title is CS2 `#DashboardLabel`, sized from an in-game 1080p measurement
  rather than Panorama's 22px (its CJK fallback inks smaller): 18px, `top: 299px`, so
  "T起始点" inks 64×17 with its top 31px below the circle, as in game.
- Do not globally fade markers/text for background alpha. Background alpha remains independently
  configurable.
- Freshness uses local `performance.now()` and
  `max(1000, 3000 / position_update_hz)` milliseconds. Other feature events do
  not renew minimap age. Invalid/stale/disconnected frames clear all markers
  and temporary full-map state immediately.
- Scoreboard input is plugin actual UI visibility, never CapsLock state.
  Foreground loss disarms zoom; restoration requires a current false frame
  before a later true frame. Windows checks the foreground process image's
  `SCPSL.exe` basename with limited query rights. The browser fixture is a
  separate fake source and proves no native game focus behavior.
- Preview uses `.env.mock` via `npm run dev:mock`, 15Hz frames, and the gated
  `window.__SLUI_MINIMAP_DEBUG__` interface. It does not provide production
  authentication, WSS transport, or actual game scoreboard bridging.
  `minimapPreset=cs2-reference` selects the supplied screenshot configuration;
  `minimap<FieldName>` parameters override fields (e.g. `minimapMapScale=1`).
  Debug `configure` accepts the same direct fields and `alternateZoomActive`.
  `background=0` explicitly disables the page scene.
  The preview-only `dynamicTargets=near|far` fixture exercises real zoom changes;
  it changes existing authorized marker poses and never adds wire fields.
  `minimapLastKnown=1` turns the second enemy into a looping 6 s last-known marker
  and `minimapDeaths=1` adds a looping 4 s dead teammate; toggling either bumps the
  preview revision, like any status change.

## 4. Validation & Error Matrix

| Input | Result |
| --- | --- |
| Old sequence | Ignore without refreshing age, clearing markers, or changing live status |
| Invalid baseline payload | Do not activate the sequence guard's baseline eligibility |
| Valid envelope, invalid minimap payload | Consume sequence; publish a safe local diagnostic; clear dynamic data |
| Unknown minimap version | Local incompatible state; later valid HUD/shop remain usable |
| `speaking` on a v6 / v7 marker, missing on a v8 marker, or true off a live teammate | The parser rejects the frame (`invalid-payload`) |
| Unknown envelope version or wrong authenticated viewer | Revoke connection eligibility; require a new authenticated connection |
| Invalid JSON/route while connected | Publish global status; require a new baseline |
| Invalid room while geometry loads | Reject on resolution without committing its visibility revision |
| Bombsite room outside its zone or not in `rooms` | The parser rejects the init (`invalid-payload` diagnostic, no geometry, no bombsites) |
| Unknown room name / prefab / shape | Title falls back to the zone / zone + shape generic artwork / room not drawn; geometry diagnostic only |
| Late resolver after reset | Ignore by request token and descriptor/source qualification |
| Stale positions while HUD continues | Clear all dynamic markers; preserve applicable static geometry |
| Focus restored with scoreboard true | Keep normal camera until false then true arrives |

Diagnostics carry only fixed client categories and validated envelope metadata,
including event type, source, round, sequence, event ID, and monotonic receipt
time. Never attach raw payloads, markers, or server-supplied error strings.

## 5. Good / Base / Bad Cases

- Good: a dead player changes between two teammates while both teammates'
  authorized enemy markers remain visible.
- Base: no viewpoint is available; both zones and fresh team markers still show.
- Bad: a rejected loading frame advances revision and prevents legal recovery.
- Bad: array `["spotted-by-self"]` passes a `String(value)` enum check and
  bypasses the dead-viewer rule or crashes marker rendering.

## 6. Tests Required

- `npm test`: protocol, adapter/session, layout geometry, reducer/camera,
  preview provider, and foreground subscription tests. Geometry runs on four
  static layouts (`src/mocks/minimap-layouts.json`: the plugin's own
  minimap.init rooms, exported from the game by the Debug-only
  `MinimapDevExport` for fixed seeds, holidays forced; see the file's note).
  Re-export both fixtures after a game update that changes rooms: run a local
  dedicated server with the plugin's Debug build and `SLGO_MINIMAP_EXPORT_DIR`
  (plus `_SEED` / `_HOLIDAY`), then copy `layout-<seed>-<holiday>.json` rooms
  and `prefabs.json` into the fixtures and update their notes.
- Room-art checks cover all 110 known prefabs including holiday variants
  (`scripts/fixtures/minimap-prefabs.json`), exact local asset hashes,
  asymmetric connector directions at quarter-turn rotations, the zone + shape
  fallback's exit consistency, own-key lookups, unknown-shape rooms, distinct
  checkpoint halves, and full-map bounds.
  Browser movement assertions must inspect the rendered room image CTM
  (artwork and camera transforms combined),
  and the visual audit must verify bundled SVG loading as well as DOM counts.
- Bombsites: contract smoke covers valid (A/B, empty, null room, all 26) and
  malformed inits (missing / non-array / 27 entries, duplicate, `"AB"`, lowercase,
  numeric label, non-finite coordinate, unsupported zone, extra key, a room not
  in the layout or in the other zone); model smoke covers projection, edge
  clamp, heading-up, full map, retention through stale / invalid / offline and
  replacement by a new init; the
  visual audit asserts the labels per state, both size/opacity tiers, aspect
  (upright), centring, washed artwork (rooms draw `data:` SVGs and name their
  file in `data-artwork`) and layer order beneath markers; `minimap-wash-smoke`
  covers the artwork's paint, the wash and its load fallback, and the
  `mapBlendLayers` compositing over 0 <= a <= 1. The visual audit measures
  `mapBlend` over a flat page colour W at a = 1 / 0.63 / 0.2 / 0: on minus off
  is 0 outside rooms, W·(1 - max(a, peak)) under whole room pixels and a share of
  it elsewhere, never another hue. The hue is judged where both shots are flat (3x3
  neighbourhood one colour; most of the radar, asserted): the lift layer is its own
  composited group, and on a room edge or seam Chrome may antialias it a fraction
  differently from the base map (11-25, headless Chrome: one seam pixel at a = 0,
  coverage 0.91 off vs 0.75 on), which mixes the map colour into on - off with no
  blend error. Edge pixels keep the range check; their hue misses are reported as
  `edgeOffHue`.
- `resolver.ts` is also loaded directly by Node's `--experimental-strip-types`
  through the full smoke suite. New runtime TypeScript imports on that path
  must use explicit `.ts` extensions (allowed by the existing tsconfig).
  A bundled model test and Vite build alone do not exercise Node ESM resolution.
- `npm run minimap-visual-audit`: start the mock server first; captures 1920x1080
  and 1280x720 states and checks dimensions, zones, labels, movement, permissions,
  stale/invalid clearing, rebuilding, focus rearming, disconnect and reconnect.
  `MINIMAP_PREVIEW_URL` and `MINIMAP_BROWSER_PATH` select local test resources.
- Configuration regressions cover all numeric bounds/invalid inputs, partial
  compatibility, circle/square projection and fitting, non-centered rotated
  cameras, base/alternate/dynamic precedence and focus/stale/permission resets.
  Dynamic zoom tests cover instant growth, the 4 s hold and its boundary, the
  13.208 m/s shrink, a running timer kept by smaller targets, 95 % fill, the
  [0.25, selected] clamp, the round-only rule, fading markers and the keycard item
  fitted, no zone filter and identity / stale / reconnect resets. Icon-scale tests
  cover the formula at 0.25 / 0.7 / 1, clamping, square and round overview zoom.
  `minimap-model-smoke` also compares every camera mode
  bit-exactly (`deepStrictEqual`, i.e. `Object.is`) with an in-test copy of the
  uncached algorithm over all four layouts plus a single-zone layout, twice so
  warm caches of other geometries are read; include a yaw (13.7) where angle
  products round differently, so a reordered formula fails.
  Browser audits assert no room-label layer, a correct bottom location title,
  independently scaled radar HUD, actual pixel changes for the blur and alpha
  switches and the applied `mix-blend-mode` for blend (it changes no pixels, see
  the radar background rule) under a fixed page background (the radar crop counts once two
  consecutive shots agree: the stand-in layer coming or going re-rasterises the
  turned room art once). The mock stand-in does not constitute real game-window
  blur acceptance.
  Blur verification must measure reduced contrast of a known background test
  pattern; computed styles and a changed screenshot hash are insufficient.
  Use a browser that actually composites backdrop filters. The local Chromium
  133 headless shell failed this calibration despite accepting the CSS, while
  the installed Chrome 153 rendered an independent stripe probe correctly.
- `npm run lint`, `npm run build:local`, `npm run tauri:check`, and foreground Rust
  tests validate the shared build boundaries.
- Real Windows focus/click-through/DPI, plugin LOS, authenticated player/room
  mapping, version negotiation, and scoreboard visibility still require live
  integration. Mock screenshots do not prove these or CS2 pixel equivalence.

## 7. Wrong vs Correct

```ts
// Wrong: an array can stringify to an allowed enum token.
allowed.includes(String(value.visibility));

// Correct: primitive shape is part of the wire contract.
typeof value.visibility === "string" && allowed.includes(value.visibility);
```

Non-baseline receive order is envelope -> route -> sequence -> payload -> event
or diagnostic. Baseline receive order is envelope -> route -> full baseline
payload -> sequence guard -> event. Keep this exception when adding transports.
