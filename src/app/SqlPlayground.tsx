"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import styles from "./SqlPlayground.module.css";
import { SQL_SAMPLE_ONLY_NOTICE, sqlSampleState } from "./sqlPlayground.mjs";
const STARTER_SCHEMA = "CREATE TABLE candidates (id INTEGER PRIMARY KEY, name TEXT, role TEXT);\nINSERT INTO candidates (name, role) VALUES ('Ada', 'Engineer'), ('Grace', 'Architect');";
const STARTER_QUERY = "SELECT role, COUNT(*) AS candidate_count\nFROM candidates\nGROUP BY role;";

/** Local sample editor only; it never submits SQL to an API or database. */
export default function SqlPlayground(_props: {
  token: string;
  onSessionRejected?: (message: string) => void;
}) {
  void _props;
  const [schema, setSchema] = useState(STARTER_SCHEMA);
  const [query, setQuery] = useState(STARTER_QUERY);
  const [stdin, setStdin] = useState("");

  function reset() {
    const sample = sqlSampleState(STARTER_SCHEMA, STARTER_QUERY, "");
    setSchema(sample.schema);
    setQuery(sample.query);
    setStdin(sample.stdin);
  }

  return <section className={styles.root} aria-labelledby="sql-playground-title">
    <header className={styles.header}>
      <div><div className={styles.eyebrow}>LOCAL SQL SAMPLE</div><h2 id="sql-playground-title">SQL Playground</h2>
        <p>Explore a sample schema and edit SQL locally. This page does not execute queries or connect to a database.</p></div>
      <div className={styles.actions}>
        <button type="button" onClick={reset}><RotateCcw size={15}/> Reset example</button>
      </div>
    </header>
    <p className={styles.notice} role="status">{SQL_SAMPLE_ONLY_NOTICE}</p>
    <div className={styles.grid}>
      <label className={styles.editorLabel}>Schema and seed data <span>{schema.length.toLocaleString()} chars</span>
        <textarea aria-label="SQL schema and seed data" spellCheck={false} value={schema} onChange={(event) => setSchema(event.target.value)} />
      </label>
      <label className={styles.editorLabel}>Query <span>{query.length.toLocaleString()} chars</span>
        <textarea aria-label="SQL query" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
    </div>
    <label className={styles.stdinLabel}>Standard input (optional) <span>Local sample text only</span>
      <textarea aria-label="SQL standard input" value={stdin} onChange={(event) => setStdin(event.target.value)} placeholder="SQLite queries usually do not need standard input." />
    </label>
    <p className={styles.disclosure}>Edits stay in this page&apos;s local component state. No SQL is sent to an API, database, or external runner. Reset restores the sample schema and query.</p>
  </section>;
}
