/** Prevent async account-scoped UI work from publishing after the signed-in token changes. */
export function isCurrentProviderSession(requestToken, currentToken) {
  return typeof requestToken === "string" && requestToken.length > 0 && requestToken === currentToken;
}

/** Ignore provider-scoped async results after either the account or provider selection changes. */
export function isCurrentProviderOperation(requestToken, currentToken, requestProvider, currentProvider) {
  return isCurrentProviderSession(requestToken, currentToken)
    && typeof requestProvider === "string" && requestProvider.length > 0
    && requestProvider === currentProvider;
}
