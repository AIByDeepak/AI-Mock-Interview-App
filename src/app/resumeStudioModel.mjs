export const MAX_RESUME_UPLOAD_BYTES = 5 * 1024 * 1024;
const RESUME_EXTENSIONS = new Set(["pdf", "docx", "txt"]);

export function validateResumeUpload(file) {
  if (!file || typeof file.name !== "string") return "Choose a PDF, DOCX, or TXT resume.";
  if (!file.name.trim()) return "The selected file needs a filename ending in .pdf, .docx, or .txt.";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !RESUME_EXTENSIONS.has(extension)) return "Unsupported file. Choose a PDF, DOCX, or TXT resume.";
  if (!Number.isFinite(file.size) || file.size <= 0) return "Choose a non-empty resume file.";
  if (file.size > MAX_RESUME_UPLOAD_BYTES) return "Resume files must be 5 MB or smaller.";
  return "";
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
