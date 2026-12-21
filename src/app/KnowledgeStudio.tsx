"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpenCheck, FileText, LoaderCircle, Search, Trash2, Upload } from "lucide-react";
import styles from "./knowledge-studio.module.css";
import { formatKnowledgeDocumentDate, toKnowledgeDocumentList, toKnowledgeDocumentMetadata, validateKnowledgeDocumentFile, visibleKnowledgeDocuments } from "./knowledgeDocumentsModel.mjs";
import { createKnowledgeRequestGate } from "./knowledgeRequestGate.mjs";
import { AGENTIC_KNOWLEDGE_ANSWER_TIMEOUT_MS, knowledgeAnswerStatusIsRetryable, knowledgeAnswerTimeoutError, knowledgeConfirmationMatchesOwner, knowledgeConfirmationMatchesRequest, knowledgeDocumentLibraryState, KNOWLEDGE_ANSWER_TIMEOUT_MS, toKnowledgeAnswerResult } from "./knowledgeAnswerModel.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Source = { id: string; topic: string; content: string; provenance: string; license: string };
type RetrievalMode = "lexical" | "hybrid" | "lexical_fallback";
type KnowledgeDocument = { id: string; filename: string; characterCount: number; createdAt: string };

export default function KnowledgeStudio({ token }: { token: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [answerGrounded, setAnswerGrounded] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode | "">("");
  const [retrievalStatus, setRetrievalStatus] = useState("");
  const [agenticMode, setAgenticMode] = useState(false);
  const [answerAgentic, setAnswerAgentic] = useState(false);
  const [planningQueries, setPlanningQueries] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canRetryAnswer, setCanRetryAnswer] = useState(false);
  const [confirmAnswerOpen, setConfirmAnswerOpen] = useState(false);
  const [confirmAnswerOwnerToken, setConfirmAnswerOwnerToken] = useState("");
  const [confirmAnswerQuestion, setConfirmAnswerQuestion] = useState("");
  const [confirmAnswerAgenticMode, setConfirmAnswerAgenticMode] = useState(false);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [documentsOwnerToken, setDocumentsOwnerToken] = useState("");
  const [documentsErrorToken, setDocumentsErrorToken] = useState("");
  const [documentsLoadFailedToken, setDocumentsLoadFailedToken] = useState("");
  const [documentsError, setDocumentsError] = useState("");
  const [documentsRetry, setDocumentsRetry] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const answerRequestGate = useRef(createKnowledgeRequestGate());
  const answerAbortController = useRef<AbortController | null>(null);
  const answerSubmissionLock = useRef(false);
  const visibleDocuments = visibleKnowledgeDocuments(documents, documentsOwnerToken, token) as KnowledgeDocument[];
  const visibleDocumentsError = documentsErrorToken === token ? documentsError : "";
  const documentsLoading = Boolean(token) && documentsOwnerToken !== token && documentsLoadFailedToken !== token;
  const documentState = knowledgeDocumentLibraryState({ loading: documentsLoading, error: documentsLoadFailedToken === token ? visibleDocumentsError : "", items: visibleDocuments });

  async function readError(response: Response) {
    const result = await response.json().catch(() => ({}));
    return result.detail || result.message || `Request failed (HTTP ${response.status})`;
  }

  useEffect(() => {
    let active = true;
    if (!token) {
      Promise.resolve().then(() => {
        if (!active) return;
        setDocuments([]);
        setDocumentsOwnerToken("");
        setDocumentsError("Sign in to manage your private documents.");
        setDocumentsErrorToken("");
        setDocumentsLoadFailedToken("");
      });
      return () => { active = false; };
    }
    // Hide prior-account metadata in render; clear its in-memory copy asynchronously.
    Promise.resolve().then(() => {
      if (!active) return;
      setDocuments([]);
      setDocumentsOwnerToken("");
      setDocumentsError("");
      setDocumentsErrorToken("");
      setDocumentsLoadFailedToken("");
    });
    const controller = new AbortController();
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 10_000);
    fetch(`${API_BASE}/api/knowledge/documents`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        return response.json();
      })
      .then((result) => { if (active) { setDocuments(toKnowledgeDocumentList(result) as KnowledgeDocument[]); setDocumentsOwnerToken(token); setDocumentsError(""); setDocumentsErrorToken(token); setDocumentsLoadFailedToken(""); } })
      .catch((reason) => { if (active && (!controller.signal.aborted || timedOut)) { setDocumentsError(timedOut ? "Loading documents timed out. Check your connection and retry." : reason instanceof Error ? reason.message : "Could not load your documents."); setDocumentsErrorToken(token); setDocumentsLoadFailedToken(token); } })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [token, documentsRetry]);

  useEffect(() => {
    let active = true;
    const requestGate = answerRequestGate.current;
    Promise.resolve().then(() => {
      if (!active) return;
      setBusy(false);
      setAnswer("");
      setAnswerGrounded(false);
      setSources([]);
      setRetrievalMode("");
      setRetrievalStatus("");
      setAnswerAgentic(false);
      setPlanningQueries([]);
      setError("");
      setConfirmAnswerOpen(false);
      setConfirmAnswerOwnerToken("");
      setConfirmAnswerQuestion("");
      setConfirmAnswerAgenticMode(false);
    });
    return () => {
      active = false;
      requestGate.invalidate();
      answerAbortController.current?.abort();
    };
  }, [token]);

  async function uploadDocument(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const validation = validateKnowledgeDocumentFile(file);
    if (validation) { setDocumentsError(validation); setDocumentsErrorToken(token); return; }
    if (!token) { setDocumentsError("Sign in to upload a private document."); setDocumentsErrorToken(token); return; }
    setUploading(true); setDocumentsError("");
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch(`${API_BASE}/api/knowledge/documents`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
      if (!response.ok) throw new Error(await readError(response));
      const metadata = toKnowledgeDocumentMetadata(await response.json()) as KnowledgeDocument | null;
      if (metadata) { setDocuments((current) => [metadata, ...current.filter((item) => item.id !== metadata.id)].slice(0, 50)); setDocumentsOwnerToken(token); setDocumentsErrorToken(token); }
    } catch (reason) {
      setDocumentsError(reason instanceof Error ? reason.message : "Could not upload this document.");
      setDocumentsErrorToken(token);
    } finally { setUploading(false); }
  }

  async function deleteDocument(documentId: string) {
    if (!token || !documentId) return;
    setDeletingId(documentId); setDocumentsError("");
    try {
      const response = await fetch(`${API_BASE}/api/knowledge/documents/${encodeURIComponent(documentId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error(await readError(response));
      setDocuments((current) => current.filter((document) => document.id !== documentId));
    } catch (reason) {
      setDocumentsError(reason instanceof Error ? reason.message : "Could not delete this document.");
      setDocumentsErrorToken(token);
    } finally { setDeletingId(""); }
  }

  function requestAnswer(event?: { preventDefault: () => void }) {
    event?.preventDefault();
    if (!token) { setCanRetryAnswer(false); setError("Sign in to use your source-grounded knowledge coach."); return; }
    if (!question.trim()) { setCanRetryAnswer(false); setError("Enter a question to search the interview knowledge set."); return; }
    setError("");
    setConfirmAnswerOwnerToken(token);
    setConfirmAnswerQuestion(question.trim());
    setConfirmAnswerAgenticMode(agenticMode);
    setConfirmAnswerOpen(true);
  }

  async function ask() {
    if (!token || !question.trim() || answerSubmissionLock.current) return;
    answerSubmissionLock.current = true;
    const requestId = answerRequestGate.current.begin(token);
    const controller = new AbortController();
    answerAbortController.current?.abort();
    answerAbortController.current = controller;
    let timedOut = false;
    let retryableFailure = true;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, agenticMode ? AGENTIC_KNOWLEDGE_ANSWER_TIMEOUT_MS : KNOWLEDGE_ANSWER_TIMEOUT_MS);
    setBusy(true); setError(""); setAnswer(""); setAnswerGrounded(false); setSources([]); setAnswerAgentic(false); setPlanningQueries([]);
    setCanRetryAnswer(false);
    setRetrievalMode(""); setRetrievalStatus("");
    try {
      const response = await fetch(`${API_BASE}/api/knowledge/${agenticMode ? "agentic-answer" : "answer"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question: question.trim(), limit: 3 }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        retryableFailure = knowledgeAnswerStatusIsRetryable(response.status);
        throw new Error(result.detail || result.message || `Knowledge request failed (HTTP ${response.status})`);
      }
      if (!answerRequestGate.current.isCurrent(requestId, token)) return;
      const answerResult = toKnowledgeAnswerResult(result);
      setAnswer(answerResult.answer || "The knowledge service returned no answer.");
      setAnswerGrounded(answerResult.grounded);
      setSources(answerResult.sources);
      setAnswerAgentic(result.agentic === true);
      setPlanningQueries(Array.isArray(result.planningQueries)
        ? result.planningQueries.filter((query: unknown): query is string => typeof query === "string").slice(0, 2)
        : []);
      if (["lexical", "hybrid", "lexical_fallback"].includes(result.retrievalMode)) setRetrievalMode(result.retrievalMode as RetrievalMode);
      setRetrievalStatus(typeof result.retrievalStatus === "string" ? result.retrievalStatus : "unknown");
    } catch (reason) {
      if (answerRequestGate.current.isCurrent(requestId, token) && (!controller.signal.aborted || timedOut)) {
        setError(timedOut ? knowledgeAnswerTimeoutError() : reason instanceof Error ? reason.message : "Could not search the interview knowledge set. Retry in a moment.");
        setCanRetryAnswer(timedOut || retryableFailure);
      }
    } finally {
      window.clearTimeout(timeout);
      if (answerRequestGate.current.isCurrent(requestId, token)) {
        answerAbortController.current = null;
        setBusy(false);
      }
      answerSubmissionLock.current = false;
    }
  }

  function confirmAnswer() {
    if (!confirmAnswerOpen || !knowledgeConfirmationMatchesOwner(confirmAnswerOwnerToken, token)) return;
    if (!knowledgeConfirmationMatchesRequest({ ownerToken: confirmAnswerOwnerToken, question: confirmAnswerQuestion, agenticMode: confirmAnswerAgenticMode }, { ownerToken: token, question, agenticMode })) {
      setConfirmAnswerOpen(false);
      setConfirmAnswerOwnerToken("");
      setConfirmAnswerQuestion("");
      setConfirmAnswerAgenticMode(false);
      setError("Your question or retrieval mode changed after confirmation opened. Review it and submit again.");
      return;
    }
    if (busy || !token || !question.trim() || answerSubmissionLock.current) return;
    setConfirmAnswerOpen(false);
    setConfirmAnswerOwnerToken("");
    setConfirmAnswerQuestion("");
    setConfirmAnswerAgenticMode(false);
    void ask();
  }

  return <main className={styles.root}>
    <header className={styles.header}><div className={styles.icon}><BookOpenCheck size={20}/></div><div><div className={styles.eyebrow}>GROUNDED PRACTICE</div><h1>Knowledge coach</h1><p>Answers use curated practice references and, when available, only your own uploaded documents. Sources are shown for review.</p></div></header>
    <form className={styles.form} onSubmit={requestAnswer}><label htmlFor="knowledge-question">What would you like to understand?</label><textarea id="knowledge-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} placeholder="For example: How do idempotency keys prevent duplicate payment charges?"/><label className={styles.agenticOption}><input type="checkbox" checked={agenticMode} onChange={(event) => setAgenticMode(event.target.checked)} disabled={busy}/><span><b>Agentic retrieval</b><small>Ask the selected provider to plan up to two focused follow-up searches before answering. This adds one model request and may increase provider usage.</small></span></label><div className={styles.formFooter}><span>{question.length}/2000 · up to 3 initial references</span><button type="submit" disabled={busy || !question.trim()}>{busy ? <LoaderCircle className={styles.spin} size={15}/> : <Search size={15}/>} {busy ? "Searching…" : "Ask the coach"}<ArrowRight size={14}/></button></div></form>
    {error && <div className={styles.error} role="alert"><p>{error}</p>{canRetryAnswer && token && question.trim() && <button type="button" onClick={requestAnswer} disabled={busy}>Retry question</button>}</div>}
    {confirmAnswerOpen && knowledgeConfirmationMatchesOwner(confirmAnswerOwnerToken, token) && <div className={styles.confirmBackdrop} role="presentation"><section className={styles.confirmDialog} role="alertdialog" aria-modal="true" aria-labelledby="knowledge-confirm-title" aria-describedby="knowledge-confirm-copy"><h2 id="knowledge-confirm-title">Confirm AI provider use</h2><p id="knowledge-confirm-copy">This sends your question and relevant retrieved excerpts to the active AI provider for this answer. {confirmAnswerAgenticMode ? "Agentic retrieval also sends one bounded planning request and may perform up to two additional searches." : ""} Provider usage may be metered and could incur charges under your provider agreement. Your private document library remains owner-scoped. Cancel sends nothing.</p><div><button type="button" onClick={() => { setConfirmAnswerOpen(false); setConfirmAnswerOwnerToken(""); setConfirmAnswerQuestion(""); setConfirmAnswerAgenticMode(false); }}>Cancel</button><button type="button" onClick={confirmAnswer} disabled={busy || !token || !question.trim()}>{confirmAnswerAgenticMode ? "Confirm and run agentic search" : "Confirm and ask"}</button></div></section></div>}
    {answer && <section className={styles.result} aria-live="polite"><div className={styles.eyebrow}>{answerGrounded ? answerAgentic ? "AGENTIC GROUNDED ANSWER" : "GROUNDED ANSWER" : sources.length === 0 ? "NO MATCHING SOURCES" : "NO GROUNDED ANSWER"}</div><p className={styles.answer}>{answer}</p>{planningQueries.length > 0 && <p className={styles.note}>Follow-up searches: {planningQueries.join(" · ")}</p>}{sources.length > 0 && <div className={styles.sources}><h2>References</h2>{sources.map((source) => <article key={source.id}><div><b>{source.topic}</b><small>{source.id}</small></div><p>{source.content}</p><small>{source.provenance} · {source.license}</small></article>)}</div>}</section>}
    <p className={styles.note} role="status">{retrievalMode === "hybrid" ? "Hybrid retrieval is active: Qdrant dense results are merged with lexical matches from curated references and your own uploaded documents. Uploaded documents remain lexical-only." : retrievalMode === "lexical_fallback" ? "Dense retrieval is configured but unavailable for this request. Curated references and your own documents use lexical retrieval for this answer." : retrievalMode === "lexical" ? `Lexical retrieval only (${retrievalStatus === "qdrant_not_configured" ? "Qdrant is not configured" : "embedding service is not configured"}). Curated references and your own documents use lexical search.` : "The knowledge coach searches curated practice references and your own uploaded documents. Dense retrieval requires server-side embedding and Qdrant configuration."}</p>
    <section className={styles.library} aria-labelledby="knowledge-library-title">
      <div className={styles.libraryHeader}><div><div className={styles.eyebrow}>PRIVATE TO YOUR ACCOUNT</div><h2 id="knowledge-library-title">Your document library</h2><p>PDF, DOCX, and TXT files are stored for your account. This library is separate from the curated knowledge coach references.</p></div>
        <label className={styles.uploadButton}>{uploading ? <LoaderCircle className={styles.spin} size={15}/> : <Upload size={15}/>} {uploading ? "Uploading…" : "Upload document"}<input type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={uploadDocument} disabled={uploading || !token} /></label>
      </div>
      <p className={styles.libraryNote}>Maximum 5 MB per file and 50 documents per account. Only file metadata is shown here; extracted document text is not displayed.</p>
      {visibleDocumentsError && <p className={styles.error} role="alert">{visibleDocumentsError}</p>}
      {documentState === "loading" && <p className={styles.libraryState} role="status">Loading your documents…</p>}
      {documentState === "error" && <button type="button" className={styles.libraryState} onClick={() => setDocumentsRetry((retry) => retry + 1)}>Retry document library</button>}
      {documentState === "empty" && <p className={styles.libraryState} role="status">No uploaded documents yet.</p>}
      {documentState === "ready" && <ul className={styles.documentList}>{visibleDocuments.map((document) => <li key={document.id}><FileText size={18}/><div className={styles.documentInfo}><b>{document.filename}</b><small>{document.characterCount.toLocaleString()} extracted characters · Added {formatKnowledgeDocumentDate(document.createdAt)}</small></div><button type="button" aria-label={`Delete ${document.filename}`} title="Delete document" onClick={() => void deleteDocument(document.id)} disabled={Boolean(deletingId)}>{deletingId === document.id ? <LoaderCircle className={styles.spin} size={16}/> : <Trash2 size={16}/>}</button></li>)}</ul>}
    </section>
  </main>;
}
