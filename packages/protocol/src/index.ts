export const PROTOCOL_VERSION = 0 as const;
export const SUPPORTED_SCHEMA_VERSION = 1 as const;
/** The minimap payload version match servers send, and the one every client declares. */
export const MINIMAP_SCHEMA_VERSION = 6 as const;
/**
 * v7 = v6 plus the free-camera viewpoint (`player_id: null`) of a team-less viewer, which only a demo replay server
 * sends. The sidecar delivers a minimap event only to clients whose `session.open` declared its version.
 */
export const MINIMAP_FREE_VIEWPOINT_SCHEMA_VERSION = 7 as const;
/**
 * v8 = v6 plus a `speaking` flag on every marker (CS2 SpeakingOnMap / SpeakingOffMap), which match servers send. The
 * sidecar downgrades it to v6 (dropping the flag) for a client that did not declare 8.
 */
export const MINIMAP_SPEAKING_SCHEMA_VERSION = 8 as const;
/** Every minimap payload version the parsers accept. */
export const MINIMAP_SCHEMA_VERSIONS = [MINIMAP_SCHEMA_VERSION, MINIMAP_FREE_VIEWPOINT_SCHEMA_VERSION, MINIMAP_SPEAKING_SCHEMA_VERSION] as const;
export type MinimapSchemaVersion = (typeof MINIMAP_SCHEMA_VERSIONS)[number];
/** At most one bombsite per letter A-Z. */
export const MINIMAP_MAX_BOMBSITES = 26 as const;
/** Upper bound of `minimap.init.rooms` (a generated map has about 60-75 Entrance / HeavyContainment rooms). */
export const MINIMAP_MAX_ROOMS = 256 as const;
/** Maximum UTF-16 length of a room's `room_id`, `name`, `shape` and `prefab`. */
export const MINIMAP_MAX_ROOM_TEXT_LENGTH = 64 as const;
/** CS2 GHOST_FADE_TIME: a last-known marker lives this long after the enemy was last spotted. */
export const MINIMAP_LAST_KNOWN_MS = 6000 as const;
/** CS2 DEAD_FADE_TIME: a death marker lives this long after the death. */
export const MINIMAP_DEAD_MS = 4000 as const;
/** CS2 BOMB_FADE_TIME: a commander keycard no longer seen fades out at its last seen position over this long. */
export const MINIMAP_KEYCARD_FADE_MS = 8000 as const;

export type TeamId = "team-a" | "team-b";
export type Role = "ntf" | "scp";
export type RoundState =
  | "Idle"
  | "WaitingForPlayers"
  | "PreRoundWait"
  | "BuyPhase"
  | "ActionPhase"
  | "RoundEnd"
  | "MatchEnd";

export type IdentityMode =
  | "local-steamid"
  | "session-ticket"
  | "openid"
  | "device-signature";

const IDENTITY_MODES: readonly string[] = ["local-steamid", "session-ticket", "openid", "device-signature"] satisfies readonly IdentityMode[];

export type ServerRoute = {
  protocolVersion: typeof PROTOCOL_VERSION;
  identityMode: IdentityMode;
  steamId: string;
  serverId: string;
  instanceId: string;
  sidecarEndpoint: string;
  sessionToken: string;
  expiresAt: string;
};

export type ProtocolEnvelope<T = Record<string, unknown>, TType extends string = string> = {
  protocol_version: typeof PROTOCOL_VERSION;
  schema_version: number;
  event_id: string;
  server_id: string;
  instance_id: string;
  round_id?: string | null;
  sequence: number;
  type: TType;
  sent_at?: string;
  payload: T;
};

export type MatchLoadoutArmor = "light" | "combat" | "heavy";

/**
 * A teammate's money and equipment (viewer's own team only, like health/shield).
 * Item ids use the shop.snapshot `item_id` vocabulary; NTF primary is an ItemType name,
 * SCP primary is the current role (RoleTypeId name). A dead teammate carries money only.
 */
export type MatchPlayerLoadout = {
  money: number;
  primary_item_id: string | null;
  utility_item_ids: string[];
  armor: MatchLoadoutArmor | null;
  has_commander_keycard: boolean;
  has_generator_upgrade: boolean;
};

export type MatchPlayer = {
  player_id: string;
  display_name: string;
  avatar_url?: string | null;
  is_online: boolean;
  is_alive: boolean;
  health?: number | null;
  shield?: number | null;
  /** Caps of `health` / `shield` (viewer's own team only, like them). Absent from older plugins, which scaled both to 100. */
  max_health?: number | null;
  max_shield?: number | null;
  /** SCP-079 auxiliary power and its cap (viewer's own team, alive SCP-079 only); 079 has no health or shield. */
  aux_power?: number | null;
  max_aux_power?: number | null;
  /** Kills in the current round (the top HUD skulls, as in CS2), reset when the buy phase starts; not the match total. */
  kills?: number;
  /** Viewer's own team only; `null` for an offline teammate. Absent for the other team and for spectators. */
  loadout?: MatchPlayerLoadout | null;
};

export type MatchTeam = {
  team_id: TeamId;
  role: Role;
  display_name: string;
  score: number;
  players: MatchPlayer[];
};

export const MATCH_MODE_FAMILIES = ["competitive", "casual"] as const;
export type MatchModeFamily = (typeof MATCH_MODE_FAMILIES)[number];
/** Bounds of `match.snapshot.player_limit`: 2 x the plugin's `max_players_per_team` (1-64). */
export const MATCH_PLAYER_LIMIT_MIN = 2;
export const MATCH_PLAYER_LIMIT_MAX = 128;

export type MatchSnapshot = {
  viewer_team_id: TeamId | null;
  /**
   * Demo replay only (README "Demo replay"): the viewer is an omniscient observer, so vitals and `loadout` may be
   * present on both teams. Requires `viewer_team_id: null`. Absent = false, where the viewer-team-only rule applies.
   */
  omniscient?: boolean;
  state: RoundState;
  round: number;
  max_rounds: number;
  /**
   * The game mode's family for CS2's teammate-colour rule (README "match.snapshot top-HUD fields"): `casual` for the
   * casual profile, `competitive` for every other profile. Absent from older plugins and from demo replay.
   */
  mode_family?: MatchModeFamily;
  /** The match's player cap, 2 x the profile's players per team (`MATCH_PLAYER_LIMIT_MIN`..`MAX`). Absent like `mode_family`. */
  player_limit?: number;
  phase_remaining_ms: number;
  phase_paused: boolean;
  /** Generator overload time left (smallest over all activating generators); null/absent when none runs. */
  generator_remaining_ms?: number | null;
  /** Tactical pause time left; null/absent when no pause runs. */
  pause_remaining_ms?: number | null;
  teams: [MatchTeam, MatchTeam];
};

export type MinimapInit = {
  minimap_schema_version: MinimapSchemaVersion;
  map_id: string;
  coordinate_system: "unity-world-xz";
  /** The game's room grid cell (`RoomIdentifier.GridScale` x/z): one room canvas covers one cell. */
  grid: MinimapGrid;
  position_update_hz: number;
  /**
   * The actual Entrance / HeavyContainment rooms of this map generation as the plugin read them from the game,
   * static for the `map_id`. Every non-null `room_id` in this init and its frames names one of them.
   */
  rooms: MinimapRoom[];
  /**
   * Bombsites (SLGO generator sites) of this map generation, static for the `map_id`. The plugin alone decides the
   * set, letters and positions; the array order carries no meaning (the letter is the identity). May be empty.
   */
  bombsites: MinimapBombsite[];
};

/**
 * `observed` = shown because the plugin's observation rights (the same rule as nametags and first-person
 * spectating) let this viewer watch that player, e.g. a dead Casual player or an authorized spectator.
 * It is never the viewer, never a teammate of an assigned viewer, and never `last-known`.
 */
export type Visibility = "self" | "teammate" | "spotted-by-self" | "spotted-by-teammate" | "observed";
/** live = real-time pose; last-known = frozen pose of an enemy no longer spotted; dead = death marker. */
export type MarkerStatus = "live" | "last-known" | "dead";
export type MinimapZone = "Entrance" | "HeavyContainment";
export type MinimapGrid = { x: number; z: number };
/**
 * One generated room. `name` (game `RoomName`), `shape` (game `RoomShape`) and `prefab` (the spawned prefab, holiday
 * variants included) are the game's own identifiers, deliberately open strings: a game update that adds a value must
 * not reject the init. The client renders what it recognizes and degrades the rest.
 */
export type MinimapRoom = {
  room_id: string;
  zone: MinimapZone;
  name: string;
  shape: string;
  prefab: string;
  /** World position of the room origin (its grid cell centre). */
  x: number;
  y: number;
  z: number;
  /** Room yaw in `[0, 360)`: zero points toward +Z and 90 toward +X, like a pose. */
  yaw_degrees: number;
};
export type MinimapPose = {
  x: number;
  y: number;
  z: number;
  yaw_degrees: number;
  zone: MinimapZone;
  room_id: string | null;
};
/**
 * A bombsite centre (CS2 radar `BombZoneA/B`): where the plugin places that site's generator. `label` is one
 * uppercase letter A-Z, unique within the init.
 */
export type MinimapBombsite = Omit<MinimapPose, "yaw_degrees"> & { label: string };
export type MinimapViewer = {
  player_id: string;
  team_id: TeamId | null;
  is_alive: boolean;
};
/** The pose of the player whose view the minimap follows. */
export type MinimapPlayerViewpoint = MinimapPose & { player_id: string };
/** v7 only: a team-less viewer's own free camera (demo replay), not any player's pose. */
export type MinimapFreeViewpoint = MinimapPose & { player_id: null };
export type MinimapViewpoint = MinimapPlayerViewpoint | MinimapFreeViewpoint;
export type MinimapPosition = MinimapPose & {
  player_id: string;
  team_id: TeamId;
  role: Role;
  visibility: Visibility;
  status: MarkerStatus;
  /** Milliseconds since the marker entered its status; always 0 for live. */
  status_age_ms: number;
  /**
   * Holds the commander keycard (SLGO's C4), at most one marker per frame and only a live one. Like the CS2 bomb
   * carrier, an opponent spotted while holding it reveals the card too.
   */
  has_commander_keycard: boolean;
  /**
   * v8 only (required there): the server delivered this player's voice to the viewer within the last 0.2 s (CS2
   * `CVoiceStatus` talking + `m_AudiblePlayers`). Only ever true on a live teammate; never part of the authorization set,
   * so it changes without a new `visibility_revision`.
   */
  speaking?: boolean;
};
/**
 * Where the commander keycard was when seen: on a holder, lying on the ground, or planted in a generator the NTF
 * side started (CS2 planted bomb).
 */
export type MinimapKeycardState = "carried" | "dropped" | "planted";
/**
 * The commander keycard as a radar item when no visible marker holds it (CS2 bomb package): a pose without heading.
 * `live` = seen this frame, which only a dropped or planted card can be (a seen holder is flagged on its marker);
 * `last-known` = frozen where this viewer's side last saw it, fading over `MINIMAP_KEYCARD_FADE_MS`.
 */
export type MinimapCommanderKeycard = Omit<MinimapPose, "yaw_degrees"> & {
  /** The match team the card belongs to (the side currently playing NTF); opponents of it see the card red. */
  team_id: TeamId;
  status: Exclude<MarkerStatus, "dead">;
  status_age_ms: number;
  state: MinimapKeycardState;
};

export type MinimapPositions = {
  minimap_schema_version: MinimapSchemaVersion;
  map_id: string;
  visibility_revision: number;
  viewer: MinimapViewer;
  viewpoint: MinimapViewpoint | null;
  scoreboard_visible: boolean;
  positions: MinimapPosition[];
  /**
   * The commander keycard item this viewer knows of, or null (the plugin decides: the NTF side and NTF observers
   * always see a dropped card; the SCP side only while one of its players sees it, then a fading last-known item).
   * Always null while a marker in this frame holds the card.
   */
  commander_keycard: MinimapCommanderKeycard | null;
};

export type ShopItem = {
  item_id: string;
  name: string;
  description?: string;
  icon_url?: string | null;
  price: number;
  quantity: number | null;
  /** Remaining purchasable quantity; null means unlimited. */
  category_id?: string | null;
  /** Quantity already owned by the viewer, when supplied by the plugin. */
  owned_quantity?: number | null;
  /**
   * Player ids (SteamID64, as in match.snapshot) of the viewer's team, the viewer included, who hold
   * the item now; drives the CS2 teammate-inventory pips. Absent from older plugins.
   */
  owner_player_ids?: string[] | null;
  purchasable: boolean;
  unavailable_reason?: string | null;
  /**
   * The viewer may ask teammates to buy this item (`command.shop.request`): the game mode and its item scope
   * allow it. The viewer's own state (already owned, outside the buy zone) is not folded in; the plugin
   * answers such a request with its reason. Absent from older plugins.
   */
  requestable?: boolean;
  /** The viewer's own open teammate request is this item. */
  requested?: boolean;
  /**
   * `command.shop.refund` for this item would refund now: the viewer bought it this round inside the buy
   * window and has not used it (plugin rules). Written only when true; absent means not refundable.
   */
  refundable?: boolean;
};

export type ShopCategory = { id: string; label: string; order: number };

export const MAX_SHOP_REQUESTS = 64;
export const MAX_SHOP_REQUEST_ID_LENGTH = 32;
export const MAX_SHOP_REQUESTER_NAME_LENGTH = 64;

/** A teammate's open purchase request the viewer may fulfil (`command.shop.fulfill`): the viewer pays, the requester receives. */
export type ShopRequest = {
  /** The plugin's id of this request; a replaced request gets a new one. */
  request_id: string;
  /** SteamID64, as in match.snapshot. */
  requester_player_id: string;
  requester_name: string;
  item_id: string;
  name: string;
  description?: string;
  icon_url?: string | null;
  /** The item's column in the viewer's own catalog; null or unknown means the last column. */
  category_id?: string | null;
  /** The requester's effective price, which the viewer pays. */
  price: number;
  /** The viewer can pay it now (shop access, balance); the request stays listed either way. */
  purchasable: boolean;
  unavailable_reason?: string | null;
};

export type ShopSnapshot = {
  balance: number;
  /** Plugin-authoritative minimum money required for the next round. */
  next_round_min_money?: number | null;
  items: ShopItem[];
  window_open: boolean;
  categories?: ShopCategory[];
  /** Teammates' requests the viewer may fulfil, in team order; never the viewer's own. Absent from older plugins. */
  requests?: ShopRequest[];
  /**
   * `command.shop.refund_all` would refund something now. Plugins with refunds always send it (true or
   * false); absent from older plugins, which have no refunds.
   */
  has_refundable?: boolean;
};

export type ChatScope = "global" | "team" | "spectator";
export type ChatMessage = {
  message_id: string;
  scope: ChatScope;
  sender_id: string;
  sender_name: string;
  team_id?: TeamId | null;
  role?: Role | null;
  body: string;
  sent_at: string;
  /** The client command that produced this message; absent for messages sent from the game. */
  command_id?: string | null;
};

/** Semantic colour of a notice segment; the client maps it to its own palette. */
export type ChatNoticeTone = "default" | "money" | "muted";
export type ChatNoticeSegment = { text: string; tone: ChatNoticeTone };
/** A plugin notice in the chat history (money, joins, ...): text without a sender. */
export type ChatNotice = {
  notice_id: string;
  segments: ChatNoticeSegment[];
  sent_at: string;
};
export const MAX_CHAT_NOTICE_SEGMENTS = 8;
export const MAX_CHAT_NOTICE_LENGTH = 512;

/** Semantic style of a HUD message (plugin `HudTone`); the client maps it to its own palette. */
export const HUD_TONES = ["default", "success", "warning", "info", "gold", "match_point", "final_round", "ntf_team", "scp_team"] as const;
export type HudTone = (typeof HUD_TONES)[number];
/** Longest HUD text (UTF-16 code units, as JS `length` and C# `string.Length` count). */
export const MAX_HUD_TEXT_LENGTH = 256;
/** Upper bound of every HUD `*_ms` value (one day). */
export const MAX_HUD_REMAINING_MS = 86_400_000;
/** Literal token the plugin leaves in `text` for the client to draw as a local `m:ss` countdown. */
export const HUD_TIME_REMAINING_TOKEN = "{time_remaining}";
/** Literal token for the same countdown drawn as whole seconds rounded up (`40`, ..., `1`, `0`). */
export const HUD_SECONDS_REMAINING_TOKEN = "{seconds_remaining}";

/**
 * One slot of the plugin's per-player message board. All times are remaining milliseconds at the envelope's
 * `sent_at`, interpolated with the client's receive time only.
 */
export type HudSlotMessage = {
  /** Plugin board sequence; changes on every write, including countdown rewrites. */
  message_id: string;
  /** Catalog key (CS2 localisation key or SLGO_*); a style hook only, never shown. */
  key: string;
  /** Plugin-resolved plain text (may contain `\n`); may contain `HUD_TIME_REMAINING_TOKEN`. */
  text: string;
  tone: HudTone;
  /** Time until the message expires on its own; null = until replaced or cleared. */
  visible_remaining_ms: number | null;
  /** Value of the countdown token; non-null exactly when `text` contains one. */
  countdown_remaining_ms: number | null;
};
export type HudProgress = { remaining_ms: number; total_ms: number };
export type HudProgressMessage = HudSlotMessage & { progress: HudProgress };
/** `hud.messages`: the viewer's four message slots, top to bottom on screen (CS2 progress bar, alerts, high and low hints). */
export type HudMessagesSnapshot = {
  progress: HudProgressMessage | null;
  alert: HudSlotMessage | null;
  hint_high: HudSlotMessage | null;
  hint_low: HudSlotMessage | null;
};

export type RoundResultTeam = "ntf" | "scp";
/** Viewer-relative outcome: `draw` exactly when `winner_team` is null, `observer` for a viewer without a side. */
export type RoundResultOutcome = "won" | "lost" | "draw" | "observer";
export const ROUND_RESULT_OUTCOMES = ["won", "lost", "draw", "observer"] as const satisfies readonly RoundResultOutcome[];
export type RoundResultMvp = {
  /** SteamID64; the avatar comes from the player's `match.snapshot` entry. */
  player_id: string;
  display_name: string;
  /** Plugin-resolved award label, e.g. 最多击杀MVP（3杀）. */
  reason_text: string;
  music_kit_name: string | null;
};
export type RoundResultPanel = {
  /** One per plugin ShowRoundResult call. */
  result_id: string;
  /** null = draw, which only a match end can be. */
  winner_team: RoundResultTeam | null;
  is_match_end: boolean;
  /** Plugin-resolved, viewer-relative title. */
  title: { text: string; outcome: RoundResultOutcome };
  /** The line under the title (end reason today, a fun fact later). */
  subtitle_text: string | null;
  mvp: RoundResultMvp | null;
  /** Panel hold time left at `sent_at`. */
  visible_remaining_ms: number;
};
/** `round.result`: the win panel, or null once it ended early (new round, match restart). */
export type RoundResultSnapshot = { panel: RoundResultPanel | null };

/** Reserve-ammo icon of the held firearm (CS2 per-ammo reserve icons). */
export const HUD_RESERVE_ICONS = ["bullet", "shotgun_shell", "revolver_loader"] as const;
export type HudReserveIcon = (typeof HUD_RESERVE_ICONS)[number];
/** Kill-card pip: `grenade` for explosions, `shock` for Micro-HID, `default` for every other kill. */
export const HUD_KILL_KINDS = ["default", "grenade", "shock"] as const;
export type HudKillKind = (typeof HUD_KILL_KINDS)[number];
/** Largest ammo count `hud.status` carries (the plugin's counters are 16-bit). */
export const MAX_HUD_AMMO = 65_535;
/** Most kills one `hud.status` lists for a round. */
export const MAX_HUD_ROUND_KILLS = 64;
export type HudAmmo = {
  /** Rounds ready to fire (magazine + chambered), as the game's own counter shows. */
  clip: number;
  /** Clip capacity, at least 1; the clip bar and the low-ammo threshold use it. A chambered round may exceed it. */
  clip_max: number;
  /** Reserve rounds of this firearm (not magazines). */
  reserve: number;
  reserve_icon: HudReserveIcon;
};
/** `hud.status`: the viewer's own bottom-HUD state (one recipient; sent only to clients declaring `hud-status`). */
export type HudStatusSnapshot = {
  /** Held firearm; null when the held item is not a firearm (SCP, unarmed, Micro-HID, keycard, ...) or the player is dead. */
  ammo: HudAmmo | null;
  /** One entry per kill this round, in order; reset when the buy phase starts (same rule as match.snapshot `kills`). */
  round_kills: HudKillKind[];
};
/** Longest `hud.spectating` `player_id` and `item_name` (UTF-16 code units). */
export const MAX_HUD_SPECTATING_TEXT_LENGTH = 64;
/** The player the viewer watches in first person, with what the bottom HUD shows of them (CS2 spectator HUD). */
export type HudSpectatingTarget = {
  /** The `match.snapshot` player id; name, avatar and team come from that entry. */
  player_id: string;
  /** The watched player's balance. */
  money: number;
  /** Plugin-resolved label of the held item (its shop name; an SCP's role name); null with empty hands. */
  item_name: string | null;
  /** The watched player's held firearm, as `hud.status` `ammo`. */
  ammo: HudAmmo | null;
  /** The watched player's kills this round, as `hud.status` `round_kills`. */
  round_kills: HudKillKind[];
  /**
   * Replay servers, `replay-hud` clients only: the native crosshair the watched player had (SL rules): `firearm` (a
   * firearm, not aiming, no laser), `other` (empty hands, another item, an FPC SCP), `none` (aiming, laser, SCP-079).
   * Absent: draw none.
   */
  crosshair?: HudSpectatingCrosshair;
};
export const HUD_SPECTATING_CROSSHAIRS = ["firearm", "other", "none"] as const;
export type HudSpectatingCrosshair = (typeof HUD_SPECTATING_CROSSHAIRS)[number];

