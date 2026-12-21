import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { autoLayoutDiagram, clampDiagramTransform, connectDiagram, createDebouncedDiagramWriter, createDesignExample, createDiagramHistory, designDiagramForDisplay, isDiagramImportFileWithinLimit, layoutSequenceDiagram, limitUmlMemberDraft, moveDiagramNode, normalizeUmlMembers, panDiagramTransform, parseDiagram, parseDiagramImport, releaseDiagramExportUrlAfterDownload, removeDiagramNode, zoomDiagramTransformAt, MAX_DIAGRAM_IMPORT_BYTES, MAX_UML_MEMBERS_PER_KIND, NODE_KINDS } from "./designDiagram.mjs";

const nodes = [
  { id: "a", kind: "service", title: "API", detail: "Handles requests", x: 20, y: 30 },
  { id: "b", kind: "database", title: "DB", detail: "Stores records", x: 280, y: 30 },
];
const emptyEdges = { nodes, edges: [] };

test("previous account board data stays hidden until the active board is ready", () => {
  const privateBoard = { nodes, edges: [{ id: "e1", from: "a", to: "b", label: "owns" }] };
  assert.deepEqual(designDiagramForDisplay(privateBoard, false), { nodes: [], edges: [] });
  assert.equal(designDiagramForDisplay(privateBoard, true), privateBoard);
});

test("HLD and LLD examples create editable, connected diagrams", () => {
  let id = 0;
  const nextId = () => `example-${++id}`;
  const hld = createDesignExample("HLD", nextId);
  const lld = createDesignExample("LLD", nextId);
  assert.equal(hld.nodes.length, 5);
  assert.equal(hld.edges.length, hld.nodes.length - 1);
  assert.ok(hld.nodes.some((node) => node.kind === "database"));
  assert.equal(parseDiagram(hld)?.nodes.length, 5);
  assert.equal(lld.nodes.length, 3);
  assert.equal(lld.edges.length, 2);
  assert.ok(lld.nodes.every((node) => node.attributes?.length && node.methods?.length));
  assert.equal(parseDiagram(lld)?.nodes.length, 3);
  assert.ok(lld.edges.every((edge) => edge.label === "calls"));
});

test("export blob URLs are revoked on a later task after the download click", () => {
  let scheduled;
  const released = [];
  const accepted = releaseDiagramExportUrlAfterDownload("blob:diagram", (url) => released.push(url), (callback, delay) => {
    assert.equal(delay, 0);
    scheduled = callback;
    return 1;
  });
  assert.equal(accepted, true);
  assert.deepEqual(released, [], "the browser gets the current task to start its download");
  scheduled();
  assert.deepEqual(released, ["blob:diagram"]);
});

test("UML class attributes and operations are normalized and survive safe JSON import/export", () => {
  const umlNode = { id: "class-1", kind: "class", title: "Order", detail: "Order aggregate", x: 10, y: 20,
    attributes: [" id: UUID ", "status: string", ...Array(20).fill("overflow"), 7],
    methods: ["+ cancel(): void"] };
  const parsed = parseDiagram({ nodes: [umlNode], edges: [] });
  assert.deepEqual(parsed.nodes[0].attributes.slice(0, 2), ["id: UUID", "status: string"]);
  assert.equal(parsed.nodes[0].attributes.length, MAX_UML_MEMBERS_PER_KIND);
  assert.deepEqual(parsed.nodes[0].methods, ["+ cancel(): void"]);
  const exported = JSON.stringify({ version: 1, mode: "LLD", ...parsed });
  assert.deepEqual(parseDiagramImport(exported, "LLD"), parsed);
});

