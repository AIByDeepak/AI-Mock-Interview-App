/** Accept the active-provider flag only from the authenticated status response for this token. */
export function readAuthenticatedAiConfigured(requestToken, currentToken, payload) {
  if (typeof requestToken !== "string" || !requestToken || requestToken !== currentToken
    || !payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return payload.active === true && payload.configured === true;
}

export function isAiConfiguredForToken(token, ownerToken, configured) {
  return Boolean(token) && token === ownerToken && configured === true;
}
