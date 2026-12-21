"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Target } from "lucide-react";
import styles from "./LearningPathStudio.module.css";
import { accountScopeFromJwt, dailySessionProgress, DEFAULT_DAILY_TARGET, DEFAULT_PRACTICE_GOAL, DEFAULT_WEEKLY_TARGET, isLearningTopicComplete, learningPlanRequestBody, learningPlanRequestFailure, learningPlanStorageErrorForAccount, learningPlanSyncStatusForAccount, learningSessionsForAccount, learningTopicChecklist, limitTargetRoleDraft, MAX_DAILY_TARGET, MAX_TARGET_ROLE_CHARS, MAX_WEEKLY_TARGET, MIN_DAILY_TARGET, MIN_WEEKLY_TARGET, normalizeLearningPlanPayload, practiceModePreferenceMatch, readLearningPlan, readLearningPlanSnapshot, recommendPracticeModes, weeklySessionProgress, writeLearningPlan } from "./learningPathModel.mjs";

type SavedSession = { mode: string; created_at: string };

function subscribeLearningGoal(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("interviewos:learning-goal", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("interviewos:learning-goal", callback);
  };
}

const DEFAULT_PLAN_SNAPSHOT = JSON.stringify({ version: 3, weeklyTarget: DEFAULT_WEEKLY_TARGET, dailyTarget: DEFAULT_DAILY_TARGET, completedTopics: [], practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "" });
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

function readPlanSnapshot(accountId: string) {
  try { return readLearningPlanSnapshot(window.localStorage, accountId); }
  catch { return DEFAULT_PLAN_SNAPSHOT; }
}

