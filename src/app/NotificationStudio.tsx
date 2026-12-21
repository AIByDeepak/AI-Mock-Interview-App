"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, RefreshCw } from "lucide-react";
import styles from "./NotificationStudio.module.css";
import { applyNotificationRead, applyNotificationReadAll, createNotificationRequestGate, notificationUnreadLabel, notificationViewState, readNotificationFeed } from "./notificationModel.mjs";
import { requestNotificationJson } from "./notificationRequest.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Notification = { id: string; type: string; title: string; message: string; created_at: string; read_at: string | null };

export default function NotificationStudio({ token }: { token: string }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");
  const gate = useRef(createNotificationRequestGate());
  const active = useRef<AbortController | null>(null);
  const activeRequests = useRef(new Set<AbortController>());
  const viewState = notificationViewState({ loading, error, items });

  const load = useCallback(async (signal?: AbortSignal) => {
    const id = gate.current.begin(token);
    const localController = signal ? null : new AbortController();
    const requestSignal = signal ?? localController?.signal;
    if (localController) activeRequests.current.add(localController);
    setLoading(true);
    setError("");
    try {
      const payload = await requestNotificationJson(fetch, `${API_BASE}/api/notifications`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        credentials: "omit", cache: "no-store", ...(requestSignal ? { signal: requestSignal } : {}),
      });
      const feed = readNotificationFeed(payload);
      if (gate.current.isCurrent(id, token)) { setItems(feed.items); setUnreadCount(feed.unreadCount); setHasLoaded(true); }
    } catch (cause) {
      if (!requestSignal?.aborted && gate.current.isCurrent(id, token)) setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
    } finally {
      if (gate.current.isCurrent(id, token)) setLoading(false);
      if (localController) activeRequests.current.delete(localController);
    }
  }, [token]);

  useEffect(() => {
    const requestGate = gate.current;
    const requests = activeRequests.current;
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    activeRequests.current.add(controller);
    const timer = window.setTimeout(() => { void load(controller.signal); }, 0);
    return () => {
      window.clearTimeout(timer);
      requestGate.invalidate();
      for (const request of requests) request.abort();
      requests.clear();
      controller.abort();
      if (active.current === controller) active.current = null;
    };
  }, [load]);

  async function markRead(item: Notification) {
    if (!token || item.read_at || busyId) return;
    setBusyId(item.id);
    setError("");
    const requestId = gate.current.begin(token);
    const controller = new AbortController();
    activeRequests.current.add(controller);
    try {
      const payload = await requestNotificationJson(fetch, `${API_BASE}/api/notifications/${encodeURIComponent(item.id)}/read`, {
        method: "PATCH", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        credentials: "omit", cache: "no-store", signal: controller.signal,
      });
      const result = applyNotificationRead(items, unreadCount, payload, item.id);
      if (gate.current.isCurrent(requestId, token)) {
        setItems(result.items); setUnreadCount(result.unreadCount);
      }
    } catch (cause) {
      if (gate.current.isCurrent(requestId, token)) setError(cause instanceof Error ? cause.message : "Could not mark this notification as read.");
    } finally {
      activeRequests.current.delete(controller);
      if (gate.current.isCurrent(requestId, token)) setBusyId("");
    }
  }

  async function markAllRead() {
    if (!token || unreadCount === 0 || markingAll || busyId) return;
    setMarkingAll(true);
    setError("");
    const requestId = gate.current.begin(token);
    const controller = new AbortController();
    activeRequests.current.add(controller);
    try {
      const readResult = await requestNotificationJson(fetch, `${API_BASE}/api/notifications/read-all`, {
        method: "PATCH", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        credentials: "omit", cache: "no-store", signal: controller.signal,
      });
      if (gate.current.isCurrent(requestId, token)) {
        const result = applyNotificationReadAll(items, unreadCount, readResult, new Date().toISOString());
        setItems(result.items); setUnreadCount(result.unreadCount);
      }
    } catch (cause) {
      if (gate.current.isCurrent(requestId, token)) setError(cause instanceof Error ? cause.message : "Could not mark notifications as read.");
    } finally {
      activeRequests.current.delete(controller);
      if (gate.current.isCurrent(requestId, token)) setMarkingAll(false);
    }
  }

  return <main className={styles.root} aria-labelledby="notifications-title">
    <div className={styles.heading}><div><span className={styles.eyebrow}>ACCOUNT UPDATES</span><h1 id="notifications-title">Notifications</h1><p>Updates created from activity in your account.</p></div><div className={styles.actions}><span className={styles.count} aria-label={notificationUnreadLabel({ hasLoaded, loading, error, unreadCount })}>{notificationUnreadLabel({ hasLoaded, loading, error, unreadCount })}</span><button type="button" onClick={markAllRead} disabled={!hasLoaded || unreadCount === 0 || markingAll || Boolean(busyId)}>{markingAll ? "Marking…" : <><CheckCheck size={14}/> Mark all read</>}</button><button type="button" onClick={() => void load()} disabled={loading || markingAll || Boolean(busyId)}><RefreshCw size={14}/>{loading ? "Refreshing…" : "Refresh"}</button></div></div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {viewState === "loading" && <p className={styles.empty} role="status">Loading your notifications…</p>}
    {viewState === "empty" && <p className={styles.empty} role="status">No notifications yet. Completed interview updates will appear here.</p>}
    <div className={styles.list} aria-live="polite">{items.map((item) => <article className={`${styles.item} ${item.read_at ? "" : styles.itemUnread}`} key={item.id}>
      <span className={styles.icon}><Bell size={15} aria-hidden="true"/></span>
      <div className={styles.content}><h2>{item.title}</h2><p>{item.message}</p><div className={styles.meta}>{!item.read_at && <span className={styles.unread} aria-label="Unread"/>}<time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time><span>{item.read_at ? "Read" : "Unread"}</span></div></div>
      {!item.read_at && <button className={styles.readButton} type="button" onClick={() => void markRead(item)} disabled={busyId !== ""} aria-label={`Mark ${item.title} as read`}>{busyId === item.id ? "Saving…" : "Mark read"}</button>}
    </article>)}</div>
  </main>;
}