test("UML member editor bounds text and component exposes structured editing", () => {
  assert.deepEqual(normalizeUmlMembers([" a ", "", "b".repeat(101)]), ["a", "b".repeat(100)]);
  const component = readFileSync(new URL("./DesignWorkshop.tsx", import.meta.url), "utf8");
  assert.match(component, /UML class attributes/);
  assert.match(component, /UML class operations/);
  assert.match(component, /commitClassMemberDraft\("attributes"/);
  assert.match(component, /commitClassMemberDraft\("methods"/);
});

test("UML member draft preserves an entered newline until the edit is committed", () => {
  const draft = limitUmlMemberDraft("id: UUID\n");
  assert.equal(draft, "id: UUID\n");
  assert.equal(limitUmlMemberDraft(`${draft}status: string`), "id: UUID\nstatus: string");
  assert.equal(limitUmlMemberDraft(Array(15).fill("x".repeat(120)).join("\n")).split("\n").length, MAX_UML_MEMBERS_PER_KIND);
  assert.equal(limitUmlMemberDraft("x".repeat(120)).length, 100);
  const component = readFileSync(new URL("./DesignWorkshop.tsx", import.meta.url), "utf8");
  assert.match(component, /onBlur=\{\(event\) => \{ if \(umlDraft\?\.key === `\$\{selected\.id\}:attributes`\)/);
});

test("invalid export object URLs do not schedule revocation", () => {
  let scheduled = false;
  assert.equal(releaseDiagramExportUrlAfterDownload("", () => {}, () => { scheduled = true; }), false);
  assert.equal(scheduled, false);
});

test("diagram restore accepts valid data and drops oversized text", () => {
  const parsed = parseDiagram({ nodes: [{ ...nodes[0], title: "x".repeat(90) }], edges: [] });
  assert.equal(parsed.nodes[0].title.length, 60);
});

test("HLD infrastructure and LLD UML/sequence components survive validation", () => {
  const diagrams = NODE_KINDS.map((kind, index) => ({ id: `node-${index}`, kind, title: kind, detail: "bounded component", x: index * 10, y: index * 5 }));
  const parsed = parseDiagram({ nodes: diagrams, edges: [] });
  assert.deepEqual(parsed.nodes.map((node) => node.kind), NODE_KINDS);
  for (const kind of ["load-balancer", "api-gateway", "cache", "cdn", "object-storage", "kubernetes"]) assert.ok(NODE_KINDS.includes(kind));
  for (const kind of ["class", "interface", "participant"]) assert.ok(NODE_KINDS.includes(kind));
});

test("diagram restore rejects malformed nodes, dangling edges, and oversized boards", () => {
  assert.equal(parseDiagram({ nodes: [{ ...nodes[0], kind: "script" }], edges: [] }), null);
  assert.equal(parseDiagram({ nodes, edges: [{ id: "e", from: "a", to: "missing", label: "x" }] }), null);
  assert.equal(parseDiagram({ nodes: Array(101).fill(nodes[0]), edges: [] }), null);
});

test("diagram restore rejects ambiguous duplicate IDs and invalid self-connections", () => {
  assert.equal(parseDiagram({ nodes: [nodes[0], { ...nodes[1], id: "a" }], edges: [] }), null);
  assert.equal(parseDiagram({ nodes, edges: [
    { id: "same", from: "a", to: "b", label: "first" },
    { id: "same", from: "b", to: "a", label: "duplicate edge ID" },
  ] }), null);
  assert.equal(parseDiagram({ nodes, edges: [{ id: "loop", from: "a", to: "a", label: "self loop" }] }), null);
});

test("diagram import accepts only bounded, valid JSON exports for the active board mode", () => {
  const encoded = JSON.stringify({ version: 1, mode: "HLD", ...emptyEdges });
  assert.deepEqual(parseDiagramImport(encoded, "HLD"), emptyEdges);
  assert.throws(() => parseDiagramImport("{broken", "HLD"), /valid diagram JSON/);
  assert.throws(() => parseDiagramImport(encoded, "LLD"), /LLD diagram export/);
  assert.throws(() => parseDiagramImport(JSON.stringify({ version: 1, mode: "HLD", nodes: Array(101).fill(nodes[0]), edges: [] }), "HLD"), /invalid or oversized/);
  assert.throws(() => parseDiagramImport(" ".repeat(1_000_001), "HLD"), /smaller than 1 MB/);
});

test("diagram file size can be rejected before reading its contents", () => {
  assert.equal(isDiagramImportFileWithinLimit(0), true);
  assert.equal(isDiagramImportFileWithinLimit(MAX_DIAGRAM_IMPORT_BYTES), true);
  assert.equal(isDiagramImportFileWithinLimit(MAX_DIAGRAM_IMPORT_BYTES + 1), false);
  assert.equal(isDiagramImportFileWithinLimit(-1), false);
  assert.equal(isDiagramImportFileWithinLimit(Number.POSITIVE_INFINITY), false);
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

test("automatic layout creates stable separated rows and returns bounds containing every node", () => {
  const input = Array.from({ length: 11 }, (_, index) => ({ ...nodes[index % nodes.length], id: `node-${index}` }));
  const layout = autoLayoutDiagram(input, { boardWidth: 500, boardHeight: 300, padding: 16, nodeWidth: 190, nodeHeight: 78, gapX: 32, gapY: 28 });
  assert.equal(layout.columns, 2);
  assert.equal(layout.rows, 6);
  for (const node of layout.nodes) {
    assert.ok(node.x >= 16 && node.y >= 16);
    assert.ok(node.x + 190 <= layout.width);
    assert.ok(node.y + 78 <= layout.height);
  }
  for (let left = 0; left < layout.nodes.length; left += 1) {
    for (let right = left + 1; right < layout.nodes.length; right += 1) {
      const a = layout.nodes[left];
      const b = layout.nodes[right];
      const overlaps = a.x < b.x + 190 && a.x + 190 > b.x && a.y < b.y + 78 && a.y + 78 > b.y;
      assert.equal(overlaps, false, `${a.id} overlaps ${b.id}`);
    }
  }
  assert.deepEqual(autoLayoutDiagram(input, { boardWidth: 500 }).nodes.map(({ x, y }) => [x, y]), autoLayoutDiagram(input, { boardWidth: 500 }).nodes.map(({ x, y }) => [x, y]));
});

test("automatic layout grows the reported canvas for narrow and tall boards", () => {
  const narrow = autoLayoutDiagram([nodes[0]], { boardWidth: 100, boardHeight: 40 });
  assert.ok(narrow.width >= narrow.nodes[0].x + 190);
  assert.ok(narrow.height >= narrow.nodes[0].y + 78);
  const empty = autoLayoutDiagram([], { boardWidth: 320, boardHeight: 180 });
  assert.deepEqual(empty.nodes, []);
  assert.equal(empty.rows, 0);
  assert.equal(empty.columns, 0);
});

test("LLD sequence layout separates participants and keeps participant messages in edge order", () => {
  const diagram = {
    nodes: [
      { ...nodes[0], id: "alice", kind: "participant", title: "Alice" },
      { ...nodes[1], id: "api", kind: "service", title: "API" },
      { ...nodes[1], id: "server", kind: "participant", title: "Server" },
      { ...nodes[0], id: "db", kind: "participant", title: "Database" },
    ],
    edges: [
      { id: "noise", from: "alice", to: "api", label: "non-sequence graph edge" },
      { id: "m1", from: "alice", to: "server", label: "request" },
      { id: "m2", from: "server", to: "db", label: "query" },
      { id: "m3", from: "db", to: "server", label: "result" },
    ],
  };
  const layout = layoutSequenceDiagram(diagram);
  assert.deepEqual(layout.participants.map(({ id }) => id), ["alice", "server", "db"]);
  assert.deepEqual(layout.messages.map(({ id, order, y }) => [id, order, y]), [["m1", 1, 106], ["m2", 2, 170], ["m3", 3, 234]]);
  assert.ok(layout.participants[1].centerX > layout.participants[0].centerX);
  assert.ok(layout.width >= layout.participants.at(-1).x + layout.participantWidth);
  assert.ok(layout.height > layout.messages.at(-1).y);
  assert.equal(layout.hasParticipants, true);
  assert.equal(layout.hasMessages, true);
});

test("LLD sequence layout reports useful empty states with zero or one participant", () => {
  const empty = layoutSequenceDiagram({ nodes: [], edges: [] });
  assert.equal(empty.hasParticipants, false);
  assert.equal(empty.hasMessages, false);
  const lone = layoutSequenceDiagram({ nodes: [{ ...nodes[0], id: "one", kind: "participant" }], edges: [] });
  assert.equal(lone.hasParticipants, true);
  assert.equal(lone.hasMessages, false);
  assert.equal(lone.messages.length, 0);
});

test("diagram history snapshots support undo, redo, branch reset, and bounded entries", () => {
  const history = createDiagramHistory({ nodes: [nodes[0]], edges: [] }, 2);
  const second = { nodes: [nodes[0], nodes[1]], edges: [] };
  const third = { nodes: [nodes[0], nodes[1], { ...nodes[0], id: "c" }], edges: [] };
  const fourth = { nodes: [nodes[0], nodes[1], { ...nodes[0], id: "c" }, { ...nodes[1], id: "d" }], edges: [] };
  history.commit(second);
  history.commit(third);
  history.commit(fourth);
  assert.equal(history.canUndo(), true);
  assert.deepEqual(history.undo(), third);
  assert.deepEqual(history.undo(), second);
  assert.equal(history.canUndo(), false); // Initial snapshot was evicted at the two-entry limit.
  assert.deepEqual(history.redo(), third);
  history.commit({ nodes: [nodes[1]], edges: [] });
  assert.equal(history.canRedo(), false);
  assert.deepEqual(history.undo(), third);
  const returned = history.current();
  returned.nodes[0].title = "mutated outside";
  assert.notEqual(history.current().nodes[0].title, "mutated outside");
});

test("diagram transforms clamp zoom and pan and preserve the cursor anchor when zooming", () => {
  const bounds = { minScale: 0.5, maxScale: 2, minX: -100, maxX: 100, minY: -80, maxY: 80 };
  assert.deepEqual(clampDiagramTransform({ scale: 8, x: -500, y: 500 }, bounds), { scale: 2, x: -100, y: 80 });
  assert.deepEqual(panDiagramTransform({ scale: 1, x: 90, y: -70 }, 40, -30, bounds), { scale: 1, x: 100, y: -80 });
  const before = { scale: 1, x: 10, y: -5 };
  const point = { x: 150, y: 90 };
  const zoomed = zoomDiagramTransformAt(before, 1.5, point, bounds);
  assert.deepEqual(zoomed, { scale: 1.5, x: -60, y: -52.5 });
  assert.deepEqual(zoomDiagramTransformAt(zoomed, 100, point, bounds), { scale: 2, x: -100, y: -80 });
  assert.deepEqual(clampDiagramTransform({ scale: Number.NaN, x: Infinity, y: -Infinity }), { scale: 1, x: 0, y: 0 });
});
