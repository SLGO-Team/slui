import assert from "node:assert/strict";
import {
  createNativeGameForegroundSource,
  createPreviewGameForegroundSource,
  foregroundLoss,
  overlayHoldsForeground,
  subscribeGameForeground,
} from "../src/platform/gameForeground.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function nativeFixture() {
  const registration = deferred();
  const snapshot = deferred();
  let callback;
  let cleanupCount = 0;
  let snapshotCount = 0;
  const source = createNativeGameForegroundSource({
    listen(listener) { callback = listener; return registration.promise; },
    getSnapshot() { snapshotCount += 1; return snapshot.promise; },
  });
  return {
    source, snapshot,
    register: () => registration.resolve(() => { cleanupCount += 1; }),
    emit: (state) => callback(state),
    get cleanupCount() { return cleanupCount; },
    get snapshotCount() { return snapshotCount; },
  };
}

const race = nativeFixture();
const observed = [];
const stop = race.source.subscribeGameForeground((state) => observed.push(state));
assert.deepEqual(observed, [{ focused: false, overGame: false, cursorFree: false, revision: 0 }]);
assert.equal(race.snapshotCount, 0, "snapshot waits for listener registration");
race.register();
await flush();
race.emit({ focused: true, overGame: true, cursorFree: false, revision: 3 });
race.snapshot.resolve({ focused: false, overGame: false, cursorFree: false, revision: 2 });
await flush();
assert.deepEqual(observed.at(-1), { focused: true, overGame: true, cursorFree: false, revision: 3 }, "late snapshot cannot revert focus");
race.emit({ focused: false, overGame: false, cursorFree: false, revision: 3 });
race.emit({ focused: false, overGame: false, cursorFree: false, revision: 1 });
assert.equal(observed.length, 2, "duplicate and old revisions are ignored");
race.emit({ focused: false, overGame: false, cursorFree: false, revision: 4 });
assert.deepEqual(observed.at(-1), { focused: false, overGame: false, cursorFree: false, revision: 4 });
stop();
stop();
race.emit({ focused: true, overGame: true, cursorFree: false, revision: 5 });
assert.equal(race.cleanupCount, 1);
assert.equal(observed.length, 3, "no delivery after disposal");

// A panel taking the foreground from the game: the game loses it, the overlay stays over the game.
const handoff = nativeFixture();
const handoffStates = [];
const stopHandoff = handoff.source.subscribeGameForeground((state) => handoffStates.push(state));
handoff.register();
await flush();
handoff.snapshot.resolve({ focused: true, overGame: true, cursorFree: false, revision: 1 });
await flush();
handoff.emit({ focused: false, overGame: true, cursorFree: false, revision: 2 });
assert.deepEqual(handoffStates.at(-1), { focused: false, overGame: true, cursorFree: false, revision: 2 }, "the overlay in front stays over the game");
handoff.emit({ focused: false, overGame: false, cursorFree: false, revision: 3 });
assert.deepEqual(handoffStates.at(-1), { focused: false, overGame: false, cursorFree: false, revision: 3 }, "another application ends it");
stopHandoff();

const initial = nativeFixture();
const initialStates = [];
const stopInitial = initial.source.subscribeGameForeground((state) => initialStates.push(state));
initial.register();
await flush();
initial.snapshot.resolve({ focused: true, overGame: true, cursorFree: false, revision: 1 });
await flush();
assert.deepEqual(initialStates, [{ focused: false, overGame: false, cursorFree: false, revision: 0 }, { focused: true, overGame: true, cursorFree: false, revision: 1 }]);
stopInitial();

const cancelled = nativeFixture();
const cancelledStates = [];
const cancel = cancelled.source.subscribeGameForeground((state) => cancelledStates.push(state));
cancel();
cancelled.register();
await flush();
assert.equal(cancelled.cleanupCount, 1, "late asynchronous registration is cleaned up");
assert.equal(cancelled.snapshotCount, 0, "disposed registration never queries native state");
assert.equal(cancelledStates.length, 1);

const queryCancelled = nativeFixture();
const queryCancelledStates = [];
const cancelQuery = queryCancelled.source.subscribeGameForeground((state) => queryCancelledStates.push(state));
queryCancelled.register();
await flush();
cancelQuery();
queryCancelled.snapshot.resolve({ focused: true, overGame: true, cursorFree: false, revision: 9 });
await flush();
assert.equal(queryCancelledStates.length, 1, "pending snapshot cannot update a disposed consumer");
assert.equal(queryCancelled.cleanupCount, 1);

