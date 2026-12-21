export const NODE_KINDS = ["client", "service", "database", "queue", "class", "load-balancer", "api-gateway", "cache", "cdn", "object-storage", "kubernetes", "interface", "participant"];
export const MAX_DIAGRAM_IMPORT_BYTES = 1_000_000;
export const MAX_UML_MEMBERS_PER_KIND = 12;
export const MAX_UML_MEMBER_CHARS = 100;
const EMPTY_DISPLAY_DIAGRAM = { nodes: [], edges: [] };

/** Small editable examples help users start a design instead of facing an empty canvas. */
export function createDesignExample(mode, idFactory = () => crypto.randomUUID()) {
  const definitions = String(mode).toUpperCase() === "LLD"
    ? [
      ["class", "InterviewSession", "Owns interview state", ["id: UUID", "status: Status"], ["start()", "addTurn(turn)"]],
      ["interface", "QuestionGenerator", "Generates one next question", ["mode: String"], ["nextQuestion(context): Question"]],
      ["class", "InterviewService", "Coordinates session and generation", ["sessions: Repository"], ["begin(id)", "submitAnswer(id, answer)"]],
    ]
    : [
      ["client", "Candidate", "Browser interview workspace"],
      ["api-gateway", "API Gateway", "Auth, validation, routing"],
      ["service", "Interview API", "Session and AI orchestration"],
      ["database", "PostgreSQL", "Accounts, sessions, turns"],
      ["service", "Cloud AI Provider", "Question generation"],
    ];
  const nodes = definitions.map(([kind, title, detail, attributes, methods], index) => ({
    id: idFactory(), kind, title, detail, x: 60 + index * 240, y: 100,
    ...(attributes ? { attributes, methods } : {}),
  }));
  return { nodes, edges: nodes.slice(1).map((node, index) => ({
    id: idFactory(), from: nodes[index].id, to: node.id,
    label: String(mode).toUpperCase() === "LLD" ? "calls" : "request / response",
  })) };
}

/** Hide a previous account or mode board while the active board is loading. */
export function designDiagramForDisplay(diagram, ready) {
  return ready && diagram && Array.isArray(diagram.nodes) && Array.isArray(diagram.edges)
    ? diagram
    : EMPTY_DISPLAY_DIAGRAM;
}

export function normalizeUmlMembers(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string").map((item) => item.trim().slice(0, MAX_UML_MEMBER_CHARS))
    .filter(Boolean).slice(0, MAX_UML_MEMBERS_PER_KIND);
}

/** Keep blank lines while a user edits a UML member list; normalize only on commit. */
export function limitUmlMemberDraft(value) {
  if (typeof value !== "string") return "";
  return value.split("\n").slice(0, MAX_UML_MEMBERS_PER_KIND)
    .map((line) => line.slice(0, MAX_UML_MEMBER_CHARS)).join("\n");
}

export function isDiagramImportFileWithinLimit(fileSize) {
  return Number.isSafeInteger(fileSize) && fileSize >= 0 && fileSize <= MAX_DIAGRAM_IMPORT_BYTES;
}

/** Let the browser begin consuming an exported blob URL before revoking it. */
export function releaseDiagramExportUrlAfterDownload(url, revoke = URL.revokeObjectURL.bind(URL), setTimer = setTimeout) {
  if (typeof url !== "string" || !url || typeof revoke !== "function" || typeof setTimer !== "function") return false;
  setTimer(() => revoke(url), 0);
  return true;
}

/** Coalesce frequent drag updates into one storage write and flush the last draft on teardown. */
export function createDebouncedDiagramWriter(write, delayMs = 250, setTimer = setTimeout, clearTimer = clearTimeout) {
  let timer = null;
  let pending;
  let hasPending = false;
  const clear = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const flush = () => {
    if (!hasPending) return;
    clear();
    const value = pending;
    pending = undefined;
    hasPending = false;
    write(value);
  };
  return {
    schedule(value) {
      pending = value;
      hasPending = true;
      clear();
      timer = setTimer(flush, delayMs);
    },
    flush,
    cancel() {
      clear();
      pending = undefined;
      hasPending = false;
    },
  };
}

