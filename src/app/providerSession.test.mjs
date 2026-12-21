import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isCurrentProviderOperation, isCurrentProviderSession } from "./providerSession.mjs";

test("provider UI work only publishes into the session that started it", () => {
  assert.equal(isCurrentProviderSession("token-a", "token-a"), true);
  assert.equal(isCurrentProviderSession("token-a", "token-b"), false);
  assert.equal(isCurrentProviderSession("token-a", ""), false);
  assert.equal(isCurrentProviderSession("", ""), false);
});

test("provider discovery/configuration results are scoped to both account and selection", () => {
  assert.equal(isCurrentProviderOperation("token-a", "token-a", "groq", "groq"), true);
  assert.equal(isCurrentProviderOperation("token-a", "token-b", "groq", "groq"), false);
  assert.equal(isCurrentProviderOperation("token-a", "token-a", "groq", "gemini"), false);
  assert.equal(isCurrentProviderOperation("token-a", "token-a", "", ""), false);
});

test("model discovery and credential setup discard stale account or provider responses", () => {
  const source = readFileSync(new URL("./AiProviderSettings.tsx", import.meta.url), "utf8");
  assert.equal((source.match(/isCurrentProviderOperation\(submittedToken, currentToken\.current, submittedProvider, selected\)/g) ?? []).length, 2);
  assert.match(source, /if \(!isCurrent\(\)\) return/);
  assert.match(source, /if \(isCurrent\(\)\) setBusy\(false\)/);
});