const warnings = [];
const originalError = console.error;
console.error = (...args) => warnings.push(args);
try {
  const failed = nativeFixture();
  const failedStates = [];
  failed.source.subscribeGameForeground((state) => failedStates.push(state));
  failed.register();
  await flush();
  failed.emit({ focused: true, overGame: true, cursorFree: false, revision: 2 });
  failed.snapshot.reject(new Error("native query failed"));
  await flush();
  assert.deepEqual(failedStates.at(-1), { focused: false, overGame: false, cursorFree: false, revision: 3 });
  assert.equal(failed.cleanupCount, 1);
  failed.emit({ focused: true, overGame: true, cursorFree: false, revision: 4 });
  assert.equal(failedStates.at(-1).focused, false, "failed setup stays closed");

  const malformed = nativeFixture();
  const malformedStates = [];
  malformed.source.subscribeGameForeground((state) => malformedStates.push(state));
  malformed.emit({ focused: true, overGame: true, cursorFree: false, revision: Number.NaN });
  malformed.register();
  await flush();
  assert.equal(malformedStates.at(-1).focused, false);
  assert.equal(malformed.cleanupCount, 1, "malformed early event still cleans asynchronous registration");
  assert.equal(warnings.length, 2, "failures are diagnosed");
} finally {
  console.error = originalError;
}

const browserStates = [];
subscribeGameForeground((state) => browserStates.push(state))();
assert.deepEqual(browserStates, [{ focused: false, overGame: false, cursorFree: false, revision: 0 }], "preview must explicitly inject fake focus");

const preview = createPreviewGameForegroundSource(true);
const previewStates = [];
const stopPreview = preview.subscribeGameForeground((state) => previewStates.push(state));
preview.setFocused(false);
preview.setFocused(false);
preview.setFocused(true);
assert.deepEqual(previewStates, [
  { focused: true, overGame: true, cursorFree: false, revision: 1 },
  { focused: false, overGame: false, cursorFree: false, revision: 2 },
  { focused: true, overGame: true, cursorFree: false, revision: 3 },
]);
preview.setCursorFree(true);
assert.deepEqual(previewStates.at(-1), { focused: true, overGame: true, cursorFree: true, revision: 4 }, "a shown cursor over the focused game");
preview.setFocused(false);
assert.equal(previewStates.at(-1).cursorFree, false, "the cursor is the game's only while it is focused");
preview.setFocused(true);
assert.equal(previewStates.at(-1).cursorFree, true);
preview.setCursorFree(false);
assert.equal(previewStates.at(-1).cursorFree, false);
assert.equal(previewStates.length, 7);
stopPreview();
preview.setFocused(false);
assert.equal(previewStates.length, 7);
{
  // Shop and chat close on the system foreground leaving the overlay they put in front, never before it held it.
  const game = { focused: true, overGame: true };
  const overlay = { focused: false, overGame: true };
  const elsewhere = { focused: false, overGame: false };
  assert.equal(overlayHoldsForeground(overlay), true);
  assert.equal(overlayHoldsForeground(game), false);
  assert.equal(overlayHoldsForeground(elsewhere), false);
  assert.deepEqual(foregroundLoss(false, game), { held: false, lost: false, toGame: true }, "opened over the game: the switch is under way");
  assert.deepEqual(foregroundLoss(false, elsewhere), { held: false, lost: false, toGame: false }, "never held: a refused switch keeps the panel");
  const holding = foregroundLoss(false, overlay);
  assert.deepEqual(holding, { held: true, lost: false, toGame: false }, "the overlay took it");
  assert.deepEqual(foregroundLoss(holding.held, overlay), holding, "a focus bounce inside the overlay changes nothing");
  assert.deepEqual(foregroundLoss(holding.held, game), { held: true, lost: true, toGame: true }, "the game took it back");
  assert.deepEqual(foregroundLoss(holding.held, elsewhere), { held: true, lost: true, toGame: false }, "Alt+Tab to another window");
}

console.log("Game foreground subscription smoke checks passed.");
