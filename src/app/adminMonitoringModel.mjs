export const MONITORED_METRICS = Object.freeze([
  "process.uptime",
  "jvm.memory.used",
  "system.cpu.usage",
  "http.server.requests",
  "interviewos.admin.summary.requests",
  "interviewos.admin.summary.errors",
  "interviewos.admin.summary.duration",
]);
export const MONITORING_REQUEST_TIMEOUT_MS = 12_000;
export const MONITORING_REFRESH_INTERVAL_MS = 30_000;

export function monitoringDataBelongsTo(ownerToken, currentToken) {
  return Boolean(ownerToken && currentToken && ownerToken === currentToken);
}

export function createMonitoringRequestGate() {
  let generation = 0;
  return {
    begin() { generation += 1; return generation; },
    invalidate() { generation += 1; },
    isCurrent(request) { return request === generation; },
  };
}

export function supportedMetricNames(names) {
  if (!Array.isArray(names)) return [];
  const available = new Set(names.filter((name) => typeof name === "string"));
  return MONITORED_METRICS.filter((name) => available.has(name));
}

export function readMetricValue(payload, name = "") {
  const statistic = name.endsWith(".duration")
    ? "MAX"
    : name.endsWith(".requests") || name.endsWith(".errors") || name === "http.server.requests"
      ? "COUNT"
      : "VALUE";
  const measurement = Array.isArray(payload?.measurements)
    ? payload.measurements.find((item) => item?.statistic === statistic && Number.isFinite(item.value))
    : undefined;
  const defaultUnit = name.endsWith(".duration") ? "seconds (max)"
    : name.endsWith(".requests") ? "requests"
      : name.endsWith(".errors") ? "errors"
        : name === "http.server.requests" ? "requests"
          : "";
  return { value: measurement?.value ?? null, unit: typeof payload?.baseUnit === "string" ? payload.baseUnit : defaultUnit };
}

/** Loads the small approved metric set independently so one broken metric cannot hide the others. */
export async function loadMonitoringMetrics(names, { apiBase, headers, signal, fetchImpl = fetch }) {
  const supported = supportedMetricNames(names);
  return Promise.all(supported.map(async (name) => {
    try {
      const response = await fetchImpl(`${apiBase}/actuator/metrics/${encodeURIComponent(name)}`, { headers, signal });
      if (!response.ok) return { name, value: null, unit: "", unavailableReason: monitoringError(response.status, "metric") };
      const payload = await response.json();
      return { name, ...readMetricValue(payload, name) };
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
      return { name, value: null, unit: "", unavailableReason: "Could not read this metric." };
    }
  }));
}

export function monitoringError(status, resource) {
  if (status === 401) return "Sign in to view platform monitoring.";
  if (status === 403) return "Administrator access is required to view platform metrics.";
  if (resource === "health") return "Could not read platform health.";
  if (resource === "metrics") return "Could not load platform metrics.";
  if (resource === "summary") return "Could not load aggregate administrator summary.";
  return "Could not load this runtime metric.";
}

export function adminSummaryFailure(cause) {
  if (cause instanceof Error && cause.name === "AbortError") throw cause;
  return monitoringError(cause?.status ?? 0, "summary");
}

export function monitoringHealthFailure(cause) {
  if (cause instanceof Error && cause.name === "AbortError") throw cause;
  return cause instanceof Error && cause.message
    ? "Could not read platform health."
    : monitoringError(cause?.status ?? 0, "health");
}

export function monitoringRequestFailure(cause, timedOut = false) {
  if (timedOut) return "Platform monitoring did not respond within 12 seconds. Retry the refresh.";
  if (cause instanceof Error && cause.name === "AbortError") return "Platform monitoring request was cancelled. Retry the refresh.";
  return cause instanceof Error ? cause.message : "Could not load platform monitoring.";
}

export function readHealthStatus(payload) {
  const known = new Set(["UP", "DOWN", "OUT_OF_SERVICE", "UNKNOWN"]);
  const status = typeof payload?.status === "string" ? payload.status.trim().toUpperCase() : "";
  return known.has(status) ? status : "Unknown";
}

export function readAdminSummary(payload) {
  const nonNegativeInteger = (value) => Number.isSafeInteger(value) && value >= 0;
  if (!payload || typeof payload !== "object" || !nonNegativeInteger(payload.users)
    || !nonNegativeInteger(payload.sessions) || !Array.isArray(payload.roles)) return null;
  const roles = payload.roles.flatMap((item) => {
    if (!item || typeof item.role !== "string" || !item.role.trim() || !nonNegativeInteger(item.count)) return [];
    return [{ role: item.role, count: item.count }];
  });
  return { users: payload.users, sessions: payload.sessions, roles };
}

export function formatMonitoringValue(name, value) {
  if (!Number.isFinite(value)) return "Unavailable";
  if (name === "process.uptime") {
    const seconds = Math.max(0, Math.floor(value));
    if (seconds < 60) return `${seconds} sec`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
  }
  if (name === "jvm.memory.used") return `${(value / 1024 / 1024).toFixed(0)} MB`;
  if (name === "system.cpu.usage") return `${(value * 100).toFixed(1)}%`;
  return value.toLocaleString();
}

export function formatMonitoringTimestamp(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "Not checked yet";
  return new Date(timestamp).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
