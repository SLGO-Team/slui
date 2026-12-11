# 回放 HUD 显示控制、玩家第一人称 HUD 与拍摄用准星 / 命中标记

> 状态：2026-12-10 用户批准设计（准星改 SL 小圆点、命中标记改 The Finals 式），进入实现。

## Goal

剪视频用：在回放服上像 CS2 那样（`cl_drawhud` / `cl_draw_only_deathnotices` / `cl_drawhud_force_*`）按组件隐藏 SLUI HUD，
并在第一人称观看某个玩家时，把 HUD 显示成该玩家本人当时看到的样子（不是观察者样式）。
拍第一视角素材时用户会在游戏里隐藏 SL 原生界面，SLUI 要能补上画面需要的准星与命中标记，并能把击杀信息收窄到被观察者本人。
所有开关既能在回放面板里点，也能经游戏 / 服务器控制台发（拍摄可经服务器控制台全自动完成）。

## 已确认的决定

### 用户 2026-12-04

- D1 隐藏粒度：逐组件开关 + 预设（全隐藏、只留击杀信息等）。
- D2 只在回放服生效；比赛服 SLUI 无任何变化。
- D3 操作入口：回放面板里的设置页（鼠标勾选）+ 游戏控制台命令。不做专用快捷键。
- D4 玩家 POV HUD = **完整本人视角（方案 A）**：底部 HUD 去掉观察者面板（头像/名字/伤局/手持物名），按本人存活样式画；
  顶部比分条、队伍颜色、雷达、消息区、结算面板都按**该玩家所在队伍**当作本方来画，与他当时在比赛服看到的一致。
  设置页开关「第一人称 HUD：观察者 / 玩家本人」，观察者 = 现在的样式。**默认观察者，玩家本人是可选项**（用户 2026-12-11 实测后改定）。

### 用户 2026-12-10（新增需求）

- D5 击杀信息多一种过滤「只看本人」：只显示被观察者（第一人称目标）相关的条目。
- D6 新增预设「拍摄·第一视角」= 只留击杀信息 + 击杀信息只看本人 + 替代准星 + 替代命中标记。
  另一个拍摄用预设是「全部隐藏」（拍镜头视角与自由视角）。这两个预设名是对外约定，不改名。
- D7 替代准星：SLUI 画准星，按被观察者的手持物决定画不画、画成什么样；**只在第一人称看人时画**，镜头视角、自由视角都不画。
- D8 替代命中标记：被观察者打中人时 SLUI 画命中标记。数据来源是录像里录下的原生 `HitmarkerMessage`（插件录制规则按「被观战者」归属），
  回放服经 sidecar 转发给 SLUI。
- D9 准星与命中标记的样式先对照 CS2 核实再做。
- D10 控制台 `demo hud` 作用于哪个观众，用插件已有的观众解析（SLGO 任务 `12-10-replay-automation`），不另写规则；
  插件侧改动在该任务合并之后再开分支。

### 本次评估结论（2026-12-10，写入方案，最终评审时请用户确认）

- E1 **本期比赛服不做命中标记**（D8 只在回放服），但**以后考虑实装比赛服**（用户 2026-12-10），能否上线主要看延迟：
  协议事件按通用名设计（`hud.hitmarker`，按接收者发），以后只改插件。本期测试时在回放服开着原生界面录屏，
  逐帧比较原生命中标记与 SLUI 命中标记的出现时刻，量出经 sidecar 的额外延迟，作为比赛服是否可做的依据。
- E2 **镜头脚本步骤带 HUD 预设：做**。代价小：HUD 状态与预设本来就要做；脚本跟随者在切步时套用该步的预设，
  镜头文件每步多一个可选字段，SLUI 运镜面板每步多一个预设下拉框，控制台多一个子命令。好处是一条录屏就能在镜头段（全部隐藏）
  和第一视角段（拍摄·第一视角）之间自动切 HUD。原 Out of Scope 里「运镜脚本里的 hud 步骤」移出。
- E3 准星（用户 2026-12-10 改定）：**先按 SL 原生的小圆点画，显示规则照 SL 原生**（`CrosshairController` / `FirearmCrosshairBase`）：
  存活的第一人称角色（人类与 FPC 类 SCP）才画；手持枪械装了带「激光」缺点的配件不画；开镜时淡出；SCP-079 等非第一人称角色不画。
  圆点按 SL 实机录屏量：1440p 下直径约 6 px（1080p 约 4.5 px）、白色（用户 2026-12-10 纠正），无描边。CS2 准星不用。