/** Native hit marker kinds (SL `HitmarkerType` Regular / Blocked). */
export const HUD_HITMARKER_KINDS = ["regular", "blocked"] as const;
export type HudHitmarkerKind = (typeof HUD_HITMARKER_KINDS)[number];
/** Largest native hit marker size (SL `Hitmarker.MaxSize`). */
export const MAX_HUD_HITMARKER_SIZE = 2.55;
/**
 * `hud.hitmarker`: the player the recipient watches in first person hit someone (one recipient, not cached; README
 * "HUD hitmarker"). Replay servers send it to `replay-hud` clients whose hit marker setting is on.
 */
export type HudHitmarker = {
  kind: HudHitmarkerKind;
  /** Native size multiplier (grows with damage), 0 < size <= 2.55, two decimals. */
  size: number;
};
/**
 * `hud.spectating`: whom the viewer watches (one recipient; sent only to clients declaring `hud-spectating`).
 * `target` is null while the viewer is alive or watches nobody the plugin's observation rights allow.
 */
export type HudSpectatingSnapshot = { target: HudSpectatingTarget | null };

/** Longest `team.menu` `session_id` and `command.team.close` `session_id` (decimal digits). */
export const MAX_TEAM_MENU_SESSION_ID_LENGTH = 32;
/** The plugin's open team select session for the viewer (CS2's server-driven team menu). */
export type TeamMenuSession = {
  /** The plugin's session id as a decimal string; every new session has a new id. */
  session_id: string;
  /** Opened by the plugin because the player joined without a team: no Cancel, Escape and M do nothing. */
  forced: boolean;
};
/**
 * `team.menu`: the viewer's team select session (one recipient; sent only to clients declaring `team-select`).
 * `menu` is null once the session closed. The plugin alone opens a session (its M key, or a join without a team).
 */
export type TeamMenuSnapshot = { menu: TeamMenuSession | null };

/**
 * Weapon icon of a killfeed entry (CS2 `#Weapon`). A closed set covering every SCP:SL kill source; a client draws
 * a fallback icon for ids it has no artwork for. `other` = a kill source without an item or SCP of its own.
 */
export const HUD_KILLFEED_WEAPONS = [
  "other",
  "com15", "com18", "com45", "fsp9", "crossvec", "e11sr", "ak", "logicer", "frmg0", "shotgun", "revolver", "a7", "scp127",
  "particle_disruptor", "jailbird", "micro_hid", "grenade_he", "scp018",
  "scp049", "scp0492", "scp096", "scp106", "scp173", "scp939", "scp3114",
] as const;
export type HudKillfeedWeapon = (typeof HUD_KILLFEED_WEAPONS)[number];
/** The viewer's part in an entry (CS2 `DeathNotice_Killer` / `DeathNotice_Victim`). */
export const HUD_KILLFEED_VIEWER_ROLES = ["killer", "victim"] as const;
export type HudKillfeedViewerRole = (typeof HUD_KILLFEED_VIEWER_ROLES)[number];
/** Most entries one `hud.killfeed` carries (a 5v5 round has at most 10 deaths). */
export const MAX_HUD_KILLFEED_ENTRIES = 16;
/** Longest killfeed player name and entry id (UTF-16 code units). */
export const MAX_HUD_KILLFEED_NAME_LENGTH = 64;
/**
 * Ability behind a killfeed assist, drawn between `+` and the assister's name (CS2 `assistedflash` and its SLGO
 * siblings): a flashbang, SCP-173's tantrum stain, SCP-3114's strangle, or SCP-079. A damage assist has none.
 */
export const HUD_KILLFEED_ASSIST_KINDS = ["flash", "scp173", "scp3114", "scp079"] as const;
export type HudKillfeedAssistKind = (typeof HUD_KILLFEED_ASSIST_KINDS)[number];
export type HudKillfeedPlayer = {
  /** SteamID64; null for a player without one (test dummy, non-Steam account). */
  player_id: string | null;
  /** Plugin-sanitised plain text. */
  display_name: string;
  /** The side the player was on when the death happened; null when unassigned. */
  team: Role | null;
};
export type HudKillfeedEntry = {
  /** Unique within the instance; a replayed entry keeps its id. */
  entry_id: string;
  /**
   * CS2 `DeathNoticeSuicide`: the skull instead of the weapon. The killer is then the victim themself (CS2 shows
   * "name skull name") or null for a death without an attacker (fall, tesla, team change: "skull name").
   */
  suicide: boolean;
  /** Never null unless `suicide`. */
  killer: HudKillfeedPlayer | null;
  /** The one assist CS2 shows; null for a suicide. */
  assister: HudKillfeedPlayer | null;
  /**
   * The ability behind the assist, drawn as its icon before the assister's name. Written only for an ability assist
   * and only to clients declaring `hud-killfeed-modifiers`; requires an assister; never with `assisted_flash`.
   */
  assist_kind?: HudKillfeedAssistKind;
  /**
   * Legacy form of `assist_kind: "flash"` (CS2 `assistedflash`), written only to clients that declare
   * `hud-killfeed-flash-assist` but not `hud-killfeed-modifiers` (SLUI 0.12.x). Only true; requires an assister.
   */
  assisted_flash?: true;
  /**
   * CS2 `attackerblind`: the killer was flashbanged when the kill happened, drawn before the killer's name. Written
   * only when true and only to clients declaring `hud-killfeed-modifiers`; never on a suicide.
   */
  attacker_blind?: true;
  victim: HudKillfeedPlayer;
  /** `other` for a suicide. */
  weapon: HudKillfeedWeapon;
  /** false for a suicide. */
  headshot: boolean;
  /** The recipient's part in this entry; a suicide is the victim's death, never `killer`. */
  viewer: HudKillfeedViewerRole | null;
  /** Time left at `sent_at` before the entry starts fading out (5 s, 7.5 s when the viewer is the killer or the victim); always > 0. */
  visible_remaining_ms: number;
};
/** `hud.killfeed`: the viewer's top-right killfeed, oldest first (one recipient; sent only to clients declaring `hud-killfeed`). */
export type HudKillfeedSnapshot = { entries: HudKillfeedEntry[] };

/** Most players one `scoreboard.snapshot` carries. */
export const MAX_SCOREBOARD_PLAYERS = 64;
/** Upper bound of `max_rounds` (and so of the round history). */
export const MAX_SCOREBOARD_ROUNDS = 64;
/** Longest `mode_name` and `player_id` (UTF-16 code units). */
export const MAX_SCOREBOARD_TEXT_LENGTH = 64;
/** Highest loss-bonus level (CS2 draws four pips per team). */
export const MAX_SCOREBOARD_LOSS_BONUS = 4;
export const SCOREBOARD_MODE_ICONS = ["competitive", "casual"] as const;
export type ScoreboardModeIcon = (typeof SCOREBOARD_MODE_ICONS)[number];
/** Why a round ended (timeline icon): CS2 elimination / bomb / defuse / time with SLGO's generators as the objective. */
export const SCOREBOARD_ROUND_REASONS = ["elimination", "generator_activated", "generator_deactivated", "time_expired"] as const;
export type ScoreboardRoundReason = (typeof SCOREBOARD_ROUND_REASONS)[number];
/** One player's match stats while playing one side (the plugin keeps NTF and SCP apart). Non-negative integers. */
export type ScoreboardSideStats = {
  /** Rounds finished on this side (the ADR denominator). */
  rounds_played: number;
  kills: number;
  deaths: number;
  assists: number;
  /** HP damage dealt to enemies. */
  damage: number;
  /** Firearm shots fired (a shotgun blast or one trigger pull counts once). */
  shots_fired: number;
  /** Shots in `shots_fired` that hit a player; never above `shots_fired`. */
  shots_hit: number;
  /** Round MVPs earned on this side. */
  mvps: number;
  /** The part of `damage` dealt with the player's own HE grenades; never above `damage`. */
  utility_damage: number;
  /** Enemies blinded by the player's own flashbangs (one per victim per detonation). */
  enemies_flashed: number;
};
export type ScoreboardPlayer = {
  /** The `match.snapshot` player id (SteamID64 for Steam players). */
  player_id: string;
  /** Round-trip time to the server; null for bots and when unknown. */
  ping_ms: number | null;
  /** A test dummy or NPC (CS2 draws the bot icon instead of the ping). */
  is_bot: boolean;
  ntf: ScoreboardSideStats;
  scp: ScoreboardSideStats;
};
export type ScoreboardRound = {
  /** 1-based round number, strictly increasing in `rounds`; a round ended without a winner is left out. */
  round: number;
  winner_team_id: TeamId;
  /** The side the winner played that round (timeline icon colour). */
  winner_role: Role;
  reason: ScoreboardRoundReason;
};
/**
 * `scoreboard.snapshot`: the CS2 scoreboard's data (both teams' stats, round history, loss bonus). The same payload
 * goes to every client declaring `scoreboard`; roster, names, alive state, scores and the viewer team's money stay in
 * `match.snapshot`.
 */
export type ScoreboardSnapshot = {
  /** Plugin-authored mode label, e.g. 竞技模式. */
  mode_name: string;
  mode_icon: ScoreboardModeIcon;
  /** Match time at `sent_at`; a client counts on from its receive time. */
  elapsed_ms: number;
  max_rounds: number;
  /** Wins that take the match (CS2 clinch). */
  score_to_win: number;
  /** Last round of the first half; null in modes without halftime. */
  halftime_after_round: number | null;
  /** Finished rounds in order. */
  rounds: ScoreboardRound[];
  /** Loss-bonus level per team; null when the mode has no loss streaks. */
  loss_bonus: Record<TeamId, number> | null;
  /** Unique player ids. */
  players: ScoreboardPlayer[];
};

/**
 * Why a server instance ended. Open set: newer sidecars may send values this list does not have yet,
 * which a client treats as unspecified (see `knownInstanceEndReason`).
 */
export const INSTANCE_END_REASONS = [
  /** Soft round restart; the server comes back with a new instance at once. */
  "round-restart",
  /** The game process restarts (declared by the game or by operations, or relaunched after a crash). */
  "server-restart",
  /** The game declared a shutdown, or operations declared one. */
  "server-shutdown",
  /** The game process exited without anyone declaring a restart or a shutdown. */
  "server-stopped",
  /** SLGO was unloaded; the game server keeps running. */
  "plugin-disabled",
  /** The plugin link stayed lost beyond the sidecar's linger period. */
  "lost",
] as const;
export type InstanceEndReason = (typeof INSTANCE_END_REASONS)[number];
export const MAX_INSTANCE_END_REASON_LENGTH = 64;
/** `instance.ended`: the last frame before the sidecar closes the session with 4003. */
export type InstanceEnded = { reason: string };

export const knownInstanceEndReason = (reason: string): InstanceEndReason | null =>
  (INSTANCE_END_REASONS as readonly string[]).includes(reason) ? reason as InstanceEndReason : null;

// --- Demo replay (README "Demo replay") ---------------------------------------------------------------

/** Playback speed limits of the replay server's clock. */
export const REPLAY_MIN_SPEED = 0.25;
export const REPLAY_MAX_SPEED = 4;
/** `command.replay.control` `step` `frames`: at most this many recorded ticks either way (10 s at 60 Hz). */
export const REPLAY_MAX_STEP_FRAMES = 600;
/** Identity-table slots of one recording (0-254; 255 is the format's "none"). */
export const REPLAY_MAX_SLOT = 254;
export const MAX_REPLAY_PLAYERS = 64;
export const MAX_REPLAY_ROUND_MARKS = 512;
export const MAX_REPLAY_KILL_MARKS = 2048;
export const MAX_REPLAY_GENERATOR_MARKS = 256;
export const MAX_REPLAY_PAUSES = 256;
export const MAX_REPLAY_SKIPS = 16;
/** match_id, server_id, profile_id, player ids and names. */
export const MAX_REPLAY_TEXT_LENGTH = 64;
/** Plugin-written reasons (load errors, catalog errors). */
export const MAX_REPLAY_REASON_LENGTH = 256;
export const MAX_REPLAY_PIN_REASON_LENGTH = 128;
export const MAX_REPLAY_CATALOG_PAGE_SIZE = 50;
/**
 * A replay position this far (or farther) from where the replay clock puts it is a jump (a seek, a round jump, a newly
 * loaded demo), not playback: clients clear their chat area and the plugin republishes the recent chat (`isReplayJump`).
 */
export const REPLAY_JUMP_MS = 1000;
export const REPLAY_ROUND_PHASES = ["buy", "action", "round_end", "match_end"] as const;
export type ReplayRoundPhase = (typeof REPLAY_ROUND_PHASES)[number];
export const REPLAY_GENERATOR_STATES = ["activated", "completed"] as const;
export type ReplayGeneratorState = (typeof REPLAY_GENERATOR_STATES)[number];

/** One identity-table slot. `player_id` is the id the replay's HUD events use for that player. */
export type ReplayPlayer = { slot: number; player_id: string; display_name: string };
export type ReplayRoundMark = { at_ms: number; round: number; phase: ReplayRoundPhase };
export type ReplayKillMark = { at_ms: number; killer_slot: number | null; victim_slot: number };
export type ReplayGeneratorMark = { at_ms: number; label: string | null; state: ReplayGeneratorState };
export type ReplayPause = { start_ms: number; end_ms: number | null };
/** An intro cinematic: the replay clock jumps from `start_ms` to `end_ms` while playing. */
export type ReplaySkip = { start_ms: number; end_ms: number };
/** The warmup before the match starts; `end_ms` is null when the recording ends (or was loaded) still in warmup. */
export type ReplayWarmup = { start_ms: number; end_ms: number | null };
export type ReplayTimeline = {
  warmup: ReplayWarmup | null;
  rounds: ReplayRoundMark[];
  kills: ReplayKillMark[];
  generators: ReplayGeneratorMark[];
  pauses: ReplayPause[];
  skips: ReplaySkip[];
};
export type ReplayDemo = {
  match_id: string;
  server_id: string;
  profile_id: string | null;
  started_at: string;
  duration_ms: number;
  is_test: boolean;
  /** Loaded from a recording in progress (a snapshot taken at load time). */
  recording: boolean;
  players: ReplayPlayer[];
  timeline: ReplayTimeline;
};
/** `position_ms` is the position at the event's `sent_at`; clients advance it with `advanceReplayPosition`. */
export type ReplayPlayback = { playing: boolean; speed: number; position_ms: number };
/** `replay.state`: one viewer's view of the replay server (README "Demo replay"). */
export type ReplayState = {
  demo: ReplayDemo | null;
  loading: { match_id: string } | null;
  load_error: { match_id: string; reason: string } | null;
  playback: ReplayPlayback | null;
  /** This viewer's first-person target; null = free camera. */
  pov_slot: number | null;
};

export type ReplayCatalogQuery = {
  page: number;
  server_id?: string;
  /** A SteamID64 (17 digits) matches exactly; anything else matches nicknames, case-insensitively. */
  player?: string;
  test?: boolean;
  pinned?: true;
  /** ISO 8601 instants, inclusive, compared with the match start. */
  since?: string;
  until?: string;
};
export type ReplayCatalogEntry = {
  match_id: string;
  server_id: string;
  profile_id: string | null;
  started_at: string;
  duration_ms: number | null;
  score: Record<TeamId, number> | null;
  player_count: number | null;
  recording: boolean;
  is_test: boolean;
  pinned: boolean;
  readable: boolean;
};
/** `replay.catalog`: one page answering the `command.replay.catalog` named by `command_id`. */
export type ReplayCatalog = {
  command_id: string;
  query: ReplayCatalogQuery;
  page: number;
  page_count: number;
  page_size: number;
  total: number;
  entries: ReplayCatalogEntry[];
  error: string | null;
};

// --- Demo replay camera (README "Replay camera") ------------------------------------------------------

/** Shots per recording (the plugin's camera file holds at most this many). */
export const MAX_REPLAY_CAMERA_SHOTS = 32;
/** Keyframes per shot. */
export const MAX_REPLAY_CAMERA_KEYS = 256;
/** Points of one shot's minimap polyline (`preview_path`). */
export const MAX_REPLAY_CAMERA_PATH_POINTS = 200;
/** Steps of a recording's camera script (`replay.camera` `script`). */
export const MAX_REPLAY_CAMERA_SCRIPT_STEPS = 64;
/** Shot names: 1-16 of `A-Z a-z 0-9 _ -`, none of `REPLAY_CAMERA_RESERVED_NAMES` (any case), unique ignoring case. */
export const MAX_REPLAY_CAMERA_NAME_LENGTH = 16;
export const REPLAY_CAMERA_RESERVED_NAMES = ["free", "all", "here", "now"] as const;
/** World coordinates (metres, Unity axes like the minimap's) stay within +/- this. */
export const REPLAY_CAMERA_MAX_COORDINATE = 5000;
/** The game clamps pitch to +/- 88 degrees (up is positive). */
export const REPLAY_CAMERA_MAX_PITCH = 88;
/** Follow and mount offsets (`back`, `up`, `side`), and an orbit's `height`, stay within +/- this many metres. */
export const REPLAY_CAMERA_MAX_OFFSET = 50;
/** Smoothing time constant of follow and orbit, seconds. */
export const REPLAY_CAMERA_MAX_TAU = 5;
/** Orbit radius 0.1-100 m; period (seconds per turn, negative = the other way) 0.1-600 in magnitude. */
export const REPLAY_CAMERA_MIN_ORBIT_RADIUS = 0.1;
export const REPLAY_CAMERA_MAX_ORBIT_RADIUS = 100;
export const REPLAY_CAMERA_MIN_ORBIT_PERIOD = 0.1;
export const REPLAY_CAMERA_MAX_ORBIT_PERIOD = 600;
/** Recording object serials (pickups, projectiles) are 1-65535. */
export const REPLAY_CAMERA_MAX_SERIAL = 65535;
export const REPLAY_CAMERA_POSITION_KINDS = ["path", "follow", "mount", "orbit"] as const;
export type ReplayCameraPositionKind = (typeof REPLAY_CAMERA_POSITION_KINDS)[number];
export const REPLAY_CAMERA_INTERPS = ["smooth", "linear", "hold"] as const;
export type ReplayCameraInterp = (typeof REPLAY_CAMERA_INTERPS)[number];
/**
 * Follow presets the plugin knows (`command.replay.camera` `follow` with `preset`): `shoulder`, `behind`, `side`,
 * `front`, `top` follow; `gun`, `gunback` mount. A shot's `preset` shows the last one applied.
 */
export const REPLAY_CAMERA_PRESETS = ["shoulder", "behind", "side", "front", "top", "gun", "gunback"] as const;
export type ReplayCameraPreset = (typeof REPLAY_CAMERA_PRESETS)[number];

/** What a camera looks at or circles: a recorded player's head, a recorded pickup or projectile, or a fixed point. */
export type ReplayCameraTarget =
  | { kind: "slot"; slot: number }
  | { kind: "object"; object: "pickup" | "projectile"; serial: number }
  | { kind: "point"; x: number; y: number; z: number };
/**
 * Where the camera is. `path`: the keyframes. `follow`: offset from a recorded player (`back` behind, `up` above the
 * eyes, `side` to the right, turned with the player's heading), smoothed by `tau` seconds. `mount`: fixed in the
 * player's view frame (heading and pitch), never smoothed. `throws`: follow and mount fly with the player's thrown
 * projectiles, at `throw_speed` (0 = playback speed unchanged). `orbit`: circles `center`, phase 0 at `t0_ms`.
 */
export type ReplayCameraPosition =
  | { kind: "path" }
  | { kind: "follow" | "mount"; slot: number; back: number; up: number; side: number; tau: number; preset: string | null; throws: boolean; throw_speed: number }
  | { kind: "orbit"; center: ReplayCameraTarget; radius: number; period: number; height: number; t0_ms: number; tau: number };
/**
 * Where the camera looks. `path`: the keyframes (only a `path` shot). `look_at`: a target. `target_heading`: the
 * followed player's heading at a fixed `pitch`. `target_view`: the followed player's view (`reverse`: looking back at
 * them; only `follow` and `mount`).
 */
export type ReplayCameraAim =
  | { kind: "path" }
  | { kind: "look_at"; target: ReplayCameraTarget }
  | { kind: "target_heading"; pitch: number }
  | { kind: "target_view"; reverse: boolean };
/**
 * One keyframe: the camera's eye position and view at recording time `at_ms`. `interp` shapes the segment to the next
 * key; `cut` cuts to this key's pose when playback reaches it; `speed` sets the playback speed from here on (until the
 * next key with one), `null` leaves it alone.
 */
export type ReplayCameraKey = {
  at_ms: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  interp: ReplayCameraInterp;
  cut: boolean;
  speed: number | null;
};
/** A minimap polyline point: where the camera is at recording time `at_ms` (world coordinates, as the minimap's). */
export type ReplayCameraPathPoint = { at_ms: number; x: number; y: number; z: number };
export type ReplayCameraShot = {
  name: string;
  position: ReplayCameraPosition;
  aim: ReplayCameraAim;
  /** Ordered by `at_ms`; addressed by index in `command.replay.camera`. */
  keys: ReplayCameraKey[];
  /** The camera's track for the minimap, ordered by `at_ms`; empty when the plugin cannot place it yet. */
  preview_path: ReplayCameraPathPoint[];
};
/**
 * Where a camera script step puts the viewer: a shot (camera view, `shot` names one of `shots` exactly), a recorded
 * player's first person (`slot`), or the free camera.
 */
export type ReplayCameraScriptTarget =
  | { kind: "shot"; shot: string }
  | { kind: "player"; slot: number }
  | { kind: "free" };
/**
 * One step of the camera script: when playback passes recording time `at_ms` the viewers who follow the script switch
 * to `target`; after a seek they are put on the last step at or before the position (none before the first step).
 */
