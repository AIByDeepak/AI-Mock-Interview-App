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
