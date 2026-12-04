# 执行计划：回放精细定位

分支：slui `feat/replay-fine-seek`（从 `fc0244a`）；slgo-backend、SLGO 各开 `feat/replay-fine-seek`，完成后合入本地 main（不推送、不部署，部署由用户决定，顺序 backend + 插件先于 SLUI 发版）。

1. **协议**（slui `packages/protocol`）：`ReplayControlAction` 的 `step` 加 `frames?`、`REPLAY_MAX_STEP_FRAMES`、`parseReplayCommand` 校验；`v0/command.schema.json`；`v0/README.md`（`command.replay.control` 行、seek 整毫秒语义）；新示例；`contract-smoke` 用例。
2. **fake-replay**（slgo-backend）：`step` 按 `frames`；`fake-replay.test.ts`；`bun test`、`bun run lint`。
3. **插件**（SLGO）：`IpcIncomingMessages` 解析 `frames`；`DemoTimeline.TickAtOffset`；`ReplayPlayer.StepFrames`；`ReplayControlService.Step(frames)` / `SeekToMs` 整毫秒；`ReplaySidecarCommands`；单测；`demo-replay.md` 规范；`dotnet build` + `dotnet test`。
4. **SLUI 纯逻辑**：`commands.ts` 合并器扩展；新 `features/replay/fineSeek.ts`（时刻解析 / 格式化、标尺刻度、量化、吸附、相邻关键帧、滚轮换算）；`replay-model-smoke`。
5. **SLUI 组件**：`ReplayController`（按键、滚轮、慢速拖动、界面先行、时间输入、本地提示、放大镜开关）；`ReplayFineRuler` + CSS；App（`replayFineOpen`、`cameraKeys`、`gotoCameraKey` 提升、面板 `data-fine`）；`ReplayCameraPanel` 用提升后的 `gotoKey`。
6. **验证**：`npm test`、`npm run lint`、`npm run build:local`；fake-plugin `--replay` + 预览走 AC1–AC5，1920×1080 截图。
7. **规范**：`cs2-visual-replication` §17（键、放大时间轴、时间输入）；`system-boundaries`「Bar display and control」后补精细定位段与合并器。
8. **收尾**：提交 → finish-work（归档本子任务与父任务）→ 推送、开 PR，**不开自动合并**（界面改动，等用户看画面）。

回滚点：协议改动只增可选字段；插件 seek 语义改动独立一个提交，可单独回退。
