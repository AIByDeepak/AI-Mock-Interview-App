import test from "node:test";
import assert from "node:assert/strict";
import { connectDiagram, createDebouncedDiagramWriter, moveDiagramNode, parseDiagram, removeDiagramNode } from "./designDiagram.mjs";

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

test("coalesces rapid pointer updates into one storage write with the latest board", () => {
  let id = 0;
  const timers = new Map();
  const writes = [];
  const writer = createDebouncedDiagramWriter((value) => writes.push(value), 250,
    (callback) => { const timerId = ++id; timers.set(timerId, callback); return timerId; },
    (timerId) => timers.delete(timerId));
  writer.schedule("drag-1");
  writer.schedule("drag-2");
  writer.schedule("pointer-up");
  assert.equal(timers.size, 1);
  assert.deepEqual(writes, []);
  [...timers.values()][0]();
  assert.deepEqual(writes, ["pointer-up"]);
});

test("flush preserves the latest draft on teardown and cancel discards an unwanted write", () => {
  let id = 0;
  const timers = new Map();
  const writes = [];
  const writer = createDebouncedDiagramWriter((value) => writes.push(value), 250,
    (callback) => { const timerId = ++id; timers.set(timerId, callback); return timerId; },
    (timerId) => timers.delete(timerId));
  writer.schedule("latest-board");
  writer.flush();
  assert.deepEqual(writes, ["latest-board"]);
  assert.equal(timers.size, 0);
  writer.schedule("cancelled-board");
  writer.cancel();
  assert.deepEqual(writes, ["latest-board"]);
  assert.equal(timers.size, 0);
});
