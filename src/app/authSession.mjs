export const SESSION_REJECTED_MESSAGE = "Your sign-in is no longer accepted by the API. Sign in again to continue.";

/** Parse a protected API response and expire the local session on an authentication rejection. */
export async function readAuthenticatedJson(response, onSessionRejected) {
  let body = null;
  try { body = await response.json(); } catch { /* Keep a safe status-based message for empty responses. */ }

  if (!response.ok) {
    if (response.status === 401) {
      onSessionRejected();
      throw new Error(SESSION_REJECTED_MESSAGE);
    }
    const detail = body && typeof body === "object" && typeof body.detail === "string" ? body.detail : null;
    const message = body && typeof body === "object" && typeof body.message === "string" ? body.message : null;
    throw new Error(detail ?? message ?? `Request failed (${response.status})`);
  }

  return body;
}
