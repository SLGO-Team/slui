# 回放镜头脚本：协议与运镜面板 · 设计

需求见同目录 `prd.md`。插件侧的导播机制（计划内 / 计划外切换、会话与假人、手动接管规则）见 SLGO 任务 `12-04-replay-camera-script` 的 design；本文件定 SLUI 看得到的契约与界面。

## 1. 协议（`packages/protocol/v0/README.md`「Replay camera」「Camera commands」）

### 1.1 `replay.camera` 新增字段

| 字段 | 类型 | 含义 |
|------|------|------|
| `script` | `ReplayCameraScriptStep[]`（≤ `MAX_REPLAY_CAMERA_SCRIPT_STEPS` = 64） | 本录像的镜头脚本，所有观众共享；`at_ms` 严格递增 |
| `directing` | `boolean` | 本观众按脚本播（脚本整体开关，每个观众各自的，不存盘） |

```ts
type ReplayCameraScriptTarget =
  | { kind: "shot"; shot: string }    // 必须恰好是 shots 里某条的名字
  | { kind: "player"; slot: number }  // 录像 slot（0-254）的第一视角
  | { kind: "free" };                 // 自由视角
type ReplayCameraScriptStep = { at_ms: number; target: ReplayCameraScriptTarget };
```

- 没有录像（`match_id: null`）或 `loading` 时 `script` 为空、`directing` 为 false。
- 语义：播放越过某步的时刻（上一帧 < `at_ms` ≤ 这一帧）切到它的目标；跳转后按「最后一个 `at_ms` ≤ 当前时刻的步骤」重算；第一步之前不动视角。`directing` 的观众手动切视角后插件把它置 false。
- 发布时机增补：脚本变化发给所有观众；`directing` 变化发给本人。

### 1.2 `command.replay.camera` 新增动作（都不带 `shot`、不改选中）

| `action` | 字段 | 效果 |
|---|---|---|
| `script_add` | `target` | 在当前时刻加一步（同一时刻替换） |
| `script_set_now` | `index` | 该步移到当前时刻 |
| `script_set_time` | `index`、`at_ms`（整数，夹到 0..录像长度） | 改时刻（与另一步同一时刻则拒绝） |
| `script_set_target` | `index`、`target` | 改目标 |
| `script_delete` | `index` | 删除 |
| `script_clear` | — | 清空 |
| `script_direct` | `on` | 按脚本播开 / 关（开时立即按当前时刻重算；没有步骤拒绝） |
| `script_preview` | — | 跳到第一步前 1 秒、按脚本播、播放、末尾后自动暂停（没有步骤拒绝） |

`index` 指最近收到的 `replay.camera` 的 `script`（0 起）。目标镜头不存在、slot 不在录像里、超过 64 步都拒绝。`script_preview` 先发 `replay.state`，再发 `replay.camera`，再回结果。镜头改名 → 步骤跟着改；删除镜头 → 引用它的步骤一并删除。

### 1.3 兼容

- 新 SLUI 校验时 `script` / `directing` **可缺省**（缺省 = `[]` / false），能读旧插件的载荷；类型里两者都是必填（解析后补齐）。
- 旧 SLUI 的 `replay.camera` 对象拒绝未知字段：插件先于 SLUI 上线会让旧 SLUI 收不到运镜状态。部署顺序 backend → SLUI 版本 → 插件。

### 1.4 代码

- `packages/protocol/src/index.ts`：类型、常量、`isReplayCameraScript`（递增、引用存在、slot 合法、上限）、命令校验（`script_*`）；`ReplayCamera` 加两字段，`parse` 时补缺省。
- `src/features/replay/camera/commands.ts`：`cameraScriptAdd` 等构造函数。

## 2. 面板（`src/features/replay/camera/`）

示意图（2026-12-04，`logs/camera-script/1-script-page.png`、`2-target-menu.png`，本地，不入库）。

### 2.1 标签条

`[脚本] | cam1 kestrel gunback … | ＋ | <右侧开关>`：「脚本」是标签条最左的固定标签（胶片图标 `film.svg`，右侧分隔线，不随镜头标签滚动）。选中「脚本」显示脚本页，右侧开关是「按脚本播」；选中镜头显示原来的镜头页，右侧仍是「镜头视角」。选中哪页只在 SLUI 本地记（不发命令）。

