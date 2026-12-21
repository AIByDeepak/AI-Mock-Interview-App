import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createProviderSettingsLoadLifecycle } from "./providerSettingsLoadLifecycle.mjs";

const source = readFileSync(new URL("./AiProviderSettings.tsx", import.meta.url), "utf8");

test("a newer provider/usage load aborts and invalidates every older load result", () => {
  const lifecycle = createProviderSettingsLoadLifecycle();
  const previous = lifecycle.begin();
  const current = lifecycle.begin();

  assert.equal(previous.signal.aborted, true);
  assert.equal(lifecycle.isCurrent(previous.generation), false);
  assert.equal(lifecycle.finish(previous.generation), false);
  assert.equal(lifecycle.isCurrent(current.generation), true);
  assert.equal(lifecycle.finish(current.generation), true);
});

test("provider and usage requests share an abort generation and stale loads cannot update state", () => {
  assert.match(source, /request\("\/api\/ai\/providers", \{ signal: generation\.signal \}\)/);
  assert.match(source, /request\("\/api\/ai\/usage", \{ signal: generation\.signal \}, PROVIDER_USAGE_TIMEOUT_MS\)/);
  assert.match(source, /if \(!loadLifecycle\.isCurrent\(generation\.generation\)\) return/);
  assert.match(source, /loadLifecycle\.invalidate\(\)/);
});

test("changing accounts clears prior provider and quota state before new data arrives", () => {
  assert.match(source, /setUsage\(null\)/);
  assert.match(source, /setProviders\(\[\]\)/);
  assert.match(source, /onConfigured\(false\)/);
  assert.match(source, /disabled=\{busy \|\| visibleUsage\.status !== "ready" \|\| !visibleUsage\.usage\}/);
});

test("a timed-out or failed usage request leaves loading state and exposes a retry", () => {
  assert.match(source, /if \(usageResult\.status === "fulfilled"\)[\s\S]*?setUsageStatus\("ready"\)[\s\S]*?else \{[\s\S]*?setUsageStatus\("error"\)/);
  assert.match(source, /visibleUsage\.status === "error" && <button[^>]*onClick=\{\(\) => void load\(\)\}[^>]*>[^<]*<RefreshCw/);
});
