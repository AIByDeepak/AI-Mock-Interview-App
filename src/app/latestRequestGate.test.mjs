import test from "node:test";
import assert from "node:assert/strict";
import { createLatestRequestGate } from "./latestRequestGate.mjs";

test("only the latest started request can publish its result", () => {
  const gate = createLatestRequestGate();
  const first = gate.begin();
  const second = gate.begin();

  assert.equal(gate.isCurrent(first), false);
  assert.equal(gate.isCurrent(second), true);
});

test("editing or replacing source material invalidates pending results", () => {
  const gate = createLatestRequestGate();
  const request = gate.begin();

  gate.invalidate();

  assert.equal(gate.isCurrent(request), false);
});
