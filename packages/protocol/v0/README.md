# SLUI Protocol v0

This directory contains the first client-visible protocol contract for the
SLGO-specific SLUI client. It is deliberately a contract-only package: the
Backend is closed source and the SLGO plugin remains the authority for game,
shop, and chat rules.

## Topology

```text
SLGO plugin --loopback--> sidecar --WSS--> SLUI
                             ^
                             |
                    control-plane route
```

The control plane resolves a player to a sidecar. High-frequency match and
minimap events stay on the sidecar connection.

## Compatibility

- `protocol_version`: `0`
- Envelope `schema_version`: `1`; minimap payload `minimap_schema_version`: `6`, `7` (demo replay) or `8`
  (match servers with the speaking flag; see "Speaking (v8)").
- No game version is pinned: since minimap v6 the plugin sends the actual map
  layout, so a game update does not change this protocol.
- `schema_version` is an integer and must be rejected when unknown.
- `sequence` is monotonic within one `server_id` + `instance_id` stream.
  Clients compare sequences only within one connection: its `sidecar.baseline`
  starts the comparison over, so an instance stays in sync when a restarted
  sidecar counts its sequence from 0 again.
- A new `instance_id` requires a fresh baseline before incremental events are
  applied.
- Clients skip event types they do not know (`unsupported-event-type`): the
  frame consumes its sequence and the stream stays live. New event types that
  older clients may simply ignore therefore need no handshake change; only
  payloads older clients must not receive (like minimap v6) are negotiated in
  `session.open`.

## Event envelope

Every sidecar event uses the shape in [envelope.schema.json](./envelope.schema.json).
The client ignores stale sequence numbers and never merges events from two
instances.

Payload schemas:

- [control-route.schema.json](./control-route.schema.json)
- [match-snapshot.schema.json](./match-snapshot.schema.json)
- [minimap-init.schema.json](./minimap-init.schema.json)
- [minimap-positions.schema.json](./minimap-positions.schema.json)
- [shop-snapshot.schema.json](./shop-snapshot.schema.json)
- [hud-messages.schema.json](./hud-messages.schema.json)
- [round-result.schema.json](./round-result.schema.json)
- [hud-status.schema.json](./hud-status.schema.json)
- [hud-spectating.schema.json](./hud-spectating.schema.json)
- [team-menu.schema.json](./team-menu.schema.json)
- [hud-killfeed.schema.json](./hud-killfeed.schema.json)
- [scoreboard-snapshot.schema.json](./scoreboard-snapshot.schema.json)
- [instance-ended.schema.json](./instance-ended.schema.json)
- [replay-state.schema.json](./replay-state.schema.json)
- [replay-catalog.schema.json](./replay-catalog.schema.json)
- [command.schema.json](./command.schema.json)
- [command-result.schema.json](./command-result.schema.json)
- [session-open.schema.json](./session-open.schema.json)
- [session-challenge.schema.json](./session-challenge.schema.json)
- [session-proof.schema.json](./session-proof.schema.json)
- [client-features.schema.json](./client-features.schema.json)
- [route-request.schema.json](./route-request.schema.json)
- [route-rejected.schema.json](./route-rejected.schema.json)

## v0 message set

| Direction | Type | Purpose |
|---|---|---|
| client -> control | `control.route.request` | Identity proof; asks for the active sidecar |
| control -> client | `control.route.resolved` | Select the active sidecar |
| control -> client | `control.route.rejected` | Unauthorized, invalid, or player not in game |
| client -> sidecar | `session.open` | First WebSocket frame: session token + capabilities |
| sidecar -> client | `session.challenge` | Before the baseline, address mismatch only: prove via the game log |
| client -> sidecar | `session.proof` | Answer to `session.challenge`: the nonce from the game log |
| sidecar -> client | `sidecar.baseline` | Validated synchronization barrier after connect/restart |
| sidecar -> client | `match.snapshot` | Round, score, teams, players, timer |
| sidecar -> client | `minimap.init` | Actual room layout and bombsites of a map generation |
| sidecar -> client | `minimap.positions` | Player positions already filtered by in-game visibility |
| client -> sidecar | `command.shop.purchase` | Plugin-defined purchase request |
| client -> sidecar | `command.shop.request` | Ask teammates to buy an item (toggle) |
| client -> sidecar | `command.shop.fulfill` | Buy a teammate's request for them |
| client -> sidecar | `command.shop.refund` | Undo the sender's latest refundable purchase of an item |
| client -> sidecar | `command.shop.refund_all` | Undo every refundable purchase of the sender |
| client -> sidecar | `command.chat.send` | Plugin-defined chat request |
| client -> sidecar | `command.team.select` | Join a side, spectate or auto-select (plugin rules) |
| client -> sidecar | `command.team.close` | Close the viewer's team menu session |
| client -> sidecar | `client.features` | Features this client takes over from the plugin |
| sidecar -> client | `command.result` | Authoritative success or rejection |
| sidecar -> client | `chat.message` | Plugin-defined chat message |
| sidecar -> client | `chat.notice` | Plugin notice in the chat history (no sender) |
| sidecar -> client | `hud.messages` | The viewer's bottom-centre message slots (progress, alert, high/low hint) |
| sidecar -> client | `round.result` | The viewer's round / match result panel (win panel, MVP) |
| sidecar -> client | `hud.status` | The viewer's bottom HUD: held firearm ammo and this round's kills |
| sidecar -> client | `hud.spectating` | The player the viewer watches while dead: balance, held item, ammo, round kills |
| sidecar -> client | `team.menu` | The viewer's team select menu session (open, forced, or closed) |
| sidecar -> client | `hud.killfeed` | The viewer's top-right killfeed (who killed whom, with what) |
| sidecar -> client | `scoreboard.snapshot` | Scoreboard stats per side, ping, round history and loss bonus |
| sidecar -> client | `instance.ended` | Why the instance ended; the last frame before the 4003 close |
| sidecar -> client | `replay.state` | Demo replay server: the loaded recording, timeline, playback and the viewer's point of view |
| sidecar -> client | `replay.catalog` | Demo replay server: one page of recordings answering `command.replay.catalog` |
| sidecar -> client | `replay.camera` | Demo replay server: the recording's camera shots, the viewer's selection and camera view |
| sidecar -> client | `replay.hud` | Demo replay server: the viewer's replay HUD settings (hidden components, filters, crosshair, hit marker) |
| sidecar -> client | `hud.hitmarker` | The player the viewer watches in first person hit someone |
| client -> sidecar | `command.replay.catalog` | Ask for a page of the recording catalog |
| client -> sidecar | `command.replay.load` | Load a recording |
| client -> sidecar | `command.replay.unload` | Unload the current recording |
| client -> sidecar | `command.replay.control` | Play, pause, toggle, step, speed, seek or jump to a round |
| client -> sidecar | `command.replay.pov` | Watch a recorded player in first person, or return to the free camera |
| client -> sidecar | `command.replay.pin` | Keep a recording beyond the retention period |
| client -> sidecar | `command.replay.unpin` | Remove a recording's pin |
| client -> sidecar | `command.replay.camera` | Edit, preview or watch through a camera shot |
| client -> sidecar | `command.replay.hud` | Change the sender's replay HUD settings |

The shop and chat payloads intentionally remain plugin-defined. SLUI must not
reimplement their permissions or success rules.

### Shop teammate requests

A player may ask teammates to buy an item for them; a teammate pays, the
requester receives (the plugin's mode decides which side and which items; the
first version is SCP-only). All fields are optional, so older clients ignore
them:

- item `requestable` (boolean): the mode and its item scope let the viewer
  request this item. The viewer's own state (already owned, outside the buy
  zone) is not folded in; the plugin answers such a request with its reason.
- item `requested` (boolean): the viewer's own open request is this item.
- `requests`: teammates' open requests the viewer may fulfil, in team order,
  never the viewer's own; at most 64, unique `request_id` (1-32 characters).
  Each entry has exactly `request_id`, `requester_player_id`,
  `requester_name` (1-64 characters), `item_id`, `name`, optional
  `description` / `icon_url`, `category_id` (the item's column in the
  viewer's own catalog; null or unknown means the last column), `price` (the
  requester's effective price, paid by the viewer), `purchasable` (the viewer
  can pay now) and `unavailable_reason`. Unknown keys are refused.

`command.shop.request` (`item_id`) toggles the sender's request: the same item
again cancels it, another item replaces it (with a new `request_id`).
`command.shop.fulfill` (`request_id`) buys that request for its requester. A
request is fulfilled at most once; a refusal comes back as `rejected` with the
plugin's text in `reason`, and the requester learns of a purchase through its
`hud.messages`.

### Shop refunds

A player may undo their own purchases of this round inside the buy window and
get the price back, as CS2's buy-menu refund does. The plugin decides what is
refundable (bought by the viewer for themself this round, not used since, the
shop gate open); SLUI only offers what the snapshot says. Both fields are
optional, so older clients ignore them:

- item `refundable` (boolean, written only when true): `command.shop.refund`
  for this item would refund now.
- `has_refundable` (boolean): `command.shop.refund_all` would refund something
  now. Plugins with refunds always send it; its absence means the plugin has no
  refunds and the client offers none.

`command.shop.refund` (`item_id`) undoes the sender's latest refundable
purchase of that item (for an SCP role, together with the upgrades bought on
it); `command.shop.refund_all` undoes all of them. Success is `accepted`, with
the sender's new `shop.snapshot` published before the result and no
`hud.messages` notice. A refusal the player should read (the inventory would
overflow without the armour) is `rejected` with the plugin's text in `reason`;
nothing refundable, a closed shop or a refund still settling is `rejected`
without a reason, which clients show as nothing.

Chat history mirrors the plugin's in-game message area, with the same
recipients. `chat.message` carries `command_id` when a client's
`command.chat.send` produced it, so the sender's client can replace its local
echo; messages sent from the game omit it. The plugin publishes the message
before the command's `command.result`. `chat.notice` is a sender-less line
(money, joins, compensation): 1-8 `{ text, tone }` segments, at most 512
characters in total, `tone` one of `default`, `money`, `muted`. Both are
delivered once and never replayed; `message_id` / `notice_id` are unique within
an instance.

