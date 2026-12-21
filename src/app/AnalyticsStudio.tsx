"use client";

import dynamic from "next/dynamic";
import { Activity, CheckCircle2, Clock3, Layers3, Video } from "lucide-react";
import styles from "./AnalyticsStudio.module.css";
import { formatTrackedPracticeDuration, summarizeSavedSessions } from "./analyticsModel.mjs";

const AnalyticsScene = dynamic(() => import("./AnalyticsScene"), {
  ssr: false,
  loading: () => <div className={styles.sceneLoading} role="status">Loading the visual summary…</div>,
});

type SavedSession = { id?: string; mode: string; status: string; created_at: string; duration_seconds?: number | null; evaluation_score?: number | null };

export default function AnalyticsStudio({ sessions }: { sessions: SavedSession[] }) {
  const summary = summarizeSavedSessions(sessions) as {
    total: number; completed: number; inProgress: number; modesPracticed: number; totalPracticeSeconds: number; sessionsWithDuration: number; averageScore: number | null; evaluatedSessions: number;
    recentSevenDays: number; historyMayBeTruncated: boolean; modeBreakdown: Array<{ mode: string; count: number }>;
  };
  return <section className={styles.root} aria-label="Practice analytics">
    <div className={styles.metrics}>
      <article className={styles.metric}><span><Video size={16}/></span><strong>{summary.total}</strong><small>Saved sessions shown</small></article>
      <article className={styles.metric}><span><CheckCircle2 size={16}/></span><strong>{summary.completed}</strong><small>Completed sessions</small></article>
      <article className={styles.metric}><span><Clock3 size={16}/></span><strong>{formatTrackedPracticeDuration(summary.totalPracticeSeconds, summary.sessionsWithDuration)}</strong><small>{summary.sessionsWithDuration ? `From ${summary.sessionsWithDuration} completed session${summary.sessionsWithDuration === 1 ? "" : "s"}` : "No server-recorded durations"}</small></article>
      <article className={styles.metric}><span><Activity size={16}/></span><strong>{summary.recentSevenDays}</strong><small>Sessions in the last 7 days</small></article>
      <article className={styles.metric}><span><Layers3 size={16}/></span><strong>{summary.modesPracticed}</strong><small>Modes practiced</small></article>
      <article className={styles.metric}><span><CheckCircle2 size={16}/></span><strong>{summary.averageScore === null ? "—" : `${summary.averageScore}/100`}</strong><small>{summary.evaluatedSessions ? `Average of ${summary.evaluatedSessions} saved AI evaluation${summary.evaluatedSessions === 1 ? "" : "s"}` : "No saved AI evaluations"}</small></article>
    </div>
    {summary.total === 0 ? <p className={styles.empty} role="status">Saved interview history will appear here after you begin a practice session.</p> : <>
      <AnalyticsScene modeBreakdown={summary.modeBreakdown}/>
      <div className={styles.breakdown}>
      <div className={styles.heading}><div><h3>Practice by mode</h3><p>Counts come from your saved interview history.</p></div><span><Clock3 size={14}/> {summary.inProgress} in progress</span></div>
      <ul>{summary.modeBreakdown.map(({ mode, count }) => <li key={mode}><span>{mode}</span><strong>{count} {count === 1 ? "session" : "sessions"}</strong></li>)}</ul>
      {summary.historyMayBeTruncated && <p className={styles.note} role="note">The API returns up to 100 recent sessions. Older sessions are not included in these totals.</p>}
      <p className={styles.note}>Time is summed from server-recorded completed sessions. Scores are omitted until transcript evaluation is saved as structured data.</p>
      </div>
    </>}
  </section>;
}
