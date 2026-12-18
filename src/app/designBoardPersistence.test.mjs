import test from "node:test";
import assert from "node:assert/strict";
import { designBoardStorageKey, loadDesignBoard, saveDesignBoard, saveLocalDesignBoard } from "./designBoardPersistence.mjs";

const board = { nodes: [{ id: "api", kind: "service", title: "API", detail: "Owns requests", x: 12, y: 20 }], edges: [] };
const token = (subject) => `header.${btoa(JSON.stringify({ sub: subject })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")}.signature`;
function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), values };
}

test("a saved account board is authoritative over the owner's local draft", async () => {
  const session = token("owner-a");
  const storage = makeStorage({ [designBoardStorageKey(session, "HLD")]: JSON.stringify({ nodes: [], edges: [] }) });
  const loaded = await loadDesignBoard({ token: session, mode: "HLD", storage, fetchImpl: async () => ({ ok: true, json: async () => ({ saved: true, diagram: board }) }) });
  assert.equal(loaded.source, "account");
  assert.equal(loaded.diagram.nodes[0].id, "api");
});

test("first account load preserves a valid owner-scoped local board for migration", async () => {
  const session = token("owner-a");
  const storage = makeStorage({ [designBoardStorageKey(session, "HLD")]: JSON.stringify(board) });
  const loaded = await loadDesignBoard({ token: session, mode: "HLD", storage, fetchImpl: async () => ({ ok: true, json: async () => ({ saved: false, diagram: { nodes: [], edges: [] } }) }) });
  assert.equal(loaded.source, "local");
  assert.equal(loaded.diagram.nodes[0].id, "api");
  saveLocalDesignBoard(storage, "HLD", loaded.diagram, session);
  assert.ok(storage.getItem(designBoardStorageKey(session, "HLD")));
});

test("a failed account read uses a validated local draft and surfaces the error", async () => {
  const session = token("owner-a");
  const storage = makeStorage({ [designBoardStorageKey(session, "LLD")]: JSON.stringify(board) });
  const loaded = await loadDesignBoard({ token: session, mode: "LLD", storage, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ detail: "Backend unavailable" }) }) });
  assert.equal(loaded.diagram.nodes[0].id, "api");
  assert.match(loaded.warning, /Backend unavailable/);
});

test("one signed-in account never falls back to another account's local board", async () => {
  const ownerA = token("owner-a");
  const ownerB = token("owner-b");
  const storage = makeStorage({ [designBoardStorageKey(ownerA, "HLD")]: JSON.stringify(board) });
  const loaded = await loadDesignBoard({ token: ownerB, mode: "HLD", storage, fetchImpl: async () => ({ ok: true, json: async () => ({ saved: false, diagram: { nodes: [], edges: [] } }) }) });
  assert.equal(loaded.diagram.nodes.length, 0);
});

test("account save carries the authenticated token and bounded board payload", async () => {
  let captured;
  const session = token("owner-a");
  const result = await saveDesignBoard({ token: session, mode: "LLD", diagram: board, apiBase: "https://api.example", fetchImpl: async (...args) => { captured = args; return { ok: true, json: async () => ({ saved: true }) }; } });
  assert.equal(result.saved, true);
  assert.equal(captured[0], "https://api.example/api/design/boards/LLD");
  assert.equal(captured[1].method, "PUT");
  assert.equal(captured[1].headers.Authorization, `Bearer ${session}`);
  assert.equal(JSON.parse(captured[1].body).nodes.length, 1);
});
