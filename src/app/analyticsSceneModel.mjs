export const MAX_ANALYTICS_SCENE_BARS = 6;

export function shouldAnimateAnalyticsScene({ reducedMotion, documentVisible }) {
  return reducedMotion !== true && documentVisible === true;
}

/** Converts only recorded mode counts into bounded geometry metadata. */
export function prepareAnalyticsBars(modeBreakdown, limit = MAX_ANALYTICS_SCENE_BARS) {
  if (!Array.isArray(modeBreakdown)) return [];
  const boundedLimit = Math.max(0, Math.min(MAX_ANALYTICS_SCENE_BARS, Math.floor(Number(limit) || 0)));
  const entries = modeBreakdown.filter((item) => item && typeof item.mode === "string"
    && item.mode.trim() && Number.isSafeInteger(item.count) && item.count > 0)
    .slice(0, boundedLimit);
  const maximum = Math.max(1, ...entries.map((item) => item.count));
  return entries.map(({ mode, count }) => ({
    mode: mode.trim().slice(0, 80),
    count,
    height: 0.32 + (count / maximum) * 1.28,
  }));
}
