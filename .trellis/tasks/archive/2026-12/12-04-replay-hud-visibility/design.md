# 回放 HUD 显示控制、玩家第一人称 HUD 与拍摄用准星 / 命中标记 · 设计

需求见同目录 `prd.md`（R1–R7、D1–D10、E1–E5）。本文件定三个仓库之间的契约，以及 SLUI 的做法；插件内部机制写到这一步为止，
细节（类拆分、测试清单）在 SLGO 对应任务的 design 里展开。

## 0. 分工与数据流

```
控制台 demo hud …  ─┐
SLUI 设置页 ────────┼─► 插件 ReplayHudService（按观众持有状态，权威） ─► replay.hud（每观众）─► SLUI 门控各组件
镜头脚本切步 ───────┘                                              │
                                                                   ├─► hud.spectating.target.crosshair（每观众）─► SLUI 准星
录像效果流 HitmarkerMessage ─► ReplayEffects（发给原生观战者的同一刻）─┴─► hud.hitmarker（每观众）─► SLUI 命中标记
```

- **插件**：状态、预设套用、准星判定（手持物、配件、开镜）、命中标记来源、控制台、日志标记、玩家模式的按队变体（D4）。
- **slgo-backend（sidecar）**：认识新事件 / 命令 / 能力；`replay.hud` 当快照缓存、重连重发；`hud.hitmarker` 不缓存。
- **SLUI**：按 `replay.hud` 门控组件、击杀信息过滤、画准星与命中标记、设置页、运镜面板的步骤预设、玩家模式的「本人」替换（D4）。
  SLUI 不在本地套用预设、不判定准星规则：只发命令、照状态画。
- 只在回放服生效（D2）：所有新内容只发给声明了 `replay-hud` 的客户端，且只由回放服插件发；比赛服插件不发，SLUI 在非回放模式下不读这些状态。

## 1. 协议（`packages/protocol`，README 新增「Replay HUD settings」「HUD hitmarker」，「HUD spectating」「Replay camera」增补）

### 1.1 能力 `replay-hud`

```ts
/** SLUI applies the replay HUD settings: replay.hud, command.replay.hud, hud.hitmarker, hud.spectating crosshair, script step hud. */
export const CLIENT_FEATURE_REPLAY_HUD = "replay-hud";
```

- 只加这一项（现有 13 项，上限 16）。`OVERLAY_CLIENT_FEATURES` 里紧跟 `replay`，同样不是输入能力，输入被挡时也保持声明。
- 插件对没声明它的客户端：不发 `replay.hud` / `hud.hitmarker`，`hud.spectating` 不写 `crosshair`，脚本步骤不写 `hud`，
  拒绝 `command.replay.hud`（`rejected`）。旧 SLUI 因此完全不受影响。

### 1.2 常量与类型

```ts
export const REPLAY_HUD_COMPONENTS = ["top", "bottom", "killfeed", "radar", "messages", "winpanel", "chat", "fade", "bar"] as const;
export type ReplayHudComponent = (typeof REPLAY_HUD_COMPONENTS)[number];
export const REPLAY_HUD_PRESETS = ["all", "none", "killfeed", "film-pov"] as const;
export type ReplayHudPreset = (typeof REPLAY_HUD_PRESETS)[number];
export type ReplayHudKillfeedFilter = "all" | "self";
export type ReplayHudPovMode = "player" | "spectator";
```

| 组件键 | SLUI 组件 |
|---|---|
| `top` | `HudTeamCounter` |
| `bottom` | `BottomHud` |
| `killfeed` | `KillFeed` |
| `radar` | `LiveMinimapRadar` |
| `messages` | `MessageZone` + `ProgressCard` |
| `winpanel` | `WinPanel` |
| `chat` | `ChatInput`（含淡出中的聊天行） |
| `fade` | `ReplayHighlightFade` |
| `bar` | `ReplayController`（触发一次，见 §4.3）；运镜面板、录像列表随回放栏 |

预设表（协议里一张常量表，SLUI 只用它判断「当前是哪个预设」；插件 C# 有同一张表，见 §3.1）：

