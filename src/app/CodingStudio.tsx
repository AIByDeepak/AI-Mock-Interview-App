"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Braces, Copy, RotateCcw, Sparkles } from "lucide-react";
import styles from "./CodingStudio.module.css";
import { createCodingRequestLifecycle, EXECUTABLE_CODING_LANGUAGES, MAX_SOURCE_CHARS, MAX_STDIN_CHARS, normalizeCodingExecutionResult, parseCodingDraft, serializeCodingDraft, validateCodingExecutionInput, validateCodingReviewSource } from "./codingDraft.mjs";

const Editor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <div className={styles.editorLoading} role="status">Loading code editor…</div>,
});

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
  const [runnerAvailable, setRunnerAvailable] = useState(false);
  const [runnerLanguages, setRunnerLanguages] = useState<string[]>([]);
  const [runnerStatusReady, setRunnerStatusReady] = useState(false);
  const [stdin, setStdin] = useState("");
  const [sourceExceededLimit, setSourceExceededLimit] = useState(false);
  const [stdinExceededLimit, setStdinExceededLimit] = useState(false);
  const [execution, setExecution] = useState<{ status: string; stdout: string; stderr: string; compileOutput: string; message: string; exitCode: number | null; completed: boolean; successful: boolean; executedRemotely: boolean } | null>(null);
  const runRequests = useRef(createCodingRequestLifecycle());
  const mounted = useRef(false);

  useEffect(() => {
    const requests = runRequests.current;
    mounted.current = true;
    return () => { mounted.current = false; requests.invalidate(); };
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch(`${API_BASE}/api/coding/execution/status`, { signal: controller.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (response) => {
        if (!response.ok) throw new Error("Execution status unavailable");
        return response.json() as Promise<{ available?: boolean; languages?: string[] }>;
      })
      .then((status) => { if (active) { setRunnerAvailable(status.available === true); setRunnerLanguages(Array.isArray(status.languages) ? status.languages : []); } })
      .catch(() => { if (active) { setRunnerAvailable(false); setRunnerLanguages([]); } })
      .finally(() => { if (active) setRunnerStatusReady(true); });
    return () => { active = false; controller.abort(); };
  }, [token]);

  function cancelPendingRun() {
    runRequests.current.invalidate();
    setLoading(false);
  }

  function updateSource(value: string) {
    cancelPendingRun();
    setReview(""); setExecution(null);
    setSourceExceededLimit(value.length > MAX_SOURCE_CHARS);
    const next = value.slice(0, MAX_SOURCE_CHARS);
    try { window.localStorage.setItem(STORAGE_KEY, serializeCodingDraft(language, next)); notifyDraftChange(); } catch { setError("This browser could not save the local draft."); }
  }

  function updateStdin(value: string) {
    cancelPendingRun();
    setExecution(null);
    setStdinExceededLimit(value.length > MAX_STDIN_CHARS);
    setStdin(value.slice(0, MAX_STDIN_CHARS));
  }

  async function requestReview() {
    setError(""); setReview("");
    if (!token) { setError("Sign in to request an AI code review."); return; }
    const inputError = validateCodingReviewSource(source, sourceExceededLimit);
    if (inputError) { setError(inputError); return; }
    const request = runRequests.current.begin();
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/skills/12-coding-analysis/execute`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ input: `Language: ${language}\n\nReview this code for correctness, edge cases, readability, and time/space complexity. Do not claim that it was executed.\n\n${source}` }),
        signal: request.signal,
      });
      let payload: { result?: string; detail?: string; message?: string } = {};
      try { payload = await response.json() as typeof payload; } catch { /* handled by status */ }
      if (!runRequests.current.isCurrent(request.id)) return;
      if (!response.ok) throw new Error(payload.detail ?? payload.message ?? (response.status === 503 ? "Configure an AI provider in AI Providers & API Keys, then retry." : `Code review failed (HTTP ${response.status}).`));
      setReview(payload.result ?? "The provider returned an empty review.");
    } catch (cause) { if (runRequests.current.isCurrent(request.id)) setError(cause instanceof Error ? cause.message : "Code review failed."); }
    finally {
      const finished = runRequests.current.finish(request.id);
      if (finished || (request.signal.aborted && mounted.current && !runRequests.current.hasActive())) setLoading(false);
    }
  }

  async function executeSource() {
    setError(""); setExecution(null);
    if (!token) { setError("Sign in to run code in the remote sandbox."); return; }
    const inputError = validateCodingExecutionInput({ language, source, stdin, sourceExceededLimit, stdinExceededLimit });
    if (inputError) { setError(inputError); return; }
    const request = runRequests.current.begin();
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/coding/execution`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ language, source, stdin }),
        signal: request.signal,
      });
      const payload = await response.json() as { status?: string; stdout?: string; stderr?: string; compileOutput?: string; message?: string; exitCode?: number | null; completed?: boolean; successful?: boolean; executedRemotely?: boolean; detail?: string };
      if (!runRequests.current.isCurrent(request.id)) return;
      if (!response.ok) throw new Error(payload.detail ?? payload.message ?? `Code execution failed (HTTP ${response.status}).`);
      setExecution(normalizeCodingExecutionResult(payload));
    } catch (cause) { if (runRequests.current.isCurrent(request.id)) setError(cause instanceof Error ? cause.message : "Remote code execution failed."); }
    finally {
      const finished = runRequests.current.finish(request.id);
      if (finished || (request.signal.aborted && mounted.current && !runRequests.current.hasActive())) setLoading(false);
    }
  }
  const canRunSelectedLanguage = runnerAvailable && runnerLanguages.includes(language) && EXECUTABLE_CODING_LANGUAGES.includes(language);
  const editorLanguage = language === "cpp17" || language === "cpp20" ? "cpp" : language;

  async function copySource() {
    try { await navigator.clipboard.writeText(source); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setError("Clipboard access is unavailable. Select and copy the code manually."); }
  }

  return <main className={styles.root}>
    <header className={styles.header}><span className={styles.icon}><Braces size={19}/></span><div><span className={styles.eyebrow}>PRACTICE WORKSPACE</span><h1>Coding studio</h1><p>Draft and review interview solutions. Code stays in this browser unless you request an AI review.</p></div></header>
    <section className={styles.editorCard} aria-label="Coding editor">
      <div className={styles.toolbar}><label>Language<select value={language} onChange={(event) => { cancelPendingRun(); setReview(""); setExecution(null); setError(""); try { window.localStorage.setItem(STORAGE_KEY, serializeCodingDraft(event.target.value, source)); notifyDraftChange(); } catch { /* draft remains editable */ } }}><option value="javascript">JavaScript</option><option value="typescript">TypeScript</option><option value="java">Java</option><option value="python">Python</option><option value="go">Go</option><option value="sql">SQL</option><option value="cpp17">C++17</option><option value="cpp20">C++20</option></select></label><span>{source.length.toLocaleString()} / {MAX_SOURCE_CHARS.toLocaleString()} chars</span><div className={styles.actions}><button type="button" onClick={() => void copySource()}><Copy size={14}/>{copied ? "Copied" : "Copy"}</button><button type="button" onClick={() => { cancelPendingRun(); setReview(""); setExecution(null); setError(""); setSourceExceededLimit(false); setStdinExceededLimit(false); setStdin(""); try { window.localStorage.removeItem(STORAGE_KEY); notifyDraftChange(); } catch { /* ignore */ } }}><RotateCcw size={14}/>Reset</button><button type="button" className={styles.reviewButton} onClick={() => void requestReview()} disabled={loading || sourceExceededLimit}>{loading ? "Reviewing…" : <><Sparkles size={14}/>AI code review</>}</button><button type="button" className={styles.reviewButton} onClick={() => void executeSource()} disabled={loading || !canRunSelectedLanguage || !token || sourceExceededLimit || stdinExceededLimit} title={language === "sql" ? "SQL requires a separately isolated SQL backend" : !runnerAvailable ? "Remote sandbox is not configured" : "Run in remote sandbox"}>{loading ? "Running…" : "Run code"}</button></div></div>
      <div className={styles.editor} aria-label={`${language} source code`}><Editor height="min(60vh, 620px)" language={editorLanguage} theme="vs-dark" value={source} onChange={(value) => updateSource(value ?? "")} options={{ minimap: { enabled: false }, fontSize: 13, wordWrap: "on", automaticLayout: true, scrollBeyondLastLine: false, tabSize: 2, ariaLabel: `${language} source editor` }} /></div>
      {(sourceExceededLimit || stdinExceededLimit) && <div className={styles.limitWarning} role="alert">{sourceExceededLimit && <p>Code exceeded {MAX_SOURCE_CHARS.toLocaleString()} characters. The draft was clipped to the limit; shorten it before review or execution.</p>}{stdinExceededLimit && <p>Standard input exceeded {MAX_STDIN_CHARS.toLocaleString()} characters. It was clipped; shorten it before execution.</p>}</div>}
      <div className={styles.runNotice}><strong>{runnerAvailable ? "Remote sandbox enabled." : runnerStatusReady ? "Execution is not configured." : "Checking sandbox availability…"}</strong> {runnerAvailable ? "Submitted code and input are sent to the configured Judge0 service for isolated execution." : "The editor, local drafts, and AI review remain available. Configure JUDGE0_BASE_URL on the backend to enable safe remote execution."} SQL remains editable but requires a separately isolated SQL backend before it can run.</div>
      <label className={styles.stdinLabel}>Standard input <span className={styles.stdinCount}>{stdin.length.toLocaleString()} / {MAX_STDIN_CHARS.toLocaleString()} chars</span><textarea value={stdin} onChange={(event) => updateStdin(event.target.value)} placeholder="Optional stdin (4,000 character maximum)" /></label>
    </section>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {execution && <section className={styles.review} aria-live="polite"><h2>Execution · {execution.status}</h2><pre>{execution.stdout || execution.stderr || execution.compileOutput || execution.message || "No output"}</pre><p>{!execution.executedRemotely ? "Execution was not confirmed." : !execution.completed ? "The runner has not returned a final result yet. Check the runner status and retry if needed." : execution.successful ? "Sandbox completed successfully · exit code 0" : `Sandbox completed without success · exit code ${execution.exitCode ?? "not reported"}`}</p></section>}
    {review && <section className={styles.review} aria-live="polite"><h2><Sparkles size={16}/> AI review</h2><pre>{review}</pre><p>Review is model generated and does not mean the code was executed.</p></section>}
  </main>;
}
