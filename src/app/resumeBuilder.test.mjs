import test from "node:test";
import assert from "node:assert/strict";
import { buildAtsResumeText, EMPTY_ATS_RESUME, prepareOnePageAtsResumeDraft, readSavedAtsResumeDraft, validateAtsResume } from "./resumeBuilder.mjs";

test("builds a linear ATS-friendly resume from structured fields", () => {
  const text = buildAtsResumeText({
    ...EMPTY_ATS_RESUME,
    fullName: "Ada Lovelace",
    headline: "Software Engineer",
    contact: "ada@example.com | London",
    summary: "Built reliable systems.",
    skills: "Java, SQL",
    experience: "Analytical Engine | Engineer | 1842\nDesigned a reusable engine.",
    education: "University of London | Mathematics",
  });
  assert.equal(text, "Ada Lovelace\n\nSoftware Engineer\n\nada@example.com | London\n\nSUMMARY\nBuilt reliable systems.\n\nSKILLS\nJava, SQL\n\nEXPERIENCE\nAnalytical Engine | Engineer | 1842\nDesigned a reusable engine.\n\nEDUCATION\nUniversity of London | Mathematics");
  assert.doesNotMatch(text, /<|>|\u{1F300}/u);
});

test("ignores delimiter-only contact input instead of inserting empty resume sections", () => {
  const text = buildAtsResumeText({
    ...EMPTY_ATS_RESUME,
    fullName: "Ada Lovelace",
    contact: " | || ",
    summary: "Built reliable systems.",
  });
  assert.equal(text, "Ada Lovelace\n\nSUMMARY\nBuilt reliable systems.");
  assert.doesNotMatch(text, /\n{3,}/);
});

test("requires a name and at least one resume evidence section", () => {
  assert.match(validateAtsResume(EMPTY_ATS_RESUME), /Add your name/);
  assert.match(validateAtsResume({ ...EMPTY_ATS_RESUME, fullName: "Ada" }), /at least one/);
  assert.throws(() => buildAtsResumeText(EMPTY_ATS_RESUME), /Add your name/);
});

test("enforces field limits and normalizes pasted line endings", () => {
  assert.match(validateAtsResume({ ...EMPTY_ATS_RESUME, fullName: "A".repeat(121), summary: "One line" }), /120 characters/);
  const text = buildAtsResumeText({ ...EMPTY_ATS_RESUME, fullName: "Ada", experience: "First\r\nSecond" });
  assert.match(text, /First\nSecond/);
  assert.doesNotMatch(text, /\r/);
});

test("does not prepare a replacement draft when the one-page export check fails", async () => {
  const input = { ...EMPTY_ATS_RESUME, fullName: "Ada Lovelace", experience: "Evidence-backed work" };
  let savedDraft = "Previously edited draft";
  try {
    savedDraft = await prepareOnePageAtsResumeDraft(input, async text => {
      assert.match(text, /Evidence-backed work/);
      throw new Error("This draft is too long for a readable one-page PDF.");
    });
  } catch (error) {
    assert.match(error.message, /too long for a readable one-page PDF/);
  }
  assert.equal(savedDraft, "Previously edited draft");
});

test("returns the exact validated text that should become the editable export source", async () => {
  const input = { ...EMPTY_ATS_RESUME, fullName: "Ada Lovelace", summary: "Built compiler tools." };
  let validatedText = "";
  const draft = await prepareOnePageAtsResumeDraft(input, async text => { validatedText = text; });
  assert.equal(draft, validatedText);
  assert.equal(draft, "Ada Lovelace\n\nSUMMARY\nBuilt compiler tools.");
});

test("loads saved ATS fields atomically and rejects field-specific oversized or malformed values", () => {
  const draft = { ...EMPTY_ATS_RESUME, fullName: "Ada Lovelace", experience: "Supported work" };
  assert.deepEqual(readSavedAtsResumeDraft({ draft }), draft);
  assert.deepEqual(readSavedAtsResumeDraft({ draft: { fullName: "Ada", summary: null } }), { ...EMPTY_ATS_RESUME, fullName: "Ada" });
  assert.throws(() => readSavedAtsResumeDraft({ draft: { ...draft, fullName: "A".repeat(121) } }), /invalid fullName field/);
  assert.throws(() => readSavedAtsResumeDraft({ draft: { ...draft, certifications: 7 } }), /invalid certifications field/);
  assert.throws(() => readSavedAtsResumeDraft({ draft: [] }), /invalid format/);
});


test("preserves intentional mixed-case candidate names in the ATS draft", () => {
  const text = buildAtsResumeText({ ...EMPTY_ATS_RESUME, fullName: "McDonald de la Cruz", summary: "Built reliable systems." });
  assert.match(text, /^McDonald de la Cruz\n/);
});
