"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import "./interview-room.css";
import { Activity, ArrowDownRight, ArrowRight, AudioLines, Bell, BookOpenCheck, BriefcaseBusiness, CalendarDays, Check, ChevronDown, CircleHelp, Code2, Command, Database, FileText, KeyRound, LayoutDashboard, MoreHorizontal, Play, Search, Settings2, ShieldCheck, Sparkles, Target, Timer, Users, Video, Waves, X } from "lucide-react";
import { AnimatePresence, LazyMotion, m } from "framer-motion";
import { canLoadCareerContextConsent } from "./resumeStudioModel.mjs";
import InterviewFullscreenControl from "./InterviewFullscreenControl";
import InterviewConfigFields from "./InterviewConfigFields";
import { normalizeInterviewConfiguration } from "./interviewConfiguration.mjs";
import { createInsightAnalysisGate, createInsightEligibilityKey, findEligibleInsightSessions, INSIGHT_ANALYSIS_TIMEOUT_MS, insightAccountView, readInterviewEvaluation } from "./aiInsightsModel.mjs";
import { moveSearchActiveIndex, normalizeSearchActiveIndex, restoreWorkspaceTriggerFocus, searchWorkspace, summarizePracticeStreak } from "./workspaceUtilityModel.mjs";
import { createHistoryPaginationGate, createHistoryTranscriptGate, filterHistorySessions, historyAccountView, historyPageUrl, historyTranscriptStatus, mergeHistorySessions, readHistoryPage, readHistoryTranscript } from "./historyTranscriptModel.mjs";
import historyStyles from "./HistoryStudio.module.css";
import { SESSION_REJECTED_MESSAGE } from "./authSession.mjs";
import { buildProfilePreferenceUpdate, mergeAccountInterviewPreference, readDefaultInterviewLanguage, PROFILE_PREFERENCE_TIMEOUT_MS } from "./profileSettingsModel.mjs";
import { createInterviewStartRequestGate, requireCreatedInterviewSessionId } from "./interviewStartLifecycle.mjs";
import { requireInterviewRoomResponse } from "./interviewRoomLifecycle.mjs";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { isAiConfiguredForToken, readAuthenticatedAiConfigured } from "./accountAiStatus.mjs";

function ModuleLoading() { return <div className="empty-feature" role="status">Loading workspace…</div>; }
const loadMotionFeatures = () => import("./motionFeatures").then((module) => module.default);
const InterviewDeviceSetup = dynamic(() => import("./InterviewDeviceSetup"), { loading: ModuleLoading });
const InterviewVoiceControls = dynamic(() => import("./InterviewVoiceControls"), { loading: ModuleLoading });
const LiveKitVoiceSession = dynamic(() => import("./LiveKitVoiceSession"), { loading: ModuleLoading });
const ResumeStudio = dynamic(() => import("./ResumeStudio"), { loading: ModuleLoading });
const AnalyticsStudio = dynamic(() => import("./AnalyticsStudio"), { loading: ModuleLoading });
const LearningPathStudio = dynamic(() => import("./LearningPathStudio"), { loading: ModuleLoading });
const AiProviderSettings = dynamic(() => import("./AiProviderSettings"), { loading: ModuleLoading });
const AdminMonitoring = dynamic(() => import("./AdminMonitoring"), { loading: ModuleLoading });
const SkillStudio = dynamic(() => import("./SkillStudio"), { loading: ModuleLoading });
const DesignWorkshop = dynamic(() => import("./DesignWorkshop"), { loading: ModuleLoading });
const CodingStudio = dynamic(() => import("./CodingStudio"), { loading: ModuleLoading });
const PrivacyStudio = dynamic(() => import("./PrivacyStudio"), { loading: ModuleLoading });
const NotificationStudio = dynamic(() => import("./NotificationStudio"), { loading: ModuleLoading });
const KnowledgeStudio = dynamic(() => import("./KnowledgeStudio"), { loading: ModuleLoading });
const AccountSettingsStudio = dynamic(() => import("./AccountSettingsStudio"), { loading: ModuleLoading });
const SqlPlayground = dynamic(() => import("./SqlPlayground"), { loading: ModuleLoading });

const modes = ["DSA & Coding", "High-Level Design", "Low-Level Design", "Technical Interview", "Java Interview", "Spring Boot", "Backend Engineering", "Frontend Engineering", "Full Stack", "Microservices", "Distributed Systems", "Cloud Engineering", "DevOps", "Kubernetes", "AWS", "SQL & Databases", "AI & Machine Learning", "Generative AI", "Agentic AI & RAG", "Hiring Manager", "HR Interview", "Behavioral Interview", "Resume-Based", "Job Description-Based", "Company-Specific", "Project Deep Dive", "Debugging", "Code Review", "Aptitude & Logic", "Full Interview Loop"];
const cards = [{ icon: Code2, title: "Coding & DSA", sub: "Algorithms, data structures, problem solving", tone: "violet", tag: "MOST POPULAR" }, { icon: LayoutDashboard, title: "System Design", sub: "HLD, LLD, architecture & trade-offs", tone: "blue", tag: "ADVANCED" }, { icon: Users, title: "Behavioral", sub: "Leadership, culture fit, STAR stories", tone: "orange", tag: "ALL LEVELS" }, { icon: BriefcaseBusiness, title: "Role-specific", sub: "Tailored to your target job description", tone: "green", tag: "PERSONALIZED" }];
type Page = "Overview" | "Analytics" | "Interviews" | "Resume Studio" | "AI Insights" | "Learning Path" | "History" | "Notifications" | "Privacy & Data" | "Account Settings" | "AI Providers & API Keys" | "Platform Monitoring" | "AI Skills" | "Design Workshop" | "Coding Studio" | "SQL Playground" | "Knowledge Coach";
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type SavedSession = { id: string; mode: string; role: string; status: string; created_at: string; ended_at?: string | null; duration_seconds?: number | null; evaluation_score?: number | null };
type SessionTurn = { id: string; index: number; speaker: string; content: string; created_at: string };

async function readApiJson<T extends object>(response: Response, fallback: string): Promise<T> {
  let body: unknown = null;
  try { body = await response.json(); } catch { /* Empty errors are handled below with their HTTP status. */ }
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body && typeof body.detail === "string" ? body.detail : null;
    const message = body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : null;
    throw new Error(detail ?? message ?? `${fallback} (HTTP ${response.status})`);
  }
  if (!body || typeof body !== "object") throw new Error(`${fallback}: the server returned an invalid response.`);
  return body as T;
}

function Orb() { return <div className="orb-wrap" aria-label="Animated AI assistant"><div className="orb-halo"/><div className="orb-core"><Sparkles size={29}/></div><span className="orb-dot dot-a"/><span className="orb-dot dot-b"/><span className="orb-dot dot-c"/></div> }
function defaultLanguageForUser(userId: unknown) { try { return typeof userId === "string" ? readDefaultInterviewLanguage(window.localStorage, userId) : "English"; } catch { return "English"; } }
async function loadAccountDefaultLanguage(accessToken: string, userId: unknown, signal: AbortSignal | undefined, onSessionRejected: () => void) {
  try {
    const value = await requestAuthenticatedJson(fetch, `${API_BASE}/api/profile/preferences`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
      ...(signal ? { signal } : {}),
    }, onSessionRejected, PROFILE_PREFERENCE_TIMEOUT_MS);
    const preference = mergeAccountInterviewPreference(value, defaultLanguageForUser(userId));
    if (preference.needsMigration) {
      const migrated = await requestAuthenticatedJson(fetch, `${API_BASE}/api/profile/preferences`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
        body: JSON.stringify(buildProfilePreferenceUpdate(preference.defaultInterviewLanguage)),
        ...(signal ? { signal } : {}),
      }, onSessionRejected, PROFILE_PREFERENCE_TIMEOUT_MS);
      return mergeAccountInterviewPreference(migrated, preference.defaultInterviewLanguage).defaultInterviewLanguage;
    }
    return preference.defaultInterviewLanguage;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (signal?.aborted || message === SESSION_REJECTED_MESSAGE || message === "Request was cancelled.") throw error;
    if (error instanceof TypeError || /timed out|\(404\)|\(503\)/i.test(message)) return defaultLanguageForUser(userId);
    throw error;
  }
}

