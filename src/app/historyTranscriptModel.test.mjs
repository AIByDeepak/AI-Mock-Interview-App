import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHistoryPaginationGate, createHistoryTranscriptGate, filterHistorySessions, HISTORY_PAGE_SIZE, historyAccountView, historyPageUrl, historyTranscriptStatus, mergeHistorySessions, readHistoryPage, readHistoryTranscript } from "./historyTranscriptModel.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("latest history selection wins and stale transcript responses cannot apply", () => {
  const gate = createHistoryTranscriptGate();
  const firstSelection = gate.begin("token-a");
  const secondSelection = gate.begin("token-a");
  assert.equal(gate.isCurrent(firstSelection, "token-a"), false);
  assert.equal(gate.isCurrent(secondSelection, "token-a"), true);
  assert.equal(gate.isCurrent(secondSelection, "token-b"), false);
  gate.invalidate();
  assert.equal(gate.isCurrent(secondSelection), false);
});

test("transcript responses are validated and ordered by saved turn index", () => {
  const turn = (id, index) => ({ id, index, speaker: "candidate", content: `Answer ${index}`, created_at: "2026-12-20T10:00:00Z" });
  assert.deepEqual(readHistoryTranscript([turn("later", 2), null, { ...turn("bad", 1), content: 7 }, turn("first", 1)]), [turn("first", 1), turn("later", 2)]);
  assert.throws(() => readHistoryTranscript({ turns: [] }), /invalid response/);
});

test("transcript panel states distinguish unselected, loading, error, empty, and ready", () => {
  assert.equal(historyTranscriptStatus({ selected: false, loading: false, error: "", turns: [] }), "unselected");
  assert.equal(historyTranscriptStatus({ selected: true, loading: true, error: "", turns: [] }), "loading");
  assert.equal(historyTranscriptStatus({ selected: true, loading: false, error: "failed", turns: [] }), "error");
  assert.equal(historyTranscriptStatus({ selected: true, loading: false, error: "", turns: [] }), "empty");
  assert.equal(historyTranscriptStatus({ selected: true, loading: false, error: "", turns: [{ id: "t" }] }), "ready");
});

test("history requests use the signed-in owner headers, abort signal, and latest request gate", () => {
  assert.match(pageSource, /requestAuthenticatedJson\(fetch, `\$\{API_BASE\}\/api\/sessions\/\$\{session\.id\}\/turns`, \{ headers: authHeaders\(\), signal: controller\.signal \}, sessionRejectedFor\(token\), 12_000\)/);
  assert.match(pageSource, /historyRequestGate\.current\.isCurrent\(request, token\)/);
  assert.match(pageSource, /historyRequestAbort\.current\?\.abort\(\)/);
  assert.match(pageSource, /Retry transcript/);
});