`team_id` is the stable match identity (`team-a` or `team-b`). `role` is the
current in-game side (`ntf` or `scp`) and may change when SLGO swaps sides.
Scores and shared-visibility authority follow `team_id`; current side presentation
follows `role`.

### Match snapshot top-HUD fields

Additive optional fields (no `schema_version` change; slgo-backend
`protocol/ipc/README.md` "match.snapshot top-HUD fields" is the plugin-side
authority). Older plugins omit them; the client treats absent as `null`.

| Field | Where | Meaning |
|---|---|---|
| `generator_remaining_ms` | payload | Integer ms or `null`. Non-null while a generator overload counts down; `phase_remaining_ms` is then the frozen action clock. |
| `pause_remaining_ms` | payload | Integer ms or `null`. Non-null during a tactical pause (`phase_paused` is `true`, `phase_remaining_ms` is `0`). |
| `loadout` | player | Viewer's own team only, like `health`; `null` for an offline teammate. Never present for the other team or when `viewer_team_id` is `null`. |
| `max_health` / `max_shield` | player | Viewer's own team only, like `health`. Caps of `health` / `shield` (`shield` is Hume shield + AHP); `null` when not alive. Absent from older plugins: the client then scales both to 100 as before. |
| `aux_power` / `max_aux_power` | player | Viewer's own team only. An alive SCP-079's auxiliary power and its cap; 079 has no health or shield, so it carries no `health` / `shield` / caps (the aux bar takes their place). Absent for every other player. |
| `mode_family` | payload | `"competitive"` or `"casual"`: the profile id `casual` (any case) is casual, every other profile (custom ones too) competitive. Absent from older plugins and from demo replay. See "Teammate colours" below. |
| `player_limit` | payload | Integer 2-128: 2 x the profile's `max_players_per_team` (not the server's slot count, which includes spectator slots). Absent like `mode_family`. |
| `omniscient` | payload | Demo replay only (see "Demo replay"). `true`: the viewer is an omniscient observer, `viewer_team_id` must be `null`, and every "viewer's own team only" field above may appear on **both** teams, with its own rules unchanged. Absent or `false`: the rules above. Sent only to clients declaring `replay`, since an older parser rejects vitals on a non-viewer team. |

`loadout` carries `money` (integer), `primary_item_id` (string or `null`),
`utility_item_ids` (strings), `armor` (`light` / `combat` / `heavy` / `null`),
`has_commander_keycard` and `has_generator_upgrade` (booleans). Ids use the
`shop.snapshot` `item_id` vocabulary: NTF primary is an `ItemType` name, SCP
primary is the current role (`Scp173`, ...), SCP utility ids are the highest
owned `HealthUpgradeN` / `ShieldUpgradeN` / `Scp079LevelN`. A dead teammate
carries money only. A wrong type on any of these fields, or a `loadout` on a
non-viewer team of a snapshot that is not `omniscient`, rejects the snapshot.

Teammate colours (CS2 `cl_teammate_colors_show`): the client gives players the
five slot colours (radar, team counter, chat dot, scoreboard ring, keycard
carrier) only when `mode_family` is `competitive` and `player_limit` is at most
10; the buy menu teammate pips only check `mode_family`. Either field absent:
the client keeps the slot colours, as before these fields existed.

The top-HUD timer shows, in priority order: nothing in `Idle`,
`WaitingForPlayers` and `RoundEnd`; the generator indicator (no digits: the
interpolated `generator_remaining_ms` only sets how fast the commander keycard
icon blinks); the pause countdown; else the phase clock. Each is interpolated
from the snapshot's `sent_at`. The shop countdown always uses the phase clock.

Every `minimap.positions` event is a complete visibility-filtered frame, not a
delta. When an entity is omitted from the next accepted frame, its marker must
be removed. Stale positions survive only as the explicit, plugin-authored
`last-known` markers defined below; the client never keeps an omitted marker.

## HUD messages and round result

`hud.messages` and `round.result` carry the plugin's message board
(`HudMessageBoard`) and win panel (`RoundResultModel`). They are new event
types: older clients skip them (`unsupported-event-type`), so no handshake
change is needed. Both require envelope `sent_at`. Both are snapshots: the
sidecar caches the latest per recipient and replays it after the baseline,
with every `*_remaining_ms` reduced by the time the frame spent in its cache
(clamped at 0) and `sent_at` moved forward by the same amount.

Timing: every `*_ms` value is an integer in `0..86400000` and means
"milliseconds remaining at `sent_at`". The client interpolates it from its own
receive time only; it never compares `sent_at` with the local clock.

Text is resolved by the plugin (`HudMessageCatalog`): parameters are filled
in, rich-text tags never appear, and SLUI keeps no catalog of its own. `text`
is not blank, at most 256 UTF-16 code units, and may contain line breaks. A
countdown is not filled in: the text keeps a literal token and
`countdown_remaining_ms` carries its value. `{time_remaining}` is drawn as
`m:ss`, `{seconds_remaining}` as the whole seconds rounded up (`40`, ..., `1`,
`0`); a text uses one kind only. `countdown_remaining_ms` is non-null exactly
when the text contains a token. `key` (`^[A-Za-z0-9_]{1,96}$`, a CS2 localisation key
or `SLGO_*`) and `tone` are style hooks only; `key` is never shown.

`hud.messages` (one recipient per publish) has exactly the four slots
`progress`, `alert`, `hint_high`, `hint_low` (top to bottom on screen), each
`null` or `{ message_id, key, text, tone, visible_remaining_ms,
countdown_remaining_ms }`. `progress` additionally has `progress: {
remaining_ms, total_ms }` with `total_ms > 0` and `remaining_ms <= total_ms`.
`visible_remaining_ms` is `null` for a message that stays until replaced or
cleared. `message_id` changes on every board write. `tone` is one of
`default`, `success`, `warning`, `info`, `gold`, `match_point`,
`final_round`, `ntf_team`, `scp_team` (`HUD_TONES`). A structural change
(slot appears or disappears, key, text or tone changes) is published at once;
a time-only change at most once per second per player.

`round.result` is `{ panel: null }` (no panel, or it ended early: new round,
match restart) or `{ panel: { result_id, winner_team, is_match_end, title:
{ text, outcome }, subtitle_text, mvp, visible_remaining_ms } }`. The title is
viewer-relative and resolved by the plugin, so a result goes out in up to three
audience variants (NTF participants, SCP participants, everyone else).
`winner_team` is `ntf`, `scp` or `null` (draw, only at a match end);
`outcome` is `won` / `lost` for a participant, `observer` for a viewer without
a side and `draw` exactly when `winner_team` is `null`. `subtitle_text` is the
line under the title (the end reason today). `mvp` is `null` or `{ player_id,
display_name, reason_text, music_kit_name }`; the avatar comes from the
player's `match.snapshot` entry. The client also hides the panel when
`visible_remaining_ms` runs out, so a lost `panel: null` cannot pin it.

Every object rejects unknown fields.

## HUD status

`hud.status` is the viewer's own bottom-HUD state (CS2's health/ammo centre,
adapted by SLGO). Snapshot, one recipient per publish, cached per recipient
and replayed after the baseline; it has no time fields, so `sent_at` is
optional and replay changes nothing. The plugin sends it only to players whose
SLUI declares `hud-status`, and publishes on every change (each shot), so it
is not throttled.

`{ ammo, round_kills }`, both required. `ammo` is `null` when the held item is
not a firearm (SCP, unarmed, Micro-HID, keycard, ...) or the player is dead,
else `{ clip, clip_max, reserve, reserve_icon }`: integers in `0..65535`,
`clip` = rounds ready to fire (magazine + chambered) as the game's own counter
shows them, `clip_max >= 1` the capacity (a chambered round may exceed it),
`reserve` the reserve rounds of that firearm (SLGO counts rounds, not
magazines), `reserve_icon` one of `bullet`, `shotgun_shell`,
`revolver_loader` (`HUD_RESERVE_ICONS`). `round_kills` lists one kind per
kill this round in order (at most 64), reset when the buy phase starts like
`match.snapshot` `kills`: `grenade` (explosion), `shock` (Micro-HID) or
`default` (`HUD_KILL_KINDS`). Every object rejects unknown fields.

## HUD spectating

