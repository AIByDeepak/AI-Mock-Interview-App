"use client";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpenCheck, FileText, LoaderCircle, Search, Trash2, Upload } from "lucide-react";
import styles from "./knowledge-studio.module.css";
import { formatKnowledgeDocumentDate, toKnowledgeDocumentList, toKnowledgeDocumentMetadata, validateKnowledgeDocumentFile, visibleKnowledgeDocuments } from "./knowledgeDocumentsModel.mjs";
import { createKnowledgeRequestGate } from "./knowledgeRequestGate.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Source = { id: string; topic: string; content: string; provenance: string; license: string };
type RetrievalMode = "lexical" | "hybrid" | "lexical_fallback";
type KnowledgeDocument = { id: string; filename: string; characterCount: number; createdAt: string };

export default function KnowledgeStudio({ token }: { token: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode | "">("");
  const [retrievalStatus, setRetrievalStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [documentsOwnerToken, setDocumentsOwnerToken] = useState("");
  const [documentsErrorToken, setDocumentsErrorToken] = useState("");
  const [documentsError, setDocumentsError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const answerRequestGate = useRef(createKnowledgeRequestGate());
  const answerAbortController = useRef<AbortController | null>(null);
  const visibleDocuments = visibleKnowledgeDocuments(documents, documentsOwnerToken, token) as KnowledgeDocument[];
  const visibleDocumentsError = documentsErrorToken === token ? documentsError : "";
  const documentsLoading = Boolean(token) && documentsOwnerToken !== token && documentsErrorToken !== token;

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
    });
    const controller = new AbortController();
    fetch(`${API_BASE}/api/knowledge/documents`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        return response.json();
      })
      .then((result) => { if (active) { setDocuments(toKnowledgeDocumentList(result) as KnowledgeDocument[]); setDocumentsOwnerToken(token); setDocumentsError(""); setDocumentsErrorToken(token); } })
      .catch((reason) => { if (active && !controller.signal.aborted) { setDocumentsError(reason instanceof Error ? reason.message : "Could not load your documents."); setDocumentsErrorToken(token); } });
    return () => { active = false; controller.abort(); };
  }, [token]);

  useEffect(() => {
    let active = true;
    const requestGate = answerRequestGate.current;
    Promise.resolve().then(() => {
      if (!active) return;
      setBusy(false);
      setAnswer("");
      setSources([]);
      setRetrievalMode("");
      setRetrievalStatus("");
      setError("");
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

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) { setError("Sign in to use your source-grounded knowledge coach."); return; }
    if (!question.trim()) { setError("Enter a question to search the interview knowledge set."); return; }
    const requestId = answerRequestGate.current.begin(token);
    const controller = new AbortController();
    answerAbortController.current?.abort();
    answerAbortController.current = controller;
    setBusy(true); setError(""); setAnswer(""); setSources([]);
    setRetrievalMode(""); setRetrievalStatus("");
    try {
      const response = await fetch(`${API_BASE}/api/knowledge/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question: question.trim(), limit: 3 }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || result.message || `Knowledge request failed (HTTP ${response.status})`);
      if (!answerRequestGate.current.isCurrent(requestId, token)) return;
      setAnswer(typeof result.answer === "string" ? result.answer : "The knowledge service returned no answer.");
      setSources(Array.isArray(result.sources) ? result.sources : []);
      if (["lexical", "hybrid", "lexical_fallback"].includes(result.retrievalMode)) setRetrievalMode(result.retrievalMode as RetrievalMode);
      setRetrievalStatus(typeof result.retrievalStatus === "string" ? result.retrievalStatus : "unknown");
    } catch (reason) {
      if (answerRequestGate.current.isCurrent(requestId, token) && !controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : "Could not search the interview knowledge set. Retry in a moment.");
      }
    } finally {
      if (answerRequestGate.current.isCurrent(requestId, token)) {
        answerAbortController.current = null;
        setBusy(false);
      }
    }
  }

  return <main className={styles.root}>
    <header className={styles.header}><div className={styles.icon}><BookOpenCheck size={20}/></div><div><div className={styles.eyebrow}>GROUNDED PRACTICE</div><h1>Knowledge coach</h1><p>Answers use curated practice references and, when available, only your own uploaded documents. Sources are shown for review.</p></div></header>
    <form className={styles.form} onSubmit={ask}><label htmlFor="knowledge-question">What would you like to understand?</label><textarea id="knowledge-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} placeholder="For example: How do idempotency keys prevent duplicate payment charges?"/><div className={styles.formFooter}><span>{question.length}/2000 · up to 3 references</span><button type="submit" disabled={busy || !question.trim()}>{busy ? <LoaderCircle className={styles.spin} size={15}/> : <Search size={15}/>} {busy ? "Searching…" : "Ask the coach"}<ArrowRight size={14}/></button></div></form>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {answer && <section className={styles.result} aria-live="polite"><div className={styles.eyebrow}>GROUNDED ANSWER</div><p className={styles.answer}>{answer}</p>{sources.length > 0 && <div className={styles.sources}><h2>References</h2>{sources.map((source) => <article key={source.id}><div><b>{source.topic}</b><small>{source.id}</small></div><p>{source.content}</p><small>{source.provenance} · {source.license}</small></article>)}</div>}</section>}
    <p className={styles.note} role="status">{retrievalMode === "hybrid" ? "Hybrid retrieval is active: Qdrant dense results are merged with lexical matches from curated references and your own uploaded documents. Uploaded documents remain lexical-only." : retrievalMode === "lexical_fallback" ? "Dense retrieval is configured but unavailable for this request. Curated references and your own documents use lexical retrieval for this answer." : retrievalMode === "lexical" ? `Lexical retrieval only (${retrievalStatus === "qdrant_not_configured" ? "Qdrant is not configured" : "embedding service is not configured"}). Curated references and your own documents use lexical search.` : "The knowledge coach searches curated practice references and your own uploaded documents. Dense retrieval requires server-side embedding and Qdrant configuration."}</p>
    <section className={styles.library} aria-labelledby="knowledge-library-title">
      <div className={styles.libraryHeader}><div><div className={styles.eyebrow}>PRIVATE TO YOUR ACCOUNT</div><h2 id="knowledge-library-title">Your document library</h2><p>PDF, DOCX, and TXT files are stored for your account. This library is separate from the curated knowledge coach references.</p></div>
        <label className={styles.uploadButton}>{uploading ? <LoaderCircle className={styles.spin} size={15}/> : <Upload size={15}/>} {uploading ? "Uploading…" : "Upload document"}<input type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={uploadDocument} disabled={uploading || !token} /></label>
      </div>
      <p className={styles.libraryNote}>Maximum 5 MB per file and 50 documents per account. Only file metadata is shown here; extracted document text is not displayed.</p>
      {visibleDocumentsError && <p className={styles.error} role="alert">{visibleDocumentsError}</p>}
      {documentsLoading ? <p className={styles.libraryState} role="status">Loading your documents…</p> : visibleDocuments.length === 0 ? <p className={styles.libraryState}>No uploaded documents yet.</p> : <ul className={styles.documentList}>{visibleDocuments.map((document) => <li key={document.id}><FileText size={18}/><div className={styles.documentInfo}><b>{document.filename}</b><small>{document.characterCount.toLocaleString()} extracted characters · Added {formatKnowledgeDocumentDate(document.createdAt)}</small></div><button type="button" aria-label={`Delete ${document.filename}`} title="Delete document" onClick={() => void deleteDocument(document.id)} disabled={Boolean(deletingId)}>{deletingId === document.id ? <LoaderCircle className={styles.spin} size={16}/> : <Trash2 size={16}/>}</button></li>)}</ul>}
    </section>
  </main>;
}
