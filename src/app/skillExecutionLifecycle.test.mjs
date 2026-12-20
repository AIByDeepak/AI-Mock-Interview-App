import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSkillExecutionLifecycle } from "./skillExecutionLifecycle.mjs";

const source = readFileSync(new URL("./SkillStudio.tsx", import.meta.url), "utf8");

test("starting a newer skill request aborts and invalidates the older generation", () => {
  const lifecycle = createSkillExecutionLifecycle();
  const oldRequest = lifecycle.begin();
  const nextRequest = lifecycle.begin();

  assert.equal(oldRequest.signal.aborted, true);
  assert.equal(lifecycle.isCurrent(oldRequest.generation), false);
  assert.equal(lifecycle.finish(oldRequest.generation), false);
  assert.equal(lifecycle.isCurrent(nextRequest.generation), true);
  assert.equal(lifecycle.finish(nextRequest.generation), true);
});

test("unmount or selection invalidation aborts the request and prevents stale completion", () => {
  const lifecycle = createSkillExecutionLifecycle();
  const request = lifecycle.begin();

  lifecycle.invalidate();

  assert.equal(request.signal.aborted, true);
  assert.equal(lifecycle.isCurrent(request.generation), false);
  assert.equal(lifecycle.finish(request.generation), false);
});

test("SkillStudio gates result/error/busy updates and aborts when skill selection changes", () => {
  assert.match(source, /signal: request\.signal/);
  assert.match(source, /if \(!lifecycle\.isCurrent\(request\.generation\)\) return;/);
  assert.match(source, /if \(lifecycle\.finish\(request\.generation\)\) setLoading\(false\)/);
  assert.match(source, /useEffect\(\(\) => \(\) => lifecycle\.invalidate\(\)/);
  assert.match(source, /cancelExecution\(\); setSelectedId\(skill\.id\)/);
});
