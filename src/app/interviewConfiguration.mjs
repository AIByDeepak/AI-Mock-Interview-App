export const INTERVIEW_EXPERIENCE_LEVELS = Object.freeze(["Entry level", "Early career", "Mid-level", "Senior", "Staff / Principal"]);
export const INTERVIEW_DIFFICULTIES = Object.freeze(["Beginner", "Intermediate", "Advanced"]);
export const MAX_INTERVIEW_ROLE_LENGTH = 120;

export function normalizeInterviewConfiguration(configuration) {
  const role = typeof configuration?.role === "string"
    ? configuration.role.normalize("NFKC").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/gu, " ")
    : "";
  const experience = configuration?.experience;
  const difficulty = configuration?.difficulty;
  if (!role) throw new Error("Enter the role you want to practice for.");
  if (role.length > MAX_INTERVIEW_ROLE_LENGTH) throw new Error(`Role must be ${MAX_INTERVIEW_ROLE_LENGTH} characters or fewer.`);
  if (!INTERVIEW_EXPERIENCE_LEVELS.includes(experience)) throw new Error("Choose a supported experience level.");
  if (!INTERVIEW_DIFFICULTIES.includes(difficulty)) throw new Error("Choose a supported interview difficulty.");
  return { role, experience, difficulty };
}
