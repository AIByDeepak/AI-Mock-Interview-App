"use client";

import { Activity, CheckCircle2, Clock3, Layers3, Video } from "lucide-react";
import styles from "./AnalyticsStudio.module.css";
import { summarizeSavedSessions } from "./analyticsModel.mjs";

type SavedSession = { mode: string; status: string; created_at: string };

export default function AnalyticsStudio({ sessions }: { sessions: SavedSession[] }) {
  const summary = summarizeSavedSessions(sessions) as {
    total: number; completed: number; inProgress: number; modesPracticed: number;
    recentSevenDays: number; modeBreakdown: Array<{ mode: string; count: number }>;
  };
  return <section className={styles.root} aria-label="Practice analytics">
    <div className={styles.metrics}>
      <article className={styles.metric}><span><Video size={16}/></span><strong>{summary.total}</strong><small>Saved sessions</small></article>
      <article className={styles.metric}><span><CheckCircle2 size={16}/></span><strong>{summary.completed}</strong><small>Completed sessions</small></article>
      <article className={styles.metric}><span><Activity size={16}/></span><strong>{summary.recentSevenDays}</strong><small>Sessions in the last 7 days</small></article>
      <article className={styles.metric}><span><Layers3 size={16}/></span><strong>{summary.modesPracticed}</strong><small>Modes practiced</small></article>
    </div>
    {summary.total === 0 ? <p className={styles.empty} role="status">Saved interview history will appear here after you begin a practice session.</p> : <div className={styles.breakdown}>
      <div className={styles.heading}><div><h3>Practice by mode</h3><p>Counts come from your saved interview history.</p></div><span><Clock3 size={14}/> {summary.inProgress} in progress</span></div>
      <ul>{summary.modeBreakdown.map(({ mode, count }) => <li key={mode}><span>{mode}</span><strong>{count} {count === 1 ? "session" : "sessions"}</strong></li>)}</ul>
      <p className={styles.note}>Scores and practice duration are not included because the history API does not provide them.</p>
    </div>}
  </section>;
}