export default function Home() {
  const [token, setToken] = useState(""); const [authReady, setAuthReady] = useState(false); const [authMode, setAuthMode] = useState<"login"|"register">("login"); const [authEmail, setAuthEmail] = useState(""); const [authPassword, setAuthPassword] = useState(""); const [authBusy, setAuthBusy] = useState(false);
  const [page, setPage] = useState<Page>("Overview"); const [dialog, setDialog] = useState(false); const [mode, setMode] = useState(modes[0]); const [search, setSearch] = useState(""); const [started, setStarted] = useState(false); const [answer, setAnswer] = useState(""); const [round, setRound] = useState(1); const [notice, setNotice] = useState(""); const [navOpen, setNavOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false); const [quickSearchQuery, setQuickSearchQuery] = useState(""); const [quickSearchActiveIndex, setQuickSearchActiveIndex] = useState(0); const quickSearchInputRef = useRef<HTMLInputElement>(null); const quickSearchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [apiModes, setApiModes] = useState<string[]>([]); const [apiHealth, setApiHealth] = useState("checking"); const [aiProviderStatus, setAiProviderStatus] = useState({ ownerToken: "", configured: false }); const aiConfigured = isAiConfiguredForToken(token, aiProviderStatus.ownerToken, aiProviderStatus.configured); const [sending, setSending] = useState(false);
  const [authRole, setAuthRole] = useState("");
  const [aiReply, setAiReply] = useState("");
  const [voiceState, setVoiceState] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [interviewLanguage, setInterviewLanguage] = useState("English");
  const [defaultInterviewLanguage, setDefaultInterviewLanguage] = useState("English");
  const [interviewRole, setInterviewRole] = useState("Backend Engineer");
  const [interviewExperience, setInterviewExperience] = useState("Mid-level");
  const [interviewDifficulty, setInterviewDifficulty] = useState("Intermediate");
  const [languageChangePending, setLanguageChangePending] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const candidateVideoRef = useRef<HTMLVideoElement>(null);
  const interviewRoomRef = useRef<HTMLElement | null>(null);
  const [sessionId, setSessionId] = useState("");
  const sessionStartGate = useRef(createInterviewStartRequestGate());
  const sessionStartRequest = useRef<{ id: number; page: Page; token: string } | null>(null);
  const pageRef = useRef(page);
  const tokenRef = useRef(token);
  const sessionRejectedHandlerRef = useRef<(message: string) => void>(() => undefined);
  const [savedSessions, setSavedSessions] = useState<SavedSession[]>([]);
  const [practiceClock, setPracticeClock] = useState<Date | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<SavedSession | null>(null); const [historyTurns, setHistoryTurns] = useState<SessionTurn[]>([]); const [historyLoading, setHistoryLoading] = useState(false); const [historyError, setHistoryError] = useState("");
  const [historyCursor, setHistoryCursor] = useState<{ id: string; createdAt: string } | null>(null); const [historyHasMore, setHistoryHasMore] = useState(false); const [historyPageBusy, setHistoryPageBusy] = useState(false); const [historyPageError, setHistoryPageError] = useState("");
  const [historyOwnerToken, setHistoryOwnerToken] = useState(""); const [historyPageLoadingToken, setHistoryPageLoadingToken] = useState(""); const [historyPageErrorToken, setHistoryPageErrorToken] = useState(""); const [historyTranscriptLoadingToken, setHistoryTranscriptLoadingToken] = useState(""); const [historyTranscriptErrorToken, setHistoryTranscriptErrorToken] = useState("");
  const [historySelectedToken, setHistorySelectedToken] = useState(""); const [historyTurnsToken, setHistoryTurnsToken] = useState("");
  const [historyQuery, setHistoryQuery] = useState(""); const [historyStatusFilter, setHistoryStatusFilter] = useState("all");
  const historyRequestGate = useRef(createHistoryTranscriptGate()); const historyRequestAbort = useRef<AbortController | null>(null);
  const historyPageGate = useRef(createHistoryPaginationGate()); const historyPageAbort = useRef<AbortController | null>(null);
  const [resumeText, setResumeText] = useState(""); const [resumeDraftText, setResumeDraftText] = useState(""); const [jobDescription, setJobDescription] = useState(""); const [includeCareerContext, setIncludeCareerContext] = useState(false);
  const [contextConsentReady, setContextConsentReady] = useState(false); const [contextConsentBusy, setContextConsentBusy] = useState(false);
  const [insight, setInsight] = useState(""); const [insightEvaluation, setInsightEvaluation] = useState<{ overallScore: number; dimensions: Array<{ name: string; score: number; evidence: string; feedback: string }>; cached: boolean } | null>(null); const [insightLoading, setInsightLoading] = useState(false); const [insightSessionId, setInsightSessionId] = useState(""); const [insightResultSessionId, setInsightResultSessionId] = useState(""); const [insightError, setInsightError] = useState(""); const [insightConfirmOpen, setInsightConfirmOpen] = useState(false); const [insightLoadingToken, setInsightLoadingToken] = useState(""); const [insightErrorToken, setInsightErrorToken] = useState(""); const [insightResultToken, setInsightResultToken] = useState(""); const [insightConfirmToken, setInsightConfirmToken] = useState("");
  const insightAnalysisGate = useRef(createInsightAnalysisGate()); const insightAnalysisAbort = useRef<AbortController | null>(null);
  const [insightEligibilityResult, setInsightEligibilityResult] = useState<{ key: string; checked: boolean; eligibleIds: string[]; completedCount: number; failedCount: number }>({ key: "", checked: false, eligibleIds: [], completedCount: 0, failedCount: 0 });
  const [insightEligibilityRetry, setInsightEligibilityRetry] = useState(0);
  const loadInitialHistoryRef = useRef<(accessToken: string) => Promise<void>>(async () => undefined);
  const insightEligibilityKey = createInsightEligibilityKey(token, savedSessions, insightEligibilityRetry);
  const insightEligibility = insightEligibilityResult.key === insightEligibilityKey
    ? insightEligibilityResult
    : { key: insightEligibilityKey, checked: false, eligibleIds: [], completedCount: 0, failedCount: 0 };
  const selectedInsightSessionId = insightEligibility.eligibleIds.includes(insightSessionId) ? insightSessionId : insightEligibility.eligibleIds[0] ?? "";
  const selectedInsightHasSavedEvaluation = savedSessions.some((session) => session.id === selectedInsightSessionId
    && Number.isSafeInteger(session.evaluation_score) && Number(session.evaluation_score) >= 0 && Number(session.evaluation_score) <= 100);
  const insightHasTranscript = Boolean(selectedInsightSessionId && insightEligibility.eligibleIds.includes(selectedInsightSessionId));
  const insightTranscriptLoading = Boolean(token && !insightEligibility.checked);
  const accountInsight = insightAccountView({ token, selectedSessionId: selectedInsightSessionId, loading: insightLoading, loadingToken: insightLoadingToken, error: insightError, errorToken: insightErrorToken, result: insight, resultToken: insightResultToken, resultSessionId: insightResultSessionId, evaluation: insightEvaluation, confirmOpen: insightConfirmOpen, confirmToken: insightConfirmToken });
  const quickSearchPages = useMemo<Page[]>(() => ["Overview", "Analytics", "Interviews", "Resume Studio", "AI Insights", "Learning Path", "History", "Notifications", "Privacy & Data", "Account Settings", "AI Providers & API Keys", "AI Skills", "Design Workshop", "Coding Studio", "SQL Playground", "Knowledge Coach", ...(authRole === "ADMIN" ? ["Platform Monitoring" as const] : [])], [authRole]);
  const quickSearchResults = useMemo(() => searchWorkspace(quickSearchQuery, quickSearchPages, apiModes.length ? apiModes : modes), [quickSearchQuery, quickSearchPages, apiModes]);
  const activeQuickSearchIndex = normalizeSearchActiveIndex(quickSearchActiveIndex, quickSearchResults.length);
  const accountHistory = historyAccountView({ token, ownerToken: historyOwnerToken, selectedToken: historySelectedToken, turnsToken: historyTurnsToken, sessions: savedSessions, selected: selectedHistory, turns: historyTurns, cursor: historyCursor, hasMore: historyHasMore, pageLoading: historyPageBusy, pageLoadingToken: historyPageLoadingToken, pageError: historyPageError, pageErrorToken: historyPageErrorToken, transcriptLoading: historyLoading, transcriptLoadingToken: historyTranscriptLoadingToken, transcriptError: historyError, transcriptErrorToken: historyTranscriptErrorToken });
  const visibleHistorySessions = useMemo(() => filterHistorySessions(accountHistory.sessions, { query: historyQuery, status: historyStatusFilter }), [accountHistory.sessions, historyQuery, historyStatusFilter]);
  const practiceStreak = useMemo(() => summarizePracticeStreak(savedSessions, practiceClock), [savedSessions, practiceClock]);
  const transcriptStatus = historyTranscriptStatus({ selected: Boolean(accountHistory.selected), loading: accountHistory.transcriptLoading, error: accountHistory.transcriptError, turns: accountHistory.turns });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (document.activeElement instanceof HTMLButtonElement) quickSearchTriggerRef.current = document.activeElement;
        setQuickSearchActiveIndex(0);
        setQuickSearchOpen(true);
      } else if (event.key === "Escape") {
        if (quickSearchOpen) closeQuickSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quickSearchOpen]);
  useEffect(() => { if (quickSearchOpen) quickSearchInputRef.current?.focus(); }, [quickSearchOpen]);
  useEffect(() => {
    const updateClock = () => setPracticeClock(new Date());
    updateClock();
    const timer = window.setInterval(updateClock, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    const gate = insightAnalysisGate.current;
    const abort = insightAnalysisAbort;
    return () => { gate.invalidate(); abort.current?.abort(); abort.current = null; };
  }, [token]);
  useEffect(() => {
    const gate = historyPageGate.current;
    const abort = historyPageAbort;
    return () => { gate.invalidate(); abort.current?.abort(); abort.current = null; };
  }, [token]);
  useEffect(() => {
    const gate = historyRequestGate.current;
    const abort = historyRequestAbort;
    return () => { gate.invalidate(); abort.current?.abort(); abort.current = null; };
  }, [token]);
  useEffect(() => {
    let cancelled = false;
    const preferenceController = new AbortController();
    const initialize = async () => {
      const savedToken = window.localStorage.getItem("interviewos-token") ?? "";
      if (savedToken) setToken(savedToken);
      try {
        const [modesResponse, healthResponse] = await Promise.all([fetch(`${API_BASE}/api/modes`), fetch(`${API_BASE}/api/health`)]);
        if (!modesResponse.ok || !healthResponse.ok) throw new Error("API unavailable");
        const availableModes = await modesResponse.json();
        if (cancelled) return;
        setApiModes(availableModes);
        if (savedToken) {
          await loadInitialHistoryRef.current(savedToken);
          const [profileResponse, aiStatusResponse] = await Promise.all([
            fetch(`${API_BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${savedToken}` } }),
            fetch(`${API_BASE}/api/ai/status`, { headers: { Authorization: `Bearer ${savedToken}`, Accept: "application/json" }, credentials: "omit", cache: "no-store" }),
          ]);
          if (profileResponse.ok) {
            const profile = await profileResponse.json();
            if (cancelled) return;
            setAuthEmail(profile.email);
            setAuthRole(String(profile.role ?? "").toUpperCase());
            let language = defaultLanguageForUser(profile.id);
            try {
              language = await loadAccountDefaultLanguage(savedToken, profile.id, preferenceController.signal, () => {
                if (!cancelled && window.localStorage.getItem("interviewos-token") === savedToken) {
                  sessionRejectedHandlerRef.current(SESSION_REJECTED_MESSAGE);
                }
              });
            } catch (error) {
              if (preferenceController.signal.aborted || (error instanceof Error && error.message === SESSION_REJECTED_MESSAGE)) return;
              setNotice(error instanceof Error ? `Signed in, but the saved interview language could not be loaded: ${error.message}` : "Signed in, but the saved interview language could not be loaded.");
            }
            if (cancelled || window.localStorage.getItem("interviewos-token") !== savedToken) return;
            setDefaultInterviewLanguage(language);
            setInterviewLanguage((current) => current === "English" ? language : current);
          } else {
            window.localStorage.removeItem("interviewos-token");
            setToken("");
            setAuthRole("");
            setDefaultInterviewLanguage("English");
            setInterviewLanguage("English");
          }
          if (aiStatusResponse.ok && !cancelled) {
            const status = await aiStatusResponse.json();
            const configured = readAuthenticatedAiConfigured(savedToken, window.localStorage.getItem("interviewos-token") ?? "", status);
            if (!cancelled && configured !== null) setAiProviderStatus({ ownerToken: savedToken, configured });
          } else if (!cancelled && window.localStorage.getItem("interviewos-token") === savedToken) {
            setAiProviderStatus({ ownerToken: savedToken, configured: false });
          }
        } else {
          window.localStorage.removeItem("interviewos-token");
          setToken("");
        }
        if (!cancelled) setApiHealth("connected");
      } catch {
        if (!cancelled) setApiHealth("offline");
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    };
    void initialize();
    return () => { cancelled = true; preferenceController.abort(); };
  }, []);
  useEffect(() => {
    if (apiHealth !== "offline" || !API_BASE) return;
    let cancelled = false;
    const reconnect = async () => {
      try {
        const [modesResponse, healthResponse] = await Promise.all([fetch(`${API_BASE}/api/modes`), fetch(`${API_BASE}/api/health`)]);
        if (!modesResponse.ok || !healthResponse.ok) return;
        const availableModes = await modesResponse.json();
        if (cancelled) return;
        setApiModes(availableModes);
        if (token) {
          const statusResponse = await fetch(`${API_BASE}/api/ai/status`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, credentials: "omit", cache: "no-store" });
          if (!cancelled && statusResponse.ok) {
            const status = await statusResponse.json();
            const configured = readAuthenticatedAiConfigured(token, window.localStorage.getItem("interviewos-token") ?? "", status);
            if (!cancelled && configured !== null) setAiProviderStatus({ ownerToken: token, configured });
          }
        }
        setApiHealth("connected");
      } catch { /* A scheduled retry keeps the UI usable while a free backend wakes up. */ }
    };
    const retry = window.setInterval(() => { void reconnect(); }, 8000);
    return () => { cancelled = true; window.clearInterval(retry); };
  }, [apiHealth, token]);
  useEffect(() => {
    if (!canLoadCareerContextConsent({ token, authRole })) return;
    let cancelled = false;
    const loadConsent = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/privacy/context-consent`, { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error("Could not load your resume and job description sharing consent.");
        const consent = await response.json() as { granted?: boolean };
        if (!cancelled) { setIncludeCareerContext(Boolean(consent.granted)); setContextConsentReady(true); }
      } catch (error) {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load your consent settings.");
      }
    };
    void loadConsent();
    return () => { cancelled = true; };
  }, [token, authRole]);
  useEffect(() => {
    const controller = new AbortController();
    if (!token) return () => controller.abort();
    void findEligibleInsightSessions({ sessions: savedSessions, apiBase: API_BASE, token, signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setInsightEligibilityResult({ ...result, key: insightEligibilityKey, checked: true }); });
    return () => controller.abort();
  }, [token, savedSessions, insightEligibilityRetry, insightEligibilityKey]);
  const authHeaders = (): Record<string, string> => token ? { Authorization: `Bearer ${token}` } : {};
  useLayoutEffect(() => {
    pageRef.current = page;
    tokenRef.current = token;
    const pending = sessionStartRequest.current;
    if (pending && (pending.page !== page || pending.token !== token)) {
      sessionStartGate.current.invalidate(pending.id);
    }
  }, [page, token]);
  async function loadInitialHistory(accessToken: string) {
    const request = historyPageGate.current.begin(accessToken);
    historyPageAbort.current?.abort();
    const controller = new AbortController();
    historyPageAbort.current = controller;
    setHistoryPageLoadingToken(accessToken); setHistoryPageErrorToken(accessToken);
    setHistoryPageBusy(true); setHistoryPageError("");
    try {
      const payload = await requestAuthenticatedJson(fetch, historyPageUrl(API_BASE), { headers: { Authorization: `Bearer ${accessToken}` }, signal: controller.signal }, sessionRejectedFor(accessToken), 12_000) as { items: SavedSession[]; hasMore: boolean; nextCursor: { id: string; createdAt: string } | null };
      const result = readHistoryPage(payload);
      if (!historyPageGate.current.isCurrent(request, accessToken)) return;
      setSavedSessions(result.items as SavedSession[]); setHistoryCursor(result.nextCursor); setHistoryHasMore(result.hasMore); setHistoryOwnerToken(accessToken);
    } catch (error) {
      if (!controller.signal.aborted && historyPageGate.current.isCurrent(request, accessToken)) { setHistoryPageError(error instanceof Error ? error.message : "Could not load interview history."); setHistoryPageErrorToken(accessToken); }
    } finally {
      if (historyPageGate.current.isCurrent(request, accessToken)) setHistoryPageBusy(false);
    }
  }
  loadInitialHistoryRef.current = loadInitialHistory;
  async function loadMoreHistory() {
    if (!token || !historyHasMore || historyPageBusy || !historyCursor) return;
    const accessToken = token;
    const request = historyPageGate.current.begin(accessToken);
    historyPageAbort.current?.abort();
    const controller = new AbortController();
    historyPageAbort.current = controller;
    setHistoryPageLoadingToken(accessToken); setHistoryPageErrorToken(accessToken);
    setHistoryPageBusy(true); setHistoryPageError("");
    try {
      const payload = await requestAuthenticatedJson(fetch, historyPageUrl(API_BASE, historyCursor), { headers: { Authorization: `Bearer ${accessToken}` }, signal: controller.signal }, sessionRejectedFor(accessToken), 12_000) as { items: SavedSession[]; hasMore: boolean; nextCursor: { id: string; createdAt: string } | null };
      const result = readHistoryPage(payload);
      if (!historyPageGate.current.isCurrent(request, accessToken)) return;
      setSavedSessions((current) => mergeHistorySessions(current, result.items) as SavedSession[]); setHistoryOwnerToken(accessToken);
      setHistoryCursor(result.nextCursor); setHistoryHasMore(result.hasMore);
    } catch (error) {
      if (!controller.signal.aborted && historyPageGate.current.isCurrent(request, accessToken)) { setHistoryPageError(error instanceof Error ? error.message : "Could not load more history."); setHistoryPageErrorToken(accessToken); }
    } finally {
      if (historyPageGate.current.isCurrent(request, accessToken)) setHistoryPageBusy(false);
    }
  }
  async function authenticate(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setAuthBusy(true); setNotice(""); try { const response = await fetch(`${API_BASE}/api/auth/${authMode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: authEmail, password: authPassword }) }); const payload = await readApiJson<{accessToken:string;user:{email:string;role?:string}}>(response, "Could not authenticate"); window.localStorage.setItem("interviewos-token", payload.accessToken); setToken(payload.accessToken); setAuthEmail(payload.user.email); setAuthRole(String(payload.user.role ?? "").toUpperCase()); const [aiStatus, profileResponse] = await Promise.all([fetch(`${API_BASE}/api/ai/status`, { headers: { Authorization: `Bearer ${payload.accessToken}`, Accept: "application/json" }, credentials: "omit", cache: "no-store" }), fetch(`${API_BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${payload.accessToken}` } })]); await loadInitialHistory(payload.accessToken); if (profileResponse.ok) { const profile = await profileResponse.json(); let language = defaultLanguageForUser(profile.id); try { language = await loadAccountDefaultLanguage(payload.accessToken, profile.id, undefined, sessionRejectedFor(payload.accessToken)); } catch (error) { if (error instanceof Error && error.message === SESSION_REJECTED_MESSAGE) return; setNotice(error instanceof Error ? `Signed in, but the saved interview language could not be loaded: ${error.message}` : "Signed in, but the saved interview language could not be loaded."); } if (window.localStorage.getItem("interviewos-token") === payload.accessToken) { setDefaultInterviewLanguage(language); setInterviewLanguage(language); } } if (window.localStorage.getItem("interviewos-token") === payload.accessToken) { if (aiStatus.ok) { const status = await aiStatus.json(); const configured = readAuthenticatedAiConfigured(payload.accessToken, window.localStorage.getItem("interviewos-token") ?? "", status); if (configured !== null) setAiProviderStatus({ ownerToken: payload.accessToken, configured }); } else setAiProviderStatus({ ownerToken: payload.accessToken, configured: false }); } } catch (error) { setNotice(error instanceof Error ? error.message : "Could not authenticate"); } finally { setAuthBusy(false); } }
  async function updateContextConsent(accepted: boolean) { if (!token || !contextConsentReady || contextConsentBusy) return; setContextConsentBusy(true); setNotice(""); if (!accepted) setIncludeCareerContext(false); try { const response = await fetch(`${API_BASE}/api/privacy/context-consent`, { method: accepted ? "POST" : "DELETE", headers: accepted ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` } : { Authorization: `Bearer ${token}` }, ...(accepted ? { body: JSON.stringify({ consentVersion: "resume-jd-context-v1" }) } : {}) }); const consent = await readApiJson<{granted:boolean}>(response, "Could not save your consent choice"); setIncludeCareerContext(Boolean(consent.granted)); setNotice(accepted ? "Consent recorded. Your resume and job description can be shared with your active AI provider for the selected analysis or interview." : "Consent revoked. Resume and job description context will no longer be sent to AI."); } catch (error) { if (accepted) setIncludeCareerContext(false); setNotice(error instanceof Error ? error.message : "Could not save your consent choice."); } finally { setContextConsentBusy(false); } }
  const logout = useCallback(() => { insightAnalysisGate.current.invalidate(); insightAnalysisAbort.current?.abort(); insightAnalysisAbort.current = null; setInsight(""); setInsightEvaluation(null); setInsightError(""); setInsightConfirmOpen(false); setInsightResultSessionId(""); setInsightLoading(false); historyRequestGate.current.invalidate(); historyRequestAbort.current?.abort(); historyRequestAbort.current = null; setSelectedHistory(null); setHistoryTurns([]); setHistoryLoading(false); setHistoryError(""); historyPageGate.current.invalidate(); historyPageAbort.current?.abort(); historyPageAbort.current = null; setHistoryCursor(null); setHistoryHasMore(false); setHistoryPageBusy(false); setHistoryPageError(""); setHistoryOwnerToken(""); setHistorySelectedToken(""); setHistoryTurnsToken(""); setAiProviderStatus({ ownerToken: "", configured: false }); window.localStorage.removeItem("interviewos-token"); setToken(""); setAuthRole(""); setDefaultInterviewLanguage("English"); setInterviewLanguage("English"); setSavedSessions([]); setStarted(false); setNotice(""); setAiReply(""); setResumeText(""); setResumeDraftText(""); setJobDescription(""); setIncludeCareerContext(false); setContextConsentReady(false); }, []);
  const handleSessionRejected = useCallback((message: string) => { logout(); setNotice(message || SESSION_REJECTED_MESSAGE); }, [logout]);
  sessionRejectedHandlerRef.current = handleSessionRejected;
  const sessionRejectedFor = (requestToken: string) => () => {
    if (!tokenRef.current || tokenRef.current === requestToken) handleSessionRejected(SESSION_REJECTED_MESSAGE);
  };
  const visibleModes = useMemo(() => (apiModes.length ? apiModes : modes).filter((item) => item.toLowerCase().includes(search.toLowerCase())), [apiModes, search]);
  function openInterviewSetup(selected = mode) { setMode(selected); setDialog(true); setNotice(""); }
  async function requestOpeningQuestion(id: string, selected = mode, language = interviewLanguage, signal?: AbortSignal) {
    const config = normalizeInterviewConfiguration({ role: interviewRole, experience: interviewExperience, difficulty: interviewDifficulty });
    setVoiceState("thinking");
    try {
      const requestToken = token;
      const firstQuestionPayload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/interview/start`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ sessionId: id, mode: selected, ...config, language, ...(includeCareerContext ? { resumeContext: resumeText, jobDescription } : {}) }), ...(signal ? { signal } : {}) }, sessionRejectedFor(requestToken), 75_000);
      if (signal?.aborted) return;
      const firstQuestion = requireInterviewRoomResponse(firstQuestionPayload, "opening");
      setNotice(firstQuestion); setAiReply(firstQuestion);
    } finally {
      if (!signal?.aborted) setVoiceState("idle");
    }
  }
  async function retryOpeningQuestion() {
    if (!sessionId || !aiConfigured || sending) return;
    setSending(true); setNotice("");
    try { await requestOpeningQuestion(sessionId); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Could not start AI interview. Retry the opening question."); }
    finally { setSending(false); }
  }
  async function begin(selected = mode) {
    if (sessionStartRequest.current) return;
    let config: ReturnType<typeof normalizeInterviewConfiguration>;
    try {
      config = normalizeInterviewConfiguration({ role: interviewRole, experience: interviewExperience, difficulty: interviewDifficulty });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Check the interview configuration.");
      return;
    }
    const request = sessionStartGate.current.begin({ page: pageRef.current, token: tokenRef.current });
    sessionStartRequest.current = { id: request.id, page: pageRef.current, token: tokenRef.current };
    let sessionCreated = false;
    setInterviewRole(config.role);
    setMode(selected);
    setInterviewLanguage(defaultInterviewLanguage);
    setStarted(false);
    setRound(1);
    setAnswer("");
    setNotice("");
    setAiReply("");
    setSessionId("");
    setSending(true);
    try {
      const requestToken = request.context.token ?? "";
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ mode: selected, role: config.role, difficulty: config.difficulty, language: defaultInterviewLanguage }),
        signal: request.signal,
      }, sessionRejectedFor(requestToken), 30_000) as { id: string; mode: string; role: string; status: string };
      const createdSessionId = requireCreatedInterviewSessionId(payload);
      if (!sessionStartGate.current.isCurrent(request.id)
        || pageRef.current !== request.context.page || tokenRef.current !== request.context.token) return;
      sessionCreated = true;
      setSessionId(createdSessionId);
      setSavedSessions((items) => [{ ...payload, id: createdSessionId, created_at: new Date().toISOString() }, ...items]);
      setDialog(false);
      setStarted(true);
      if (aiConfigured) {
        try {
          await requestOpeningQuestion(createdSessionId, selected, defaultInterviewLanguage, request.signal);
        } catch (error) {
          if (sessionStartGate.current.isCurrent(request.id) && !request.signal.aborted) {
            setNotice(error instanceof Error ? error.message : "Could not start the AI interview. Retry the opening question.");
          }
        }
      }
    } catch (error) {
      if (!sessionStartGate.current.isCurrent(request.id)) return;
      if (!sessionCreated) {
        setStarted(false);
        setDialog(true);
      }
      setNotice(error instanceof TypeError
        ? "Could not confirm whether the session was created. Check interview history before retrying to avoid a duplicate."
        : error instanceof Error ? error.message : "Session service unavailable. Check the connection and retry.");
    } finally {
      sessionStartGate.current.finish(request.id);
      if (sessionStartRequest.current?.id === request.id) {
        sessionStartRequest.current = null;
        setSending(false);
      }
    }
  }
  function dismissInterviewSetup() {
    const pending = sessionStartRequest.current;
    if (pending) sessionStartGate.current.invalidate(pending.id);
    setDialog(false);
  }
  async function changeInterviewLanguage(nextLanguage: string) {
    const previousLanguage = interviewLanguage;
    if (!sessionId) { setInterviewLanguage(nextLanguage); return; }
    setInterviewLanguage(nextLanguage); setLanguageChangePending(true); setNotice("");
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/sessions/${sessionId}/language`, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ language: nextLanguage }) }, sessionRejectedFor(token), 12_000) as { language: string };
      setInterviewLanguage(payload.language);
    } catch (error) { setInterviewLanguage(previousLanguage); setNotice(error instanceof Error ? error.message : "Could not update the interview language"); }
    finally { setLanguageChangePending(false); }
  }
  async function submit(responseText?: string): Promise<string | void> {
    const candidateAnswer = (responseText ?? answer).trim();
    if (!candidateAnswer) { setNotice("Add a response before continuing."); return; }
    if (!sessionId) { setNotice("No saved interview session is available. Check the backend connection."); return; }
    const submittedSessionId = sessionId;
    const requestToken = token;
    const onRejected = sessionRejectedFor(requestToken);
    setSending(true); setNotice("");
    try {
      await requestAuthenticatedJson(fetch, `${API_BASE}/api/sessions/${submittedSessionId}/turns`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ speaker: "candidate", content: candidateAnswer }) }, onRejected, 12_000);
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/interview/turn`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ mode, role: interviewRole, experience: interviewExperience, difficulty: interviewDifficulty, language: interviewLanguage, answer: candidateAnswer, sessionId: submittedSessionId, ...(includeCareerContext ? { resumeContext: resumeText, jobDescription } : {}) }) }, onRejected, 75_000);
      const followUp = requireInterviewRoomResponse(payload, "follow-up");
      await requestAuthenticatedJson(fetch, `${API_BASE}/api/sessions/${submittedSessionId}/turns`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ speaker: "interviewer", content: followUp }) }, onRejected, 12_000);
      setNotice(followUp); setAiReply(followUp); setRound((value) => value + 1); setAnswer(""); return followUp;
    } catch (error) { setNotice(error instanceof Error ? error.message : "Interview service unavailable"); throw error; }
    finally { setSending(false); }
  }
  async function finishInterview() {
    if (!sessionId || sending) return;
    const completedSessionId = sessionId;
    setSending(true); setNotice("");
    try {
      const result = await requestAuthenticatedJson(fetch, `${API_BASE}/api/sessions/${completedSessionId}/complete`, { method: "POST", headers: authHeaders() }, sessionRejectedFor(token), 12_000) as { status: string; durationSeconds: number };
      const endedAt = new Date().toISOString();
      setSavedSessions((items) => items.map((session) => session.id === completedSessionId ? { ...session, status: result.status, ended_at: endedAt, duration_seconds: result.durationSeconds } : session));
      setStarted(false); setNotice(result.status === "COMPLETED" ? "Interview saved as completed." : "Interview saved as abandoned because it has no complete question and answer yet.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not finish this interview"); }
    finally { setSending(false); }
  }
  async function openHistory(session: SavedSession) {
    const request = historyRequestGate.current.begin(token);
    historyRequestAbort.current?.abort();
    const controller = new AbortController();
    historyRequestAbort.current = controller;
    setSelectedHistory(session);
    setHistorySelectedToken(token);
    setHistoryTurns([]);
    setHistoryTurnsToken(token);
    setHistoryError("");
    setHistoryTranscriptLoadingToken(token); setHistoryTranscriptErrorToken(token);
    setHistoryLoading(true);
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/sessions/${session.id}/turns`, { headers: authHeaders(), signal: controller.signal }, sessionRejectedFor(token), 12_000);
      const turns = readHistoryTranscript(payload) as SessionTurn[];
      if (historyRequestGate.current.isCurrent(request, token)) { setHistoryTurns(turns); setHistoryTurnsToken(token); }
    } catch (error) {
      if (historyRequestGate.current.isCurrent(request, token)) {
        const message = error instanceof Error ? error.message : "Could not load this transcript.";
        setHistoryError(message === "Request failed (404)" ? "This interview transcript is unavailable or no longer belongs to your account." : message);
        setHistoryTranscriptErrorToken(token);
      }
    } finally {
      if (historyRequestGate.current.isCurrent(request, token)) setHistoryLoading(false);
      if (historyRequestAbort.current === controller) historyRequestAbort.current = null;
    }
  }
  function selectInsightSession(sessionId: string) {
    insightAnalysisGate.current.invalidate();
    insightAnalysisAbort.current?.abort();
    insightAnalysisAbort.current = null;
    setInsightLoading(false);
    setInsightLoadingToken(""); setInsightErrorToken(token); setInsightResultToken(""); setInsightConfirmToken("");
    setInsightSessionId(sessionId);
    setInsight("");
    setInsightEvaluation(null);
    setInsightError("");
    setInsightConfirmOpen(false);
    setInsightResultSessionId("");
    setNotice("");
  }
  async function analyzeInsight() {
    if (!token || !selectedInsightSessionId || !insightHasTranscript) { setInsightError("Choose a completed interview with a saved transcript before requesting an analysis."); setInsightErrorToken(token); return; }
    const request = insightAnalysisGate.current.begin(token);
    insightAnalysisAbort.current?.abort();
    const controller = new AbortController();
    insightAnalysisAbort.current = controller;
    setInsightLoading(true); setInsightLoadingToken(token); setInsightError(""); setInsightErrorToken(token); setInsight(""); setInsightEvaluation(null); setInsightResultToken(""); setNotice("");
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/insights/analyze`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ sessionId: selectedInsightSessionId }), signal: controller.signal }, sessionRejectedFor(token), INSIGHT_ANALYSIS_TIMEOUT_MS) as { analysis: string };
      const evaluation = readInterviewEvaluation(payload);
      if (insightAnalysisGate.current.isCurrent(request, token)) {
        setInsight(evaluation.analysis);
        setInsightEvaluation(evaluation);
        setInsightResultSessionId(selectedInsightSessionId);
        setInsightResultToken(token);
        setSavedSessions((current) => current.map((session) => session.id === selectedInsightSessionId
          ? { ...session, evaluation_score: evaluation.overallScore }
          : session));
      }
    } catch (error) { if (insightAnalysisGate.current.isCurrent(request, token)) { setInsightError(error instanceof Error ? error.message : "Interview insights are unavailable. Retry the analysis."); setInsightErrorToken(token); } }
    finally { if (insightAnalysisGate.current.isCurrent(request, token)) setInsightLoading(false); if (insightAnalysisAbort.current === controller) insightAnalysisAbort.current = null; }
  }
  function requestInsightAnalysis() {
    if (!token) { setInsightError("Sign in to request an analysis."); setInsightErrorToken(""); return; }
    if (!selectedInsightSessionId || !insightHasTranscript || accountInsight.loading) return;
    if (savedSessions.some((session) => session.id === selectedInsightSessionId && Number.isSafeInteger(session.evaluation_score))) { void analyzeInsight(); return; }
    setInsightError(""); setInsightErrorToken(token); setInsightConfirmOpen(true); setInsightConfirmToken(token);
  }
  function confirmInsightAnalysis() { setInsightConfirmOpen(false); if (!token || insightConfirmToken !== token) return; void analyzeInsight(); }
  function closeQuickSearch() {
    setQuickSearchOpen(false);
    restoreWorkspaceTriggerFocus(quickSearchTriggerRef.current);
  }
  function activateQuickSearchResult(result: { kind: string; value: string }) {
    closeQuickSearch();
    setQuickSearchQuery("");
    setStarted(false);
    if (result.kind === "page") {
      setPage(result.value as Page);
      setNavOpen(false);
      return;
    }
    setPage("Interviews");
    setMode(result.value);
    openInterviewSetup(result.value);
  }
  if (!authReady) return <div className="auth-shell"><div className="auth-card"><span className="brand-mark"><Sparkles size={18}/></span><p>Connecting securely…</p></div></div>;
  if (!token) return <div className="auth-shell"><form className="auth-card" onSubmit={authenticate}><span className="brand-mark"><Sparkles size={18}/></span><div className="eyebrow">INTERVIEWOS AI</div>{apiHealth==="offline"&&<p className="preview-note" role="status">The API hasn’t responded yet. The service may be waking up; reconnecting automatically. You can retry sign-in at any time.</p>}<h1>{authMode === "login" ? "Welcome back." : "Create your account."}</h1><p>Your practice history stays private to your account.</p><label>Email<input type="email" autoComplete="email" required value={authEmail} onChange={event=>setAuthEmail(event.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} minLength={12} required value={authPassword} onChange={event=>setAuthPassword(event.target.value)} placeholder="At least 12 characters"/></label>{notice&&<p className="auth-error">{notice}</p>}<button className="button-primary" type="submit" disabled={authBusy}>{authBusy?"Please wait…":authMode==="login"?"Sign in":"Create account"}<ArrowRight size={15}/></button><button className="auth-switch" type="button" onClick={()=>{setAuthMode(authMode==="login"?"register":"login");setNotice("")}}>{authMode==="login"?"New here? Create an account":"Already registered? Sign in"}</button></form></div>;
  return <LazyMotion features={loadMotionFeatures}><div className="shell">
    <aside className={`sidebar ${navOpen ? "sidebar-open" : ""}`}><a className="brand" href="#home" onClick={() => setPage("Overview")}><span className="brand-mark"><Sparkles size={18}/></span><span>interview<span className="brand-light">OS</span></span><span className="ai-pill">AI</span></a><div className="workspace"><div className="workspace-avatar">{authEmail.slice(0,1).toUpperCase()||"U"}</div><div><b>Your workspace</b><small>Free plan</small></div><ChevronDown size={15}/></div><div className="nav-label">WORKSPACE</div><nav>{([{label:"Overview",icon:LayoutDashboard},{label:"Analytics",icon:Activity},{label:"Interviews",icon:Video},{label:"Resume Studio",icon:FileText},{label:"AI Insights",icon:Activity},{label:"Learning Path",icon:Target},{label:"History",icon:CalendarDays},{label:"Notifications",icon:Bell},{label:"Privacy & Data",icon:ShieldCheck},{label:"Account Settings",icon:Settings2}] as const).map(({label,icon:Icon})=><button key={label} className={`nav-item ${page===label?"active":""}`} onClick={()=>{setPage(label);setStarted(false);setNavOpen(false)}}><Icon size={17}/><span>{label}</span>{label==="Interviews"&&<span className="nav-count">30</span>}</button>)}</nav><div className="nav-label tools-label">AI CONTROL CENTER</div><button className={`nav-item ${page==="AI Providers & API Keys"?"active":""}`} onClick={()=>{setPage("AI Providers & API Keys");setStarted(false);setNavOpen(false)}}><KeyRound size={17}/><span>AI Providers &amp; API Keys</span></button>{authRole==="ADMIN"&&<><div className="nav-label tools-label">ADMINISTRATION</div><button className={`nav-item ${page==="Platform Monitoring"?"active":""}`} onClick={()=>{setPage("Platform Monitoring");setStarted(false);setNavOpen(false)}}><Activity size={17}/><span>Platform Monitoring</span></button></>}<button className={`nav-item ${page==="AI Skills"?"active":""}`} onClick={()=>{setPage("AI Skills");setStarted(false);setNavOpen(false)}}><Sparkles size={17}/><span>AI Skills Studio</span></button><button className={`nav-item ${page==="Knowledge Coach"?"active":""}`} onClick={()=>{setPage("Knowledge Coach");setStarted(false);setNavOpen(false)}}><BookOpenCheck size={17}/><span>Knowledge Coach</span></button><div className="nav-label tools-label">TOOLS</div><button className={`nav-item ${page==="Coding Studio"?"active":""}`} onClick={()=>{setPage("Coding Studio");setStarted(false);setNavOpen(false)}}><Code2 size={17}/><span>Coding workspace</span></button><button className={`nav-item ${page==="SQL Playground"?"active":""}`} onClick={()=>{setPage("SQL Playground");setStarted(false);setNavOpen(false)}}><Database size={17}/><span>SQL Playground</span></button><button className={`nav-item ${page==="Design Workshop"?"active":""}`} onClick={()=>{setPage("Design Workshop");setStarted(false);setNavOpen(false)}}><Command size={17}/><span>HLD / LLD workshop</span></button><div className="side-spacer"/><div className="streak"><div className="streak-top"><span className="streak-fire">✳</span><span>YOUR STREAK</span><MoreHorizontal size={17}/></div><div className="streak-number">{practiceStreak.currentStreak} <small>day streak</small></div><div className="week" aria-label="Practice days this week">{practiceStreak.week.map((day)=><span key={day.dateKey} className={`day${day.practiced?" done":""}`} aria-label={`${day.dateKey}: ${day.practiced?"practice saved":"no saved practice"}`} title={day.dateKey}>{day.label}</span>)}</div><p>{practiceStreak.currentStreak ? "Practice today to keep your streak going." : "Start a practice session to build a streak."}</p></div><button className="profile" onClick={logout} title="Sign out"><span className="profile-avatar">{authEmail.slice(0,2).toUpperCase()||"U"}</span><span><b>{authEmail||"Your account"}</b><small>Sign out</small></span><MoreHorizontal size={18}/></button></aside>
    <main className="main"><header className="topbar"><button className="mobile-menu" onClick={()=>setNavOpen(!navOpen)}>☰</button><div className="crumb">Workspace <span>/</span> <b>{started?"Practice room":page}</b></div><div className="top-actions"><span className="api-status"><i className={apiHealth}/>API {apiHealth}</span><button ref={quickSearchTriggerRef} className="search-box" type="button" aria-label="Search workspace" onClick={(event)=>{quickSearchTriggerRef.current=event.currentTarget;setQuickSearchActiveIndex(0);setQuickSearchOpen(true)}}><Search size={15}/><span>Search anything...</span><kbd>⌘ K</kbd></button><button className="icon-btn" aria-label="Help"><CircleHelp size={18}/></button><button className="icon-btn notification" type="button" aria-label="Notifications" onClick={()=>{setQuickSearchOpen(false);setPage("Notifications");setStarted(false);setNavOpen(false)}}><Bell size={18}/></button><span className="top-divider"/><div className="user-avatar">{authEmail.slice(0,1).toUpperCase()||"U"}</div></div>
      {quickSearchOpen&&<div className="modal-backdrop" role="presentation" onClick={closeQuickSearch}><section className="mode-modal" role="dialog" aria-modal="true" aria-label="Search workspace" onClick={event=>event.stopPropagation()}><div className="modal-top"><div><div className="eyebrow">WORKSPACE SEARCH</div><h2>Where do you want to go?</h2><p>Find a page or start a practice mode.</p></div><button className="icon-btn" type="button" aria-label="Close search" onClick={closeQuickSearch}><X size={18}/></button></div><div className="modal-search"><Search size={16}/><input ref={quickSearchInputRef} type="search" placeholder="Search pages and interview modes" value={quickSearchQuery} aria-controls="workspace-search-results" aria-activedescendant={activeQuickSearchIndex >= 0 ? `workspace-search-result-${activeQuickSearchIndex}` : undefined} onChange={event=>{setQuickSearchQuery(event.target.value);setQuickSearchActiveIndex(0)}} onKeyDown={event=>{if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();setQuickSearchActiveIndex(current=>moveSearchActiveIndex(current,quickSearchResults.length,event.key==="ArrowDown"?"next":"previous"))}else if(event.key==="Enter"&&activeQuickSearchIndex>=0)activateQuickSearchResult(quickSearchResults[activeQuickSearchIndex])}}/></div><div id="workspace-search-results" className="modal-modes" role="listbox" aria-label="Search results">{quickSearchResults.map((result,index)=><button id={`workspace-search-result-${index}`} className={`modal-mode ${index===activeQuickSearchIndex?"selected":""}`} type="button" role="option" aria-selected={index===activeQuickSearchIndex} key={`${result.kind}-${result.value}`} onMouseEnter={()=>setQuickSearchActiveIndex(index)} onClick={()=>activateQuickSearchResult(result)}><span>{result.kind==="page"?result.value:`Practice · ${result.value}`}</span><ArrowRight size={14}/></button>)}{!quickSearchResults.length&&<p className="history-empty" role="status">No matching page or interview mode.</p>}</div></section></div>}
    </header>
      <AnimatePresence mode="wait">{started ? <m.section ref={interviewRoomRef} key="room" className="page-content" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0}}><div className="room-top"><button className="back-link" onClick={()=>setStarted(false)}>← Back to overview</button><span className="live-state"><i/> PRACTICE SESSION</span><InterviewFullscreenControl targetRef={interviewRoomRef}/><button className="room-end" onClick={()=>void finishInterview()} disabled={!sessionId||sending}>{sending?"Saving…":"End interview"}</button></div><div className="room-heading"><div><div className="eyebrow">{mode.toUpperCase()} · ROUND {round}</div><h1>You’ve got this.</h1><p>{aiConfigured ? "A provider is selected; the opening question will confirm whether inference works." : "No active AI provider is selected. You can still save a practice session and add a provider later."}</p></div><div className="room-timer"><Timer size={16}/> Voice + text</div></div><InterviewDeviceSetup videoRef={candidateVideoRef} onCameraStateChange={setCameraOn} sessionId={sessionId}/>{sessionId&&aiConfigured&&!aiReply&&notice&&<div className="inline-notice" role="status">{notice}<button className="view-all" onClick={()=>void retryOpeningQuestion()} disabled={sending}>{sending?"Retrying…":"Retry opening question"}</button></div>}<div className="interview-grid"><div className="interviewer-card"><div className={`interviewer-orb voice-${voiceState}`} aria-label={`AI interviewer ${voiceState}`}><Orb/></div><div className="ai-name">InterviewOS AI <span>AI INTERVIEWER · {voiceState.toUpperCase()}</span></div><div className="ai-sub">{aiConfigured ? "Provider selected · inference not verified" : "No active provider selected; add or activate a key in AI Providers."}</div><div className={`wave voice-wave-${voiceState}`}><Waves size={25}/><div className="wavebars" aria-hidden="true">{Array.from({length:30},(_,i)=><i key={i} style={{height:`${8+Math.abs(Math.sin(i*1.6))*26}px`}}/>)}</div></div><div className="ai-question" aria-live="polite">{notice || (aiConfigured ? "Requesting the opening interview question…" : "Your submitted answer will be saved. AI follow-up requires an active provider.")}</div><InterviewVoiceControls canSpeak={aiConfigured} reply={aiReply} accessToken={token} sessionId={sessionId} interviewLanguage={interviewLanguage} onInterviewLanguageChange={changeInterviewLanguage} languageChangePending={languageChangePending||sending} onTranscript={(transcript)=>setAnswer((current)=>[current.trim(),transcript].filter(Boolean).join(" "))} onVoiceSubmit={(transcript)=>submit(transcript)} onVoiceStateChange={setVoiceState}/>{sessionId&&<LiveKitVoiceSession accessToken={token} sessionId={sessionId} key={sessionId}/>}</div><div className="answer-card"><div className="answer-head"><div><span className="eyebrow">YOUR RESPONSE</span><h3>Take your time.</h3></div><span className="transcript-tag"><AudioLines size={13}/> TEXT INPUT</span></div><div className={`candidate-video-tile ${cameraOn?"camera-ready":"camera-idle"}`}><video ref={candidateVideoRef} autoPlay muted playsInline aria-label="Your local camera preview"/><div className="candidate-video-label"><Video size={13}/>{cameraOn?"You · local camera":"Camera off"}</div></div><textarea value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="Share your thoughts..."/><div className="answer-bottom"><span>{answer.trim().split(/\s+/).filter(Boolean).length} words</span><button className="button-primary" disabled={sending||languageChangePending} onClick={()=>void submit()}>{sending?"Sending…":"Send response"} <ArrowRight size={15}/></button></div>{notice&&<div className="inline-notice">{notice}</div>}</div></div></m.section> : <m.section key={page} className="page-content" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0}}>
      {page==="Overview"&&<><div className="welcome-row"><div className="welcome-copy"><div className="eyebrow"><span className="spark-dot">✦</span> YOUR CAREER, IN PRACTICE</div><h1>Ready for your <span>next big thing?</span></h1><p>Every interview gets you closer. Let’s make today count.</p><button className="button-primary hero-button" onClick={()=>setDialog(true)}><Play size={15} fill="currentColor"/> Start a practice session <ArrowRight size={15}/></button><div className="hero-note"><span className="online-dot"/> {apiHealth === "connected" ? (aiConfigured ? "Provider active · inference unverified" : "Backend connected · add an AI provider key") : "Connecting to backend"} <span>·</span> {apiModes.length || 30} interview modes</div></div><div className="hero-visual"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-glow"/><Orb/><div className="float-chip chip-feedback"><span className="chip-icon"><Activity size={15}/></span><span><b>AI provider</b><small>{aiConfigured ? "Active · unverified" : "Not active"}</small></span><ArrowDownRight size={15}/></div><div className="float-chip chip-time"><span className="chip-icon blue-icon"><Timer size={15}/></span><span><b>{apiModes.length || 30} modes</b><small>from the API</small></span></div><div className="hero-spark spark-one">✦</div><div className="hero-spark spark-two">✧</div></div></div>
      <div className="section-head stats-head"><div><h2>Your progress</h2><p>A little better every time you show up.</p></div><span className="period-select">Since you started</span></div><AnalyticsStudio sessions={savedSessions}/>
      <div className="section-head arenas-head"><div><h2>Choose your arena</h2><p>Purpose-built practice for every interview moment.</p></div><button className="view-all" onClick={()=>setDialog(true)}>Explore all modes <ArrowRight size={14}/></button></div><div className="arena-grid">{cards.map(({icon:Icon,title,sub,tone,tag})=><button className="arena-card" key={title} onClick={()=>openInterviewSetup(title==="Coding & DSA"?"DSA & Coding":title==="System Design"?"High-Level Design":title==="Behavioral"?"Behavioral Interview":"Technical Interview")}><div className={`arena-icon ${tone}`}><Icon size={19}/></div><span className={`arena-tag ${tone}-tag`}>{tag}</span><h3>{title}</h3><p>{sub}</p><span className="arena-link">Start practicing <ArrowRight size={14}/></span></button>)}</div>
      <div className="lower-grid"><section className="sessions-panel"><div className="section-head panel-head"><div><h2>Recent sessions</h2><p>Your latest practice at a glance.</p></div><button className="view-all" onClick={()=>setPage("History")}>View history <ArrowRight size={14}/></button></div><div className="sessions-list">{savedSessions.length ? savedSessions.slice(0,5).map((s)=><div className="session-row" key={s.id}><span className="session-avatar blue">{s.role.slice(0,2).toUpperCase()}</span><span className="session-person"><b>{s.role}</b><small>{s.status.replaceAll("_"," ")}</small></span><span className="session-mode">{s.mode}</span><span className="session-date">{new Date(s.created_at).toLocaleDateString()}</span></div>) : <p className="empty-sessions">No saved sessions yet. Start a practice session to see it here.</p>}</div></section><aside className="tip-card"><div className="tip-spark"><Sparkles size={17}/></div><span className="eyebrow">A NOTE FROM YOUR COACH</span><h3>Specifics make stories stick.</h3><p>A useful practice habit: make your examples specific, structured, and grounded in your own experience.</p><button onClick={()=>openInterviewSetup("Behavioral Interview")}>Practice behavioral <ArrowRight size={14}/></button><div className="tip-decoration">✳</div></aside></div></>}
      {page==="Interviews"&&<><div className="page-title"><div className="eyebrow">PRACTICE MARKETPLACE</div><h1>Find your next challenge.</h1><p>Choose from 30 focused interview formats.</p></div><div className="mode-search"><Search size={17}/><input placeholder="Search interview modes" value={search} onChange={e=>setSearch(e.target.value)}/><span>{visibleModes.length} modes</span></div><div className="mode-grid">{visibleModes.map((m,i)=><button key={m} className="mode-card" onClick={()=>openInterviewSetup(m)}><span className={`mode-number n${i%4}`}>{String(i+1).padStart(2,"0")}</span><b>{m}</b><span>Practice with AI interviewer <ArrowRight size={14}/></span></button>)}</div></>}
      {page==="Notifications"&&<NotificationStudio key={token} token={token}/> }
      {page==="Analytics"&&<><div className="page-title"><div className="eyebrow">YOUR PRACTICE · REAL SAVED ACTIVITY</div><h1>Practice analytics</h1><p>Counts and duration are calculated from the interview sessions in your signed-in account.</p></div><AnalyticsStudio sessions={savedSessions}/></>}
      {page==="History"&&<div className="history-layout"><section className="history-list"><div className="page-title"><div className="eyebrow">YOUR PRACTICE</div><h1>Interview history</h1><p>{accountHistory.sessions.length} session record{accountHistory.sessions.length===1?"":"s"} loaded{accountHistory.hasMore?" · older sessions are available below":" · end of saved history"}.</p></div><div className={historyStyles.filters}><label className="mode-search"><Search size={15}/><input aria-label="Filter history by mode or role" type="search" placeholder="Filter by mode or role" value={historyQuery} onChange={(event)=>setHistoryQuery(event.target.value)}/><span>{visibleHistorySessions.length} shown</span></label><label className={historyStyles.statusFilter}>Status<select aria-label="Filter history by status" value={historyStatusFilter} onChange={(event)=>setHistoryStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="COMPLETED">Completed</option><option value="IN_PROGRESS">In progress</option><option value="ABANDONED">Abandoned</option></select></label></div>{visibleHistorySessions.length ? visibleHistorySessions.map(session=><button key={session.id} className={`history-card ${accountHistory.selected?.id===session.id?"selected":""}`} aria-current={accountHistory.selected?.id===session.id?"true":undefined} onClick={()=>{setPage("History");void openHistory(session)}} disabled={accountHistory.transcriptLoading&&accountHistory.selected?.id===session.id}><span className="history-mode">{session.mode}</span><strong>{session.role}</strong><span>{session.status.replaceAll("_"," ")} · {new Date(session.created_at).toLocaleString()}</span><span className="history-open">{accountHistory.transcriptLoading&&accountHistory.selected?.id===session.id?"Loading transcript…":"Open transcript"} <ArrowRight size={14}/></span></button>) : <div className="history-empty" role="status">{accountHistory.sessions.length ? "No saved sessions match these filters." : "No saved practice yet. Start a session and your saved answers will appear here."}</div>}{accountHistory.pageError&&<div className="history-empty" role="alert"><p>{accountHistory.pageError}</p><button type="button" className="button-secondary" onClick={()=>accountHistory.cursor?void loadMoreHistory():token&&void loadInitialHistory(token)}>Retry history</button></div>}{accountHistory.hasMore&&<button type="button" className="button-secondary" onClick={()=>void loadMoreHistory()} disabled={accountHistory.pageLoading} aria-busy={accountHistory.pageLoading}>{accountHistory.pageLoading?"Loading older sessions…":"Load more sessions"}</button>}{accountHistory.pageLoading&&!accountHistory.sessions.length&&<p className="history-empty" role="status">Loading interview history…</p>}</section><section className="transcript-panel" aria-live="polite"><div className="transcript-heading"><span className="eyebrow">SESSION TRANSCRIPT</span><h2>{accountHistory.selected ? accountHistory.selected.mode : "Choose a saved interview"}</h2><p>{accountHistory.selected ? accountHistory.selected.role : "Select a session to review the saved conversation."}</p></div>{transcriptStatus==="loading"&&<p className="history-empty" role="status">Loading transcript…</p>}{transcriptStatus==="error"&&<div className="history-empty" role="alert"><p>{accountHistory.transcriptError}</p><button type="button" className="button-secondary" onClick={()=>accountHistory.selected&&void openHistory(accountHistory.selected)}>Retry transcript</button></div>}{transcriptStatus==="empty"&&<p className="history-empty" role="status">No transcript turns were saved for this interview.</p>}{transcriptStatus==="unselected"&&<p className="history-empty" role="status">Choose a saved interview to load its transcript.</p>}{transcriptStatus==="ready"&&<div className="transcript-list">{accountHistory.turns.map(turn=><article key={turn.id} className={`transcript-bubble ${turn.speaker}`}><strong>{turn.speaker==="candidate"?"You":"Interviewer"}</strong><p>{turn.content}</p><time>{new Date(turn.created_at).toLocaleString()}</time></article>)}</div>}</section></div>}
      {page==="Resume Studio"&&<ResumeStudio token={token} resumeText={resumeText} onResumeTextChange={setResumeText} draftText={resumeDraftText} onDraftTextChange={setResumeDraftText} jobDescription={jobDescription} onJobDescriptionChange={setJobDescription} includeCareerContext={includeCareerContext} contextConsentReady={contextConsentReady} contextConsentBusy={contextConsentBusy} onConsentChange={updateContextConsent} notice={notice} setNotice={setNotice} onSessionRejected={handleSessionRejected}/>}
      {page==="AI Providers & API Keys"&&<AiProviderSettings token={token} onConfigured={(configured) => setAiProviderStatus({ ownerToken: token, configured })} onSessionRejected={handleSessionRejected}/>}
      {page==="AI Skills"&&<SkillStudio token={token}/>}{page==="Knowledge Coach"&&<KnowledgeStudio token={token}/>}
      {page==="Coding Studio"&&<CodingStudio token={token}/>}{page==="SQL Playground"&&<SqlPlayground token={token} onSessionRejected={setNotice}/>}
      {page==="Account Settings"&&<AccountSettingsStudio token={token} onDefaultLanguageChange={(language)=>{setDefaultInterviewLanguage(language);if(!started)setInterviewLanguage(language)}} onSessionRejected={handleSessionRejected}/>}
      {page==="Privacy & Data"&&<PrivacyStudio key={token} token={token} onSessionRejected={handleSessionRejected}/>}
      {page==="Design Workshop"&&<DesignWorkshop token={token}/>}
      {page==="Platform Monitoring"&&authRole==="ADMIN"&&<AdminMonitoring token={token}/>}
      {page === "AI Insights" && <div className="empty-feature">
        <div className="empty-icon"><Sparkles size={22}/></div><div className="eyebrow">TRANSCRIPT-BASED COACHING</div>
        <h1>Your practice, thoughtfully understood.</h1>
        <p>Choose a completed interview with saved transcript turns. Evaluations use only that transcript. A saved evaluation is reused without another provider request.</p>
        <label className="insight-session-select">Interview to analyze<select aria-label="Interview to analyze" value={selectedInsightSessionId} onChange={(event) => selectInsightSession(event.target.value)} disabled={!insightEligibility.checked || !insightEligibility.eligibleIds.length}>
          <option value="" disabled>Select an eligible interview</option>
          {savedSessions.filter((session) => insightEligibility.eligibleIds.includes(session.id)).map((session) => <option key={session.id} value={session.id}>{session.mode} · {session.role} · {new Date(session.created_at).toLocaleDateString()}{Number.isSafeInteger(session.evaluation_score) ? ` · score ${session.evaluation_score}/100` : ""}</option>)}
        </select></label>
        <button className="button-primary" onClick={requestInsightAnalysis} disabled={accountInsight.loading || insightTranscriptLoading || !insightHasTranscript}>
          {accountInsight.loading ? "Reviewing transcript…" : accountInsight.error ? "Retry analysis" : selectedInsightHasSavedEvaluation ? "Open saved evaluation" : "Analyze selected interview"}<ArrowRight size={15}/>
        </button>
        {accountInsight.loading && <p className="inline-notice" role="status">Evaluation is loading. It will stop if you change account or interview.</p>}
        {accountInsight.error && <p className="inline-notice" role="alert">{accountInsight.error}</p>}
        {insightTranscriptLoading && <p className="inline-notice" role="status">Checking completed interview transcripts…</p>}
        {insightEligibility.checked && insightEligibility.completedCount === 0 && <p className="inline-notice">Complete an interview to create a saved transcript. Only completed interviews with candidate answers can be evaluated.</p>}
        {insightEligibility.checked && insightEligibility.completedCount > 0 && !insightEligibility.eligibleIds.length && !insightEligibility.failedCount && <p className="inline-notice">No completed interview has a saved transcript yet. Finish an interview with at least one answer, then recheck.</p>}
        {insightEligibility.checked && insightEligibility.failedCount > 0 && <p className="inline-notice" role="alert">Could not verify {insightEligibility.failedCount} completed interview transcript{insightEligibility.failedCount === 1 ? "" : "s"}. Try again to refresh eligibility.<button className="button-secondary" type="button" onClick={() => setInsightEligibilityRetry((count) => count + 1)}>Recheck transcripts</button></p>}
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        {accountInsight.result && <section className="resume-result">
          <span className="eyebrow">YOUR PRACTICE REPORT</span>
          {accountInsight.evaluation && <div className="insight-score-card" aria-label={`Provider-assessed practice score ${accountInsight.evaluation.overallScore} out of 100`}><strong>{accountInsight.evaluation.overallScore}<small>/100</small></strong><span>{accountInsight.evaluation.cached ? "Saved provider-assessed score · reused without another AI request" : "Provider-assessed practice score · not a hiring decision"}</span></div>}
          {accountInsight.evaluation?.dimensions.map((dimension: { name: string; score: number; evidence: string; feedback: string }) => <article className="insight-dimension" key={dimension.name}><strong>{dimension.name.replaceAll("_", " ")} · {dimension.score}/5</strong><blockquote>“{dimension.evidence}”</blockquote><p>{dimension.feedback}</p></article>)}
          <pre>{accountInsight.result}</pre><small>Scores are coaching estimates tied to exact saved answer excerpts. They are not a hiring decision.</small>
        </section>}
        {accountInsight.confirmOpen && <div className="modal-overlay" role="presentation"><section className="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="insight-confirm-title" aria-describedby="insight-confirm-description">
          <h2 id="insight-confirm-title">Confirm AI transcript evaluation</h2><p id="insight-confirm-description">This first evaluation sends the selected transcript to your active AI provider. Provider usage may be metered and could incur charges under your provider agreement. A validated report is saved to your account so reopening it does not send another request. No request will be sent until you choose Continue.</p>
          <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setInsightConfirmOpen(false)}>Cancel</button><button type="button" className="button-primary" onClick={confirmInsightAnalysis} disabled={!token || !insightHasTranscript}>Continue to evaluation</button></div>
        </section></div>}
      </div>}
      {page==="Learning Path"&&<div className="empty-feature"><div className="empty-icon"><Target size={22}/></div><div className="eyebrow">PRACTICE PLAN · BASED ON YOUR HISTORY</div><h1>Small steps. Real momentum.</h1><p>Set an account-specific weekly goal and choose less-practiced modes based on your saved sessions.</p><LearningPathStudio token={token} ownerToken={historyOwnerToken} modes={apiModes.length?apiModes:modes} sessions={savedSessions} onStartPractice={(selectedMode)=>{openInterviewSetup(selectedMode)}}/></div>}
      </m.section>}</AnimatePresence>
      <footer className="footer"><span>© 2026 InterviewOS AI</span><span><span className="footer-dot"/> {apiHealth === "connected" ? (aiConfigured ? "Backend connected · provider active, inference unverified" : "Backend connected · no active AI provider selected") : "Backend unavailable"}</span><span>Made for your next chapter <Sparkles size={12}/></span></footer>
    </main>
      <AnimatePresence>{dialog&&<m.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={dismissInterviewSetup}><m.div className="mode-modal" initial={{y:20,scale:.98}} animate={{y:0,scale:1}} exit={{y:10,scale:.98}} onClick={e=>e.stopPropagation()}><div className="modal-top"><div><div className="eyebrow">LET’S GET YOU READY</div><h2>Configure your interview.</h2><p>Choose a mode and set the role, experience, and difficulty before you start.</p></div><button className="icon-btn" onClick={dismissInterviewSetup} aria-label="Close interview setup"><X size={18}/></button></div><div className="modal-search"><Search size={16}/><input autoFocus placeholder="Search 30 interview modes" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="modal-modes">{visibleModes.map(m=><button className={`modal-mode ${mode===m?"selected":""}`} key={m} onClick={()=>setMode(m)}><span>{m}</span>{mode===m?<Check size={16}/>:<ArrowRight size={14}/>}</button>)}</div><InterviewConfigFields role={interviewRole} experience={interviewExperience} difficulty={interviewDifficulty} onRoleChange={setInterviewRole} onExperienceChange={setInterviewExperience} onDifficultyChange={setInterviewDifficulty}/>{notice&&!started&&<p className="auth-error" role="alert">{notice}</p>}<div className="modal-footer"><span><span className={`online-dot ${apiHealth!=="connected"?"offline-dot":""}`}/>{apiHealth==="connected"?"Backend connected":"Backend unavailable"}</span><button className="button-primary" onClick={()=>void begin()} disabled={sending}>{sending?"Creating session…":"Start interview"} <ArrowRight size={15}/></button></div></m.div></m.div>}</AnimatePresence>
    <AnimatePresence>{notice&&!started&&<m.div className="toast" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0}}>{notice}<button onClick={()=>setNotice("")}><X size={14}/></button></m.div>}</AnimatePresence>
  </div></LazyMotion>;
}
