# Replay camera editor design

## Command ownership

The SLGO plugin owns the durable shot and publishes the authoritative snapshot. SLUI sends one named-shot command per action and derives the displayed selection and fields from that snapshot. The sidecar validates the client command with the shared protocol and forwards it via IPC. Its development simulator mirrors plugin behavior for local testing.

## Path conversion

Add a named-shot `set_path` action. Set the existing shot's position and default aim to path, then use the usual selection, save, and publication flow. Keep the original object, name, keyframes, and script references. Continue using `aim: "path"` to change orientation on a shot already in path mode. Cover empty path at conversion and verify what a viewer sees until that path has a key.

## Presets and targets

Keep `follow` with an explicit preset for direct selection. It updates mode, offsets, smoothing, and aim together in the plugin. Switching from mount to follow applies `behind`. The plugin assigns a fresh follow shot its current recorded POV, a bound player, or a player from the recording. Camera target commands validate full recording membership in addition to current bindings. The panel preserves a configured slot even when the UI's roster omits it and lets the user explicitly choose a different target.

## Orbit parameters

Add a named-shot `orbit_set` action taking at least one of `radius`, `period`, or `height`. Apply only supplied fields to an existing orbit after validating the whole patch. Retain its center, aim, phase origin, and smoothing. Keep the existing `orbit` command for creating or re-centering an orbit. Editing an existing orbit requires neither a new target nor a free-camera position. Use the persisted camera file's allowed ranges for the new action and keep the UI readers, clamping, and validators aligned with that contract. Bind number-field drafts to the identity of the edit target so a switched shot cannot inherit a draft.

## Compatibility and rollout

Both actions are additive command changes. Keep the `replay.camera` snapshot and persisted file shapes as they are. Update the plugin and sidecar to recognize the new actions before a client uses them. Independent rollback of the client restores its prior controls. Older clients still use the current commands with the upgraded plugin and sidecar. Game playback against a loaded recording is needed to verify live input and publication behavior.
