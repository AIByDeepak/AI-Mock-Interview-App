export const NODE_KINDS = ["client", "service", "database", "queue", "class"];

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
  const edges = candidate.edges.filter((item) => item && typeof item === "object" && typeof item.id === "string" && typeof item.from === "string" && typeof item.to === "string" && ids.has(item.from) && ids.has(item.to) && typeof item.label === "string");
  if (nodes.length !== candidate.nodes.length || edges.length !== candidate.edges.length) return null;
  return { nodes: nodes.map((node) => ({ ...node, title: node.title.slice(0, 60), detail: node.detail.slice(0, 140) })), edges: edges.map((edge) => ({ ...edge, label: edge.label.slice(0, 60) })) };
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