export type ReplayCameraScriptStep = {
  at_ms: number;
  target: ReplayCameraScriptTarget;
  /**
   * The replay HUD preset the plugin applies to the viewers who follow the script when they reach this step
   * (`replay-hud` clients only; absent = the step leaves the HUD alone).
   */
  hud?: ReplayHudPreset;
};
/** `replay.camera`: the loaded recording's camera shots as one viewer sees them (README "Replay camera"). */
export type ReplayCamera = {
  /** The loaded recording, or null (then no shots and nothing selected or viewed). */
  match_id: string | null;
  /** The plugin is still reading the recording's camera file: no shots yet, edits are rejected. */
  loading: boolean;
  /** Player tracks for follow / orbit / look-at shots are still being built; those shots are not smoothed yet. */
  tracks_loading: boolean;
  /** The latest save of the camera file failed (the plugin retries). */
  save_failed: boolean;
  /** The in-game path display (shared by every viewer). */
  path_display: boolean;
  /** This viewer's selected shot. */
  selected: string | null;
  /** The shot this viewer watches through (camera view), or null. */
  viewing: string | null;
  shots: ReplayCameraShot[];
  /** The recording's camera script, shared by every viewer; `at_ms` strictly increasing. Absent from older plugins: []. */
  script: ReplayCameraScriptStep[];
  /** This viewer follows the script (their own switch, not saved). Absent from older plugins: false. */
  directing: boolean;
};

/**
 * Replay HUD components a viewer can hide (README "Replay HUD settings"). `bar` hides the replay bar once when it
 * becomes hidden; the display key brings it back.
 */
export const REPLAY_HUD_COMPONENTS = ["top", "bottom", "killfeed", "radar", "messages", "winpanel", "chat", "fade", "bar"] as const;
export type ReplayHudComponent = (typeof REPLAY_HUD_COMPONENTS)[number];
/** Named HUD settings: all (show everything), none (hide everything), killfeed (only the killfeed), film-pov (first-person filming). */
export const REPLAY_HUD_PRESETS = ["all", "none", "killfeed", "film-pov"] as const;
export type ReplayHudPreset = (typeof REPLAY_HUD_PRESETS)[number];
export const REPLAY_HUD_KILLFEED_FILTERS = ["all", "self"] as const;
/** `self`: only entries whose killer, victim or assister is the first-person target. */
export type ReplayHudKillfeedFilter = (typeof REPLAY_HUD_KILLFEED_FILTERS)[number];
export const REPLAY_HUD_POV_MODES = ["player", "spectator"] as const;
/** First-person HUD: as the watched player saw it (`player`) or the spectator style (`spectator`). */
export type ReplayHudPovMode = (typeof REPLAY_HUD_POV_MODES)[number];
/** `replay.hud`: one viewer's replay HUD settings (sent only to clients declaring `replay-hud`). */
export type ReplayHudSettings = {
  /** Components the viewer hides; unique, any order. */
  hidden: ReplayHudComponent[];
  killfeed: ReplayHudKillfeedFilter;
  /** Draw the substitute crosshair in first person. */
  crosshair: boolean;
  /** Draw the substitute hit marker in first person. */
  hitmarker: boolean;
  pov_hud: ReplayHudPovMode;
};
/** The settings before any `replay.hud` (older plugins send none). */
export const DEFAULT_REPLAY_HUD_SETTINGS: ReplayHudSettings = { hidden: [], killfeed: "all", crosshair: false, hitmarker: false, pov_hud: "spectator" };
const ALL_BUT_KILLFEED: ReplayHudComponent[] = REPLAY_HUD_COMPONENTS.filter((component) => component !== "killfeed");
/** What each preset sets; a preset leaves `pov_hud` alone. The plugin keeps the same table. */
export const REPLAY_HUD_PRESET_SETTINGS: Readonly<Record<ReplayHudPreset, Omit<ReplayHudSettings, "pov_hud">>> = {
  all: { hidden: [], killfeed: "all", crosshair: false, hitmarker: false },
  none: { hidden: [...REPLAY_HUD_COMPONENTS], killfeed: "all", crosshair: false, hitmarker: false },
  killfeed: { hidden: ALL_BUT_KILLFEED, killfeed: "all", crosshair: false, hitmarker: false },
  "film-pov": { hidden: ALL_BUT_KILLFEED, killfeed: "self", crosshair: true, hitmarker: true },
};
/** The preset these settings equal (ignoring `pov_hud` and the order of `hidden`), or null for custom settings. */
export function matchReplayHudPreset(settings: ReplayHudSettings): ReplayHudPreset | null {
  const hidden = new Set(settings.hidden);
  for (const preset of REPLAY_HUD_PRESETS) {
    const wanted = REPLAY_HUD_PRESET_SETTINGS[preset];
    if (wanted.killfeed === settings.killfeed && wanted.crosshair === settings.crosshair && wanted.hitmarker === settings.hitmarker
      && wanted.hidden.length === hidden.size && wanted.hidden.every((component) => hidden.has(component))) return preset;
  }
  return null;
}

/**
 * Where playback is `elapsedMs` after the state was taken: paused stays put; playing advances by
 * `elapsedMs * speed`, jumps over intro skips like the server clock, and stops (no longer playing) at the end.
 * SLUI interpolates with it from its receive time; the sidecar ages cached `replay.state` with it.
 */
export function advanceReplayPosition(playback: ReplayPlayback, skips: readonly ReplaySkip[], durationMs: number, elapsedMs: number): ReplayPlayback {
  const end = Math.max(0, durationMs);
  if (!playback.playing || !(elapsedMs > 0)) return playback;
  let position = Math.min(end, playback.position_ms);
  let budget = elapsedMs * playback.speed;
  for (const skip of skips) {
    if (skip.end_ms <= position) continue;
    if (skip.start_ms > position + budget) break;
    budget -= Math.max(0, skip.start_ms - position);
    position = Math.max(position, skip.end_ms);
  }
  position = Math.min(end, Math.floor(position + Math.max(0, budget)));
  return { ...playback, position_ms: position, playing: position < end };
}

/**
 * Recording milliseconds that pass in `wallElapsedMs` of real time on this replay clock: 0 while paused, scaled by the
 * speed, including the jump over an intro skip, and nothing past the end. On a replay server every HUD duration
 * (`*_remaining_ms`, `elapsed_ms`, `status_age_ms`, ...) is recording time, so clients and the sidecar advance them
 * with this instead of the wall clock (README "Demo replay", "Replay clock").
 */
export function replayElapsedMs(playback: ReplayPlayback, skips: readonly ReplaySkip[], durationMs: number, wallElapsedMs: number): number {
  return Math.max(0, advanceReplayPosition(playback, skips, durationMs, wallElapsedMs).position_ms - Math.min(Math.max(0, durationMs), playback.position_ms));
}

/**
 * Whether `next` jumped away from `previous` (received `elapsedMs` earlier) instead of playing on: another (or no
 * longer any) demo, or a position at least `REPLAY_JUMP_MS` from where `advanceReplayPosition` puts the previous one.
 * Clients clear their chat area on a jump; the plugin applies the same rule to what it last sent the viewer.
 */
export function isReplayJump(previous: ReplayState, elapsedMs: number, next: ReplayState): boolean {
  if (previous.demo === null || next.demo === null) return (previous.demo === null) !== (next.demo === null);
  if (previous.demo.match_id !== next.demo.match_id) return true;
  if (previous.playback === null || next.playback === null) return false;
  const expected = advanceReplayPosition(previous.playback, previous.demo.timeline.skips, previous.demo.duration_ms, elapsedMs).position_ms;
  return Math.abs(next.playback.position_ms - expected) >= REPLAY_JUMP_MS;
}

export type ShopPurchaseCommand = {
  kind: "command.shop.purchase";
  command_id: string;
  item_id: string;
  quantity: number;
};
/** Ask teammates to buy `item_id`: the same item again cancels the request, another item replaces it. */
export type ShopRequestCommand = {
  kind: "command.shop.request";
  command_id: string;
  item_id: string;
};
/** Buy a teammate's request (`ShopSnapshot.requests`) for them: the sender pays, the requester receives. */
export type ShopFulfillCommand = {
  kind: "command.shop.fulfill";
  command_id: string;
  request_id: string;
};
/** Undo the sender's latest refundable purchase of `item_id` (CS2 sellback): the full price comes back. */
export type ShopRefundCommand = {
  kind: "command.shop.refund";
  command_id: string;
  item_id: string;
};
/** Undo every refundable purchase of the sender (CS2 sellbackall). */
export type ShopRefundAllCommand = {
  kind: "command.shop.refund_all";
  command_id: string;
};
export type ChatSendCommand = {
  kind: "command.chat.send";
  command_id: string;
  scope: ChatScope;
  body: string;
};
/** `command.team.select` choices: a side, the observers, or the side the plugin's auto rule picks. */
export const TEAM_SELECT_CHOICES = ["ntf", "scp", "spectator", "auto"] as const;
export type TeamSelectChoice = (typeof TEAM_SELECT_CHOICES)[number];
/** Join a side, become an observer or let the plugin pick, as `.team <team>`; success closes an open team menu. */
export type TeamSelectCommand = {
  kind: "command.team.select";
  command_id: string;
  team: TeamSelectChoice;
};
/** Close the team menu session `session_id` (Cancel, Escape): a forced session refuses, a stale id is a no-op. */
export type TeamCloseCommand = {
  kind: "command.team.close";
  command_id: string;
  session_id: string;
};
export type ShopCommand = ShopPurchaseCommand | ShopRequestCommand | ShopFulfillCommand | ShopRefundCommand | ShopRefundAllCommand;
export type TeamCommand = TeamSelectCommand | TeamCloseCommand;

/** Asks for one catalog page; the page arrives as `replay.catalog` with this command's id. */
export type ReplayCatalogCommand = { kind: "command.replay.catalog"; command_id: string; query: ReplayCatalogQuery };
/** Starts loading a recording; the outcome arrives in `replay.state` (`demo` or `load_error`). */
export type ReplayLoadCommand = { kind: "command.replay.load"; command_id: string; match_id: string };
export type ReplayUnloadCommand = { kind: "command.replay.unload"; command_id: string };
export type ReplayControlAction =
  | { action: "play" | "pause" | "toggle" }
  /**
   * Pause, then move `frames` recorded ticks from the frame shown (negative = back; absent = 1 forward), clamped to the
   * first frame and the end. Non-zero, at most `REPLAY_MAX_STEP_FRAMES` either way.
   */
  | { action: "step"; frames?: number }
  | { action: "speed"; speed: number }
  /**
   * Exactly one of `position_ms` (absolute, clamped to the end; the frame shown during that millisecond, so a position
   * read from `replay.state` lands on the same frame) or `delta_ms` (relative to the server's position).
   */
  | { action: "seek"; position_ms: number }
  | { action: "seek"; delta_ms: number }
  | { action: "round"; round: number | "next" | "prev" };
export type ReplayControlCommand = { kind: "command.replay.control"; command_id: string } & ReplayControlAction;
/** Sets the sender's first-person target; `slot: null` = free camera. */
export type ReplayPovCommand = { kind: "command.replay.pov"; command_id: string; slot: number | null };
export type ReplayPinCommand = { kind: "command.replay.pin"; command_id: string; match_id: string; reason: string };
export type ReplayUnpinCommand = { kind: "command.replay.unpin"; command_id: string; match_id: string };
/** `command.replay.camera` `key_set_value` fields: a coordinate or angle of the key, or its time (`at_ms`). */
export const REPLAY_CAMERA_KEY_FIELDS = ["x", "y", "z", "yaw", "pitch", "at_ms"] as const;
export type ReplayCameraKeyField = (typeof REPLAY_CAMERA_KEY_FIELDS)[number];
/** An edit to one or more numbers of an existing orbit. */
export type ReplayCameraOrbitPatch = { radius?: number; period?: number; height?: number }
  & ({ radius: number } | { period: number } | { height: number });
/**
 * One camera edit (README "Replay camera", "Camera commands"). Every action but `create`, `path_display` and the
 * `script_*` ones names its `shot` and selects it for the sender; `index` addresses `keys` of the latest
 * `replay.camera` (0-based), or `script` for the script actions.
 */
export type ReplayCameraAction =
  /** `position`: the new shot's kind (default `path`); `name` defaults to the next free `camN`. */
  | { action: "create"; name?: string; position?: "path" | "follow" | "orbit" }
  | { action: "select" | "delete" | "view" | "preview" | "key_clear"; shot: string }
  /** Convert an existing shot to a path, keeping its identity and keyframes. */
  | { action: "set_path"; shot: string }
  | { action: "rename"; shot: string; name: string }
  | { action: "key_add"; shot: string; interp: ReplayCameraInterp; cut: boolean }
  | { action: "key_goto" | "key_set_here" | "key_set_now" | "key_copy" | "key_delete"; shot: string; index: number }
  | { action: "key_step"; shot: string; direction: "prev" | "next" }
  | { action: "key_set_interp"; shot: string; index: number; interp: ReplayCameraInterp }
  | { action: "key_set_cut"; shot: string; index: number; cut: boolean }
  | { action: "key_set_speed"; shot: string; index: number; speed: number | null }
  | { action: "key_set_value"; shot: string; index: number; field: ReplayCameraKeyField; value: number }
  /** Follow `slot`: with a `preset`, or with explicit offsets, or neither (keeps a follow's offsets, else `behind`). */
  | { action: "follow"; shot: string; slot: number; preset?: ReplayCameraPreset }
  | { action: "follow"; shot: string; slot: number; back: number; up: number; side: number }
  | { action: "throws"; shot: string; throws: true; throw_speed?: number }
  | { action: "throws"; shot: string; throws: false }
  /** Orbit a recorded player, or the sender's free-camera position (`"here"`); omitted numbers keep the shot's. */
  | { action: "orbit"; shot: string; center: number | "here"; radius?: number; period?: number; height?: number }
  /** Update orbit numbers, keeping the center, aim and phase origin. */
  | ({ action: "orbit_set"; shot: string } & ReplayCameraOrbitPatch)
  | { action: "aim"; shot: string; aim: "path" | "here" | "object" }
  | { action: "aim"; shot: string; aim: "slot"; slot: number }
  | { action: "aim"; shot: string; aim: "heading"; pitch?: number }
  | { action: "aim"; shot: string; aim: "view"; reverse: boolean }
  | { action: "path_display"; on: boolean }
  /** Script edits (no `shot`, the selection stays); `index` addresses `script` of the latest `replay.camera`. */
  | { action: "script_add"; target: ReplayCameraScriptTarget }
  | { action: "script_set_now" | "script_delete"; index: number }
  | { action: "script_set_time"; index: number; at_ms: number }
  | { action: "script_set_target"; index: number; target: ReplayCameraScriptTarget }
  /** Set (`preset`) or clear (`null`) the step's HUD preset; `replay-hud` plugins only. */
  | { action: "script_set_hud"; index: number; preset: ReplayHudPreset | null }
  | { action: "script_clear" | "script_preview" }
  | { action: "script_direct"; on: boolean };
export type ReplayCameraCommand = { kind: "command.replay.camera"; command_id: string } & ReplayCameraAction;
/** `command.replay.hud`: change the sender's replay HUD settings (README "Replay HUD settings"). */
export type ReplayHudAction =
  | { action: "preset"; preset: ReplayHudPreset }
  | { action: "component"; component: ReplayHudComponent; visible: boolean }
  | { action: "killfeed"; filter: ReplayHudKillfeedFilter }
  | { action: "crosshair"; on: boolean }
  | { action: "hitmarker"; on: boolean }
  | { action: "pov_hud"; mode: ReplayHudPovMode };
export type ReplayHudCommand = { kind: "command.replay.hud"; command_id: string } & ReplayHudAction;
export type ReplayCommand =
  | ReplayCatalogCommand
  | ReplayLoadCommand
  | ReplayUnloadCommand
  | ReplayControlCommand
  | ReplayPovCommand
  | ReplayPinCommand
  | ReplayUnpinCommand
  | ReplayCameraCommand
  | ReplayHudCommand;
export const REPLAY_COMMAND_KINDS = [
  "command.replay.catalog", "command.replay.load", "command.replay.unload", "command.replay.control",
  "command.replay.pov", "command.replay.pin", "command.replay.unpin", "command.replay.camera", "command.replay.hud",
] as const satisfies readonly ReplayCommand["kind"][];
export const isReplayCommandKind = (kind: string): kind is ReplayCommand["kind"] => (REPLAY_COMMAND_KINDS as readonly string[]).includes(kind);

export type SlgoCommand = ShopCommand | ChatSendCommand | TeamCommand | ReplayCommand;
export const COMMAND_KINDS = [
  "command.shop.purchase", "command.shop.request", "command.shop.fulfill", "command.shop.refund", "command.shop.refund_all",
  "command.chat.send", "command.team.select", "command.team.close",
  ...REPLAY_COMMAND_KINDS,
] as const satisfies readonly SlgoCommand["kind"][];

export type CommandResult = {
  command_id: string;
  command_kind: SlgoCommand["kind"];
  status: "accepted" | "rejected" | "duplicate" | "failed";
  reason?: string;
};

export type BaselineEvent = ProtocolEnvelope<{ baseline: true }, "sidecar.baseline">;
export type MatchSnapshotEvent = ProtocolEnvelope<MatchSnapshot, "match.snapshot"> & { sent_at: string };
export type MinimapInitEvent = ProtocolEnvelope<MinimapInit, "minimap.init"> & { round_id: string; sent_at: string };
export type MinimapPositionsEvent = ProtocolEnvelope<MinimapPositions, "minimap.positions"> & { round_id: string; sent_at: string };
export type HudMessagesEvent = ProtocolEnvelope<HudMessagesSnapshot, "hud.messages"> & { sent_at: string };
export type RoundResultEvent = ProtocolEnvelope<RoundResultSnapshot, "round.result"> & { sent_at: string };
export type HudStatusEvent = ProtocolEnvelope<HudStatusSnapshot, "hud.status">;
export type HudSpectatingEvent = ProtocolEnvelope<HudSpectatingSnapshot, "hud.spectating">;
export type TeamMenuEvent = ProtocolEnvelope<TeamMenuSnapshot, "team.menu">;
export type HudKillfeedEvent = ProtocolEnvelope<HudKillfeedSnapshot, "hud.killfeed"> & { sent_at: string };
export type ScoreboardSnapshotEvent = ProtocolEnvelope<ScoreboardSnapshot, "scoreboard.snapshot"> & { sent_at: string };
export type InstanceEndedEvent = ProtocolEnvelope<InstanceEnded, "instance.ended"> & { sent_at: string };
export type ReplayStateEvent = ProtocolEnvelope<ReplayState, "replay.state"> & { sent_at: string };
export type ReplayCatalogEvent = ProtocolEnvelope<ReplayCatalog, "replay.catalog">;
export type ReplayCameraEvent = ProtocolEnvelope<ReplayCamera, "replay.camera">;
export type ReplayHudEvent = ProtocolEnvelope<ReplayHudSettings, "replay.hud">;
export type HudHitmarkerEvent = ProtocolEnvelope<HudHitmarker, "hud.hitmarker">;

export type SlgoEvent =
  | BaselineEvent
  | MatchSnapshotEvent
  | MinimapInitEvent
  | MinimapPositionsEvent
  | HudMessagesEvent
  | RoundResultEvent
  | HudStatusEvent
  | HudSpectatingEvent
  | TeamMenuEvent
  | HudKillfeedEvent
  | ScoreboardSnapshotEvent
  | InstanceEndedEvent
  | ReplayStateEvent
  | ReplayCatalogEvent
  | ReplayCameraEvent
  | ReplayHudEvent
  | HudHitmarkerEvent
  | ProtocolEnvelope<ShopSnapshot, "shop.snapshot">
  | ProtocolEnvelope<ChatMessage, "chat.message">
  | ProtocolEnvelope<ChatNotice, "chat.notice">
  | ProtocolEnvelope<CommandResult, "command.result">;

export type ParseErrorCode =
  | "invalid-json"
  | "invalid-envelope"
  | "unsupported-protocol"
  | "unsupported-schema"
  | "unsupported-minimap-schema"
  | "unsupported-minimap-map"
  | "invalid-route"
  | "invalid-payload"
  | "unsupported-event-type"
  | "stale-sequence"
  | "wrong-instance"
  | "baseline-required"
  | "expired-route"
  | "unauthorized"
  | "not-in-game"
  | "rate-limited"
  | "invalid-update-manifest"
  | "invalid-career";

export type ParseError = { code: ParseErrorCode; message: string; eventId?: string };
export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: ParseError };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const isTeamId = (value: unknown): value is TeamId => value === "team-a" || value === "team-b";
const isRole = (value: unknown): value is Role => value === "ntf" || value === "scp";
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const ENVELOPE_KEYS = new Set([
  "protocol_version",
  "schema_version",
  "event_id",
  "server_id",
  "instance_id",
  "round_id",
  "sequence",
  "type",
  "sent_at",
  "payload",
]);

/** Longest server-sent image URL (`avatar_url`, `icon_url`) the client draws. */
export const MAX_ASSET_URL_LENGTH = 512;

// The WHATWG URL parser every runtime of this package has (browsers, Node, Bun); declared here
// because the package compiles against plain ES2022 without DOM or Node types.
type ParsedUrl = { readonly href: string; readonly protocol: string; readonly hostname: string; readonly username: string; readonly password: string };
declare const URL: new (input: string) => ParsedUrl;

const parseUrl = (value: string): ParsedUrl | null => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

/**
 * A server-sent image URL (`avatar_url`, `icon_url`) as the client may draw it: an https URL
 * without credentials, at most MAX_ASSET_URL_LENGTH characters, normalised by the URL parser (so
 * it is safe inside CSS `url("…")`). Anything else is null, which draws the bundled fallback; a
 * bad URL never invalidates the payload around it.
 */
export function toAssetUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_ASSET_URL_LENGTH) return null;
  const url = parseUrl(value);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.href.length > MAX_ASSET_URL_LENGTH) return null;
  return url.href;
}

