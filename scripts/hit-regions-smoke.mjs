import assert from "node:assert/strict";
import { measureHitRegions, sameHitRegions } from "../src/platform/hitRegions.ts";

// Direct click on the replay UI (task 12-04-replay-direct-click): the marked elements' boxes in whole overlay px.
const box = (left, top, width, height) => ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) });

assert.deepEqual(measureHitRegions([box(10.4, 20.6, 100.2, 30)]), [{ x: 10, y: 20, w: 101, h: 31 }], "rounded outward");
assert.deepEqual(measureHitRegions([box(0, 0, 0, 10), box(0, 0, 10, 0), box(5, 5, 10, 10)]), [{ x: 5, y: 5, w: 10, h: 10 }], "empty boxes are skipped");
assert.deepEqual(measureHitRegions([]), []);

const a = [{ x: 1, y: 2, w: 3, h: 4 }];
assert.equal(sameHitRegions(a, [{ x: 1, y: 2, w: 3, h: 4 }]), true);
assert.equal(sameHitRegions(a, [{ x: 1, y: 2, w: 3, h: 5 }]), false);
assert.equal(sameHitRegions(a, []), false);
assert.equal(sameHitRegions([], []), true);

console.log("Hit regions smoke checks passed.");
