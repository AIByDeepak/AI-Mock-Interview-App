"use client";

import { useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { createLatestRequestGate } from "./latestRequestGate.mjs";
import { fetchResumeExport, validateResumeUpload } from "./resumeStudioModel.mjs";
import styles from "./ResumeStudio.module.css";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

type Props = {
  token: string;
  resumeText: string;
  onResumeTextChange: (text: string) => void;
  draftText: string;
  onDraftTextChange: (text: string) => void;
  jobDescription: string;
  onJobDescriptionChange: (text: string) => void;
  includeCareerContext: boolean;
  contextConsentReady: boolean;
  contextConsentBusy: boolean;
  onConsentChange: (accepted: boolean) => void | Promise<void>;
  notice: string;
  setNotice: (notice: string) => void;
};

async function readApiJson<T extends object>(response: Response, fallback: string): Promise<T> {
  let body: unknown = null;
  try { body = await response.json(); } catch { /* handled below */ }
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body && typeof body.detail === "string" ? body.detail : null;
    const message = body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : null;
    throw new Error(detail ?? message ?? `${fallback} (HTTP ${response.status})`);
  }
  if (!body || typeof body !== "object") throw new Error(`${fallback}: the server returned an invalid response.`);
  return body as T;
}

export default function ResumeStudio({ token, resumeText, onResumeTextChange, draftText, onDraftTextChange, jobDescription, onJobDescriptionChange, includeCareerContext, contextConsentReady, contextConsentBusy, onConsentChange, notice, setNotice }: Props) {
  const [resumeFilename, setResumeFilename] = useState("");
  const [resumeParsing, setResumeParsing] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [jdAnalysis, setJdAnalysis] = useState("");
  const [resumeAnalysis, setResumeAnalysis] = useState("");
  const [jdLoading, setJdLoading] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "docx" | "">("");
  const resumeImportGate = useRef(createLatestRequestGate());
  const resumeAnalysisGate = useRef(createLatestRequestGate());
  const jdAnalysisGate = useRef(createLatestRequestGate());

  async function importResume(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const request = resumeImportGate.current.begin();
    resumeAnalysisGate.current.invalidate();
    setResumeLoading(false);
    const validationError = validateResumeUpload(file);
    if (validationError) {
      setResumeParsing(false);
      setNotice(validationError);
      input.value = "";
      return;
    }
    setNotice("");
    setResumeParsing(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`${API_BASE}/api/resume/parse`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
      const payload = await readApiJson<{ filename: string; text: string }>(response, "Could not parse this resume");
      if (!resumeImportGate.current.isCurrent(request)) return;
      if (typeof payload.text !== "string" || !payload.text.trim() || payload.text.length > 30_000) throw new Error("The parser returned empty or oversized resume text.");
      onResumeTextChange(payload.text);
      onDraftTextChange(payload.text);
      setResumeFilename(payload.filename || file.name);
      setResumeAnalysis("");
      setJdAnalysis("");
      setNotice(`Imported ${payload.filename || file.name}. Review the extracted text before analyzing.`);
    } catch (error) {
      // Keep the previous source and editable draft intact when a new upload fails.
      if (resumeImportGate.current.isCurrent(request)) setNotice(error instanceof Error ? error.message : "Could not parse this resume");
    } finally {
      if (resumeImportGate.current.isCurrent(request)) setResumeParsing(false);
      input.value = "";
    }
  }

  function updateResumeText(value: string) {
    resumeImportGate.current.invalidate();
    resumeAnalysisGate.current.invalidate();
    setResumeParsing(false);
    setResumeLoading(false);
    onResumeTextChange(value);
    onDraftTextChange(value);
    setResumeFilename("");
    setResumeAnalysis("");
    setNotice("");
  }

  function updateJobDescription(value: string) {
    jdAnalysisGate.current.invalidate();
    resumeAnalysisGate.current.invalidate();
    setJdLoading(false);
    setResumeLoading(false);
    onJobDescriptionChange(value);
    setJdAnalysis("");
    setResumeAnalysis("");
    setNotice("");
  }

  async function analyzeJobDescription() {
    setNotice("");
    setJdAnalysis("");
    if (!includeCareerContext) { setNotice("Record consent before sharing a job description with your AI provider."); return; }
    if (!jobDescription.trim()) { setNotice("Add a target job description first."); return; }
    const request = jdAnalysisGate.current.begin();
    setJdLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/job-description/analyze`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ jobDescription }) });
      const payload = await readApiJson<{ analysis: string }>(response, "Job description analysis is unavailable");
      if (jdAnalysisGate.current.isCurrent(request)) setJdAnalysis(payload.analysis);
    } catch (error) {
      if (jdAnalysisGate.current.isCurrent(request)) setNotice(error instanceof Error ? error.message : "Job description analysis is unavailable");
    } finally {
      if (jdAnalysisGate.current.isCurrent(request)) setJdLoading(false);
    }
  }

  async function optimizeResume() {
    setNotice("");
    setResumeAnalysis("");
    if (!includeCareerContext) { setNotice("Record consent before sharing resume or job description content with your AI provider."); return; }
    if (!resumeText.trim() || !jobDescription.trim()) { setNotice("Add both your resume and the target job description."); return; }
    const request = resumeAnalysisGate.current.begin();
    setResumeLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/resume/optimize`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ resume: resumeText, jobDescription }) });
      const payload = await readApiJson<{ analysis: string }>(response, "Resume analysis is unavailable");
      if (resumeAnalysisGate.current.isCurrent(request)) setResumeAnalysis(payload.analysis);
    } catch (error) {
      if (resumeAnalysisGate.current.isCurrent(request)) setNotice(error instanceof Error ? error.message : "Resume analysis is unavailable");
    } finally {
      if (resumeAnalysisGate.current.isCurrent(request)) setResumeLoading(false);
    }
  }

  async function exportResume(format: "pdf" | "docx") {
    setNotice("");
    setExportingFormat(format);
    try {
      const { blob, filename } = await fetchResumeExport({ apiBase: API_BASE, accessToken: token, format, draft: draftText });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setNotice(`Downloaded ${filename}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Resume export is unavailable");
    } finally {
      setExportingFormat("");
    }
  }

  return <div className="resume-studio">
    <div className="page-title"><div className="eyebrow">CAREER WORKSPACE</div><h1>Make your experience relevant.</h1><p>Compare your resume with a target role. Suggestions must stay grounded in what you actually did.</p></div>
    <div className="resume-form">
      <label className="resume-upload">Import a resume (PDF, DOCX, or TXT)<input type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={importResume} disabled={resumeParsing}/><small>{resumeParsing ? "Extracting text…" : resumeFilename ? `Loaded ${resumeFilename}` : "Files up to 5 MB; text-based PDFs only"}</small></label>
      <label>Resume source<textarea className="resume-input" value={resumeText} onChange={event => updateResumeText(event.target.value)} placeholder="Paste your resume text..." maxLength={30_000}/><small>{resumeText.length}/30000 characters. The original is used for grounded AI analysis.</small></label>
      <label>Target job description<textarea className="resume-input" value={jobDescription} onChange={event => updateJobDescription(event.target.value)} placeholder="Paste the job description..." maxLength={20_000}/><small>{jobDescription.length}/20000 characters</small></label>
      <label className="resume-context-toggle"><input type="checkbox" checked={includeCareerContext} disabled={!token || !contextConsentReady || contextConsentBusy} onChange={event => void onConsentChange(event.target.checked)}/> I consent to sending my resume and job description to my active AI provider for analysis and interview personalization. Consent is versioned and can be revoked here. {contextConsentBusy && "Saving choice…"}</label>
      <div className="resume-actions"><button className="button-secondary" onClick={analyzeJobDescription} disabled={jdLoading || !includeCareerContext}>{jdLoading ? "Analyzing JD…" : "Analyze job description"}<ArrowRight size={15}/></button><button className="button-primary" onClick={optimizeResume} disabled={resumeLoading || !includeCareerContext}>{resumeLoading ? "Analyzing evidence…" : "Optimize resume for role"}<ArrowRight size={15}/></button><button className="button-secondary" onClick={() => void exportResume("pdf")} disabled={!draftText.trim() || Boolean(exportingFormat)}>{exportingFormat === "pdf" ? "Preparing PDF…" : "Export draft PDF"}</button><button className="button-secondary" onClick={() => void exportResume("docx")} disabled={!draftText.trim() || Boolean(exportingFormat)}>{exportingFormat === "docx" ? "Preparing DOCX…" : "Export draft DOCX"}</button></div>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
    {jdAnalysis && <section className="resume-result"><span className="eyebrow">JOB DESCRIPTION ANALYSIS</span><pre>{jdAnalysis}</pre></section>}
    {resumeAnalysis && <section className="resume-result"><span className="eyebrow">GROUNDED OPTIMIZATION NOTES</span><pre>{resumeAnalysis}</pre><small>These are analysis notes. Review each suggestion against your source before applying it to the editable draft.</small></section>}
    <section className={`resume-result ${styles.comparison}`} aria-label="Resume source and editable draft comparison">
      <div><span className="eyebrow">SOURCE RESUME</span><p className={styles.helperText}>Original evidence used for grounded analysis. Edit it above; source changes reset the working draft.</p><pre className={styles.sourcePreview} aria-label="Original resume comparison">{resumeText || "Paste or import a resume to compare it with your editable draft."}</pre></div>
      <div><span className="eyebrow">EDITABLE RESUME DRAFT</span><p className={styles.helperText}>Apply only suggestions supported by the source. PDF and DOCX exports use this draft.</p><textarea className="resume-input" aria-label="Editable resume draft" value={draftText} onChange={event => onDraftTextChange(event.target.value)} maxLength={30_000}/><small>{draftText.length}/30000 characters</small></div>
    </section>
    <p className="resume-provider-note">Resume and job description content is sent only after consent, to the active AI provider for the requested analysis or interview. InterviewOS does not save the raw documents.</p>
  </div>;
}
