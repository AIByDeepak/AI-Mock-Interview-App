import test from "node:test";
import assert from "node:assert/strict";
import { clearCodingDraft, codingDraftStorageKey, readCodingDraft, writeCodingDraft } from "./codingDraftStorage.mjs";

const tokenFor = (subject) => `header.${btoa(JSON.stringify({ sub: subject })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")}.signature`;
function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    values,
  };
}

test("authenticated drafts use validated account subject namespaces without storing the token", () => {
  const ownerA = tokenFor("9d63e361-45e1-4bd6-9b5f-9c5e1640e8e1");
  const ownerB = tokenFor("aafbcf52-fc32-4f41-a786-dd16e39fbfba");
  const keyA = codingDraftStorageKey(ownerA);
  const keyB = codingDraftStorageKey(ownerB);
  assert.notEqual(keyA, keyB);
  assert.equal(keyA.includes(ownerA), false);
  assert.equal(keyA.endsWith("9d63e361-45e1-4bd6-9b5f-9c5e1640e8e1"), true);
});

test("account drafts stay separate and reset affects only the active account", () => {
  const storage = memoryStorage();
  const ownerA = tokenFor("9d63e361-45e1-4bd6-9b5f-9c5e1640e8e1");
  const ownerB = tokenFor("aafbcf52-fc32-4f41-a786-dd16e39fbfba");
  assert.equal(writeCodingDraft(storage, ownerA, "owner A code"), true);
  assert.equal(writeCodingDraft(storage, ownerB, "owner B code"), true);
  assert.equal(readCodingDraft(storage, ownerA), "owner A code");
  assert.equal(readCodingDraft(storage, ownerB), "owner B code");
  clearCodingDraft(storage, ownerB);
  assert.equal(readCodingDraft(storage, ownerB), "");
  assert.equal(readCodingDraft(storage, ownerA), "owner A code");
});

test("malformed authenticated tokens neither read nor write the guest draft", () => {
  const storage = memoryStorage();
  const malformed = "not-a-jwt";
  assert.equal(writeCodingDraft(storage, "", "guest code"), true);
  assert.equal(readCodingDraft(storage, malformed), "");
  assert.equal(writeCodingDraft(storage, malformed, "private code"), false);
  assert.equal(storage.values.size, 1);
  assert.equal(readCodingDraft(storage, ""), "guest code");
});

test("invalid JWT subjects and malformed payloads receive no storage namespace", () => {
  assert.equal(codingDraftStorageKey(tokenFor("someone@example.test")), null);
  assert.equal(codingDraftStorageKey("header.e30.signature"), null);
  assert.equal(codingDraftStorageKey("header.***.signature"), null);
});
