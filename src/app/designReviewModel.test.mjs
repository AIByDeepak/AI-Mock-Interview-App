import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDesignReviewRequest, createDesignReviewLifecycle, DESIGN_REVIEW_TIMEOUT_MS, MAX_DESIGN_REVIEW_CHARS, parseDesignReviewResponse } from "./designReviewModel.mjs";

const source = readFileSync(new URL("./DesignWorkshop.tsx", import.meta.url), "utf8");
const diagram = {
  nodes: [{ id: "n1", kind: "service", title: "API", detail: "handles requests", x: 20, y: 30 }],
  edges: [{ id: "e1", from: "n1", to: "n2", label: "request" }],
};

test("review request contains only the selected design mode and bounded diagram data", () => {
  const result = buildDesignReviewRequest("HLD", diagram);
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result.request), ["mode", "diagram"]);
  assert.deepEqual(result.request.diagram, diagram);
  assert.equal(JSON.stringify(result.request).includes("resume"), false);
  assert.equal(buildDesignReviewRequest("HLD", { nodes: [], edges: [] }).ok, false);
});

test("review result requires a non-empty review and bounds assumptions", () => {
  assert.throws(() => parseDesignReviewResponse({ review: "  " }), /returned no review/);
  const parsed = parseDesignReviewResponse({ review: "  Check the database boundary.  ", assumptions: ["Assumes eventual consistency.", "", ...Array(15).fill("a".repeat(700))] });
  assert.equal(parsed.review, "Check the database boundary.");
  assert.equal(parsed.assumptions.length, 10);
  assert.ok(parsed.assumptions.every((item) => item.length <= 500));
  assert.equal(parseDesignReviewResponse({ review: "x".repeat(MAX_DESIGN_REVIEW_CHARS + 10) }).review.length, MAX_DESIGN_REVIEW_CHARS);
});

test("mode/account lifecycle aborts stale review requests", () => {
  const lifecycle = createDesignReviewLifecycle();
  const first = lifecycle.begin();
  lifecycle.invalidate();
  assert.equal(first.signal.aborted, true);
  assert.equal(lifecycle.isCurrent(first.generation), false);
  const second = lifecycle.begin();
  assert.equal(lifecycle.isCurrent(second.generation), true);
  assert.equal(lifecycle.finish(second.generation), true);
});

test("Design Workshop calls authenticated review only after explicit click and gates stale results", () => {
  assert.match(source, /requestAuthenticatedJson\(fetch, `\$\{API_BASE\}\/api\/design\/review`/);
  assert.match(source, /Authorization: `Bearer \$\{token\}`/);
  assert.match(source, /DESIGN_REVIEW_TIMEOUT_MS/);
  assert.match(source, /buildDesignReviewRequest\(mode, diagram\)/);
  assert.match(source, /isCurrent\(request\.generation\)/);
  assert.match(source, /Review this design with AI/);
  assert.match(source, /Assumptions/);
});

test("design review uses a 75 second timeout", () => {
  assert.equal(DESIGN_REVIEW_TIMEOUT_MS, 75_000);
});
