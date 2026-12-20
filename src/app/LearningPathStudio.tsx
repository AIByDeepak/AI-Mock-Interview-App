"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ArrowRight, Target } from "lucide-react";
import styles from "./LearningPathStudio.module.css";
import { accountScopeFromJwt, dailySessionProgress, DEFAULT_DAILY_TARGET, DEFAULT_PRACTICE_GOAL, DEFAULT_WEEKLY_TARGET, isLearningTopicComplete, learningTopicChecklist, MAX_DAILY_TARGET, MAX_TARGET_ROLE_CHARS, MAX_WEEKLY_TARGET, MIN_DAILY_TARGET, MIN_WEEKLY_TARGET, normalizeTargetRole, practiceModePreferenceMatch, readLearningPlan, readLearningPlanSnapshot, recommendPracticeModes, weeklySessionProgress, writeLearningPlan } from "./learningPathModel.mjs";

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

function readPlanSnapshot(accountId: string) {
  try { return readLearningPlanSnapshot(window.localStorage, accountId); }
  catch { return DEFAULT_PLAN_SNAPSHOT; }
}

export default function LearningPathStudio({ token, modes, sessions, onStartPractice }: {
  token: string;
  modes: string[];
  sessions: SavedSession[];
  onStartPractice: (mode: string) => void;
}) {
  const accountId = accountScopeFromJwt(token);
  const planSnapshot = useSyncExternalStore(
    (callback) => subscribeLearningGoal(callback),
    () => readPlanSnapshot(accountId),
    () => DEFAULT_PLAN_SNAPSHOT,
  );
  const plan = useMemo(() => {
    try { return JSON.parse(planSnapshot) as ReturnType<typeof readLearningPlan>; }
    catch { return { version: 3, weeklyTarget: DEFAULT_WEEKLY_TARGET, dailyTarget: DEFAULT_DAILY_TARGET, completedTopics: [], practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "" }; }
  }, [planSnapshot]);
  const [storageError, setStorageError] = useState("");
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const progress = useMemo(() => weeklySessionProgress(sessions, plan.weeklyTarget, clockNow), [sessions, plan.weeklyTarget, clockNow]);
  const dailyProgress = useMemo(() => dailySessionProgress(sessions, plan.dailyTarget, clockNow), [sessions, plan.dailyTarget, clockNow]);
  const recommendations = useMemo(() => recommendPracticeModes(sessions, modes, 4, clockNow, plan), [sessions, modes, plan, clockNow]);
  const topicEntries = useMemo(() => learningTopicChecklist(modes, plan.completedTopics), [modes, plan.completedTopics]);

  function updatePlan(updates: Partial<ReturnType<typeof readLearningPlan>>) {
    let saved = false;
    try { saved = writeLearningPlan(window.localStorage, accountId, updates); } catch { saved = false; }
    setStorageError(saved ? "" : "This browser could not save your learning plan. Your session history is still available.");
    if (saved) window.dispatchEvent(new Event("interviewos:learning-goal"));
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
          <input aria-label="Target role" type="text" value={plan.targetRole} maxLength={MAX_TARGET_ROLE_CHARS} placeholder="e.g. Backend Engineer" onChange={(event) => updatePlan({ targetRole: normalizeTargetRole(event.target.value) })}/>
          <small>{plan.targetRole.length}/{MAX_TARGET_ROLE_CHARS} · saved for this account in this browser</small>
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
      {storageError && <p className={styles.error} role="alert">{storageError}</p>}
    </div>
    <div className={styles.topicsCard}>
      <div><span className={styles.eyebrow}>MY TOPIC CHECKLIST</span><h2>Track topics you’ve completed</h2><p>Completion is your own checklist choice and is saved only in this browser for this account. It is separate from session history and AI evaluation.</p></div>
      {topicEntries.length ? <div className={styles.topicGrid}>{topicEntries.map(({ topic, available }) => <label className={styles.topic} key={topic}><input type="checkbox" checked={isLearningTopicComplete(plan.completedTopics, topic)} onChange={() => toggleTopic(topic)}/><span>{topic}{!available && <small className={styles.retiredTopic}>No longer offered · remove from checklist</small>}</span></label>)}</div> : <p className={styles.empty}>No interview topics are available yet.</p>}
      <small className={styles.topicCount}>{plan.completedTopics.length} topics marked complete</small>
    </div>
    <div className={styles.recommendations}>
      <div><span className={styles.eyebrow}>PRACTICE COVERAGE FALLBACK</span><h2>Choose a focused practice mode</h2><p>There are no structured evaluation scores yet. Your selected goal and target role guide the ranking; saved session counts favor less-practiced modes within those matches. These preferences stay in this account’s browser plan and are not sent to AI.</p></div>
      {recommendations.length ? <div className={styles.cards}>{recommendations.map(({ mode, count }, index) => <article className={styles.card} key={mode}>
        <span className={styles.rank}>{practiceModePreferenceMatch(mode, plan).goalMatch ? "GOAL MATCH" : practiceModePreferenceMatch(mode, plan).roleMatch ? "ROLE MATCH" : `COVERAGE ${index + 1}`}</span><strong>{mode}</strong><span className={styles.count}>{count} saved {count === 1 ? "session" : "sessions"}</span>
        <button type="button" onClick={() => onStartPractice(mode)}>Practice this mode <ArrowRight size={14}/></button>
      </article>)}</div> : <p className={styles.empty}>No interview modes are available from the API yet.</p>}
    </div>
  </section>;
}
