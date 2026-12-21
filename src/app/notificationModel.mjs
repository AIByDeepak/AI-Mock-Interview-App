export const MAX_NOTIFICATION_ITEMS = 100;

export function createNotificationRequestGate() {
  let generation = 0;
  let accountKey;
  return {
    begin(nextAccountKey) { accountKey = nextAccountKey; return ++generation; },
    invalidate() { generation += 1; accountKey = undefined; },
    isCurrent(requestId, currentAccountKey = accountKey) { return requestId === generation && currentAccountKey === accountKey; },
  };
}

export function readNotificationFeed(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.items)
    || !Number.isSafeInteger(payload.unreadCount) || payload.unreadCount < 0) {
    throw new Error("Notifications returned an invalid response.");
  }
  const items = payload.items.slice(0, MAX_NOTIFICATION_ITEMS).filter((item) => item && typeof item.id === "string" && item.id.trim()
    && typeof item.type === "string" && typeof item.title === "string" && typeof item.message === "string"
    && typeof item.created_at === "string" && Number.isFinite(Date.parse(item.created_at))
    && (item.read_at == null || (typeof item.read_at === "string" && Number.isFinite(Date.parse(item.read_at)))));
  return { items, unreadCount: payload.unreadCount };
}

export function notificationError(status) {
  if (status === 401) return "Sign in again to view your notifications.";
  if (status === 403) return "Your account cannot access these notifications.";
  return "Notifications could not be loaded. Retry in a moment.";
}

export function readNotificationReadResult(payload, expectedId) {
  if (!payload || typeof payload !== "object" || payload.id !== expectedId || typeof payload.read_at !== "string"
    || !Number.isFinite(Date.parse(payload.read_at))) throw new Error("The read state could not be confirmed.");
  return { id: payload.id, read_at: payload.read_at };
}

export function readNotificationReadAllResult(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
    || !Number.isSafeInteger(payload.updated) || payload.updated < 0) {
    throw new Error("The read state could not be confirmed.");
  }
  return { updated: payload.updated };
}

export function applyNotificationRead(items, unreadCount, payload, expectedId) {
  const confirmed = readNotificationReadResult(payload, expectedId);
  let wasUnread = false;
  let found = false;
  const nextItems = (Array.isArray(items) ? items : []).map((item) => {
    if (item?.id !== confirmed.id) return item;
    found = true;
    wasUnread = !item.read_at;
    return { ...item, read_at: confirmed.read_at };
  });
  if (!found) throw new Error("The notification is no longer in this feed. Refresh and try again.");
  return { items: nextItems, unreadCount: wasUnread ? Math.max(0, unreadCount - 1) : unreadCount };
}

export function applyNotificationReadAll(items, unreadCount, payload, readAt) {
  const confirmed = readNotificationReadAllResult(payload);
  return {
    items: (Array.isArray(items) ? items : []).map((item) => !item || item.read_at ? item : { ...item, read_at: readAt }),
    unreadCount: Math.max(0, unreadCount - confirmed.updated),
  };
}

export function notificationViewState({ loading, error, items }) {
  if (loading && (!Array.isArray(items) || items.length === 0)) return "loading";
  if (error) return "error";
  return Array.isArray(items) && items.length ? "ready" : "empty";
}

export function notificationUnreadLabel({ hasLoaded, loading, error, unreadCount }) {
  if (!hasLoaded) return error ? "Unread count unavailable" : loading ? "Loading unread count" : "Unread count unavailable";
  const count = Number.isSafeInteger(unreadCount) && unreadCount >= 0 ? unreadCount : 0;
  return `${count} unread`;
}

/** Prevent briefly showing a prior account's cached feed while a new token loads or fails. */
export function notificationAccountView({ token, loadedToken, items, unreadCount, loading, error }) {
  const matches = Boolean(token) && token === loadedToken;
  return {
    items: matches && Array.isArray(items) ? items : [],
    unreadCount: matches && Number.isSafeInteger(unreadCount) && unreadCount >= 0 ? unreadCount : 0,
    hasLoaded: matches,
    loading: Boolean(loading),
    error: matches || !error ? error : "Notifications for this account could not be loaded.",
  };
}

export function canStartNotificationMutation({ token, loading, busyId, markingAll }) {
  return Boolean(token) && !loading && !busyId && !markingAll;
}
