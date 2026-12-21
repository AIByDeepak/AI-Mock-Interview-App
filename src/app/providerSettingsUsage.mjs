export const PROVIDER_USAGE_TIMEOUT_MS = 12_000;

export function providerUsageBelongsTo(ownerToken, currentToken) {
  return Boolean(ownerToken && currentToken && ownerToken === currentToken);
}

export function providerUsageView({ ownerToken, currentToken, status, usage, error }) {
  if (!providerUsageBelongsTo(ownerToken, currentToken)) return { status: "loading", usage: null, error: "" };
  return { status, usage: status === "ready" ? usage : null, error: status === "error" ? error : "" };
}
