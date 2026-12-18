import { parseDiagram } from "./designDiagram.mjs";

const legacyKey = "interviewos-design-workshop-v1";
function tokenSubject(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const subject = JSON.parse(atob(padded)).sub;
    return typeof subject === "string" && subject.length > 0 ? encodeURIComponent(subject) : "unknown";
  } catch { return "unknown"; }
}

export const designBoardStorageKey = (token, mode) => `${legacyKey}-${token ? tokenSubject(token) : "guest"}-${String(mode).toLowerCase()}`;

function emptyBoard() { return { nodes: [], edges: [] }; }

function localBoard(storage, mode, token) {
  try {
    const key = designBoardStorageKey(token, mode);
    const saved = storage.getItem(key) ?? (!token && mode === "HLD" ? storage.getItem(legacyKey) : null);
    return saved ? parseDiagram(JSON.parse(saved)) : null;
  } catch { return null; }
}

function errorMessage(body, status, action) {
  return body?.detail || body?.message || `Could not ${action} design board (HTTP ${status}).`;
}

export async function loadDesignBoard({ token, mode, apiBase = "", fetchImpl = fetch, storage = undefined }) {
  const normalizedMode = String(mode).toUpperCase();
  const localStorage = storage ?? window.localStorage;
  const local = localBoard(localStorage, normalizedMode, token);
  if (!token) return { diagram: local ?? emptyBoard(), source: local ? "local" : "empty", warning: "Sign in to sync this board across devices." };
  try {
    const response = await fetchImpl(`${apiBase}/api/design/boards/${normalizedMode}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errorMessage(body, response.status, "load"));
    const remote = parseDiagram(body?.diagram);
    if (!remote) throw new Error("The saved design board returned invalid data.");
    if (body.saved) return { diagram: remote, source: "account", warning: "" };
    return { diagram: local ?? remote, source: local ? "local" : "account", warning: "" };
  } catch (error) {
    return { diagram: local ?? emptyBoard(), source: local ? "local" : "empty", warning: error instanceof Error ? error.message : "Could not load your account design board." };
  }
}

export function saveLocalDesignBoard(storage, mode, diagram, token) {
  storage.setItem(designBoardStorageKey(token, String(mode).toUpperCase()), JSON.stringify(diagram));
}

export async function saveDesignBoard({ token, mode, diagram, apiBase = "", fetchImpl = fetch }) {
  if (!token) return { saved: false, warning: "Sign in to sync this board across devices." };
  const normalizedMode = String(mode).toUpperCase();
  const response = await fetchImpl(`${apiBase}/api/design/boards/${normalizedMode}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(diagram),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorMessage(body, response.status, "save"));
  return { saved: Boolean(body.saved), warning: "" };
}
