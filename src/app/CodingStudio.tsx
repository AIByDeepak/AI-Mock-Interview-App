"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Braces, Copy, RotateCcw, Sparkles } from "lucide-react";
import styles from "./CodingStudio.module.css";
import { codingExecutionOutputSections, createCodingRequestLifecycle, getCodingRunnerState, MAX_SOURCE_CHARS, MAX_STDIN_CHARS, normalizeCodingExecutionResult, parseCodingDraft, requestCodingRunnerStatus, serializeCodingDraft, sourceAfterLanguageChange, validateCodingExecutionInput, validateCodingReviewSource } from "./codingDraft.mjs";
import { clearCodingDraft, codingDraftStorageKey, readCodingDraft, writeCodingDraft } from "./codingDraftStorage.mjs";
import { requestAuthenticatedJson } from "./providerRequest.mjs";

const Editor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <div className={styles.editorLoading} role="status">Loading code editor…</div>,
});

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
const DRAFT_EVENT = "interviewos:coding-draft";
function subscribeDraft(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(DRAFT_EVENT, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(DRAFT_EVENT, callback); };
}
function readDraft(token: string) { return readCodingDraft(window.localStorage, token); }
function notifyDraftChange() { window.dispatchEvent(new Event(DRAFT_EVENT)); }