export function parseDiagram(value) {
  if (!value || typeof value !== "object") return null;
  const candidate = value;
  if (!Array.isArray(candidate.nodes) || !Array.isArray(candidate.edges) || candidate.nodes.length > 100 || candidate.edges.length > 400) return null;
  const kinds = new Set(NODE_KINDS);
  const nodes = candidate.nodes.filter((item) => item && typeof item === "object" && typeof item.id === "string" && item.id.length < 80 && kinds.has(item.kind) && typeof item.title === "string" && typeof item.detail === "string" && Number.isFinite(item.x) && Number.isFinite(item.y) && item.x >= 0 && item.y >= 0 && item.x < 10000 && item.y < 10000);
  const ids = new Set(nodes.map((node) => node.id));
  const edgeIds = new Set();
  const edges = candidate.edges.filter((item) => {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || item.id.length >= 80
      || edgeIds.has(item.id) || typeof item.from !== "string" || typeof item.to !== "string"
      || item.from === item.to || !ids.has(item.from) || !ids.has(item.to) || typeof item.label !== "string") return false;
    edgeIds.add(item.id);
    return true;
  });
  if (ids.size !== nodes.length) return null;
  if (nodes.length !== candidate.nodes.length || edges.length !== candidate.edges.length) return null;
  return { nodes: nodes.map((node) => ({ ...node, title: node.title.slice(0, 60), detail: node.detail.slice(0, 140), ...(node.kind === "class" ? { attributes: normalizeUmlMembers(node.attributes), methods: normalizeUmlMembers(node.methods) } : {}) })), edges: edges.map((edge) => ({ ...edge, label: edge.label.slice(0, 60) })) };
}

/** Parse the bounded, versioned JSON envelope produced by the board export action. */
export function parseDiagramImport(text, expectedMode) {
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > MAX_DIAGRAM_IMPORT_BYTES) {
    throw new Error("Diagram files must be smaller than 1 MB.");
  }
  let value;
  try { value = JSON.parse(text); }
  catch { throw new Error("This file is not valid diagram JSON."); }
  const mode = String(expectedMode).toUpperCase();
  if (!value || typeof value !== "object" || value.version !== 1 || value.mode !== mode) {
    throw new Error(`Choose a version 1 ${mode} diagram export.`);
  }
  const diagram = parseDiagram(value);
  if (!diagram) throw new Error("The diagram file contains invalid or oversized graph data.");
  return diagram;
}

export function connectDiagram(diagram, from, to, label, id = crypto.randomUUID()) {
  if (!diagram.nodes.some((node) => node.id === from) || !diagram.nodes.some((node) => node.id === to) || from === to) {
    throw new Error("Select two different components to connect.");
  }
  if (diagram.edges.some((edge) => edge.from === from && edge.to === to)) throw new Error("These components are already connected.");
  return { ...diagram, edges: [...diagram.edges, { id, from, to, label: String(label || "connects to").trim().slice(0, 60) || "connects to" }] };
}

export function moveDiagramNode(nodes, nodeId, x, y, boardWidth, boardHeight) {
  const nextX = Math.max(8, Math.min(Math.max(8, boardWidth - 190), x));
  const nextY = Math.max(8, Math.min(Math.max(8, boardHeight - 88), y));
  return nodes.map((node) => node.id === nodeId ? { ...node, x: nextX, y: nextY } : node);
}

export function removeDiagramNode(diagram, nodeId) {
  return { nodes: diagram.nodes.filter((node) => node.id !== nodeId), edges: diagram.edges.filter((edge) => edge.from !== nodeId && edge.to !== nodeId) };
}

/** Places nodes on a stable, non-overlapping grid and returns the canvas bounds needed to contain it. */
export function autoLayoutDiagram(nodes, options = {}) {
  if (!Array.isArray(nodes)) throw new TypeError("Diagram nodes must be an array.");
  const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const padding = Math.max(0, finite(options.padding, 16));
  const nodeWidth = Math.max(1, finite(options.nodeWidth, 190));
  const nodeHeight = Math.max(1, finite(options.nodeHeight, 78));
  const gapX = Math.max(0, finite(options.gapX, 32));
  const gapY = Math.max(0, finite(options.gapY, 28));
  const requestedWidth = Math.max(1, finite(options.boardWidth, 1200));
  const requestedHeight = Math.max(1, finite(options.boardHeight, 570));
  const width = Math.max(requestedWidth, nodeWidth + padding * 2);
  const columns = nodes.length ? Math.max(1, Math.floor((width - padding * 2 + gapX) / (nodeWidth + gapX))) : 0;
  const rows = nodes.length ? Math.ceil(nodes.length / columns) : 0;
  const height = Math.max(requestedHeight, padding * 2 + rows * nodeHeight + Math.max(0, rows - 1) * gapY);
  return {
    nodes: nodes.map((node, index) => ({
      ...node,
      x: padding + (index % columns) * (nodeWidth + gapX),
      y: padding + Math.floor(index / columns) * (nodeHeight + gapY),
    })),
    width,
    height,
    columns,
    rows,
  };
}

