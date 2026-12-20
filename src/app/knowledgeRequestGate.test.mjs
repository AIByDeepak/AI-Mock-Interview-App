import test from "node:test";
import assert from "node:assert/strict";
import { createKnowledgeRequestGate } from "./knowledgeRequestGate.mjs";

test("a newer knowledge request makes the older response stale", () => {
  const gate = createKnowledgeRequestGate();
  const first = gate.begin("owner-a");
  const second = gate.begin("owner-a");

  assert.equal(gate.isCurrent(first, "owner-a"), false);
  assert.equal(gate.isCurrent(second, "owner-a"), true);
});

test("a token change or unmount invalidation rejects an old account response", () => {
  const gate = createKnowledgeRequestGate();
  const request = gate.begin("owner-a");

  gate.invalidate();

  assert.equal(gate.isCurrent(request, "owner-a"), false);
  const next = gate.begin("owner-b");
  assert.equal(gate.isCurrent(next, "owner-a"), false);
  assert.equal(gate.isCurrent(next, "owner-b"), true);
});
