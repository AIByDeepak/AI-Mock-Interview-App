import test from "node:test";
import assert from "node:assert/strict";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { SESSION_REJECTED_MESSAGE } from "./authSession.mjs";

test("authenticated provider requests return JSON and preserve auth rejection handling", async () => {
  const payload = await requestAuthenticatedJson(async (url, init) => {
    assert.equal(url, "/api/ai/usage");
    assert.ok(init.signal instanceof AbortSignal);
    return new Response(JSON.stringify({ requestsUsed: 1 }), { status: 200 });
  }, "/api/ai/usage", {}, () => assert.fail("success must not reject session"), 100);
  assert.deepEqual(payload, { requestsUsed: 1 });
});

test("provider request deadline aborts a hung fetch and returns a retry message", async () => {
  let requestSignal;
  await assert.rejects(requestAuthenticatedJson((_url, init) => {
    requestSignal = init.signal;
    return new Promise(() => {});
  }, "/api/ai/usage", {}, () => {}, 8), /timed out after 1 seconds/i);
  assert.equal(requestSignal.aborted, true);
});

test("provider request deadline covers response body parsing", async () => {
  await assert.rejects(requestAuthenticatedJson(async () => ({
    ok: true,
    status: 200,
    json: () => new Promise(() => {}),
  }), "/api/ai/usage", {}, () => {}, 8), /timed out after 1 seconds/i);
});

test("provider request external abort cancels a pending fetch promptly", async () => {
  const abort = new AbortController();
  let requestSignal;
  const pending = requestAuthenticatedJson((_url, init) => {
    requestSignal = init.signal;
    return new Promise(() => {});
  }, "/api/ai/usage", { signal: abort.signal }, () => {}, 1000);

  await Promise.resolve();
  abort.abort();

  await assert.rejects(pending, /Request was cancelled/);
  assert.equal(requestSignal.aborted, true);
});

test("a usage 401 rejects the request and notifies the session owner", async () => {
  let rejected = 0;
  let rejectionMessage = "";
  await assert.rejects(requestAuthenticatedJson(async () => ({
    status: 401,
    json: () => new Promise(() => {}),
  }), "/api/ai/usage", {}, (message) => { rejected++; rejectionMessage = message; }, 1000), /sign-in is no longer accepted/i);
  assert.equal(rejected, 1);
  assert.equal(rejectionMessage, SESSION_REJECTED_MESSAGE);
});
