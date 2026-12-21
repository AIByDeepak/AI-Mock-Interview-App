export const INTERVIEW_EXPERIENCE_LEVELS = Object.freeze(["Entry level", "Early career", "Mid-level", "Senior", "Staff / Principal"]);
export const INTERVIEW_DIFFICULTIES = Object.freeze(["Beginner", "Intermediate", "Advanced"]);
export const MAX_INTERVIEW_ROLE_LENGTH = 120;

/** Keep controlled selects visibly invalid instead of displaying a valid first option for stale values. */
export function interviewSelectionValue(value, options) {
  return typeof value === "string" && Array.isArray(options) && options.includes(value) ? value : "";
}

function normalizeInterviewRole(value) {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/gu, " ")
    : "";
}

/** Keep field-level accessibility state consistent with the start request validation. */
export function isInterviewRoleInputInvalid(value) {
  const role = normalizeInterviewRole(value);
  return !role || role.length > MAX_INTERVIEW_ROLE_LENGTH;
}

export function normalizeInterviewConfiguration(configuration) {
  const role = normalizeInterviewRole(configuration?.role);
  const experience = configuration?.experience;
  const difficulty = configuration?.difficulty;
  if (!role) throw new Error("Enter the role you want to practice for.");
  if (role.length > MAX_INTERVIEW_ROLE_LENGTH) throw new Error(`Role must be ${MAX_INTERVIEW_ROLE_LENGTH} characters or fewer.`);
  if (!INTERVIEW_EXPERIENCE_LEVELS.includes(experience)) throw new Error("Choose a supported experience level.");
  if (!INTERVIEW_DIFFICULTIES.includes(difficulty)) throw new Error("Choose a supported interview difficulty.");
  return { role, experience, difficulty };
}
