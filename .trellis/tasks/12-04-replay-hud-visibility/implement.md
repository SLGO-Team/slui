# 回放 HUD 显示控制、玩家第一人称 HUD 与拍摄用准星 / 命中标记 · 执行计划

分支：slui `feat/replay-hud-visibility`；slgo-backend、SLGO 各开同名分支（SLGO 在 `12-10-replay-automation` 合并之后的 main 上开）。
顺序：协议 → backend（IPC、hub、夹具、fake-replay）→ SLUI → 插件 → 实机联调。用户要求：**做完先不开 PR**，本地 dev 客户端连生产后端在回放服实测。

1. [ ] 协议（`packages/protocol`）：能力 `replay-hud`；`replay.hud` 类型与解析；`command.replay.hud`；`hud.spectating` 可选 `crosshair`；
   `hud.hitmarker`；脚本步骤可选 `hud` 与 `script_set_hud`；预设表与 `matchReplayHudPreset`；README 对应小节；协议测试（合法 / 非法 / 旧载荷）。
2. [ ] slgo-backend：`protocol/ipc` 类型与能力名单；hub 快照集与 `REPLAY_ORDER`；命令转发；夹具；fake-replay 支持设置、准星、命中标记；backend 测试。
3. [ ] SLUI 状态：回放模型存 `replay.hud`（默认值、重置时机）；门控选择器 + 单测；击杀信息「只看本人」过滤 + 单测；回放栏触发一次隐藏。
4. [ ] SLUI 画面：`ReplayCrosshair`（SL 圆点、淡入淡出）；`ReplayHitmarker`（命中 / 击杀 / blocked）；`App.tsx` 接线与 `client.features`。
5. [ ] SLUI 设置页（回放栏 HUD 按钮 + 弹出面板）；运镜面板步骤预设下拉；玩家第一人称 HUD（`pov_hud`）的本人替换。
6. [ ] SLUI 检查：`npm test`、`npm run lint`、`npm run build:local`；对 fake-replay 截图（本地，不入库）。
7. [ ] 插件（SLGO 任务）：`ReplayHudSettings` / 预设 / 控制台语法（Core + 单测）；`ReplayHudService`；`replay.hud` 发布；`demo hud`；
   日志标记 `hud.set`；准星判定 + 开镜跟踪；命中标记回调与 `hud.hitmarker`；镜头脚本步骤 `hud`（文件、切步套用、控制台）；
   玩家模式按队变体；构建与单测。
8. [ ] 规范：`cs2-visual-replication.md`（回放 HUD 设置、准星、命中标记的来源与偏差）、`system-boundaries.md`（`replay.hud` 归属）。
9. [ ] 实机联调（生产后端、回放服、本地 dev 客户端）：AC 全部走一遍；开着原生界面录屏量命中标记延迟。部署 backend / 插件到生产前先问用户。
10. [ ] 用户确认后：提交 → finish-work → 开 PR（UI 改动，不开自动合并，等用户看过）。

## 验证命令

- slui：`npm test`、`npm run lint`、`npm run build:local`（无 Rust 改动，不跑 clippy）。
- slgo-backend：仓库自带 `bun test` / 类型检查。
- SLGO：`dotnet build` + 单测（`Slgo.Tests`）。

## 回滚点

- 每个仓库独立分支；协议字段都是可选或新事件，旧组合不受影响（design §5）。

## 记录
