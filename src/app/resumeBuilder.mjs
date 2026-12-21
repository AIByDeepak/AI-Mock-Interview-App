export const EMPTY_ATS_RESUME = Object.freeze({
  fullName: "",
  headline: "",
  contact: "",
  summary: "",
  skills: "",
  experience: "",
  education: "",
  certifications: "",
});

const FIELD_LIMITS = Object.freeze({
  fullName: 120,
  headline: 160,
  contact: 240,
  summary: 1_500,
  skills: 1_200,
  experience: 8_000,
  education: 4_000,
  certifications: 2_000,
});

/** Validate an account-loaded draft as one unit so corrupt fields are never silently truncated or mixed. */
export function readSavedAtsResumeDraft(payload) {
  if (!payload || typeof payload !== "object" || !payload.draft || typeof payload.draft !== "object" || Array.isArray(payload.draft)) {
    throw new Error("The saved ATS resume draft has an invalid format.");
  }
  const draft = { ...EMPTY_ATS_RESUME };
  for (const [key, max] of Object.entries(FIELD_LIMITS)) {
    const value = payload.draft[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || value.length > max) {
      throw new Error(`The saved ATS resume draft has an invalid ${key} field. It was not loaded.`);
    }
    draft[key] = value;
  }
  return draft;
}

function cleanField(value) {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
}

export function validateAtsResume(input) {
  const values = Object.fromEntries(Object.keys(FIELD_LIMITS).map((key) => [key, cleanField(input?.[key])]));
  if (!values.fullName) return "Add your name before building the ATS resume.";
  if (!Object.entries(values).some(([key, value]) => key !== "fullName" && key !== "headline" && key !== "contact" && value)) {
    return "Add at least one summary, skill, experience, education, or certification entry.";
  }
  for (const [key, max] of Object.entries(FIELD_LIMITS)) {
    if (values[key].length > max) return `${key[0].toUpperCase()}${key.slice(1)} must be ${max.toLocaleString()} characters or fewer.`;
  }
  return "";
}

export function buildAtsResumeText(input) {
  const error = validateAtsResume(input);
  if (error) throw new Error(error);
  const values = Object.fromEntries(Object.keys(FIELD_LIMITS).map((key) => [key, cleanField(input[key])]));
  // Preserve the candidate's entered name, including intentional capitalization
  // (for example, "McDonald" or "de la Cruz") in exported applications.
  const sections = [values.fullName];
  if (values.headline) sections.push(values.headline);
  const contact = values.contact.split("|").map((part) => part.trim()).filter(Boolean).join(" | ");
  if (contact) sections.push(contact);

  for (const [label, key] of [
    ["SUMMARY", "summary"],
    ["SKILLS", "skills"],
    ["EXPERIENCE", "experience"],
    ["EDUCATION", "education"],
    ["CERTIFICATIONS", "certifications"],
  ]) {
    if (values[key]) sections.push(`${label}\n${values[key]}`);
  }
  const result = sections.join("\n\n");
  if (result.length > 20_000) throw new Error("This resume draft is too long to prepare safely. Shorten the entries and try again.");
  return result;
}

/** Build an ATS draft only after the caller confirms the one-page PDF can be rendered readably. */
export async function prepareOnePageAtsResumeDraft(input, validateOnePage) {
  if (typeof validateOnePage !== "function") throw new Error("A one-page export check is required before replacing the editable draft.");
  const text = buildAtsResumeText(input);
  await validateOnePage(text);
  return text;
}
