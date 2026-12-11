# 回放 HUD 显示控制、玩家第一人称 HUD 与拍摄用准星 / 命中标记 · 执行计划

分支：slui `feat/replay-hud-visibility`；slgo-backend、SLGO 各开同名分支（SLGO 在 `12-10-replay-automation` 合并之后的 main 上开）。
顺序：协议 → backend（IPC、hub、夹具、fake-replay）→ SLUI → 插件 → 实机联调。用户要求：**做完先不开 PR**，本地 dev 客户端连生产后端在回放服实测。

1. [x] 协议（`packages/protocol`）：能力 `replay-hud`；`replay.hud` 类型与解析；`command.replay.hud`；`hud.spectating` 可选 `crosshair`；
   `hud.hitmarker`；脚本步骤可选 `hud` 与 `script_set_hud`；预设表与 `matchReplayHudPreset`；README 对应小节；协议测试（合法 / 非法 / 旧载荷）。
2. [x] slgo-backend：`protocol/ipc` 类型与能力名单；hub 快照集与 `REPLAY_ORDER`；命令转发；夹具；fake-replay 支持设置、准星、命中标记；backend 测试。
3. [x] SLUI 状态：回放模型存 `replay.hud`（默认值、重置时机）；门控选择器 + 单测；击杀信息「只看本人」过滤 + 单测；回放栏触发一次隐藏。
4. [x] SLUI 画面：`ReplayCrosshair`（SL 圆点、淡入淡出）；`ReplayHitmarker`（命中 / 击杀 / blocked）；`App.tsx` 接线与 `client.features`。
5. [x] SLUI 设置页（回放栏 HUD 按钮 + 弹出面板）；运镜面板步骤预设下拉；玩家第一人称 HUD（`pov_hud`）的本人替换。
6. [x] SLUI 检查：`npm test`、`npm run lint`、`npm run build:local`；对 fake-replay 截图（本地，不入库）。
7. [x] 插件（SLGO 任务）：`ReplayHudSettings` / 预设 / 控制台语法（Core + 单测）；`ReplayHudService`；`replay.hud` 发布；`demo hud`；
   日志标记 `hud.set`；准星判定 + 开镜跟踪；命中标记回调与 `hud.hitmarker`；镜头脚本步骤 `hud`（文件、切步套用、控制台）；
   玩家模式按队变体；构建与单测。
8. [x] 规范：`cs2-visual-replication.md`（回放 HUD 设置、准星、命中标记的来源与偏差）、`system-boundaries.md`（`replay.hud` 归属）。
9. [x] 实机联调（生产后端、回放服、本地 dev 客户端）：AC 全部走一遍；开着原生界面录屏量命中标记延迟。部署 backend / 插件到生产前先问用户。
10. [ ] 用户确认后：提交 → finish-work → 开 PR（UI 改动，不开自动合并，等用户看过）。

## 验证命令

- slui：`npm test`、`npm run lint`、`npm run build:local`（无 Rust 改动，不跑 clippy）。
- slgo-backend：仓库自带 `bun test` / 类型检查。
- SLGO：`dotnet build` + 单测（`Slgo.Tests`）。

## 回滚点

- 每个仓库独立分支；协议字段都是可选或新事件，旧组合不受影响（design §5）。

## 记录

- 2026-12-10 用户批准设计并改两处：准星先按 SL 小圆点、显示规则照 SL；命中标记要 The Finals 式（COD、战地同类），比赛服以后看延迟再定；做完不开 PR，先用本地 dev 客户端连生产后端实测。
- 2026-12-10 协议 + slgo-backend（分支 feat/replay-hud-visibility，提交 f552719，712 个测试通过）+ SLUI（454693a；npm test / lint / build:local 通过）。mock 截图（无头 Edge 1920×1080，本地不入库）：HUD 菜单、拍摄·第一视角下只剩击杀信息、回放栏隐藏、圆点准星与命中 / 击杀 / blocked 三种标记。
- 没有本地 The Finals 参考录屏：命中标记参数是提议值，等用户实机看后调。
- 2026-12-10 插件（SLGO 924b85e）：dotnet build 0 错误、Slgo.Tests 3954 全过。本地 6 份录像 524 条开镜 RPC、2749 条 HitmarkerMessage 全部解码（HitmarkerType 为 int32）。`hud.set` 标记值未变也写（changed=0）。已知限制：玩家模式雷达仍全知（回放服没有视线判定）。
- 生产现状：游戏主机 zaozhuang 版本 5b5d10b-e523e2e（= 两仓库 main），三个实例 0 人。
- 2026-12-10 命中标记延迟（E1）：回放服第一人称、开着原生界面，NVIDIA 录屏 2560×1600 @ 60 fps、16 s。原生 X（外圈长线）与 SLUI X（内圈短线）
  互不重叠，逐帧统计画面中心两圈对角线上的白色像素，取前 3 帧都为空后的首次出现作为起点。可配对的 8 次命中，SLUI − 原生 =
  +1、−1、−3、0、+1、−1、−1、+1 帧，即 −50 ~ +17 ms，平均约 −7 ms。结论：经 sidecar 的 SLUI 命中标记与原生同帧级出现（±1 帧，60 fps 下测不出额外延迟），
  延迟不构成比赛服做命中标记的障碍。
- 2026-12-11 实机联调（本地 dev 客户端连生产后端，回放服）：用户实测四个预设、组件开关、击杀信息只看本人、拍摄·第一视角（回放栏隐藏、F6 叫回、
  准星、激光配件时不画、命中 / 击杀标记）、控制台 `demo hud`、镜头脚本步骤预设均通过。改动：准星改白色（原生是白的）；命中 X 调到原生的约 86%；
  第一人称 HUD 默认改为观察者，玩家本人为可选项（三仓库同步，插件重新部署 release 20261211-010654-574397e-13603b7）。
  日志：`hud.set` 的 source=slui / console / script 都出现；脚本步骤目标不变时不写 `script.step`（无镜头切换），但 `hud.set source=script` 照写。
