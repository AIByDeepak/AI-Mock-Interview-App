import { parseDiagram } from "./designDiagram.mjs";

const NODE_WIDTH = 190;
const NODE_HEIGHT = 78;
const MAX_PNG_PIXELS = 24_000_000;
const KIND_COLORS = Object.freeze({
  client: "#e8f2ff", service: "#eeeaff", database: "#e8f7ef", queue: "#fff4df",
  class: "#eeeaff", "load-balancer": "#e8f2ff", "api-gateway": "#e8f2ff", cache: "#fff4df",
  cdn: "#e8f2ff", "object-storage": "#e8f7ef", kubernetes: "#e8f2ff", interface: "#f2edff", participant: "#fff4df",
});

function validXmlText(value) {
  return Array.from(String(value ?? ""), (character) => {
    const code = character.codePointAt(0);
    return code === 9 || code === 10 || code === 13 || (code >= 0x20 && code <= 0xd7ff)
      || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff)
      ? character : " ";
  }).join("");
}

function escapeXml(value) {
  return validXmlText(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function svgText(value, x, y, className) {
  return `<text class="${className}" x="${x}" y="${y}">${escapeXml(value)}</text>`;
}

function compactText(value, limit) {
  const text = String(value ?? "");
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** Generate a self-contained, script-free SVG from the validated diagram graph. */
export function renderDesignDiagramSvg(value, mode = "HLD") {
  const diagram = parseDiagram(value);
  if (!diagram) throw new Error("This diagram contains invalid or oversized graph data.");
  const normalizedMode = String(mode).toUpperCase();
  if (normalizedMode !== "HLD" && normalizedMode !== "LLD") throw new Error("Choose HLD or LLD diagram mode.");
  const width = Math.min(12_000, Math.max(640, ...diagram.nodes.map((node) => node.x + NODE_WIDTH + 24)));
  const height = Math.min(12_000, Math.max(360, ...diagram.nodes.map((node) => node.y + NODE_HEIGHT + 24)));
  const positions = new Map(diagram.nodes.map((node) => [node.id, node]));
  const edges = diagram.edges.map((edge) => {
    const from = positions.get(edge.from);
    const to = positions.get(edge.to);
    const x1 = from.x + NODE_WIDTH / 2;
    const y1 = from.y + NODE_HEIGHT / 2;
    const x2 = to.x + NODE_WIDTH / 2;
    const y2 = to.y + NODE_HEIGHT / 2;
    const label = edge.label ? svgText(edge.label, (x1 + x2) / 2, (y1 + y2) / 2 - 8, "edge-label") : "";
    return `<g class="edge"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#arrow)"/>${label}</g>`;
  }).join("");
  const nodes = diagram.nodes.map((node) => {
    const color = KIND_COLORS[node.kind] ?? "#eeeaff";
    const title = escapeXml(compactText(node.title || "Untitled", 25));
    const detail = escapeXml(compactText(node.detail || "", 30));
    const kind = escapeXml(node.kind.replace(/-/g, " ").toUpperCase());
    return `<g class="node"><rect x="${node.x}" y="${node.y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="12" fill="${color}"/><text class="kind" x="${node.x + 12}" y="${node.y + 19}">${kind}</text><text class="title" x="${node.x + 12}" y="${node.y + 42}">${title}</text><text class="detail" x="${node.x + 12}" y="${node.y + 61}">${detail}</text></g>`;
  }).join("");
  const accessibleComponents = diagram.nodes.map((node) => `${node.kind.replace(/-/g, " ")}: ${node.title}${node.detail ? `, ${node.detail}` : ""}`).join(". ");
  const description = `${diagram.nodes.length} ${diagram.nodes.length === 1 ? "component" : "components"} and ${diagram.edges.length} ${diagram.edges.length === 1 ? "connection" : "connections"}. ${accessibleComponents}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="diagram-title diagram-description"><title id="diagram-title">${normalizedMode} system design diagram</title><desc id="diagram-description">${escapeXml(description)}</desc><defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#dedce8"/></pattern><marker id="arrow" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#8778df"/></marker></defs><rect width="100%" height="100%" fill="#fbfbfe"/><rect width="100%" height="100%" fill="url(#grid)"/>${edges}${nodes}<style>.edge line{stroke:#8778df;stroke-width:2;stroke-dasharray:5 4}.edge-label{font:12px Arial,sans-serif;fill:#51488b;text-anchor:middle;paint-order:stroke;stroke:#fbfbfe;stroke-width:4px;stroke-linejoin:round}.kind{font:700 9px Arial,sans-serif;fill:#766c9e;letter-spacing:1px}.title{font:700 13px Arial,sans-serif;fill:#28263e}.detail{font:11px Arial,sans-serif;fill:#66647a}</style></svg>`;
}

/** Render a self-contained SVG string to a PNG Blob using only same-origin browser primitives. */
export async function rasterizeDesignDiagramSvg(svg, {
  documentRef = globalThis.document,
  URLRef = globalThis.URL,
  ImageClass = globalThis.Image,
} = {}) {
  if (typeof svg !== "string" || !svg.startsWith("<svg ") || !documentRef?.createElement || !URLRef?.createObjectURL || !ImageClass) {
    throw new Error("PNG export is unavailable in this browser.");
  }
  const match = svg.match(/<svg\b[^>]*\bwidth="(\d+)"[^>]*\bheight="(\d+)"/);
  if (!match) throw new Error("The diagram SVG has invalid dimensions.");
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 144_000_000) {
    throw new Error("The diagram is too large to export as PNG.");
  }
  const scale = Math.min(1, Math.sqrt(MAX_PNG_PIXELS / (width * height)));
  const outputWidth = Math.max(1, Math.floor(width * scale));
  const outputHeight = Math.max(1, Math.floor(height * scale));
  const objectUrl = URLRef.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new ImageClass();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("The diagram could not be rendered for PNG export."));
      image.src = objectUrl;
    });
    const canvas = documentRef.createElement("canvas");
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas rendering is unavailable for PNG export.");
    context.drawImage(image, 0, 0, outputWidth, outputHeight);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not encode the PNG file.")), "image/png");
    });
  } finally {
    URLRef.revokeObjectURL(objectUrl);
  }
}
