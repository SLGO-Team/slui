# 设计：回放精细定位

## 1. 核对结论：现有协议做不到准确的帧

插件（SLGO `Features/Demo/Replay`）：

- 录制 tick 的时间来自 Stopwatch 的真实微秒，约 16.7 ms 一个但有抖动、可能掉帧。
- 跳转 `SeekToMs(ms)` → `t = ms × 1000`，`DemoTimeline.Seek` 折叠到 `≤ t` 的最后一个 tick，跳转后不插值（`ReplayWorld.PoseAt` 的 `teleport`），画面就是这一帧。
- `replay.state.position_ms = PositionTUs / 1000`（向下取整，`ReplayStateBuilder.Ms`）。
- `step` = 暂停后前进到下一个录制 tick（`Cursor.PeekNextTick`），是准的。

由此：

1. **后退一帧**用 `seek delta_ms = −17`：目标 `T − 17000 µs` 比上一 tick（约 `T − 16667`）还早，退两帧；−16 又可能不动。tick 间隔不固定，没有正确的常数。
2. **输入时刻差一帧**：tick 在 60 516 667 µs 时显示 `01:00.516`；输入它跳到 60 516 000 µs，比这个 tick 早，显示的是前一帧（AC4 不成立）。

fake-replay（slgo-backend）按整毫秒、一帧 17 ms，不受影响。

## 2. 协议改动（用户 2026-12-04 确认，三个仓库一起改）

| 改动 | 定义 | 兼容 |
|---|---|---|
| `step` 加可选 `frames` | 非零安全整数，`|frames| ≤ 600`（`REPLAY_MAX_STEP_FRAMES`，60 Hz 的 10 秒）；省略 = 1。暂停，再从**当前显示的帧**（≤ 位置的最后一个 tick）按录制 tick 走 `frames` 帧，负数后退；到头夹在第一帧 / 终点。 | SLUI 前进一帧仍发不带 `frames` 的 `step`，旧服务器照常；`frames` 只在后退或多帧时发，旧 sidecar 会以 invalid-payload 拒绝（部署顺序：backend + 插件先于 SLUI 发版） |
| `seek position_ms` 覆盖整个毫秒 | 插件跳到 `min(ms × 1000 + 999, 终点)` µs，即显示 `position_ms` 这一毫秒里的那一帧；`replay.state` 报的位置照旧向下取整，所以「读到的位置再跳回去」落在同一帧。`delta_ms` 不变（相对服务器的微秒位置）。 | 只是插件语义；fake 按整毫秒不变 |

插件实现：

- `DemoTimeline.TickAtOffset(ulong tUs, int frames)`：`frames > 0` 取 `t` 之后第 n 个 tick，`< 0` 取「≤ t 的最后一个 tick」之前第 n 个；跨块（跳过关键帧块），不够时返回最远的那个，一个都没有返回 null。
- `ReplayPlayer.StepFrames(int frames)`：`frames == 1` 走今天的 `Step()`（与连续播放同一路径，效果 / 音频照常）；其他（后退、多帧）先暂停再 `SeekTo(目标 tick)`（跳转路径，不放效果）。在开头后退 / 在终点前进：返回 false → `AtStart()` / `AtEnd()` 拒绝。
- `ReplayControlService.SeekToMs`：目标改为 `ms × 1000 + 999`，夹到终点。
- IPC 解析（`IpcIncomingMessages`）：`step` 允许 `frames`，校验同 slui。
- 规范：SLGO `.trellis/spec/plugin/demo-replay.md` 写明两条语义。

fake-replay：`step` 走 `STEP_MS × frames`，夹到 [0, 终点]，暂停。

## 3. SLUI：发送与界面先行（R1、R2、R7）

**跳转合并器**（`createSeekPacer` 扩展）：队列从「一个」变成「FIFO，最多三种互不能合并的项」：

- `seekTo(ms)`：绝对位置，清空队列只留它（今天的语义）。
- `seekBy(ms)`：与队尾的 `delta` 相加；队尾是绝对位置就加到它上面；队尾是帧则新开一项。
- `stepFrames(n)`：与队尾的 `frames` 相加（和为 0 的项丢弃）；队尾是绝对位置就换算成「绝对位置 + n 帧」的新项；否则新开一项。
- 每个窗口（500 ms）与预算允许时发出队首一项。帧项发 `step`（`frames` 为 1 时省略字段），`|frames| > 600` 拆成多次。

**界面先行**：`ReplayController` 维护 `previewMs`（ref）：每次操作在「当前显示的位置」（`previewMs ?? 服务器 / 乐观位置`）上算出目标，立即画出；合并器发出最后一项时清掉，交给已有的 `pendingSeekMs`。帧的估计用 `1000 / 60` ms，服务器回报后修正（不超过 1 ms 级的差，不是回弹）。

**按键**（只在 `operable`）：

| 键 | 行为 |
|---|---|
| `,` / `.`（`event.code` Comma / Period，与 Shift 无关） | `stepFrames(∓1)`，按住连发会合并 |
| Shift + ← / → | `seekBy(∓1000)` |
| ← / → | `seekBy(∓10000)`（不变） |

