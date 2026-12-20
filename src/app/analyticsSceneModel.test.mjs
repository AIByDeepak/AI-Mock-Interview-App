import test from "node:test";
import assert from "node:assert/strict";
import { MAX_ANALYTICS_SCENE_BARS, prepareAnalyticsBars } from "./analyticsSceneModel.mjs";

test("analytics scene geometry uses only positive recorded counts and is capped", () => {
  const result = prepareAnalyticsBars([
    { mode: "Backend Engineering", count: 4 },
    { mode: "Coding", count: 2 },
    { mode: "Empty", count: 0 },
    { mode: "Invalid", count: Infinity },
    ...Array.from({ length: 10 }, (_, index) => ({ mode: `Mode ${index}`, count: index + 1 })),
  ]);
  assert.equal(result.length, MAX_ANALYTICS_SCENE_BARS);
  assert.deepEqual(result[0], { mode: "Backend Engineering", count: 4, height: 1.6 });
  assert.ok(result.every((bar) => Number.isFinite(bar.height) && bar.height > 0 && bar.height <= 1.6));
  assert.equal(result.some((bar) => bar.mode === "Empty" || bar.mode === "Invalid"), false);
});

test("analytics scene returns no bars for malformed or empty history", () => {
  assert.deepEqual(prepareAnalyticsBars(null), []);
  assert.deepEqual(prepareAnalyticsBars([{ mode: "No count", count: 1.2 }]), []);
  assert.deepEqual(prepareAnalyticsBars([{ mode: "DSA", count: 3 }], 0), []);
});