export default function LearningPathStudio({ token, ownerToken, modes, sessions, onStartPractice }: {
  token: string;
  ownerToken: string;
  modes: string[];
  sessions: SavedSession[];
  onStartPractice: (mode: string) => void;
}) {
  const accountId = accountScopeFromJwt(token);
  const accountSessions = learningSessionsForAccount({ token, ownerToken, sessions });
  const planSnapshot = useSyncExternalStore(
    (callback) => subscribeLearningGoal(callback),
    () => readPlanSnapshot(accountId),
    () => DEFAULT_PLAN_SNAPSHOT,
  );
  const plan = useMemo(() => {
    try { return JSON.parse(planSnapshot) as ReturnType<typeof readLearningPlan>; }
    catch { return { version: 3, weeklyTarget: DEFAULT_WEEKLY_TARGET, dailyTarget: DEFAULT_DAILY_TARGET, completedTopics: [], practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "" }; }
  }, [planSnapshot]);
  const [storageError, setStorageError] = useState<{ accountId: string; message: string } | null>(null);
  const visibleStorageError = learningPlanStorageErrorForAccount(storageError, accountId);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [syncStatus, setSyncStatus] = useState<{ accountId: string; status: "loading" | "local" | "pending" | "saving" | "saved" }>({ accountId: "", status: "loading" });
  const visibleSyncStatus = learningPlanSyncStatusForAccount(syncStatus, accountId);
  const [syncError, setSyncError] = useState<{ accountId: string; phase: "load" | "save"; message: string } | null>(null);
  const visibleSyncError = syncError?.accountId === accountId ? syncError : null;
  const [syncRetry, setSyncRetry] = useState(0);
  const [saveRetry, setSaveRetry] = useState(0);
  const [targetRoleDraft, setTargetRoleDraft] = useState<{ accountId: string; value: string } | null>(null);
  const [remoteReadyVersion, setRemoteReadyVersion] = useState(0);
  const planRevision = useRef(0);
  const unsyncedAccount = useRef("");
  const hydrationGeneration = useRef(0);
  const saveGeneration = useRef(0);
  const remoteReady = useRef<{ accountId: string; token: string; generation: number; snapshot: string | null } | null>(null);

  const setAccountSyncStatus = useCallback((status: "loading" | "local" | "pending" | "saving" | "saved") => {
    setSyncStatus({ accountId, status });
  }, [accountId]);

  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!accountId || !token) {
      remoteReady.current = null;
      return;
    }
    const generation = ++hydrationGeneration.current;
    const revisionAtRequest = planRevision.current;
    const controller = new AbortController();
    let active = true;
    let timedOut = false;
    remoteReady.current = null;
    const startStatus = window.setTimeout(() => {
      if (active && generation === hydrationGeneration.current) { setAccountSyncStatus("loading"); setSyncError(null); }
    }, 0);
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 8_000);
    void fetch(`${API_BASE}/api/learning-plan`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(learningPlanRequestFailure(response.status, "load"));
        return normalizeLearningPlanPayload(await response.json());
      })
      .then((remotePlan) => {
        if (!active || generation !== hydrationGeneration.current) return;
        let snapshot: string | null = JSON.stringify(remotePlan);
        if (planRevision.current === revisionAtRequest && unsyncedAccount.current !== accountId) {
          const persisted = writeLearningPlan(window.localStorage, accountId, remotePlan);
          if (persisted) {
            snapshot = readLearningPlanSnapshot(window.localStorage, accountId);
            window.dispatchEvent(new Event("interviewos:learning-goal"));
          }
          else snapshot = null;
        } else snapshot = null;
        remoteReady.current = { accountId, token, generation, snapshot };
        setRemoteReadyVersion(generation);
        setAccountSyncStatus("saved");
      })
      .catch((error: unknown) => {
        if (!active || generation !== hydrationGeneration.current || controller.signal.aborted && !timedOut) return;
        remoteReady.current = null;
        setAccountSyncStatus("local");
        setSyncError({ accountId, phase: "load", message: timedOut ? "Account sync timed out. Your browser copy is still available." : error instanceof Error ? error.message : "Account sync is unavailable. Your browser copy is still available." });
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(startStatus); window.clearTimeout(timeout); controller.abort(); };
  }, [accountId, token, syncRetry, setAccountSyncStatus]);

  useEffect(() => {
    const ready = remoteReady.current;
    if (!accountId || !token || !ready || ready.accountId !== accountId || ready.token !== token || ready.snapshot === planSnapshot) return;
    let active = true;
    let timedOut = false;
    const generation = ++saveGeneration.current;
    const controller = new AbortController();
    const snapshot = planSnapshot;
    const revisionAtSave = planRevision.current;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 8_000);
    const debounce = window.setTimeout(() => {
      setAccountSyncStatus("saving");
      void fetch(`${API_BASE}/api/learning-plan`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(learningPlanRequestBody(plan)),
        signal: controller.signal,
      }).then(async (response) => {
        if (!response.ok) throw new Error(learningPlanRequestFailure(response.status, "save"));
        normalizeLearningPlanPayload(await response.json());
        if (!active || generation !== saveGeneration.current) return;
        if (remoteReady.current?.token === token && remoteReady.current.accountId === accountId) remoteReady.current.snapshot = snapshot;
        if (planRevision.current === revisionAtSave && unsyncedAccount.current === accountId) unsyncedAccount.current = "";
        setSyncError(null);
        setAccountSyncStatus("saved");
      }).catch((error: unknown) => {
        if (!active || generation !== saveGeneration.current || controller.signal.aborted && !timedOut) return;
        setAccountSyncStatus("local");
        setSyncError({ accountId, phase: "save", message: timedOut ? "Account sync timed out. Changes remain saved in this browser." : error instanceof Error ? error.message : "Could not sync account learning plan. Changes remain saved in this browser." });
      }).finally(() => window.clearTimeout(timeout));
    }, 450);
    return () => { active = false; window.clearTimeout(debounce); window.clearTimeout(timeout); controller.abort(); };
  }, [accountId, token, planSnapshot, plan, remoteReadyVersion, saveRetry, setAccountSyncStatus]);

  const progress = useMemo(() => weeklySessionProgress(accountSessions, plan.weeklyTarget, clockNow), [accountSessions, plan.weeklyTarget, clockNow]);
  const dailyProgress = useMemo(() => dailySessionProgress(accountSessions, plan.dailyTarget, clockNow), [accountSessions, plan.dailyTarget, clockNow]);
  const recommendations = useMemo(() => recommendPracticeModes(accountSessions, modes, 4, clockNow, plan), [accountSessions, modes, plan, clockNow]);
  const topicEntries = useMemo(() => learningTopicChecklist(modes, plan.completedTopics), [modes, plan.completedTopics]);

  function updatePlan(updates: Partial<ReturnType<typeof readLearningPlan>>) {
    planRevision.current += 1;
    unsyncedAccount.current = accountId;
    let saved = false;
    try { saved = writeLearningPlan(window.localStorage, accountId, updates); } catch { saved = false; }
    setStorageError(saved ? null : { accountId, message: "This browser could not save your learning plan. Your session history is still available." });
    if (saved) { setSyncError(null); setAccountSyncStatus("pending"); window.dispatchEvent(new Event("interviewos:learning-goal")); }
  }

  function toggleTopic(topic: string) {
    const topicKey = topic.toLowerCase();
    const completedTopics = isLearningTopicComplete(plan.completedTopics, topic)
      ? plan.completedTopics.filter((name: string) => name.toLowerCase() !== topicKey)
      : [...plan.completedTopics, topic];
    updatePlan({ completedTopics });
  }

  if (!accountId) return <section className={styles.root}><p className={styles.empty} role="status">Sign in to save an account-specific learning goal.</p></section>;

  return <section className={styles.root} aria-label="Personal learning path">
    <div className={styles.goalCard}>
      <div className={styles.goalTop}><span className={styles.icon}><Target size={18}/></span><div><span className={styles.eyebrow}>DAILY AND WEEKLY PRACTICE GOALS</span><h2>Build a steady practice habit</h2></div></div>
      <div className={styles.preferences}>
        <label className={styles.preferenceField}>What do you want to focus on?
          <select aria-label="Learning focus goal" value={plan.practiceGoal} onChange={(event) => updatePlan({ practiceGoal: event.target.value })}>
            <option value="balanced">Balanced preparation</option>
            <option value="coding">Coding and problem solving</option>
            <option value="system-design">System design</option>
            <option value="communication">Communication and behavioral</option>
            <option value="technical-depth">Technical depth</option>
          </select>
        </label>
        <label className={styles.preferenceField}>Target role
          <input aria-label="Target role" type="text" value={targetRoleDraft && targetRoleDraft.accountId === accountId ? targetRoleDraft.value : plan.targetRole} maxLength={MAX_TARGET_ROLE_CHARS} placeholder="e.g. Backend Engineer" onChange={(event) => { const value = limitTargetRoleDraft(event.target.value); setTargetRoleDraft({ accountId, value }); updatePlan({ targetRole: value }); }} onBlur={() => { if (targetRoleDraft?.accountId === accountId) setTargetRoleDraft(null); }}/>
          <small>{plan.targetRole.length}/{MAX_TARGET_ROLE_CHARS} · synced to your account; the browser copy works offline</small>
        </label>
      </div>
      <div className={styles.targetRow}><label className={styles.targetPicker}>Daily target <select aria-label="Daily practice target" value={plan.dailyTarget} onChange={(event) => updatePlan({ dailyTarget: Number(event.target.value) })}>
          {Array.from({ length: MAX_DAILY_TARGET - MIN_DAILY_TARGET + 1 }, (_, index) => index + MIN_DAILY_TARGET).map((target) => <option key={target} value={target}>{target} {target === 1 ? "session" : "sessions"}</option>)}
        </select></label>
        <label className={styles.targetPicker}>Weekly target <select aria-label="Weekly practice target" value={plan.weeklyTarget} onChange={(event) => updatePlan({ weeklyTarget: Number(event.target.value) })}>
          {Array.from({ length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 }, (_, index) => index + MIN_WEEKLY_TARGET).map((target) => <option key={target} value={target}>{target} {target === 1 ? "session" : "sessions"}</option>)}
        </select></label>
      </div>
      <div className={styles.progressBlock}><div className={styles.progressText}><strong>{dailyProgress.completedCount} / {dailyProgress.target}</strong><span>saved practice sessions started today (UTC)</span></div>
        <div className={styles.track} role="progressbar" aria-label="Daily practice goal progress" aria-valuemin={0} aria-valuemax={dailyProgress.target} aria-valuenow={Math.min(dailyProgress.completedCount, dailyProgress.target)}><span style={{ width: `${dailyProgress.percent}%` }}/></div>
        <p className={styles.goalNote}>{dailyProgress.remaining === 0 ? "You reached today’s session target." : `${dailyProgress.remaining} more ${dailyProgress.remaining === 1 ? "session" : "sessions"} to reach today’s target.`}</p></div>
      <div className={styles.progressBlock}><div className={styles.progressText}><strong>{progress.completedCount} / {progress.target}</strong><span>saved practice sessions started this week (UTC)</span></div>
        <div className={styles.track} role="progressbar" aria-label="Weekly practice goal progress" aria-valuemin={0} aria-valuemax={progress.target} aria-valuenow={Math.min(progress.completedCount, progress.target)}><span style={{ width: `${progress.percent}%` }}/></div>
        <p className={styles.goalNote}>{progress.remaining === 0 ? "You reached this week’s session goal." : `${progress.remaining} more ${progress.remaining === 1 ? "session" : "sessions"} to reach your weekly goal.`} Progress comes from saved sessions in your account.</p></div>
      {visibleSyncStatus === "loading" && <p className={styles.goalNote} role="status">Loading your account learning plan…</p>}
      {visibleSyncStatus === "pending" && <p className={styles.goalNote} role="status">Changes saved in this browser and waiting to sync.</p>}
      {visibleSyncStatus === "saving" && <p className={styles.goalNote} role="status">Syncing learning plan…</p>}
      {visibleSyncStatus === "saved" && <p className={styles.goalNote} role="status">Learning plan synced to your account.</p>}
      {visibleStorageError && <p className={styles.error} role="alert">{visibleStorageError}</p>}
      {visibleSyncError && <div className={styles.error} role="alert"><p>{visibleSyncError.message}</p><button type="button" onClick={() => visibleSyncError.phase === "load" ? setSyncRetry((retry) => retry + 1) : setSaveRetry((retry) => retry + 1)}>Retry account sync</button></div>}
    </div>
    <div className={styles.topicsCard}>
      <div><span className={styles.eyebrow}>MY TOPIC CHECKLIST</span><h2>Track topics you’ve completed</h2><p>Completion is your own checklist choice, synced to your account with a browser copy for offline fallback. It is separate from session history and AI evaluation.</p></div>
      {topicEntries.length ? <div className={styles.topicGrid}>{topicEntries.map(({ topic, available }) => <label className={styles.topic} key={topic}><input type="checkbox" checked={isLearningTopicComplete(plan.completedTopics, topic)} onChange={() => toggleTopic(topic)}/><span>{topic}{!available && <small className={styles.retiredTopic}>No longer offered · remove from checklist</small>}</span></label>)}</div> : <p className={styles.empty}>No interview topics are available yet.</p>}
      <small className={styles.topicCount}>{plan.completedTopics.length} topics marked complete</small>
    </div>
    <div className={styles.recommendations}>
      <div><span className={styles.eyebrow}>PRACTICE COVERAGE FALLBACK</span><h2>Choose a focused practice mode</h2><p>There are no structured evaluation scores yet. Your selected goal and target role guide the ranking; saved session counts favor less-practiced modes within those matches. These preferences are synced to your account and are not sent to AI.</p></div>
      {recommendations.length ? <div className={styles.cards}>{recommendations.map(({ mode, count }, index) => <article className={styles.card} key={mode}>
        <span className={styles.rank}>{practiceModePreferenceMatch(mode, plan).goalMatch ? "GOAL MATCH" : practiceModePreferenceMatch(mode, plan).roleMatch ? "ROLE MATCH" : `COVERAGE ${index + 1}`}</span><strong>{mode}</strong><span className={styles.count}>{count} saved {count === 1 ? "session" : "sessions"}</span>
        <button type="button" onClick={() => onStartPractice(mode)}>Practice this mode <ArrowRight size={14}/></button>
      </article>)}</div> : <p className={styles.empty}>No interview modes are available from the API yet.</p>}
    </div>
  </section>;
}
