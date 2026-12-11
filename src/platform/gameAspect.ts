import { useEffect } from "react";
import { gameAspectRatio, type GameAspect } from "./overlaySettings.ts";

/** Hands the declared game aspect to the native side, which sizes the overlay window to it (overlay_area.rs). */
export function useGameAspect(aspect: GameAspect) {
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("set_game_aspect", { aspect: gameAspectRatio(aspect) }))
      .catch((error: unknown) => console.error("Unable to set the game aspect", error));
  }, [aspect]);
}