| 预设 | `hidden` | `killfeed` | `crosshair` | `hitmarker` |
|---|---|---|---|---|
| `all` 全部显示 | `[]` | `all` | false | false |
| `none` 全部隐藏 | 全部 9 个 | `all` | false | false |
| `killfeed` 只留击杀信息 | 除 `killfeed` 外 8 个 | `all` | false | false |
| `film-pov` 拍摄·第一视角 | 除 `killfeed` 外 8 个 | `self` | true | true |

预设不含 `pov_hud`。中文显示名（全部显示 / 全部隐藏 / 只留击杀信息 / 拍摄·第一视角）在 SLUI 的展示层，插件控制台回复用同样的中文名。

### 1.3 事件 `replay.hud`（每观众，快照）

```ts
export type ReplayHudSettings = {
  /** Components the viewer hides; unique, any order. */
  hidden: ReplayHudComponent[];
  killfeed: ReplayHudKillfeedFilter;
  crosshair: boolean;
  hitmarker: boolean;
  pov_hud: ReplayHudPovMode;
};
export type ReplayHudEvent = ProtocolEnvelope<ReplayHudSettings, "replay.hud">;
```

- 解析严格：键全集、`hidden` 无重复且 ≤ 9、枚举值封闭。非法载荷按现有规则丢弃并记诊断。
- 发布时机：观众进入回放（有 `replay` + `replay-hud`）时强制发一次；状态变化发给本人；没有录像时也发（状态不随录像走）。
- SLUI 没收到过（旧插件）= 默认值：`hidden: []`、`killfeed: "all"`、`crosshair: false`、`hitmarker: false`、`pov_hud: "spectator"`。
  断线、离开回放模式时 SLUI 把它清回默认（与 `replay.camera` 同样的重置时机）。
- `pov_hud` 默认 `spectator`（用户 2026-12-11 实测后改定）：默认仍是观察者样式，「玩家本人」是可选项。

### 1.4 命令 `command.replay.hud`

```ts
export type ReplayHudAction =
  | { action: "preset"; preset: ReplayHudPreset }
  | { action: "component"; component: ReplayHudComponent; visible: boolean }
  | { action: "killfeed"; filter: ReplayHudKillfeedFilter }
  | { action: "crosshair"; on: boolean }
  | { action: "hitmarker"; on: boolean }
  | { action: "pov_hud"; mode: ReplayHudPovMode };
export type ReplayHudCommand = { kind: "command.replay.hud"; command_id: string } & ReplayHudAction;
```

- 加入 `ReplayCommand` 联合与 `REPLAY_COMMAND_KINDS`。插件先发新的 `replay.hud`，再回 `accepted`（与运镜命令相同的先状态后结果）。
- 不是回放服、没声明 `replay-hud`：`rejected`。值与当前相同：`accepted`（幂等，照样发一次状态）。
- 走现有回放命令的限流（`REPLAY_COMMAND_BUDGET`），设置页的勾选不会触发限流。

### 1.5 `hud.spectating` 目标字段 `crosshair`（可选）

```ts
export type HudSpectatingCrosshair = "firearm" | "other" | "none";
export type HudSpectatingTarget = { /* 现有字段 */ crosshair?: HudSpectatingCrosshair };
```

- 只写给声明了 `replay-hud` 的客户端（解析放宽：`crosshair` 是唯一允许缺省的键；其余键仍是全集）。
- 含义（插件判定，§3.4）：`firearm` 手持枪械且可画；`other` 空手 / 非枪械物品 / FPC 类 SCP；`none` 不画（开镜、激光配件、非第一人称角色）。
- 缺省（旧插件或比赛服）= 不画。`target: null`（镜头视角、自由视角、目标已死）= 不画。
- 开镜状态变化会改变 `crosshair`，所以 `hud.spectating` 在开镜 / 收镜时各发一次（签名比较照旧，变化才发）。

### 1.6 事件 `hud.hitmarker`（每接收者，一次性）

