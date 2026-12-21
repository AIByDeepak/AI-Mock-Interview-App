import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canApplyLiveKitMicrophoneState, cleanupLiveKitRoomAudio, createLiveKitConnectionLifecycle, detachLiveKitAudioTrack } from "./liveKitRoomCleanup.mjs";

const componentSource = readFileSync(new URL("./LiveKitVoiceSession.tsx", import.meta.url), "utf8");

test("room cleanup detaches every subscribed audio element, clears the container, and empties ownership", () => {
  const removed = [];
  let cleared = false;
  let detachCount = 0;
  const tracks = new Set([
    { detach: () => { detachCount += 1; return [{ remove: () => removed.push("first") }]; } },
    { detach: () => { detachCount += 1; return [{ remove: () => removed.push("second") }]; } },
  ]);
  cleanupLiveKitRoomAudio(tracks, { replaceChildren: () => { cleared = true; } });
  assert.equal(detachCount, 2);
  assert.deepEqual(removed, ["first", "second"]);
  assert.equal(cleared, true);
  assert.equal(tracks.size, 0);
});

test("one already-closed track cannot prevent sibling or container cleanup", () => {
  let detached = false;
  let cleared = false;
  const tracks = new Set([
    { detach: () => { throw new Error("already detached"); } },
    { detach: () => [{ remove: () => { detached = true; } }] },
  ]);
  cleanupLiveKitRoomAudio(tracks, { replaceChildren: () => { cleared = true; } });
  assert.equal(detached, true);
  assert.equal(cleared, true);
  assert.equal(tracks.size, 0);
});

test("track unsubscribe detaches only that track without clearing other room audio", () => {
  let removed = false;
  detachLiveKitAudioTrack({ detach: () => [{ remove: () => { removed = true; } }] });
  assert.equal(removed, true);
  detachLiveKitAudioTrack(null);
});

test("disconnect during initial join prevents a later connect resolution from becoming connected", () => {
  const joining = createLiveKitConnectionLifecycle();
  assert.equal(joining.markDisconnected(), "joining");
  assert.equal(joining.markEstablished(), false);

  const established = createLiveKitConnectionLifecycle();
  assert.equal(established.markEstablished(), true);
  assert.equal(established.markDisconnected(), "established");
});

test("reconnect and disconnect invalidate room and microphone UI state", () => {
  const lifecycle = createLiveKitConnectionLifecycle();
  assert.equal(lifecycle.isConnected(), false);
  assert.equal(lifecycle.markEstablished(), true);
  assert.equal(lifecycle.isConnected(), true);

  lifecycle.markReconnecting();
  assert.equal(lifecycle.isConnected(), false);
  assert.equal(lifecycle.markReconnected(), true);
  assert.equal(lifecycle.isConnected(), true);
  assert.equal(lifecycle.markDisconnected(), "established");
  assert.equal(lifecycle.isConnected(), false);

  assert.equal(canApplyLiveKitMicrophoneState({ roomIsCurrent: true, transportConnected: true, operationIsCurrent: true }), true);
  assert.equal(canApplyLiveKitMicrophoneState({ roomIsCurrent: true, transportConnected: false, operationIsCurrent: true }), false);
  assert.equal(canApplyLiveKitMicrophoneState({ roomIsCurrent: true, transportConnected: true, operationIsCurrent: false }), false);
  assert.match(componentSource, /room\.on\(RoomEvent\.Reconnecting, \(\) => \{[\s\S]*?microphoneOperation\.current \+= 1;[\s\S]*?setConnected\(false\);[\s\S]*?setMicrophoneOn\(false\)/);
  assert.match(componentSource, /canApplyLiveKitMicrophoneState\(\{ roomIsCurrent: roomRef\.current === room, transportConnected: lifecycle\.isConnected\(\), operationIsCurrent: microphoneOperation\.current === operation \}\)/);
});

test("failed joins reset stale transport state and release per-room tracks before disconnect", () => {
  assert.match(componentSource, /roomAudioTracks\.current\.set\(room, new Set\(\)\)/);
  assert.match(componentSource, /cleanupRoomAudio\(room\);\s*await disconnectLiveKitRoomSafely\(room\);\s*setConnected\(false\);\s*setReconnecting\(false\);\s*setTokenIssued\(false\);\s*setMicrophoneOn\(false\);\s*setRemoteCount\(0\)/);
  assert.match(componentSource, /cleanupRoomAudio\(room, roomRef\.current === null \|\| roomRef\.current === room\)/);
  assert.match(componentSource, /if \(room\) cleanupRoomAudio\(room\)/);
  assert.match(componentSource, /cleanupLiveKitRoomAudio\(tracks, audioContainer\)/);
});

test("room UI consumes a disconnect that races with connect promise resolution", () => {
  assert.match(componentSource, /connectionLifecycle\.markDisconnected\(\) === "joining"/);
  const connectResolved = componentSource.indexOf("await connectLiveKitRoomWithDeadline");
  const establishGuard = componentSource.indexOf("if \(!connectionLifecycle\.markEstablished\(\)\)", connectResolved);
  const connectedUi = componentSource.indexOf("setConnected(true)", establishGuard);
  assert.ok(connectResolved >= 0, "the room join should await the transport connect result");
  assert.ok(establishGuard > connectResolved, "the lifecycle guard must run after transport connect resolves");
  assert.ok(connectedUi > establishGuard, "connected UI must remain gated by the lifecycle guard");
});