export default function CodingStudio({ token }: { token: string }) {
  const savedDraft = useSyncExternalStore(subscribeDraft, () => readDraft(token), () => "");
  const restored = parseCodingDraft(savedDraft);
  const language = restored.language;
  const source = restored.source;
  const [review, setReview] = useState("");
  const [reviewStorageKey, setReviewStorageKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [runnerAvailable, setRunnerAvailable] = useState(false);
  const [runnerLanguages, setRunnerLanguages] = useState<string[]>([]);
  const [runnerStatusRetry, setRunnerStatusRetry] = useState(0);
  const [runnerStatusResult, setRunnerStatusResult] = useState<{ key: string; ready: boolean; error: string }>({ key: "", ready: false, error: "" });
  const [stdin, setStdin] = useState("");
  const [stdinStorageKey, setStdinStorageKey] = useState("");
  const [sourceExceededLimit, setSourceExceededLimit] = useState(false);
  const [sourceStorageKey, setSourceStorageKey] = useState("");
  const [stdinExceededLimit, setStdinExceededLimit] = useState(false);
  const [execution, setExecution] = useState<{ status: string; stdout: string; stderr: string; compileOutput: string; message: string; exitCode: number | null; completed: boolean; successful: boolean; executedRemotely: boolean } | null>(null);
  const [executionStorageKey, setExecutionStorageKey] = useState("");
  const storageNamespace = codingDraftStorageKey(token) ?? "invalid-token-no-storage";
  const runnerStatusKey = `${storageNamespace}:${runnerStatusRetry}`;
  const runnerStatusReady = runnerStatusResult.key === runnerStatusKey && runnerStatusResult.ready;
  const runnerStatusError = runnerStatusReady ? runnerStatusResult.error : "";
  const visibleStdin = stdinStorageKey === storageNamespace ? stdin : "";
  const visibleStdinExceededLimit = stdinStorageKey === storageNamespace && stdinExceededLimit;
  const visibleSourceExceededLimit = sourceStorageKey === storageNamespace && sourceExceededLimit;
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
    void requestCodingRunnerStatus(fetch, { url: `${API_BASE}/api/coding/execution/status`, token, signal: controller.signal })
      .then((status) => { if (active) { setRunnerAvailable(status.available); setRunnerLanguages(status.languages); setRunnerStatusResult({ key: runnerStatusKey, ready: true, error: "" }); } })
      .catch((error) => {
        if (!active || controller.signal.aborted) return;
        setRunnerAvailable(false);
        setRunnerLanguages([]);
        setRunnerStatusResult({ key: runnerStatusKey, ready: true, error: error instanceof Error ? error.message : "Sandbox status is unavailable. Retry to check again." });
      });
    return () => { active = false; controller.abort(); };
  }, [token, runnerStatusKey]);

  function cancelPendingRun() {
    runRequests.current.invalidate();
    setLoading(false);
  }

  function updateSource(value: string) {
    cancelPendingRun();
    setError("");
    setReview(""); setExecution(null);
    setSourceExceededLimit(value.length > MAX_SOURCE_CHARS);
    setSourceStorageKey(storageNamespace);
    const next = value.slice(0, MAX_SOURCE_CHARS);
    if (!writeCodingDraft(window.localStorage, token, serializeCodingDraft(language, next))) setError("This browser could not save the local draft for the current account.");
    notifyDraftChange();
  }

  function updateStdin(value: string) {
    cancelPendingRun();
    setError("");
    setExecution(null);
    setStdinExceededLimit(value.length > MAX_STDIN_CHARS);
    setStdinStorageKey(storageNamespace);
    setStdin(value.slice(0, MAX_STDIN_CHARS));
  }

  async function requestReview() {
    setError(""); setReview("");
    if (!token) { setError("Sign in to request an AI code review."); return; }
    const inputError = validateCodingReviewSource(source, visibleSourceExceededLimit);
    if (inputError) { setError(inputError); return; }
    const request = runRequests.current.begin();
    setLoading(true);
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/skills/12-coding-analysis/execute`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ input: `Language: ${language}\n\nReview this code for correctness, edge cases, readability, and time/space complexity. Do not claim that it was executed.\n\n${source}` }),
        signal: request.signal,
      }, () => {}, 75_000) as { result?: string; detail?: string; message?: string };
      if (!runRequests.current.isCurrent(request.id)) return;
      setReview(payload.result ?? "The provider returned an empty review.");
      setReviewStorageKey(storageNamespace);
    } catch (cause) { if (runRequests.current.isCurrent(request.id)) setError(cause instanceof Error ? cause.message : "Code review failed."); }
    finally {
      const finished = runRequests.current.finish(request.id);
      if (finished || (request.signal.aborted && mounted.current && !runRequests.current.hasActive())) setLoading(false);
    }
  }

  async function executeSource() {
    setError(""); setExecution(null);
    if (!token) { setError("Sign in to run code in the remote sandbox."); return; }
    const inputError = validateCodingExecutionInput({ language, source, stdin: visibleStdin, sourceExceededLimit: visibleSourceExceededLimit, stdinExceededLimit: visibleStdinExceededLimit });
    if (inputError) { setError(inputError); return; }
    const request = runRequests.current.begin();
    setLoading(true);
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/coding/execution`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ language, source, stdin: visibleStdin }),
        signal: request.signal,
      }, () => {}, 20_000) as { status?: string; stdout?: string; stderr?: string; compileOutput?: string; message?: string; exitCode?: number | null; completed?: boolean; successful?: boolean; executedRemotely?: boolean; detail?: string };
      if (!runRequests.current.isCurrent(request.id)) return;
      setExecution(normalizeCodingExecutionResult(payload));
      setExecutionStorageKey(storageNamespace);
    } catch (cause) { if (runRequests.current.isCurrent(request.id)) setError(cause instanceof Error ? cause.message : "Remote code execution failed."); }
    finally {
      const finished = runRequests.current.finish(request.id);
      if (finished || (request.signal.aborted && mounted.current && !runRequests.current.hasActive())) setLoading(false);
    }
  }
  const runnerState = getCodingRunnerState({ statusReady: runnerStatusReady, available: runnerAvailable, languages: runnerLanguages, language, statusError: runnerStatusError });
  const canRunSelectedLanguage = runnerState.kind === "ready";
  const editorLanguage = language === "cpp17" || language === "cpp20" ? "cpp" : language;

  async function copySource() {
    try { await navigator.clipboard.writeText(source); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setError("Clipboard access is unavailable. Select and copy the code manually."); }
  }

  return <main className={styles.root}>
    <header className={styles.header}><span className={styles.icon}><Braces size={19}/></span><div><span className={styles.eyebrow}>PRACTICE WORKSPACE</span><h1>Coding studio</h1><p>Draft and review interview solutions. Code stays in this browser unless you request an AI review.</p></div></header>
    <section className={styles.editorCard} aria-label="Coding editor">
      <div className={styles.toolbar}><label>Language<select value={language} onChange={(event) => { const nextLanguage = event.target.value; const nextSource = sourceAfterLanguageChange(language, nextLanguage, source); cancelPendingRun(); setReview(""); setExecution(null); setError(""); writeCodingDraft(window.localStorage, token, serializeCodingDraft(nextLanguage, nextSource)); notifyDraftChange(); }}><option value="javascript">JavaScript</option><option value="typescript">TypeScript</option><option value="java">Java</option><option value="python">Python</option><option value="go">Go</option><option value="sql">SQL (editor only)</option><option value="cpp17">C++17</option><option value="cpp20">C++20</option></select></label><span>{source.length.toLocaleString()} / {MAX_SOURCE_CHARS.toLocaleString()} chars</span><div className={styles.actions}><button type="button" onClick={() => void copySource()}><Copy size={14}/>{copied ? "Copied" : "Copy"}</button><button type="button" onClick={() => { cancelPendingRun(); setReview(""); setExecution(null); setError(""); setSourceExceededLimit(false); setStdinExceededLimit(false); setStdinStorageKey(storageNamespace); setStdin(""); clearCodingDraft(window.localStorage, token); notifyDraftChange(); }}><RotateCcw size={14}/>Reset</button><button type="button" className={styles.reviewButton} onClick={() => void requestReview()} disabled={loading || visibleSourceExceededLimit}>{loading ? "Reviewing…" : <><Sparkles size={14}/>AI code review</>}</button><button type="button" className={styles.reviewButton} onClick={() => void executeSource()} disabled={loading || !canRunSelectedLanguage || !token || visibleSourceExceededLimit || visibleStdinExceededLimit} title={runnerState.detail}>{loading ? "Running…" : "Run code"}</button></div></div>
      <div className={styles.editor} aria-label={`${language} source code`}><Editor height="min(60vh, 620px)" language={editorLanguage} theme="vs-dark" value={source} onChange={(value) => updateSource(value ?? "")} options={{ minimap: { enabled: false }, fontSize: 13, wordWrap: "on", automaticLayout: true, scrollBeyondLastLine: false, tabSize: 2, ariaLabel: `${language} source editor` }} /></div>
      {(visibleSourceExceededLimit || visibleStdinExceededLimit) && <div className={styles.limitWarning} role="alert">{visibleSourceExceededLimit && <p>Code exceeded {MAX_SOURCE_CHARS.toLocaleString()} characters. The draft was clipped to the limit; shorten it before review or execution.</p>}{visibleStdinExceededLimit && <p>Standard input exceeded {MAX_STDIN_CHARS.toLocaleString()} characters. It was clipped; shorten it before execution.</p>}</div>}
      <div className={styles.runNotice} role="status"><strong>{runnerState.heading}</strong> {runnerState.detail}{runnerState.kind === "error" && <button className={styles.statusRetry} type="button" onClick={() => setRunnerStatusRetry((value) => value + 1)}><RotateCcw size={12}/>Retry status check</button>}</div>
      <label className={styles.stdinLabel}>Standard input <span className={styles.stdinCount}>{visibleStdin.length.toLocaleString()} / {MAX_STDIN_CHARS.toLocaleString()} chars</span><textarea value={visibleStdin} onChange={(event) => updateStdin(event.target.value)} placeholder="Optional stdin (4,000 character maximum)" /></label>
    </section>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {execution && executionStorageKey === storageNamespace && <section className={styles.review} aria-live="polite"><h2>Execution · {execution.status}</h2>{codingExecutionOutputSections(execution).length ? codingExecutionOutputSections(execution).map(({ label, value }) => <div className={styles.outputSection} key={label}><b>{label}</b><pre>{value}</pre></div>) : <p>No output was returned by the runner.</p>}<p>{!execution.executedRemotely ? "Execution was not confirmed." : !execution.completed ? "The runner has not returned a final result yet. Check the runner status and retry if needed." : execution.successful ? "Sandbox completed successfully · exit code 0" : `Sandbox completed without success · exit code ${execution.exitCode ?? "not reported"}`}</p></section>}
    {review && reviewStorageKey === storageNamespace && <section className={styles.review} aria-live="polite"><h2><Sparkles size={16}/> AI review</h2><pre>{review}</pre><p>Review is model generated and does not mean the code was executed.</p></section>}
  </main>;
}
