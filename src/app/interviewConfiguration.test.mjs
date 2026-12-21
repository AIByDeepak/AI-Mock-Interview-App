import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INTERVIEW_DIFFICULTIES, INTERVIEW_EXPERIENCE_LEVELS, MAX_INTERVIEW_ROLE_LENGTH, normalizeInterviewConfiguration } from "./interviewConfiguration.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("normalizes a role and preserves selected experience and difficulty", () => {
  assert.deepEqual(normalizeInterviewConfiguration({ role: "  Senior   Platform Engineer  ", experience: "Senior", difficulty: "Advanced" }), {
    role: "Senior Platform Engineer", experience: "Senior", difficulty: "Advanced",
  });
});

test("rejects blank, oversized, or unsupported interview configuration values", () => {
  assert.throws(() => normalizeInterviewConfiguration({ role: "   ", experience: "Entry level", difficulty: "Beginner" }), /Enter the role/);
  assert.throws(() => normalizeInterviewConfiguration({ role: "\u200B\uFEFF", experience: "Entry level", difficulty: "Beginner" }), /Enter the role/);
  assert.equal(normalizeInterviewConfiguration({ role: "Senior\u0000Engineer", experience: "Senior", difficulty: "Advanced" }).role, "Senior Engineer");
  assert.throws(() => normalizeInterviewConfiguration({ role: "x".repeat(MAX_INTERVIEW_ROLE_LENGTH + 1), experience: "Senior", difficulty: "Advanced" }), /120 characters/);
  assert.throws(() => normalizeInterviewConfiguration({ role: "Engineer", experience: "Executive", difficulty: "Advanced" }), /experience level/);
  assert.throws(() => normalizeInterviewConfiguration({ role: "Engineer", experience: "Senior", difficulty: "Impossible" }), /difficulty/);
});

test("configuration choices stay within the supported UI list", () => {
  assert.deepEqual(INTERVIEW_EXPERIENCE_LEVELS, ["Entry level", "Early career", "Mid-level", "Senior", "Staff / Principal"]);
  assert.deepEqual(INTERVIEW_DIFFICULTIES, ["Beginner", "Intermediate", "Advanced"]);
});

test("configured role, experience, and difficulty feed both session and AI interview requests", () => {
  assert.match(pageSource, /<InterviewConfigFields\b/);
  assert.match(pageSource, /role:\s*config\.role/);
  assert.match(pageSource, /experience:\s*interviewExperience/);
  assert.match(pageSource, /difficulty:\s*interviewDifficulty/);
  assert.doesNotMatch(pageSource, /role:\s*"Backend Engineer",\s*experience:\s*"Mid-level",\s*difficulty:\s*"Intermediate"/);
});
