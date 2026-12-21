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