`hud.spectating` is the player the viewer watches in first person while they
are not alive (CS2's spectator HUD on the bottom HUD). Snapshot, one recipient
per publish, cached per recipient and replayed after the baseline, no time
fields (`sent_at` optional, replay changes nothing). The plugin sends it only
to players whose SLUI declares `hud-spectating`, on every change, like
`hud.status`.

`{ target }`, required. `target` is `null` while the viewer is alive or watches
nobody: no target, a target outside the match teams, or one the plugin's
observation rights (the rule behind nametags and first-person spectating) do
not let this viewer see. Otherwise `{ player_id, money, item_name, ammo,
round_kills }`, all required:

- `player_id`: the target's `match.snapshot` player id (SteamID64), at most 64
  characters (`MAX_HUD_SPECTATING_TEXT_LENGTH`). The client takes the name,
  avatar and team from that entry; a target missing from the roster is not
  drawn.
- `money`: the target's balance, a non-negative safe integer. It may belong to
  the other team when the mode lets this viewer watch opponents.
- `item_name`: the plugin-resolved label of what the target holds (the shop's
  name for it, an SCP's role name), non-blank and at most 64 characters, or
  `null` with empty hands.
- `ammo`, `round_kills`: the `hud.status` fields with the same rules, for the
  target.
- `crosshair` (optional, replay servers only, written only to clients that
  declare `replay-hud`): the native crosshair the target had, by SL's rules:
  `firearm` (a firearm, not aiming, no laser attachment), `other` (empty
  hands, another item, a first-person SCP), `none` (aiming, a laser
  attachment, SCP-079). Absent: the client draws none.

Every object rejects unknown fields.

## Team menu

`team.menu` is the viewer's team select session (CS2's team menu). The plugin
alone owns it: the player opens it with the plugin's keybind (M by default,
through SCP:SL's server-specific settings), and the plugin opens it by itself
for a player who joins without a team while team selection is allowed. It
closes on a successful choice, a close command, the Hint menu's own key, or
when the phase stops allowing selection. Snapshot, one recipient per publish,
cached per recipient and replayed after the baseline, no time fields
(`sent_at` optional). Sent only to players whose SLUI declares `team-select`;
the plugin then draws no Hint roster for them.

`{ menu }`, required. `menu` is `null` while no session is open (a player
gets the current state as soon as their SLUI declares `team-select`, so the
first frame is usually `null`), else `{ session_id, forced }`, both required:

- `session_id`: the plugin's session id, 1 to 32 decimal digits
  (`MAX_TEAM_MENU_SESSION_ID_LENGTH`); every new session has a new id.
- `forced`: the session was opened because the player joined without a team.
  The client shows no Cancel and ignores Escape / M; Spectate is the way out.

The rosters, names, avatars and the viewer's side come from `match.snapshot`
(an unassigned viewer gets the `viewer_team_id: null` variant with both
teams). Every object rejects unknown fields.

Commands (each answered by one `command.result`):

- `command.team.select` `{ team }`: `ntf`, `scp`, `spectator` or `auto`
  (`TEAM_SELECT_CHOICES`). Runs the plugin's selection rules exactly like the
  in-game `.team <team>` command, with or without an open session. `accepted`
  covers joined, switched, now spectating and already there; a success closes
  the open session (its `team.menu` goes out before the result) and its notice
  appears in `hud.messages`. `rejected` carries the plugin's refusal text in
  `reason` (for example "SCP队伍人数已满。"), which the client shows in the
  menu's error banner; the session stays open.
- `command.team.close` `{ session_id }`: closes that session. A stale or
  missing session is `accepted` (nothing to close); a forced session is
  `rejected`.

## HUD killfeed

`hud.killfeed` is the viewer's top-right killfeed (CS2 `HudDeathNotice`):
`killer (+ assister) [weapon] [headshot] victim`, one entry per death, oldest
first. Snapshot, one recipient per publish, cached per recipient and replayed
after the baseline. The plugin sends it only to players whose SLUI declares
`hud-killfeed`, whenever an entry is added or the feed is cleared (a new
round starts); it does not republish as time passes, so a client drops each
entry itself when its time runs out. `sent_at` is required.

`{ entries }`, at most 16 (`MAX_HUD_KILLFEED_ENTRIES`). Each entry has exactly:

- `entry_id`: unique within the instance, 1-64 characters; a replay keeps it,
  so a client can tell a replayed entry from a new one.
- `suicide`: CS2 `DeathNoticeSuicide`, the skull drawn instead of the weapon.
  A suicide has `assister` null, `headshot` false, `weapon` `other` and
  `viewer` never `killer` (your own suicide is your death). Its `killer` is
  the victim themself (a self-kill: CS2 shows "name skull name") or null for a
  death without an attacker (fall, tesla, team change: "skull name").
- `killer`, `assister`, `victim`: `{ player_id, display_name, team }`, where
  `player_id` is a SteamID64 or null (test dummy, non-Steam account),
  `display_name` plugin-sanitised plain text of 1-64 characters and `team`
  the side at the time of the death (`ntf`, `scp`, null when unassigned).
  `killer` is null only for a suicide. `assister` is the kill's one assist
  (CS2 `player_death.assister`: the qualifying player with the most damage,
  else the last flashbang thrower; SLGO then adds SCP ability and SCP-079
  assists) or null. Outside a suicide the three non-null `player_id`s differ.
- `weapon`: one of `HUD_KILLFEED_WEAPONS`, a closed set covering every SCP:SL
  kill source (firearms, `particle_disruptor`, `jailbird`, `micro_hid`,
  `grenade_he`, `scp018`, the attacking SCP for SCP attacks, `other` for the
  rest). A client draws a fallback icon for ids it has no artwork for.
- `headshot`: the killing blow was a firearm hit to the head.
- `viewer`: `killer` or `victim` when the recipient is that player, else null
  (CS2 draws the viewer's own kills black with a red border and the viewer's
  death dark red).
- `visible_remaining_ms`: integer > 0, the time left at `sent_at` before the
  entry starts its 1 s fade-out. CS2 shows an entry 5 s, 7.5 s when the viewer
  is its killer or victim; the plugin has already applied that.

Optional modifier keys, additive (no `schema_version` change). Older clients
reject entries with unknown keys, so each key goes only to players whose SLUI
declares its feature, and a sidecar validates plugin publishes with this
package: sidecars must carry the version that knows a key before an SLUI
release declares its feature.

- `assist_kind`: the ability behind the assist, one of
  `HUD_KILLFEED_ASSIST_KINDS` (`flash`, `scp173` for SCP-173's tantrum stain,
  `scp3114` for SCP-3114's strangle, `scp079`); the client draws its icon
  between `+` and the assister's name, where CS2's `huddeathnotice` draws the
  flashbang. Absent for a damage assist (CS2 shows only `+`). Never without an
  assister. Sent only to `hud-killfeed-modifiers` clients.
- `attacker_blind`: `true` when the killer was flashbanged at the kill (CS2
  `attackerblind`); the client draws the blind icon before the killer's name.
  Written only when true, never on a suicide. Sent only to
  `hud-killfeed-modifiers` clients.
- `assisted_flash`: legacy form of `assist_kind: "flash"` (CS2
  `assistedflash`) for SLUI 0.12.x, which declares `hud-killfeed-flash-assist`
  but not `hud-killfeed-modifiers`. Written only when true, never without an
  assister, never together with `assist_kind`. A client that knows
  `assist_kind` reads it as `flash`.

## Scoreboard

`scoreboard.snapshot` carries what the CS2 scoreboard shows beyond
`match.snapshot`: both teams' stats, ping, the round history and the loss
bonus. Snapshot, cached and replayed after the baseline (the replay adds the
cache age to `elapsed_ms`). The payload is the same for every recipient, so
one publish goes to every player whose SLUI declares `scoreboard`; the plugin
publishes when anything but the clock changes, at most every 500 ms.
Roster, names, avatars, alive and online state, team scores, the round number
and the viewer team's money stay in `match.snapshot` (enemy money is never
sent). `sent_at` is required. Every object rejects unknown fields.

- `mode_name` (1-64 characters, plugin text such as 竞技模式) and `mode_icon`
  (`competitive` or `casual`) for the header; `elapsed_ms` is the match time at
  `sent_at`, which a client counts on from its receive time.
- `max_rounds` (1-64), `score_to_win` (1..`max_rounds`, the CS2 clinch) and
  `halftime_after_round` (the last first-half round, `1..max_rounds-1`, or null
  in modes without halftime).
- `rounds`: finished rounds in increasing `round` order, each
  `{ round, winner_team_id, winner_role, reason }`: `winner_role` is the side
  the winner played that round, `reason` one of `elimination`,
  `generator_activated` (the NTF objective, CS2's bomb), `generator_deactivated`
  (the SCP answer, CS2's defuse) or `time_expired`. A round ended without a
  winner (an admin end) is left out, so numbers may skip.
- `loss_bonus`: `{ "team-a": n, "team-b": n }` with levels 0-4 (CS2's four
  pips), or null when the mode has no loss streaks.
- `players` (at most 64, unique ids): `{ player_id, ping_ms, is_bot, ntf, scp }`.
  `player_id` is the `match.snapshot` id; `ping_ms` 0-999 or null for bots and
  when unknown; `is_bot` marks test dummies and NPCs. `ntf` and `scp` are the
  player's match stats on each side (the plugin keeps the two apart):
  `rounds_played` (rounds finished on that side, the ADR denominator), `kills`,
  `deaths`, `assists`, `damage` (HP dealt to enemies), `shots_fired` (firearm
  shots, one per trigger pull, a shotgun blast once), `shots_hit` (the ones that
  hit a player, at most `shots_fired`), `mvps`, `utility_damage` (the part of
  `damage` dealt by the player's own HE grenades) and `enemies_flashed` (enemies
  blinded by the player's own flashbangs), all non-negative integers.

## Demo replay

A demo replay server plays back a recorded match with server-side dummies;
admins join it with their game client and SLUI controls it (CS2's demo
playback UI). It loads one recording at a time. Playback (play, pause, speed,
position) is shared by every viewer; the point of view (first person on a
recorded player, or the free camera) is each viewer's own. The plugin is the
authority for every rule below (permissions included); the sidecar only
validates and routes. Everything here goes only to clients declaring the
`replay` feature, so older clients never see it, and a match server never
sends it.

### `replay.state`

Snapshot, one recipient per publish (the point of view differs per viewer),
cached per recipient and replayed after the baseline (first, before
`match.snapshot`), `round_id: null`, `sent_at` required. A client is in replay
mode while its current connection has received a `replay.state`; a new
baseline without one (the player moved to a match server) leaves it. Payload
`{ demo, loading, load_error, playback, pov_slot }`, all required:

- `demo`: `null` while nothing is loaded, else the recording:
  - `match_id`, `server_id` (the recording server), `profile_id` (mode label,
    or `null`), `started_at` (ISO 8601 match start), `duration_ms`,
    `is_test`, `recording` (loaded from a recording still in progress: a
    snapshot taken at load time).
  - `players`: every recorded slot, at most `MAX_REPLAY_PLAYERS`, each
    `{ slot, player_id, display_name }` with a unique `slot` (0-254). The
    `player_id` is the id the replay's `match.snapshot`, `minimap.*`,
    `hud.killfeed` and `hud.spectating` use for that player, so the client
    joins slots to HUD players by it (name, team, alive).
  - `timeline`, every list ordered by time and within `[0, duration_ms]`:
    `warmup` (`{ start_ms, end_ms }`, or `null` for a recording that began
    with the match; `end_ms` >= `start_ms` and at or before the first round
    mark, or `null` when the recording ended or was loaded still in warmup,
    which then has no `rounds`), `rounds` (`{ at_ms, round, phase }`, `phase` `buy` / `action` /
    `round_end` / `match_end`, `round` the recorded round number), `kills`
    (`{ at_ms, killer_slot, victim_slot }`, `killer_slot` `null` for a death
    without a killer; both name recorded slots), `generators` (`{ at_ms,
    label, state }`, `label` the bombsite letter or `null`, `state`
    `activated` / `completed`), `pauses` (`{ start_ms, end_ms }`, `end_ms`
    `null` when the recording ends paused), `skips` (`{ start_ms, end_ms }`,
    non-overlapping intro cinematics the clock jumps over while playing).
- `loading`: `{ match_id }` while a load runs, else `null`. The current
  `demo` keeps playing until the new one is ready.
- `load_error`: `{ match_id, reason }` when the latest load failed (`reason`
  plugin text, 1-256 characters, shown as is), else `null`.
- `playback`: `null` exactly when `demo` is `null`; else `{ playing, speed,
  position_ms }` with `speed` in 0.25-4 and `position_ms` in
  `[0, duration_ms]`. The clock stops at the end, so `playing` is `false`
  there.
- `pov_slot`: this viewer's first-person target (a recorded slot), or `null`
  for the free camera; always `null` without a `demo`.

`position_ms` is the position at `sent_at`. Clients advance it from their own
receive time with `advanceReplayPosition(playback, skips, duration_ms,
elapsedMs)` (pause stays, playing moves by elapsed x speed, jumps over skips,
stops at the end), the same function the sidecar uses to age a cached
`replay.state` (`sent_at` moves forward by the same time). While playing the
plugin republishes at least every 5 seconds. Every object rejects unknown
fields.

### Replay clock

On a replay server every HUD duration is **recording time**, not wall time:
`phase_remaining_ms` / `generator_remaining_ms` / `pause_remaining_ms` of
`match.snapshot`, every `*_remaining_ms` of `hud.messages` and
`round.result`, `hud.killfeed` `visible_remaining_ms`, the scoreboard's
`elapsed_ms` and minimap `status_age_ms`. Each is still the value at
`sent_at`. A client in replay mode advances them with the latest
`replay.state` of its connection instead of its local clock:
`replayElapsedMs(playback, skips, duration_ms, wallElapsedMs)` is the
recording time that passed in `wallElapsedMs` (nothing while paused, scaled by
the speed, the jump over a skip included, nothing past the end), so a 4x
replay runs its countdowns 4x and a paused one freezes them. Without a
`replay.state` (an older client, or nothing loaded) they stay frozen.

The plugin keeps the two consistent: after anything that changes the replay
clock (play, pause, speed, seek, step, a round jump, reaching the end,
crossing a skip) it publishes `replay.state` first and then, in the same
frame, the affected HUD snapshots (`match.snapshot`, `hud.messages`,
`hud.killfeed`, `round.result`, `scoreboard.snapshot`, `minimap.*`) as they
stand at the new position. The sidecar ages cached HUD snapshots on the same
clock (slgo-backend `protocol/ipc/README.md` "Demo replay"). Match servers are
unchanged: there every duration is wall time.

A **jump** is a position the replay clock does not explain:
`isReplayJump(previous, elapsedMs, next)` is true when the demo changed
(loaded, unloaded, another one) or `next.position_ms` is at least
`REPLAY_JUMP_MS` (1 s) away from where `advanceReplayPosition` puts the
previous state after the time between them. Seeks and round jumps are jumps;
playing, pausing and a single step are not. The client clears its chat area
on a jump (see "Replay HUD").

### `replay.catalog`

One page answering a `command.replay.catalog`, sent only to its sender, never
cached. `{ command_id, query, page, page_count, page_size, total, entries,
error }`: `query` echoes the query the plugin used (page clamped into range);
`page` <= `page_count` (>= 1); `entries` (at most `page_size`, 1-50, and at
most `total`) are newest match start first with unique `match_id`s, each
`{ match_id, server_id, profile_id, started_at, duration_ms, score,
player_count, recording, is_test, pinned, readable }`. Without a footer
(still recording, or an unrecovered tail) `duration_ms`, `score` and
`player_count` are `null`; `score` is `{ "team-a", "team-b" }`; `readable`
is `false` when the summary could not be read (`started_at` is then the file
time). `error` is the plugin's reason when the scan failed, with no
`entries`, else `null`. The page may arrive before or after the command's
result.

### Commands

Each is answered by exactly one `command.result` (`reason`: plugin text, shown
as is). A command that changes shared playback publishes the new `replay.state`
to every viewer before its result.

| `kind` | Fields | `accepted` means |
|---|---|---|
| `command.replay.catalog` | `query`: `page` (>= 1) and optional `server_id`, `player` (17 digits match a SteamID64 exactly, anything else a nickname substring, case-insensitively), `test` (boolean; absent = both), `pinned` (only `true`), `since` / `until` (ISO 8601 instants, inclusive, against the match start; the client converts the user's local dates) | the scan started; the page follows as `replay.catalog` with this `command_id` |
| `command.replay.load` | `match_id` | loading started (`replay.state.loading`); the outcome is the next `demo` or `load_error` |
| `command.replay.unload` | none | unloaded |
| `command.replay.control` | `action`: `play`, `pause`, `toggle`, `step` with optional `frames` (pause, then move that many recorded ticks from the frame shown; negative = back; non-zero, at most 600 either way; absent = 1 forward; clamped to the first frame and the end); `speed` with `speed` (0.25-4); `seek` with exactly one of `position_ms` (absolute, clamped to the end: the frame shown during that millisecond, i.e. the last recorded tick at or before `position_ms` + 0.999 ms, so a position read from `replay.state` lands on the same frame) or `delta_ms` (non-zero, relative to the server's position: the +/-10 s buttons); `round` with `round` (a recorded round number, `"next"` or `"prev"`; `prev` restarts the current round unless it just started) | applied |
| `command.replay.pov` | `slot`: a recorded slot, or `null` for the free camera | target set (switching the game camera continues on the server; `pov_slot` shows the target) |
| `command.replay.pin` | `match_id`, `reason` (1-128 characters, one line) | the pin is written; query the page again to see it |
| `command.replay.unpin` | `match_id` | unpinned, or it was not pinned (idempotent) |

Clients throttle seeks while the timeline is dragged (send on release, or at
most 4 per second): the sidecar's per-player command rate limit applies. A
sidecar connected to a plugin without demo replay answers these commands
itself with `rejected`, reason `unsupported`.

### Replay camera

Server-side camera work on the replay server (the plugin's `demo cam ...`,
its keybinds and this panel are three entries to one service). A recording
has up to `MAX_REPLAY_CAMERA_SHOTS` (32) named **shots**, kept in a camera
file next to the recording and shared by every viewer; each viewer has their
own selected shot and may watch through one (camera view). The plugin
evaluates a shot as a pure function of recording time and is the authority
for every rule; SLUI shows and edits.

`replay.camera`: snapshot, one recipient per publish, cached per recipient and
replayed after the baseline right after `replay.state`, `round_id: null`.
Nothing in it ages (times are recording positions, not durations), so
`sent_at` is optional and a replayed copy is unchanged. Payload `{ match_id,
loading, tracks_loading, save_failed, path_display, selected, viewing, shots,
script, directing }`, all required except `script` and `directing` (added with
the camera script: a payload without them, from an older plugin, reads as
`[]` / `false`); every object rejects unknown fields:

- `match_id`: the loaded recording, or `null` with nothing loaded (then
  `shots` is empty and `selected` / `viewing` are `null`).
- `loading`: the camera file is still being read; `shots` is empty and edits
  are rejected until it is `false`.
- `tracks_loading`: the player tracks are still being built; shots that
  follow, orbit or look at a player run unsmoothed until then.
- `save_failed`: the latest save of the camera file failed (the plugin keeps
  retrying).
- `path_display`: the in-game path display (spheres along the shots), one
  switch for the whole server.
- `selected`: this viewer's selected shot; `viewing`: the shot this viewer
  watches through, else `null` (then `replay.state.pov_slot` says first person
  or free camera). Both name a shot of `shots` exactly.
- `shots`: each `{ name, position, aim, keys, preview_path }`. `name`: 1-16
  of `A-Z a-z 0-9 _ -`, not `free`, `all`, `here` or `now` in any case
  (`isReplayCameraName`), unique ignoring case.

`position` (where the camera is) by `kind`:

| `kind` | Fields | Meaning |
|---|---|---|
| `path` | none | The keyframes |
| `follow` | `slot`, `back`, `up`, `side`, `tau`, `preset`, `throws`, `throw_speed` | Offset from recorded player `slot`: `back` behind, `up` above their eyes, `side` to their right (metres, +/-50), turned with their heading, smoothed with time constant `tau` (0-5 s) |
| `mount` | same as `follow` | Fixed in the player's view frame (heading and pitch), never smoothed (`tau` 0): the gun camera |
| `orbit` | `center`, `radius` (0.1-100 m), `period` (s per turn, 0.1-600 in magnitude, negative = the other way), `height` (+/-50 m), `t0_ms` (phase 0), `tau` | Circles `center` |

`preset` is the last preset applied (`REPLAY_CAMERA_PRESETS`: `shoulder`,
`behind`, `side`, `front`, `top` follow; `gun`, `gunback` mount), shown only,
or `null`. `throws`: the camera flies with the player's thrown projectiles,
playback at `throw_speed` meanwhile (0 = unchanged, else 0.25-4).

`aim` (where it looks) by `kind`: `path` (the keyframe angles; only on a
`path` shot), `look_at` with `target`, `target_heading` with `pitch` (the
followed player's heading at a fixed pitch), `target_view` with `reverse`
(the followed player's view, or looking back at them; only `follow` /
`mount`). A **target** is `{ kind: "slot", slot }` (a recorded player's head),
`{ kind: "object", object: "pickup" | "projectile", serial }` (1-65535, the
recording's serial) or `{ kind: "point", x, y, z }`.

`keys` (at most `MAX_REPLAY_CAMERA_KEYS`, 256, ordered by `at_ms`): `{ at_ms,
x, y, z, yaw, pitch, interp, cut, speed }`. `at_ms` is recording time (the
`replay.state` timeline); `x, y, z` the camera's eye in world metres (Unity
axes, as the minimap's, +/-5000); `yaw` in `[0, 360)` (0 toward +Z, 90 toward
+X); `pitch` +/-88, up positive; `interp` (`smooth`, `linear`, `hold`) shapes
the segment to the next key; `cut` cuts to this key when playback reaches it;
`speed` sets the playback speed from this key on (0.25-4) or is `null`. Any
shot may carry keys (they survive switching to another kind), only a `path`
shot uses them. A shot's time span on the timeline is its first and last
key; other kinds have none.

`script` (at most `MAX_REPLAY_CAMERA_SCRIPT_STEPS`, 64, `at_ms` strictly
increasing): the recording's **camera script**, kept in the camera file and
shared by every viewer. Each step is `{ at_ms, target }`; `target` is
`{ kind: "shot", shot }` (camera view through that shot; `shot` names one of
`shots` exactly), `{ kind: "player", slot }` (that recorded player's first
person) or `{ kind: "free" }` (the free camera). A viewer who follows the script
(`directing`, their own switch, not saved) is switched to a step's target in the
frame playback passes its `at_ms` (the previous position < `at_ms` <= the new
one; a frame that passes several takes the last), the same hard cut as a `cut`
key; after a seek, a step or a script edit they are put on the last step at or
before the position, so a stretch replays the same every time. Before the first
step the script leaves their view alone. Any view change of their own
(`command.replay.pov`, camera `view` or `preview`, a `key_goto` that puts them
in the free camera, the plugin's commands and keys) stops the script for them
(`directing` becomes `false`); seeking, pausing and speed do not. With no
recording or while `loading`, `script` is empty and `directing` false.

`preview_path` (at most `MAX_REPLAY_CAMERA_PATH_POINTS`, 200, ordered by
`at_ms`): `{ at_ms, x, y, z }`, where the camera is, for the minimap polyline.
A `path` shot covers its keys; other kinds the stretch the in-game path
display draws (the next seconds from where the plugin last drew it). Empty
when the plugin cannot place the camera (tracks still loading, a target not
in the recording).

The plugin publishes `replay.camera` to a viewer after `hello.accepted`, when
they gain `replay`, when a recording is loaded or unloaded, when their
selection, camera view or `directing` changes, and to every viewer when the
shots, the script, the path display or a status flag change. Always full state.

#### Camera commands

`command.replay.camera` with an `action`. Every action except `create`,
`path_display` and the `script_*` actions names `shot` (matched ignoring case)
and selects it for the sender. `index` is 0-based into that shot's `keys` (for
the `script_*` actions: into `script`, below 64) as of the latest
`replay.camera` the client received.

| `action` | Fields | Effect |
|---|---|---|
| `create` | `name?`, `position?` (`path`, `follow`, `orbit`; default `path`) | A new shot (default name the next free `camN`), selected |
| `select` | `shot` | Select it |
| `set_path` | `shot` | Convert to a path shot with keyframe aim. The shot, stored keys, and script references are retained. |
| `rename` | `shot`, `name` | Rename (a viewer watching it keeps watching) |
| `delete` | `shot` | Delete; its viewers return to the free camera |
| `view` | `shot` | Watch through it (camera view); `command.replay.pov` leaves it |
| `preview` | `shot` | Seek to 1 s before its span, watch through it, play, pause 1 s after; without a span 10 s from now |
| `key_add` | `shot`, `interp`, `cut` | A key at the current position from the sender's free camera (replaces a key at the same time) |
| `key_goto` | `shot`, `index` | Pause and seek to the key; a sender not in camera view is put in the free camera at the key's pose |
| `key_step` | `shot`, `direction` (`prev` / `next`) | `key_goto` the key before / after the current position |
| `key_set_here` | `shot`, `index` | The key takes the sender's free-camera pose |
| `key_set_now` | `shot`, `index` | The key moves to the current position |
| `key_set_interp` | `shot`, `index`, `interp` | |
| `key_set_cut` | `shot`, `index`, `cut` | |
| `key_set_speed` | `shot`, `index`, `speed` (0.25-4, or `null` for none) | |
| `key_set_value` | `shot`, `index`, `field`, `value` | `x` / `y` / `z` (+/-5000), `yaw` (+/-720, normalised), `pitch` (+/-88), `at_ms` (an integer, clamped to the end; the keys re-sort) |
| `key_copy` | `shot`, `index` | A copy of the key at the current position |
| `key_delete` | `shot`, `index` | |
| `key_clear` | `shot` | Delete every key |
| `follow` | `shot`, `slot`, and `preset` or all of `back`, `up`, `side` (+/-50), or neither | Follow recorded player `slot`. A preset sets kind (`follow` / `mount`), offsets, `tau` and aim; offsets set only those; neither keeps a following shot's offsets and gives any other shot `behind` |
| `throws` | `shot`, `throws`, `throw_speed?` (only with `true`; 0 or 0.25-4; omitted keeps the shot's) | Fly with the followed player's projectiles (`follow` / `mount` only) |
| `orbit` | `shot`, `center` (a slot, or `"here"`: the sender's free-camera position), `radius?` (0.1-100), `period?` (0.1-600 in magnitude), `height?` (+/-50) | Orbit, phase 0 now, looking at the center; omitted numbers keep the shot's |
| `orbit_set` | `shot`, at least one of `radius` (0.1-100), `period` (0.1-600 in magnitude), or `height` (+/-50) | Update the supplied numbers on an existing orbit, keeping its current center, aim, and phase origin. |
| `aim` | `shot`, `aim`: `path`; `slot` with `slot`; `heading` with `pitch?` (+/-88; omitted keeps the shot's); `view` with `reverse`; `here` (the sender's free-camera eye); `object` (the pickup or projectile nearest the sender's crosshair within 30 m) | Set the aim |
| `path_display` | `on` | Switch the in-game path display |
| `script_add` | `target` | A script step at the current position (replaces a step at the same time) |
| `script_set_now` | `index` | The step moves to the current position |
| `script_set_time` | `index`, `at_ms` (an integer, clamped to the end) | The step moves to `at_ms`; rejected when another step is there |
| `script_set_target` | `index`, `target` | |
| `script_set_hud` | `index`, `preset` (a replay HUD preset, or `null` to clear) | The step's HUD preset (see "Replay HUD settings"); `replay-hud` plugins only |
| `script_delete` | `index` | |
| `script_clear` | | Delete every step |
| `script_direct` | `on` | Follow the script (the sender is put on the current step at once) or stop |
| `script_preview` | | Seek to 1 s before the first step, follow the script, play, pause after its end (a free step: 1 s after it; a `path` shot: 1 s after the later of the step and the shot's last key; else 10 s after the step) |

The plugin's rules include: key actions only on a `path` shot; `key_add`,
`key_set_here`, `orbit` `"here"` and `aim` `here` / `object` need the sender in
the free camera (not first person, not camera view); `aim` `path` only on a
`path` shot, `view` only on `follow` / `mount`, `heading` only with a player in the
shot; `view` and `preview` refuse a shot that cannot be placed now; a script
`target` names an existing shot or a slot of the recording; `script_direct` on
and `script_preview` refuse an empty script; a script holds at most 64 steps.
Renaming a shot renames its steps; deleting it deletes them. Each is
answered by one `command.result` (`reason`: plugin text, shown as is). A
command that moves playback (`key_goto`, `key_step`, `preview`,
`script_preview`) publishes the new `replay.state` to every viewer first; one
that changes the camera state then publishes `replay.camera` (to every viewer
when the shots, the script or the path display changed, else to the sender),
and only then the result.

### Replay HUD settings

A viewer can hide SLUI HUD components on a replay server, narrow the killfeed
to their first-person target and turn on a substitute crosshair and hit marker
(for filming with the game's own HUD hidden). The plugin owns the settings,
per viewer (SteamID) for the server's lifetime; SLUI only sends commands and
draws what the settings say. Everything here goes only to clients that
declare `replay-hud`, and only replay servers send it; a match server never
does.

`replay.hud` is a snapshot, one recipient per publish, cached per recipient
and replayed after the baseline (after `replay.camera`), no time fields.
`{ hidden, killfeed, crosshair, hitmarker, pov_hud }`, all required:

- `hidden`: components the viewer hides, unique, any order, from `top`
  (score bar), `bottom` (bottom HUD), `killfeed`, `radar`, `messages`
  (message zone and progress card), `winpanel`, `chat`, `fade` (highlight
  transition) and `bar` (the replay bar). A hidden component is not drawn.
  `bar` acts once: when it becomes hidden the client hides the replay bar, and
  the display key brings it back.
- `killfeed`: `all`, or `self`: only entries whose killer, victim or assister
  is the first-person target (none without one).
- `crosshair`, `hitmarker`: draw the substitute crosshair (from `hud.spectating`
  `crosshair`) and hit marker (`hud.hitmarker`), in first person only.
- `pov_hud`: `spectator` (the spectator style, the default) or `player` (the
  first-person HUD as the target saw it, opt-in).

Before any `replay.hud` (an older plugin) the client uses `hidden: []`,
`killfeed: "all"`, `crosshair: false`, `hitmarker: false`, `pov_hud:
"spectator"`, and goes back to that when it leaves replay mode. The plugin
publishes it when the viewer gains `replay-hud`, and on every change.

Presets (`REPLAY_HUD_PRESET_SETTINGS`; a preset leaves `pov_hud` alone):

| Preset | `hidden` | `killfeed` | `crosshair` | `hitmarker` |
|---|---|---|---|---|
| `all` | none | `all` | false | false |
| `none` | all nine | `all` | false | false |
| `killfeed` | all but `killfeed` | `all` | false | false |
| `film-pov` | all but `killfeed` | `self` | true | true |

`command.replay.hud` with an `action`: `preset` with `preset`; `component`
with `component` and `visible`; `killfeed` with `filter`; `crosshair` /
`hitmarker` with `on`; `pov_hud` with `mode`. The plugin publishes the new
`replay.hud`, then answers `accepted` (also when nothing changed). A plugin
that does not know the command, or a sender without `replay-hud`, gets
`rejected`.

A camera script step may carry `hud` (a preset, written only to `replay-hud`
clients; absent = the step leaves the HUD alone). When the plugin puts a viewer
who follows the script on that step (playback passing it, a seek landing on it,
`script_preview`), it applies the preset to that viewer as if they had sent
`preset`.

#### HUD hitmarker

`hud.hitmarker` `{ kind, size }`: the player the recipient watches in first
person hit someone (the game's own `HitmarkerMessage`). Not a snapshot: not
cached, not replayed, no time fields; the client draws it on arrival. `kind`
is `regular` or `blocked`; `size` is the game's multiplier (it grows with
damage), 0 < size <= 2.55 with two decimals. Replay servers send it at the
moment the game client of a native spectator would get it, to `replay-hud`
clients watching the hitting player in first person with `hitmarker` on.
Kills are not marked here; a client may take them from `hud.killfeed`.

### Replay HUD

The HUD shows the recording as the match server sent it, from the viewer's
point of view (CS2 GOTV): first person on a recorded player (`pov_slot`), or
the free camera. Only `match.snapshot` needs a new flag, `omniscient` (see
"Match snapshot top-HUD fields"), to show both teams' health and loadout; the
other events keep their v0 payloads, read as follows:

- `minimap.positions` addresses a team-less viewer with every marker
  `observed` (`live` or `dead`, never `last-known`), the viewer's own recorded
  player included when they watch a match they played. In first person the
  viewpoint is the target's pose; with the free camera it is the viewer's own
  camera as a v7 free-camera viewpoint (see "Free-camera viewpoint (v7)"),
  or `null` outside Entrance / HeavyContainment.
- `hud.spectating` follows the first-person target; `target` is `null` with
  the free camera.
- `hud.killfeed`: `viewer` and the 1.5x lifetime refer to the **first-person
  target** (CS2 highlights the spectated player's kills and death); with the
  free camera no entry has a `viewer`.
- `hud.messages`: in first person the target's own message zone as it was
  recorded (its "you" is the target, like CS2's centre messages of the
  spectated player); with the free camera all four slots are `null`.
- `round.result` uses the `observer` outcome, the match-end panel included.
- `scoreboard.snapshot` is the same as in a match; `elapsed_ms` is recording
  time since the match start.
- `chat.message` / `chat.notice` replay the recorded chat: `sender_id` is the
  recorded player's id (as in `replay.state.players`), `team_id` / `role` the
  sender's side when it was said, never a `command_id`. With the free camera
  the viewer gets every line (both teams' team chat, global chat, the
  spectator channel and the plugin's notices); in first person only the lines
  the target received. A line goes out when playback passes it. Its payload
  `sent_at` is the envelope `sent_at` minus the line's recording age (the
  recording time from when it was said to the publish position), so a live
  line has the two equal; the client starts the line's fade that much
  recording time in the past and runs it on the replay clock. On a jump the
  client clears its chat area, and the plugin, applying the same
  `isReplayJump` rule to what it last sent that viewer, republishes the lines
  still visible at the new position (said within the chat area's lifetime
  before it). Viewers cannot chat through SLUI on a replay server:
  `command.chat.send` is `rejected`.

## Minimap payload v6

Both minimap event types require non-empty envelope `round_id` and valid `sent_at`.
Each physical map generation gets a non-reused `map_id`, including when a seed is
reused. A new connection or round needs baseline, init, then a complete frame.
`sidecar.baseline` has exactly `{ "baseline": true }`; it is a synchronization
barrier, not a map snapshot. An invalid baseline cannot authorize later frames.

Only `Entrance` and `HeavyContainment` are supported. The coordinate system is
Unity world XZ projected as `(x, -z)`. Finite `yaw_degrees` lies in `[0, 360)`:
zero points toward +Z and 90 toward +X. Non-null `room_id` names a room of the
current `minimap.init.rooms` in the declared zone; a position outside any known
room is represented by null, never a guessed id.

Each frame atomically carries the stable authenticated `viewer`, spatial
`viewpoint`, actual plugin `scoreboard_visible` state and filtered `positions`.
The first client contract binds `viewer.player_id` to the authenticated route's
SteamID64. Spectating never changes this identity or the viewer's stable team.
A viewer without a team may receive only `observed` markers, never one for
themselves except in a v7 frame (see "Free-camera viewpoint (v7)"). Self must match the viewer
and their alive state; teammates must be other players on that team; spotted
markers must be opponents. A dead viewer cannot use `spotted-by-self` but retains
all authorized `spotted-by-teammate` markers.

Each marker carries `status` and `status_age_ms` (v3 replaced the v2 marker
`is_alive`). The plugin runs the CS2 radar state machine and is the only
authority; the client renders what it receives:

| `status` | Meaning | `status_age_ms` |
|---|---|---|
| `live` | Real-time pose of a spotted enemy, teammate or self | always `0` |
| `last-known` | Frozen pose where an enemy was last spotted (CS2 red `?`) | `< 6000` (`MINIMAP_LAST_KNOWN_MS`) |
| `dead` | Death marker (CS2 `X`) of a teammate, self, or an enemy killed while spotted | `< 4000` (`MINIMAP_DEAD_MS`) |

`last-known` is only valid for opponents. A `self` marker is `live` exactly when
the viewer is alive and `dead` otherwise. A dead viewer still may not receive
`spotted-by-self`; the plugin labels such markers `spotted-by-teammate`. The age is
the plugin-side time since the marker entered its status when the frame was
captured; the client advances it with its local monotonic clock and stops
rendering an expired marker even if a later frame still carries it. An enemy that
dies while `last-known` is simply omitted.

`observed` means the plugin's observation rights let this viewer watch that
player: the same rule SLGO uses for nametags and first-person spectating (for
example a dead player in Casual, an authorized team-less spectator or Overwatch).
Observed players are sent as `live` (or `dead` for a death marker) without line
of sight; they are never the viewer, never a teammate of an assigned viewer and
never `last-known`. Whether a viewer has these rights is a plugin decision; the
client does not infer it.

### Layout (v6)

v6 replaces the client-side map generator with the plugin's actual layout and
changes nothing else; `minimap.positions` only bumps its version. `minimap.init`
drops `game_version`, `map_generator`, `map_generator_version`,
`map_schema_version`, `seed` and `holiday` (now unknown keys) and adds:

- `grid`: `{ x, z }`, the game's room grid cell (`RoomIdentifier.GridScale`,
  currently 15 x 15), finite and positive. One room canvas covers one cell.
- `rooms`: 1 to 256 (`MINIMAP_MAX_ROOMS`) objects `{ room_id, zone, name,
  shape, prefab, x, y, z, yaw_degrees }`, the Entrance / HeavyContainment rooms
  the game actually spawned for this `map_id`. `room_id` is unique within the
  init. `name` (game `RoomName`), `shape` (game `RoomShape`) and `prefab` (the
  spawned prefab, holiday variants included) are the game's own identifiers and
  deliberately open strings (non-blank, at most 64 characters,
  `MINIMAP_MAX_ROOM_TEXT_LENGTH`): a game update that adds a room must not
  reject the init. `x`/`y`/`z` is the room origin and `yaw_degrees` its
  rotation, with the pose conventions above.

The plugin numbers rooms `room-000`, `room-001`, ... sorted by zone, then x,
then z; the client treats the id as opaque. The layout is static for a
`map_id` and replaced only by a new init. Clients render the prefabs they have
artwork for and degrade the rest (SLUI: generic artwork by zone and shape, or
nothing for an unknown shape).

### Commander keycard (v4)

v4 adds SLGO's commander keycard (the CS2 C4 counterpart) and nothing else,
following the CS2 radar bomb (`sfhudradar.cpp`, `BOMB_FADE_TIME = 8`). Every
marker carries a boolean `has_commander_keycard`; every frame carries
`commander_keycard`, either null or `{ x, y, z, zone, room_id, team_id, status,
status_age_ms, state }` (a pose without heading, with the same zone and room
rules; `team_id` is the match team currently playing NTF, which owns the card,
so opponents of it draw it red like an enemy marker; `state` is `carried`,
`dropped` or `planted`).

- Only a `live` marker may carry the keycard, at most one per frame. As with
  the CS2 bomb carrier, this includes an opponent spotted while holding it.
- `commander_keycard` is the card as a radar item when no marker holds it:
  `live` (age 0, `state` `dropped` or `planted`) = a card on the ground, or
  planted in the generator the NTF side started (like the CS2 planted bomb,
  fixed at the generator), seen this frame; `last-known` = frozen where this
  viewer's side last saw it (any `state`, `carried` meaning on a holder who left
  sight), fading as `1 - age/8000` and gone at 8000 ms
  (`MINIMAP_KEYCARD_FADE_MS`). The plugin decides: the NTF side and observers of
  the NTF team always know a dropped or planted card (`live`) and its holder;
  the SCP side sees it only while one of its players (SCP-079 cameras included)
  has line of sight, then the fading item. Outside Entrance / HeavyContainment
  it is not seen. A frame cannot have both a holder flag and an item.
- Both fields are part of the authorization set: a holder flag change or the
  item appearing, disappearing or changing status needs a new
  `visibility_revision`.

### Free-camera viewpoint (v7)

v7 adds one viewpoint form and nothing else; `minimap.init` and every other
rule are the v6 ones, and the parsers accept both versions
(`MINIMAP_SCHEMA_VERSIONS`). A v7 `viewpoint` may be `{ x, y, z, yaw_degrees,
zone, room_id, player_id: null }`: a camera pose that belongs to no player.
It is valid only for a team-less viewer (`viewer.team_id` null, so every
marker is `observed`), which is the demo replay viewer's free camera; the
client follows it like any viewpoint. A viewpoint with a `player_id` keeps the
v6 rule. A v7 frame for a team-less viewer may also carry an `observed` marker
whose `player_id` is `viewer.player_id`: the recorded player when the viewer
replays a match they played (the marker is the recording, not the viewer, and
can be the first-person target). Only a demo replay server sends v7 (init and positions alike), and
the sidecar delivers it only to clients that declared 7 in `session.open`; a
v6 frame never carries a free-camera viewpoint.

### Speaking (v8)

v8 adds one boolean per marker and nothing else; `minimap.init` only bumps its
version and every other rule is the v6 one (a v8 frame never carries a
free-camera viewpoint). Every v8 marker carries `speaking`; v6 and v7 markers
must not. `speaking` is `true` when the server delivered this player's voice to
the viewer within the last 0.2 s, which is what lights the CS2 radar speaker
(`SpeakingOnMap` in range, `SpeakingOffMap` at the edge): the client is
playing that player's voice and the server's voice mask lets it hear them. The
plugin reads it per viewer after its own voice routing, so an observer mute or
a block counts, and leaves out SCP-939 mimicry (a recorded voice, not the
player talking). It may be `true` only on a `live` `teammate` marker: CS2 draws
it for living teammates of a viewer on a team (alive or dead), never on the
viewer, an opponent, an observed player, a death `X` or a ghost, and never for
a team-less viewer or a demo replay.

`speaking` is not part of the authorization set: it starts and stops without a
new `visibility_revision`.

Match servers send v8 (older plugins v6). The sidecar delivers a v8 event as is
to a client that declared 8; to a client that declared 6 but not 8 it delivers
a v6 copy (`minimap_schema_version` 6, every `speaking` removed); otherwise not
at all.

### Bombsites (v5)

v5 adds the bombsites (SLGO generator sites, the CS2 radar `BombZoneA/B`) to
`minimap.init` and nothing else; `minimap.positions` only bumps its version.
`bombsites` is a required array (possibly empty, at most 26 entries) of
`{ label, x, y, z, zone, room_id }`: a pose without heading at the site's
centre, with the same zone and room rules as markers, and `label` a single
uppercase letter `A`-`Z`, unique within the init. The array order carries no
meaning; the letter is the identity.

The plugin alone decides the set: it resolves its configured generator rooms in
configuration order (first = `A`, second = `B`, ...) with the same calculation
that places the generators, skips a room missing from this map without shifting
later letters, and skips sites outside Entrance / HeavyContainment. Sites are
static for a `map_id` (sent during warmup too, before any generator spawns) and
are replaced only by a new init. Since v6 the parser itself rejects an init whose
non-null bombsite `room_id` is not one of its `rooms` in the same zone.

A non-null viewpoint with a `player_id` must exactly match a `live` authorized marker's pose:
self while alive; while not alive, a teammate or an `observed` player (the
spectated target, which may be an opponent when the plugin grants it). Null viewpoint still permits team
shared positions and uses a two-zone overview. Every object rejects unknown
fields; duplicate player ids, non-finite numbers and invalid relationships reject
the entire frame. JSON Schema expresses structural checks; the runtime parser
also validates cross-object identity and pose relationships.

`visibility_revision` is a non-negative safe integer. It increases when the
authorized member/relationship/status set, the keycard holder or drop visibility,
or the viewer team changes; movement, heading, `speaking` and
same-team spectating changes may reuse it. It does not replace the instance-wide
safe-integer `sequence`. Frame receipt uses a local monotonic clock; only accepted
new positions refresh age. Stale, disconnected or invalid frames clear all
dynamic markers and temporary scoreboard zoom, preserving only applicable
static geometry.

The adapter validates envelope, route and sequence before ordinary payloads.
Even a rejected payload consumes its valid sequence; old events are ignored
without disturbing a live connection. Baseline payload validation happens before
sequence acceptance so invalid baselines cannot activate synchronization.
Unknown minimap payload versions or coordinate systems produce local safe diagnostics and
leave later valid HUD/shop/chat events usable. Invalid envelope/global versions,
route and authentication errors use continuous connection-status notifications.
Diagnostics contain fixed categories and validated envelope metadata only.

Legacy or unknown minimap payload versions are rejected. A sidecar must negotiate
v6 capability before sending these frames to older clients; the mock implementation
does not provide production capability negotiation. Actual plugin scoreboard
state, viewer/room mapping and server-side LOS filtering remain integration
dependencies. The client does not compute or verify physical LOS.

## Control-plane route request

`POST {control_plane}/v0/route` with a JSON body matching
[route-request.schema.json](./route-request.schema.json) (`parseRouteRequest`).
`proof` is the snake_case wire form of the client's identity proof.

| HTTP | Body | Meaning |
|---|---|---|
| 200 | `control.route.resolved` | route + session token (short-lived; used once to open the sidecar session) |
| 400 | `control.route.rejected` `invalid-request` / `unsupported-protocol` | malformed request |
| 401 | `control.route.rejected` `unauthorized` | proof kind not accepted (only `local-steamid` is accepted today) |
| 404 | `control.route.rejected` `not-in-game` | no registered server hosts this player right now; retry later |
| 429 | `control.route.rejected` `rate-limited` | too many requests from this address; retry with backoff |

Rejections match [route-rejected.schema.json](./route-rejected.schema.json)
(`parseRouteRejected`). A route is not an authorization by itself: the sidecar
admits the session only through IP binding (see Security boundary).

`sidecar_endpoint` is always a `wss://` URL with a host and no credentials;
`parseRoute` refuses anything else, because the client sends the session token
there. A released SLUI also refuses plain `ws://` when it opens the socket. Local
test builds reach the local backend's plain `ws://` sidecar only through their
own build-time override (`VITE_DEV_SIDECAR_ENDPOINT`, loopback only), never
through a route.

## Update manifest

`GET {control_plane}/v0/update` returns `200` with a manifest matching
[update-manifest.schema.json](./update-manifest.schema.json) (`parseUpdateManifest`), or
`204` when no release is published. The body is tauri-plugin-updater's static format plus
`min_version`: a running SLUI below it does not connect until it has updated. `url` points at
the branded installer `SLUI-Setup-X.Y.Z.exe`; `signature` is the content of its minisign `.sig`
file, verified by SLUI against the public key it was built with. Versions are plain `X.Y.Z`;
`min_version` may not exceed `version`. SLUI treats any failure here as "no update" and keeps
working.

## Career API

Public, read-only match history built by the control plane from its match warehouse
(`src/career.ts`). No credentials are sent or accepted; any client may query any player.
Only settled matches are ever served, so nothing about a match in progress leaks through it.

| Request | 200 body | Parser |
|---|---|---|
| `GET {control_plane}/v0/players/{player_id}?mode=` | [career-profile.schema.json](./career-profile.schema.json) | `parseCareerProfile` |
| `GET {control_plane}/v0/players/{player_id}/matches?mode=&limit=&cursor=` | [career-match-list.schema.json](./career-match-list.schema.json) | `parseCareerMatchList` |
| `GET {control_plane}/v0/matches/{match_id}` | [career-match-detail.schema.json](./career-match-detail.schema.json) | `parseCareerMatchDetail` |

Shared definitions are in [career-common.schema.json](./career-common.schema.json).

- `player_id` is the account id the game reports: a SteamID64, or `id@provider` for other
  providers (`isCareerPlayerId`); percent-encode it in the path. Players who play with
  do-not-track, test bots and erased players have no career: their profile is a 404, and in a
  match detail they appear with `player_id: null` (and usually `nickname: null`).
- `mode` is `all` (default) or a mode profile id such as `competitive`; an unknown mode gives
  zero totals rather than an error. `modes` lists the modes the player has counted matches in.
- Totals cover counted matches only (finished, with complete data); `unfinished` counts the
  others. Rates are computed by the server and are `null` when their denominator is 0 (no
  deaths, no rounds, no shots).
- `swing` is Round Swing (HLTV Rating 3.0 / Leetify style): each round event (kill, death,
  assist, generator activation or defusal, time running out) is priced by the change in the
  side's round win probability, and the man advantage before the event counts for nobody, so
  uneven casual teams do not inflate it. It is summed over the rounds played in win probability
  (0-1) and may be negative; `swing_per_round` is `swing / rounds_played x 100` in percentage
  points (`null` without rounds), the number to show.
- Matches are newest first. `limit` is 1-50 (default 20); pass `next_cursor` back as `cursor`
  for the next page, `null` means the last page. Cursors are opaque.
- A match detail exists only for matches with complete data. `players[].ref` is the player's
  index; round MVPs and kills refer to players by it, `null` when the player did not take part
  (environment deaths, mid-round spawns).
- `kind`, `weapon`, roles, `end_reason` and `mvp_reason` pass through the server's values; the
  known ones are listed as `CAREER_*` constants and clients must show unknown ones generically.

| HTTP | Body ([career-error.schema.json](./career-error.schema.json), `parseCareerError`) | Meaning |
|---|---|---|
| 400 | `invalid-request` | malformed id, mode, limit or cursor |
| 404 | `not-found` | no such player or match (or not served, see above) |
| 429 | `rate-limited` | too many requests from this address; retry with backoff |
| 503 | `unavailable` | the warehouse is not configured or not reachable; retry later |

Successful responses may be cached for 60 seconds; errors are not cached.

## Sidecar session handshake

The client opens a WebSocket to the route's `sidecar_endpoint`. Its first text
frame must be [session-open.schema.json](./session-open.schema.json)
(`parseSessionOpen`), sent within 5 seconds, and carries the route's
`session_token`, never in the URL. `minimap_schema_versions` lists the minimap
payload versions the client can render. The sidecar sends a `minimap.*` event
only to connections whose list includes that event's `minimap_schema_version`
(match servers send 8, or 6 from an older plugin; a demo replay server 7), except
that a v8 event reaches a client that lists 6 but not 8 as a v6 copy without
`speaking` (see "Speaking (v8)"). A client without `6` or `8` gets no minimap
from a match server. This is the minimap capability negotiation.

The token binds SteamID64, `server_id`, `instance_id` and identity mode. On
success the sidecar sends `sidecar.baseline` for the routed instance, then
replays the latest snapshots for that viewer, then live events. The token is
checked only when the session opens, so an open session outlives the token's
expiry. After the baseline, each client text frame is one
[command](./command.schema.json) (discriminated by `kind`) or one
[`client.features`](./client-features.schema.json) frame (discriminated by
`type`). Every command gets exactly one `command.result`.

### Game-log proof

`session.open` may carry `proofs`, the ways this client can prove it runs on
the game's PC (lowercase kebab-case, at most 8, no duplicates; absent = none).
The only method is `game-log`. A sidecar that predates the field refuses such a
`session.open` with 4000, so a deployment updates its sidecars before it ships
a client that sends it.

When the WebSocket source address equals the player's game address, the
sidecar sends the baseline as usual and never challenges. When it does not
(typically a game accelerator: the game goes through the accelerator's node,
SLUI connects directly), the client offered `game-log`, and the plugin supports
it, the sidecar instead:

1. asks the plugin to print `SLGO-PROOF <challenge_id> <nonce>`
   (`formatGameLogProof`) to that player's game console. Only the player's game
   client receives it, over the game connection, and writes it to the local
   `%USERPROFILE%\AppData\LocalLow\Northwood\SCPSL\Player.log` as
   `[FROM SERVER] SLGO-PROOF ...`;
2. sends [`session.challenge`](./session-challenge.schema.json)
   (`parseSessionChallenge`) with the `challenge_id` and `expires_in_ms`. The
   nonce is never sent over the WebSocket.

The client reads the game log (from where it stood before `session.open`, since
the line may arrive before the frame), finds the nonce with `findGameLogProof`,
and answers once with [`session.proof`](./session-proof.schema.json)
(`parseSessionProof`). A correct answer within the time limit gets the
baseline. A wrong, late or repeated answer, any other frame while the challenge
is open, or no answer closes the session (4001, or 4000 for a wrong frame). A
challenge is valid once and only on the connection that received it. The
sidecar keeps no record of passed proofs: every mismatched connection proves
again. Without `game-log` support on both the client and the plugin, a
mismatch is refused with 4001 as before.

`client.features` lists the plugin features this connection currently takes
over, always as the full list (lowercase kebab-case, at most 16, no
duplicates; `[]` = none, which is also the state before the first frame). The
sidecar tells the plugin, per player, the union over that player's live
connections, and withdraws it when a connection closes. It gets no answer.
Known features:

- `chat-input`: SLUI owns text chat (the input hotkeys Y global / U team and
  the message feed), so the plugin ignores its own message-area toggle for
  this player and hides its bottom-left message area. SLUI sends it while the
  overlay is enabled and `[]` when the overlay is disabled (the session stays
  live while the overlay is hidden).
- `shop-menu`: SLUI owns the buy-menu hotkey (B), so the plugin no longer opens
  its in-game shop from that key for this player (an in-game shop that is
  already open can still be closed with it). Sent together with `chat-input`
  while the overlay is enabled.
- `top-hud`: SLUI owns the top HUD, so the plugin hides its own top score,
  round timer and team counts for this player (restored as soon as the
  feature is withdrawn). Sent together with the two above while the overlay
  is enabled.
- `hud-messages`: SLUI owns the bottom-centre message zone (all four
  `hud.messages` slots), so the plugin hides its own hints there for this
  player.
- `win-panel`: SLUI owns the round / match result panel (`round.result`), so
  the plugin hides its own result card for this player.
- `hud-money`: SLUI owns the balance display, so the plugin hides its own
  balance hint for this player (the balance keeps updating in
  `match.snapshot`).
- `hud-status`: SLUI draws the bottom HUD, so the plugin sends `hud.status`
  to this player.
- `hud-spectating`: SLUI draws the spectator panel, so the plugin sends
  `hud.spectating` to this player.
- `hud-killfeed`: SLUI draws the top-right killfeed, so the plugin hides its
  own killfeed hint and sends `hud.killfeed` to this player.
- `hud-killfeed-flash-assist`: SLUI draws the flash-assist icon, so the plugin
  writes `assisted_flash` in this player's `hud.killfeed` entries (legacy:
  SLUI 0.12.x; ignored when `hud-killfeed-modifiers` is declared too).
- `hud-killfeed-modifiers`: SLUI draws the blind and assist-kind icons, so the
  plugin writes `assist_kind` and `attacker_blind` in this player's
  `hud.killfeed` entries.
- `scoreboard`: SLUI draws the scoreboard on its own key, so the plugin ignores
  its scoreboard keybind for this player and sends `scoreboard.snapshot`.
- `team-select`: SLUI draws the team select menu, so the plugin sends its menu
  session as `team.menu` instead of drawing its Hint roster for this player
  (the keybind, music and phase rules stay the plugin's).
- `replay`: SLUI handles demo replay, so a replay server sends this player
  `replay.state`, `replay.catalog` and the omniscient `match.snapshot`, and
  accepts its `command.replay.*` (see "Demo replay").

A sidecar that predates the frame logs and drops it like an invalid command;
the session stays open. The sidecar answers `failed` itself if the plugin is
unreachable or does not answer within 5 seconds, and `rejected` with reason
`rate-limited` when a player sends commands too fast. Too many connection
attempts from one address are refused with HTTP 429 before the WebSocket
upgrade.

Close codes (`SIDECAR_CLOSE_CODES`):

| Code | Meaning | Client action |
|---|---|---|
| 4000 | invalid handshake, or a frame arrived before the baseline | report `incompatible` |
| 4001 | token invalid/expired/not for this sidecar; source address does not match the player's game connection and no game-log proof passed; or their game address changed | report `unauthorized` |
| 4002 | unsupported `protocol_version` / `schema_version` | report `incompatible` |
| 4003 | routed instance unknown or ended; an `instance.ended` event may precede it with the reason | resolve a new route |
| 4004 | the server's roster does not list the player: they left it, or are not on it yet | report `not-in-game`, drop the match, poll the route |

A sidecar older than 4004 closes a departed player with 4001; a client older than it
reads 4004 as a lost connection and retries with backoff.

## Instance end

`instance.ended` (`round_id: null`, `sent_at` required) is sent once to every
client of an instance immediately before the sidecar closes the session with
4003. It is not cached or replayed: a session refused at open with 4003 gets no
reason. Older clients skip it (`unsupported-event-type`). Payload `{ reason }`,
a string of 1-64 characters from an open set (`INSTANCE_END_REASONS`); a client
treats a value it does not know as unspecified and never rejects the stream
for it.

| `reason` | Meaning | Authority |
|---|---|---|
| `round-restart` | Soft round restart; a new instance follows at once | plugin |
| `server-restart` | The game process restarts | the game's exit action to LocalAdmin, an operator's declaration, or the sidecar seeing a new instance replace one that never said goodbye |
| `server-shutdown` | The server shuts down | the game's exit action, or an operator's declaration |
| `server-stopped` | The process exited with no declared restart or shutdown | plugin |
| `plugin-disabled` | SLGO was unloaded; the game server keeps running | plugin |
| `lost` | The plugin link stayed lost beyond the sidecar's linger period | sidecar |

A sidecar sends no reason for a plugin that does not declare exact exit
reasons (slgo-backend `protocol/ipc/README.md`, hello capability `exit-intent`).

## Security boundary

`local-steamid` on its own is not proof. It is only a claim. A sidecar must not
send player-scoped data or accept commands because of a claimed SteamID alone.
Player-scoped streams are authorized by **IP binding**: the SLGO plugin reports
the address of each player's game connection to its sidecar, and the sidecar
admits a session for SteamID X only if the WebSocket source address equals X's
game address, or if the client passes the game-log proof (see "Game-log proof"):
only X's game client receives the challenge line, so only X's PC can read it.
It closes the session when X leaves the server (4004) or X's game address
changes (4001). Addresses never leave the game host. This stops impersonation
from another PC, not people on the same public address, a deliberate relay or
log sync by the player themselves, or someone who can read the game connection.
That is an accepted trade-off, since a player can always share their own
screen.

Client-side consequence: SLUI opens the sidecar session with a `local-steamid`
route, and `canOpenPlayerScopedStream` accepts it. The client does not gate
player-scoped data or commands by identity mode; the sidecar does. The other
identity modes remain reserved for stronger proofs. SLUI must run on the same
PC as the game: either its address matches the game's, or it reads the game
log. A 4001 close is how a failed check shows up.

Client rejection mapping: `not-in-game` and `rate-limited` map to the
`ParseErrorCode`s of the same name and are retried with backoff;
`invalid-request` maps to `invalid-route`; `unsupported-protocol` and
`unauthorized` keep their names.

Server-sent image URLs, `avatar_url` (`match.snapshot` players) and `icon_url`
(shop items and teammate requests), are drawn by the client only when they are
`https://` URLs without credentials of at most 512 characters (`toAssetUrl`,
`MAX_ASSET_URL_LENGTH`). Any other value (another scheme such as `http:`,
`data:` or `javascript:`, a relative path, a longer string, a non-string) is
treated as `null` and draws the bundled fallback; it does not invalidate the
payload around it.

## Fixtures

The JSON fixtures are protocol examples for browser mocks and contract tests;
they are not production credentials or live server data.
