import { memo } from "react";
import "./ReplayHud.css";

type Props = {
  /** The target holds something SL draws a crosshair for (plugin's rules); false fades it out like SL's aim-down-sights. */
  shown: boolean;
  /** First person on a living target with the crosshair on; false removes it at once (switching away, death). */
  active: boolean;
};

/**
 * The substitute crosshair for filming first person with the game's HUD hidden (task 12-04-replay-hud-visibility,
 * design §4.5): SL's small green dot, centred on the game. SL fades it out while aiming; here 100 ms.
 */
export const ReplayCrosshair = memo(function ReplayCrosshair({ shown, active }: Props) {
  if (!active) return null;
  return <div className="replay-crosshair" data-shown={shown || undefined} aria-hidden="true" />;
});
