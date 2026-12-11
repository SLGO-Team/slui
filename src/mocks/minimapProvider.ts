import type { ChatSendCommand, MinimapInit, ReplayCommand, Role, ServerRoute, SlgoCommand, SlgoEvent, SteamIdentity, TeamCommand } from "../contracts/index.ts";
import { MockSidecarConnection } from "../platform/connection.ts";
import { MAX_CHAT_LENGTH, chatLength } from "../features/chat/model.ts";
import { createMinimapFrame, createMockMinimapInit, defaultMinimapPreviewOptions, mockMinimapInit, type MinimapPreviewOptions } from "./minimapFixtures.ts";
import { createHudSceneFrame, hudSceneLoopMs, type HudScene, type HudSceneSelf } from "./hudScenes.ts";
import type { MockReplayServer } from "./replayMock.ts";
import { isReplayCommandKind } from "../contracts/index.ts";

/** The debug team select scene's plugin side: a forced (first-join) session, and a side whose join it refuses. */
export type MockTeamMenuOptions = Readonly<{ forced: boolean; reject: Role | null }>;

export class RealtimeMockProvider extends MockSidecarConnection {
  private readonly initialEvents: SlgoEvent[];
  private readonly viewerTeam: "team-a" | "team-b";
  private previewOptions = { ...defaultMinimapPreviewOptions };
  private mapInit = { ...mockMinimapInit };
  /** Index into `MOCK_MINIMAP_LAYOUTS` of the current map. */
  private layout = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private streamRoute: ServerRoute | null = null;
  private sequence = 0;
  private frame = 0;
  private revision = 1;
  private generation = 1;
  private attempt = 0;
  private lastChatAtMs = -Infinity;
  private chatIds = 0;
  private hudScene: HudScene = "none";
  private hudSceneRun = 0;
  private hudSceneStartedAtMs = 0;
  /** Debug captures: the scene stays at this moment (ms after its start) instead of playing. */
  private hudSceneAtMs: number | null = null;
  private lastHudPayloads: Partial<Record<"hud.messages" | "round.result" | "hud.status" | "hud.spectating" | "hud.killfeed" | "scoreboard.snapshot", string>> = {};
  /** hud.status / hud.spectating change with every shot, so they are checked far more often than the 1 s scene re-sync. */
  private statusTimer: ReturnType<typeof setInterval> | undefined;
  /** The debug team select scene: the mock plugin keeps a menu session open (null = none, like the real plugin idle). */
  private teamMenu: MockTeamMenuOptions | null = null;
  private teamMenuSession = 0;
  private teamMenuTimer: ReturnType<typeof setTimeout> | undefined;

  /** `?replay=`: the stream is a demo replay server's (replay.state first, omniscient HUD, no shop or team menu). */
  private readonly replay: MockReplayServer | null;

  constructor(events: SlgoEvent[], viewerTeam: "team-a" | "team-b", replay: MockReplayServer | null = null) {
    super();
    this.initialEvents = events;
    this.viewerTeam = viewerTeam;
    this.replay = replay;
  }

