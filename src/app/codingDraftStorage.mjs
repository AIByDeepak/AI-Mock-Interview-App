const LEGACY_GUEST_DRAFT_KEY = "interviewos-coding-draft-v1";
const UUID_SUBJECT = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Decode a JWT subject only for a local storage namespace; this is not authentication. */
export function codingDraftStorageKey(token) {
  if (!token) return LEGACY_GUEST_DRAFT_KEY;
  if (typeof token !== "string") return null;
  try {
    const segments = token.split(".");
    if (segments.length !== 3 || !segments[1]) return null;
    const payload = segments[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "=")));
    const subject = decoded?.sub;
    if (typeof subject !== "string" || !UUID_SUBJECT.test(subject)) return null;
    return `${LEGACY_GUEST_DRAFT_KEY}-account-${subject.toLowerCase()}`;
  } catch {
    return null;
  }
}

export function readCodingDraft(storage, token) {
  const key = codingDraftStorageKey(token);
  if (!key) return "";
  try { return storage.getItem(key) ?? ""; } catch { return ""; }
}

export function writeCodingDraft(storage, token, value) {
  const key = codingDraftStorageKey(token);
  if (!key || typeof value !== "string") return false;
  try { storage.setItem(key, value); return true; } catch { return false; }
}

export function clearCodingDraft(storage, token) {
  const key = codingDraftStorageKey(token);
  if (!key) return false;
  try { storage.removeItem(key); return true; } catch { return false; }
}
