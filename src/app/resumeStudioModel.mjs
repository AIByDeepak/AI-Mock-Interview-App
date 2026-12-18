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

export async function fetchResumeExport({ apiBase, accessToken, format, draft, fetchImpl = fetch }) {
  if (format !== "pdf" && format !== "docx") throw new Error("Choose PDF or DOCX export.");
  if (typeof draft !== "string" || !draft.trim()) throw new Error("Add an editable resume draft before exporting.");
  const response = await fetchImpl(`${apiBase}/api/resume/export/${format}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ resume: draft }),
  });
  if (!response.ok) {
    let detail = "";
    try { detail = await response.text(); } catch { /* Use a status-based fallback. */ }
    throw new Error(detail || `Resume export is unavailable (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("The export service returned an empty file.");
  return { blob, filename: `resume.${format}` };
}
