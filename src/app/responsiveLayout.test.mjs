import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

test("tablet top bar collapses the search control before navigation and actions overflow", () => {
  const tabletRules = styles.split("\n").find((line) => line.includes("@media (min-width:721px) and (max-width:900px)")) ?? "";
  assert.ok(tabletRules, "the tablet breakpoint should remain present");
  assert.match(tabletRules, /\.topbar\{padding:0 20px\}/);
  assert.match(tabletRules, /\.top-actions\{gap:8px\}/);
  assert.match(tabletRules, /\.search-box\{width:31px;justify-content:center;padding:0\}/);
  assert.match(tabletRules, /\.search-box span,\.search-box kbd\{display:none\}/);
});

test("mobile interview device and voice controls keep touch targets usable and labels shrink safely", () => {
  const mobileRules = styles.split("\n").find((line) => line.includes("@media(max-width:720px){.device-toggle{min-height:44px}")) ?? "";
  assert.ok(mobileRules, "mobile interview control sizing should be present");
  assert.match(mobileRules, /\.device-select select,\.voice-language select\{min-height:44px\}/);
  assert.match(mobileRules, /\.device-controls,\.voice-controls\{min-width:0\}/);
  assert.match(mobileRules, /\.voice-language\{min-width:0;max-width:100%\}/);
  assert.match(mobileRules, /\.voice-language select\{min-width:0\}/);
});

test("closed mobile sidebar becomes non-focusable after its slide-out transition", () => {
  const visibilityRules = styles.split("\n").find((line) => line.includes(".sidebar{visibility:hidden;transition:transform .2s,visibility 0s linear .2s}")) ?? "";
  assert.match(visibilityRules, /@media\(max-width:720px\)/);
  assert.match(visibilityRules, /\.sidebar\.sidebar-open\{visibility:visible;transition:transform \.2s,visibility 0s\}/);
});
