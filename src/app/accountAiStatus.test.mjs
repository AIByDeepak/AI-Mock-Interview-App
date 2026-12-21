import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAiConfiguredForToken, readAuthenticatedAiConfigured } from "./accountAiStatus.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("only authenticated active provider status can enable the account indicator", () => {
  assert.equal(readAuthenticatedAiConfigured("token-a", "token-a", { active: true, configured: true }), true);
  assert.equal(readAuthenticatedAiConfigured("token-a", "token-a", { active: false, configured: true }), false);
  assert.equal(readAuthenticatedAiConfigured("token-a", "token-a", { configured: true, aiConfigured: true }), false);
  assert.equal(readAuthenticatedAiConfigured("token-a", "token-b", { active: true, configured: true }), null);
  assert.equal(readAuthenticatedAiConfigured("", "", { active: true, configured: true }), null);
});

test("an authenticated indicator is hidden unless its owner token is current", () => {
  assert.equal(isAiConfiguredForToken("token-a", "token-a", true), true);
  assert.equal(isAiConfiguredForToken("token-b", "token-a", true), false);
  assert.equal(isAiConfiguredForToken("token-a", "token-a", false), false);
  assert.equal(isAiConfiguredForToken("", "token-a", true), false);
});

test("public health is connectivity-only and authenticated status is checked before applying", () => {
  assert.doesNotMatch(pageSource, /setAiConfigured\(Boolean\(health\.aiConfigured\)\)/);
  assert.match(pageSource, /readAuthenticatedAiConfigured\(savedToken, window\.localStorage\.getItem\("interviewos-token"\) \?\? "", status\)/);
  assert.match(pageSource, /readAuthenticatedAiConfigured\(token, window\.localStorage\.getItem\("interviewos-token"\) \?\? "", status\)/);
  assert.match(pageSource, /setAiProviderStatus\(\{ ownerToken: token, configured \}\)/);
  assert.match(pageSource, /setAiProviderStatus\(\{ ownerToken: "", configured: false \}\)/);
});
