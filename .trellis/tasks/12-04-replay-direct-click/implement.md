# Implement: replay direct click

1. Spike (dev build, stand-in or real game): cursor-signal diagnostic log (design §1) + manual pointer style on a fixed
   rect; confirm the WebView2 click does not activate the overlay. Gate: no activation, signal changes with the cursor.
   Fallback `WM_MOUSEACTIVATE` subclass if it activates.
2. Rust: `GAME_CURSOR_FREE` sampling + `slgo-game-cursor` event; `set_overlay_hit_regions`; hook hit test +
   `HookEvent::HitRegion`; `apply_overlay_pointer_mode`; interplay with `apply_overlay_input_mode`. Register the command
   in `app-commands.rs`. Unit tests for the rect / held-button decision (pure function).
3. Page: platform adapter for the event and command (+ desktop-adapters smoke); `useHitRegions`; `replayPointer` in
   `App.tsx`; split `pointer` / `keyboard` in ReplayController, ReplayFineRuler, ReplayCameraPanel; take-control on
   keyboard fields; idle hint.
4. Smoke tests: replay model / adapters for the derived pointer flag and hint.
5. Checks: `npm test`; `cargo clippy --workspace --all-targets -- -D warnings` (as ci.yml); `cargo test --workspace`.
6. Live test in game with the user (acceptance list in prd.md); adjust the cursor rule from the log.
7. Spec update (`system-boundaries.md` input modes + command table), finish-work, PR.

Rollback point: steps 2-3 land in one commit; revert it to return to F7-only.