- E4 命中标记（用户 2026-12-10 改定）：**The Finals 那种**（COD、战地同类）：屏幕中心四条斜向短线（X 形、中心留空），命中白色、
  弹出后快速淡出；击杀时变红、略大、停留更久。CS2 没有原生命中标记，SL 原生只有一种白色 X，所以不照二者。
  命中来自录像里目标的原生 `HitmarkerMessage`（大小随伤害）；击杀来自 `hud.killfeed` 里目标作为击杀者的新条目。
  没有本地 The Finals 参考录屏：参数先按 §设计给出，以用户看实机效果为准调整。
- E5 补充事实：SL 原生准星只在本人存活时画（`CrosshairController`：本地玩家存活、光标隐藏），观察者视角本来就没有准星。
  所以回放第一视角下 SLUI 准星是「新增」，与是否隐藏原生界面无关；命中标记才是真正替代原生的那一项（原生观战者能看到，隐藏原生界面后就没了）。

## 需求

### R1 组件显示开关与预设

- 组件（可单独开关）：顶部比分条、底部 HUD、击杀信息、雷达、消息区（含进度卡）、结算面板、聊天、高光过渡、回放栏。
  计分板（按住 Tab 才出）、运镜面板、录像列表不进开关（运镜面板与录像列表随回放栏显示）。
- 附加项：击杀信息过滤（全部 / 只看本人）、替代准星（开 / 关）、替代命中标记（开 / 关）、第一人称 HUD（玩家本人 / 观察者）。
- 预设：

  | 预设 | 组件 | 击杀信息过滤 | 准星 | 命中标记 |
  | --- | --- | --- | --- | --- |
  | 全部显示（默认） | 全部显示 | 全部 | 关 | 关 |
  | 全部隐藏 | 全部隐藏 | 全部 | 关 | 关 |
  | 只留击杀信息 | 只留击杀信息 | 全部 | 关 | 关 |
  | 拍摄·第一视角 | 只留击杀信息 | 只看本人 | 开 | 开 |

  预设不改「第一人称 HUD」模式。
- 回放栏隐藏是「触发一次」：状态变成隐藏时 SLUI 把回放栏切到隐藏；之后 F6 照常能把它叫回来（设置页就在回放栏里，不能锁死）。
- 状态按观众保存在插件内存里，服务器生命周期内保留（SLUI 重连、观众重进不丢），不存盘；换录像不重置。

### R2 击杀信息「只看本人」

- 只显示杀手、被杀者或助攻者是当前第一人称目标的条目；没有第一人称目标（镜头视角、自由视角、目标已死）时一条都不显示。
- 只影响显示，不改条目寿命和高亮（高亮规则仍按 `viewer`）。

### R3 替代准星

- 只在第一人称看人（目标存活）时画；镜头视角、自由视角、目标死亡后都不画。
- 画不画由插件按目标当时状态判定（权威规则在插件，照 SL 原生）：
  - 手持枪械：画；装了带「激光」缺点的配件时不画；开镜（ADS）时淡出。
  - 空手、手持非枪械物品、FPC 类 SCP：画（SL 原生画默认准星）。
  - SCP-079 等非第一人称角色：不画。
- 样式见 E3（先一律画 SL 小圆点；协议保留「枪械 / 其他」之分，以后要分开画时不改协议）。

### R4 替代命中标记

- 被观察者（第一人称目标）打中人时画，数据来自录像里该目标的原生 `HitmarkerMessage`，与原生观战者看到的同一时刻。
- 目标击杀时画击杀样式（E4）。
- 跳转不补发（与原生一样，事件类效果跳转后不重发）；暂停时没有新的命中。
- 样式见 E4。

### R5 控制台

- `demo hud`：显示当前状态；`demo hud <预设>`；`demo hud <组件> on|off`；`demo hud killfeed all|self`；
  `demo hud crosshair on|off`；`demo hud hitmarker on|off`；`demo hud pov player|spectator`。
  预设名在控制台用英文短名：`all`（全部显示）、`none`（全部隐藏）、`killfeed`（只留击杀信息）、`film-pov`（拍摄·第一视角）。
- 作用于哪个观众按插件现有的观众解析（`demo as <观众> hud …` 可指定）；服务器控制台可发。
- 状态变化写一行机器可读日志标记（与现有回放日志标记同格式），拍摄脚本可据此确认已切换。

### R6 镜头脚本步骤带 HUD 预设（E2）

