import type { ReplayHudComponent, ReplayHudPreset } from "../../contracts/index.ts";

/** Chinese names of the replay HUD presets (the console's English short names are the protocol values). */
export const REPLAY_HUD_PRESET_NAMES: Readonly<Record<ReplayHudPreset, string>> = {
  all: "全部显示",
  none: "全部隐藏",
  killfeed: "只留击杀信息",
  "film-pov": "拍摄·第一视角",
};

export const REPLAY_HUD_COMPONENT_NAMES: Readonly<Record<ReplayHudComponent, string>> = {
  top: "顶部比分条",
  bottom: "底部 HUD",
  killfeed: "击杀信息",
  radar: "雷达",
  messages: "消息区",
  winpanel: "结算面板",
  chat: "聊天",
  fade: "高光过渡",
  bar: "回放栏",
};

export const REPLAY_HUD_TEXT = {
  button: "HUD",
  tooltip: "HUD 显示设置",
  presets: "预设",
  custom: "自定义",
  components: "显示",
  killfeed: "击杀信息",
  killfeedAll: "全部",
  killfeedSelf: "只看本人",
  substitutes: "替代原生界面",
  crosshair: "准星",
  hitmarker: "命中标记",
  pov: "第一人称 HUD",
  povPlayer: "玩家本人",
  povSpectator: "观察者",
  stepKeep: "HUD 不变",
} as const;
