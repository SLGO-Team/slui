# Replay camera editor implementation plan

1. Review the frontend, plugin, and sidecar specs before editing. Verify the recording and repo setup for an end-to-end replay session. Extend a regression test to exercise direct preset application and check the received state, then use the result to target the underlying defect.
2. Add `set_path` and `orbit_set` to the SLUI protocol types, strict parser, schema, documentation, and contract smoke tests. Verify invalid fields, empty parameter patches, and numeric range boundaries.
3. Wire the two commands through the SLGO IPC parser and dispatcher into the camera service. Preserve shot identity and keyframes on path conversion. Apply orbit edits atomically and preserve the playback and target state. Cover conversion, blank paths, preset application, and orbit patches in plugin tests.
4. Update sidecar IPC documentation, fixtures, and the replay simulator. Check command forwarding and simulator behavior with the sidecar tests. Follow the sibling repo conventions for validating dependencies and landing changes.
5. Wire the panel's type and parameter controls to the new commands. Use a real recorded target for fresh follow shots and verify the preset matrix end to end. Address any selection, drag, or snapshot problem that reproduces the reported interactions.
6. Run SLUI `npm run lint`, `npm test`, and the production build, the backend `bun run lint` and `bun test`, and the targeted SLGO replay-camera and IPC tests. Recheck the three acceptance scenarios through the UI with a replay source. Record any portion that requires a live game session to verify.
7. Review the final cross-repository diff and document the new command semantics. Land the compatible plugin and sidecar changes alongside the client change following their repository workflows. Use the protected-main PR flow in SLUI.

Verify the negotiated command shapes in the shared protocol, C# parser, and simulator together before advancing to UI validation. The plugin and sidecar can be made compatible ahead of the client, which is the first rollback point if integration fails.

## Verification

- SLUI audit, type checks, smoke tests, and production build passed.
- Chromium exercised the panel against the sidecar simulator, including type round trips, all direct preset pairs shown by the UI, all orbit center types, and a rapid change followed by a return to the original value before the snapshot arrived.
- SLGO passed all 3,860 NUnit tests. Sidecar lint and all 1,263 runnable Bun tests passed. Twenty-eight database tests were skipped without PostgreSQL.
- The exact previously failing preset pairs and the game overlay's native input path still need live replay verification. The plugin and sidecar must be deployed before the client starts sending the new commands.