  override async connect(route: ServerRoute, identity: SteamIdentity) {
    const attempt = ++this.attempt;
    this.stopStream();
    await super.connect(route, identity);
    if (attempt !== this.attempt) return;
    this.streamRoute = route;
    this.sequence = 0;
    this.frame = 0;
    this.revision = 1;
    const replay = this.replay;
    for (const event of this.initialEvents) {
      // A replay server: replay.state right after the baseline, then its omniscient snapshot; no shop.
      if (replay && event.type === "sidecar.baseline") {
        this.emit(event.type, event.payload);
        replay.publish((type, payload) => this.emit(type, payload));
        continue;
      }
      if (replay && (event.type === "match.snapshot" || event.type === "shop.snapshot")) continue;
      if (event.type === "minimap.init") this.emit("minimap.init", this.mapInit);
      else if (event.type === "minimap.positions") this.publishFrame(false);
      // The scripted scene replaces the fixtures' empty board and panel.
      else if (event.type === "hud.messages") this.restartHudScene();
      else if (event.type !== "round.result") this.emit(event.type, event.payload);
    }
    if (!replay) this.openTeamMenu();
    this.timer = setInterval(() => {
      this.frame += 1;
      if (!this.previewOptions.paused) this.publishFrame();
      // Other traffic continues while positions pause, exercising independent freshness.
      if (replay) {
        const hit = replay.hitmarker();
        if (hit) this.emit("hud.hitmarker", hit);
      }
      if (this.frame % this.mapInit.position_update_hz === 0) {
        if (replay) {
          // The plugin republishes replay.state at least every 5 s while playing.
          if (replay.playing() && this.frame % (this.mapInit.position_update_hz * 5) === 0) replay.publish((type, payload) => this.emit(type, payload));
          else {
            const snapshot = replay.matchSnapshot();
            if (snapshot) this.emit("match.snapshot", snapshot);
            // The first-person target's hud.spectating goes out whenever it changed (its kills, ammo).
            const spectating = JSON.stringify(replay.spectating());
            if (this.lastHudPayloads["hud.spectating"] !== spectating) {
              this.lastHudPayloads["hud.spectating"] = spectating;
              this.emit("hud.spectating", JSON.parse(spectating));
            }
          }
        } else {
          const hud = this.initialEvents.find((event) => event.type === "match.snapshot");
          if (hud) this.emit(hud.type, hud.payload);
        }
        this.tickHudScene();
      }
    }, 1000 / this.mapInit.position_update_hz);
    // A replay viewer has no hud.status of their own (the plugin sends hud.spectating of the first-person target).
    if (!replay) this.statusTimer = setInterval(() => this.publishHudStatus(), 25);
  }

  override async disconnect() {
    this.attempt += 1;
    this.stopStream();
    await super.disconnect();
  }

  configureMinimap(options: Partial<MinimapPreviewOptions>) {
    const next = { ...this.previewOptions, ...options };
    const frameChanged = (["zone", "life", "scoreboard", "paused", "motion", "enemies", "spectate", "viewer", "dynamicTargets", "lastKnown", "deaths", "keycard", "speaking"] as const)
      .some((key) => next[key] !== this.previewOptions[key]);
    if (next.life !== this.previewOptions.life || next.enemies !== this.previewOptions.enemies
      || next.lastKnown !== this.previewOptions.lastKnown || next.deaths !== this.previewOptions.deaths
      || next.keycard !== this.previewOptions.keycard || next.viewer !== this.previewOptions.viewer) this.revision += 1;
    const bombsitesChanged = next.bombsites !== this.previewOptions.bombsites;
    this.previewOptions = next;
    // Bombsites are static init data: changing them is a new map generation, like the plugin's next round.
    if (bombsitesChanged) {
      if (this.streamRoute) this.rebuildMinimap(this.layout);
      else this.mapInit = createMockMinimapInit(this.layout, this.mapInit.map_id, next.bombsites);
    }
    if (frameChanged && !next.paused) this.publishFrame();
  }

  rebuildMinimap(layout = this.layout === 0 ? 1 : 0) {
    this.generation += 1;
    this.layout = layout;
    this.mapInit = createMockMinimapInit(layout, `map-demo-${this.generation}`, this.previewOptions.bombsites);
    this.revision = 1;
    this.emit("minimap.init", this.mapInit);
    this.publishFrame(false);
    if (this.previewOptions.scoreboard && !this.previewOptions.paused) this.publishFrame();
  }

  invalidateMinimap(kind: "invalid" | "incompatible") {
    this.previewOptions = { ...this.previewOptions, paused: true };
    if (kind === "incompatible") this.emit("minimap.init", { ...this.mapInit, minimap_schema_version: 999 });
    else {
      const payload = this.currentFrame();
      if (payload) this.emit("minimap.positions", { ...payload, all_players: [] });
    }
  }

  getMinimapInit(): MinimapInit { return this.mapInit; }

  /** Plays a scripted hud.messages / round.result scene from its start, or pins it at `atMs` (debug harness). */
  configureHudScene(scene: HudScene, atMs: number | null = null) {
    if (scene === this.hudScene && atMs === this.hudSceneAtMs) return;
    this.hudScene = scene;
    this.hudSceneAtMs = atMs;
    this.restartHudScene();
  }

  private viewerRole(): Role {
    const hud = this.initialEvents.find((event) => event.type === "match.snapshot");
    const team = hud?.type === "match.snapshot" ? hud.payload.teams.find((candidate) => candidate.team_id === this.viewerTeam) : undefined;
    return team?.role ?? "ntf";
  }

