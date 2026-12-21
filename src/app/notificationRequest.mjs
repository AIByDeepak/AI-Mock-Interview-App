import { notificationError } from "./notificationModel.mjs";

export const NOTIFICATION_REQUEST_TIMEOUT_MS = 15_000;

export async function requestNotificationJson(fetchImpl, url, init = {}, timeoutMs = NOTIFICATION_REQUEST_TIMEOUT_MS) {
  if (typeof fetchImpl !== "function") throw new Error("Notifications are unavailable in this browser.");
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Notification timeout must be positive.");

  const controller = new AbortController();
  const parentSignal = init.signal;
  let timedOut = false;
  const abortFromParent = () => controller.abort(parentSignal?.reason);
  if (parentSignal?.aborted) abortFromParent();
  else parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Notification request timed out"));
  }, timeoutMs);

  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!response.ok) throw new Error(notificationError(response.status));
    return await response.json();
  } catch (error) {
    if (timedOut) throw new Error("Notifications took too long to respond. Retry the request.");
    throw error;
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener("abort", abortFromParent);
  }
}
