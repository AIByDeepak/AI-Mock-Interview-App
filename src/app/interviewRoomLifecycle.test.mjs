import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { requireInterviewRoomResponse } from "./interviewRoomLifecycle.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("trims and accepts a non-empty opening question or follow-up", () => {
  assert.equal(requireInterviewRoomResponse({ response: "  Tell me about a project.  " }, "opening"), "Tell me about a project.");
  assert.equal(requireInterviewRoomResponse({ response: " Why did you choose that design? " }, "follow-up"), "Why did you choose that design?");
});

test("empty or malformed opening output exposes an actionable opening retry error", () => {
  for (const payload of [null, {}, { response: null }, { response: "" }, { response: " \n  " }]) {
    assert.throws(() => requireInterviewRoomResponse(payload, "opening"), /empty opening question.*retry the opening question/i);
  }
});

test("empty or malformed follow-up output preserves the candidate response for retry", () => {
  for (const payload of [null, {}, { response: null }, { response: "" }, { response: " \t" }]) {
    assert.throws(() => requireInterviewRoomResponse(payload, "follow-up"), /empty follow-up.*answer is still in the response box.*try sending it again/i);
  }
});

test("the room validates opening and follow-up text before publishing or clearing state", () => {
  assert.match(pageSource, /requireInterviewRoomResponse\(firstQuestionPayload,\s*"opening"\)/);
  const submitSource = pageSource.slice(pageSource.indexOf("async function submit("), pageSource.indexOf("async function finishInterview("));
  assert.match(submitSource, /requireInterviewRoomResponse\(payload,\s*"follow-up"\)/);
  assert.match(submitSource, /setAnswer\(""\)/);
  assert.ok(submitSource.indexOf("requireInterviewRoomResponse(payload, \"follow-up\")") < submitSource.indexOf("setAnswer(\"\")"));
});
