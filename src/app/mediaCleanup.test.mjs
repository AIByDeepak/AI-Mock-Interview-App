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

test("releaseMediaResources continues cleanup after individual stop or animation-cancel failures", async () => {
  const events = [];
  const stream = {
    getTracks: () => [
      { stop: () => { events.push("first stop attempted"); throw new Error("track already closed"); } },
      { stop: () => events.push("second track stopped") },
    ],
  };
  const audioContext = { close: () => { events.push("audio close attempted"); return Promise.reject(new Error("context already closed")); } };

  await assert.doesNotReject(releaseMediaResources({ stream, audioContext, animationFrame: 9 }, () => {
    events.push("frame cancellation attempted");
    throw new Error("frame already canceled");
  }));

  assert.deepEqual(events, ["frame cancellation attempted", "first stop attempted", "second track stopped", "audio close attempted"]);
});

test("a stream track enumeration failure does not prevent AudioContext closure", async () => {
  let closed = false;
  await releaseMediaResources({
    stream: { getTracks: () => { throw new Error("stream is stale"); } },
    audioContext: { close: () => { closed = true; } },
    animationFrame: null,
  });
  assert.equal(closed, true);
});