  private restartHudScene() {
    this.hudSceneRun += 1;
    this.hudSceneStartedAtMs = Date.now();
    this.lastHudPayloads = {};
    this.publishHudScene();
  }

  /** Once a second, like the plugin's time-only re-sync; a finished scene starts over. */
  private tickHudScene() {
    if (this.hudSceneAtMs !== null) {
      // A pinned moment is re-sent unchanged, so its remaining times never run out on the client.
      this.lastHudPayloads = {};
      this.publishHudScene();
      return;
    }
    const loopMs = hudSceneLoopMs(this.hudScene, this.viewerRole());
    if (loopMs !== null && Date.now() - this.hudSceneStartedAtMs >= loopMs) this.restartHudScene();
    else this.publishHudScene();
  }

  /** Local player overrides of the playing scene (balance, life) for the debug HUD's match.snapshot. */
  hudSceneSelf(): HudSceneSelf {
    const elapsedMs = this.hudSceneAtMs ?? Date.now() - this.hudSceneStartedAtMs;
    return createHudSceneFrame(this.hudScene, this.viewerRole(), elapsedMs, this.hudSceneRun).self;
  }

  /** Like the plugin: hud.status and hud.spectating go out whenever they changed. */
  private publishHudStatus() {
    if (!this.streamRoute) return;
    const elapsedMs = this.hudSceneAtMs ?? Date.now() - this.hudSceneStartedAtMs;
    const { status, spectating } = createHudSceneFrame(this.hudScene, this.viewerRole(), elapsedMs, this.hudSceneRun);
    for (const [type, payload] of [["hud.status", status], ["hud.spectating", spectating]] as const) {
      const json = JSON.stringify(payload);
      if (this.lastHudPayloads[type] === json) continue;
      this.lastHudPayloads[type] = json;
      this.emit(type, payload);
    }
  }

  /** Publishes each snapshot whose content changed (the first publish of a run always goes out). */
  private publishHudScene() {
    if (!this.streamRoute) return;
    const elapsedMs = this.hudSceneAtMs ?? Date.now() - this.hudSceneStartedAtMs;
    const frame = createHudSceneFrame(this.hudScene, this.viewerRole(), elapsedMs, this.hudSceneRun);
    for (const [type, payload] of [["hud.messages", frame.messages], ["round.result", frame.result], ["hud.status", frame.status], ["hud.spectating", frame.spectating], ["hud.killfeed", frame.killfeed],
      ["scoreboard.snapshot", frame.scoreboard]] as const) {
      // A replay viewer's hud.spectating is the replay server's first-person target, and they have no hud.status.
      if (this.replay && (type === "hud.status" || type === "hud.spectating")) continue;
      // Like the plugin, hud.killfeed goes out when its entries change, not as their times run down.
      const json = type === "hud.killfeed" ? frame.killfeed.entries.map((entry) => entry.entry_id).join(",") : JSON.stringify(payload);
      if (this.lastHudPayloads[type] === json) continue;
      this.lastHudPayloads[type] = json;
      this.emit(type, payload);
    }
  }

  /** The debug team select scene: opens a menu session now (and after every choice, for repeated reviews). */
  configureTeamMenu(options: MockTeamMenuOptions | null) {
    this.teamMenu = options;
    clearTimeout(this.teamMenuTimer);
    if (options) this.openTeamMenu();
    else this.emit("team.menu", { menu: null });
  }

  private openTeamMenu() {
    if (!this.teamMenu) return;
    this.teamMenuSession += 1;
    this.emit("team.menu", { menu: { session_id: String(this.teamMenuSession), forced: this.teamMenu.forced } });
  }

  /**
   * Like the plugin's menu session: a choice is accepted (the session closes, then the menu result) unless the scene
   * refuses that side with the plugin's CS2 text; a close of a forced session is refused. The menu reopens after 1.5 s.
   */
  private answerTeamCommand(command: TeamCommand) {
    const options = this.teamMenu;
    const refused = command.kind === "command.team.select" && options?.reject !== null && command.team === options?.reject
      ? `${options.reject === "scp" ? "SCP" : "NTF"}队伍人数已满。`
      : command.kind === "command.team.close" && options?.forced ? "forced-menu" : null;
    const attempt = this.attempt;
    setTimeout(() => {
      if (attempt !== this.attempt) return;
      if (refused === null && options) this.emit("team.menu", { menu: null });
      this.emit("command.result", { command_id: command.command_id, command_kind: command.kind,
        status: refused === null ? "accepted" : "rejected", ...(refused === null ? {} : { reason: refused }) });
      if (refused === null && options) this.teamMenuTimer = setTimeout(() => this.openTeamMenu(), 1_500);
    }, 150);
  }