- 每个脚本步骤可选带一个 HUD 预设；跟随脚本的观众切到该步时（含跳转后落到该步）套用；不带预设的步骤不改 HUD。
- 镜头文件里每步一个可选字段；SLUI 运镜面板每步可选预设（含「不变」）；控制台可设。

### R7 玩家第一人称 HUD（D4，12-04 已定）

- 见 D4；玩家模式下 SLUI 的「本人」= 当前实际观看的目标；目标死亡、观众没在看人时底部 HUD 不画。

## 已查明的现状

### SLUI
- 回放时渲染的组件（`src/App.tsx:1132-1170`）：高光淡入淡出 `ReplayHighlightFade`、顶部比分条 `HudTeamCounter`、
  结算面板 `WinPanel`、底部 HUD `BottomHud`、进度卡 `ProgressCard`、消息区 `MessageZone`、击杀信息 `KillFeed`、
  计分板 `Scoreboard`（按住 Tab）、雷达 `LiveMinimapRadar`、聊天 `ChatInput`（含淡出中的聊天行）、回放栏 `ReplayController`
  （F6 已可隐藏）、运镜面板 `ReplayCameraPanel`、录像列表 `ReplayCatalogPanel`。
- 第一人称时底部 HUD 走观察者分支：`selectBottomHud` → `selectWatchedHud`（`src/features/bottomhud/model.ts:100-144`），
  额外画 CS2 `HudSpecplayer` 观察者面板（`BottomHud.tsx:263-330`）。数据来自 `hud.spectating`。`selectBottomHud` 的「本人存活」分支
  要求 `localPlayerId` 在 viewer 队伍里（`progressPlayerId`），回放观众自己不在名单里，所以玩家模式要把「本人」换成 POV 目标。
- 顶部比分条变体 `hudVariantFor(hud, localSteamId)`（`App.tsx:883`），本方/对方来自 `match.snapshot` 的 relation。
- 回放状态 `replay.state` 的键全部必填（`packages/protocol/src/index.ts`，`hasAllKeys`），加字段会破坏与旧插件的兼容 →
  新状态走新事件（参照 `replay.camera`）。`hud.spectating` 的目标字段也是严格全集（`HUD_SPECTATING_TARGET_KEYS`），
  `replay.camera` 的脚本步骤键也是严格的：新字段只能发给声明了新能力的 SLUI。
- SLUI 声明的 `client.features` 已有 13 项，上限 `MAX_CLIENT_FEATURES = 16`：新增能力只加 1 项。
- 现在没有准星或命中标记组件。

### 插件（../SLGO）
- 回放 HUD 发布：`SLGO/Features/Demo/Replay/Sidecar/ReplayHudPublisher.cs`。`match.snapshot` 对 SLUI 观众一律发全知变体
  `SidecarMatchSnapshotRules.BuildOmniscient`（`viewer_team_id: null`）；比赛服的按队变体是 `Build(input, viewerTeamId)`
  （按信息隔离规则裁掉对方信息，规范 `SLGO/.trellis/spec/plugin/match-information-isolation.md`）。玩家模式应对该观众改发
  `Build(input, 目标所在队)`——权威规则在插件，不在 SLUI 复刻隔离。
- `hud.spectating` / `hud.messages` / `hud.killfeed` 已按 POV 目标逐观众发（`PublishViewer`）；`hud.spectating` 由
  `ReplayHudInputs.Spectating` 还原（世界状态有背包、手持 serial、物品配件码；没有开镜状态）。`round.result` 发 observer 变体；
  雷达 `ReplayMinimapPublisher.cs`「观众无队伍、全部 observed」，玩家模式需按目标队伍可见性（比赛服有 `MinimapTeamTracker`）。
- 第一人称 = 观众设为 SL 观察者并锁定目标假人（`ReplayPov.cs`）。目标死亡时放开全部假人，客户端会看别人。
- 命中标记：录制规则 `SLGO/Features/Demo/Capture/DemoChannelRules.cs` 把 `Hitmarker/HitmarkerMessage` 归属被观战者（范围 Observers）；
  回放时 `ReplayEffects` 按接收范围把它发给正在第一人称看该假人的真实观众。原生消息字段：`Size`（字节，0–255 对应 0–2.55 倍）、
  `Audio`、`Hitmarker`（None / Regular / Blocked）。
- 开镜：原生 `LinearAdsModule` 由服务端经物品 Autosync RPC 下发（载荷为一个 float，正 = 开镜、负 = 收镜，空 = 重置），
  录像的物品通道录下了这些 RPC，回放时能解码出目标手持枪的开镜状态。
