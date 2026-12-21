"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { createPrivacyExportRequestGate, fetchPrivacyExport, privacyExportFeedbackBelongsTo } from "./privacyExportModel.mjs";
import styles from "./PrivacyStudio.module.css";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

export default function PrivacyStudio({ token, onSessionRejected = () => undefined }: { token: string; onSessionRejected?: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [feedbackToken, setFeedbackToken] = useState("");
  const request = useRef<AbortController | null>(null);
  const requestGate = useRef(createPrivacyExportRequestGate());
  const mounted = useRef(false);
  const tokenRef = useRef(token);

  useEffect(() => {
    const activeRequestGate = requestGate.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeRequestGate.invalidate();
      request.current?.abort();
      request.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    tokenRef.current = token;
    requestGate.current.invalidate();
    request.current?.abort();
    request.current = null;
  }, [token]);

  async function downloadExport() {
    if (!token || busy) return;
    request.current?.abort();
    const controller = new AbortController();
    const requestToken = token;
    const requestId = requestGate.current.begin(requestToken);
    request.current = controller;
    setFeedbackToken(requestToken);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const bytes = await fetchPrivacyExport({ url: `${API_BASE}/api/privacy/export`, token, signal: controller.signal, onSessionRejected: () => onSessionRejected("Your sign-in is no longer valid. Sign in again to download your account data.") });
      if (!requestGate.current.isCurrent(requestId, tokenRef.current)) return;
      const ownedBuffer = new Uint8Array(bytes.byteLength);
      ownedBuffer.set(bytes);
      const objectUrl = URL.createObjectURL(new Blob([ownedBuffer.buffer], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "interviewos-data-export.json";
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      if (mounted.current) setMessage("Your account export has been downloaded to this device.");
    } catch (cause) {
      if (!controller.signal.aborted && mounted.current && requestGate.current.isCurrent(requestId, tokenRef.current)) {
        setError(cause instanceof Error ? cause.message : "The account export is temporarily unavailable. Please try again.");
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (mounted.current) setBusy(false);
      }
    }
  }

  const feedbackVisible = privacyExportFeedbackBelongsTo(feedbackToken, token);

  return <main className={styles.root}>
    <section className={styles.card} aria-labelledby="privacy-title">
      <div className={styles.icon}><ShieldCheck size={20} aria-hidden="true"/></div>
      <span className={styles.eyebrow}>PRIVACY &amp; DATA</span>
      <h1 id="privacy-title">Your account data</h1>
      <p className={styles.description}>Download a copy of the data associated with your signed-in account.</p>
      <div className={styles.includes}>
        <b>The JSON export can include</b>
        <ul>
          <li>Account profile details</li>
          <li>Interview sessions and saved transcript turns</li>
          <li>AI provider names and model preferences</li>
          <li>Your resume and job description sharing consent state</li>
        </ul>
      </div>
      <p className={styles.privacyNote}>Provider credentials and resume or job description text are excluded. Your transcript may contain private information; keep the downloaded file somewhere secure.</p>
      {!token && <p className={styles.hint} role="status">Sign in to download your account data.</p>}
      {feedbackVisible && error && <p className={styles.error} role="alert">{error}</p>}
      {feedbackVisible && message && <p className={styles.success} role="status">{message}</p>}
      <button className={styles.download} type="button" onClick={() => void downloadExport()} disabled={!token || busy}>
        <Download size={16} aria-hidden="true"/>{busy ? "Preparing export…" : "Download my data"}
      </button>
    </section>
  </main>;
}
