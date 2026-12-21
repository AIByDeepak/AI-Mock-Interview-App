export const MAX_PRIVACY_EXPORT_BYTES = 16 * 1024 * 1024;
export const PRIVACY_EXPORT_TIMEOUT_MS = 30_000;

export function privacyExportFeedbackBelongsTo(ownerToken, currentToken) {
  return Boolean(ownerToken && currentToken && ownerToken === currentToken);
}

/** Keeps account exports scoped to the token/account that started the request. */
export function createPrivacyExportRequestGate() {
  let generation = 0;
  let accountKey;
  return {
    begin(nextAccountKey) { accountKey = nextAccountKey; return ++generation; },
    invalidate() { generation += 1; accountKey = undefined; },
    isCurrent(requestId, currentAccountKey = accountKey) { return requestId === generation && currentAccountKey === accountKey; },
  };
}

function exportError(status) {
  if (status === 401) return new Error("Sign in again to download your account data.");
  if (status === 403) return new Error("Your account is not allowed to download this export.");
  if (status === 413) return new Error("This export is too large to download here. Contact support for assistance.");
  return new Error("The account export is temporarily unavailable. Please try again.");
}

/** Reads only a bounded JSON attachment; never falls back to an unbounded body buffer. */
export async function readPrivacyExport(response, maxBytes = MAX_PRIVACY_EXPORT_BYTES) {
  if (!response?.ok) throw exportError(response?.status);
  const contentType = response.headers?.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") throw new Error("The export endpoint returned an unexpected file type.");

  const declaredLength = response.headers?.get("content-length");
  if (declaredLength !== null && declaredLength !== undefined) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) throw new Error("The export response has an invalid size.");
    if (parsedLength > maxBytes) throw exportError(413);
  }

  const reader = response.body?.getReader?.();
  if (!reader) throw new Error("This browser cannot safely stream the account export.");
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw exportError(413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("shape");
  } catch {
    throw new Error("The export response is not valid JSON.");
  }
  return bytes;
}

/** Authenticated, no-store export with a deadline covering fetch and streamed body reads. */
export async function fetchPrivacyExport({ fetchImpl = fetch, url, token, signal, onSessionRejected = () => {}, timeoutMs = PRIVACY_EXPORT_TIMEOUT_MS }) {
  const controller = new AbortController();
  let timedOut = false;
  let cancelRequest;
  const cancellation = new Promise((_resolve, reject) => { cancelRequest = reject; });
  const cancel = () => { controller.abort(); cancelRequest(new Error("The account export was cancelled.")); };
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  let timeoutReject;
  const timeout = new Promise((_resolve, reject) => { timeoutReject = reject; });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); timeoutReject(new Error("The account export timed out. Check your connection and retry.")); }, timeoutMs);
  try {
    const work = (async () => {
      const response = await fetchImpl(url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, credentials: "omit", cache: "no-store", signal: controller.signal });
      // An aborted previous-account request may still settle if a fetch adapter
      // ignores cancellation. Its late 401 must not sign out the current owner.
      if (response.status === 401 && !controller.signal.aborted && !signal?.aborted) onSessionRejected();
      return readPrivacyExport(response);
    })();
    return await Promise.race([work, timeout, cancellation]);
  } catch (error) {
    if (timedOut) throw new Error("The account export timed out. Check your connection and retry.");
    if (signal?.aborted) throw new Error("The account export was cancelled.");
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
