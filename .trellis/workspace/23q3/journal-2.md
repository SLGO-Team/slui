# Journal - 23q3 (Part 2)

> Continuation from `journal-1.md` (archived at ~2000 lines)
> Started: 2026-11-25

---



## Session 86: Toolchain checks and silent install guards
<!-- trellis-session: v=2 fp=e7509f333af58801 -->

**Date**: 2026-11-25
**Task**: Toolchain checks and silent install guards
**Branch**: `fix/toolchain-and-silent-install`

### Summary

mock-boundary-check now catches export-from re-exports, side-effect and dynamic imports (self-tested matcher) and resolves its root with fileURLToPath (verified under a path with spaces and CJK). generate-licenses checks every installed version and lists one entry per name+license+text (output unchanged today; extraneous packages skipped). SLUI-Setup /S refuses a downgrade or a /D= beside the installed SLUI (exit 2) and runs the wizard's verify after NSIS exits 0. Installer tests added; not run live (would replace the installed SLUI).

### Git Commits

| Hash | Message |
|------|---------|
| `148f04f` | fix(installer): keep the wizard's guards on silent installs; tighten mock and license checks |

### Status

[OK] **Completed**


## Session 87: Minimap audit: map-blend hue on seams
<!-- trellis-session: v=2 fp=6451ab97c353660b -->

**Date**: 2026-11-25
**Task**: Minimap audit: map-blend hue on seams
**Branch**: `test/minimap-audit-blend-hue`

### Summary

minimap-visual-audit stopped at map-blend a=0 offHue on this PC in pre- and post-#122 builds: one room-seam pixel where the lift layer (own composited group) antialiases at coverage 0.75 vs the base map's 0.91, mixing the map colour into on-off with no blend error. The hue check now judges pixels flat in both shots (asserted >50%, ~80%); edge pixels keep the range check and are reported as edgeOffHue. Full audit passes (76 checks, 172 shots); a deliberately wrong blend colour still fails.

### Git Commits

| Hash | Message |
|------|---------|
| `81e4ef4` | test(minimap): judge the map-blend hue where both renders cover alike |

### Status

[OK] **Completed**


## Session 88: 回放运镜面板
<!-- trellis-session: v=2 fp=ca62300ad4e3c15c -->

**Date**: 2026-12-03
**Task**: 回放运镜面板
**Branch**: `feat/replay-camera-panel`

### Summary

SLUI 回放运镜面板：右侧停靠的镜头面板（标签、镜头视角、类型/朝向/目标/预设/投掷物、关键帧表与行尾菜单、拖动或输入的数值编辑、打关键帧/预览/显示轨迹），时间轴关键帧竖线与覆盖条，小地图镜头折线与带序号菱形关键帧；对 fake-plugin --replay 逐项联调通过；spec cs2-visual-replication §17、minimap 补规则。

### Git Commits

| Hash | Message |
|------|---------|
| `8e4c0f4` | feat(replay): camera panel, timeline key marks and minimap camera path |

### Status

[OK] **Completed**


## Session 89: 回放操控键：显示与操控分离
<!-- trellis-session: v=2 fp=6d5be0b932a717c1 -->

**Date**: 2026-12-03
**Task**: 回放操控键：显示与操控分离
**Branch**: `feat/replay-input-control`

### Summary

F6 只切回放栏显示（简洁/完整/隐藏），新增可设置的回放操控键 F7 接管/交还鼠标键盘且界面不变；Esc、失去前台、输入阻止只交还操控；交还时关菜单、取消改名与未提交的拖动；完整栏未操控时提示按 F7；设置页、Rust 钩子、备选键规则；字母键在输入框里才算打字。同时建父任务与精细定位子任务（PRD）。fake-plugin --replay 自测 AC1-AC6 通过。

### Git Commits

| Hash | Message |
|------|---------|
| `d93a633` | feat(replay): separate the demo bar's display and control keys |

### Status

[OK] **Completed**


## Session 90: 回放精细定位：逐帧、放大时间轴与协议 step frames
<!-- trellis-session: v=2 fp=d4ab795bfed4734f -->

**Date**: 2026-12-04
**Task**: 回放精细定位：逐帧、放大时间轴与协议 step frames
**Branch**: `feat/replay-fine-seek`

### Summary

SLUI 精细定位（, . 逐帧、Shift+←→ 1 秒、滚轮、Shift 慢拖、±5 秒放大时间轴吸附关键帧、输入 mm:ss.fff、上/下关键帧）；协议 step 加 frames、seek position_ms 覆盖整毫秒；fake-replay 与 SLGO 插件同步实现（本地分支）；子任务与父任务 12-03-replay-control-ux 归档

### Git Commits

