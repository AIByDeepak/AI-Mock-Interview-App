import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHistoryTranscriptGate, historyTranscriptStatus, readHistoryTranscript } from "./historyTranscriptModel.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("latest history selection wins and stale transcript responses cannot apply", () => {
  const gate = createHistoryTranscriptGate();
  const firstSelection = gate.begin();
  const secondSelection = gate.begin();
  assert.equal(gate.isCurrent(firstSelection), false);
  assert.equal(gate.isCurrent(secondSelection), true);
  gate.invalidate();
  assert.equal(gate.isCurrent(secondSelection), false);
});

test("transcript responses are validated and ordered by saved turn index", () => {
  const turn = (id, index) => ({ id, index, speaker: "candidate", content: `Answer ${index}`, created_at: "2026-12-20T10:00:00Z" });
  assert.deepEqual(readHistoryTranscript([turn("later", 2), null, { ...turn("bad", 1), content: 7 }, turn("first", 1)]), [turn("first", 1), turn("later", 2)]);
  assert.throws(() => readHistoryTranscript({ turns: [] }), /invalid response/);
});

test("transcript panel states distinguish unselected, loading, error, empty, and ready", () => {
  assert.equal(historyTranscriptStatus({ selected: false, loading: false, error: "", turns: [] }), "unselected");
  assert.equal(historyTranscriptStatus({ selected: true, loading: true, error: "", turns: [] }), "loading");
  assert.equal(historyTranscriptStatus({ selected: true, loading: false, error: "failed", turns: [] }), "error");
  assert.equal(historyTranscriptStatus({ selected: true, loading: false, error: "", turns: [] }), "empty");
  assert.equal(historyTranscriptStatus({ selected: true, loading: false, error: "", turns: [{ id: "t" }] }), "ready");
});

test("history requests use the signed-in owner headers, abort signal, and latest request gate", () => {
  assert.match(pageSource, /fetch\(`\$\{API_BASE\}\/api\/sessions\/\$\{session\.id\}\/turns`, \{ headers: authHeaders\(\), signal: controller\.signal \}\)/);
  assert.match(pageSource, /historyRequestGate\.current\.isCurrent\(request\)/);
  assert.match(pageSource, /historyRequestAbort\.current\?\.abort\(\)/);
  assert.match(pageSource, /Retry transcript/);
});