/** Lay out an LLD sequence view from participant nodes and edge insertion order. */
export function layoutSequenceDiagram(diagram, options = {}) {
  const participantWidth = Math.max(100, Number.isFinite(options.participantWidth) ? options.participantWidth : 150);
  const participantGap = Math.max(participantWidth + 24, Number.isFinite(options.participantGap) ? options.participantGap : 220);
  const top = Math.max(12, Number.isFinite(options.top) ? options.top : 24);
  const participants = (Array.isArray(diagram?.nodes) ? diagram.nodes : [])
    .filter((node) => node?.kind === "participant")
    .map((node, index) => ({ id: node.id, title: node.title || "Untitled participant", detail: node.detail || "", x: 32 + index * participantGap, index }));
  const participantIds = new Set(participants.map(({ id }) => id));
  const messages = (Array.isArray(diagram?.edges) ? diagram.edges : [])
    .filter((edge) => participantIds.has(edge?.from) && participantIds.has(edge?.to))
    .map((edge, index) => ({ id: edge.id, from: edge.from, to: edge.to, label: edge.label || "Message", order: index + 1, y: top + 82 + index * 64 }));
  const width = Math.max(420, 64 + participantWidth + Math.max(0, participants.length - 1) * participantGap);
  const height = Math.max(220, top + 112 + messages.length * 64);
  return {
    participants: participants.map((participant) => ({ ...participant, centerX: participant.x + participantWidth / 2 })),
    messages,
    participantWidth,
    width,
    height,
    lifelineTop: top + 58,
    lifelineBottom: height - 24,
    hasParticipants: participants.length > 0,
    hasMessages: messages.length > 0,
  };
}

function copyDiagram(diagram) {
  if (!diagram || !Array.isArray(diagram.nodes) || !Array.isArray(diagram.edges)) {
    throw new TypeError("A diagram history snapshot needs nodes and edges arrays.");
  }
  return { nodes: diagram.nodes.map((node) => ({ ...node })), edges: diagram.edges.map((edge) => ({ ...edge })) };
}

/** Bounded immutable snapshots for undo/redo; callers receive copies they can safely store in React state. */
export function createDiagramHistory(initialDiagram, maxEntries = 100) {
  const limit = Math.max(1, Math.floor(Number.isFinite(maxEntries) ? maxEntries : 100));
  let past = [];
  let present = copyDiagram(initialDiagram);
  let future = [];
  const snapshot = () => copyDiagram(present);
  const trim = (entries) => { if (entries.length > limit) entries.splice(0, entries.length - limit); };
  return {
    current: snapshot,
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    commit(nextDiagram) {
      const next = copyDiagram(nextDiagram);
      if (JSON.stringify(next) === JSON.stringify(present)) return snapshot();
      past.push(present);
      trim(past);
      present = next;
      future = [];
      return snapshot();
    },
    undo() {
      if (!past.length) return snapshot();
      future.unshift(present);
      present = past.pop();
      trim(future);
      return snapshot();
    },
    redo() {
      if (!future.length) return snapshot();
      past.push(present);
      trim(past);
      present = future.shift();
      return snapshot();
    },
    reset(nextDiagram = present) {
      present = copyDiagram(nextDiagram);
      past = [];
      future = [];
      return snapshot();
    },
  };
}

function normalizedTransformBounds(bounds = {}) {
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const minScale = Math.max(0.01, number(bounds.minScale, 0.5));
  const maxScale = Math.max(minScale, number(bounds.maxScale, 2));
  const minX = number(bounds.minX, -5000);
  const maxX = Math.max(minX, number(bounds.maxX, 5000));
  const minY = number(bounds.minY, -5000);
  const maxY = Math.max(minY, number(bounds.maxY, 5000));
  return { minScale, maxScale, minX, maxX, minY, maxY };
}

export function clampDiagramTransform(transform = {}, bounds = {}) {
  const limits = normalizedTransformBounds(bounds);
  const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
  return {
    scale: Math.min(limits.maxScale, Math.max(limits.minScale, finite(transform.scale, 1))),
    x: Math.min(limits.maxX, Math.max(limits.minX, finite(transform.x, 0))),
    y: Math.min(limits.maxY, Math.max(limits.minY, finite(transform.y, 0))),
  };
}

export function panDiagramTransform(transform, deltaX, deltaY, bounds = {}) {
  const current = clampDiagramTransform(transform, bounds);
  return clampDiagramTransform({
    ...current,
    x: current.x + (Number.isFinite(deltaX) ? deltaX : 0),
    y: current.y + (Number.isFinite(deltaY) ? deltaY : 0),
  }, bounds);
}

/** Zoom around a viewport point so the diagram point under the cursor stays anchored. */
export function zoomDiagramTransformAt(transform, factor, point = { x: 0, y: 0 }, bounds = {}) {
  const current = clampDiagramTransform(transform, bounds);
  const amount = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const limits = normalizedTransformBounds(bounds);
  const scale = Math.min(limits.maxScale, Math.max(limits.minScale, current.scale * amount));
  const ratio = scale / current.scale;
  const px = Number.isFinite(point.x) ? point.x : 0;
  const py = Number.isFinite(point.y) ? point.y : 0;
  return clampDiagramTransform({ scale, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio }, bounds);
}
