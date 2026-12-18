export const MONITORED_METRICS = Object.freeze([
  "process.uptime",
  "jvm.memory.used",
  "system.cpu.usage",
  "http.server.requests",
]);

export function supportedMetricNames(names) {
  if (!Array.isArray(names)) return [];
  const available = new Set(names.filter((name) => typeof name === "string"));
  return MONITORED_METRICS.filter((name) => available.has(name));
}

export function readMetricValue(payload) {
  const measurement = Array.isArray(payload?.measurements)
    ? payload.measurements.find((item) => item?.statistic === "VALUE" && Number.isFinite(item.value))
    : undefined;
  return { value: measurement?.value ?? null, unit: typeof payload?.baseUnit === "string" ? payload.baseUnit : "" };
}

export function monitoringError(status, resource) {
  if (status === 403) return "Administrator access is required to view platform metrics.";
  if (resource === "health") return "Could not read platform health.";
  if (resource === "metrics") return "Could not load platform metrics.";
  return "Could not load this runtime metric.";
}

export function formatMonitoringValue(name, value) {
  if (!Number.isFinite(value)) return "Unavailable";
  if (name === "process.uptime") return `${Math.floor(value / 60)} min`;
  if (name === "jvm.memory.used") return `${(value / 1024 / 1024).toFixed(0)} MB`;
  if (name === "system.cpu.usage") return `${(value * 100).toFixed(1)}%`;
  return value.toLocaleString();
}
