import test from "node:test";
import assert from "node:assert/strict";
import { releaseMediaResources } from "./mediaCleanup.mjs";

test("releaseMediaResources cancels the meter frame, stops every track and closes audio", async () => {
  const events = [];
  const stream = { getTracks: () => [{ stop: () => events.push("video stopped") }, { stop: () => events.push("audio stopped") }] };
  const audioContext = { close: () => { events.push("audio closed"); return Promise.resolve(); } };

  await releaseMediaResources({ stream, audioContext, animationFrame: 42 }, (frame) => events.push(`frame ${frame} cancelled`));

  assert.deepEqual(events, ["frame 42 cancelled", "video stopped", "audio stopped", "audio closed"]);
});

test("releaseMediaResources tolerates an already released resource set", () => {
  assert.equal(releaseMediaResources({ stream: null, audioContext: null, animationFrame: null }, () => assert.fail("no frame to cancel")), undefined);
});
