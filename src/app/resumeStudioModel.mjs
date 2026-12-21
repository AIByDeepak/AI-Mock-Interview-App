export const MAX_RESUME_UPLOAD_BYTES = 5 * 1024 * 1024;
const RESUME_EXTENSIONS = new Set(["pdf", "docx", "txt"]);
export const MAX_JOB_DESCRIPTION_CHARS = 20_000;
const JOB_DESCRIPTION_EXTENSIONS = new Set(["pdf", "docx", "txt"]);

export function validateResumeUpload(file) {
  if (!file || typeof file.name !== "string") return "Choose a PDF, DOCX, or TXT resume.";
  if (!file.name.trim()) return "The selected file needs a filename ending in .pdf, .docx, or .txt.";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !RESUME_EXTENSIONS.has(extension)) return "Unsupported file. Choose a PDF, DOCX, or TXT resume.";
  if (!Number.isFinite(file.size) || file.size <= 0) return "Choose a non-empty resume file.";
  if (file.size > MAX_RESUME_UPLOAD_BYTES) return "Resume files must be 5 MB or smaller.";
  return "";
}

export function readDroppedResumeFile(files) {
  const selectedFiles = Array.from(files ?? []);
  if (selectedFiles.length === 0) return { file: null, error: "Drop one PDF, DOCX, or TXT resume here." };
  if (selectedFiles.length > 1) return { file: null, error: "Drop one resume at a time." };
  const file = selectedFiles[0];
  const error = validateResumeUpload(file);
  return error ? { file: null, error } : { file, error: "" };
}

export function validateJobDescriptionUpload(file) {
  if (!file || typeof file.name !== "string") return "Choose a PDF, DOCX, or TXT job description.";
  if (!file.name.trim()) return "The selected file needs a filename ending in .pdf, .docx, or .txt.";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !JOB_DESCRIPTION_EXTENSIONS.has(extension)) return "Unsupported file. Choose a PDF, DOCX, or TXT job description.";
  if (!Number.isFinite(file.size) || file.size <= 0) return "Choose a non-empty job description file.";
  if (file.size > MAX_RESUME_UPLOAD_BYTES) return "Job description files must be 5 MB or smaller.";
  return "";
}

export function validateJobDescriptionText(value) {
  if (typeof value !== "string" || !value.trim()) return "Add a target job description first.";
  if (value.length > MAX_JOB_DESCRIPTION_CHARS) return `Job description exceeds the ${MAX_JOB_DESCRIPTION_CHARS.toLocaleString()} character limit. Shorten it before analysis.`;
  return "";
}

export function readParsedJobDescription(payload, fallbackFilename = "job-description") {
  if (!payload || typeof payload !== "object") throw new Error("The job description parser returned an invalid response.");
  if (typeof payload.text !== "string" || !payload.text.trim()) throw new Error("The parser returned no job description text. Try a text-based PDF, DOCX, or TXT file.");
  if (payload.text.length > MAX_JOB_DESCRIPTION_CHARS) throw new Error("The extracted job description exceeded the 20,000 character limit.");
  const filename = typeof payload.filename === "string" && payload.filename.trim() ? payload.filename.trim().slice(0, 180) : fallbackFilename;
  return { filename, text: payload.text };
}

export function canShareCareerContext({ token, consent, consentReady, consentBusy }) {
  return Boolean(token && consent && consentReady && !consentBusy);
}

export function canLoadCareerContextConsent({ token, authRole }) {
  const role = String(authRole ?? "").trim().toUpperCase();
  return Boolean(token && ["USER", "ADMIN", "ROLE_USER", "ROLE_ADMIN"].includes(role));
}

export function careerContextBlockReason({ token, consent, consentReady, consentBusy }) {
  if (!token) return "Sign in before sending resume or job description content for analysis.";
  if (consentBusy) return "Wait for your consent choice to finish saving before requesting AI analysis.";
  if (!consentReady) return "Your consent status is still loading. Wait before requesting AI analysis.";
  if (!consent) return "Record consent before sharing resume or job description content with your AI provider.";
  return "";
}

export function readResumeAnalysis(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("The AI provider returned no analysis. Retry when the service is available.");
  if (value.length > 20_000) throw new Error("The returned analysis exceeded the 20,000 character display limit.");
  return value;
}

const JD_ANALYSIS_FIELDS = ["requiredSkills", "preferredSkills", "responsibilities", "atsKeywords", "uncertainties"];
/** Validate the additive structured response while retaining the legacy text fallback. */
export function readStructuredJobDescriptionAnalysis(payload) {
  const analysis = readResumeAnalysis(payload?.analysis);
  const scalar = (value) => typeof value === "string" ? value.trim().slice(0, 180) || "Not specified" : "Not specified";
  const structured = JD_ANALYSIS_FIELDS.every((field) => Array.isArray(payload?.[field]));
  const lists = Object.fromEntries(JD_ANALYSIS_FIELDS.map((field) => [field,
    Array.isArray(payload?.[field]) ? payload[field].filter((item) => typeof item === "string").map((item) => item.trim().slice(0, 180)).filter(Boolean).slice(0, 30) : [],
  ]));
  return { structured, analysis, role: scalar(payload?.role), seniority: scalar(payload?.seniority), ...lists };
}

/** Validate additive optimization sections while retaining the legacy text response. */
export function readStructuredResumeOptimization(payload) {
  const analysis = readResumeAnalysis(payload?.analysis);
  const fields = ["evidenceMatches", "gaps", "uncertainties", "rewriteSuggestions"];
  const structured = fields.every((field) => Array.isArray(payload?.[field]));
  const lists = Object.fromEntries(fields.map((field) => [field,
    Array.isArray(payload?.[field]) ? payload[field].filter((item) => typeof item === "string").map((item) => item.trim().slice(0, 240)).filter(Boolean).slice(0, 30) : [],
  ]));
  return { structured, analysis, ...lists };
}

/** Snapshot only the content that a confirmed provider action will send. */
export function createProviderActionReview(action, { resumeText, draftText, jobDescription } = {}) {
  if (!["jd-analysis", "resume-analysis", "rewrite"].includes(action)) return null;
  const review = { action, jobDescription: typeof jobDescription === "string" ? jobDescription : "" };
  if (action !== "jd-analysis") {
    const sourceResume = typeof resumeText === "string" && resumeText.trim()
      ? resumeText.trim()
      : typeof draftText === "string" ? draftText.trim() : "";
    review.resume = sourceResume;
  }
  return review;
}

/** Require the reviewed source and action to stay unchanged until confirmation. */
export function providerActionReviewMatches(review, current) {
  if (!review) return false;
  const latest = createProviderActionReview(review.action, current);
  if (!latest || latest.action !== review.action || latest.jobDescription !== review.jobDescription) return false;
  return review.action === "jd-analysis" || latest.resume === review.resume;
}