/** Replaces `key` with its toAssetUrl value when present; absent stays absent. */
function withAssetUrl<T extends Record<string, unknown>>(value: T, key: string): T {
  return Object.prototype.hasOwnProperty.call(value, key) ? { ...value, [key]: toAssetUrl(value[key]) } : value;
}

function error(code: ParseErrorCode, message: string, eventId?: string): ParseResult<never> {
  return { ok: false, error: { code, message, eventId } };
}

export function parseEnvelope(raw: unknown): ParseResult<ProtocolEnvelope> {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return error("invalid-json", "Event payload is not valid JSON");
    }
  }
  if (!isRecord(value)) return error("invalid-envelope", "Envelope must be an object");
  if (Object.keys(value).some((key) => !ENVELOPE_KEYS.has(key))) return error("invalid-envelope", "Envelope contains unsupported fields");
  const eventId = value.event_id;
  if (value.protocol_version !== PROTOCOL_VERSION) return error("unsupported-protocol", "Unsupported protocol version", typeof eventId === "string" ? eventId : undefined);
  if (value.schema_version !== SUPPORTED_SCHEMA_VERSION) return error("unsupported-schema", "Unsupported schema version", typeof eventId === "string" ? eventId : undefined);
  if (!isNonEmptyString(eventId) || !isNonEmptyString(value.server_id) || !isNonEmptyString(value.instance_id) || !isNonEmptyString(value.type) || !isRecord(value.payload)) {
    return error("invalid-envelope", "Envelope identity, type, and payload are required", typeof eventId === "string" ? eventId : undefined);
  }
  if (!Number.isSafeInteger(value.sequence) || Number(value.sequence) < 0) return error("invalid-envelope", "Sequence must be a non-negative safe integer", eventId);
  if (value.round_id !== undefined && value.round_id !== null && !isNonEmptyString(value.round_id)) return error("invalid-envelope", "Round id must be a non-empty string or null", eventId);
  if (value.sent_at !== undefined && (!isNonEmptyString(value.sent_at) || !Number.isFinite(Date.parse(value.sent_at)))) return error("invalid-envelope", "Sent timestamp must be an ISO date-time", eventId);
  return { ok: true, value: value as unknown as ProtocolEnvelope };
}

/** First client frame on a sidecar WebSocket; everything after it is a SlgoCommand. */
export type SessionOpen = {
  protocol_version: typeof PROTOCOL_VERSION;
  schema_version: typeof SUPPORTED_SCHEMA_VERSION;
  type: "session.open";
  session_token: string;
  /** Minimap payload versions the client can render; the sidecar sends minimap events only if it shares one. */
  minimap_schema_versions: number[];
  /**
   * Ways this client can prove it runs on the game's PC when its address does not match the game
   * connection (`SESSION_PROOF_GAME_LOG`). Absent = none. Sidecars older than the field refuse it (4000).
   */
  proofs?: string[];
};

/** WebSocket close codes a sidecar uses to end or refuse a client session. */
export const SIDECAR_CLOSE_CODES = {
  /** First frame missing, late, not a valid session.open, or a frame was sent before the baseline. */
  invalidHandshake: 4000,
  /**
   * Session token invalid, expired or not for this sidecar; or the source address is not the player's game
   * connection and no game-log proof succeeded; or the game address changed.
   */
  unauthorized: 4001,
  /** protocol_version or schema_version is not supported. */
  unsupportedProtocol: 4002,
  /** The routed server instance is unknown or has ended; resolve a new route. An `instance.ended` event may precede it with the reason. */
  instanceUnavailable: 4003,
  /** The server's roster does not list the player: they left it, or are not on it yet. Resolve a new route once they join one. */
  notOnServer: 4004,
} as const;
export type SidecarCloseCode = (typeof SIDECAR_CLOSE_CODES)[keyof typeof SIDECAR_CLOSE_CODES];

const SESSION_OPEN_KEYS = new Set(["protocol_version", "schema_version", "type", "session_token", "minimap_schema_versions", "proofs"]);
const MAX_SESSION_PROOFS = 8;

export function parseSessionOpen(raw: unknown): ParseResult<SessionOpen> {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return error("invalid-json", "Session open is not valid JSON");
    }
  }
  if (!isRecord(value) || value.type !== "session.open") return error("invalid-envelope", "First frame must be session.open");
  if (Object.keys(value).some((key) => !SESSION_OPEN_KEYS.has(key))) return error("invalid-envelope", "Session open contains unsupported fields");
  if (value.protocol_version !== PROTOCOL_VERSION) return error("unsupported-protocol", "Unsupported protocol version");
  if (value.schema_version !== SUPPORTED_SCHEMA_VERSION) return error("unsupported-schema", "Unsupported schema version");
  if (!isNonEmptyString(value.session_token)) return error("invalid-envelope", "Session token is required");
  const versions = value.minimap_schema_versions;
  if (!Array.isArray(versions) || !versions.every((version) => Number.isInteger(version) && version >= 1) || new Set(versions).size !== versions.length) {
    return error("invalid-envelope", "Minimap schema versions must be unique positive integers");
  }
  const proofs = value.proofs;
  if (proofs !== undefined && (!Array.isArray(proofs) || proofs.length > MAX_SESSION_PROOFS || !proofs.every(isKebabName) || new Set(proofs).size !== proofs.length)) {
    return error("invalid-envelope", `Proofs must be at most ${MAX_SESSION_PROOFS} unique lowercase kebab-case names`);
  }
  return { ok: true, value: value as unknown as SessionOpen };
}

/** Proof method: the plugin prints a one-time challenge into the player's own game log (`Player.log`), which only their PC can read. */
export const SESSION_PROOF_GAME_LOG = "game-log";

/**
 * Sidecar frame before the baseline, at most once per connection, only to a client that offered the method:
 * the source address does not match the game connection, so the client must answer with `session.proof`
 * within `expires_in_ms`. The challenge line reaches the game log through the game connection.
 */
export type SessionChallenge = {
  protocol_version: typeof PROTOCOL_VERSION;
  schema_version: typeof SUPPORTED_SCHEMA_VERSION;
  type: "session.challenge";
  method: typeof SESSION_PROOF_GAME_LOG;
  challenge_id: string;
  expires_in_ms: number;
};

/** Client answer to `session.challenge`, sent once and before the baseline: the nonce found in the game log. */
export type SessionProof = { type: "session.proof"; challenge_id: string; response: string };

/** Challenge ids and nonces: base64url text, so they survive the game console and log unchanged. */
const PROOF_TOKEN = /^[A-Za-z0-9_-]{8,64}$/;
const SESSION_CHALLENGE_KEYS = new Set(["protocol_version", "schema_version", "type", "method", "challenge_id", "expires_in_ms"]);

export function parseSessionChallenge(raw: unknown): ParseResult<SessionChallenge> {
  const value = parseJsonFrame(raw);
  if (!isRecord(value) || value.type !== "session.challenge") return error("invalid-envelope", "Frame must be session.challenge");
  if (Object.keys(value).some((key) => !SESSION_CHALLENGE_KEYS.has(key))) return error("invalid-envelope", "session.challenge contains unsupported fields");
  if (value.protocol_version !== PROTOCOL_VERSION) return error("unsupported-protocol", "Unsupported protocol version");
  if (value.schema_version !== SUPPORTED_SCHEMA_VERSION) return error("unsupported-schema", "Unsupported schema version");
  if (value.method !== SESSION_PROOF_GAME_LOG) return error("invalid-payload", "Unsupported proof method");
  if (typeof value.challenge_id !== "string" || !PROOF_TOKEN.test(value.challenge_id)) return error("invalid-payload", "Challenge id must be base64url text");
  if (!Number.isSafeInteger(value.expires_in_ms) || Number(value.expires_in_ms) <= 0) return error("invalid-payload", "expires_in_ms must be a positive integer");
  return { ok: true, value: value as unknown as SessionChallenge };
}

export function parseSessionProof(raw: unknown): ParseResult<SessionProof> {
  const value = parseJsonFrame(raw);
  if (!isRecord(value) || value.type !== "session.proof") return error("invalid-envelope", "Frame must be session.proof");
  if (Object.keys(value).some((key) => key !== "type" && key !== "challenge_id" && key !== "response")) return error("invalid-envelope", "session.proof contains unsupported fields");
  if (typeof value.challenge_id !== "string" || !PROOF_TOKEN.test(value.challenge_id)) return error("invalid-payload", "Challenge id must be base64url text");
  if (typeof value.response !== "string" || !PROOF_TOKEN.test(value.response)) return error("invalid-payload", "Response must be base64url text");
  return { ok: true, value: value as unknown as SessionProof };
}

const GAME_LOG_PROOF_PREFIX = "SLGO-PROOF";
const GAME_LOG_PROOF_LINE = /SLGO-PROOF ([A-Za-z0-9_-]{8,64}) ([A-Za-z0-9_-]{8,64})/g;

/** The text the plugin prints to the player's game console; the game client writes it to `Player.log` as `[FROM SERVER] <text>`. */
export function formatGameLogProof(challengeId: string, nonce: string): string {
  return `${GAME_LOG_PROOF_PREFIX} ${challengeId} ${nonce}`;
}

/** The nonce of `challengeId` in game log text, or null. Other challenges' lines are skipped. */
export function findGameLogProof(text: string, challengeId: string): string | null {
  for (const match of text.matchAll(GAME_LOG_PROOF_LINE)) {
    if (match[1] === challengeId) return match[2]!;
  }
  return null;
}