```ts
export const HUD_HITMARKER_KINDS = ["regular", "blocked"] as const;
export type HudHitmarker = {
  kind: (typeof HUD_HITMARKER_KINDS)[number];
  /** Native size multiplier, 0 < size <= 2.55, two decimals (the native byte / 100). */
  size: number;
};
export type HudHitmarkerEvent = ProtocolEnvelope<HudHitmarker, "hud.hitmarker">;
```

- 通用名、按接收者发：以后比赛服要做（E1 本期不做）只改插件。本期只有回放服插件发。
- 不缓存、不重发（同 `chat.message`）；没有时间字段，SLUI 收到即画。击杀样式不靠这个事件（原生消息不分击杀），见 §4.6。
- 插件只发给：声明了 `replay-hud`、当前第一人称目标就是命中者、且 `replay.hud.hitmarker` 为 true 的观众（关着时不发，省流量）。
- 原生 `HitmarkerType.None` 不发。

### 1.7 `replay.camera` 脚本步骤字段 `hud`（可选）

```ts
export type ReplayCameraScriptStep = { at_ms: number; target: ReplayCameraScriptTarget; hud?: ReplayHudPreset };
// command.replay.camera 新动作：
  | { action: "script_set_hud"; index: number; preset: ReplayHudPreset | null }
```

- 只写给声明了 `replay-hud` 的客户端；没设预设的步骤不写这个键。步骤解析放宽：`hud` 是唯一可缺省的键。
- `script_set_hud` 的 `null` = 清除（该步不改 HUD）。旧插件不认识这个动作，照现有规则 `rejected`。
- 套用语义：跟随脚本（`directing`）的观众被插件切到某步时（播放经过、跳转后落到该步、`script_preview` 起播），
  若该步带 `hud`，插件对该观众套用预设，等同该观众发了 `{ action: "preset" }`。不跟随脚本的观众不受影响。

## 2. slgo-backend（sidecar）

- `protocol/ipc`：发布类型加 `replay.hud`、`hud.hitmarker`；命令类型加 `command.replay.hud`；能力名单加 `replay-hud`。
- `hub.ts`：`replay.hud` 进 `SNAPSHOT_EVENT_TYPES`，`REPLAY_ORDER` 放在 `replay.camera` 之后（SLUI 先知道哪些组件隐藏，再收 HUD，
  重连时不闪一下全部 HUD）；`hud.hitmarker` 不进快照集。命令照现有回放命令转发。
- 夹具：合法 / 非法载荷各一份，与 SLUI 协议测试共用同一组样例。
- fake-replay：内存里持有一份设置，处理 `command.replay.hud` 并回 `replay.hud`；`film-pov` 且在第一人称时每隔几秒发一个
  `hud.hitmarker`，`hud.spectating` 带 `crosshair`，方便 SLUI 不连插件开发与截图。
- 部署顺序不变：backend → SLUI → 插件。sidecar 先认识新类型，新插件再发；新 SLUI 在旧插件下只是收不到新事件。

## 3. 插件（../SLGO，插件部分在 SLGO 任务 `12-10-replay-automation` 合并之后开分支）

### 3.1 状态与规则（`Replay/Core/`，纯 C#）

- `ReplayHudSettings`（不可变值）：同 §1.3 五个字段；`ReplayHudPresets` 一张表同 §1.2，`Apply(preset)`、`Match(settings)`（返回预设或 null = 自定义）。
- `ReplayHudConsoleSyntax`：解析 `demo hud` 的参数（§3.6），给中文回复。
- 单测覆盖：四个预设、`Match` 对每个预设与自定义、控制台语法的合法与错误输入。

### 3.2 `ReplayHudService`

- 按 SteamID 持有 `ReplayHudSettings`，服务器生命周期内保留；换录像、卸载不重置；没有记录 = 默认值（§1.3）。
- 三个入口共用一个 `Set(viewer, settings, source)`：SLUI 命令（`command.replay.hud`）、控制台（§3.6）、镜头脚本切步（§3.7）。
- 变化时：通知发布器给该观众发 `replay.hud`；写日志标记
  `SLGO-MARK hud.set viewer=… viewer_id=… preset=<all|none|killfeed|film-pov|custom> source=<slui|console|script>`，
  有录像时照现有标记带 `t_ms`。拍摄自动化据此确认切换。