- 镜头脚本：`ReplayCameraService.Script.cs` 的 `DirectOne` 在播放经过步骤和跳转后给跟随者切镜（并写 `script.step` 日志标记）。
- 控制台：`demo` 命令（`SLGO/Commands/DemoCommand.cs`，RA + 游戏控制台 + 服务器控制台），与 SLUI 回放命令同一入口
  `ReplayControlService`。观众解析 `ReplayCommandContext.TryGetViewer(ReplayViewerNeed.Required, …)`（任务 `12-10-replay-automation`）。

### slgo-backend（../slgo-backend）
- sidecar hub 对回放事件有类型白名单与重发顺序 `REPLAY_ORDER`（`apps/sidecar/src/hub.ts`），只缓存快照类事件（`SNAPSHOT_EVENT_TYPES`），
  `chat.message` 这类一次性事件不缓存、不重发。新事件/命令要改 IPC 契约（`protocol/ipc`）、hub、夹具、fake-replay
  （`apps/sidecar/src/dev/fake-replay*.ts`）。部署顺序 backend → SLUI → 插件。

### 前例
- 跨仓库前例：slui 归档任务 `.trellis/tasks/archive/2026-12/12-04-replay-camera-script`（slui 管协议 + 面板，插件/后端在各自仓库，
  SLGO 侧有对应任务）。

## Out of Scope

- 比赛服上的任何 HUD 可见性变化；本期比赛服的替代准星与命中标记（E1：命中标记以后按延迟测量结果再定）。
- 专用快捷键。
- SL 游戏客户端自己画的原生界面：SLUI 和服务端都控制不了它显示与否，拍摄时由用户在游戏里自己隐藏。隐藏后画面需要的准星与命中标记
  由 SLUI 补（R3、R4）；其余原生元素（原生观察者面板、原生提示文字等）隐藏后就没有了，不补。
- 动态准星（SL 枪械准星随扩散张开成四线）：先画小圆点，回放也没有逐帧扩散数据。
- 命中音效、伤害方向指示（`DamageIndicatorMessage`）。

## 续做清单

1. 用户评审 design.md（含 E1–E5 与 R1 的组件 / 预设表、控制台语法）。
2. 写 `implement.md`（顺序：协议 → backend → SLUI → 插件；插件部分等 SLGO `12-10-replay-automation` 合并后再开分支；
   验证命令 `npm test`、`npm run lint`、`npm run build:local`、Rust 无改动；视觉截图）。
3. 填 `implement.jsonl` / `check.jsonl`（frontend spec、cs2-visual-replication、system-boundaries）。
4. 在 SLGO 仓库建对应插件任务（参照 `12-04-replay-camera-script`），slgo-backend 同理。
5. 取命中标记参考：SL 实机录屏量 Regular 的外形与时长；`Blocked` 另取参考。
6. 最终规划摘要 → 用户批准后 `task.py start`、建分支 `feat/replay-hud-visibility`。

## Acceptance Criteria

- [ ] 回放服设置页与 `demo hud`（游戏内、服务器控制台、`demo as`）都能逐组件开关、套用四个预设，两边状态一致；SLUI 重连后保持。
- [ ] 「拍摄·第一视角」下：只剩击杀信息且只有目标相关条目；第一人称看存活目标时画准星（开镜、激光配件、079 时不画），
      目标打中人时画命中标记；镜头视角、自由视角下准星和命中标记都不画。
- [ ] 「全部隐藏」下画面上没有任何 SLUI 元素（回放栏也被切到隐藏，F6 可叫回）。
- [ ] 镜头脚本步骤带的预设在播放与跳转时套用到跟随者；不带预设的步骤不改 HUD。
- [ ] 玩家模式：第一人称看某玩家时，底部 HUD 无观察者面板；比分条、颜色、雷达、消息区、结算面板与该玩家当时在比赛服所见一致；切回观察者模式恢复现样式。
- [ ] 比赛服 SLUI 行为无变化；旧插件（不发新事件）下 SLUI 回放照常显示全部 HUD、没有准星和命中标记；旧 SLUI 连新插件照常工作。
- [ ] 准星圆点与 SL 参考录屏对得上；命中标记经用户实机看过认可；设置页与运镜面板改动经用户确认。
- [ ] 量出回放服上 SLUI 命中标记相对原生命中标记的延迟（录屏逐帧），写进任务记录。
- [ ] 测试方式：不开 PR，本地 dev 客户端连生产后端，在回放服实机测。
- [ ] 协议测试覆盖新事件/命令/字段的合法与非法载荷；`npm test`、`npm run lint`、`npm run build:local` 通过。