function parseJsonFrame(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Client frame after the baseline: the features this SLUI connection currently
 * takes over from the plugin. Always the full list; `[]` = none.
 */
export type ClientFeatures = { type: "client.features"; features: string[] };
/** SLUI owns text chat for this player: the input hotkeys (Y global, U team) and the message feed. */
export const CLIENT_FEATURE_CHAT_INPUT = "chat-input";
/** SLUI owns the buy-menu hotkey (B) for this player. */
export const CLIENT_FEATURE_SHOP_MENU = "shop-menu";
/** SLUI owns the top HUD (score, round clock, team counts) for this player. */
export const CLIENT_FEATURE_TOP_HUD = "top-hud";
/** SLUI owns the bottom-centre message zone (all four `hud.messages` slots) for this player. */
export const CLIENT_FEATURE_HUD_MESSAGES = "hud-messages";
/** SLUI owns the round / match result panel (`round.result`) for this player. */
export const CLIENT_FEATURE_WIN_PANEL = "win-panel";
/** SLUI owns the balance display: the plugin hides its own balance hint for this player. */
export const CLIENT_FEATURE_HUD_MONEY = "hud-money";
/** SLUI draws the bottom HUD and wants `hud.status` (ammo, round kills) for this player. */
export const CLIENT_FEATURE_HUD_STATUS = "hud-status";
/** SLUI draws the spectator panel and wants `hud.spectating` (the watched player) for this player. */
export const CLIENT_FEATURE_HUD_SPECTATING = "hud-spectating";
/** SLUI draws the top-right killfeed: the plugin hides its own killfeed hint and publishes `hud.killfeed` for this player. */
export const CLIENT_FEATURE_HUD_KILLFEED = "hud-killfeed";
/**
 * Legacy (SLUI 0.12.x): SLUI draws the flash-assist icon, so the plugin writes `assisted_flash` in this player's
 * `hud.killfeed` entries. Ignored when `hud-killfeed-modifiers` is declared too; current SLUI declares only that.
 */
export const CLIENT_FEATURE_HUD_KILLFEED_FLASH_ASSIST = "hud-killfeed-flash-assist";
/**
 * SLUI draws the killfeed modifiers: the plugin writes `assist_kind` and `attacker_blind` in this player's
 * `hud.killfeed` entries (and no longer `assisted_flash`).
 */
export const CLIENT_FEATURE_HUD_KILLFEED_MODIFIERS = "hud-killfeed-modifiers";
/** SLUI draws the scoreboard: the plugin ignores its own scoreboard key and publishes `scoreboard.snapshot` for this player. */
export const CLIENT_FEATURE_SCOREBOARD = "scoreboard";
/** SLUI draws the team select menu: the plugin publishes its menu session as `team.menu` instead of drawing its Hint roster. */
export const CLIENT_FEATURE_TEAM_SELECT = "team-select";
/**
 * SLUI handles demo replay: `replay.state`, `replay.catalog`, `replay.camera`, the `command.replay.*` commands and the
 * omniscient `match.snapshot`. A replay server sends those only to clients declaring it.
 */
export const CLIENT_FEATURE_REPLAY = "replay";
/**
 * SLUI applies the replay HUD settings: `replay.hud`, `command.replay.hud`, `hud.hitmarker`, `hud.spectating`
 * `crosshair` and camera script step `hud`. A replay server sends those only to clients declaring it.
 */
export const CLIENT_FEATURE_REPLAY_HUD = "replay-hud";
export const MAX_CLIENT_FEATURES = 16;
const MAX_CLIENT_FEATURE_LENGTH = 64;
const CLIENT_FEATURE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isKebabName = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_CLIENT_FEATURE_LENGTH && CLIENT_FEATURE_NAME.test(value);

export function parseClientFeatures(raw: unknown): ParseResult<ClientFeatures> {
  if (!isRecord(raw) || raw.type !== "client.features") return error("invalid-payload", "Frame must be client.features");
  if (Object.keys(raw).some((key) => key !== "type" && key !== "features")) return error("invalid-payload", "client.features contains unsupported fields");
  const features = raw.features;
  if (!Array.isArray(features) || features.length > MAX_CLIENT_FEATURES) return error("invalid-payload", `Features must be an array of at most ${MAX_CLIENT_FEATURES}`);
  if (!features.every(isKebabName)) {
    return error("invalid-payload", "Features must be lowercase kebab-case names");
  }
  if (new Set(features).size !== features.length) return error("invalid-payload", "Features contain duplicates");
  return { ok: true, value: raw as ClientFeatures };
}

/** Wire form of an identity proof sent to the control plane (`POST /v0/route`). */
export type IdentityProofWire =
  | { kind: "local-steamid" }
  | { kind: "session-ticket"; ticket: string; app_id: number }
  | { kind: "openid"; claimed_id: string }
  | { kind: "device-signature"; device_id: string; signature: string };

export type RouteRequest = {
  protocol_version: typeof PROTOCOL_VERSION;
  type: "control.route.request";
  steam_id: string;
  proof: IdentityProofWire;
};

export type RouteRejectionReason = "invalid-request" | "unsupported-protocol" | "unauthorized" | "not-in-game" | "rate-limited";
export type RouteRejected = {
  protocol_version: typeof PROTOCOL_VERSION;
  type: "control.route.rejected";
  reason: RouteRejectionReason;
  message?: string;
};

const PROOF_FIELDS: Record<IdentityProofWire["kind"], readonly string[]> = {
  "local-steamid": [],
  "session-ticket": ["ticket", "app_id"],
  openid: ["claimed_id"],
  "device-signature": ["device_id", "signature"],
};

export function parseRouteRequest(raw: unknown): ParseResult<RouteRequest> {
  if (!isRecord(raw) || raw.type !== "control.route.request") return error("invalid-route", "Request is not a route request");
  if (raw.protocol_version !== PROTOCOL_VERSION) return error("unsupported-protocol", "Unsupported protocol version");
  if (Object.keys(raw).some((key) => !["protocol_version", "type", "steam_id", "proof"].includes(key))) return error("invalid-route", "Route request contains unsupported fields");
  if (typeof raw.steam_id !== "string" || !/^[0-9]{17}$/.test(raw.steam_id)) return error("invalid-route", "steam_id must be a SteamID64");
  const proof = raw.proof;
  if (!isRecord(proof) || typeof proof.kind !== "string" || !(proof.kind in PROOF_FIELDS)) return error("invalid-route", "Proof kind is invalid");
  const fields = PROOF_FIELDS[proof.kind as IdentityProofWire["kind"]];
  if (Object.keys(proof).some((key) => key !== "kind" && !fields.includes(key))) return error("invalid-route", "Proof contains unsupported fields");
  for (const field of fields) {
    const value = proof[field];
    const valid = field === "app_id" ? Number.isSafeInteger(value) && Number(value) > 0 : isNonEmptyString(value);
    if (!valid) return error("invalid-route", `Proof ${field} is invalid`);
  }
  return { ok: true, value: raw as unknown as RouteRequest };
}

export function parseRouteRejected(raw: unknown): ParseResult<RouteRejected> {
  if (!isRecord(raw) || raw.protocol_version !== PROTOCOL_VERSION || raw.type !== "control.route.rejected") return error("invalid-route", "Response is not a route rejection");
  if (!["invalid-request", "unsupported-protocol", "unauthorized", "not-in-game", "rate-limited"].includes(String(raw.reason))) return error("invalid-route", "Route rejection reason is invalid");
  if (raw.message !== undefined && typeof raw.message !== "string") return error("invalid-route", "Route rejection message is invalid");
  return { ok: true, value: raw as unknown as RouteRejected };
}

/** Control-plane endpoint serving the SLUI update manifest: `200` manifest, `204` none published. */
export const UPDATE_PATH = "/v0/update";
/** The only `platforms` key SLUI reads (tauri-plugin-updater's Windows x64 target). */
export const UPDATE_PLATFORM = "windows-x86_64";

/**
 * tauri-plugin-updater's static manifest plus `min_version`: a running SLUI below it must update
 * before connecting. `signature` is the content of the installer's minisign `.sig` file.
 */
export type UpdateManifest = {
  version: string;
  min_version?: string;
  notes?: string;
  pub_date?: string;
  platforms: Record<typeof UPDATE_PLATFORM, { url: string; signature: string }>;
};

const UPDATE_MANIFEST_KEYS = ["version", "min_version", "notes", "pub_date", "platforms"];
const RELEASE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Orders two release versions (`X.Y.Z`); `null` when either is not one. */
export function compareReleaseVersions(a: string, b: string): number | null {
  const left = RELEASE_VERSION.exec(a);
  const right = RELEASE_VERSION.exec(b);
  if (!left || !right) return null;
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(left[index]) - Number(right[index]);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

export function parseUpdateManifest(raw: unknown): ParseResult<UpdateManifest> {
  const invalid = (message: string) => error("invalid-update-manifest", message);
  if (!isRecord(raw)) return invalid("Update manifest is not an object");
  if (Object.keys(raw).some((key) => !UPDATE_MANIFEST_KEYS.includes(key))) return invalid("Update manifest contains unsupported fields");
  if (typeof raw.version !== "string" || !RELEASE_VERSION.test(raw.version)) return invalid("version must be X.Y.Z");
  if (raw.min_version !== undefined) {
    if (typeof raw.min_version !== "string" || !RELEASE_VERSION.test(raw.min_version)) return invalid("min_version must be X.Y.Z");
    if ((compareReleaseVersions(raw.min_version, raw.version) ?? 1) > 0) return invalid("min_version is above version");
  }
  if (raw.notes !== undefined && typeof raw.notes !== "string") return invalid("notes must be a string");
  if (raw.pub_date !== undefined && (typeof raw.pub_date !== "string" || Number.isNaN(Date.parse(raw.pub_date)))) return invalid("pub_date must be an RFC 3339 date");
  if (!isRecord(raw.platforms)) return invalid("platforms is missing");
  if (Object.keys(raw.platforms).some((key) => key !== UPDATE_PLATFORM)) return invalid("platforms contains unsupported targets");
  const target = raw.platforms[UPDATE_PLATFORM];
  if (!isRecord(target) || Object.keys(target).some((key) => key !== "url" && key !== "signature")) return invalid(`platforms.${UPDATE_PLATFORM} is invalid`);
  if (typeof target.url !== "string" || !/^https:\/\/[^/\s]+\/\S+$/.test(target.url)) return invalid("url must be an https URL");
  if (!isNonEmptyString(target.signature)) return invalid("signature is missing");
  return { ok: true, value: raw as unknown as UpdateManifest };
}

/**
 * Routes always name a TLS sidecar: `wss://` with a host and no credentials. The client sends the
 * session token there, so a plain `ws://` route is refused in every build; local builds reach the
 * plain dev sidecar only through their own build-time override (VITE_DEV_SIDECAR_ENDPOINT).
 */
function isSidecarEndpoint(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const url = parseUrl(value);
  return url !== null && url.protocol === "wss:" && url.hostname.length > 0 && !url.username && !url.password;
}

export function parseRoute(raw: unknown, now = Date.now()): ParseResult<ServerRoute> {
  if (!isRecord(raw) || raw.protocol_version !== PROTOCOL_VERSION || raw.type !== "control.route.resolved") return error("invalid-route", "Route is not a protocol v0 route");
  if (!isNonEmptyString(raw.steam_id) || !/^[0-9]{17}$/.test(raw.steam_id) || !isNonEmptyString(raw.server_id) || !isNonEmptyString(raw.instance_id) || !isNonEmptyString(raw.session_token) || !isSidecarEndpoint(raw.sidecar_endpoint)) return error("invalid-route", "Route fields are invalid");
  if (!isNonEmptyString(raw.expires_at)) return error("invalid-route", "Route expiry is required");
  const expiresAt = Date.parse(raw.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return error("expired-route", "Route has expired");
  const identityMode = raw.identity_mode;
  if (!IDENTITY_MODES.includes(String(identityMode))) return error("invalid-route", "Identity mode is invalid");
  return {
    ok: true,
    value: {
      protocolVersion: PROTOCOL_VERSION,
      identityMode: identityMode as IdentityMode,
      steamId: raw.steam_id,
      serverId: raw.server_id,
      instanceId: raw.instance_id,
      sidecarEndpoint: raw.sidecar_endpoint,
      sessionToken: raw.session_token,
      expiresAt: raw.expires_at,
    },
  };
}

/** Optional clock: absent or null means "not running"; otherwise a non-negative integer of milliseconds. */
const isOptionalRemainingMs = (value: unknown): boolean =>
  value === undefined || value === null || (Number.isInteger(value) && Number(value) >= 0);

/** Viewer-team-only numeric vitals: absent, null, or a finite non-negative number. */
const MATCH_PLAYER_VITAL_KEYS = ["health", "shield", "max_health", "max_shield", "aux_power", "max_aux_power"] as const;

function isMatchPlayerLoadout(value: unknown): value is MatchPlayerLoadout {
  return isRecord(value)
    && Number.isInteger(value.money) && Number(value.money) >= 0
    && (value.primary_item_id === null || isNonEmptyString(value.primary_item_id))
    && Array.isArray(value.utility_item_ids) && value.utility_item_ids.every(isNonEmptyString)
    && (value.armor === null || value.armor === "light" || value.armor === "combat" || value.armor === "heavy")
    && typeof value.has_commander_keycard === "boolean"
    && typeof value.has_generator_upgrade === "boolean";
}

export function parseMatchSnapshot(payload: unknown): ParseResult<MatchSnapshot> {
  if (!isRecord(payload) || (payload.viewer_team_id !== null && !isTeamId(payload.viewer_team_id)) || !["Idle", "WaitingForPlayers", "PreRoundWait", "BuyPhase", "ActionPhase", "RoundEnd", "MatchEnd"].includes(String(payload.state)) || !Number.isInteger(payload.round) || Number(payload.round) < 0 || !Number.isInteger(payload.max_rounds) || Number(payload.max_rounds) < 1 || !Number.isInteger(payload.phase_remaining_ms) || Number(payload.phase_remaining_ms) < 0 || typeof payload.phase_paused !== "boolean" || !Array.isArray(payload.teams) || payload.teams.length !== 2) return error("invalid-payload", "Match snapshot is invalid");
  if (!isOptionalRemainingMs(payload.generator_remaining_ms) || !isOptionalRemainingMs(payload.pause_remaining_ms)) return error("invalid-payload", "Match snapshot clocks are invalid");
  if (payload.omniscient !== undefined && typeof payload.omniscient !== "boolean") return error("invalid-payload", "Match snapshot omniscient flag is invalid");
  if (payload.mode_family !== undefined && !(MATCH_MODE_FAMILIES as readonly unknown[]).includes(payload.mode_family)) return error("invalid-payload", "Match snapshot mode family is invalid");
  if (payload.player_limit !== undefined && (!Number.isInteger(payload.player_limit) || Number(payload.player_limit) < MATCH_PLAYER_LIMIT_MIN || Number(payload.player_limit) > MATCH_PLAYER_LIMIT_MAX)) return error("invalid-payload", "Match snapshot player limit is invalid");
  const omniscient = payload.omniscient === true;
  if (omniscient && payload.viewer_team_id !== null) return error("invalid-payload", "An omniscient match snapshot has no viewer team");
  // An omniscient (demo replay) viewer may see both teams' vitals and loadouts; everyone else only their own team's.
  const seesTeam = (teamId: unknown) => omniscient || teamId === payload.viewer_team_id;
  const teams = payload.teams.map((team) => {
    if (!isRecord(team) || !isTeamId(team.team_id) || !isRole(team.role) || !isNonEmptyString(team.display_name) || !Number.isInteger(team.score) || Number(team.score) < 0 || !Array.isArray(team.players)) return null;
    const players = team.players.map((player) => {
      if (!isRecord(player) || !isNonEmptyString(player.player_id) || typeof player.display_name !== "string" || typeof player.is_online !== "boolean" || typeof player.is_alive !== "boolean") return null;
      const vitals = MATCH_PLAYER_VITAL_KEYS.filter((key) => Object.prototype.hasOwnProperty.call(player, key));
      if (vitals.length > 0 && !seesTeam(team.team_id)) return null;
      if (!vitals.every((key) => { const value = player[key]; return value === null || (isFiniteNumber(value) && value >= 0); })) return null;
      // Money and equipment follow the same viewer-team-only rule as the vitals.
      if (Object.prototype.hasOwnProperty.call(player, "loadout")) {
        if (!seesTeam(team.team_id)) return null;
        if (player.loadout !== null && !isMatchPlayerLoadout(player.loadout)) return null;
      }
      // Kills are public for both teams, unlike the viewer-only vitals.
      if (Object.prototype.hasOwnProperty.call(player, "kills")
        && (!Number.isInteger(player.kills) || Number(player.kills) < 0)) return null;
      return withAssetUrl(player, "avatar_url") as unknown as MatchPlayer;
    });
    return players.every(Boolean) ? { ...team, players } as unknown as MatchTeam : null;
  });
  if (!teams.every(Boolean)) return error("invalid-payload", "Match team is invalid");
  const validTeams = teams as [MatchTeam, MatchTeam];
  if (validTeams[0].team_id === validTeams[1].team_id || validTeams[0].role === validTeams[1].role) {
    return error("invalid-payload", "Match teams must have unique ids and roles");
  }
  return { ok: true, value: { ...payload, teams: validTeams } as unknown as MatchSnapshot };
}

export function parseMinimapInit(payload: unknown): ParseResult<MinimapInit> {
  if (!isRecord(payload)) return error("invalid-payload", "Minimap init must be an object");
  if (!isMinimapSchemaVersion(payload.minimap_schema_version)) return error("unsupported-minimap-schema", "Unsupported minimap payload version");
  if (!hasOnlyKeys(payload, MINIMAP_INIT_KEYS)) return error("invalid-payload", "Minimap init contains unsupported fields");
  if (payload.coordinate_system !== "unity-world-xz") return error("unsupported-minimap-map", "Unsupported minimap coordinates");
  if (!isNonEmptyString(payload.map_id) || !isFiniteNumber(payload.position_update_hz) || payload.position_update_hz <= 0 || payload.position_update_hz > 60) return error("invalid-payload", "Minimap init is invalid");
  const grid = payload.grid;
  if (!isRecord(grid) || !hasOnlyKeys(grid, MINIMAP_GRID_KEYS) || !isFiniteNumber(grid.x) || grid.x <= 0 || !isFiniteNumber(grid.z) || grid.z <= 0) return error("invalid-payload", "Minimap grid is invalid");
  if (!Array.isArray(payload.rooms) || payload.rooms.length === 0 || payload.rooms.length > MINIMAP_MAX_ROOMS) return error("invalid-payload", "Minimap rooms are invalid");
  const roomZones = new Map<string, unknown>();
  for (const room of payload.rooms as unknown[]) {
    if (!isRecord(room) || !hasOnlyKeys(room, MINIMAP_ROOM_KEYS) || !isRoomText(room.room_id) || !isRoomText(room.name) || !isRoomText(room.shape)
      || !isRoomText(room.prefab) || !isMinimapPose({ ...room, room_id: null })) return error("invalid-payload", "Minimap room is invalid");
    if (roomZones.has(room.room_id)) return error("invalid-payload", "Minimap room ids must be unique");
    roomZones.set(room.room_id, room.zone);
  }
  if (!Array.isArray(payload.bombsites) || payload.bombsites.length > MINIMAP_MAX_BOMBSITES) return error("invalid-payload", "Minimap bombsites are invalid");
  const labels = new Set<string>();
  for (const site of payload.bombsites as unknown[]) {
    if (!isRecord(site) || !hasOnlyKeys(site, MINIMAP_BOMBSITE_KEYS) || typeof site.label !== "string" || !/^[A-Z]$/.test(site.label) || !isMinimapPlace(site)) return error("invalid-payload", "Minimap bombsite is invalid");
    // Like a frame's poses, a bombsite room must be one of this init's rooms, in its zone.
    if (site.room_id !== null && roomZones.get(site.room_id as string) !== site.zone) return error("invalid-payload", "Minimap bombsite room is not a room of its zone");
    if (labels.has(site.label)) return error("invalid-payload", "Minimap bombsite labels must be unique");
    labels.add(site.label);
  }
  return { ok: true, value: payload as unknown as MinimapInit };
}

const MINIMAP_INIT_KEYS = new Set(["minimap_schema_version", "map_id", "coordinate_system", "grid", "position_update_hz", "rooms", "bombsites"]);
const MINIMAP_GRID_KEYS = new Set(["x", "z"]);
const MINIMAP_ROOM_KEYS = new Set(["room_id", "zone", "name", "shape", "prefab", "x", "y", "z", "yaw_degrees"]);
const MINIMAP_BOMBSITE_KEYS = new Set(["label", "x", "y", "z", "zone", "room_id"]);
const MINIMAP_FRAME_KEYS = new Set(["minimap_schema_version", "map_id", "visibility_revision", "viewer", "viewpoint", "scoreboard_visible", "positions", "commander_keycard"]);
const MINIMAP_VIEWER_KEYS = new Set(["player_id", "team_id", "is_alive"]);
const MINIMAP_POSE_KEYS = ["x", "y", "z", "yaw_degrees", "zone", "room_id"] as const;
const MINIMAP_VIEWPOINT_KEYS = new Set<string>(["player_id", ...MINIMAP_POSE_KEYS]);
const MINIMAP_POSITION_KEYS = new Set<string>(["player_id", "team_id", "role", "visibility", "status", "status_age_ms", "has_commander_keycard", ...MINIMAP_POSE_KEYS]);
const MINIMAP_SPEAKING_POSITION_KEYS = new Set<string>([...MINIMAP_POSITION_KEYS, "speaking"]);
const MINIMAP_KEYCARD_KEYS = new Set<string>(["x", "y", "z", "zone", "room_id", "team_id", "status", "status_age_ms", "state"]);

const isMinimapSchemaVersion = (value: unknown): value is MinimapSchemaVersion => (MINIMAP_SCHEMA_VERSIONS as readonly unknown[]).includes(value);

function isMarkerStatusAge(status: unknown, age: unknown): boolean {
  if (!Number.isSafeInteger(age) || Number(age) < 0) return false;
  if (status === "live") return age === 0;
  if (status === "last-known") return Number(age) < MINIMAP_LAST_KNOWN_MS;
  if (status === "dead") return Number(age) < MINIMAP_DEAD_MS;
  return false;
}
const hasOnlyKeys = (value: Record<string, unknown>, keys: ReadonlySet<string>) => Object.keys(value).every((key) => keys.has(key));

const isRoomText = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MINIMAP_MAX_ROOM_TEXT_LENGTH;

function isMinimapPlace(value: Record<string, unknown>): boolean {
  return isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.z)
    && (value.zone === "Entrance" || value.zone === "HeavyContainment")
    && (value.room_id === null || isNonEmptyString(value.room_id));
}

function isMinimapPose(value: Record<string, unknown>): boolean {
  return isMinimapPlace(value) && isFiniteNumber(value.yaw_degrees) && value.yaw_degrees >= 0 && value.yaw_degrees < 360;
}

export function parseMinimapPositions(payload: unknown): ParseResult<MinimapPositions> {
  if (!isRecord(payload)) return error("invalid-payload", "Minimap positions must be an object");
  if (!isMinimapSchemaVersion(payload.minimap_schema_version)) return error("unsupported-minimap-schema", "Unsupported minimap payload version");
  if (!hasOnlyKeys(payload, MINIMAP_FRAME_KEYS) || !isNonEmptyString(payload.map_id) || !Number.isSafeInteger(payload.visibility_revision) || Number(payload.visibility_revision) < 0 || typeof payload.scoreboard_visible !== "boolean" || !Array.isArray(payload.positions)) return error("invalid-payload", "Minimap positions are invalid");
  const viewer = payload.viewer;
  if (!isRecord(viewer) || !hasOnlyKeys(viewer, MINIMAP_VIEWER_KEYS) || !isNonEmptyString(viewer.player_id) || (viewer.team_id !== null && !isTeamId(viewer.team_id)) || typeof viewer.is_alive !== "boolean") return error("invalid-payload", "Minimap viewer is invalid");
  const viewerTeam = viewer.team_id;
  const ids = new Set<string>();
  const positions: MinimapPosition[] = [];
  const speakingVersion = payload.minimap_schema_version === MINIMAP_SPEAKING_SCHEMA_VERSION;
  const positionKeys = speakingVersion ? MINIMAP_SPEAKING_POSITION_KEYS : MINIMAP_POSITION_KEYS;
  for (const position of payload.positions) {
    if (!isRecord(position) || !hasOnlyKeys(position, positionKeys) || (speakingVersion && typeof position.speaking !== "boolean") || !isNonEmptyString(position.player_id) || !isTeamId(position.team_id) || !isRole(position.role) || typeof position.visibility !== "string" || !["self", "teammate", "spotted-by-self", "spotted-by-teammate", "observed"].includes(position.visibility) || typeof position.status !== "string" || !isMarkerStatusAge(position.status, position.status_age_ms) || typeof position.has_commander_keycard !== "boolean" || !isMinimapPose(position)) return error("invalid-payload", "Minimap positions contain an invalid marker");
    if (ids.has(position.player_id)) return error("invalid-payload", "Minimap player ids must be unique");
    ids.add(position.player_id);
    const isViewer = position.player_id === viewer.player_id;
    const isFriendly = position.team_id === viewer.team_id;
    if (viewerTeam === null && position.visibility !== "observed") return error("invalid-payload", "A viewer without a team can only receive observed markers");
    if (position.visibility === "observed") {
      // v7 demo replay: a team-less viewer may watch a match they played, so their own recorded player is an observed marker.
      const replayedSelf = isViewer && payload.minimap_schema_version === MINIMAP_FREE_VIEWPOINT_SCHEMA_VERSION && viewerTeam === null;
      if ((isViewer && !replayedSelf) || (viewerTeam !== null && isFriendly) || position.status === "last-known") return error("invalid-payload", "Minimap observed marker is invalid");
    } else if (position.visibility === "self") {
      if (!isViewer || !isFriendly || position.status === "last-known" || (position.status === "live") !== viewer.is_alive) return error("invalid-payload", "Minimap self does not match the viewer");
    } else if (position.visibility === "teammate") {
      if (isViewer || !isFriendly || position.status === "last-known") return error("invalid-payload", "Minimap teammate does not match the viewer team");
    } else if (isViewer || isFriendly || (position.visibility === "spotted-by-self" && !viewer.is_alive)) {
      return error("invalid-payload", "Minimap enemy visibility is invalid");
    }
    if (position.has_commander_keycard && position.status !== "live") return error("invalid-payload", "Only a live marker may carry the commander keycard");
    // CS2 draws a speaker only on a living teammate's icon (client.dll 0x180ec2150 / 0x180eb88f0).
    if (position.speaking === true && (position.visibility !== "teammate" || position.status !== "live")) return error("invalid-payload", "Only a live teammate may be speaking");
    positions.push(position as unknown as MinimapPosition);
  }
  const holders = positions.filter((position) => position.has_commander_keycard).length;
  if (holders > 1) return error("invalid-payload", "Only one player can carry the commander keycard");
  const keycard = payload.commander_keycard;
  if (keycard !== null && (!isRecord(keycard) || !hasOnlyKeys(keycard, MINIMAP_KEYCARD_KEYS) || !isMinimapPlace(keycard) || !isTeamId(keycard.team_id)
    || !["carried", "dropped", "planted"].includes(String(keycard.state)) || !Number.isSafeInteger(keycard.status_age_ms) || Number(keycard.status_age_ms) < 0
    || (keycard.status === "live" ? keycard.status_age_ms !== 0 || keycard.state === "carried"
      : keycard.status !== "last-known" || Number(keycard.status_age_ms) >= MINIMAP_KEYCARD_FADE_MS))) return error("invalid-payload", "Minimap commander keycard is invalid");
  if (keycard !== null && holders > 0) return error("invalid-payload", "The commander keycard cannot be both on a marker and a radar item");
  const viewpoint = payload.viewpoint;
  if (viewpoint !== null) {
    if (!isRecord(viewpoint) || !hasOnlyKeys(viewpoint, MINIMAP_VIEWPOINT_KEYS) || !(viewpoint.player_id === null || isNonEmptyString(viewpoint.player_id)) || !isMinimapPose(viewpoint)) return error("invalid-payload", "Minimap viewpoint is invalid");
    if (viewpoint.player_id === null) {
      // v7 free camera: only the omniscient demo replay viewer (no team, so every marker is observed) has one.
      if (payload.minimap_schema_version !== MINIMAP_FREE_VIEWPOINT_SCHEMA_VERSION || viewerTeam !== null) return error("invalid-payload", "A free-camera viewpoint needs v7 and a viewer without a team");
      return { ok: true, value: { ...payload, positions } as unknown as MinimapPositions };
    }
    const target = positions.find((position) => position.player_id === viewpoint.player_id);
    const allowed = viewer.is_alive ? ["self"] : ["teammate", "observed"];
    if (!target || target.status !== "live" || !allowed.includes(target.visibility) || !MINIMAP_POSE_KEYS.every((key) => target[key] === viewpoint[key])) return error("invalid-payload", "Minimap viewpoint must match a living authorized player pose");
  }
  return { ok: true, value: { ...payload, positions } as unknown as MinimapPositions };
}

export function parseShopSnapshot(payload: unknown): ParseResult<ShopSnapshot> {
  if (!isRecord(payload) || !Number.isInteger(payload.balance) || Number(payload.balance) < 0 || typeof payload.window_open !== "boolean" || !Array.isArray(payload.items)) return error("invalid-payload", "Shop snapshot is invalid");
  if (payload.next_round_min_money !== undefined && payload.next_round_min_money !== null && (!Number.isInteger(payload.next_round_min_money) || Number(payload.next_round_min_money) < 0)) return error("invalid-payload", "Shop minimum money is invalid");
  const categoriesRaw = payload.categories;
  if (categoriesRaw !== undefined && !Array.isArray(categoriesRaw)) return error("invalid-payload", "Shop categories are invalid");
  const categories = categoriesRaw?.map((category) => {
    if (!isRecord(category) || !isNonEmptyString(category.id) || !isNonEmptyString(category.label) || !Number.isInteger(category.order)) return null;
    return category as unknown as ShopCategory;
  });
  if (categories && !categories.every(Boolean)) return error("invalid-payload", "Shop categories contain an invalid entry");
  if (categories) {
    const ids = new Set<string>();
    for (const category of categories as ShopCategory[]) {
      if (ids.has(category.id)) return error("invalid-payload", "Shop category ids must be unique");
      ids.add(category.id);
    }
  }
  const items = payload.items.map((item) => {
    if (!isRecord(item) || !isNonEmptyString(item.item_id) || !isNonEmptyString(item.name) || !Number.isInteger(item.price) || Number(item.price) < 0 || (item.quantity !== null && (!Number.isInteger(item.quantity) || Number(item.quantity) < 0)) || typeof item.purchasable !== "boolean") return null;
    if (item.description !== undefined && typeof item.description !== "string") return null;
    if (item.unavailable_reason !== undefined && item.unavailable_reason !== null && typeof item.unavailable_reason !== "string") return null;
    if (item.category_id !== undefined && item.category_id !== null && !isNonEmptyString(item.category_id)) return null;
    if (item.owned_quantity !== undefined && item.owned_quantity !== null && (!Number.isInteger(item.owned_quantity) || Number(item.owned_quantity) < 0)) return null;
    if (item.owner_player_ids !== undefined && item.owner_player_ids !== null && (!Array.isArray(item.owner_player_ids) || !item.owner_player_ids.every(isNonEmptyString))) return null;
    if ((item.requestable !== undefined && typeof item.requestable !== "boolean") || (item.requested !== undefined && typeof item.requested !== "boolean")) return null;
    if (item.refundable !== undefined && typeof item.refundable !== "boolean") return null;
    return withAssetUrl(item, "icon_url") as unknown as ShopItem;
  });
  if (!items.every(Boolean)) return error("invalid-payload", "Shop snapshot contains an invalid item");
  const requests = payload.requests === undefined ? undefined : parseShopRequests(payload.requests);
  if (requests === null) return error("invalid-payload", "Shop requests are invalid");
  if (payload.has_refundable !== undefined && typeof payload.has_refundable !== "boolean") return error("invalid-payload", "Shop refund flag is invalid");
  return { ok: true, value: { balance: payload.balance as number, next_round_min_money: payload.next_round_min_money as number | null | undefined, window_open: payload.window_open, items: items as ShopItem[], ...(categories ? { categories: categories as ShopCategory[] } : {}), ...(requests ? { requests } : {}), ...(payload.has_refundable !== undefined ? { has_refundable: payload.has_refundable } : {}) } };
}

const SHOP_REQUEST_KEYS = new Set(["request_id", "requester_player_id", "requester_name", "item_id", "name", "description", "icon_url", "category_id", "price", "purchasable", "unavailable_reason"]);

/** A new structure, so unknown keys are refused; request ids are unique. Null when anything is invalid. */
function parseShopRequests(value: unknown): ShopRequest[] | null {
  if (!Array.isArray(value) || value.length > MAX_SHOP_REQUESTS) return null;
  const ids = new Set<string>();
  for (const request of value) {
    if (!isRecord(request) || !hasOnlyKeys(request, SHOP_REQUEST_KEYS)) return null;
    if (!isNonEmptyString(request.request_id) || request.request_id.length > MAX_SHOP_REQUEST_ID_LENGTH || ids.has(request.request_id)) return null;
    if (!isNonEmptyString(request.requester_player_id) || !isNonEmptyString(request.requester_name) || request.requester_name.length > MAX_SHOP_REQUESTER_NAME_LENGTH) return null;
    if (!isNonEmptyString(request.item_id) || !isNonEmptyString(request.name) || !Number.isSafeInteger(request.price) || Number(request.price) < 0 || typeof request.purchasable !== "boolean") return null;
    if (request.description !== undefined && typeof request.description !== "string") return null;
    if (request.category_id !== undefined && request.category_id !== null && !isNonEmptyString(request.category_id)) return null;
    if (request.unavailable_reason !== undefined && request.unavailable_reason !== null && typeof request.unavailable_reason !== "string") return null;
    ids.add(request.request_id);
  }
  return value.map((request) => withAssetUrl(request as Record<string, unknown>, "icon_url")) as unknown as ShopRequest[];
}

export function parseChatMessage(payload: unknown): ParseResult<ChatMessage> {
  if (!isRecord(payload) || !isNonEmptyString(payload.message_id) || !["global", "team", "spectator"].includes(String(payload.scope)) || !isNonEmptyString(payload.sender_id) || typeof payload.sender_name !== "string" || typeof payload.body !== "string" || !isNonEmptyString(payload.sent_at) || !Number.isFinite(Date.parse(payload.sent_at))) return error("invalid-payload", "Chat message is invalid");
  if (payload.team_id !== undefined && payload.team_id !== null && !isTeamId(payload.team_id)) return error("invalid-payload", "Chat team is invalid");
  if (payload.role !== undefined && payload.role !== null && !isRole(payload.role)) return error("invalid-payload", "Chat role is invalid");
  if (payload.command_id !== undefined && payload.command_id !== null && !isNonEmptyString(payload.command_id)) return error("invalid-payload", "Chat command id is invalid");
  return { ok: true, value: payload as unknown as ChatMessage };
}

const CHAT_NOTICE_TONES: readonly string[] = ["default", "money", "muted"];

export function parseChatNotice(payload: unknown): ParseResult<ChatNotice> {
  if (!isRecord(payload) || !isNonEmptyString(payload.notice_id) || !isNonEmptyString(payload.sent_at) || !Number.isFinite(Date.parse(payload.sent_at))) return error("invalid-payload", "Chat notice is invalid");
  const segments = payload.segments;
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > MAX_CHAT_NOTICE_SEGMENTS) return error("invalid-payload", `Chat notice needs 1-${MAX_CHAT_NOTICE_SEGMENTS} segments`);
  let length = 0;
  for (const segment of segments) {
    if (!isRecord(segment) || typeof segment.text !== "string" || segment.text.length === 0 || !CHAT_NOTICE_TONES.includes(String(segment.tone))) return error("invalid-payload", "Chat notice segment is invalid");
    length += segment.text.length;
  }
  if (length > MAX_CHAT_NOTICE_LENGTH) return error("invalid-payload", `Chat notice exceeds ${MAX_CHAT_NOTICE_LENGTH} characters`);
  return { ok: true, value: payload as unknown as ChatNotice };
}

const HUD_KEY = /^[A-Za-z0-9_]{1,96}$/;
const HUD_MESSAGES_KEYS = new Set(["progress", "alert", "hint_high", "hint_low"]);
const HUD_SLOT_KEYS = new Set(["message_id", "key", "text", "tone", "visible_remaining_ms", "countdown_remaining_ms"]);
const HUD_PROGRESS_SLOT_KEYS = new Set([...HUD_SLOT_KEYS, "progress"]);
const HUD_PROGRESS_KEYS = new Set(["remaining_ms", "total_ms"]);
const ROUND_RESULT_KEYS = new Set(["panel"]);
const ROUND_RESULT_PANEL_KEYS = new Set(["result_id", "winner_team", "is_match_end", "title", "subtitle_text", "mvp", "visible_remaining_ms"]);
const ROUND_RESULT_TITLE_KEYS = new Set(["text", "outcome"]);
const ROUND_RESULT_MVP_KEYS = new Set(["player_id", "display_name", "reason_text", "music_kit_name"]);

/** Plain HUD text: not blank, at most `MAX_HUD_TEXT_LENGTH` UTF-16 code units. */
const isHudText = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_HUD_TEXT_LENGTH;
/** An integer millisecond value in `0..MAX_HUD_REMAINING_MS`. */
const isHudMs = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= MAX_HUD_REMAINING_MS;

function isHudSlotMessage(value: unknown, withProgress: boolean): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, withProgress ? HUD_PROGRESS_SLOT_KEYS : HUD_SLOT_KEYS)) return false;
  if (!isNonEmptyString(value.message_id) || typeof value.key !== "string" || !HUD_KEY.test(value.key) || !isHudText(value.text)) return false;
  if (!(HUD_TONES as readonly unknown[]).includes(value.tone)) return false;
  if (value.visible_remaining_ms !== null && !isHudMs(value.visible_remaining_ms)) return false;
  // The countdown exists exactly when the text has a token to draw it into, of one kind only.
  const hasClock = value.text.includes(HUD_TIME_REMAINING_TOKEN);
  const hasSeconds = value.text.includes(HUD_SECONDS_REMAINING_TOKEN);
  if (hasClock && hasSeconds) return false;
  if (hasClock || hasSeconds ? !isHudMs(value.countdown_remaining_ms) : value.countdown_remaining_ms !== null) return false;
  if (!withProgress) return true;
  const progress = value.progress;
  return isRecord(progress) && hasOnlyKeys(progress, HUD_PROGRESS_KEYS)
    && isHudMs(progress.remaining_ms) && isHudMs(progress.total_ms)
    && progress.total_ms > 0 && progress.remaining_ms <= progress.total_ms;
}