- `pov_hud` 变化还要让 HUD 发布器对该观众强制重发按队变体（§3.5）。

### 3.3 发布

- `replay.hud`：`ReplayHudPublisher`（或现有 HUD 发布器的一段）按观众签名比较，能力出现 / 观众进入回放时强制发。
- `hud.spectating`：`ReplayHudInputs.Spectating` 增加 `crosshair`（§3.4），只对声明 `replay-hud` 的观众写；签名包含它。
- `replay.camera`：`ReplayCameraStateBuilder` 对声明 `replay-hud` 的观众写步骤 `hud`。

### 3.4 准星判定（`ReplayCrosshairRules`，纯函数 + 开镜跟踪）

```
Kind(role, heldItemType, attachments, aiming):
  role 不是第一人称角色（SCP-079、观察者、无角色）     → none
  held 是枪械：
    配件码里有带 Laser 缺点的配件                        → none
    aiming                                               → none
    否则                                                 → firearm
  其他（空手、非枪械物品、FPC 类 SCP）                   → other
```

- 枪械判定与激光缺点：按服务端物品模板（`ItemType` → `Firearm` 模板）一次性建表：每个配件位的 `AttachmentDescriptiveDownsides`；
  查表时按 `ReplayItem.Attachments` 的位取并集。不改模板实例。
- 开镜（`ReplayAdsTracker`）：订阅录像物品通道（Autosync RPC）里属于 `LinearAdsModule` 的消息（按枪械模板的模块序号识别），
  按 serial 记 `aiming`：载荷 float > 0 开镜、< 0 收镜、空载荷重置为收镜。跳转、换录像清空；手持 serial 变化时新 serial 未知 = 收镜。
  跳转后到下一条 RPC 之间可能误判为收镜（准星多画一会儿），可接受，写进模块文档。
- 原生只在光标隐藏时画准星；录像里没有被观察者的光标状态，不处理。
- 开镜在原生里是淡出（`1 - 3.2 × 开镜进度`）不是立即消失：插件只给开 / 关，SLUI 用 100 ms 淡出近似（§4.5）。

### 3.5 玩家第一人称 HUD（D4，12-04 草案）

- `pov_hud: player` 且该观众第一人称看目标时：`match.snapshot` 改发 `Build(input, 目标所在队)`（信息隔离规则照比赛服，不在 SLUI 复刻）；
  雷达按目标队伍可见性（比赛服 `MinimapTeamTracker` 的规则）；`round.result` 发目标视角的变体。
- `spectator` 或没在看人：维持现状（全知变体、观察者结算面板）。切换时强制重发上述事件。

### 3.6 控制台 `demo hud`

```
demo hud                                  显示当前（预设名或「自定义」+ 各项）
demo hud all|none|killfeed|film-pov       套用预设
demo hud <top|bottom|killfeed|radar|messages|winpanel|chat|fade|bar> on|off
demo hud killfeed all|self                击杀信息过滤（与「demo hud killfeed on|off」按第二个词区分）
demo hud crosshair on|off
demo hud hitmarker on|off
demo hud pov player|spectator
```

- 取观众用 `ReplayCommandContext.TryGetViewer(ReplayViewerNeed.Required, …)`（服务器控制台 = 唯一真人观众；`demo as <观众> hud …` 指定）。
- 该观众的 SLUI 没声明 `replay-hud` 时照样改状态并回一行提示（SLUI 版本过旧，界面不会变化）。

### 3.7 镜头脚本步骤 HUD

- `CameraScriptStep` 加可选 `Hud`（预设）；镜头文件 JSON 每步可选 `"hud": "film-pov"`，为空不写；读到未知值忽略并告警（不让整份文件失败）。
- `DirectOne` 把观众切到某步后，若该步带 `Hud`，调 `ReplayHudService.Set(…, source: script)`；`script.step` 标记加 `hud=<预设>`（有时才写）。
- 控制台 `demo cam script hud <步骤号> <all|none|killfeed|film-pov|keep>`（`keep` = 清除）；SLUI 用 `script_set_hud`。

