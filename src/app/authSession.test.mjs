import test from "node:test";
import assert from "node:assert/strict";
import { readAuthenticatedJson, SESSION_REJECTED_MESSAGE } from "./authSession.mjs";

test("protected API 401 clears the rejected local session and gives a sign-in message", async () => {
  let rejected = 0;
  await assert.rejects(
    readAuthenticatedJson(new Response("{}", { status: 401 }), () => { rejected += 1; }),
    { message: SESSION_REJECTED_MESSAGE },
  );
  assert.equal(rejected, 1);
});

test("authorization and server failures do not expire a valid session", async () => {
  let rejected = 0;
  await assert.rejects(readAuthenticatedJson(new Response("{}", { status: 403 }), () => { rejected += 1; }), /Request failed \(403\)/);
  await assert.rejects(readAuthenticatedJson(new Response("{}", { status: 503 }), () => { rejected += 1; }), /Request failed \(503\)/);
  assert.equal(rejected, 0);
});

test("successful protected responses return parsed JSON", async () => {
  const result = await readAuthenticatedJson(new Response(JSON.stringify({ requestsRemaining: 2 }), { status: 200 }), () => assert.fail("session must remain active"));
  assert.deepEqual(result, { requestsRemaining: 2 });
});

test("empty protected API errors still produce a safe status message", async () => {
  await assert.rejects(readAuthenticatedJson(new Response("", { status: 500 }), () => assert.fail("session must remain active")), /Request failed \(500\)/);
});
