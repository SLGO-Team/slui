import { memo, useState, type CSSProperties } from "react";
import { useBackdropRef } from "../../platform/backdrop.ts";
import { useClockSelector } from "../../shared/clock.ts";
import { useHudTime } from "../../shared/hudTime.ts";
import { useOverlayScale } from "../../shared/overlay.ts";
import { killfeedNoticeTiming, sameKillfeedTime, type KillfeedNoticeView } from "./model.ts";
import { KILLFEED_ASSIST_ICONS, KILLFEED_BLIND_ICON, KILLFEED_HEADSHOT_ICON, KILLFEED_SUICIDE_ICON, type KillfeedPlayerView } from "./presentation.ts";
import "./KillFeed.css";

function Name({ player }: { player: KillfeedPlayerView }) {
  return <span className="killfeed__name" style={{ color: player.color }}>{player.name}</span>;
}

type NoticeProps = { view: KillfeedNoticeView; still: boolean };

function Notice({ view, still }: NoticeProps) {
  // The entry's times are HUD time (recording time on a demo replay server); the parent re-mounts the notice when the
  // HUD clock's rate changes, so the timing fixed here always matches the current rate.
  const time = useHudTime();
  const [timing] = useState(() => killfeedNoticeTiming(view, time.now(), time.rate));
  // .DeathNoticeBG (plain, victim, killer) has `world-blur: hudWorldBlur`.
  const notice = useBackdropRef();
  // The fade-out starts at the entry's own time, not on the next 250 ms UI tick; a negative delay starts it part-way.
  const style = {
    "--killfeed-fade-delay": `${timing.fadeDelayMs}ms`,
    "--killfeed-fade-duration": `${timing.fadeDurationMs}ms`,
    ...(timing.paused ? { animationPlayState: "paused" } : {}),
  } as CSSProperties;
  const entering = !still && timing.entering;
  const classes = [
    "killfeed__notice",
    view.viewer === "killer" ? "killfeed__notice--killer" : "",
    view.viewer === "victim" ? "killfeed__notice--victim" : "",
    still ? "" : "killfeed__notice--timed",
    entering ? "killfeed__notice--enter" : "",
  ].filter(Boolean).join(" ");
  return (
    <div ref={notice} className={classes} data-killfeed-entry={view.id} data-viewer={view.viewer ?? undefined} style={style}>
      <div className="killfeed__content">
        {/* CS2 huddeathnotice.xml order: AttackerBlindIcon, killer, `+` [assist icon] assister, weapon, HeadShot, Suicide, victim. */}
        {view.attackerBlind ? <img className="killfeed__icon killfeed__blind" src={KILLFEED_BLIND_ICON} alt="" /> : null}
        {view.killer ? <Name player={view.killer} /> : null}
        {view.assister ? (
          <>
            <span className="killfeed__plus">+</span>
            {view.assistKind ? <img className="killfeed__icon killfeed__assist" data-assist-kind={view.assistKind} src={KILLFEED_ASSIST_ICONS[view.assistKind]} alt="" /> : null}
            <Name player={view.assister} />
          </>
        ) : null}
        {view.weaponIcon ? <img className="killfeed__icon killfeed__weapon" src={view.weaponIcon} alt="" /> : null}
        {view.headshot ? <img className="killfeed__icon killfeed__headshot" src={KILLFEED_HEADSHOT_ICON} alt="" /> : null}
        {view.suicide ? <img className="killfeed__icon killfeed__suicide" src={KILLFEED_SUICIDE_ICON} alt="" /> : null}
        <Name player={view.victim} />
      </div>
    </div>
  );
}

export type KillFeedProps = {
  /** The notices at a time (selectKillfeed), selected here on the overlay clock. */
  noticesAt: (nowMs: number) => readonly KillfeedNoticeView[];
  /** Debug captures: no enter or fade animation, so a still frame is deterministic. */
  still?: boolean;
};

/**
 * CS2 `CSGOHudDeathNotice` (huddeathnotice.xml / huddeathnotice.css) on the 1920x1080 overlay canvas: notices stack
 * down from the top-right corner, oldest on top.
 */
export const KillFeed = memo(function KillFeed({ noticesAt, still = false }: KillFeedProps) {
  const notices = useClockSelector(noticesAt, sameKillfeedTime);
  const scale = useOverlayScale();
  const { epoch } = useHudTime();
  if (notices.length === 0) return null;
  return (
    <section className="killfeed-overlay" aria-label="击杀信息">
      <div className="killfeed-canvas" style={{ "--killfeed-scale": scale } as CSSProperties}>
        <div className="killfeed">
          {notices.map((view) => <Notice key={`${view.id}:${epoch}`} view={view} still={still} />)}
        </div>
      </div>
    </section>
  );
});
