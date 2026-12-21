export const DESIGN_REVIEW_TIMEOUT_MS = 75_000;
export const MAX_DESIGN_REVIEW_CHARS = 20_000;

export function buildDesignReviewRequest(mode, diagram) {
  if (mode !== "HLD" && mode !== "LLD") return { ok: false, error: "Choose HLD or LLD before requesting a review." };
  if (!diagram || !Array.isArray(diagram.nodes) || !Array.isArray(diagram.edges)) return { ok: false, error: "The current diagram is invalid." };
  if (!diagram.nodes.length) return { ok: false, error: "Add at least one component before requesting an AI review." };
  if (diagram.nodes.length > 100 || diagram.edges.length > 400) return { ok: false, error: "This diagram exceeds the review size limit." };
  const nodes = diagram.nodes.map((node) => ({
    id: String(node.id).slice(0, 80), kind: String(node.kind).slice(0, 40),
    title: String(node.title ?? "").slice(0, 60), detail: String(node.detail ?? "").slice(0, 140),
    x: Number.isFinite(node.x) ? Math.round(node.x) : 0, y: Number.isFinite(node.y) ? Math.round(node.y) : 0,
  }));
  const edges = diagram.edges.map((edge) => ({
    id: String(edge.id).slice(0, 80), from: String(edge.from).slice(0, 80), to: String(edge.to).slice(0, 80), label: String(edge.label ?? "").slice(0, 60),
  }));
  const request = { mode, diagram: { nodes, edges } };
  if (JSON.stringify(request).length > MAX_DESIGN_REVIEW_CHARS) return { ok: false, error: "This diagram is too large to review. Remove some detail and try again." };
  return { ok: true, request };
}

export function parseDesignReviewResponse(payload) {
  const review = typeof payload?.review === "string" ? payload.review.trim().slice(0, MAX_DESIGN_REVIEW_CHARS) : "";
  if (!review) throw new Error("The design review service returned no review. Retry after checking the API status.");
  const assumptions = Array.isArray(payload.assumptions)
    ? payload.assumptions.filter((item) => typeof item === "string" && item.trim()).slice(0, 10).map((item) => item.trim().slice(0, 500))
    : [];
  return { review, assumptions };
}

export function createDesignReviewLifecycle() {
  let sequence = 0;
  let active = null;
  return {
    begin() {
      active?.controller.abort();
      const controller = new AbortController();
      const generation = ++sequence;
      active = { controller, generation };
      return { generation, signal: controller.signal };
    },
    invalidate() { sequence += 1; active?.controller.abort(); active = null; },
    isCurrent(generation) { return active?.generation === generation && sequence === generation; },
    finish(generation) { if (active?.generation !== generation || sequence !== generation) return false; active = null; return true; },
  };
}