### 3.8 命中标记来源

- `ReplayEffects` 发送效果时，对类型 `Hitmarker/HitmarkerMessage`、接收范围 Observers 的条目，在发给真实观众的同一处回调
  `HitmarkerSent(ownerHub, size, kind)`：按录像 SCHEMA 记的线格式解出 `Size`（u8）与 `Hitmarker`（枚举，按 SCHEMA 的底层类型读），
  解不出写一次告警、不发。
- HUD 发布器收到回调后，对第一人称目标 = `ownerHub` 且设置里 `hitmarker` 为 true 的 SLUI 观众发 `hud.hitmarker`
  （`size = Size / 100`，`kind` 映射 Regular → `regular`、Blocked → `blocked`）。
- 跳转不补发（与原生一样，事件类效果不进补发）。

## 4. SLUI

### 4.1 状态

- 回放模型（`src/features/replay/model.ts`）加 `hud: ReplayHudSettings`（默认 §1.3），处理 `replay.hud`；断线、离开回放时清回默认。
- 选择器 `selectReplayHudGates(replay)` → 每个组件一个 `visible` 布尔、`killfeedSelfOnly`、`crosshair`、`hitmarker`、`povHud`、`preset`（`Match`）。
  非回放模式一律全部可见、其余关（D2：比赛服读不到这些状态）。

### 4.2 门控（`App.tsx` 回放分支）

- 每个组件外面按 `visible` 决定渲染与否。隐藏 = 不渲染（不是透明），恢复时组件照常从当前状态起画（击杀信息条目寿命由服务器给，不受影响）。
- 隐藏的组件不影响其他组件的位置（例：底部 HUD 隐藏时消息区仍按回放栏抬升规则摆放，不往下掉），保证切预设时画面上剩下的东西不跳。

### 4.3 回放栏「触发一次」

- `bar` 从可见变为隐藏（含首次收到就是隐藏）时，把回放显示状态设为 hidden；之后 F6 照常循环。`bar` 从隐藏变可见时不主动改显示状态。
- 运镜面板与录像列表现在就随回放栏显示，实现时核对；若不是，跟随回放栏隐藏。

### 4.4 击杀信息「只看本人」

- `KillFeed` 的模型过滤：保留 `killer` / `victim` / `assister` 的 `player_id` 等于第一人称目标 `hud.spectating.target.player_id` 的条目；
  没有目标时为空。只在回放且 `killfeed === "self"` 时生效。

### 4.5 准星 `src/features/replayhud/ReplayCrosshair.tsx`

- 画的条件：回放模式、`crosshair` 开、`hud.spectating.target` 非空、`target.crosshair` 为 `firearm` 或 `other`（两种现在都画同一个点）。
- 样式（用户 2026-12-10 定：先按 SL 原生小圆点）：SL 实机录屏量得 1440p 下直径约 6 px、白色（用户 2026-12-10 纠正：原生是白的，不是绿的）、无描边、边缘略软。
  按画面高度缩放（1080p 约 4.5 px），以视口正中为圆心；不接收指针；层级在 HUD 之上、回放栏与菜单之下；无阴影。
- 显示规则照 SL（插件判定，§3.4）；从 `firearm` / `other` 变成 `none` 时 100 ms 淡出（SL 开镜淡出：`1 - 3.2 × 开镜进度`），
  变回来时 100 ms 淡入；目标变成 null（切走、死亡）时立即消失。

### 4.6 命中标记 `src/features/replayhud/ReplayHitmarker.tsx`