| Hash | Message |
|------|---------|
| `5457d1c` | feat(replay): fine seek — frame steps, zoomed timeline, typed time and camera key jumps |

### Status

[OK] **Completed**


## Session 91: Replay camera script: protocol and panel
<!-- trellis-session: v=2 fp=a2a125dbf9a60fac -->

**Date**: 2026-12-04
**Task**: Replay camera script: protocol and panel
**Branch**: `feat/replay-camera-script`

### Summary

SLUI 侧回放镜头脚本（SLGO R19）：协议 replay.camera 带 script / directing、command.replay.camera script_* 动作（旧载荷缺省为空 / false）；运镜面板「脚本」页（步骤表、当前步标记、时刻编辑与设为此刻、目标下拉、加一步、预览脚本、按脚本播开关与手动接管提示）；回放栏与放大时间轴切点、吸附与上 / 下步跳转；按脚本播时下一击杀只跳转。对 fake-plugin --replay 联调通过；SLGO 插件与 slgo-backend 在各自分支、合入本地 main。

### Git Commits

| Hash | Message |
|------|---------|
| `6d9cc7c` | feat(replay): camera script — protocol script and directing, script page in the camera panel, cut points on the timelines |

### Status

[OK] **Completed**


## Session 92: 回放 UI 直接点击
<!-- trellis-session: v=2 fp=c7f585ba9d709b25 -->

**Date**: 2026-12-04
**Task**: 回放 UI 直接点击
**Branch**: `feat/replay-direct-click`

### Summary

观战时游戏显示鼠标，回放条与运镜面板无需 F7 即可直接点击：被动悬浮窗只在 data-hit-region 区域清除 WS_EX_TRANSPARENT（保留 NOACTIVATE，不抢前台），光标信号取 GetCursorInfo；文本框点开自动接管键盘。游戏内实测通过，日志确认观战 showing/handle=true、锁定时均 false。

### Git Commits

| Hash | Message |
|------|---------|
| `e2d790e` | feat(replay): click the replay UI directly while the game shows its cursor |
| `cbab86b` | docs(task): record the replay direct click live result |

### Status

[OK] **Completed**


## Session 93: 修复回放运镜编辑交互
<!-- trellis-session: v=2 fp=4e5f2c3a60057221 -->

**Date**: 2026-12-08
**Task**: 修复回放运镜编辑交互
**Branch**: `fix/replay-camera-editor-interactions`

### Summary

允许原镜头切回路径，修复跟拍目标校验并支持环绕数值原地编辑。客户端、插件、sidecar 和本地 Chromium 模拟回放验证通过。正式回放服仍待部署后验收。

### Git Commits

| Hash | Message |
|------|---------|
| `90a0929` | fix(replay): 修复运镜类型、预设和环绕参数交互 |

### Status

[OK] **Completed**


## Session 94: 回放 HUD 显示控制实机联调
<!-- trellis-session: v=2 fp=fd44931aa2f0d04b -->

**Date**: 2026-12-11
**Task**: 回放 HUD 显示控制实机联调
**Branch**: `feat/replay-hud-visibility`

### Summary

回放 HUD 设置（四预设、组件开关、击杀信息只看本人、替代准星与命中标记、镜头脚本步骤预设、玩家第一人称 HUD）本地 dev 客户端连生产实测通过；准星改白、命中 X 调到原生约 86%、第一人称 HUD 默认观察者；命中标记相对原生 -3~+1 帧（60 fps），测不出额外延迟。

### Git Commits

| Hash | Message |
|------|---------|
| `6528555` | feat(replay): replay HUD settings, substitute crosshair and hit marker |
| `88fbf4d` | chore(trellis): replay HUD settings task record and spec notes |
| `25ebcdd` | fix(replay): white crosshair dot, larger hit marker, hit marker latency record |
| `4ae5c03` | fix(replay): first-person HUD defaults to the spectator style |
| `f4efc32` | chore(trellis): replay HUD live test record |

### Status

[OK] **Completed**


## Session 95: Game aspect ratio setting for the overlay
<!-- trellis-session: v=2 fp=0d451306b4b9fc57 -->

**Date**: 2026-12-11
**Task**: Game aspect ratio setting for the overlay
**Branch**: `feat/game-aspect-ratio`

### Summary

系统设置新增「游戏画面比例」(铺满/16:9/16:10/4:3)；覆盖层改为对齐游戏客户区内声明比例的最大居中矩形，16:10 笔记本跑 16:9 时不再盖到黑边。用户笔记本实测通过。PR #145。

### Git Commits

| Hash | Message |
|------|---------|
| `cb689b7` | feat(overlay): game aspect setting keeps the overlay off letterbox bars |
| `4d3412d` | chore(task): game aspect live test record |

### Status

[OK] **Completed**
