"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, BookOpenCheck, LoaderCircle, Search } from "lucide-react";
import styles from "./knowledge-studio.module.css";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Source = { id: string; topic: string; content: string; provenance: string; license: string };
type RetrievalMode = "lexical" | "hybrid" | "lexical_fallback";

export default function KnowledgeStudio({ token }: { token: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode | "">("");
  const [retrievalStatus, setRetrievalStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) { setError("Sign in to use your source-grounded knowledge coach."); return; }
    if (!question.trim()) { setError("Enter a question to search the interview knowledge set."); return; }
    setBusy(true); setError(""); setAnswer(""); setSources([]);
    setRetrievalMode(""); setRetrievalStatus("");
    try {
      const response = await fetch(`${API_BASE}/api/knowledge/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question: question.trim(), limit: 3 }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || result.message || `Knowledge request failed (HTTP ${response.status})`);
      setAnswer(typeof result.answer === "string" ? result.answer : "The knowledge service returned no answer.");
      setSources(Array.isArray(result.sources) ? result.sources : []);
      if (["lexical", "hybrid", "lexical_fallback"].includes(result.retrievalMode)) setRetrievalMode(result.retrievalMode as RetrievalMode);
      setRetrievalStatus(typeof result.retrievalStatus === "string" ? result.retrievalStatus : "unknown");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not search the interview knowledge set. Retry in a moment.");
    } finally { setBusy(false); }
  }

  return <main className={styles.root}>
    <header className={styles.header}><div className={styles.icon}><BookOpenCheck size={20}/></div><div><div className={styles.eyebrow}>GROUNDED PRACTICE</div><h1>Knowledge coach</h1><p>Ask about interview topics. Answers use a small, curated set of original practice references and show their sources.</p></div></header>
    <form className={styles.form} onSubmit={ask}><label htmlFor="knowledge-question">What would you like to understand?</label><textarea id="knowledge-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} placeholder="For example: How do idempotency keys prevent duplicate payment charges?"/><div className={styles.formFooter}><span>{question.length}/2000 · up to 3 references</span><button type="submit" disabled={busy || !question.trim()}>{busy ? <LoaderCircle className={styles.spin} size={15}/> : <Search size={15}/>} {busy ? "Searching…" : "Ask the coach"}<ArrowRight size={14}/></button></div></form>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {answer && <section className={styles.result} aria-live="polite"><div className={styles.eyebrow}>GROUNDED ANSWER</div><p className={styles.answer}>{answer}</p>{sources.length > 0 && <div className={styles.sources}><h2>References</h2>{sources.map((source) => <article key={source.id}><div><b>{source.topic}</b><small>{source.id}</small></div><p>{source.content}</p><small>{source.provenance} · {source.license}</small></article>)}</div>}</section>}
    <p className={styles.note} role="status">{retrievalMode === "hybrid" ? "Hybrid retrieval is active: lexical results are merged with Qdrant dense matches. Sources are limited to the curated reference set." : retrievalMode === "lexical_fallback" ? "Dense retrieval is configured but unavailable for this request; results use lexical retrieval only." : retrievalMode === "lexical" ? `Lexical retrieval only (${retrievalStatus === "qdrant_not_configured" ? "Qdrant is not configured" : "embedding service is not configured"}). Dense retrieval is unavailable; answers use the curated reference set.` : "The knowledge coach searches a curated set of original practice references. Optional dense retrieval requires server-side embedding and Qdrant configuration."}</p>
  </main>;
}
