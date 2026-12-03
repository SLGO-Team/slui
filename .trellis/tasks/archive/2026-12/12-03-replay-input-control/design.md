# 设计：回放显示与操控分离

## 1. 状态

`App.tsx` 现有两块状态 `replayConsoleOpen`（完整栏 = 控制台 = 接管输入）与 `replayBarHidden`，换成两个正交的状态：

| 状态 | 取值 | 谁改 |
|---|---|---|
| `replayBarDisplay` | `"minimal" \| "full" \| "hidden"` | 显示键循环；操控键打开时置为 `full`；离开回放模式复位为 `minimal` |
| `replayControl` | `boolean`（+ ref，同今天的 `replayConsoleOpenRef`） | 操控键开关；`releaseReplayControl(reason)` 是唯一的关闭入口（日志带原因，幂等，取代 `closeReplayConsole`） |

派生：

```ts
const replayControlShown = replayMode && replayControl && sessionLive && !inputBlocked;   // 取代 replayConsoleShown
const replayBarMode = !replayMode || !sessionLive || replayBarDisplay === "hidden" ? null : replayBarDisplay;
const overlayInteractive = … || replayControlShown;
```

`replayControl` 打开时 `replayBarDisplay` 一定是 `full`（打开时置 full；显示键离开 full 时先关操控，R4）。

## 2. 按键

`OverlayShortcut` 增加 `"replay-control"`。

- **`replay`（显示键）**：非回放模式忽略（日志同今天）。操控中且焦点在输入框时算打字，忽略。否则 `minimal → full → hidden → minimal`；下一态是 `hidden` 且在操控 → 先 `releaseReplayControl("display hidden")`。不要求游戏在前台（只改显示，不抢前台）。
- **`replay-control`（操控键）**：非回放模式忽略。
  - 操控中：输入框焦点时忽略；否则 `releaseReplayControl("control key")`。
  - 未操控：要求游戏在前台且会话 live（同今天打开控制台的规则，日志同今天）；`closeShopFor("replay-control-key")`；显示置 `full`；`replayControl = true`。

## 3. 自动交还（R3）

今天关控制台的地方全部改为 `releaseReplayControl`，显示不动：

- Esc：`ReplayController` 的 `onLeaveFull` 改名 `onRelease`，语义同 Esc 链（拖动 → 弹出菜单 → 录像列表 → 交还）。运镜面板自己的 Esc（关菜单 / 取消改名 / 取消数值框）先于它处理，已有的捕获逻辑保持。
- 失去前台（`foregroundLoss`）、输入被阻止、离开回放模式、会话不 live：同今天的 effect，换成 release。
- 离开回放模式另外把 `replayBarDisplay` 复位为 `minimal`（取代今天对 `replayBarHidden` 的复位）。

## 4. 组件的「可操作」输入（R5）

- `ReplayController` 新增 `interactive: boolean`（= `replayControlShown`）。今天以 `full` 判定的交互部分改为 `operable = full && interactive`：按键监听、进度条按下、弹出菜单与提示的渲染、「离开时清理」effect（关弹出、清提示、撤销退出确认、取消拖动不发送）。画面元素（按钮、时间轴、关键帧刻度）仍按 `full` 显示。
- `ReplayCameraPanel` 新增 `interactive: boolean`。为 false 时（effect）：关所有菜单、取消改名、撤销「清空 / 删除」待确认、`NumberField` 放弃拖动与草稿（不发送）。
- 两者在 `interactive=false` 时根节点加 `data-passive`，CSS `pointer-events: none`：Tauri 下窗口本来就点击穿透，这样浏览器预览与之一致。

## 5. 录像列表（R6）

只在操控中存在：`replayCatalogOpen` 随 `replayControlShown` 关闭（今天随 `replayConsoleShown`），未加载录像时随操控打开自动打开（同今天）。渲染条件 `replayBarMode === "full" && replayControlShown && replayCatalogOpen`；运镜面板 `cameraPanelShown` 条件改为 `replayBarMode === "full" && !(replayControlShown && replayCatalogOpen) && …`。

## 6. 提示（R7）

`ReplayController` 新增 `idleHint: string | null`，状态行优先级最低：`notice → loading → load_error → 未加载录像 → idleHint`。App 在 `replayBarMode === "full" && !replayControlShown` 时传 `按 ${hotkeyLabel(hotkeys.replayControl)} 操作回放`。

## 7. 快捷键设置（R8）

- `HotkeyAction` 追加 `"replayControl"`，`HOTKEY_ACTIONS` 末尾追加；`DEFAULT_HOTKEYS.replayControl = "F7"`。
- `REPLAY_CONTROL_HOTKEY_FALLBACKS = ["F7", "F8", "F9", "F10", "F11", "F6"]`：六个备选对五个其他键，总有一个空闲。`normalizeHotkeys` 把今天 `replay` 的特例推广为「有备选列表的动作」（`replay`、`replayControl` 各自的列表），不复制分支。
- 设置页：`replay` 名称改「回放栏显示」，说明「仅在回放服生效：在简洁 / 完整 / 隐藏之间切换回放栏，不接管鼠标。」；新增 `replayControl`「回放操控」，说明「仅在回放服生效：在操作回放与操作游戏之间切换；操作回放时 UI 接管鼠标和键盘，界面保持不变。」
- Rust（`lib.rs`）：`REPLAY_CONTROL_HOTKEY`（默认 0x76），`ShortcutKeys.replay_control`，`validate_hotkeys` 六键互不相同，`set_hotkeys(…, replay, replay_control)`，`overlay_shortcut` 返回 `"replay-control"`；对应 Rust 单测。前端 `overlayController.setHotkeys` 传 `replayControl`。
- 桌面适配（浏览器预览的 BroadcastChannel / DOM 键）经 `overlayShortcutFor` 统一，自动带上新键。

## 8. 规范

- `cs2-visual-replication` §17：「Display states」与「Keys」两条改为显示键 + 操控键（记录偏离 CS2 Shift+F2 的原因：用户 2026-12-03 反馈）。
- `system-boundaries`：「Bar and console」段改写；快捷键段五键 → 六键、备选列表规则写成通用。

## 9. 测试

- `settings-smoke`：旧文件无 `replayControl` → F7；`replay` 已在 F7（旧备选）→ 新键 F8；用户把 F7 给了商店 → 新键 F8；六键冲突回退。
- `replay-model-smoke` 或新的纯函数：把显示 / 操控的转移写成纯函数 `replayBarStep(state, input)`（显示键、操控键、Esc、失去前台…）放在 `features/replay/model.ts`，用表驱动测试覆盖 AC1–AC4；`App.tsx` 只调用它。
- Rust：`overlay_shortcut`、`validate_hotkeys` 新键的用例；CI clippy `-D warnings`。
- 自测：fake-plugin `--replay`，浏览器预览按 F6 / F7 / Esc 走一遍 AC1–AC6，截图。
