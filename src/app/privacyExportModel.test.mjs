import test from "node:test";
import assert from "node:assert/strict";
import { createPrivacyExportRequestGate, fetchPrivacyExport, MAX_PRIVACY_EXPORT_BYTES, privacyExportFeedbackBelongsTo, PRIVACY_EXPORT_TIMEOUT_MS, readPrivacyExport } from "./privacyExportModel.mjs";
import { readFileSync } from "node:fs";

const componentSource = readFileSync(new URL("./PrivacyStudio.tsx", import.meta.url), "utf8");

test("account or component changes invalidate an in-flight export before it can be delivered", () => {
  const gate = createPrivacyExportRequestGate();
  const previousAccountRequest = gate.begin("account-a");
  assert.equal(gate.isCurrent(previousAccountRequest), true);
  assert.equal(gate.isCurrent(previousAccountRequest, "account-b"), false);

  gate.invalidate(); // token changed or the privacy page unmounted
  const nextAccountRequest = gate.begin("account-b");
  assert.equal(gate.isCurrent(previousAccountRequest, "account-a"), false);
  assert.equal(gate.isCurrent(nextAccountRequest, "account-b"), true);
});

test("export success and error feedback is visible only to its initiating account", () => {
  assert.equal(privacyExportFeedbackBelongsTo("token-a", "token-a"), true);
  assert.equal(privacyExportFeedbackBelongsTo("token-a", "token-b"), false);
  assert.equal(privacyExportFeedbackBelongsTo("", "token-a"), false);
  assert.match(componentSource, /setFeedbackToken\(requestToken\)/);
  assert.match(componentSource, /feedbackVisible && error/);
  assert.match(componentSource, /feedbackVisible && message/);
});

test("reads a valid account JSON export from a bounded stream", async () => {
  const response = new Response(JSON.stringify({ account: { email: "private@example.test" }, sessions: [] }), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
  const bytes = await readPrivacyExport(response);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes)), {
    account: { email: "private@example.test" }, sessions: [],
  });
});

test("rejects non-JSON and declared oversized responses before download", async () => {
  await assert.rejects(readPrivacyExport(new Response("html", { headers: { "content-type": "text/html" } })), /unexpected file type/);
  await assert.rejects(readPrivacyExport(new Response("{}", {
    headers: { "content-type": "application/json", "content-length": String(MAX_PRIVACY_EXPORT_BYTES + 1) },
  })), /too large/);
});

test("stops streaming once the byte limit is exceeded", async () => {
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("{\"data\":\"123456789\"}"));
      controller.enqueue(new TextEncoder().encode("more bytes"));
    },
  }), { headers: { "content-type": "application/json" } });
  await assert.rejects(readPrivacyExport(response, 8), /too large/);
});

test("returns generic authorization and service errors without reading response bodies", async () => {
  await assert.rejects(readPrivacyExport(new Response("secret server detail", { status: 401 })), /Sign in again/);
  await assert.rejects(readPrivacyExport(new Response("secret server detail", { status: 403 })), /not allowed/);
  await assert.rejects(readPrivacyExport(new Response("secret server detail", { status: 503 })), /temporarily unavailable/);
});

test("rejects malformed JSON even when the response uses the expected MIME type", async () => {
  const response = new Response("<html>error</html>", { headers: { "content-type": "application/json" } });
  await assert.rejects(readPrivacyExport(response), /not valid JSON/);
});

test("authenticated export uses no-store, omits cookies, and invokes session rejection on 401", async () => {
  let request;
  const bytes = await fetchPrivacyExport({ url: "/api/privacy/export", token: "owner-token", fetchImpl: async (_url, init) => {
    request = init;
    return new Response("{}", { headers: { "content-type": "application/json" } });
  } });
  assert.equal(new TextDecoder().decode(bytes), "{}");
  assert.equal(request.headers.Authorization, "Bearer owner-token");
  assert.equal(request.credentials, "omit");
  assert.equal(request.cache, "no-store");

  let rejected = 0;
  await assert.rejects(fetchPrivacyExport({ url: "/api/privacy/export", token: "expired", fetchImpl: async () => new Response("private detail", { status: 401 }), onSessionRejected: () => rejected++ }), /Sign in again/);
  assert.equal(rejected, 1);
  assert.equal(PRIVACY_EXPORT_TIMEOUT_MS, 30_000);
});

test("late 401 from a canceled export does not reject the replacement account session", async () => {
  const cancellation = new AbortController();
  let resolveFetch;
  let rejectedSession = 0;
  const pending = fetchPrivacyExport({
    url: "/api/privacy/export",
    token: "previous-account-token",
    signal: cancellation.signal,
    fetchImpl: () => new Promise((resolve) => { resolveFetch = resolve; }),
    onSessionRejected: () => { rejectedSession += 1; },
  });

  cancellation.abort();
  await assert.rejects(pending, /cancelled/);
  resolveFetch(new Response("private server detail", { status: 401 }));
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(rejectedSession, 0);
});

test("export timeout covers response body streaming and external cancellation", async () => {
  await assert.rejects(fetchPrivacyExport({ url: "/api/privacy/export", token: "jwt", timeoutMs: 8, fetchImpl: async (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })) }), /timed out/);
  const cancellation = new AbortController();
  const pending = fetchPrivacyExport({ url: "/api/privacy/export", token: "jwt", signal: cancellation.signal, fetchImpl: async (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })) });
  cancellation.abort();
  await assert.rejects(pending, /cancelled/);
});