/** `hud.messages` payload: all four slots present, each null or a strict message; only `progress` carries a progress bar. */
export function parseHudMessages(payload: unknown): ParseResult<HudMessagesSnapshot> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, HUD_MESSAGES_KEYS) || HUD_MESSAGES_KEYS.size !== Object.keys(payload).length) return error("invalid-payload", "HUD messages need exactly progress, alert, hint_high and hint_low");
  for (const slot of HUD_MESSAGES_KEYS) {
    const message = payload[slot];
    if (message !== null && !isHudSlotMessage(message, slot === "progress")) return error("invalid-payload", `HUD message ${slot} is invalid`);
  }
  return { ok: true, value: payload as unknown as HudMessagesSnapshot };
}

/** `round.result` payload: `{ panel: null }` or a strict panel whose outcome agrees with its winner. */
export function parseRoundResult(payload: unknown): ParseResult<RoundResultSnapshot> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, ROUND_RESULT_KEYS) || !Object.prototype.hasOwnProperty.call(payload, "panel")) return error("invalid-payload", "Round result needs exactly panel");
  const panel = payload.panel;
  if (panel === null) return { ok: true, value: { panel: null } };
  if (!isRecord(panel) || !hasOnlyKeys(panel, ROUND_RESULT_PANEL_KEYS) || !isNonEmptyString(panel.result_id) || typeof panel.is_match_end !== "boolean" || !isHudMs(panel.visible_remaining_ms)) return error("invalid-payload", "Round result panel is invalid");
  if (panel.winner_team !== null && !isRole(panel.winner_team)) return error("invalid-payload", "Round result winner is invalid");
  // SLGO rounds always have a winner; only a match can end in a draw.
  if (panel.winner_team === null && !panel.is_match_end) return error("invalid-payload", "Only a match end can be a draw");
  if (panel.subtitle_text !== null && !isHudText(panel.subtitle_text)) return error("invalid-payload", "Round result subtitle is invalid");
  const title = panel.title;
  if (!isRecord(title) || !hasOnlyKeys(title, ROUND_RESULT_TITLE_KEYS) || !isHudText(title.text) || !(ROUND_RESULT_OUTCOMES as readonly unknown[]).includes(title.outcome)) return error("invalid-payload", "Round result title is invalid");
  if ((title.outcome === "draw") !== (panel.winner_team === null)) return error("invalid-payload", "Round result outcome is draw exactly when there is no winner");
  const mvp = panel.mvp;
  if (mvp !== null && (!isRecord(mvp) || !hasOnlyKeys(mvp, ROUND_RESULT_MVP_KEYS) || !isNonEmptyString(mvp.player_id) || !isHudText(mvp.display_name) || !isHudText(mvp.reason_text)
    || (mvp.music_kit_name !== null && !isHudText(mvp.music_kit_name)))) return error("invalid-payload", "Round result MVP is invalid");
  return { ok: true, value: payload as unknown as RoundResultSnapshot };
}

const HUD_STATUS_KEYS = new Set(["ammo", "round_kills"]);
const HUD_AMMO_KEYS = new Set(["clip", "clip_max", "reserve", "reserve_icon"]);
const isHudAmmoCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= MAX_HUD_AMMO;

/** `ammo` of `hud.status` and `hud.spectating`: null, or every field present and in range. */
const isHudAmmoOrNull = (ammo: unknown): boolean => ammo === null || (isRecord(ammo) && hasOnlyKeys(ammo, HUD_AMMO_KEYS)
  && HUD_AMMO_KEYS.size === Object.keys(ammo).length && isHudAmmoCount(ammo.clip) && isHudAmmoCount(ammo.clip_max) && ammo.clip_max >= 1
  && isHudAmmoCount(ammo.reserve) && (HUD_RESERVE_ICONS as readonly unknown[]).includes(ammo.reserve_icon));
/** `round_kills` of `hud.status` and `hud.spectating`: a short list of known kinds. */
const isHudRoundKills = (kills: unknown): boolean =>
  Array.isArray(kills) && kills.length <= MAX_HUD_ROUND_KILLS && kills.every((kind) => (HUD_KILL_KINDS as readonly unknown[]).includes(kind));

/** `hud.status` payload: both fields present; ammo null or strict; kills a short list of known kinds. */
export function parseHudStatus(payload: unknown): ParseResult<HudStatusSnapshot> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, HUD_STATUS_KEYS) || HUD_STATUS_KEYS.size !== Object.keys(payload).length) return error("invalid-payload", "HUD status needs exactly ammo and round_kills");
  if (!isHudAmmoOrNull(payload.ammo)) return error("invalid-payload", "HUD status ammo is invalid");
  if (!isHudRoundKills(payload.round_kills)) return error("invalid-payload", "HUD status round kills are invalid");
  return { ok: true, value: payload as unknown as HudStatusSnapshot };
}

const HUD_SPECTATING_KEYS = new Set(["target"]);
const HUD_SPECTATING_TARGET_KEYS = new Set(["player_id", "money", "item_name", "ammo", "round_kills"]);
/** `crosshair` (replay servers only) is the one target key that may be absent. */
const HUD_SPECTATING_TARGET_OPTIONAL_KEYS = new Set([...HUD_SPECTATING_TARGET_KEYS, "crosshair"]);
const isHudSpectatingText = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_HUD_SPECTATING_TEXT_LENGTH;

/** `hud.spectating` payload: `target` null, or every field present (`crosshair` optional); ammo and kills as in `hud.status`. */
export function parseHudSpectating(payload: unknown): ParseResult<HudSpectatingSnapshot> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, HUD_SPECTATING_KEYS) || !("target" in payload)) return error("invalid-payload", "HUD spectating needs exactly target");
  const target = payload.target;
  if (target === null) return { ok: true, value: { target: null } };
  if (!isRecord(target) || !hasOnlyKeys(target, HUD_SPECTATING_TARGET_OPTIONAL_KEYS) || !hasAllKeys(target, HUD_SPECTATING_TARGET_KEYS)) return error("invalid-payload", "HUD spectating target fields are invalid");
  if (target.crosshair !== undefined && !(HUD_SPECTATING_CROSSHAIRS as readonly unknown[]).includes(target.crosshair)) return error("invalid-payload", "HUD spectating crosshair is invalid");
  if (!isHudSpectatingText(target.player_id)) return error("invalid-payload", "HUD spectating player id is invalid");
  if (!Number.isSafeInteger(target.money) || Number(target.money) < 0) return error("invalid-payload", "HUD spectating money is invalid");
  if (target.item_name !== null && !isHudSpectatingText(target.item_name)) return error("invalid-payload", "HUD spectating item name is invalid");
  if (!isHudAmmoOrNull(target.ammo)) return error("invalid-payload", "HUD spectating ammo is invalid");
  if (!isHudRoundKills(target.round_kills)) return error("invalid-payload", "HUD spectating round kills are invalid");
  return { ok: true, value: payload as unknown as HudSpectatingSnapshot };
}

const TEAM_MENU_KEYS = new Set(["menu"]);
const TEAM_MENU_SESSION_KEYS = new Set(["session_id", "forced"]);
const TEAM_MENU_SESSION_ID = new RegExp(`^[0-9]{1,${MAX_TEAM_MENU_SESSION_ID_LENGTH}}$`);
const isTeamMenuSessionId = (value: unknown): value is string => typeof value === "string" && TEAM_MENU_SESSION_ID.test(value);

/** `team.menu` payload: `menu` null, or exactly a decimal `session_id` and a boolean `forced`. */
export function parseTeamMenu(payload: unknown): ParseResult<TeamMenuSnapshot> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, TEAM_MENU_KEYS) || !("menu" in payload)) return error("invalid-payload", "Team menu needs exactly menu");
  const menu = payload.menu;
  if (menu === null) return { ok: true, value: { menu: null } };
  if (!isRecord(menu) || !hasOnlyKeys(menu, TEAM_MENU_SESSION_KEYS) || TEAM_MENU_SESSION_KEYS.size !== Object.keys(menu).length) return error("invalid-payload", "Team menu session fields are invalid");
  if (!isTeamMenuSessionId(menu.session_id)) return error("invalid-payload", "Team menu session id is invalid");
  if (typeof menu.forced !== "boolean") return error("invalid-payload", "Team menu forced flag is invalid");
  return { ok: true, value: { menu: { session_id: menu.session_id, forced: menu.forced } } };
}

const HUD_KILLFEED_KEYS = new Set(["entries"]);
const HUD_KILLFEED_ENTRY_KEYS = new Set(["entry_id", "suicide", "killer", "assister", "victim", "weapon", "headshot", "viewer", "visible_remaining_ms"]);
/** Optional entry keys: each written only to the clients declaring its feature, never as a default value. */
const HUD_KILLFEED_OPTIONAL_ENTRY_KEYS = new Set(["assist_kind", "assisted_flash", "attacker_blind"]);
const HUD_KILLFEED_PLAYER_KEYS = new Set(["player_id", "display_name", "team"]);
const STEAM_ID64 = /^[0-9]{17}$/;

const isKillfeedText = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_HUD_KILLFEED_NAME_LENGTH;

function isKillfeedPlayer(value: unknown): value is HudKillfeedPlayer {
  return isRecord(value) && hasOnlyKeys(value, HUD_KILLFEED_PLAYER_KEYS) && HUD_KILLFEED_PLAYER_KEYS.size === Object.keys(value).length
    && (value.player_id === null || (typeof value.player_id === "string" && STEAM_ID64.test(value.player_id)))
    && isKillfeedText(value.display_name)
    && (value.team === null || isRole(value.team));
}

function isKillfeedEntry(value: unknown): value is HudKillfeedEntry {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (!keys.every((key) => HUD_KILLFEED_ENTRY_KEYS.has(key) || HUD_KILLFEED_OPTIONAL_ENTRY_KEYS.has(key))) return false;
  if (keys.filter((key) => HUD_KILLFEED_ENTRY_KEYS.has(key)).length !== HUD_KILLFEED_ENTRY_KEYS.size) return false;
  const has = (key: string) => Object.prototype.hasOwnProperty.call(value, key);
  // An assist icon is an assist: never without an assister (so never on a suicide), and in one form only.
  const assistKind = has("assist_kind");
  const assistedFlash = has("assisted_flash");
  if (assistKind && assistedFlash) return false;
  if (assistKind && !(HUD_KILLFEED_ASSIST_KINDS as readonly unknown[]).includes(value.assist_kind)) return false;
  if (assistedFlash && value.assisted_flash !== true) return false;
  if ((assistKind || assistedFlash) && value.assister === null) return false;
  // A blind killer is written only as true and never on a suicide.
  if (has("attacker_blind") && (value.attacker_blind !== true || value.suicide !== false)) return false;
  if (!isKillfeedText(value.entry_id) || typeof value.suicide !== "boolean" || !isKillfeedPlayer(value.victim)) return false;
  if (value.killer !== null && !isKillfeedPlayer(value.killer)) return false;
  if (value.assister !== null && !isKillfeedPlayer(value.assister)) return false;
  if (!(HUD_KILLFEED_WEAPONS as readonly unknown[]).includes(value.weapon) || typeof value.headshot !== "boolean") return false;
  if (value.viewer !== null && !(HUD_KILLFEED_VIEWER_ROLES as readonly unknown[]).includes(value.viewer)) return false;
  if (!isHudMs(value.visible_remaining_ms) || value.visible_remaining_ms === 0) return false;
  if (value.suicide) {
    // The skull replaces the weapon; no assist, no headshot, and the only killer is the victim themself.
    if (value.assister !== null || value.headshot || value.weapon !== "other" || value.viewer === "killer") return false;
    const killer = value.killer as HudKillfeedPlayer | null;
    const victim = value.victim as HudKillfeedPlayer;
    return killer === null || (killer.player_id === victim.player_id && killer.display_name === victim.display_name && killer.team === victim.team);
  }
  if (value.killer === null) return false;
  // The killer, the assister and the victim are three different players.
  const ids = [value.killer, value.assister, value.victim]
    .map((player) => (player as HudKillfeedPlayer | null)?.player_id)
    .filter((id): id is string => typeof id === "string");
  return new Set(ids).size === ids.length;
}

/** `hud.killfeed` payload: at most `MAX_HUD_KILLFEED_ENTRIES` strict entries with unique ids, oldest first. */
export function parseHudKillfeed(payload: unknown): ParseResult<HudKillfeedSnapshot> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, HUD_KILLFEED_KEYS) || !Array.isArray(payload.entries)) return error("invalid-payload", "HUD killfeed needs exactly entries");
  const entries: unknown[] = payload.entries;
  if (entries.length > MAX_HUD_KILLFEED_ENTRIES) return error("invalid-payload", `HUD killfeed carries at most ${MAX_HUD_KILLFEED_ENTRIES} entries`);
  if (!entries.every(isKillfeedEntry)) return error("invalid-payload", "HUD killfeed entry is invalid");
  if (new Set(entries.map((entry) => (entry as HudKillfeedEntry).entry_id)).size !== entries.length) return error("invalid-payload", "HUD killfeed entry ids must be unique");
  return { ok: true, value: payload as unknown as HudKillfeedSnapshot };
}

const SCOREBOARD_KEYS = new Set(["mode_name", "mode_icon", "elapsed_ms", "max_rounds", "score_to_win", "halftime_after_round", "rounds", "loss_bonus", "players"]);
const SCOREBOARD_STATS_KEYS = new Set(["rounds_played", "kills", "deaths", "assists", "damage", "shots_fired", "shots_hit", "mvps", "utility_damage", "enemies_flashed"]);
const SCOREBOARD_PLAYER_KEYS = new Set(["player_id", "ping_ms", "is_bot", "ntf", "scp"]);
const SCOREBOARD_ROUND_KEYS = new Set(["round", "winner_team_id", "winner_role", "reason"]);
const SCOREBOARD_LOSS_BONUS_KEYS = new Set(["team-a", "team-b"]);
/** Highest ping a scoreboard shows (CS2 caps its column at three digits). */
const MAX_SCOREBOARD_PING_MS = 999;

const hasExactKeys = (value: Record<string, unknown>, keys: ReadonlySet<string>) => hasOnlyKeys(value, keys) && keys.size === Object.keys(value).length;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const isScoreboardText = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_SCOREBOARD_TEXT_LENGTH;

function isScoreboardSideStats(value: unknown): value is ScoreboardSideStats {
  if (!isRecord(value) || !hasExactKeys(value, SCOREBOARD_STATS_KEYS) || ![...SCOREBOARD_STATS_KEYS].every((key) => isCount(value[key]))) return false;
  const stats = value as unknown as ScoreboardSideStats;
  return stats.shots_hit <= stats.shots_fired && stats.utility_damage <= stats.damage;
}

function isScoreboardPlayer(value: unknown): value is ScoreboardPlayer {
  return isRecord(value) && hasExactKeys(value, SCOREBOARD_PLAYER_KEYS) && isScoreboardText(value.player_id)
    && (value.ping_ms === null || (isCount(value.ping_ms) && value.ping_ms <= MAX_SCOREBOARD_PING_MS))
    && typeof value.is_bot === "boolean" && isScoreboardSideStats(value.ntf) && isScoreboardSideStats(value.scp);
}

function isScoreboardRound(value: unknown, maxRounds: number): value is ScoreboardRound {
  return isRecord(value) && hasExactKeys(value, SCOREBOARD_ROUND_KEYS) && Number.isInteger(value.round)
    && Number(value.round) >= 1 && Number(value.round) <= maxRounds && isTeamId(value.winner_team_id) && isRole(value.winner_role)
    && (SCOREBOARD_ROUND_REASONS as readonly unknown[]).includes(value.reason);
}

/**
 * `scoreboard.snapshot` payload: strict stats per side (hits within shots, utility damage within damage),
 * round history in increasing round order within `max_rounds`, unique player ids.
 */
export function parseScoreboardSnapshot(payload: unknown): ParseResult<ScoreboardSnapshot> {
  if (!isRecord(payload) || !hasExactKeys(payload, SCOREBOARD_KEYS)) return error("invalid-payload", "Scoreboard needs exactly its nine fields");
  if (!isScoreboardText(payload.mode_name) || !(SCOREBOARD_MODE_ICONS as readonly unknown[]).includes(payload.mode_icon) || !isHudMs(payload.elapsed_ms)) return error("invalid-payload", "Scoreboard mode or time is invalid");
  const maxRounds = payload.max_rounds;
  if (!Number.isInteger(maxRounds) || Number(maxRounds) < 1 || Number(maxRounds) > MAX_SCOREBOARD_ROUNDS) return error("invalid-payload", "Scoreboard max rounds is invalid");
  const max = Number(maxRounds);
  if (!Number.isInteger(payload.score_to_win) || Number(payload.score_to_win) < 1 || Number(payload.score_to_win) > max) return error("invalid-payload", "Scoreboard score to win is invalid");
  const halftime = payload.halftime_after_round;
  if (halftime !== null && (!Number.isInteger(halftime) || Number(halftime) < 1 || Number(halftime) >= max)) return error("invalid-payload", "Scoreboard halftime is invalid");
  const rounds = payload.rounds;
  if (!Array.isArray(rounds) || !rounds.every((round) => isScoreboardRound(round, max))) return error("invalid-payload", "Scoreboard round is invalid");
  if (!rounds.every((round, index) => index === 0 || (round as ScoreboardRound).round > (rounds[index - 1] as ScoreboardRound).round)) return error("invalid-payload", "Scoreboard rounds must be in increasing order");
  const lossBonus = payload.loss_bonus;
  if (lossBonus !== null && (!isRecord(lossBonus) || !hasExactKeys(lossBonus, SCOREBOARD_LOSS_BONUS_KEYS)
    || !Object.values(lossBonus).every((level) => isCount(level) && level <= MAX_SCOREBOARD_LOSS_BONUS))) return error("invalid-payload", "Scoreboard loss bonus is invalid");
  const players = payload.players;
  if (!Array.isArray(players) || players.length > MAX_SCOREBOARD_PLAYERS || !players.every(isScoreboardPlayer)) return error("invalid-payload", "Scoreboard player is invalid");
  if (new Set(players.map((player) => (player as ScoreboardPlayer).player_id)).size !== players.length) return error("invalid-payload", "Scoreboard player ids must be unique");
  return { ok: true, value: payload as unknown as ScoreboardSnapshot };
}

