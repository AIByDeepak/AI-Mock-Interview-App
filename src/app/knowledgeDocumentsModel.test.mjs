import test from "node:test";
import assert from "node:assert/strict";
import { formatKnowledgeDocumentDate, toKnowledgeDocumentList, toKnowledgeDocumentMetadata, validateKnowledgeDocumentFile, visibleKnowledgeDocuments } from "./knowledgeDocumentsModel.mjs";

test("metadata allowlist excludes extracted content and caps list size", () => {
  const record = { id: "doc-1", filename: "notes.txt", characterCount: 24, createdAt: "2026-12-18T10:00:00Z", content: "private extracted text", text: "private" };
  assert.deepEqual(toKnowledgeDocumentMetadata(record), {
    id: "doc-1", filename: "notes.txt", characterCount: 24, createdAt: "2026-12-18T10:00:00Z",
  });
  assert.equal("content" in toKnowledgeDocumentMetadata(record), false);
  assert.equal(toKnowledgeDocumentList(Array.from({ length: 55 }, (_, index) => ({ ...record, id: `doc-${index}` }))).length, 50);
  assert.equal(toKnowledgeDocumentMetadata({ id: "bad" }), null);
});

test("document validation accepts supported formats and rejects unsafe size or type", () => {
  assert.equal(validateKnowledgeDocumentFile({ name: "resume.PDF", size: 1024 }), "");
  assert.equal(validateKnowledgeDocumentFile({ name: "notes.docx", size: 1024 }), "");
  assert.match(validateKnowledgeDocumentFile({ name: "script.html", size: 10 }), /Only PDF/);
  assert.match(validateKnowledgeDocumentFile({ name: "large.txt", size: 5 * 1024 * 1024 + 1 }), /5 MB/);
  assert.match(validateKnowledgeDocumentFile({ name: "empty.txt", size: 0 }), /non-empty/);
});

test("private document metadata is hidden immediately when the account token changes", () => {
  const documents = [{ id: "doc-1", filename: "notes.txt", characterCount: 12 }];
  assert.deepEqual(visibleKnowledgeDocuments(documents, "token-a", "token-b"), []);
  assert.deepEqual(visibleKnowledgeDocuments(documents, "token-a", ""), []);
  assert.equal(visibleKnowledgeDocuments(documents, "token-a", "token-a").length, 1);
});

test("date formatting handles invalid backend timestamps", () => {
  assert.equal(formatKnowledgeDocumentDate("not-a-date"), "Date unavailable");
  assert.equal(formatKnowledgeDocumentDate(""), "Date unavailable");
  assert.notEqual(formatKnowledgeDocumentDate("2026-12-18T10:00:00Z"), "Date unavailable");
});