  /** Answers chat like the plugin's ChatManager: 120 text elements, one second between sends. */
  override async send(command: SlgoCommand) {
    await super.send(command);
    if (isReplayCommandKind(command.kind)) {
      const attempt = this.attempt;
      // A match server's sidecar answers replay commands itself: rejected, `unsupported`.
      setTimeout(() => {
        if (attempt !== this.attempt) return;
        if (this.replay) this.replay.answer(command as ReplayCommand, (type, payload) => this.emit(type, payload));
        else this.emit("command.result", { command_id: command.command_id, command_kind: command.kind, status: "rejected", reason: "unsupported" });
      }, 120);
      return;
    }
    if (this.replay && command.kind === "command.chat.send") {
      this.emit("command.result", { command_id: command.command_id, command_kind: command.kind, status: "rejected", reason: "回放服不能发送聊天" });
      return;
    }
    if (command.kind === "command.team.select" || command.kind === "command.team.close") {
      this.answerTeamCommand(command);
      return;
    }
    if (command.kind !== "command.chat.send") return;
    const nowMs = Date.now();
    const reason = command.scope === "spectator" ? "不支持的聊天范围"
      : chatLength(command.body.trim()) > MAX_CHAT_LENGTH ? `消息最多允许 ${MAX_CHAT_LENGTH} 个字符。`
        : nowMs - this.lastChatAtMs < 1_000 ? "发送过于频繁，请稍候。" : null;
    if (reason === null) this.lastChatAtMs = nowMs;
    const attempt = this.attempt;
    setTimeout(() => {
      if (attempt !== this.attempt) return;
      // Like the plugin: the delivered message is published before the command's result.
      if (reason === null) this.emitOwnChat(command);
      this.emit("command.result", { command_id: command.command_id, command_kind: command.kind,
        status: reason === null ? "accepted" : "rejected", ...(reason === null ? {} : { reason }) });
    }, 150);
  }

  private emitOwnChat(command: ChatSendCommand) {
    const steamId = this.streamRoute?.steamId;
    const hud = this.initialEvents.find((event) => event.type === "match.snapshot");
    const team = hud?.type === "match.snapshot" ? hud.payload.teams.find((candidate) => candidate.players.some((player) => player.player_id === steamId)) : undefined;
    const player = team?.players.find((candidate) => candidate.player_id === steamId);
    if (!steamId) return;
    this.chatIds += 1;
    this.emit("chat.message", {
      message_id: `mock-chat-${this.attempt}-${this.chatIds}`, scope: command.scope, sender_id: steamId,
      sender_name: player?.display_name ?? steamId, team_id: team?.team_id ?? null, role: team?.role ?? null,
      body: command.body.trim(), sent_at: new Date().toISOString(), command_id: command.command_id,
    });
  }

  private currentFrame() {
    return this.streamRoute ? createMinimapFrame(this.mapInit, this.streamRoute.steamId, this.viewerTeam, this.previewOptions, this.frame, this.revision) : null;
  }

  private publishFrame(scoreboard = this.previewOptions.scoreboard) {
    const payload = this.currentFrame();
    if (payload) this.emit("minimap.positions", { ...payload, scoreboard_visible: scoreboard });
  }

  private emit(type: SlgoEvent["type"], payload: unknown) {
    if (!this.streamRoute) return;
    this.sequence += 1;
    this.receive({
      protocol_version: 0, schema_version: 1,
      event_id: `mock-${this.attempt}-${type}-${this.sequence}`,
      server_id: this.streamRoute.serverId, instance_id: this.streamRoute.instanceId,
      round_id: "round-demo-7", sequence: this.sequence,
      sent_at: new Date().toISOString(), type, payload,
    });
  }

  private stopStream() {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    if (this.statusTimer !== undefined) clearInterval(this.statusTimer);
    this.statusTimer = undefined;
    clearTimeout(this.teamMenuTimer);
    this.streamRoute = null;
  }
}
