import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createInterviewFullscreenController } from "./interviewFullscreen.mjs";

class FakeDocument extends EventTarget {
  fullscreenElement = null;
  async exitFullscreen() {
    this.fullscreenElement = null;
    this.dispatchEvent(new Event("fullscreenchange"));
  }
}

function createFixture(requestFullscreen = null) {
  const documentRef = new FakeDocument();
  const target = {
    requestFullscreen: requestFullscreen ?? (async () => {
      documentRef.fullscreenElement = target;
      documentRef.dispatchEvent(new Event("fullscreenchange"));
    }),
  };
  const states = [];
  const controller = createInterviewFullscreenController({ documentRef, getTarget: () => target, onState: state => states.push(state) });
  return { controller, documentRef, target, states };
}

test("fullscreen enters and exits only after browser events and exposes accessible state", async () => {
  const { controller, documentRef, target, states } = createFixture();
  controller.start();
  assert.equal(states.at(-1).supported, true);
  const entering = controller.toggle();
  assert.equal(states.some(state => state.pending), true);
  await entering;
  assert.equal(documentRef.fullscreenElement, target);
  assert.equal(states.at(-1).isFullscreen, true);
  await controller.toggle();
  assert.equal(documentRef.fullscreenElement, null);
  assert.equal(states.at(-1).isFullscreen, false);
  controller.dispose();

  const component = readFileSync(new URL("./InterviewFullscreenControl.tsx", import.meta.url), "utf8");
  assert.match(component, /aria-pressed=\{status\.isFullscreen\}/);
  assert.match(component, /aria-label=\{status\.isFullscreen \? "Exit fullscreen interview" : "Enter fullscreen interview"\}/);
});

test("fullscreen request failure and fullscreenerror event produce a recoverable status", async () => {
  const { controller, documentRef, states } = createFixture(async () => { throw new Error("denied"); });
  controller.start();
  await controller.toggle();
  assert.equal(states.at(-1).pending, false);
  assert.match(states.at(-1).error, /could not be changed/);
  documentRef.dispatchEvent(new Event("fullscreenerror"));
  assert.match(states.at(-1).error, /retry/);
  controller.dispose();
});

test("unmount removes listeners and exits an active or late-entering room without publishing stale state", async () => {
  let finishEnter;
  const { controller, documentRef, target, states } = createFixture(() => new Promise(resolve => { finishEnter = () => {
    documentRef.fullscreenElement = target;
    documentRef.dispatchEvent(new Event("fullscreenchange"));
    resolve();
  }; }));
  controller.start();
  const pendingEnter = controller.toggle();
  controller.dispose();
  finishEnter();
  await pendingEnter;
  assert.equal(documentRef.fullscreenElement, null);
  const stateCount = states.length;
  documentRef.dispatchEvent(new Event("fullscreenchange"));
  assert.equal(states.length, stateCount);
});
