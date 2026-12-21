// Render's free instance can take well over a minute to wake from inactivity.
// Keep the first authenticated settings read alive across that startup window,
// while still giving the user a finite retry path if the service never returns.
export const PROVIDER_SETTINGS_TIMEOUT_MS = 190_000;
export const PROVIDER_USAGE_TIMEOUT_MS = PROVIDER_SETTINGS_TIMEOUT_MS;
export const PROVIDER_WAKE_HINT_DELAY_MS = 8_000;

export function providerUsageBelongsTo(ownerToken, currentToken) {
  return Boolean(ownerToken && currentToken && ownerToken === currentToken);
}

export function providerUsageView({ ownerToken, currentToken, status, usage, error }) {
  if (!providerUsageBelongsTo(ownerToken, currentToken)) return { status: "loading", usage: null, error: "" };
  return { status, usage: status === "ready" ? usage : null, error: status === "error" ? error : "" };
}

export function parseProviderUsage(value) {
  const fields = ["dailyLimit", "serverMax", "requestsUsed", "requestsRemaining"];
  if (!value || typeof value !== "object" || Array.isArray(value)
    || fields.some((field) => !Number.isSafeInteger(value[field]) || value[field] < 0)
    || value.serverMax < 1 || value.dailyLimit < 1 || value.dailyLimit > value.serverMax
    || value.requestsRemaining !== Math.max(0, value.dailyLimit - value.requestsUsed)) {
    throw new Error("The saved daily request cap response was invalid. Retry loading usage before continuing.");
  }
  return { dailyLimit: value.dailyLimit, serverMax: value.serverMax,
    requestsUsed: value.requestsUsed, requestsRemaining: value.requestsRemaining };
}
