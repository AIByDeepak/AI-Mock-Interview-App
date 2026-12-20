import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("./interview-room.css", import.meta.url), "utf8");

function rule(selector) {
  const start = css.indexOf(`${selector}{`);
  assert.notEqual(start, -1, `missing CSS rule for ${selector}`);
  const end = css.indexOf("}", start);
  assert.notEqual(end, -1, `unterminated CSS rule for ${selector}`);
  return css.slice(start, end + 1);
}

test("interview panels grow with voice controls rather than clipping at a fixed height", () => {
  const panelRule = rule(".page-content .interview-grid>.interviewer-card,.page-content .interview-grid>.answer-card");
  assert.match(panelRule, /height:auto/);
  assert.match(panelRule, /overflow:visible/);
  assert.match(rule(".page-content .interview-grid>.interviewer-card>.voice-controls,.page-content .interview-grid>.interviewer-card>section"), /width:100%/);
});

test("meeting layout has shrink-safe desktop columns and a single-column mobile layout", () => {
  assert.match(rule(".page-content .interview-grid"), /repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:720px\)\{[^]*?\.page-content \.interview-grid\{grid-template-columns:minmax\(0,1fr\);gap:12px/);
  assert.match(rule(".page-content .interview-grid>.answer-card textarea"), /min-width:0/);
});

test("candidate camera tile keeps a responsive 16:9 frame with a clear camera-off state", () => {
  const tile = rule(".candidate-video-tile");
  assert.match(tile, /height:auto/);
  assert.match(tile, /aspect-ratio:16\/9/);
  assert.match(rule(".candidate-video-tile video"), /object-fit:cover/);
  assert.match(rule(".candidate-video-tile video"), /object-position:center 42%/);
  const offState = rule(".candidate-video-tile.camera-idle::after");
  assert.match(offState, /content:"Camera preview is off"/);
  assert.match(offState, /place-items:center/);
});

test("voice and device controls retain visible keyboard focus indicators", () => {
  const focusRule = rule(".device-toggle:focus-visible,.device-select select:focus-visible,.voice-language select:focus-visible,.device-retry:focus-visible");
  assert.match(focusRule, /outline:3px solid/);
  assert.match(focusRule, /outline-offset:2px/);
  const answerFocus = rule(".page-content .interview-grid>.answer-card textarea:focus-visible");
  assert.match(answerFocus, /outline:3px solid #6854d9/);
  assert.match(answerFocus, /outline-offset:2px/);
});

test("room navigation and end-interview controls stay visible while the room is scrolled", () => {
  const roomTop = rule(".page-content .room-top");
  assert.match(roomTop, /position:sticky/);
  assert.match(roomTop, /top:0/);
  assert.match(roomTop, /z-index:15/);
  assert.match(roomTop, /background:var\(--bg,#f7f8fc\)/);
});

test("interviewer voice animation respects reduced-motion preferences", () => {
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[^]*?\.interview-grid \.interviewer-orb \.orb-core[^]*?animation:none!important/);
  assert.match(css, /\.interview-grid \.wavebars i\{animation:none!important/);
});
