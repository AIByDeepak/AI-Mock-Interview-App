"use client";

import { useState, useSyncExternalStore } from "react";
import Editor from "@monaco-editor/react";
import { Braces, Copy, RotateCcw, Sparkles } from "lucide-react";
import styles from "./CodingStudio.module.css";
import { MAX_SOURCE_CHARS, parseCodingDraft, serializeCodingDraft } from "./codingDraft.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
const STORAGE_KEY = "interviewos-coding-draft-v1";
const DRAFT_EVENT = "interviewos:coding-draft";
function subscribeDraft(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(DRAFT_EVENT, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(DRAFT_EVENT, callback); };
}
function readDraft() { try { return window.localStorage.getItem(STORAGE_KEY) ?? ""; } catch { return ""; } }
function notifyDraftChange() { window.dispatchEvent(new Event(DRAFT_EVENT)); }

export default function CodingStudio({ token }: { token: string }) {
  const savedDraft = useSyncExternalStore(subscribeDraft, readDraft, () => "");
  const restored = parseCodingDraft(savedDraft);
  const language = restored.language;
  const source = restored.source;
  const [review, setReview] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  function updateSource(value: string) {
    const next = value.slice(0, MAX_SOURCE_CHARS);
    try { window.localStorage.setItem(STORAGE_KEY, serializeCodingDraft(language, next)); notifyDraftChange(); } catch { setError("This browser could not save the local draft."); }
  }

  async function requestReview() {
    setError(""); setReview("");
    if (!token) { setError("Sign in to request an AI code review."); return; }
    if (!source.trim()) { setError("Add code before requesting a review."); return; }
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/skills/12-coding-analysis/execute`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ input: `Language: ${language}\n\nReview this code for correctness, edge cases, readability, and time/space complexity. Do not claim that it was executed.\n\n${source}` }),
      });
      let payload: { result?: string; detail?: string; message?: string } = {};
      try { payload = await response.json() as typeof payload; } catch { /* handled by status */ }
      if (!response.ok) throw new Error(payload.detail ?? payload.message ?? (response.status === 503 ? "Configure an AI provider in AI Providers & API Keys, then retry." : `Code review failed (HTTP ${response.status}).`));
      setReview(payload.result ?? "The provider returned an empty review.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Code review failed."); }
    finally { setLoading(false); }
  }

  async function copySource() {
    try { await navigator.clipboard.writeText(source); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setError("Clipboard access is unavailable. Select and copy the code manually."); }
  }

  return <main className={styles.root}>
    <header className={styles.header}><span className={styles.icon}><Braces size={19}/></span><div><span className={styles.eyebrow}>PRACTICE WORKSPACE</span><h1>Coding studio</h1><p>Draft and review interview solutions. Code stays in this browser unless you request an AI review.</p></div></header>
    <section className={styles.editorCard} aria-label="Coding editor">
      <div className={styles.toolbar}><label>Language<select value={language} onChange={(event) => { try { window.localStorage.setItem(STORAGE_KEY, serializeCodingDraft(event.target.value, source)); notifyDraftChange(); } catch { /* draft remains editable */ } }}><option value="javascript">JavaScript</option><option value="typescript">TypeScript</option><option value="java">Java</option><option value="python">Python</option><option value="sql">SQL</option></select></label><span>{source.length.toLocaleString()} / {MAX_SOURCE_CHARS.toLocaleString()} chars</span><div className={styles.actions}><button type="button" onClick={() => void copySource()}><Copy size={14}/>{copied ? "Copied" : "Copy"}</button><button type="button" onClick={() => { setReview(""); setError(""); try { window.localStorage.removeItem(STORAGE_KEY); notifyDraftChange(); } catch { /* ignore */ } }}><RotateCcw size={14}/>Reset</button><button type="button" className={styles.reviewButton} onClick={() => void requestReview()} disabled={loading}>{loading ? "Reviewing…" : <><Sparkles size={14}/>AI code review</>}</button></div></div>
      <div className={styles.editor} aria-label={`${language} source code`}><Editor height="min(60vh, 620px)" language={language} theme="vs-dark" value={source} onChange={(value) => updateSource(value ?? "")} options={{ minimap: { enabled: false }, fontSize: 13, wordWrap: "on", automaticLayout: true, scrollBeyondLastLine: false, tabSize: 2, ariaLabel: `${language} source editor` }} /></div>
      <div className={styles.runNotice}><strong>Execution is not enabled.</strong> This workspace does not run submitted code. A sandboxed Judge0 service must be configured before execution can be offered.</div>
    </section>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {review && <section className={styles.review} aria-live="polite"><h2><Sparkles size={16}/> AI review</h2><pre>{review}</pre><p>Review is model generated and does not mean the code was executed.</p></section>}
  </main>;
}