- 画的条件：回放模式、`hitmarker` 开、第一人称有目标。
- 样式（用户 2026-12-10 定：The Finals 那种，COD、战地同类；没有本地参考录屏，以下参数以用户实机看过为准再调）：
  - 四条斜向短线（45° X 形），中心留空，SVG 画、端头平直，抗锯齿，1 px 半透明黑描边保证亮背景可读（不是阴影）。
  - **命中**（`hud.hitmarker`）：白色；1080p 下内半径 15、线长 11、线宽 2.2（用户 2026-12-10 实机看后：比原生 X 略小；原生 size 1 时约内半径 17.5、线长 13、线宽 2.7），乘 `clamp(size, 0.7, 1.4)` 的缩放；
    出现时 60 ms 从 1.25 倍缩回 1 倍，保持 90 ms，之后 150 ms 淡出（共约 0.3 s）；新的命中重启动画。
  - **击杀**：红色（约 `#FF3B30`）；尺寸 1.3 倍；同样弹出，保持 300 ms，之后 250 ms 淡出；击杀期间来的命中不覆盖击杀样式。
    来源：`hud.killfeed` 出现新条目（`entry_id` 第一次见到）、目标是击杀者（`killer.player_id` = 目标）、且条目是刚发生的
    （`visible_remaining_ms` ≥ 寿命 − 500 ms，跳转后重发的旧条目不触发）。不需要插件改协议。
  - `blocked`：与命中同形，灰白色（约 `#B8B8B8`）、不弹出。
- 时间按真实时间走，不随回放倍速。不放声音。
- 延迟测量（E1）：开发构建在收到 `hud.hitmarker` 时打一条调试日志（含本地时间）；测试时开着原生界面录屏，逐帧对比原生与 SLUI 命中标记。

### 4.7 设置页

- 回放栏完整模式（控制状态）里加一个按钮打开「HUD」弹出面板，放在录像列表按钮旁；视觉沿用 cs2-visual-replication §17 的弹出菜单样式，不加文字阴影。
- 内容：四个预设按钮（当前预设高亮，自定义时都不高亮）；九个组件勾选；击杀信息「全部 / 只看本人」；准星、命中标记勾选；
  第一人称 HUD「玩家本人 / 观察者」。每次点击发一条 `command.replay.hud`，界面立即按点击结果显示（乐观更新，以服务器的 `replay.hud` 为准）。
- 插件不支持（没收到过 `replay.hud`）时按钮不显示。属于 UI PR：合并前要用户看截图。

### 4.8 运镜面板

- 脚本步骤行加一个预设下拉框：「不变 / 全部显示 / 全部隐藏 / 只留击杀信息 / 拍摄·第一视角」，发 `script_set_hud`。
  插件不支持时不显示。

### 4.9 玩家第一人称 HUD（D4）

- `pov_hud === "player"` 且第一人称有目标时：`selectBottomHud` 把「本人」换成目标（用 `hud.spectating` 的弹药、击杀、余额按本人存活样式画，
  不画观察者面板）；顶部比分条、队伍颜色按插件发来的按队 `match.snapshot` 自然生效（§3.5），SLUI 不复刻隔离规则。
- `spectator` 维持现样式。

### 4.10 Mock

- `npm run dev:mock` 的回放 mock 支持 `replay.hud`、`command.replay.hud`、`hud.hitmarker`、`crosshair`，用于截图与 e2e。

## 5. 兼容矩阵

| SLUI \ 插件 | 旧插件 | 新插件 |
|---|---|---|
| 旧 SLUI | 现状 | 不声明 `replay-hud`：收不到任何新东西，`demo hud` 改状态但界面不变（控制台有提示） |
| 新 SLUI | 收不到 `replay.hud`：全部显示、无准星与命中标记，设置页按钮与步骤预设不显示 | 全功能 |

比赛服：插件不发任何新东西，SLUI 非回放模式不读这些状态。sidecar 必须先于插件升级（否则新事件被白名单丢弃，功能不生效但不出错）。

## 6. 风险与待核实

- 命中标记的线格式：`Hitmarker` 枚举在 SCHEMA 里记录的底层类型要实测（插件单测用录像样本解码）。
- 开镜 RPC 的模块识别：按枪械模板模块序号认 `LinearAdsModule`，不同枪械序号不同，建表时校验；识别不到时一律当收镜（准星照画）。
- 准星圆点颜色：录屏有压缩，颜色与边缘以实机截图再核一次。
- 命中标记没有 The Finals 本地参考：参数按 §4.6 先做，用户实机看后调。
- `client.features` 余量：加 1 项后 14 / 16。
