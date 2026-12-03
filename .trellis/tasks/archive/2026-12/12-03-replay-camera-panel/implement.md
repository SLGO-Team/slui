# 执行计划

1. `camera/model.ts` + `camera/commands.ts`；冒烟测试加进 `scripts/replay-model-smoke.mjs`（模型派生、时间格式往返、
   时间轴刻度、小地图路径、每个构造器过 `parseCommand`）。
2. `ReplayCameraPanel.tsx` / `.css`，App 接线（显示条件、命令、选中关键帧）。
3. 时间轴 `cameraMarks`、小地图 `cameraPath`。
4. 校验：`npm test`、`npm run build:local`、`npx eslint src`（若配置）、Rust 未改不跑 clippy。
5. 联调：slgo-backend `dev:control-plane` + `dev:sidecar` + `dev:fake-plugin --replay`，slui `npm run dev`，内置浏览器
   1920×1080（BroadcastChannel 启用覆盖层的已知做法见 SLGO 11-07-demo-replay-slui research/e2e.md）；逐项点控件核对外发命令与回包，
   截图。
6. spec：`cs2-visual-replication.md` §17 补运镜面板规则；finish-work；PR（界面改动，等用户看图后合并）。

回滚点：每步独立提交前可 `git restore`；整体 revert PR。
