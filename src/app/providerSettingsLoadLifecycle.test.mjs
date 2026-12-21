import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createProviderSettingsLoadLifecycle, observeProviderSettingsLoads } from "./providerSettingsLoadLifecycle.mjs";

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
  assert.match(source, /request\("\/api\/ai\/providers", \{ signal: generation\.signal \}, PROVIDER_SETTINGS_TIMEOUT_MS\)/);
  assert.match(source, /request\("\/api\/ai\/usage", \{ signal: generation\.signal \}, PROVIDER_SETTINGS_TIMEOUT_MS\)/);
  assert.match(source, /isCurrent: \(\) => loadLifecycle\.isCurrent\(generation\.generation\)/);
  assert.match(source, /loadLifecycle\.invalidate\(\)/);
});

test("provider controls become available before a slower usage request finishes", async () => {
  let resolveUsage;
  const usagePromise = new Promise((resolve) => { resolveUsage = resolve; });
  const order = [];
  let current = true;
  const observed = observeProviderSettingsLoads({
    providersPromise: Promise.resolve([{ id: "groq", configured: true }]),
    usagePromise,
    isCurrent: () => current,
    onProviders: (result) => order.push(["providers", result.status]),
    onUsage: (result) => order.push(["usage", result.status]),
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(order, [["providers", "fulfilled"]]);
  current = false;
  resolveUsage({ dailyLimit: 10 });
  await observed;
  assert.deepEqual(order, [["providers", "fulfilled"]]);
});

test("provider and usage failures settle independently with explicit error states", async () => {
  const results = [];
  await observeProviderSettingsLoads({
    providersPromise: Promise.reject(new Error("providers unavailable")),
    usagePromise: Promise.reject(new Error("usage unavailable")),
    isCurrent: () => true,
    onProviders: (result) => results.push(["providers", result.status]),
    onUsage: (result) => results.push(["usage", result.status]),
  });
  assert.deepEqual(results, [["providers", "rejected"], ["usage", "rejected"]]);
});

test("changing accounts clears prior provider and quota state before new data arrives", () => {
  assert.match(source, /setUsage\(null\)/);
  assert.match(source, /setProviders\(\[\]\)/);
  assert.match(source, /onConfigured\(false\)/);
  assert.match(source, /disabled=\{busy \|\| visibleUsage\.status !== "ready" \|\| !visibleUsage\.usage\}/);
});

test("a timed-out or failed usage request leaves loading state and exposes a retry", () => {
  assert.match(source, /onUsage: \(result(?:: SettingsLoadResult<Usage>)?\) => \{[\s\S]*?setUsageStatus\("ready"\)[\s\S]*?setUsageStatus\("error"\)/);
  assert.match(source, /visibleUsage\.status === "error" && <button[^>]*onClick=\{\(\) => void load\(\)\}[^>]*>[^<]*<RefreshCw/);
  assert.match(source, /usageStatus !== "loading"/);
  assert.match(source, /PROVIDER_WAKE_HINT_DELAY_MS/);
});
