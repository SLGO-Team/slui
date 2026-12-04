// Direct click on the replay UI while the game shows its cursor (task 12-04-replay-direct-click,
// src-tauri/src/pointer_regions.rs).
//
// The passive overlay window is click-through as a whole. While direct click is on, the page sends the boxes of the
// elements marked `data-hit-region` (the replay bar, its popups and zoomed timeline, the camera panel and its menus);
// Rust then lets the mouse into the overlay only over them, without the foreground. The boxes are measured on an
// interval while it is on (a popup opens after a click, long before the cursor reaches it) and sent only when they
// changed; turning it off sends an empty list once.

import { useEffect } from "react";

/** Overlay CSS px, whole pixels. */
export type HitRegion = Readonly<{ x: number; y: number; w: number; h: number }>;

export const HIT_REGION_SELECTOR = "[data-hit-region]";
const MEASURE_MS = 100;

/** The marked elements' boxes, rounded outward to whole px; empty boxes are skipped. */
export function measureHitRegions(elements: Iterable<Pick<Element, "getBoundingClientRect">>): HitRegion[] {
  const regions: HitRegion[] = [];
  for (const element of elements) {
    const box = element.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) continue;
    const x = Math.floor(box.left);
    const y = Math.floor(box.top);
    regions.push({ x, y, w: Math.ceil(box.right) - x, h: Math.ceil(box.bottom) - y });
  }
  return regions;
}

export function sameHitRegions(a: readonly HitRegion[], b: readonly HitRegion[]): boolean {
  return a.length === b.length && a.every((region, index) => {
    const other = b[index];
    return region.x === other.x && region.y === other.y && region.w === other.w && region.h === other.h;
  });
}

/** While `enabled`, keeps Rust's box list equal to the page's marked elements; off, clears it. */
export function useOverlayHitRegions(enabled: boolean, send: (regions: readonly HitRegion[]) => void): void {
  useEffect(() => {
    if (!enabled) return undefined;
    let sent: readonly HitRegion[] = [];
    const measure = () => {
      const regions = measureHitRegions(document.querySelectorAll(HIT_REGION_SELECTOR));
      if (sameHitRegions(regions, sent)) return;
      sent = regions;
      send(regions);
    };
    measure();
    const timer = window.setInterval(measure, MEASURE_MS);
    return () => {
      window.clearInterval(timer);
      if (sent.length > 0) send([]);
    };
  }, [enabled, send]);
}
