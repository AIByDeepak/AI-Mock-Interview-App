import test from "node:test";
import assert from "node:assert/strict";
import { connectDiagram, moveDiagramNode, parseDiagram, removeDiagramNode } from "./designDiagram.mjs";

const nodes = [
  { id: "a", kind: "service", title: "API", detail: "Handles requests", x: 20, y: 30 },
  { id: "b", kind: "database", title: "DB", detail: "Stores records", x: 280, y: 30 },
];
const emptyEdges = { nodes, edges: [] };

test("diagram restore accepts valid data and drops oversized text", () => {
  const parsed = parseDiagram({ nodes: [{ ...nodes[0], title: "x".repeat(90) }], edges: [] });
  assert.equal(parsed.nodes[0].title.length, 60);
});

test("diagram restore rejects malformed nodes, dangling edges, and oversized boards", () => {
  assert.equal(parseDiagram({ nodes: [{ ...nodes[0], kind: "script" }], edges: [] }), null);
  assert.equal(parseDiagram({ nodes, edges: [{ id: "e", from: "a", to: "missing", label: "x" }] }), null);
  assert.equal(parseDiagram({ nodes: Array(101).fill(nodes[0]), edges: [] }), null);
});

test("connections are labeled, bounded, and reject duplicate or invalid endpoints", () => {
  const connected = connectDiagram(emptyEdges, "a", "b", "writes", "edge-1");
  assert.equal(connected.edges[0].label, "writes");
  assert.throws(() => connectDiagram(connected, "a", "b", "again"), /already connected/);
  assert.throws(() => connectDiagram(emptyEdges, "a", "a", "loop"), /two different/);
  assert.equal(connectDiagram(emptyEdges, "a", "b", "z".repeat(90), "edge-2").edges[0].label.length, 60);
});

test("drag coordinates stay inside the canvas and remove cleans incident edges", () => {
  const moved = moveDiagramNode(nodes, "a", 900, -30, 500, 300);
  assert.equal(moved[0].x, 310);
  assert.equal(moved[0].y, 8);
  const connected = connectDiagram(emptyEdges, "a", "b", "calls", "edge-1");
  assert.deepEqual(removeDiagramNode(connected, "a"), { nodes: [nodes[1]], edges: [] });
});
