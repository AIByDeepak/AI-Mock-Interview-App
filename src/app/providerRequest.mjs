import { readAuthenticatedJson, SESSION_REJECTED_MESSAGE } from "./authSession.mjs";

/** Run an authenticated JSON request with a deadline that also covers body parsing. */
export async function requestAuthenticatedJson(fetchImpl, url, init, onSessionRejected, timeoutMs = 12_000) {
  const controller = new AbortController();
  const externalSignal = init.signal;
  let timer;
  let timedOut = false;
  let cancelled = false;
  let cancelRequest;
  const cancellation = new Promise((_, reject) => { cancelRequest = reject; });
  const cancel = () => {
    cancelled = true;
    controller.abort();
    cancelRequest(new Error("Request was cancelled."));
  };
  if (externalSignal?.aborted) cancel();
  else externalSignal?.addEventListener("abort", cancel, { once: true });
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error(`Request timed out after ${Math.ceil(timeoutMs / 1000)} seconds. Retry or check the API connection.`));
    }, timeoutMs);
  });
  const request = (async () => {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    // Do not wait for a possibly empty or stalled error body before expiring a rejected
    // provider session. The settings caller needs the same explicit message used elsewhere.
    if (response.status === 401) {
      onSessionRejected?.(SESSION_REJECTED_MESSAGE);
      throw new Error(SESSION_REJECTED_MESSAGE);
    }
    return readAuthenticatedJson(response, onSessionRejected);
  })();

  try {
    return await Promise.race([request, timeout, cancellation]);
  } catch (error) {
    if (timedOut) throw new Error(`Request timed out after ${Math.ceil(timeoutMs / 1000)} seconds. Retry or check the API connection.`);
    if (cancelled) throw new Error("Request was cancelled.");
    if (controller.signal.aborted && error instanceof Error && error.name === "AbortError") {
      throw new Error("Request was cancelled.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", cancel);
  }
}
