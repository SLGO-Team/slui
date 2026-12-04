# 回放 UI 在游戏显示鼠标时可直接点击

## Goal

On a replay server, when the game shows its own mouse cursor (spectating), the demo bar and the camera panel can be
used with the mouse directly, without pressing the replay control key (F7) first. The game keeps the foreground and the
keyboard; F7 stays for keyboard control.

## Background

Today the overlay window is click-through as a whole (`WS_EX_TRANSPARENT | WS_EX_NOACTIVATE`) unless a UI holds input
(`overlayInteractive`). The full bar and camera panel render `data-passive` and drop pointer input unless
`replayControlShown` (F7). So a click on the bar while the game cursor is visible falls through to the game.

## Requirements

- R1 Cursor state. SLUI knows whether the game currently shows a free cursor, from the OS (the authoritative record of
  the cursor), not from a guess about the game's state. The exact signal is settled by a diagnostic first (R7).
- R2 Direct-click mode ("pointer mode") is on while all hold: replay mode, session live, input not blocked, the game
  holds the foreground, the game cursor is free, the full bar or the camera panel is on screen, and F7 control is off.
- R3 In pointer mode only the replay UI's own boxes take the mouse (bar, zoomed timeline, open popups, camera panel);
  everywhere else stays click-through to the game. The overlay never takes the foreground or the keyboard in this mode.
- R4 Everything the mouse does under F7 works in pointer mode: buttons, popups (players / rounds), tooltips, timeline
  click and drag, zoomed-timeline drag, wheel seek, camera panel buttons, menus and key rows.
- R5 A control that needs the keyboard (the bar's typed time, the camera panel's rename and number fields) takes
  control on click, exactly as if F7 had been pressed, and opens with the field focused. Esc / F7 give it back as today.
- R6 A drag started in pointer mode keeps the mouse until the button is released, even when the cursor leaves the UI.
- R7 Diagnostics: log the sampled cursor signal on each change (with the game foreground flag) so a live session shows
  what the game does in spectate, first person, free camera, menus.
- R8 The idle hint 「按 F7 操作回放」 shows only while the cursor is locked (pointer mode off); with a free cursor it reads
  「按 F7 用键盘操作回放」.
- R9 Match servers and every other panel (shop, chat, scoreboard, team select) are unchanged.

## Acceptance Criteria

- [ ] In game, spectating on a replay server with the cursor visible: clicking play / pause, a round mark, the player
      popup and a camera panel button works without F7; the game keeps the foreground (no minimize, keyboard still
      moves the game).
- [ ] Clicking outside the replay UI still reaches the game.
- [ ] With the cursor locked (first person / free fly), the bar is click-through as today.
- [ ] Clicking the typed-time field takes control and focuses the field; Esc gives control back.
- [ ] Dragging the timeline out of the bar keeps seeking until release.
- [ ] Cursor-signal log lines appear for each state change in the live session.
- [ ] `npm test`, clippy `-D warnings` and workspace tests pass.

## Out of scope

- Keyboard shortcuts of the bar without F7.
- Pointer mode for panels other than the replay UI.
