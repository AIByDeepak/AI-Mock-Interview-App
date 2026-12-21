"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { createLatestRequestGate } from "./latestRequestGate.mjs";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { SESSION_REJECTED_MESSAGE } from "./authSession.mjs";
import { prepareOnePageAtsResumeDraft, EMPTY_ATS_RESUME, readSavedAtsResumeDraft } from "./resumeBuilder.mjs";
import { canOptimizeResume } from "./resumeWorkflow.mjs";
import { canShareCareerContext, careerContextBlockReason, createProviderActionReview, providerActionReviewMatches, readDroppedResumeFile, readParsedJobDescription, readResumeAnalysis, readStructuredJobDescriptionAnalysis, readStructuredResumeOptimization, validateJobDescriptionText, validateJobDescriptionUpload, validateResumeUpload } from "./resumeStudioModel.mjs";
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
  onSessionRejected: (message: string) => void;
};
type AtsResumeDraft = Record<keyof typeof EMPTY_ATS_RESUME, string>;
type ProviderAction = "jd-analysis" | "resume-analysis" | "rewrite";

async function readApiJson<T extends object>(url: string, init: RequestInit, fallback: string, timeoutMs: number, onSessionRejected: (message: string) => void): Promise<T> {
  const body: unknown = await requestAuthenticatedJson(fetch, url, init, () => onSessionRejected(SESSION_REJECTED_MESSAGE), timeoutMs);
  if (!body || typeof body !== "object") throw new Error(`${fallback}: the server returned an invalid response.`);
  return body as T;
}

