# 设计

## 数据流

```text
replay.camera ──▶ replayReducer.camera (已有) ──▶ camera/model.ts 选择器 ──▶ ReplayCameraPanel
                                                         ├──▶ ReplayController（cameraMarks：时间轴刻度 / 覆盖条）
                                                         └──▶ LiveMinimapRadar（cameraPath：折线 + 关键帧点）
ReplayCameraPanel ──camera/commands.ts──▶ App.handleReplayCommand（命令预算、pending、状态行，已有）
```

组件不解析协议载荷；`camera/model.ts` 只读 `ReplayCamera` / `ReplayDemo` 派生视图。

## 文件

| 文件 | 内容 |
|------|------|
| `src/features/replay/camera/model.ts` | 纯函数：`selectCameraPanel`（标签、选中镜头视图、关键帧行、状态）、`formatKeyTime`、`parseKeyTime`、`cameraAimOptions` / `cameraAimValue`、`cameraTargetSlot`、`cameraTimelineMarks`、`cameraRadarPath`、`KEY_COLORS` |
| `src/features/replay/camera/commands.ts` | `command.replay.camera` 构造器（每个动作一个） |
| `src/features/replay/camera/ReplayCameraPanel.tsx` / `.css` | 面板组件与样式 |
| `src/features/replay/ReplayController.tsx` / `.css` | 新 prop `cameraMarks`，在色带行画竖线与覆盖条 |
| `src/features/minimap/MinimapRadar.tsx` / `.css` | 新 prop `cameraPath`：视口内一层 SVG，折线在世界坐标（`cameraToRadar` 变换、`non-scaling-stroke`），关键帧点每帧 `worldToRadar` |
| `src/App.tsx` | 显示条件、选中关键帧状态、把派生数据传给三处 |

## 规则

- **显示条件**：`replayBarMode === "full" && !replayCatalogOpen && camera?.match_id != null && !camera.loading`
  （读取中显示面板但只有状态行）。时间轴刻度与小地图路径只在面板显示时画。
- **选中关键帧**：面板本地状态，按 `at_ms` 记（同一镜头内唯一），每次 `replay.camera` 按 `at_ms` 找回下标；改时刻时
  先把选中 `at_ms` 改成新值。命令里的 `index` 取最新 `replay.camera` 的下标（契约）。换镜头清空选中。
- **类型切换**：跟拍 = `follow { slot }`（契约：无预设时保留跟拍偏移，否则给 `behind`）；枪机位 = `follow { slot, preset: "gun" }`；
  环绕 = `orbit { center: slot }`；路径不可切回（禁用）。`slot` = `cameraTargetSlot`：镜头的跟拍 slot / 环绕中心 slot /
  看向的玩家 → 当前第一视角 → 第一个录像玩家。
- **朝向选项**（契约规则）：路径：关键帧 / 看向玩家 / 看向物体 / 看向此处；跟拍、枪机位：目标朝向 / 目标视线 / 回看目标 /
  看向玩家 / 看向物体 / 看向此处；环绕：看向玩家 / 看向物体 / 看向此处（中心为玩家时加目标朝向）。「此处」「物体」需要自由视角。
- **目标玩家**：跟拍 / 枪机位 → `follow { slot }`；环绕 → `orbit { center: slot }`；看向玩家 → `aim { slot }`；其余禁用。
- **数值编辑**：拖动期间只改本地显示，松手发一条 `key_set_value` / `follow` / `orbit` / `aim heading`（受命令预算）；
  点击不拖 = 输入框，Enter 提交、Esc 取消。本地草稿在下一份 `replay.camera` 到达时丢弃。步长：坐标 0.05 m/px、角度 0.5°/px、
  时刻 10 ms/px、偏移 0.02 m/px、半径 0.05、周期 0.1 s、高度 0.02。
- **颜色**：与插件 `ReplayCameraPathDisplay` 一致：平滑 `#ffffff`、线性 `#5999ff`、保持 `#ff9926`、切入 `#ff4040`，
  路径点 / 折线 `#ffd94d`。
- **视觉**：面板底色、边框、按钮、弹窗沿用 `ReplayController.css`（黑 0.5 底 + `useBackdropRef`、`#cccccc` 文字、
  按钮 `#ffffff03` 填充 / `#ffffff28` 悬停的换算值、弹窗 `#303030f0`），Noto Sans Replay，数字用 Stratum2 Monodigit，无阴影。
  几何：设计画布 1080 高，`right: 16px; bottom: 96 + 12px; width: 400px; max-height: 560px`，关键帧表内部滚动。
- **键盘**：面板输入框内的按键不触发控制条快捷键（`ReplayController` 已跳过 input）。

## 兼容与回滚

只增 UI；没有 `replay.camera`（旧插件 / 比赛服）时什么都不显示。回滚 = revert PR。