test("history view hides prior-account sessions, selected transcript, pagination and errors", () => {
  const oldSession = { id: "session-a", mode: "Java", role: "Engineer" };
  const oldTurn = { id: "turn-a", content: "Private answer" };
  const switched = historyAccountView({
    token: "token-b", ownerToken: "token-a", selectedToken: "token-a", turnsToken: "token-a",
    sessions: [oldSession], selected: oldSession, turns: [oldTurn], cursor: { id: "session-a" }, hasMore: true,
    pageLoading: false, pageLoadingToken: "token-a", pageError: "Account A error", pageErrorToken: "token-a",
    transcriptLoading: false, transcriptLoadingToken: "token-a", transcriptError: "Account A transcript error", transcriptErrorToken: "token-a",
  });
  assert.deepEqual(switched.sessions, []);
  assert.equal(switched.selected, null);
  assert.deepEqual(switched.turns, []);
  assert.equal(switched.cursor, null);
  assert.equal(switched.hasMore, false);
  assert.equal(switched.pageError, "");
  assert.equal(switched.transcriptError, "");

  const failedAccountB = historyAccountView({
    token: "token-b", ownerToken: "token-a", selectedToken: "token-a", turnsToken: "token-a",
    sessions: [oldSession], selected: oldSession, turns: [oldTurn], cursor: null, hasMore: false,
    pageLoading: false, pageLoadingToken: "token-b", pageError: "Could not load history", pageErrorToken: "token-b",
    transcriptLoading: false, transcriptLoadingToken: "token-b", transcriptError: "Could not load transcript", transcriptErrorToken: "token-b",
  });
  assert.deepEqual(failedAccountB.sessions, []);
  assert.equal(failedAccountB.pageError, "Could not load history");
  assert.equal(failedAccountB.transcriptError, "Could not load transcript");

  const loadedB = historyAccountView({
    token: "token-b", ownerToken: "token-b", selectedToken: "token-a", turnsToken: "token-a",
    sessions: [{ id: "session-b" }], selected: oldSession, turns: [oldTurn], cursor: null, hasMore: false,
    pageLoading: false, pageLoadingToken: "token-b", pageError: "", pageErrorToken: "token-b",
    transcriptLoading: false, transcriptLoadingToken: "token-b", transcriptError: "", transcriptErrorToken: "token-b",
  });
  assert.equal(loadedB.sessions[0].id, "session-b");
  assert.equal(loadedB.selected, null);
  assert.deepEqual(loadedB.turns, []);
  assert.match(pageSource, /historyAccountView\(\{ token, ownerToken: historyOwnerToken/);
  assert.match(pageSource, /historyRequestGate\.current\.begin\(token\)/);
});

test("history filters loaded records by mode or role and status without mutating source", () => {
  const sessions = [
    { id: "a", mode: "Java interview", role: "Backend Engineer", status: "COMPLETED" },
    { id: "b", mode: "Behavioral", role: "Product Manager", status: "ABANDONED" },
    { id: "c", mode: "Java interview", role: "SRE", status: "IN_PROGRESS" },
  ];
  assert.deepEqual(filterHistorySessions(sessions, { query: " java ", status: "completed" }).map(({ id }) => id), ["a"]);
  assert.deepEqual(filterHistorySessions(sessions, { query: "engineer" }).map(({ id }) => id), ["a"]);
  assert.deepEqual(filterHistorySessions(sessions, { status: "in_progress" }).map(({ id }) => id), ["c"]);
  assert.deepEqual(sessions.map(({ id }) => id), ["a", "b", "c"]);
  assert.equal(filterHistorySessions(undefined).length, 0);
});

test("history pages validate a stable cursor and merge duplicate session IDs without gaps", () => {
  const records = [
    { id: "b", mode: "Java", role: "Engineer", status: "COMPLETED", created_at: "2026-12-20T10:00:00Z" },
    { id: "a", mode: "Java", role: "Engineer", status: "COMPLETED", created_at: "2026-12-20T10:00:00Z" },
  ];
  const page = readHistoryPage({ items: records, hasMore: true, nextCursor: { id: "a", createdAt: records[1].created_at } });
  assert.equal(page.nextCursor.id, "a");
  assert.equal(HISTORY_PAGE_SIZE, 50);
  assert.equal(mergeHistorySessions([records[0]], [records[1], { ...records[0], role: "Updated" }]).length, 2);
  assert.equal(mergeHistorySessions([records[0]], [{ ...records[0], role: "Updated" }])[0].role, "Updated");
  assert.match(historyPageUrl("https://api.test", page.nextCursor), /beforeId=a/);
  assert.match(historyPageUrl("https://api.test", page.nextCursor), /beforeCreatedAt=/);
  assert.throws(() => readHistoryPage({ items: records, hasMore: true, nextCursor: null }), /cursor is invalid/);
});

test("pagination gate prevents an earlier account response from appending sessions", () => {
  const gate = createHistoryPaginationGate();
  const accountA = gate.begin("token-a");
  gate.invalidate();
  const accountB = gate.begin("token-b");
  assert.equal(gate.isCurrent(accountA, "token-a"), false);
  assert.equal(gate.isCurrent(accountB, "token-b"), true);
});

test("History page requests cursor pages and exposes retryable load-more states", () => {
  assert.match(pageSource, /historyPageUrl\(API_BASE, historyCursor/);
  assert.match(pageSource, /Load more sessions/);
  assert.match(pageSource, /historyPageError/);
  assert.match(pageSource, /mergeHistorySessions/);
});