export default function ResumeStudio({ token, resumeText, onResumeTextChange, draftText, onDraftTextChange, jobDescription, onJobDescriptionChange, includeCareerContext, contextConsentReady, contextConsentBusy, onConsentChange, notice, setNotice, onSessionRejected }: Props) {
  const [atsResume, setAtsResume] = useState<AtsResumeDraft>({ ...EMPTY_ATS_RESUME });
  const [atsBuilderOpen, setAtsBuilderOpen] = useState(false);
  const [atsBuilding, setAtsBuilding] = useState(false);
  const [atsDraftActivity, setAtsDraftActivity] = useState<{ action: "load" | "save"; token: string } | null>(null);
  const [resumeFilename, setResumeFilename] = useState("");
  const [resumeParsing, setResumeParsing] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [jdAnalysis, setJdAnalysis] = useState<{ structured: boolean; analysis: string; role: string; seniority: string; requiredSkills: string[]; preferredSkills: string[]; responsibilities: string[]; atsKeywords: string[]; uncertainties: string[] } | null>(null);
  const [resumeAnalysis, setResumeAnalysis] = useState<{ structured: boolean; analysis: string; evidenceMatches: string[]; gaps: string[]; uncertainties: string[]; rewriteSuggestions: string[] } | null>(null);
  const [rewriteText, setRewriteText] = useState("");
  const [rewriteLoading, setRewriteLoading] = useState(false);
  const [jdLoading, setJdLoading] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "ats-pdf" | "docx" | "">("");
  const [resumeDropActive, setResumeDropActive] = useState(false);
  const [jobDescriptionFilename, setJobDescriptionFilename] = useState("");
  const [jobDescriptionParsing, setJobDescriptionParsing] = useState(false);
  const [providerConfirmation, setProviderConfirmation] = useState<{ action: ProviderAction; token: string; review: NonNullable<ReturnType<typeof createProviderActionReview>> } | null>(null);
  const [providerRetryAction, setProviderRetryAction] = useState<ProviderAction | null>(null);
  const resumeImportGate = useRef(createLatestRequestGate());
  const jobDescriptionImportGate = useRef(createLatestRequestGate());
  const resumeAnalysisGate = useRef(createLatestRequestGate());
  const jdAnalysisGate = useRef(createLatestRequestGate());
  const rewriteGate = useRef(createLatestRequestGate());
  const resumeImportAbort = useRef<AbortController | null>(null);
  const jobDescriptionImportAbort = useRef<AbortController | null>(null);
  const resumeAnalysisAbort = useRef<AbortController | null>(null);
  const jdAnalysisAbort = useRef<AbortController | null>(null);
  const rewriteAbort = useRef<AbortController | null>(null);
  const atsDraftAbort = useRef<AbortController | null>(null);
  const currentToken = useRef(token);
  const mounted = useRef(false);
  const atsDraftBusy = atsDraftActivity?.token === token ? atsDraftActivity.action : null;
  const contextPermission = { token, consent: includeCareerContext, consentReady: contextConsentReady, consentBusy: contextConsentBusy };
  const canAnalyzeWithContext = canShareCareerContext(contextPermission);
  const canOptimizeCurrentResume = canOptimizeResume({ resumeText, draftText, jobDescription, canAnalyzeWithContext });
  const providerConfirmationCurrent = Boolean(providerConfirmation?.token === token
    && providerActionReviewMatches(providerConfirmation.review, { resumeText, draftText, jobDescription }));

  function cancelPendingProviderRequests() {
    resumeAnalysisGate.current.invalidate();
    jdAnalysisGate.current.invalidate();
    rewriteGate.current.invalidate();
    resumeAnalysisAbort.current?.abort();
    jdAnalysisAbort.current?.abort();
    rewriteAbort.current?.abort();
    resumeAnalysisAbort.current = null;
    jdAnalysisAbort.current = null;
    rewriteAbort.current = null;
  }

  useEffect(() => {
    currentToken.current = token;
    const importGate = resumeImportGate.current;
    const jobDescriptionImportRequestGate = jobDescriptionImportGate.current;
    const analysisGate = resumeAnalysisGate.current;
    const jobDescriptionGate = jdAnalysisGate.current;
    const rewriteRequestGate = rewriteGate.current;
    const importAbort = resumeImportAbort;
    const jobDescriptionImportController = jobDescriptionImportAbort;
    const analysisAbort = resumeAnalysisAbort;
    const jobDescriptionAbort = jdAnalysisAbort;
    const rewriteController = rewriteAbort;
    mounted.current = true;
    return () => {
      mounted.current = false;
      importGate.invalidate();
      jobDescriptionImportRequestGate.invalidate();
      analysisGate.invalidate();
      jobDescriptionGate.invalidate();
      rewriteRequestGate.invalidate();
      importAbort.current?.abort();
      jobDescriptionImportController.current?.abort();
      analysisAbort.current?.abort();
      jobDescriptionAbort.current?.abort();
      rewriteController.current?.abort();
      atsDraftAbort.current?.abort();
      importAbort.current = null;
      jobDescriptionImportController.current = null;
      analysisAbort.current = null;
      jobDescriptionAbort.current = null;
      rewriteController.current = null;
      atsDraftAbort.current = null;
    };
  }, [token]);

  // A revoke, account transition, or unresolved consent state must stop any
  // provider request that was started while consent was active. Resume/JD
  // parsing is separate and remains available because it does not call AI.
  useEffect(() => {
    if (canAnalyzeWithContext) return;
    cancelPendingProviderRequests();
  }, [canAnalyzeWithContext]);

  function handleConsentChange(accepted: boolean) {
    if (!accepted) {
      cancelPendingProviderRequests();
      setResumeLoading(false);
      setJdLoading(false);
      setRewriteLoading(false);
      setProviderConfirmation(null);
      setProviderRetryAction(null);
    }
    void onConsentChange(accepted);
  }

  async function importResumeFile(file: File, input?: HTMLInputElement) {
    if (!file) return;
    resumeImportAbort.current?.abort();
    const controller = new AbortController();
    resumeImportAbort.current = controller;
    const request = resumeImportGate.current.begin();
    resumeAnalysisGate.current.invalidate();
    rewriteGate.current.invalidate();
    resumeAnalysisAbort.current?.abort();
    rewriteAbort.current?.abort();
    resumeAnalysisAbort.current = null;
    rewriteAbort.current = null;
    setResumeLoading(false);
    setRewriteLoading(false);
    setRewriteText("");
    const validationError = validateResumeUpload(file);
    if (validationError) {
      setResumeParsing(false);
      setNotice(validationError);
      if (input) input.value = "";
      return;
    }
    setNotice("");
    setResumeParsing(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const payload = await readApiJson<{ filename: string; text: string }>(`${API_BASE}/api/resume/parse`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: controller.signal }, "Could not parse this resume", 30_000, onSessionRejected);
      if (!resumeImportGate.current.isCurrent(request)) return;
      if (typeof payload.text !== "string" || !payload.text.trim() || payload.text.length > 30_000) throw new Error("The parser returned empty or oversized resume text.");
      onResumeTextChange(payload.text);
      onDraftTextChange(payload.text);
      setResumeFilename(payload.filename || file.name);
      setResumeAnalysis(null);
      setJdAnalysis(null);
      setNotice(`Imported ${payload.filename || file.name}. Review the extracted text before analyzing.`);
    } catch (error) {
      // Keep the previous source and editable draft intact when a new upload fails.
      if (resumeImportGate.current.isCurrent(request)) setNotice(error instanceof Error ? error.message : "Could not parse this resume");
    } finally {
      if (mounted.current && (resumeImportGate.current.isCurrent(request) || currentToken.current !== token)) setResumeParsing(false);
      if (resumeImportAbort.current === controller) resumeImportAbort.current = null;
      if (input) input.value = "";
    }
  }

  function importResume(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file) void importResumeFile(file, input);
  }

  function dropResume(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setResumeDropActive(false);
    if (!token || resumeParsing) return;
    const selection = readDroppedResumeFile(event.dataTransfer.files);
    if (selection.error) {
      setNotice(selection.error);
      return;
    }
    if (selection.file) void importResumeFile(selection.file);
  }

  function updateResumeText(value: string) {
    resumeImportGate.current.invalidate();
    resumeAnalysisGate.current.invalidate();
    rewriteGate.current.invalidate();
    resumeImportAbort.current?.abort();
    resumeAnalysisAbort.current?.abort();
    rewriteAbort.current?.abort();
    resumeImportAbort.current = null;
    resumeAnalysisAbort.current = null;
    rewriteAbort.current = null;
    setResumeParsing(false);
    setResumeLoading(false);
    onResumeTextChange(value);
    onDraftTextChange(value);
    setResumeFilename("");
    setResumeAnalysis(null);
    setRewriteText("");
    setRewriteLoading(false);
    setNotice("");
  }

  function updateJobDescription(value: string) {
    jobDescriptionImportGate.current.invalidate();
    jdAnalysisGate.current.invalidate();
    resumeAnalysisGate.current.invalidate();
    rewriteGate.current.invalidate();
    jobDescriptionImportAbort.current?.abort();
    jdAnalysisAbort.current?.abort();
    resumeAnalysisAbort.current?.abort();
    rewriteAbort.current?.abort();
    jobDescriptionImportAbort.current = null;
    jdAnalysisAbort.current = null;
    resumeAnalysisAbort.current = null;
    rewriteAbort.current = null;
    setJobDescriptionParsing(false);
    setJdLoading(false);
    setResumeLoading(false);
    onJobDescriptionChange(value);
    setJobDescriptionFilename("");
    setJdAnalysis(null);
    setResumeAnalysis(null);
    setRewriteText("");
    setRewriteLoading(false);
    setNotice("");
  }

  async function importJobDescriptionFile(file: File, input?: HTMLInputElement) {
    if (!file) return;
    jobDescriptionImportAbort.current?.abort();
    const controller = new AbortController();
    jobDescriptionImportAbort.current = controller;
    const request = jobDescriptionImportGate.current.begin();
    const validationError = validateJobDescriptionUpload(file);
    if (validationError) {
      setJobDescriptionParsing(false);
      setNotice(validationError);
      if (input) input.value = "";
      return;
    }
    setNotice("");
    setJobDescriptionParsing(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const payload = await readApiJson<{ filename: string; text: string }>(`${API_BASE}/api/job-description/parse`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: controller.signal }, "Could not parse this job description", 30_000, onSessionRejected);
      if (!jobDescriptionImportGate.current.isCurrent(request)) return;
      const parsed = readParsedJobDescription(payload, file.name);
      // Parsing is a transient import only. AI analysis is still a separate, consent-gated action.
      onJobDescriptionChange(parsed.text);
      setJobDescriptionFilename(parsed.filename);
      jdAnalysisGate.current.invalidate();
      resumeAnalysisGate.current.invalidate();
      rewriteGate.current.invalidate();
      jdAnalysisAbort.current?.abort();
      resumeAnalysisAbort.current?.abort();
      rewriteAbort.current?.abort();
      rewriteAbort.current = null;
      setJdLoading(false);
      setResumeLoading(false);
      setRewriteLoading(false);
      setJdAnalysis(null);
      setResumeAnalysis(null);
      setRewriteText("");
      setNotice(`Imported ${parsed.filename}. Review or edit the extracted text. It is not sent to AI until you consent and request analysis.`);
    } catch (error) {
      if (jobDescriptionImportGate.current.isCurrent(request)) setNotice(error instanceof Error ? error.message : "Could not parse this job description");
    } finally {
      if (mounted.current && (jobDescriptionImportGate.current.isCurrent(request) || currentToken.current !== token)) setJobDescriptionParsing(false);
      if (jobDescriptionImportAbort.current === controller) jobDescriptionImportAbort.current = null;
      if (input) input.value = "";
    }
  }

  function importJobDescription(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file) void importJobDescriptionFile(file, input);
  }

  async function analyzeJobDescription() {
    setProviderRetryAction(null);
    setNotice("");
    setJdAnalysis(null);
    const consentBlock = careerContextBlockReason(contextPermission);
    if (consentBlock) { setNotice(consentBlock); return; }
    const validationError = validateJobDescriptionText(jobDescription);
    if (validationError) { setNotice(validationError); return; }
    jdAnalysisAbort.current?.abort();
    const controller = new AbortController();
    jdAnalysisAbort.current = controller;
    const request = jdAnalysisGate.current.begin();
    setJdLoading(true);
    try {
      const payload = await readApiJson<{ analysis: string; role?: string; seniority?: string; requiredSkills?: unknown; preferredSkills?: unknown; responsibilities?: unknown; atsKeywords?: unknown; uncertainties?: unknown }>(`${API_BASE}/api/job-description/analyze`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ jobDescription }), signal: controller.signal }, "Job description analysis is unavailable", 75_000, onSessionRejected);
      const analysis = readStructuredJobDescriptionAnalysis(payload);
      if (jdAnalysisGate.current.isCurrent(request)) setJdAnalysis(analysis as NonNullable<typeof jdAnalysis>);
    } catch (error) {
      if (jdAnalysisGate.current.isCurrent(request)) { setNotice(error instanceof Error ? error.message : "Job description analysis is unavailable. Retry after confirmation."); setProviderRetryAction("jd-analysis"); }
    } finally {
      if (mounted.current && (jdAnalysisGate.current.isCurrent(request) || currentToken.current !== token)) setJdLoading(false);
      if (jdAnalysisAbort.current === controller) jdAnalysisAbort.current = null;
    }
  }

  async function optimizeResume() {
    setProviderRetryAction(null);
    setNotice("");
    setResumeAnalysis(null);
    const consentBlock = careerContextBlockReason(contextPermission);
    if (consentBlock) { setNotice(consentBlock); return; }
    const jobDescriptionError = validateJobDescriptionText(jobDescription);
    if (jobDescriptionError) { setNotice(jobDescriptionError); return; }
    const sourceResume = resumeText.trim() || draftText.trim();
    if (!sourceResume) { setNotice("Add a resume draft and the target job description."); return; }
    resumeAnalysisAbort.current?.abort();
    const controller = new AbortController();
    resumeAnalysisAbort.current = controller;
    const request = resumeAnalysisGate.current.begin();
    setResumeLoading(true);
    try {
      const payload = await readApiJson<{ analysis: string; evidenceMatches?: unknown; gaps?: unknown; uncertainties?: unknown; rewriteSuggestions?: unknown }>(`${API_BASE}/api/resume/optimize`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ resume: sourceResume, jobDescription }), signal: controller.signal }, "Resume analysis is unavailable", 75_000, onSessionRejected);
      const analysis = readStructuredResumeOptimization(payload);
      if (resumeAnalysisGate.current.isCurrent(request)) setResumeAnalysis(analysis as NonNullable<typeof resumeAnalysis>);
    } catch (error) {
      if (resumeAnalysisGate.current.isCurrent(request)) { setNotice(error instanceof Error ? error.message : "Resume analysis is unavailable. Retry after confirmation."); setProviderRetryAction("resume-analysis"); }
    } finally {
      if (mounted.current && (resumeAnalysisGate.current.isCurrent(request) || currentToken.current !== token)) setResumeLoading(false);
      if (resumeAnalysisAbort.current === controller) resumeAnalysisAbort.current = null;
    }
  }

  async function rewriteResume() {
    setProviderRetryAction(null);
    setNotice("");
    setRewriteText("");
    const consentBlock = careerContextBlockReason(contextPermission);
    if (consentBlock) { setNotice(consentBlock); return; }
    const jobDescriptionError = validateJobDescriptionText(jobDescription);
    if (jobDescriptionError) { setNotice(jobDescriptionError); return; }
    const sourceResume = resumeText.trim() || draftText.trim();
    if (!sourceResume) { setNotice("Add a resume draft and the target job description."); return; }
    rewriteAbort.current?.abort();
    const controller = new AbortController();
    rewriteAbort.current = controller;
    const request = rewriteGate.current.begin();
    setRewriteLoading(true);
    try {
      const payload = await readApiJson<{ resume: string }>(`${API_BASE}/api/resume/rewrite`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ resume: sourceResume, jobDescription }), signal: controller.signal }, "Resume rewrite is unavailable", 75_000, onSessionRejected);
      const rewritten = readResumeAnalysis(payload.resume);
      if (rewriteGate.current.isCurrent(request)) setRewriteText(rewritten);
    } catch (error) {
      if (rewriteGate.current.isCurrent(request)) { setNotice(error instanceof Error ? error.message : "Resume rewrite is unavailable. Retry after confirmation."); setProviderRetryAction("rewrite"); }
    } finally {
      if (mounted.current && rewriteGate.current.isCurrent(request)) setRewriteLoading(false);
      if (rewriteAbort.current === controller) rewriteAbort.current = null;
    }
  }

  function requestProviderAction(action: ProviderAction) {
    setNotice("");
    const review = createProviderActionReview(action, { resumeText, draftText, jobDescription });
    if (!review) return;
    setProviderConfirmation({ action, token, review });
  }
  function retryProviderAction() { if (providerRetryAction) requestProviderAction(providerRetryAction); }
  function cancelProviderAction() {
    setProviderConfirmation(null);
  }
  function confirmProviderAction() {
    const pending = providerConfirmation;
    setProviderConfirmation(null);
    if (!pending || !token) return;
    if (pending.token !== token || !providerActionReviewMatches(pending.review, { resumeText, draftText, jobDescription })) {
      setNotice("Your account, resume, or job description changed while confirmation was open. Review it and confirm the request again.");
      return;
    }
    if (pending.action === "jd-analysis") void analyzeJobDescription();
    else if (pending.action === "resume-analysis") void optimizeResume();
    else void rewriteResume();
  }

  async function exportResume(format: "pdf" | "docx", onePage = false) {
    setNotice("");
    setExportingFormat(onePage ? "ats-pdf" : format);
    try {
      const { createResumeExport } = await import("./resumeDocumentExport.mjs");
      const blob = await createResumeExport(format, draftText, { onePage });
      const filename = onePage ? "resume-ats.pdf" : `resume.${format}`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setNotice(`Downloaded ${filename}. Your draft was exported on this device.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Resume export is unavailable");
    } finally {
      setExportingFormat("");
    }
  }

  async function buildStructuredResume() {
    if (atsBuilding) return;
    setAtsBuilding(true);
    try {
      const text = await prepareOnePageAtsResumeDraft(atsResume, async (candidate: string) => {
        const { createResumeExport } = await import("./resumeDocumentExport.mjs");
        await createResumeExport("pdf", candidate, { onePage: true });
      });
      onDraftTextChange(text);
      setNotice("ATS-friendly draft created. Review it below before exporting or sending it for analysis.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Complete the required resume fields and check that the draft fits one page.");
    } finally {
      setAtsBuilding(false);
    }
  }

  async function loadSavedAtsDraft() {
    if (!token || atsDraftBusy) return;
    atsDraftAbort.current?.abort();
    const controller = new AbortController();
    atsDraftAbort.current = controller;
    const tokenAtStart = token;
    setAtsDraftActivity({ action: "load", token: tokenAtStart });
    try {
      const payload = await readApiJson<{ draft: AtsResumeDraft | null }>(`${API_BASE}/api/resume/ats-draft`,
        { method: "GET", headers: { Authorization: `Bearer ${token}` }, signal: controller.signal },
        "Could not load the saved ATS resume", 15_000, onSessionRejected);
      if (atsDraftAbort.current !== controller || currentToken.current !== tokenAtStart) return;
      if (!payload.draft) {
        setNotice("No ATS resume draft has been saved to this account yet.");
        return;
      }
      const next = readSavedAtsResumeDraft(payload) as AtsResumeDraft;
      setAtsResume(next);
      setAtsBuilderOpen(true);
      setNotice("Loaded the ATS resume draft saved to this account.");
    } catch (error) {
      if (atsDraftAbort.current === controller && currentToken.current === tokenAtStart)
        setNotice(error instanceof Error ? error.message : "Could not load the saved ATS resume.");
    } finally {
      if (atsDraftAbort.current === controller) atsDraftAbort.current = null;
      if (mounted.current && currentToken.current === tokenAtStart) setAtsDraftActivity(null);
    }
  }

  async function saveAtsDraft() {
    if (!token || atsDraftBusy) return;
    atsDraftAbort.current?.abort();
    const controller = new AbortController();
    atsDraftAbort.current = controller;
    const tokenAtStart = token;
    setAtsDraftActivity({ action: "save", token: tokenAtStart });
    try {
      await readApiJson<{ draft: AtsResumeDraft; updatedAt: string }>(`${API_BASE}/api/resume/ats-draft`,
        { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ draft: atsResume }), signal: controller.signal },
        "Could not save the ATS resume", 15_000, onSessionRejected);
      if (atsDraftAbort.current === controller && currentToken.current === tokenAtStart)
        setNotice("Saved this ATS resume draft to your account. You can load it on another signed-in device.");
    } catch (error) {
      if (atsDraftAbort.current === controller && currentToken.current === tokenAtStart)
        setNotice(error instanceof Error ? error.message : "Could not save the ATS resume.");
    } finally {
      if (atsDraftAbort.current === controller) atsDraftAbort.current = null;
      if (mounted.current && currentToken.current === tokenAtStart) setAtsDraftActivity(null);
    }
  }

  return <div className="resume-studio">
    <div className="page-title"><div className="eyebrow">CAREER WORKSPACE</div><h1>Make your experience relevant.</h1><p>Compare your resume with a target role. Suggestions must stay grounded in what you actually did.</p></div>
    <div className="resume-form">
      <label className={`resume-upload ${styles.uploadZone} ${resumeDropActive ? styles.dropActive : ""}`}
        onDragEnter={event => { event.preventDefault(); if (token && !resumeParsing) setResumeDropActive(true); }}
        onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }}
        onDragLeave={event => { event.preventDefault(); setResumeDropActive(false); }}
        onDrop={dropResume}>
        Import a resume (PDF, DOCX, or TXT)<input type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={importResume} disabled={resumeParsing || !token}/>
        <small aria-live="polite">{resumeParsing ? "Extracting text… your current resume stays available until parsing succeeds." : !token ? "Sign in to parse a resume" : resumeDropActive ? "Drop one supported resume file to import it" : resumeFilename ? `Loaded ${resumeFilename} · Choose another file or drop one here` : "Choose a file or drop one here · Up to 5 MB · Text-based PDFs only"}</small>
      </label>
      <label>Resume source<textarea className="resume-input" value={resumeText} onChange={event => updateResumeText(event.target.value)} placeholder="Paste your resume text..." maxLength={30_000}/><small>{resumeText.length}/30000 characters. The original is used for grounded AI analysis.</small></label>
      <section className={styles.builder} aria-labelledby="ats-builder-title">
        <div className={styles.builderHeading}><div><span className="eyebrow">STRUCTURED BUILDER</span><h2 id="ats-builder-title">Build a single-page ATS resume</h2><p>Use a plain, linear layout with standard section headings. Draft fields stay on this device until you choose to save them to your signed-in account.</p></div><button type="button" className="button-secondary" aria-expanded={atsBuilderOpen} aria-controls="ats-builder-fields" onClick={() => setAtsBuilderOpen(open => !open)}>{atsBuilderOpen ? "Hide builder" : "Open builder"}</button></div>
        {atsBuilderOpen && <div id="ats-builder-fields" className={styles.builderFields}>
          <div className={styles.savedDraftActions}><button type="button" className="button-secondary" onClick={() => void loadSavedAtsDraft()} disabled={!token || Boolean(atsDraftBusy)}>{atsDraftBusy === "load" ? "Loading saved draft…" : "Load saved draft"}</button><button type="button" className="button-secondary" onClick={() => void saveAtsDraft()} disabled={!token || Boolean(atsDraftBusy)}>{atsDraftBusy === "save" ? "Saving to account…" : "Save draft to account"}</button><small>{token ? "Account save is explicit. Draft data is scoped to your signed-in account." : "Sign in to load or save an account draft."}</small></div>
          <label>Full name<input value={atsResume.fullName} maxLength={120} onChange={event => setAtsResume(current => ({ ...current, fullName: event.target.value }))} placeholder="Ada Lovelace"/></label>
          <label>Target headline<input value={atsResume.headline} maxLength={160} onChange={event => setAtsResume(current => ({ ...current, headline: event.target.value }))} placeholder="Software Engineer"/></label>
          <label>Contact details<input value={atsResume.contact} maxLength={240} onChange={event => setAtsResume(current => ({ ...current, contact: event.target.value }))} placeholder="email | phone | city | portfolio"/><small>Separate details with a vertical bar; omit anything you do not want to include.</small></label>
          <label>Professional summary<textarea value={atsResume.summary} maxLength={1500} onChange={event => setAtsResume(current => ({ ...current, summary: event.target.value }))} placeholder="A short summary grounded in your experience"/></label>
          <label>Skills<input value={atsResume.skills} maxLength={1200} onChange={event => setAtsResume(current => ({ ...current, skills: event.target.value }))} placeholder="Java, Spring Boot, SQL"/></label>
          <label>Experience<textarea value={atsResume.experience} maxLength={8000} onChange={event => setAtsResume(current => ({ ...current, experience: event.target.value }))} placeholder="One role per block: employer | title | dates, then your evidence-based achievements"/><small>Do not add claims that you cannot support.</small></label>
          <label>Education<textarea value={atsResume.education} maxLength={4000} onChange={event => setAtsResume(current => ({ ...current, education: event.target.value }))} placeholder="Institution | credential | dates"/></label>
          <label>Certifications<textarea value={atsResume.certifications} maxLength={2000} onChange={event => setAtsResume(current => ({ ...current, certifications: event.target.value }))} placeholder="Certification | issuer | year"/></label>
          <div className={styles.builderActions}><button type="button" className="button-primary" onClick={() => void buildStructuredResume()} disabled={atsBuilding}>{atsBuilding ? "Checking one-page fit…" : "Create editable ATS draft"}<ArrowRight size={15}/></button><span>The current editable draft is kept if the new content cannot fit on one page at a readable scale.</span></div>
        </div>}
      </section>
      <label className={styles.jdUpload}>Import a job description (PDF, DOCX, or TXT)<input type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={importJobDescription} disabled={jobDescriptionParsing || !token}/><small aria-live="polite">{jobDescriptionParsing ? "Extracting text… the current job description stays available until parsing succeeds." : !token ? "Sign in to parse a job description" : jobDescriptionFilename ? `Loaded ${jobDescriptionFilename} · Choose another file to replace it` : "Up to 5 MB · Text-based PDFs only · Import does not save or send text to AI"}</small></label>
      <label>Target job description<textarea className="resume-input" value={jobDescription} onChange={event => updateJobDescription(event.target.value)} placeholder="Paste or import the job description..." maxLength={20_000}/><small>{jobDescription.length}/20000 characters · Editable before analysis</small></label>
      <label className="resume-context-toggle"><input type="checkbox" checked={includeCareerContext} disabled={!token || !contextConsentReady || contextConsentBusy} onChange={event => handleConsentChange(event.target.checked)}/> I consent to sending my resume and job description to my active AI provider for analysis and interview personalization. Consent is versioned and can be revoked here. {contextConsentBusy && "Saving choice…"}</label>
      <div className="resume-actions"><button className="button-secondary" onClick={() => requestProviderAction("jd-analysis")} disabled={jobDescriptionParsing || jdLoading || !canAnalyzeWithContext || !jobDescription.trim()}>{jdLoading ? "Analyzing JD…" : "Analyze job description"}<ArrowRight size={15}/></button><button className="button-secondary" onClick={() => requestProviderAction("resume-analysis")} disabled={jobDescriptionParsing || resumeLoading || !canOptimizeCurrentResume}>{resumeLoading ? "Analyzing evidence…" : "Show match analysis"}<ArrowRight size={15}/></button><button className="button-primary" onClick={() => requestProviderAction("rewrite")} disabled={jobDescriptionParsing || rewriteLoading || !canOptimizeCurrentResume}>{rewriteLoading ? "Drafting rewrite…" : "Generate editable rewrite"}<ArrowRight size={15}/></button><button className="button-secondary" onClick={() => void exportResume("pdf")} disabled={!draftText.trim() || Boolean(exportingFormat)}>{exportingFormat === "pdf" ? "Preparing PDF…" : "Export draft PDF"}</button><button className="button-secondary" onClick={() => void exportResume("pdf", true)} disabled={!draftText.trim() || Boolean(exportingFormat)}>{exportingFormat === "ats-pdf" ? "Fitting one-page PDF…" : "Export one-page ATS PDF"}</button><button className="button-secondary" onClick={() => void exportResume("docx")} disabled={!draftText.trim() || Boolean(exportingFormat)}>{exportingFormat === "docx" ? "Preparing DOCX…" : "Export draft DOCX"}</button></div>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      {providerRetryAction && <button type="button" className="button-secondary" onClick={retryProviderAction}>Retry with provider (confirmation required)</button>}
    {providerConfirmation && <div className={styles.providerConfirmBackdrop} role="presentation"><section className={styles.providerConfirm} role="alertdialog" aria-modal="true" aria-labelledby="resume-provider-confirm-title" aria-describedby="resume-provider-confirm-copy"><h2 id="resume-provider-confirm-title">Confirm provider use</h2><p id="resume-provider-confirm-copy">This request sends the selected resume and job description to your active AI provider. Provider usage may be metered and could incur charges under your provider agreement. Your separate versioned career-context consent remains required. Cancel sends nothing.</p>{!providerConfirmationCurrent && <p role="alert">The account or text changed after this review. Close and review your current content before confirming again.</p>}<div><button type="button" className="button-secondary" onClick={cancelProviderAction}>Cancel</button><button type="button" className="button-primary" disabled={!token || !canAnalyzeWithContext || !providerConfirmationCurrent} onClick={confirmProviderAction}>Confirm and continue</button></div></section></div>}
    </div>
    {jdAnalysis && <section className="resume-result" aria-labelledby="jd-analysis-title"><span className="eyebrow">JOB DESCRIPTION ANALYSIS</span><h2 id="jd-analysis-title">Role requirements</h2>{jdAnalysis.structured ? <><p><strong>Role:</strong> {jdAnalysis.role} · <strong>Seniority:</strong> {jdAnalysis.seniority}</p>{([ ["Required skills", jdAnalysis.requiredSkills], ["Preferred skills", jdAnalysis.preferredSkills], ["Responsibilities", jdAnalysis.responsibilities], ["ATS keywords", jdAnalysis.atsKeywords], ["Uncertainties", jdAnalysis.uncertainties] ] as const).map(([title, items]) => <section key={title} aria-label={title}><h3>{title}</h3>{items.length ? <ul>{items.map((item, index) => <li key={`${title}-${index}`}>{item}</li>)}</ul> : <p>Not specified in the supplied job description.</p>}</section>)}</> : <pre>{jdAnalysis.analysis}</pre>}</section>}
    {resumeAnalysis && <section className="resume-result" aria-labelledby="resume-analysis-title"><span className="eyebrow">GROUNDED OPTIMIZATION NOTES</span><h2 id="resume-analysis-title">Resume and role comparison</h2>{resumeAnalysis.structured ? ([ ["Evidence-backed matches", resumeAnalysis.evidenceMatches], ["Gaps", resumeAnalysis.gaps], ["Uncertainties", resumeAnalysis.uncertainties], ["Supported rewrite suggestions", resumeAnalysis.rewriteSuggestions] ] as const).map(([title, items]) => <section key={title} aria-label={title}><h3>{title}</h3>{items.length ? <ul>{items.map((item, index) => <li key={`${title}-${index}`}>{item}</li>)}</ul> : <p>No supported items identified.</p>}</section>) : <pre>{resumeAnalysis.analysis}</pre>}<small>Review every suggestion against your source before applying it to the editable draft.</small></section>}
    {rewriteText && <section className={`resume-result ${styles.rewrite}`} aria-labelledby="resume-rewrite-title"><div><span className="eyebrow">AI-GENERATED EDITABLE DRAFT</span><h2 id="resume-rewrite-title">Review every claim before applying</h2><p>The active provider rewrote the source against the target job. The prompt forbids adding unsupported facts, but you are responsible for checking the output against your evidence.</p></div><textarea aria-label="AI-generated resume rewrite" value={rewriteText} maxLength={20_000} onChange={event => setRewriteText(event.target.value)}/><div className={styles.rewriteActions}><small>{rewriteText.length}/20000 characters</small><button type="button" className="button-primary" disabled={!rewriteText.trim()} onClick={() => { onDraftTextChange(rewriteText); setNotice("Reviewed rewrite copied to the editable draft. Check every fact before exporting."); }}>Use this rewrite in my draft</button></div></section>}
    <section className={`resume-result ${styles.comparison}`} aria-label="Resume source and editable draft comparison">
      <div><span className="eyebrow">SOURCE RESUME</span><p className={styles.helperText}>Original evidence used for grounded analysis. Edit it above; source changes reset the working draft.</p><pre className={styles.sourcePreview} aria-label="Original resume comparison">{resumeText || "Paste or import a resume to compare it with your editable draft."}</pre></div>
      <div><span className="eyebrow">EDITABLE RESUME DRAFT</span><p className={styles.helperText}>Apply only suggestions supported by the source. PDF and DOCX exports use this draft.</p><textarea className="resume-input" aria-label="Editable resume draft" value={draftText} onChange={event => onDraftTextChange(event.target.value)} maxLength={30_000}/><small>{draftText.length}/30000 characters</small></div>
    </section>
    <p className="resume-provider-note">Resume and job description content is sent only after consent, to the active AI provider for the requested analysis or interview. InterviewOS does not save the raw documents.</p>
  </div>;
}
