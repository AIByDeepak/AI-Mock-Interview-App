import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./DesignWorkshop.tsx", import.meta.url), "utf8");

test("diagram nodes expose selection state and keyboard selection and movement", () => {
  const node = source.match(/<article key=\{node\.id\} data-diagram-node="true"[\s\S]*?<\/article>/)?.[0] ?? "";
  assert.ok(node, "graph nodes should be rendered as a focusable control");
  assert.match(node, /role="button"/);
  assert.match(node, /aria-pressed=\{selectedId === node\.id\}/);
  assert.match(node, /tabIndex=\{0\}/);
  assert.match(node, /event\.key === "Enter" \|\| event\.key === " "/);
  assert.match(node, /setSelectedId\(node\.id\)/);
  assert.match(node, /ArrowLeft:\[-d,0\].*ArrowRight:\[d,0\].*ArrowUp:\[0,-d\].*ArrowDown:\[0,d\]/);
  assert.match(node, /Press Enter or Space to select/);
});
