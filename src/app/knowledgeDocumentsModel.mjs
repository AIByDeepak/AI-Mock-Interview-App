const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(["pdf", "docx", "txt"]);

/** Keep only safe metadata. In particular, never pass extracted content to the UI. */
export function toKnowledgeDocumentMetadata(value) {
  if (!value || typeof value !== "object" || typeof value.id !== "string" || typeof value.filename !== "string") return null;
  const characterCount = Number(value.characterCount);
  return {
    id: value.id,
    filename: value.filename.slice(0, 160),
    characterCount: Number.isFinite(characterCount) && characterCount >= 0 ? Math.min(Math.floor(characterCount), 30000) : 0,
    createdAt: typeof value.createdAt === "string" ? value.createdAt : "",
  };
}

export function toKnowledgeDocumentList(value) {
  return Array.isArray(value) ? value.map(toKnowledgeDocumentMetadata).filter(Boolean).slice(0, 50) : [];
}

/** Do not render one account's private file metadata under another authenticated token. */
export function visibleKnowledgeDocuments(documents, ownerToken, activeToken) {
  if (!activeToken || !ownerToken || ownerToken !== activeToken) return [];
  return toKnowledgeDocumentList(documents);
}

export function validateKnowledgeDocumentFile(file) {
  if (!file || typeof file.name !== "string") return "Choose a PDF, DOCX, or UTF-8 TXT document.";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension ?? "")) return "Only PDF, DOCX, and TXT documents are supported.";
  if (!Number.isFinite(file.size) || file.size <= 0) return "Choose a non-empty document.";
  if (file.size > MAX_FILE_BYTES) return "Documents must be 5 MB or smaller.";
  return "";
}

export function formatKnowledgeDocumentDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString();
}
