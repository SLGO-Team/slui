# 执行计划：回放显示与操控分离

分支 `feat/replay-input-control`（已从 `a780585` 建好）。

1. **快捷键**：`src/platform/hotkeys.ts`（动作、默认、备选列表推广）、`src/platform/index.ts`（`OverlayShortcut`、`overlayShortcutFor`、`setHotkeys`）、`src/app/home/HotkeySettings.tsx`；`src-tauri/src/lib.rs`（静态键、`ShortcutKeys`、校验、`set_hotkeys`、`overlay_shortcut`、单测）。`scripts/settings-smoke.mjs` 补用例。
2. **纯转移函数**：`features/replay/model.ts` 加 `replayBarStep`（显示 / 操控状态 × 输入 → 新状态 + 日志原因），`scripts/replay-model-smoke.mjs` 表驱动测试。
3. **App**：状态换成 `replayBarDisplay` + `replayControl`，`releaseReplayControl`，两个按键分支，自动交还 effect，录像列表与运镜面板显示条件，`idleHint`。
4. **组件**：`ReplayController`（`interactive`、`operable`、`onRelease`、`idleHint`、`data-passive`）；`ReplayCameraPanel`（`interactive` 清理、`data-passive`）；CSS。
5. **规范**：`cs2-visual-replication` §17、`system-boundaries` 两段。
6. **验证**：
   - `npm test`、`npm run lint`、`npm run build:local`
   - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`（照 `ci.yml`）与 Rust 工作区测试
   - fake-plugin `--replay` + 浏览器预览走 AC1–AC6，截图
7. **收尾**：提交 → finish-work（只归档本子任务，父任务留到第二个子任务完成）→ PR。界面行为变化，属视觉 / 交互 PR：不开自动合并，等用户在开发版上体验后确认。

回滚点：每步独立提交前都能 `git restore`；第 1 步的设置格式只增不改，旧版 SLUI 读到多出的键会忽略。