export function parseInstanceEnded(payload: unknown): ParseResult<InstanceEnded> {
  if (!isRecord(payload) || Object.keys(payload).length !== 1 || !isNonEmptyString(payload.reason) || payload.reason.length > MAX_INSTANCE_END_REASON_LENGTH) {
    return error("invalid-payload", "Instance end needs exactly a reason of 1-64 characters");
  }
  return { ok: true, value: { reason: payload.reason } };
}

const REPLAY_STATE_KEYS = new Set(["demo", "loading", "load_error", "playback", "pov_slot"]);
const REPLAY_DEMO_KEYS = new Set(["match_id", "server_id", "profile_id", "started_at", "duration_ms", "is_test", "recording", "players", "timeline"]);
const REPLAY_PLAYER_KEYS = new Set(["slot", "player_id", "display_name"]);
const REPLAY_TIMELINE_KEYS = new Set(["warmup", "rounds", "kills", "generators", "pauses", "skips"]);
const REPLAY_ROUND_KEYS = new Set(["at_ms", "round", "phase"]);
const REPLAY_KILL_KEYS = new Set(["at_ms", "killer_slot", "victim_slot"]);
const REPLAY_GENERATOR_KEYS = new Set(["at_ms", "label", "state"]);
const REPLAY_RANGE_KEYS = new Set(["start_ms", "end_ms"]);
const REPLAY_PLAYBACK_KEYS = new Set(["playing", "speed", "position_ms"]);
const REPLAY_MATCH_REF_KEYS = new Set(["match_id"]);
const REPLAY_LOAD_ERROR_KEYS = new Set(["match_id", "reason"]);
const REPLAY_CATALOG_KEYS = new Set(["command_id", "query", "page", "page_count", "page_size", "total", "entries", "error"]);
const REPLAY_QUERY_KEYS = new Set(["page", "server_id", "player", "test", "pinned", "since", "until"]);
const REPLAY_ENTRY_KEYS = new Set(["match_id", "server_id", "profile_id", "started_at", "duration_ms", "score", "player_count", "recording", "is_test", "pinned", "readable"]);
const REPLAY_SCORE_KEYS = new Set(["team-a", "team-b"]);
const BOMBSITE_LABEL = /^[A-Z]$/;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

const isReplayText = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_REPLAY_TEXT_LENGTH;
const isReplayReason = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_REPLAY_REASON_LENGTH;
const isReplayMs = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const isReplaySlot = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= REPLAY_MAX_SLOT;
const isReplaySpeed = (value: unknown): value is number => isFiniteNumber(value) && value >= REPLAY_MIN_SPEED && value <= REPLAY_MAX_SPEED;
const isIsoInstant = (value: unknown): value is string => isNonEmptyString(value) && value.length <= MAX_REPLAY_TEXT_LENGTH && Number.isFinite(Date.parse(value));
const hasAllKeys = (value: Record<string, unknown>, keys: ReadonlySet<string>) => [...keys].every((key) => Object.prototype.hasOwnProperty.call(value, key));

/** At most `max` objects, each passing `item`, ordered by `at` (non-decreasing). */
function isTimedList(value: unknown, max: number, item: (entry: Record<string, unknown>) => boolean, at: (entry: Record<string, unknown>) => number): boolean {
  if (!Array.isArray(value) || value.length > max) return false;
  let previous = 0;
  for (const entry of value) {
    if (!isRecord(entry) || !item(entry) || at(entry) < previous) return false;
    previous = at(entry);
  }
  return true;
}

function isReplayDemo(value: unknown): value is ReplayDemo {
  if (!isRecord(value) || !hasOnlyKeys(value, REPLAY_DEMO_KEYS) || !hasAllKeys(value, REPLAY_DEMO_KEYS) || !isReplayText(value.match_id) || !isReplayText(value.server_id)
    || !(value.profile_id === null || isReplayText(value.profile_id)) || !isIsoInstant(value.started_at) || !isReplayMs(value.duration_ms)
    || typeof value.is_test !== "boolean" || typeof value.recording !== "boolean" || !Array.isArray(value.players) || value.players.length > MAX_REPLAY_PLAYERS) return false;
  const duration = value.duration_ms;
  const slots = new Set<number>();
  for (const player of value.players) {
    if (!isRecord(player) || !hasOnlyKeys(player, REPLAY_PLAYER_KEYS) || !isReplaySlot(player.slot) || !isReplayText(player.player_id) || !isReplayText(player.display_name) || slots.has(player.slot)) return false;
    slots.add(player.slot);
  }
  const timeline = value.timeline;
  if (!isRecord(timeline) || !hasOnlyKeys(timeline, REPLAY_TIMELINE_KEYS)) return false;
  const inRange = (ms: unknown): ms is number => isReplayMs(ms) && ms <= duration;
  // The warmup precedes every round: an open warmup (recording ended or loaded in it) has no rounds at all.
  const warmup = timeline.warmup;
  if (warmup !== null) {
    if (!isRecord(warmup) || !hasOnlyKeys(warmup, REPLAY_RANGE_KEYS) || !inRange(warmup.start_ms)
      || !(warmup.end_ms === null || (inRange(warmup.end_ms) && warmup.end_ms >= warmup.start_ms))) return false;
    const rounds = Array.isArray(timeline.rounds) ? timeline.rounds as unknown[] : [];
    const firstRound = rounds[0];
    if (warmup.end_ms === null ? rounds.length > 0 : isRecord(firstRound) && isReplayMs(firstRound.at_ms) && firstRound.at_ms < warmup.end_ms) return false;
  }
  const isSlotOf = (slot: unknown) => isReplaySlot(slot) && slots.has(slot);
  const atMs = (entry: Record<string, unknown>) => entry.at_ms as number;
  const startMs = (entry: Record<string, unknown>) => entry.start_ms as number;
  if (!isTimedList(timeline.rounds, MAX_REPLAY_ROUND_MARKS, (mark) => hasOnlyKeys(mark, REPLAY_ROUND_KEYS) && inRange(mark.at_ms)
    && Number.isSafeInteger(mark.round) && Number(mark.round) >= 1 && (REPLAY_ROUND_PHASES as readonly unknown[]).includes(mark.phase), atMs)) return false;
  if (!isTimedList(timeline.kills, MAX_REPLAY_KILL_MARKS, (mark) => hasOnlyKeys(mark, REPLAY_KILL_KEYS) && inRange(mark.at_ms)
    && (mark.killer_slot === null || isSlotOf(mark.killer_slot)) && isSlotOf(mark.victim_slot), atMs)) return false;
  if (!isTimedList(timeline.generators, MAX_REPLAY_GENERATOR_MARKS, (mark) => hasOnlyKeys(mark, REPLAY_GENERATOR_KEYS) && inRange(mark.at_ms)
    && (mark.label === null || (typeof mark.label === "string" && BOMBSITE_LABEL.test(mark.label))) && (REPLAY_GENERATOR_STATES as readonly unknown[]).includes(mark.state), atMs)) return false;
  if (!isTimedList(timeline.pauses, MAX_REPLAY_PAUSES, (pause) => hasOnlyKeys(pause, REPLAY_RANGE_KEYS) && inRange(pause.start_ms)
    && (pause.end_ms === null || (inRange(pause.end_ms) && pause.end_ms >= Number(pause.start_ms))), startMs)) return false;
  // Intro skips never overlap: each starts at or after the previous one's end.
  let skipEnd = 0;
  return isTimedList(timeline.skips, MAX_REPLAY_SKIPS, (skip) => {
    if (!hasOnlyKeys(skip, REPLAY_RANGE_KEYS) || !inRange(skip.start_ms) || !inRange(skip.end_ms) || skip.start_ms >= skip.end_ms || skip.start_ms < skipEnd) return false;
    skipEnd = skip.end_ms;
    return true;
  }, startMs);
}

export function parseReplayState(payload: unknown): ParseResult<ReplayState> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, REPLAY_STATE_KEYS) || !hasAllKeys(payload, REPLAY_STATE_KEYS)) return error("invalid-payload", "Replay state is invalid");
  const { demo, loading, load_error: loadError, playback, pov_slot: povSlot } = payload;
  if (!(loading === null || (isRecord(loading) && hasOnlyKeys(loading, REPLAY_MATCH_REF_KEYS) && isReplayText(loading.match_id)))) return error("invalid-payload", "Replay loading is invalid");
  if (!(loadError === null || (isRecord(loadError) && hasOnlyKeys(loadError, REPLAY_LOAD_ERROR_KEYS) && isReplayText(loadError.match_id) && isReplayReason(loadError.reason)))) return error("invalid-payload", "Replay load error is invalid");
  if (demo === null) {
    if (playback !== null || povSlot !== null) return error("invalid-payload", "Replay playback and point of view need a loaded demo");
    return { ok: true, value: payload as unknown as ReplayState };
  }
  if (!isReplayDemo(demo)) return error("invalid-payload", "Replay demo is invalid");
  if (!isRecord(playback) || !hasOnlyKeys(playback, REPLAY_PLAYBACK_KEYS) || typeof playback.playing !== "boolean" || !isReplaySpeed(playback.speed)
    || !isReplayMs(playback.position_ms) || playback.position_ms > demo.duration_ms) return error("invalid-payload", "Replay playback is invalid");
  // The server clock stops at the end, so nothing plays there.
  if (playback.playing && playback.position_ms >= demo.duration_ms) return error("invalid-payload", "Replay playback cannot play at the end");
  if (povSlot !== null && !(isReplaySlot(povSlot) && demo.players.some((player) => player.slot === povSlot))) return error("invalid-payload", "Replay point of view is not a recorded slot");
  return { ok: true, value: payload as unknown as ReplayState };
}

function isReplayCatalogQuery(value: unknown): value is ReplayCatalogQuery {
  return isRecord(value) && hasOnlyKeys(value, REPLAY_QUERY_KEYS) && Number.isSafeInteger(value.page) && Number(value.page) >= 1
    && (value.server_id === undefined || isReplayText(value.server_id))
    && (value.player === undefined || isReplayText(value.player))
    && (value.test === undefined || typeof value.test === "boolean")
    && (value.pinned === undefined || value.pinned === true)
    && (value.since === undefined || isIsoInstant(value.since))
    && (value.until === undefined || isIsoInstant(value.until));
}

function isReplayCatalogEntry(value: unknown): value is ReplayCatalogEntry {
  if (!isRecord(value) || !hasOnlyKeys(value, REPLAY_ENTRY_KEYS) || !hasAllKeys(value, REPLAY_ENTRY_KEYS)) return false;
  const score = value.score;
  return isReplayText(value.match_id) && isReplayText(value.server_id) && (value.profile_id === null || isReplayText(value.profile_id))
    && isIsoInstant(value.started_at) && (value.duration_ms === null || isReplayMs(value.duration_ms))
    && (score === null || (isRecord(score) && hasOnlyKeys(score, REPLAY_SCORE_KEYS) && isCount(score["team-a"]) && isCount(score["team-b"])))
    && (value.player_count === null || isCount(value.player_count))
    && typeof value.recording === "boolean" && typeof value.is_test === "boolean" && typeof value.pinned === "boolean" && typeof value.readable === "boolean";
}

export function parseReplayCatalog(payload: unknown): ParseResult<ReplayCatalog> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, REPLAY_CATALOG_KEYS) || !hasAllKeys(payload, REPLAY_CATALOG_KEYS) || !isNonEmptyString(payload.command_id) || !isReplayCatalogQuery(payload.query)) return error("invalid-payload", "Replay catalog is invalid");
  const { page, page_count: pageCount, page_size: pageSize, total, entries } = payload;
  if (!Number.isSafeInteger(pageCount) || Number(pageCount) < 1 || !Number.isSafeInteger(page) || Number(page) < 1 || Number(page) > Number(pageCount)
    || !Number.isSafeInteger(pageSize) || Number(pageSize) < 1 || Number(pageSize) > MAX_REPLAY_CATALOG_PAGE_SIZE || !isCount(total)
    || !Array.isArray(entries) || entries.length > Number(pageSize) || entries.length > total) return error("invalid-payload", "Replay catalog page is invalid");
  if (!(payload.error === null || isReplayReason(payload.error))) return error("invalid-payload", "Replay catalog error is invalid");
  if (payload.error !== null && entries.length > 0) return error("invalid-payload", "A failed replay catalog has no entries");
  const ids = new Set<string>();
  for (const entry of entries) {
    if (!isReplayCatalogEntry(entry) || ids.has(entry.match_id)) return error("invalid-payload", "Replay catalog entry is invalid");
    ids.add(entry.match_id);
  }
  return { ok: true, value: payload as unknown as ReplayCatalog };
}

/** Required fields of replay.camera; `script` and `directing` (added with the camera script) may be absent from older plugins. */
const REPLAY_CAMERA_REQUIRED_KEYS = new Set(["match_id", "loading", "tracks_loading", "save_failed", "path_display", "selected", "viewing", "shots"]);
const REPLAY_CAMERA_KEYS = new Set([...REPLAY_CAMERA_REQUIRED_KEYS, "script", "directing"]);
const REPLAY_CAMERA_STEP_KEYS = new Set(["at_ms", "target"]);
/** `hud` (`replay-hud` clients only) is the one step key that may be absent. */
const REPLAY_CAMERA_STEP_OPTIONAL_KEYS = new Set([...REPLAY_CAMERA_STEP_KEYS, "hud"]);
const isReplayHudPreset = (value: unknown): value is ReplayHudPreset => (REPLAY_HUD_PRESETS as readonly unknown[]).includes(value);
const REPLAY_CAMERA_SHOT_KEYS = new Set(["name", "position", "aim", "keys", "preview_path"]);
const REPLAY_CAMERA_FOLLOW_KEYS = new Set(["kind", "slot", "back", "up", "side", "tau", "preset", "throws", "throw_speed"]);
const REPLAY_CAMERA_ORBIT_KEYS = new Set(["kind", "center", "radius", "period", "height", "t0_ms", "tau"]);
const REPLAY_CAMERA_KEY_KEYS = new Set(["at_ms", "x", "y", "z", "yaw", "pitch", "interp", "cut", "speed"]);
const REPLAY_CAMERA_POINT_KEYS = new Set(["at_ms", "x", "y", "z"]);
const REPLAY_CAMERA_NAME = /^[A-Za-z0-9_-]+$/;

const inRange = (value: unknown, min: number, max: number): value is number => isFiniteNumber(value) && value >= min && value <= max;
const isCameraCoordinate = (value: unknown): value is number => inRange(value, -REPLAY_CAMERA_MAX_COORDINATE, REPLAY_CAMERA_MAX_COORDINATE);
const isCameraPitch = (value: unknown): value is number => inRange(value, -REPLAY_CAMERA_MAX_PITCH, REPLAY_CAMERA_MAX_PITCH);
const isCameraOffset = (value: unknown): value is number => inRange(value, -REPLAY_CAMERA_MAX_OFFSET, REPLAY_CAMERA_MAX_OFFSET);
const isCameraTau = (value: unknown): value is number => inRange(value, 0, REPLAY_CAMERA_MAX_TAU);
const isCameraInterp = (value: unknown): value is ReplayCameraInterp => (REPLAY_CAMERA_INTERPS as readonly unknown[]).includes(value);
/** A throw speed: 0 (unchanged) or a replay speed. */
const isThrowSpeed = (value: unknown): value is number => value === 0 || isReplaySpeed(value);
const isOrbitRadius = (value: unknown): value is number => inRange(value, REPLAY_CAMERA_MIN_ORBIT_RADIUS, REPLAY_CAMERA_MAX_ORBIT_RADIUS);
const isOrbitPeriod = (value: unknown): value is number =>
  isFiniteNumber(value) && Math.abs(value) >= REPLAY_CAMERA_MIN_ORBIT_PERIOD && Math.abs(value) <= REPLAY_CAMERA_MAX_ORBIT_PERIOD;

/** A shot name the plugin accepts (README "Replay camera"); uniqueness is checked against the other shots. */
export function isReplayCameraName(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= MAX_REPLAY_CAMERA_NAME_LENGTH && REPLAY_CAMERA_NAME.test(value)
    && !(REPLAY_CAMERA_RESERVED_NAMES as readonly string[]).includes(value.toLowerCase());
}

function isReplayCameraTarget(value: unknown): value is ReplayCameraTarget {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "slot": return hasOnlyKeys(value, new Set(["kind", "slot"])) && isReplaySlot(value.slot);
    case "object": return hasOnlyKeys(value, new Set(["kind", "object", "serial"])) && (value.object === "pickup" || value.object === "projectile")
      && Number.isInteger(value.serial) && Number(value.serial) >= 1 && Number(value.serial) <= REPLAY_CAMERA_MAX_SERIAL;
    case "point": return hasOnlyKeys(value, new Set(["kind", "x", "y", "z"])) && isCameraCoordinate(value.x) && isCameraCoordinate(value.y) && isCameraCoordinate(value.z);
    default: return false;
  }
}

function isReplayCameraPosition(value: unknown): value is ReplayCameraPosition {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "path": return hasOnlyKeys(value, new Set(["kind"]));
    case "follow":
    case "mount":
      return hasOnlyKeys(value, REPLAY_CAMERA_FOLLOW_KEYS) && hasAllKeys(value, REPLAY_CAMERA_FOLLOW_KEYS) && isReplaySlot(value.slot)
        && isCameraOffset(value.back) && isCameraOffset(value.up) && isCameraOffset(value.side) && isCameraTau(value.tau)
        && (value.preset === null || isReplayCameraName(value.preset)) && typeof value.throws === "boolean" && isThrowSpeed(value.throw_speed);
    case "orbit":
      return hasOnlyKeys(value, REPLAY_CAMERA_ORBIT_KEYS) && hasAllKeys(value, REPLAY_CAMERA_ORBIT_KEYS) && isReplayCameraTarget(value.center)
        && isOrbitRadius(value.radius) && isOrbitPeriod(value.period) && isCameraOffset(value.height) && isReplayMs(value.t0_ms) && isCameraTau(value.tau);
    default: return false;
  }
}

function isReplayCameraAim(value: unknown, position: ReplayCameraPosition): value is ReplayCameraAim {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    // Keyframe angles only on a keyframe track; the followed player's view only when the camera follows a player.
    case "path": return hasOnlyKeys(value, new Set(["kind"])) && position.kind === "path";
    case "look_at": return hasOnlyKeys(value, new Set(["kind", "target"])) && isReplayCameraTarget(value.target);
    case "target_heading": return hasOnlyKeys(value, new Set(["kind", "pitch"])) && isCameraPitch(value.pitch);
    case "target_view": return hasOnlyKeys(value, new Set(["kind", "reverse"])) && typeof value.reverse === "boolean" && (position.kind === "follow" || position.kind === "mount");
    default: return false;
  }
}

function isReplayCameraKey(value: Record<string, unknown>): boolean {
  return hasOnlyKeys(value, REPLAY_CAMERA_KEY_KEYS) && hasAllKeys(value, REPLAY_CAMERA_KEY_KEYS) && isReplayMs(value.at_ms)
    && isCameraCoordinate(value.x) && isCameraCoordinate(value.y) && isCameraCoordinate(value.z)
    && isFiniteNumber(value.yaw) && value.yaw >= 0 && value.yaw < 360 && isCameraPitch(value.pitch)
    && isCameraInterp(value.interp) && typeof value.cut === "boolean" && (value.speed === null || isReplaySpeed(value.speed));
}

function isReplayCameraShot(value: unknown): value is ReplayCameraShot {
  if (!isRecord(value) || !hasOnlyKeys(value, REPLAY_CAMERA_SHOT_KEYS) || !hasAllKeys(value, REPLAY_CAMERA_SHOT_KEYS) || !isReplayCameraName(value.name)) return false;
  if (!isReplayCameraPosition(value.position) || !isReplayCameraAim(value.aim, value.position)) return false;
  const atMs = (entry: Record<string, unknown>) => Number(entry.at_ms);
  return isTimedList(value.keys, MAX_REPLAY_CAMERA_KEYS, isReplayCameraKey, atMs)
    && isTimedList(value.preview_path, MAX_REPLAY_CAMERA_PATH_POINTS, (point) => hasOnlyKeys(point, REPLAY_CAMERA_POINT_KEYS) && hasAllKeys(point, REPLAY_CAMERA_POINT_KEYS)
      && isReplayMs(point.at_ms) && isCameraCoordinate(point.x) && isCameraCoordinate(point.y) && isCameraCoordinate(point.z), atMs);
}

/** A script target's own fields (`shot` names are checked against the shots by the caller). */
function isReplayCameraScriptTarget(value: unknown): value is ReplayCameraScriptTarget {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "shot": return hasOnlyKeys(value, new Set(["kind", "shot"])) && isReplayCameraName(value.shot);
    case "player": return hasOnlyKeys(value, new Set(["kind", "slot"])) && isReplaySlot(value.slot);
    case "free": return hasOnlyKeys(value, new Set(["kind"]));
    default: return false;
  }
}