**滚轮**（进度条与放大时间轴上，`passive: false` 监听）：一格 = 像素模式 100 px / 行模式 3 行 / 页模式 1 页，累计到一格才动；`deltaY` 与 `deltaX` 取绝对值大的（Windows 上 Shift+滚轮会变成横向）。向下 / 向右 = 往后（时间增加）。无 Shift ±1 秒，Shift ±1 帧。

**慢速拖动**（R3）：进度条拖动改为增量：按下时取指针位置；之后每次移动按 `Δx × 时长 / 轨道宽 × (Shift ? 0.1 : 1)` 累加，夹到 [0, 时长]；松开发送（同今天）。不按 Shift 时与今天的手感一致（滑块跟随指针）。

## 4. 放大时间轴（R4，布局已确认）

- `ReplayFineRuler`（`features/replay/ReplayFineRuler.tsx` + CSS），44 px 高、全宽，贴在完整栏上方，底色与栏相同 `rgba(0,0,0,0.5)`，无文字阴影。只在 `full` 且开关打开时显示；开关是时间按钮组里 `+10秒` 右侧的放大镜按钮（`data-active`）。开关状态在 App（`replayFineOpen`），会话内保持，打开时运镜面板 `bottom` 从 108 改为 152（`data-fine`）。
- 布局（左→右）：时刻 `mm:ss.fff`（20 px 粗体，可点击输入）│ 上一关键帧 │ 后退一帧 │ 标尺 │ 前进一帧 │ 下一关键帧。
- 标尺：窗口 ±5 秒，中央固定白线 + 顶部小三角；刻度 100 ms 短 / 500 ms 中 / 1 秒长并标 `mm:ss`；选中路径镜头的关键帧画菱形（颜色 `cameraKeyColor`，选中的加白边），镜头覆盖段画在底部（同主栏 `replay-camera-span`）；录像范围外变暗。
- 绘制：刻度与菱形按毫秒放在一个内层里，内层按位置 `translateX`；每帧的 `paint()`（播放时的 rAF）只改 transform 和时刻文字。刻度只生成 `[中心 ± 15 s]`，中心离开中间 10 s 时才重建（React state）。
- 拖动（磁带式：内容跟着指针走，往左拖 = 往后）：目标 = 起点 − Δx / 每毫秒像素，按 `1000/60` 量化为「起点 + 整数帧」；6 px 内有关键帧则吸附到它。拖动中经合并器 `seekTo` 实时发送（≤ 2 次 / 秒，游戏画面跟着动），松开再发最终值。没移动的单击 = 跳到点击处（同样量化与吸附）。

## 5. 输入时刻（R5）

- 纯函数 `parseDemoTime(text)`：`m:ss`、`m:ss.f` 到 `m:ss.fff`（小数右补零），分钟 0–999，秒 0–59，前后空白忽略；超过录像长度算非法。`formatDemoTimePrecise(ms)` → `mm:ss.fff`。
- 点击主栏「时间：」的数值或放大时间轴的时刻 → 原地换成输入框（预填当前 `mm:ss.fff` 并全选）。回车：合法 → `seekTo`；非法 → 不发命令，状态行显示「时间格式：分:秒.毫秒，例如 01:00.517」（或「超出录像长度」）3 秒，输入框保留并标红。Esc / 失焦取消。输入框里的按键不触发回放键（已有的 input 过滤）。
- 状态行优先级：`notice → 本地提示 → loading → load_error → 未加载 → idleHint`。

## 6. 上 / 下一个关键帧（R6）

- 纯函数 `adjacentCameraKey(keys, positionMs, direction)` 照插件 `StepKey`：下一个 = 第一个 `at_ms > 位置`，没有则最后一个；上一个 = 最后一个 `at_ms < 位置`，没有则第一个。
- 执行与面板单击一致：`onSelectKey(atMs)` + `cameraKeyGoto(shot, index)`。App 把 `gotoCameraKey` 传给 `ReplayController`（面板的 `gotoKey` 同一实现，提到 App）。没有选中路径镜头或没有关键帧时按钮禁用。
- `ReplayController` 新增 props：`cameraKeys`（选中路径镜头的 `{ index, atMs, color, selected }[]`，取代今天只给比例的 `cameraMarks` 的数据来源；主栏刻度仍由 `cameraMarks` 画）、`onGotoCameraKey`、`fineOpen`、`onToggleFine`。

## 7. 测试

- `replay-model-smoke`：合并器（帧合并、种类切换 FIFO、绝对位置清队、帧拆分、和为 0）；`parseDemoTime` / `formatDemoTimePrecise`；标尺刻度、吸附、帧量化、`adjacentCameraKey`；滚轮累计换算。
- `contract-smoke` / `protocol-schema-check`：`step` + `frames` 合法与非法（0、601、小数、多余字段），新示例 `command-replay-control-step.example.json`。
- slgo-backend：`fake-replay.test.ts` 帧步进；SLGO：`Slgo.Tests` `TickAtOffset`、`StepFrames`、`SeekToMs` 整毫秒。
- 自测：fake-plugin `--replay`，AC1–AC5 走一遍，截图。
