"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BrainCircuit, LoaderCircle, Search, Sparkles } from "lucide-react";
import styles from "./SkillStudio.module.css";
import { createSkillExecutionLifecycle, skillAccountExecutionView } from "./skillExecutionLifecycle.mjs";
import { buildSkillInputPayload, MAX_SKILL_INPUT_CHARS, normalizeSkillInputSchema } from "./skillInputModel.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Skill = { id: string; name: string; inputSchema?: unknown; outputSchema?: string };

export default function SkillStudio({ token }: { token: string }) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [input, setInput] = useState("");
  const [fieldValues, setFieldValues] = useState<Record<string, string | boolean>>({});
  const [result, setResult] = useState("");
  const [resultToken, setResultToken] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingToken, setLoadingToken] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorToken, setErrorToken] = useState("");
  const [lifecycle] = useState(() => createSkillExecutionLifecycle());

  const cancelExecution = () => {
    lifecycle.invalidate();
    setLoading(false);
  };

  useEffect(() => () => lifecycle.invalidate(), [lifecycle]);

  useEffect(() => {
    lifecycle.invalidate();
  }, [token, lifecycle]);

  useEffect(() => {
    const controller = new AbortController();
    const loadSkills = async () => {
      setCatalogLoading(true);
      setError("");
      setErrorToken("");
      try {
        const response = await fetch(`${API_BASE}/api/skills`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Could not load the skill catalog (HTTP ${response.status}).`);
        const payload = await response.json() as Skill[];
        if (!Array.isArray(payload) || payload.some((skill) => typeof skill.id !== "string" || typeof skill.name !== "string")) {
          throw new Error("The skill catalog returned an invalid response.");
        }
        setSkills(payload);
        setSelectedId((current) => payload.some((skill) => skill.id === current) ? current : payload[0]?.id ?? "");
      } catch (cause) {
        if (!controller.signal.aborted) { setError(cause instanceof Error ? cause.message : "Could not load the skill catalog."); setErrorToken(""); }
      } finally {
        if (!controller.signal.aborted) setCatalogLoading(false);
      }
    };
    void loadSkills();
    return () => controller.abort();
  }, []);

  const selected = skills.find((skill) => skill.id === selectedId);
  const inputFields = normalizeSkillInputSchema(selected?.inputSchema);
  const filteredSkills = useMemo(() => skills.filter((skill) => `${skill.name} ${skill.id}`.toLowerCase().includes(search.toLowerCase())), [skills, search]);

  const execute = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) { setError("Sign in to run an AI skill."); setErrorToken(""); return; }
    if (!selectedId) { setError("Choose a skill first."); setErrorToken(token); return; }
    const preparedInput = buildSkillInputPayload(selected?.inputSchema, fieldValues, input);
    if (!preparedInput.ok) { setError(preparedInput.error ?? "Check the required skill input fields."); setErrorToken(token); return; }
    const request = lifecycle.begin();
    setLoading(true);
    setLoadingToken(token);
    setError("");
    setErrorToken(token);
    setResult("");
    setResultToken("");
    try {
      const response = await fetch(`${API_BASE}/api/skills/${encodeURIComponent(selectedId)}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ input: preparedInput.input }),
        signal: request.signal,
      });
      if (!lifecycle.isCurrent(request.generation)) return;
      let payload: { result?: string; detail?: string; message?: string } = {};
      try { payload = await response.json() as typeof payload; } catch { /* use a status-based message below */ }
      if (!lifecycle.isCurrent(request.generation)) return;
      if (!response.ok) throw new Error(payload.detail ?? payload.message ?? (response.status === 503 ? "Configure an AI provider in AI Providers & API Keys, then try again." : `Skill execution failed (HTTP ${response.status}).`));
      setResult(payload.result ?? "The provider returned an empty response.");
      setResultToken(token);
    } catch (cause) {
      if (!lifecycle.isCurrent(request.generation) || request.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "Skill execution failed.");
      setErrorToken(token);
    } finally {
      if (lifecycle.finish(request.generation)) setLoading(false);
    }
  };

  const accountExecution = skillAccountExecutionView({ token, loading, loadingToken, result, resultToken, error, errorToken });

  return <main className={styles.root}>
    <header className={styles.header}>
      <div><span className={styles.eyebrow}><Sparkles size={13}/> PRACTICE TOOLKIT</span><h1>AI Skills Studio</h1><p>Run a focused coaching workflow against your interview scenario. Your text is sent through the AI route handling this request; a fallback provider receives it only when you have enabled fallback consent.</p></div>
      <div className={styles.count}><BrainCircuit size={17}/><b>{skills.length}</b><span>available skills</span></div>
    </header>
    <div className={styles.workspace}>
      <aside className={styles.catalog} aria-label="AI skill catalog">
        <label className={styles.search}><Search size={15}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a skill" aria-label="Find a skill"/></label>
        {catalogLoading ? <p className={styles.empty}>Loading skill catalog…</p> : <div className={styles.list}>
          {filteredSkills.map((skill) => <button key={skill.id} className={`${styles.skill} ${skill.id === selectedId ? styles.active : ""}`} onClick={() => { cancelExecution(); setSelectedId(skill.id); setFieldValues({}); setResult(""); setError(""); setErrorToken(token); }}><span className={styles.skillIcon}><BrainCircuit size={15}/></span><span><b>{skill.name}</b><small>{skill.id}</small></span><ArrowRight size={14}/></button>)}
          {!filteredSkills.length && <p className={styles.empty}>No skills match that search.</p>}
        </div>}
      </aside>
      <section className={styles.panel}>
        <div className={styles.panelHead}><span className={styles.eyebrow}>SELECTED WORKFLOW</span><h2>{selected?.name ?? (catalogLoading ? "Loading…" : "No skill selected")}</h2><p>{selected ? `Skill ID: ${selected.id}` : "Choose a workflow from the catalog."}</p></div>
        <form onSubmit={execute} className={styles.form}>
          {inputFields ? <>
            <p className={styles.schemaNotice}>Inputs follow this skill’s published schema. The request is sent only after you run it.</p>
            {inputFields.map((field) => <label key={field.name} htmlFor={`skill-field-${field.name}`}>
              {field.label}{field.required ? " *" : ""}
              {field.type === "boolean" ? <input id={`skill-field-${field.name}`} type="checkbox" checked={fieldValues[field.name] === true} onChange={(event) => { cancelExecution(); setFieldValues((current) => ({ ...current, [field.name]: event.target.checked })); setResult(""); }} />
                : field.options.length ? <select id={`skill-field-${field.name}`} value={String(fieldValues[field.name] ?? "")} onChange={(event) => { cancelExecution(); setFieldValues((current) => ({ ...current, [field.name]: event.target.value })); setResult(""); }}><option value="">Select…</option>{field.options.map((option: string) => <option key={option} value={option}>{option}</option>)}</select>
                  : field.type === "number" ? <input id={`skill-field-${field.name}`} type="number" min={field.minimum} max={field.maximum} step="any" value={String(fieldValues[field.name] ?? "")} onChange={(event) => { cancelExecution(); setFieldValues((current) => ({ ...current, [field.name]: event.target.value })); setResult(""); }} />
                    : <textarea id={`skill-field-${field.name}`} value={String(fieldValues[field.name] ?? "")} onChange={(event) => { cancelExecution(); setFieldValues((current) => ({ ...current, [field.name]: event.target.value.slice(0, field.maxLength) })); setResult(""); }} maxLength={field.maxLength} />}
            </label>)}
          </> : <>
            <label htmlFor="skill-input">Interview scenario or candidate response</label>
            <textarea id="skill-input" value={input} onChange={(event) => { cancelExecution(); setInput(event.target.value); setResult(""); }} maxLength={MAX_SKILL_INPUT_CHARS} placeholder="Paste a response, question, or scenario for this skill to review…" />
            <p className={styles.schemaNotice}>This catalog entry declares only a generic object input, so use a freeform scenario or response.</p>
          </>}
          <div className={styles.formMeta}><small>Private to this account · sent to your active provider only when you run it</small><small>{inputFields ? "Schema fields validated before send" : `${input.length.toLocaleString()} / ${MAX_SKILL_INPUT_CHARS.toLocaleString()}`}</small></div>
          <button className={styles.run} type="submit" disabled={accountExecution.loading || catalogLoading || !selectedId}>{accountExecution.loading ? <><LoaderCircle className={styles.spin} size={15}/> Running skill…</> : <>Run {selected?.name ?? "skill"}<ArrowRight size={15}/></>}</button>
        </form>
        {accountExecution.error && <p className={styles.error} role="alert">{accountExecution.error}</p>}
        {accountExecution.result && <section className={styles.result} aria-live="polite"><span className={styles.eyebrow}>AI SKILL RESULT</span><pre>{accountExecution.result}</pre></section>}
      </section>
    </div>
  </main>;
}