/** The script: at most MAX_REPLAY_CAMERA_SCRIPT_STEPS, times strictly increasing, shot targets naming a shot exactly. */
function isReplayCameraScript(value: unknown, shots: readonly ReplayCameraShot[]): value is ReplayCameraScriptStep[] {
  if (!Array.isArray(value) || value.length > MAX_REPLAY_CAMERA_SCRIPT_STEPS) return false;
  let previous = -1;
  for (const step of value) {
    if (!isRecord(step) || !hasOnlyKeys(step, REPLAY_CAMERA_STEP_OPTIONAL_KEYS) || !hasAllKeys(step, REPLAY_CAMERA_STEP_KEYS) || !isReplayMs(step.at_ms)
      || step.at_ms <= previous || !isReplayCameraScriptTarget(step.target) || (step.hud !== undefined && !isReplayHudPreset(step.hud))) return false;
    const target = step.target;
    if (target.kind === "shot" && !shots.some((shot) => shot.name === target.shot)) return false;
    previous = step.at_ms;
  }
  return true;
}

export function parseReplayCamera(payload: unknown): ParseResult<ReplayCamera> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, REPLAY_CAMERA_KEYS) || !hasAllKeys(payload, REPLAY_CAMERA_REQUIRED_KEYS)) return error("invalid-payload", "Replay camera is invalid");
  const { match_id: matchId, shots, selected, viewing } = payload;
  if (!(matchId === null || isReplayText(matchId)) || typeof payload.loading !== "boolean" || typeof payload.tracks_loading !== "boolean"
    || typeof payload.save_failed !== "boolean" || typeof payload.path_display !== "boolean") return error("invalid-payload", "Replay camera status is invalid");
  if (!Array.isArray(shots) || shots.length > MAX_REPLAY_CAMERA_SHOTS) return error("invalid-payload", "Replay camera shots are invalid");
  const names = new Set<string>();
  for (const shot of shots) {
    if (!isReplayCameraShot(shot) || names.has(shot.name.toLowerCase())) return error("invalid-payload", "Replay camera shot is invalid");
    names.add(shot.name.toLowerCase());
  }
  if ((matchId === null || payload.loading) && shots.length > 0) return error("invalid-payload", "Replay camera shots need a loaded camera file");
  const isShotName = (name: unknown) => name === null || shots.some((shot: ReplayCameraShot) => shot.name === name);
  if (!isShotName(selected) || !isShotName(viewing)) return error("invalid-payload", "Replay camera selection is not a shot");
  const script = payload.script ?? [];
  const directing = payload.directing ?? false;
  if (!isReplayCameraScript(script, shots as ReplayCameraShot[]) || typeof directing !== "boolean") return error("invalid-payload", "Replay camera script is invalid");
  if ((matchId === null || payload.loading) && (script.length > 0 || directing)) return error("invalid-payload", "Replay camera script needs a loaded camera file");
  return { ok: true, value: { ...payload, script, directing } as unknown as ReplayCamera };
}

const REPLAY_SIMPLE_ACTIONS: readonly unknown[] = ["play", "pause", "toggle"];
const isReplayStepFrames = (value: unknown) =>
  Number.isSafeInteger(value) && value !== 0 && Math.abs(Number(value)) <= REPLAY_MAX_STEP_FRAMES;

function parseReplayCommand(command: Record<string, unknown>): ParseResult<ReplayCommand> {
  const fields = (...keys: string[]) => hasOnlyKeys(command, new Set(["kind", "command_id", ...keys]));
  const valid = (ok: boolean, what: string): ParseResult<ReplayCommand> =>
    ok ? { ok: true, value: command as unknown as ReplayCommand } : error("invalid-payload", `Replay ${what} command is invalid`);
  switch (command.kind) {
    case "command.replay.catalog": return valid(fields("query") && isReplayCatalogQuery(command.query), "catalog");
    case "command.replay.load": return valid(fields("match_id") && isReplayText(command.match_id), "load");
    case "command.replay.unload": return valid(fields(), "unload");
    case "command.replay.control": {
      const { action } = command;
      if (REPLAY_SIMPLE_ACTIONS.includes(action)) return valid(fields("action"), "control");
      if (action === "step") return valid(fields("action") || (fields("action", "frames") && isReplayStepFrames(command.frames)), "control");
      if (action === "speed") return valid(fields("action", "speed") && isReplaySpeed(command.speed), "control");
      if (action === "seek") {
        const absolute = fields("action", "position_ms") && isReplayMs(command.position_ms);
        const relative = fields("action", "delta_ms") && Number.isSafeInteger(command.delta_ms) && command.delta_ms !== 0;
        return valid(absolute || relative, "control");
      }
      if (action === "round") {
        const { round } = command;
        return valid(fields("action", "round") && (round === "next" || round === "prev" || (Number.isSafeInteger(round) && Number(round) >= 1)), "control");
      }
      return valid(false, "control");
    }
    case "command.replay.pov": return valid(fields("slot") && (command.slot === null || isReplaySlot(command.slot)), "pov");
    case "command.replay.pin":
      return valid(fields("match_id", "reason") && isReplayText(command.match_id) && isNonEmptyString(command.reason)
        && command.reason.length <= MAX_REPLAY_PIN_REASON_LENGTH && !CONTROL_CHARACTER.test(command.reason), "pin");
    case "command.replay.unpin": return valid(fields("match_id") && isReplayText(command.match_id), "unpin");
    case "command.replay.camera": return valid(isReplayCameraAction(command), "camera");
    case "command.replay.hud": return valid(isReplayHudAction(command), "hud");
    default: return error("invalid-payload", "Command kind is unsupported");
  }
}

/** The fields of one `command.replay.hud` action; `kind` and `command_id` are checked by the caller. */
function isReplayHudAction(command: Record<string, unknown>): boolean {
  const fields = (key: string) => hasOnlyKeys(command, new Set(["kind", "command_id", "action", key])) && key in command;
  const among = (values: readonly unknown[], value: unknown) => values.includes(value);
  switch (command.action) {
    case "preset": return fields("preset") && isReplayHudPreset(command.preset);
    case "component":
      return hasOnlyKeys(command, new Set(["kind", "command_id", "action", "component", "visible"]))
        && among(REPLAY_HUD_COMPONENTS, command.component) && typeof command.visible === "boolean";
    case "killfeed": return fields("filter") && among(REPLAY_HUD_KILLFEED_FILTERS, command.filter);
    case "crosshair":
    case "hitmarker": return fields("on") && typeof command.on === "boolean";
    case "pov_hud": return fields("mode") && among(REPLAY_HUD_POV_MODES, command.mode);
    default: return false;
  }
}

const REPLAY_HUD_KEYS = new Set(["hidden", "killfeed", "crosshair", "hitmarker", "pov_hud"]);

/** `replay.hud` payload: every field present, `hidden` unique known components. */
export function parseReplayHud(payload: unknown): ParseResult<ReplayHudSettings> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, REPLAY_HUD_KEYS) || !hasAllKeys(payload, REPLAY_HUD_KEYS)) return error("invalid-payload", "Replay HUD settings need exactly hidden, killfeed, crosshair, hitmarker and pov_hud");
  const { hidden } = payload;
  if (!Array.isArray(hidden) || hidden.length > REPLAY_HUD_COMPONENTS.length || new Set(hidden).size !== hidden.length
    || !hidden.every((component) => (REPLAY_HUD_COMPONENTS as readonly unknown[]).includes(component))) return error("invalid-payload", "Replay HUD hidden components are invalid");
  if (!(REPLAY_HUD_KILLFEED_FILTERS as readonly unknown[]).includes(payload.killfeed) || typeof payload.crosshair !== "boolean"
    || typeof payload.hitmarker !== "boolean" || !(REPLAY_HUD_POV_MODES as readonly unknown[]).includes(payload.pov_hud)) return error("invalid-payload", "Replay HUD settings are invalid");
  return { ok: true, value: payload as unknown as ReplayHudSettings };
}

const HUD_HITMARKER_KEYS = new Set(["kind", "size"]);

/** `hud.hitmarker` payload: a known kind and 0 < size <= 2.55. */
export function parseHudHitmarker(payload: unknown): ParseResult<HudHitmarker> {
  if (!isRecord(payload) || !hasOnlyKeys(payload, HUD_HITMARKER_KEYS) || !hasAllKeys(payload, HUD_HITMARKER_KEYS)) return error("invalid-payload", "HUD hitmarker needs exactly kind and size");
  if (!(HUD_HITMARKER_KINDS as readonly unknown[]).includes(payload.kind)) return error("invalid-payload", "HUD hitmarker kind is invalid");
  const { size } = payload;
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0 || size > MAX_HUD_HITMARKER_SIZE) return error("invalid-payload", "HUD hitmarker size is invalid");
  return { ok: true, value: payload as unknown as HudHitmarker };
}

const REPLAY_CAMERA_SHOT_ACTIONS: readonly unknown[] = ["select", "delete", "view", "preview", "key_clear", "set_path"];
const REPLAY_CAMERA_INDEX_ACTIONS: readonly unknown[] = ["key_goto", "key_set_here", "key_set_now", "key_copy", "key_delete"];

/** The fields of one `command.replay.camera` action (README "Camera commands"); `kind` and `command_id` are checked by the caller. */
function isReplayCameraAction(command: Record<string, unknown>): boolean {
  const { action } = command;
  const fields = (...keys: string[]) => hasOnlyKeys(command, new Set(["kind", "command_id", "action", ...keys]));
  /** Allowed fields, then the shot and index every key action names. */
  const shotFields = (...keys: string[]) => fields("shot", ...keys) && isReplayCameraName(command.shot);
  const indexFields = (...keys: string[]) => shotFields("index", ...keys) && Number.isInteger(command.index) && Number(command.index) >= 0 && Number(command.index) < MAX_REPLAY_CAMERA_KEYS;
  /** Allowed fields, then the script step `index` every step action names. */
  const stepFields = (...keys: string[]) => fields("index", ...keys) && Number.isInteger(command.index) && Number(command.index) >= 0
    && Number(command.index) < MAX_REPLAY_CAMERA_SCRIPT_STEPS;
  const optional = (key: string, ok: (value: unknown) => boolean) => command[key] === undefined || ok(command[key]);
  if (REPLAY_CAMERA_SHOT_ACTIONS.includes(action)) return shotFields();
  if (REPLAY_CAMERA_INDEX_ACTIONS.includes(action)) return indexFields();
  switch (action) {
    case "create":
      return fields("name", "position") && optional("name", isReplayCameraName) && optional("position", (kind) => kind === "path" || kind === "follow" || kind === "orbit");
    case "rename": return shotFields("name") && isReplayCameraName(command.name);
    case "key_add": return shotFields("interp", "cut") && isCameraInterp(command.interp) && typeof command.cut === "boolean";
    case "key_step": return shotFields("direction") && (command.direction === "prev" || command.direction === "next");
    case "key_set_interp": return indexFields("interp") && isCameraInterp(command.interp);
    case "key_set_cut": return indexFields("cut") && typeof command.cut === "boolean";
    case "key_set_speed": return indexFields("speed") && (command.speed === null || isReplaySpeed(command.speed));
    case "key_set_value": {
      const { field, value } = command;
      if (!indexFields("field", "value")) return false;
      if (field === "x" || field === "y" || field === "z") return isCameraCoordinate(value);
      if (field === "yaw") return inRange(value, -720, 720);
      if (field === "pitch") return isCameraPitch(value);
      return field === "at_ms" && isReplayMs(value);
    }
    case "follow": {
      if (!isReplaySlot(command.slot)) return false;
      if (command.back !== undefined || command.up !== undefined || command.side !== undefined) {
        return shotFields("slot", "back", "up", "side") && isCameraOffset(command.back) && isCameraOffset(command.up) && isCameraOffset(command.side);
      }
      return shotFields("slot", "preset") && optional("preset", (preset) => (REPLAY_CAMERA_PRESETS as readonly unknown[]).includes(preset));
    }
    case "throws":
      if (command.throws === false) return shotFields("throws");
      return command.throws === true && shotFields("throws", "throw_speed") && optional("throw_speed", isThrowSpeed);
    case "orbit":
    case "orbit_set": {
      const numbers = ["radius", "period", "height"];
      if (action === "orbit") {
        if (!shotFields("center", ...numbers) || !(command.center === "here" || isReplaySlot(command.center))) return false;
      } else if (!shotFields(...numbers) || !numbers.some((key) => command[key] !== undefined)) {
        return false;
      }
      return optional("radius", isOrbitRadius) && optional("period", isOrbitPeriod) && optional("height", isCameraOffset);
    }
    case "aim":
      switch (command.aim) {
        case "path":
        case "here":
        case "object": return shotFields("aim");
        case "slot": return shotFields("aim", "slot") && isReplaySlot(command.slot);
        case "heading": return shotFields("aim", "pitch") && optional("pitch", isCameraPitch);
        case "view": return shotFields("aim", "reverse") && typeof command.reverse === "boolean";
        default: return false;
      }
    case "path_display": return fields("on") && typeof command.on === "boolean";
    case "script_add": return fields("target") && isReplayCameraScriptTarget(command.target);
    case "script_set_now":
    case "script_delete": return stepFields();
    case "script_set_time": return stepFields("at_ms") && isReplayMs(command.at_ms);
    case "script_set_target": return stepFields("target") && isReplayCameraScriptTarget(command.target);
    case "script_set_hud": return stepFields("preset") && (command.preset === null || isReplayHudPreset(command.preset));
    case "script_clear":
    case "script_preview": return fields();
    case "script_direct": return fields("on") && typeof command.on === "boolean";
    default: return false;
  }
}

export function parseCommandResult(payload: unknown): ParseResult<CommandResult> {
  if (!isRecord(payload) || !isNonEmptyString(payload.command_id) || !(COMMAND_KINDS as readonly string[]).includes(String(payload.command_kind)) || !["accepted", "rejected", "duplicate", "failed"].includes(String(payload.status))) return error("invalid-payload", "Command result is invalid");
  if (payload.reason !== undefined && typeof payload.reason !== "string") return error("invalid-payload", "Command result reason is invalid");
  return { ok: true, value: payload as unknown as CommandResult };
}

export function parseCommand(command: unknown): ParseResult<SlgoCommand> {
  if (!isRecord(command) || !isNonEmptyString(command.command_id)) return error("invalid-payload", "Command id is required");
  if (command.kind === "command.shop.purchase") {
    if (!isNonEmptyString(command.item_id) || !Number.isInteger(command.quantity) || Number(command.quantity) < 1) return error("invalid-payload", "Purchase command is invalid");
    return { ok: true, value: command as ShopPurchaseCommand };
  }
  if (command.kind === "command.shop.request") {
    if (!isNonEmptyString(command.item_id)) return error("invalid-payload", "Request command is invalid");
    return { ok: true, value: command as ShopRequestCommand };
  }
  if (command.kind === "command.shop.fulfill") {
    if (!isNonEmptyString(command.request_id) || command.request_id.length > MAX_SHOP_REQUEST_ID_LENGTH) return error("invalid-payload", "Fulfil command is invalid");
    return { ok: true, value: command as ShopFulfillCommand };
  }
  if (command.kind === "command.shop.refund") {
    if (!isNonEmptyString(command.item_id)) return error("invalid-payload", "Refund command is invalid");
    return { ok: true, value: command as ShopRefundCommand };
  }
  if (command.kind === "command.shop.refund_all") return { ok: true, value: command as ShopRefundAllCommand };
  if (command.kind === "command.team.select") {
    if (!(TEAM_SELECT_CHOICES as readonly unknown[]).includes(command.team)) return error("invalid-payload", "Team select command is invalid");
    return { ok: true, value: command as TeamSelectCommand };
  }
  if (command.kind === "command.team.close") {
    if (!isTeamMenuSessionId(command.session_id)) return error("invalid-payload", "Team close command is invalid");
    return { ok: true, value: command as TeamCloseCommand };
  }
  if (command.kind === "command.chat.send") {
    if (!["global", "team", "spectator"].includes(String(command.scope)) || !isNonEmptyString(command.body)) return error("invalid-payload", "Chat command is invalid");
    return { ok: true, value: command as ChatSendCommand };
  }
  if (typeof command.kind === "string" && isReplayCommandKind(command.kind)) return parseReplayCommand(command);
  return error("invalid-payload", "Command kind is unsupported");
}

export function parseEvent(raw: unknown): ParseResult<SlgoEvent> {
  const envelopeResult = parseEnvelope(raw);
  if (!envelopeResult.ok) return envelopeResult;
  const envelope = envelopeResult.value;
  let payloadResult: ParseResult<unknown>;
  switch (envelope.type) {
    case "sidecar.baseline":
      payloadResult = isRecord(envelope.payload) && Object.keys(envelope.payload).length === 1 && envelope.payload.baseline === true ? { ok: true, value: { baseline: true } } : error("invalid-payload", "Baseline payload is invalid", envelope.event_id);
      break;
    case "match.snapshot":
      if (envelope.sent_at === undefined) return error("invalid-payload", "Match snapshot timestamp is required", envelope.event_id);
      payloadResult = parseMatchSnapshot(envelope.payload);
      break;
    case "minimap.init":
    case "minimap.positions":
      if (!isNonEmptyString(envelope.round_id) || envelope.sent_at === undefined) return error("invalid-envelope", "Minimap round and timestamp are required", envelope.event_id);
      payloadResult = envelope.type === "minimap.init" ? parseMinimapInit(envelope.payload) : parseMinimapPositions(envelope.payload);
      break;
    case "shop.snapshot": payloadResult = parseShopSnapshot(envelope.payload); break;
    case "chat.message": payloadResult = parseChatMessage(envelope.payload); break;
    case "chat.notice": payloadResult = parseChatNotice(envelope.payload); break;
    case "hud.messages":
    case "round.result":
      // Remaining times are counted from sent_at, so the frame needs one.
      if (envelope.sent_at === undefined) return error("invalid-envelope", "HUD message and round result timestamps are required", envelope.event_id);
      payloadResult = envelope.type === "hud.messages" ? parseHudMessages(envelope.payload) : parseRoundResult(envelope.payload);
      break;
    case "hud.status": payloadResult = parseHudStatus(envelope.payload); break;
    case "hud.spectating": payloadResult = parseHudSpectating(envelope.payload); break;
    case "team.menu": payloadResult = parseTeamMenu(envelope.payload); break;
    case "hud.killfeed":
      // Remaining times are counted from sent_at, as for hud.messages.
      if (envelope.sent_at === undefined) return error("invalid-envelope", "HUD killfeed timestamp is required", envelope.event_id);
      payloadResult = parseHudKillfeed(envelope.payload);
      break;
    case "scoreboard.snapshot":
      // The elapsed match time is counted from sent_at.
      if (envelope.sent_at === undefined) return error("invalid-envelope", "Scoreboard timestamp is required", envelope.event_id);
      payloadResult = parseScoreboardSnapshot(envelope.payload);
      break;
    case "instance.ended":
      if (envelope.sent_at === undefined) return error("invalid-envelope", "Instance end timestamp is required", envelope.event_id);
      payloadResult = parseInstanceEnded(envelope.payload);
      break;
    case "command.result": payloadResult = parseCommandResult(envelope.payload); break;
    case "replay.state":
      // The playback position is counted from sent_at, as for hud.messages.
      if (envelope.sent_at === undefined) return error("invalid-envelope", "Replay state timestamp is required", envelope.event_id);
      payloadResult = parseReplayState(envelope.payload);
      break;
    case "replay.catalog": payloadResult = parseReplayCatalog(envelope.payload); break;
    case "replay.camera": payloadResult = parseReplayCamera(envelope.payload); break;
    case "replay.hud": payloadResult = parseReplayHud(envelope.payload); break;
    case "hud.hitmarker": payloadResult = parseHudHitmarker(envelope.payload); break;
    // Newer sidecars may add event types; clients skip them instead of desynchronising.
    default: return error("unsupported-event-type", `Unsupported event type: ${envelope.type}`, envelope.event_id);
  }
  if (!payloadResult.ok) return payloadResult;
  return { ok: true, value: { ...envelope, payload: payloadResult.value } as SlgoEvent };
}

/**
 * Whether a client may open a player-scoped sidecar session with this route.
 * The sidecar is the authority: it admits a `local-steamid` session only through
 * IP binding (see README "Security boundary"). The other modes are reserved for
 * stronger proofs. An unknown mode is refused.
 */
export function canOpenPlayerScopedStream(route: Pick<ServerRoute, "identityMode">): boolean {
  return IDENTITY_MODES.includes(route.identityMode);
}

export class EventSequenceGuard {
  private serverId: string | null = null;
  private instanceId: string | null = null;
  private sequence = -1;
  private baselineAccepted = false;

  reset() {
    this.serverId = null;
    this.instanceId = null;
    this.sequence = -1;
    this.baselineAccepted = false;
  }

  get acceptedSequence() { return this.sequence; }
  get currentInstanceId() { return this.instanceId; }
  get requiresBaseline() { return !this.baselineAccepted; }

  requireBaseline() { this.baselineAccepted = false; }

  accept(event: ProtocolEnvelope): ParseResult<ProtocolEnvelope> {
    if (this.serverId === null) {
      this.serverId = event.server_id;
      this.instanceId = event.instance_id;
    }
    if (event.server_id !== this.serverId || event.instance_id !== this.instanceId) {
      if (event.type !== "sidecar.baseline") return error("baseline-required", "A new instance requires a baseline event", event.event_id);
      this.serverId = event.server_id;
      this.instanceId = event.instance_id;
      this.sequence = -1;
      this.baselineAccepted = false;
    }
    if (event.sequence <= this.sequence) return error("stale-sequence", "Event sequence is older than the accepted sequence", event.event_id);
    if (!this.baselineAccepted && event.type !== "sidecar.baseline") return error("baseline-required", "Incremental events require a baseline", event.event_id);
    this.sequence = event.sequence;
    if (event.type === "sidecar.baseline") this.baselineAccepted = true;
    return { ok: true, value: event };
  }
}

export * from "./career.ts";