### 2.2 脚本页（自上而下）

1. **状态行**（有才显示，沿用 `replay-campanel__status`）：「脚本已停：你手动切了视角」（`directing` 由 true 变 false 且不是本面板关的）、或插件拒绝的原因。
2. **小节头**：`步骤 n / 64`，右侧「清空」（两次确认，同关键帧的清空）。
3. **步骤表**（沿用关键帧行 26 px）：序号、时刻（Stratum2 Monodigit）、目标（镜头：摄像机图标 + 名字；玩家：阵营色名字 + 灰色小字「第一视角」；自由视角：文字），行尾 `⋯` 菜单（设为此刻、删除）。播放头所在的当前步：左侧 2 px 白条 + 行尾播放三角。单击行：跳到该步时刻（`command.replay.seek` 整毫秒，暂停）并选中。
4. **编辑区**（选中步骤时）：标题「步骤 n」；「时刻」数值框（拖动按帧 1000/60 ms 步进、点击输入 mm:ss.fff，提交 `script_set_time`）+「设为此刻」按钮（`script_set_now`）；「目标」下拉（菜单分组：镜头 / 第一视角（阵营色）/ 自由视角，当前项加粗，提交 `script_set_target`）。没选中时显示「单击步骤跳转并编辑」。
5. **底部**：「＋ 加一步」（主按钮，`script_add`，目标取你此刻看的：`camera.viewing` → 该镜头；`pov_slot` → 该玩家；否则自由视角）、「▶ 预览脚本」（`script_preview`）。

### 2.3 时间轴切点

- **回放栏**（`.replay-slider-row`，面板打开且有步骤时）：每步一条 2 px 白线（高 34 px，自轨道上方到轨道）顶端一个 10 px 向下小三角；选中的步骤 4 px。在镜头页同时显示选中镜头的关键帧刻度（原样）；在脚本页只显示切点。脚本一般只占十几秒，在整局尺度上会挤成一簇，细看用放大时间轴。
- **放大时间轴**：每步一条全高 2 px 白线，线右上角小标签「序号 · 目标」（12 px，`rgba(0,0,0,0.6)` 底，玩家名阵营色，自由视角写「自由」）；选中的 4 px。拖动吸附（与关键帧同一个 `snapToKey`，切点与关键帧一起参与）。脚本页时左右的「上 / 下一个」按钮在步骤间跳（提示文字改为「上一步 / 下一步」），镜头页仍跳关键帧。

### 2.4 模型（纯函数，`camera/model.ts`，有单测）

- `selectScriptPanel(camera, positionMs, selectedStepAtMs)` → 行（序号、时刻文本、目标显示、是否当前、是否选中）、加一步的目标、状态。
- `scriptCurrentIndex(script, positionMs)`：最后一个 `at_ms ≤ position`。
- `scriptTimelineMarks(script, durationMs, selected)`、`scriptFineMarks(script, selected, nameOf)`。
- `scriptAddTarget(camera, povSlot)`。
- 选中步骤按 `at_ms` 记（与关键帧选中同一做法，`App` 持有，时间轴与面板共用）。

## 3. 视觉规范

- 新元素全部复用面板现有类（行、标签、数值框、下拉、菜单、按钮）；新增的只有：脚本标签图标、当前步标记、切点线与小标签、菜单分组标题与分隔线（`#9a9a9a` 12 px 标题、`rgba(255,255,255,0.16)` 1 px 线）。
- 不加文字阴影；颜色沿用 §17 的半透明白与阵营色。
- `cs2-visual-replication.md` §17 补「脚本页」「切点」；`system-boundaries` 补 `replay.camera` 的脚本字段与 `script_*` 命令归属（插件权威，SLUI 只显示与编辑）。

## 4. 自测

fake-plugin `--replay`（slgo-backend 的 fake-replay-camera 实现脚本与按脚本播的状态切换）：AC2–AC4 逐项；无头 Edge 1920×1080 截图。
