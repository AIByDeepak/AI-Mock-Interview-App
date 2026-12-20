import test from "node:test";
import assert from "node:assert/strict";
import { createPrivacyExportRequestGate, MAX_PRIVACY_EXPORT_BYTES, readPrivacyExport } from "./privacyExportModel.mjs";

test("account or component changes invalidate an in-flight export before it can be delivered", () => {
  const gate = createPrivacyExportRequestGate();
  const previousAccountRequest = gate.begin();
  assert.equal(gate.isCurrent(previousAccountRequest), true);

  gate.invalidate(); // token changed or the privacy page unmounted
  const nextAccountRequest = gate.begin();
  assert.equal(gate.isCurrent(previousAccountRequest), false);
  assert.equal(gate.isCurrent(nextAccountRequest), true);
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
