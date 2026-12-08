# Fix replay camera editor interactions

## Goal

Let replay editors change the type, preset, and orbit parameters of an existing shot directly from the camera panel.

## Requirements

- **R1 — Change shot type in place.** Allow a follow, mount, or orbit shot to become a path shot with or without existing keyframes. Keep the shot name, stored keyframes, and any script references. Switching to follow or mount must apply the requested position type. The existing panel disables the return to path and sends a preset-free follow command that keeps mount mode. See `src/features/replay/camera/ReplayCameraPanel.tsx:231`, `:396`, and `../SLGO/SLGO/Features/Demo/Replay/Camera/ReplayCameraService.cs:1088`.
- **R2 — Apply a preset directly.** Each visible follow or mount preset must apply on the first click from any other preset in that group with an available recorded target. Keep an existing valid target. If a newly created follow shot has no usable target, use the current recorded POV or an available recorded player, and make the missing-target state clear when there are no recorded players. The exact failing preset pairs have not yet been reproduced in the game client. See `src/features/replay/camera/ReplayCameraPanel.tsx:420` and `../SLGO/SLGO/Features/Demo/Replay/Camera/ReplayCameraService.cs:552`, `:1069`.
- **R3 — Edit orbit parameters at the existing center.** Make radius, period, and height editable for new and existing orbits, including fixed-point, player, and object centers. Changing one number must preserve the other numbers, center, aim, and phase origin. Current orbit creation captures a fixed point from the free camera, while the panel only enables coordinates for player centers. See `src/features/replay/camera/ReplayCameraPanel.tsx:630` and `../SLGO/SLGO/Features/Demo/Replay/Camera/ReplayCameraService.cs:578`, `:1141`.

## Acceptance criteria

- [x] R1: A path shot with multiple keys can switch to follow, mount, or orbit and return to path in the same tab. It restores its key list and path indications on the timeline and minimap, and script steps still reference it. A shot with zero keys can become a path and add its first key from free view.
- [x] R2: Exercise all ordered preset pairs within follow and mount in the UI and verify the resulting preset, offsets, aim, and target against the authoritative snapshot. Cover a newly created follow shot and a mount-to-follow type change. No intermediate preset is needed.
- [x] R3: Create a fixed-point orbit in free view and edit all three numeric fields by clicking and typing or by dragging, including while viewing the shot. The updated values are returned in the snapshot, with the same center, aim, and phase. Repeat with player and object centers, and verify rapid edits to different fields preserve both edits.

## Scope

The work includes the SLUI camera panel and protocol, the SLGO plugin, and the sidecar IPC contract and replay simulator for the affected commands. Existing camera files and event payloads remain compatible. Camera playback algorithms, new presets, script editing features, and panel redesign are outside the scope of the repair.
