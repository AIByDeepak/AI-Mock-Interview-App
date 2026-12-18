"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowRight, Target } from "lucide-react";
import styles from "./LearningPathStudio.module.css";
import { accountScopeFromJwt, DEFAULT_WEEKLY_TARGET, MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET, readWeeklyTarget, recommendPracticeModes, weeklySessionProgress, writeWeeklyTarget } from "./learningPathModel.mjs";

type SavedSession = { mode: string; created_at: string };

function subscribeLearningGoal(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("interviewos:learning-goal", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("interviewos:learning-goal", callback);
  };
}

function readTarget(accountId: string) {
  try { return readWeeklyTarget(window.localStorage, accountId); }
  catch { return DEFAULT_WEEKLY_TARGET; }
}

export default function LearningPathStudio({ token, modes, sessions, onStartPractice }: {
  token: string;
  modes: string[];
  sessions: SavedSession[];
  onStartPractice: (mode: string) => void;
}) {
  const accountId = accountScopeFromJwt(token);
  const weeklyTarget = useSyncExternalStore(
    (callback) => subscribeLearningGoal(callback),
    () => readTarget(accountId),
    () => DEFAULT_WEEKLY_TARGET,
  );
  const [storageError, setStorageError] = useState("");

  const progress = useMemo(() => weeklySessionProgress(sessions, weeklyTarget), [sessions, weeklyTarget]);
  const recommendations = useMemo(() => recommendPracticeModes(sessions, modes), [sessions, modes]);

  function updateTarget(value: number) {
    let saved = false;
    try { saved = writeWeeklyTarget(window.localStorage, accountId, value); } catch { saved = false; }
    setStorageError(saved ? "" : "This browser could not save your learning goal. Your session history is still available.");
    if (saved) window.dispatchEvent(new Event("interviewos:learning-goal"));
  }

  if (!accountId) return <section className={styles.root}><p className={styles.empty} role="status">Sign in to save an account-specific learning goal.</p></section>;

  return <section className={styles.root} aria-label="Personal learning path">
    <div className={styles.goalCard}>
      <div className={styles.goalTop}><span className={styles.icon}><Target size={18}/></span><div><span className={styles.eyebrow}>WEEKLY PRACTICE GOAL</span><h2>Build a steady practice habit</h2></div>
        <label className={styles.targetPicker}>Target <select aria-label="Weekly practice target" value={weeklyTarget} onChange={(event) => updateTarget(Number(event.target.value))}>
          {Array.from({ length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 }, (_, index) => index + MIN_WEEKLY_TARGET).map((target) => <option key={target} value={target}>{target} {target === 1 ? "session" : "sessions"}</option>)}
        </select></label>
      </div>
      <div className={styles.progressText}><strong>{progress.completedCount} / {progress.target}</strong><span>saved practice sessions started this week</span></div>
      <div className={styles.track} role="progressbar" aria-label="Weekly practice goal progress" aria-valuemin={0} aria-valuemax={progress.target} aria-valuenow={Math.min(progress.completedCount, progress.target)}><span style={{ width: `${progress.percent}%` }}/></div>
      <p className={styles.goalNote}>{progress.remaining === 0 ? "You reached this week’s session goal." : `${progress.remaining} more ${progress.remaining === 1 ? "session" : "sessions"} to reach your goal.`} Progress comes from saved sessions in your account.</p>
      {storageError && <p className={styles.error} role="alert">{storageError}</p>}
    </div>
    <div className={styles.recommendations}>
      <div><span className={styles.eyebrow}>NEXT PRACTICE · BASED ON YOUR HISTORY</span><h2>Choose a less-practiced mode</h2><p>Recommendations compare saved session counts; nothing is marked complete unless it appears in your history.</p></div>
      {recommendations.length ? <div className={styles.cards}>{recommendations.map(({ mode, count }, index) => <article className={styles.card} key={mode}>
        <span className={styles.rank}>FOCUS {index + 1}</span><strong>{mode}</strong><span className={styles.count}>{count} saved {count === 1 ? "session" : "sessions"}</span>
        <button type="button" onClick={() => onStartPractice(mode)}>Practice this mode <ArrowRight size={14}/></button>
      </article>)}</div> : <p className={styles.empty}>No interview modes are available from the API yet.</p>}
    </div>
  </section>;
}
