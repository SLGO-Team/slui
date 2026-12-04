# 回放镜头脚本：协议与运镜面板 · 执行计划

分支 `feat/replay-camera-script`（从最新 main）。顺序与 SLGO 任务 `12-04-replay-camera-script` 的 implement 对齐：协议先定 → backend fake → 插件 → 本仓库面板 → 联调。

0. [x] **门**：协议与面板示意图用户确认（design §1、§2）。
1. [x] 协议：README「Replay camera」「Camera commands」；`index.ts` 类型、常量、校验（缺省补齐）；协议测试（合法、乱序、重复、引用缺失、超限、未知目标、旧载荷）。
2. [x] `camera/commands.ts` 脚本命令构造；`camera/model.ts` 脚本页与切点的纯函数 + 单测。
3. [x] 面板：脚本标签与页面切换、步骤表、编辑区（时刻数值框、设为此刻、目标下拉）、底部按钮、按脚本播开关、停下提示。
4. [x] 时间轴：`ReplayController` 切点、`ReplayFineRuler` 切点线与标签、吸附、上 / 下步跳转；`App.tsx` 接线（选中步骤、当前页）。
5. [x] 联调：重启 sidecar 与 fake-plugin，对 fake 走 AC2–AC4；无头 Edge 1920×1080 截图。
6. [x] `npm test`、`npm run lint`、`npm run build:local`。
7. [x] 规范：`cs2-visual-replication.md` §17、`system-boundaries`。
8. [ ] 提交 → finish-work → 推送 → 开 PR（Conventional Commits：`feat(replay): camera script …`）。界面改动：**不开自动合并**，截图给用户看过再合。

## 记录

- 2026-12-04 对 fake-plugin `--replay` 走完 AC2–AC4：加 4 步（两个镜头、Kestrel 第一视角、自由视角）、行点击跳转、输入时刻 01:02.250、设为此刻、目标下拉、按脚本播随播放切换（01:04 → 01:05.720 进第一视角 → 01:10 自由视角）、回放栏换玩家后脚本停下并提示；截图 `logs/camera-script/3-8-real-*.png`（本地，不入库，无头 Edge 1920×1080，背景为截图时注入的深色）。
- fake 的预览脚本改为从第一步的视角开始（与插件一致，slgo-backend `9b8cea5`）。
