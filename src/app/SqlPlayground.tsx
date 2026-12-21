"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Play, RotateCcw } from "lucide-react";
import styles from "./SqlPlayground.module.css";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { buildSqlExecutionRequest, buildSqlExplainRequest, describeSqlExecution, SQL_EXECUTION_TIMEOUT_MS, sqlExecutionOutputSections } from "./sqlPlayground.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
const STARTER_SCHEMA = "CREATE TABLE candidates (id INTEGER PRIMARY KEY, name TEXT, role TEXT);\nINSERT INTO candidates (name, role) VALUES ('Ada', 'Engineer'), ('Grace', 'Architect');";
const STARTER_QUERY = "SELECT role, COUNT(*) AS candidate_count\nFROM candidates\nGROUP BY role;";

type SqlResult = ReturnType<typeof describeSqlExecution>;

/** Isolated SQL UI for the backend's authenticated and bounded SQLite sandbox. */
export default function SqlPlayground({ token, onSessionRejected = () => undefined }: {
  token: string;
  onSessionRejected?: (message: string) => void;
}) {
  const [schema, setSchema] = useState(STARTER_SCHEMA);
  const [query, setQuery] = useState(STARTER_QUERY);
  const [stdin, setStdin] = useState("");
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ token: string; message: string } | null>(null);
  const [resultState, setResultState] = useState<{ token: string; kind: "query" | "plan"; result: SqlResult | null } | null>(null);
  const requestController = useRef<AbortController | null>(null);
  const busy = busyToken === token;
  const error = errorState?.token === token ? errorState.message : "";
  const result = resultState?.token === token ? resultState.result : null;

  useEffect(() => {
    requestController.current?.abort();
    requestController.current = null;
    return () => {
      requestController.current?.abort();
      requestController.current = null;
    };
  }, [token]);

  async function run(kind: "query" | "plan" = "query") {
    setErrorState({ token, message: "" });
    setResultState({ token, kind, result: null });
    let requestBody: ReturnType<typeof buildSqlExecutionRequest>;
    try {
      if (!token) throw new Error("Sign in to use the SQL sandbox.");
      requestBody = kind === "plan"
        ? buildSqlExplainRequest({ schema, query, stdin })
        : buildSqlExecutionRequest({ schema, query, stdin });
    } catch (cause) {
      setErrorState({ token, message: cause instanceof Error ? cause.message : "SQL input is invalid." });
      return;
    }

    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setBusyToken(token);
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/coding/execution`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      }, onSessionRejected, SQL_EXECUTION_TIMEOUT_MS) as Parameters<typeof describeSqlExecution>[0];
      if (requestController.current !== controller) return;
      setResultState({ token, kind, result: describeSqlExecution(payload) });
    } catch (cause) {
      if (requestController.current === controller && !controller.signal.aborted) {
        setErrorState({ token, message: cause instanceof Error ? cause.message : "SQL execution failed. Retry when the sandbox is available." });
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
        setBusyToken(null);
      }
    }
  }

  function reset() {
    requestController.current?.abort();
    requestController.current = null;
    setSchema(STARTER_SCHEMA);
    setQuery(STARTER_QUERY);
    setStdin("");
    setBusyToken(null);
    setErrorState({ token, message: "" });
    setResultState({ token, kind: "query", result: null });
  }

  const outputSections = result ? sqlExecutionOutputSections(result) : [];

  return <section className={styles.root} aria-labelledby="sql-playground-title">
    <header className={styles.header}>
      <div><div className={styles.eyebrow}>ISOLATED SQLITE SANDBOX</div><h2 id="sql-playground-title">SQL Playground</h2>
        <p>Set up an in-memory schema, write a query, and run it through the authenticated coding sandbox. The backend enforces source and input limits.</p></div>
      <div className={styles.actions}>
        <button type="button" onClick={reset} disabled={busy}><RotateCcw size={15}/> Reset example</button>
        <button type="button" onClick={() => void run("plan")} disabled={busy || !token}><Play size={15}/> Explain plan</button>
        <button type="button" className={styles.run} onClick={() => void run("query")} disabled={busy || !token}>
          {busy ? <><LoaderCircle size={15} className={styles.spin}/> Waiting for final result…</> : <><Play size={15}/>{result || error ? (resultState?.kind === "plan" ? "Retry plan" : "Retry SQL") : "Run SQL"}</>}
        </button>
      </div>
    </header>
    {!token && <p className={styles.notice} role="status">Sign in to submit SQL to the sandbox.</p>}
    <div className={styles.grid}>
      <label className={styles.editorLabel}>Schema and seed data <span>{schema.length.toLocaleString()} chars</span>
        <textarea aria-label="SQL schema and seed data" spellCheck={false} value={schema} onChange={(event) => setSchema(event.target.value)} disabled={busy} />
      </label>
      <label className={styles.editorLabel}>Query <span>{query.length.toLocaleString()} chars</span>
        <textarea aria-label="SQL query" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} disabled={busy} />
      </label>
    </div>
    <label className={styles.stdinLabel}>Standard input (optional) <span>Up to 4,000 characters</span>
      <textarea aria-label="SQL standard input" value={stdin} onChange={(event) => setStdin(event.target.value)} disabled={busy} placeholder="SQLite queries usually do not need standard input." />
    </label>
    <p className={styles.disclosure}>Schema setup and query are submitted together as SQL source. Standard input is passed separately to the runner; SQLite may not consume it. Do not include secrets or personal data.</p>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {busy && <p className={styles.pending} role="status">Submitted to the authenticated remote runner. Waiting for its response; execution is not yet confirmed.</p>}
    {result && !busy && <section className={`${styles.result} ${result.state === "success" ? styles.success : ""}`} aria-live="polite" aria-labelledby="sql-result-title">
      <div className={styles.resultHeader}><h3 id="sql-result-title">{resultState?.kind === "plan" ? "EXPLAIN QUERY PLAN · " : "Query result · "}{result.label}</h3><span>{result.status}{result.exitCode === null ? "" : ` · exit ${result.exitCode}`}</span></div>
      {resultState?.kind === "plan" && <p className={styles.planNote}>This output is SQLite&apos;s query plan for the current query, separate from normal query results.</p>}
      {outputSections.length ? outputSections.map(({ label, value }) => <div className={styles.outputSection} key={label}><b>{label}</b><pre>{value}</pre></div>) : <p>The remote runner returned no output.</p>}
      {result.state !== "success" && <p>Only a final remote Accepted result with exit code 0 is marked successful.</p>}
    </section>}
  </section>;
}
