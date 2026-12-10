import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import type { HitmarkerHit, HitmarkerStore } from "./model.ts";
import "./ReplayHud.css";

/** How long each marker shows (pop, hold, fade): design §4.6. */
export const HITMARKER_DURATION_MS = { regular: 300, blocked: 300, kill: 610 } as const;
/** A size multiplier within this range scales the marker (SL sends 0-2.55; it grows with damage). */
const MIN_SCALE = 0.7;
const MAX_SCALE = 1.4;

type Props = {
  store: HitmarkerStore;
  /** First person with the hit marker on; false drops a marker in flight. */
  active: boolean;
};

/**
 * Four 45-degree strokes around the centre (1080p units): inner radius 15, length 11, a little smaller than SL's own
 * X (user 2026-12-10; measured on a capture at the same hit: inner radius ~17.5, length ~13 at size 1).
 */
const STROKES = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => {
  const d = Math.SQRT1_2;
  return { x1: x * 15 * d, y1: y * 15 * d, x2: x * 26 * d, y2: y * 26 * d };
});

/**
 * The substitute hit marker (design §4.6, user 2026-12-10: The Finals style, like COD and Battlefield): a white X on
 * every hit of the first-person target, red and larger on a kill. Each hit restarts the animation; a kill is not
 * overwritten by the hits that arrive while it shows.
 */
export const ReplayHitmarker = memo(function ReplayHitmarker({ store, active }: Props) {
  const [hit, setHit] = useState<HitmarkerHit | null>(null);
  const hitRef = useRef<HitmarkerHit | null>(null);
  useEffect(() => {
    if (!active) {
      hitRef.current = null;
      setHit(null);
      return undefined;
    }
    return store.subscribe((next) => {
      const current = hitRef.current;
      if (current?.kind === "kill" && next.kind !== "kill" && next.atMs - current.atMs < HITMARKER_DURATION_MS.kill) return;
      hitRef.current = next;
      setHit(next);
    });
  }, [active, store]);
  useEffect(() => {
    if (hit === null) return undefined;
    const timer = window.setTimeout(() => {
      if (hitRef.current === hit) {
        hitRef.current = null;
        setHit(null);
      }
    }, HITMARKER_DURATION_MS[hit.kind]);
    return () => window.clearTimeout(timer);
  }, [hit]);
  if (!active || hit === null) return null;
  const scale = hit.kind === "kill" ? 1.3 : Math.min(MAX_SCALE, Math.max(MIN_SCALE, hit.size));
  const style = { "--hitmarker-scale": scale } as CSSProperties;
  return (
    <svg key={hit.id} className="replay-hitmarker" data-kind={hit.kind} style={style} viewBox="-30 -30 60 60" aria-hidden="true">
      <g className="replay-hitmarker__outline">
        {STROKES.map((stroke, index) => <line key={index} {...stroke} />)}
      </g>
      <g className="replay-hitmarker__strokes">
        {STROKES.map((stroke, index) => <line key={index} {...stroke} />)}
      </g>
    </svg>
  );
});
