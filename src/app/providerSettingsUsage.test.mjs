import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { providerUsageBelongsTo, providerUsageView, PROVIDER_USAGE_TIMEOUT_MS } from "./providerSettingsUsage.mjs";

const source = readFileSync(new URL("./AiProviderSettings.tsx", import.meta.url), "utf8");

test("usage values and errors are visible only for the token that loaded them", () => {
  assert.equal(providerUsageBelongsTo("token-a", "token-a"), true);
  assert.equal(providerUsageBelongsTo("token-a", "token-b"), false);
  assert.deepEqual(providerUsageView({ ownerToken: "token-a", currentToken: "token-b", status: "ready", usage: { requestsUsed: 4 }, error: "" }), { status: "loading", usage: null, error: "" });
  assert.deepEqual(providerUsageView({ ownerToken: "token-a", currentToken: "token-a", status: "error", usage: null, error: "expired" }), { status: "error", usage: null, error: "expired" });
});

test("daily usage has an explicit deadline, authenticated rejection handling, and retry", () => {
  assert.equal(PROVIDER_USAGE_TIMEOUT_MS, 12_000);
  assert.match(source, /request\("\/api\/ai\/usage", \{ signal: generation\.signal \}, PROVIDER_USAGE_TIMEOUT_MS\)/);
  assert.match(source, /isCurrentProviderSession\(token, currentToken\.current\)\) onSessionRejected\(message\)/);
  assert.match(source, /Retry usage/);
  assert.match(source, /providerUsageView\(\{ ownerToken: usageOwnerToken, currentToken: token/);
  assert.match(source, /Credential storage, model discovery, and inference are separate checks/);
  assert.match(source, /inference has not been tested/i);
});

test("the request cap uses the authenticated limit endpoint and enforces server bounds", () => {
  assert.match(source, /async function saveDailyLimit\(event: React\.FormEvent<HTMLFormElement>\)/);
  assert.match(source, /if \(usageStatus !== "ready" \|\| !usage\)/);
  assert.match(source, /!Number\.isInteger\(requestedLimit\) \|\| requestedLimit < 1 \|\| requestedLimit > usage\.serverMax/);
  assert.match(source, /request\("\/api\/ai\/usage\/limit",\s*\{\s*method: "PUT", body: JSON\.stringify\(\{ dailyLimit: requestedLimit \}\)/);
  assert.match(source, /setUsage\(updated\); setDailyLimitInput\(String\(updated\.dailyLimit\)\)/);
  assert.match(source, /setUsageSaveState\("saving"\)/);
  assert.match(source, /setUsageSaveState\("saved"\)/);
  assert.match(source, /Daily request cap saved\./);
  assert.match(source, /Could not save the daily request cap\./);
  assert.match(source, /setUsageSaveState\("error"\)/);
  assert.match(source, /isCurrentProviderSession\(submittedToken, currentToken\.current\)/);
  assert.match(source, /This caps request count only\. Token usage, model pricing, and dollar spend are not measured or capped here/);
});

test("the cap control is disabled until usage is ready and offers recovery after a load error", () => {
  assert.match(source, /Maximum AI requests per UTC day/);
  assert.match(source, /disabled=\{busy \|\| visibleUsage\.status !== "ready" \|\| !visibleUsage\.usage\}/);
  assert.match(source, /visibleUsage\.status === "error" && <button[^>]*onClick=\{\(\) => void load\(\)\}[^>]*>[^<]*<RefreshCw/);
  assert.match(source, /usageSaveState === "saving" \? "Saving…" : "Save cap"/);
  assert.match(source, /usageSaveState === "error" \? "alert" : "status"/);
  assert.match(source, /setUsageSaveState\("idle"\);\s*setUsageSaveMessage\(""\)/);
});
