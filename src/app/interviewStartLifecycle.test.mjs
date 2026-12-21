import test from "node:test";
import assert from "node:assert/strict";
import { createInterviewStartRequestGate, requireCreatedInterviewSessionId } from "./interviewStartLifecycle.mjs";

test("session-start gate aborts stale work when a new attempt replaces it", () => {
  const gate = createInterviewStartRequestGate();
  const first = gate.begin({ page: "Interviews", token: "account-a" });
  const second = gate.begin({ page: "Overview", token: "account-a" });

  assert.equal(first.signal.aborted, true);
  assert.equal(gate.isCurrent(first.id), false);
  assert.equal(gate.isCurrent(second.id), true);
  assert.equal(gate.contextFor(second.id).page, "Overview");
  assert.equal(gate.finish(first.id), false, "an old request cannot finish the replacement");
  assert.equal(gate.finish(second.id), true);
});

test("navigation or logout invalidation aborts the pending create request", () => {
  const gate = createInterviewStartRequestGate();
  const pending = gate.begin({ page: "Interviews", token: "account-a" });
  assert.equal(gate.invalidate(pending.id), true);
  assert.equal(pending.signal.aborted, true);
  assert.equal(gate.isCurrent(pending.id), false);
  assert.equal(gate.invalidate(pending.id), false);
});

test("a delayed create response cannot commit after its account or page context is stale", () => {
  const gate = createInterviewStartRequestGate();
  const request = gate.begin({ page: "Interviews", token: "account-a" });
  let roomOpened = false;
  const currentPage = "Overview";
  const currentToken = "account-a";
  const context = gate.contextFor(request.id);
  if (gate.isCurrent(request.id) && context.page === currentPage && context.token === currentToken) roomOpened = true;
  assert.equal(roomOpened, false);
  gate.invalidate(request.id);
  assert.equal(gate.isCurrent(request.id), false);
});

test("session start accepts only a server-created UUID and rejects malformed success payloads", () => {
  const id = "df507f79-93b4-4898-b0f0-13ea46e4ae67";
  assert.equal(requireCreatedInterviewSessionId({ id }), id);
  for (const payload of [null, {}, { id: "" }, { id: "session-123" }, { id: "00000000-0000-0000-0000-000000000000" }]) {
    assert.throws(() => requireCreatedInterviewSessionId(payload), /invalid session id/);
  }
});
