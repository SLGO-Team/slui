# Design: replay direct click

## 1. Cursor signal (Rust, foreground thread)

The 100 ms foreground thread already samples the foreground window. While the game holds it, it also samples:

- `GetCursorInfo`: `flags & CURSOR_SHOWING` and `hCursor != null` (Unity hides the cursor with `SetCursor(NULL)` or
  `ShowCursor(false)`; either clears one of the two).
- `GetClipCursor`: a clip rect much smaller than the game window means the cursor is locked.

`game_cursor_free = game_foreground && showing && !clipped_small`. The diagnostic (R7) logs the raw values on every change
so the first live session confirms which of the two signals the game drives; the rule is kept or narrowed from that log
before the PR leaves draft. The overlay's own cursor (an arrow while the mouse is over a hit region) does not hide a lock:
Unity re-centres a locked cursor every frame, which moves it out of the region, so the next sample sees the game's.

Published to the overlay as `slgo-game-cursor { free }` on change, and kept in `GAME_CURSOR_FREE: AtomicBool`.

## 2. Hit regions (page → Rust)

New command `set_overlay_hit_regions(rects: [{x, y, w, h}])`, CSS px relative to the overlay client area, converted
with the window DPI scale on the Rust side. An empty list turns pointer mode off. The page sends the list only in pointer
mode; it measures the replay UI boxes (`[data-hit-region]` elements) with a `ResizeObserver` + on popup / layout
changes, coalesced to one call per animation frame, sent only when it changed.

Rust keeps `HIT_REGIONS: Mutex<Vec<RECT>>` (screen coords, recomputed when the overlay moves) and `OVER_REGION: AtomicBool`.

## 3. Hit testing (Rust, mouse hook)

`mouse_proc` (`WH_MOUSE_LL`) on `WM_MOUSEMOVE` / button events, only when `!interactive && GAME_CURSOR_FREE`:
`over = point in any region || (any button down && OVER_REGION)` (R6: a held button keeps the region). When `over`
changes it sends `HookEvent::HitRegion(over)`; the event thread hops to the main thread and calls
`apply_overlay_pointer_mode(over)`:

- over: clear `WS_EX_TRANSPARENT` only, keep `WS_EX_NOACTIVATE` (game keeps foreground and keyboard).
- not over: restore the passive style.

The hook itself only compares rects (a `try_lock` on the regions; on contention it keeps the last state) and never
calls window APIs, so it stays inside `LowLevelHooksTimeout`.

`apply_overlay_input_mode` (interactive on / off) wins: entering interactive clears `OVER_REGION`; leaving it reapplies
passive, and the next mouse move re-evaluates.

Risk checked in the spike (implement step 1): a WebView2 child under a `WS_EX_NOACTIVATE` top-level receives clicks
without activating it (Chromium may `SetFocus` on mousedown). If it activates, the fallback is to answer
`WM_MOUSEACTIVATE` with `MA_NOACTIVATE` on the top-level via a subclass.

## 4. Page (React)

- `App.tsx`: `gameCursorFree` state from the new event. `replayPointer = replayMode && sessionLive && !inputBlocked &&
  gameForeground && gameCursorFree && !replayControlShown && (replayBarMode === "full" || cameraPanelShown)`.
- `ReplayController` / `ReplayCameraPanel` / `ReplayFineRuler`: split `interactive` into `pointer` (mouse works:
  control || replayPointer) and `keyboard` (control only). `operable` (mouse paths, popups, tooltips, wheel, drag) uses
  `pointer`; key listeners keep `keyboard`. `data-passive` follows `pointer`.
- Keyboard-only controls (typed time, rename, number fields): in pointer mode their click calls `onTakeControl(then)`,
  which runs the F7 take path (`stepReplayBar({ type: "control-key", canTake: true })`) and opens the field after
  `replayControlShown` turns on.
- A hook `useHitRegions(enabled)` collects `[data-hit-region]` boxes and calls the command (§2).
- Idle hint text per R8.

## 5. Compatibility / rollback

No protocol change. Pointer mode is only entered with a free cursor on replay servers; reverting the commit restores the
F7-only behaviour. Spec `system-boundaries.md` gets the third input mode (passive / pointer regions / interactive) and
the new command row.

## 6. Live result (2026-12-04)

In-game test on a replay server passed (clicks, popup, drag, typed time, camera panel; the game kept the foreground).
The log confirmed the signal: spectating with a cursor reads `showing true, handle true`, clip = the whole screen;
first person / free fly reads `showing false, handle false`, clip = one point at the screen centre. The rule
`showing && handle` stays; the clip stays diagnostics only.
