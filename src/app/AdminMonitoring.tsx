"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Cpu, HardDrive, RefreshCw, Server } from "lucide-react";
import { adminSummaryFailure, createMonitoringRequestGate, formatMonitoringTimestamp, formatMonitoringValue, loadMonitoringMetrics, MONITORING_REFRESH_INTERVAL_MS, MONITORING_REQUEST_TIMEOUT_MS, monitoringDataBelongsTo, monitoringError, monitoringHealthFailure, monitoringRequestFailure, readAdminSummary, readHealthStatus } from "./adminMonitoringModel.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type MetricValue = { name: string; value: number | null; unit: string; unavailableReason?: string };
type AdminSummary = { users: number; sessions: number; roles: Array<{ role: string; count: number }> };

export default function AdminMonitoring({ token }: { token: string }) {
  const [health, setHealth] = useState("Checking");
  const [healthError, setHealthError] = useState("");
  const [metrics, setMetrics] = useState<MetricValue[]>([]);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dataOwnerToken, setDataOwnerToken] = useState("");
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const requestGate = useRef(createMonitoringRequestGate());
  const activeController = useRef<AbortController | null>(null);
  const timeoutHandle = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    const request = requestGate.current.begin();
    activeController.current?.abort();
    if (timeoutHandle.current !== null) window.clearTimeout(timeoutHandle.current);
    const controller = new AbortController();
    activeController.current = controller;
    let timedOut = false;
    timeoutHandle.current = window.setTimeout(() => {
      timedOut = true;
      controller.abort("monitoring-timeout");
    }, MONITORING_REQUEST_TIMEOUT_MS);
    setLoading(true);
    setLastCheckedAt(null);
    setHealth("Checking");
    setHealthError("");
    setError("");
    setMetrics([]);
    setSummary(null);
    setSummaryError("");
    if (!token) {
      controller.abort();
      setHealth("Unavailable");
      setError(monitoringError(401, "summary"));
      setLoading(false);
      if (timeoutHandle.current !== null) window.clearTimeout(timeoutHandle.current);
      timeoutHandle.current = null;
      activeController.current = null;
      return;
    }
    try {
      const auth = { Authorization: `Bearer ${token}` };
      const [healthResult, summaryResult] = await Promise.allSettled([
        fetch(`${API_BASE}/actuator/health`, { headers: auth, signal: controller.signal }),
        fetch(`${API_BASE}/api/admin/summary`, { headers: auth, signal: controller.signal }),
      ]);
      if (!requestGate.current.isCurrent(request)) return;
      setDataOwnerToken(token);
      if (healthResult.status === "rejected") {
        setHealth("Unavailable");
        setHealthError(monitoringHealthFailure(healthResult.reason));
      } else if (!healthResult.value.ok) {
        setHealth("Unavailable");
        setHealthError(monitoringError(healthResult.value.status, "health"));
      } else {
        try {
          const healthPayload = await healthResult.value.json() as { status?: string };
          if (!requestGate.current.isCurrent(request)) return;
          setHealth(readHealthStatus(healthPayload));
        } catch (healthCause) {
          setHealth("Unavailable");
          setHealthError(monitoringHealthFailure(healthCause));
        }
      }
      if (summaryResult.status === "rejected") {
        setSummaryError(adminSummaryFailure(summaryResult.reason));
      } else if (summaryResult.value.ok) {
        try {
          const summaryPayload = readAdminSummary(await summaryResult.value.json());
          if (!requestGate.current.isCurrent(request)) return;
          if (summaryPayload) setSummary(summaryPayload);
          else setSummaryError("The administrator summary returned invalid data.");
        } catch (summaryCause) {
          if (summaryCause instanceof Error && summaryCause.name === "AbortError") throw summaryCause;
          setSummaryError("Could not load aggregate administrator summary.");
        }
      } else {
        setSummaryError(monitoringError(summaryResult.value.status, "summary"));
      }
      const catalogResponse = await fetch(`${API_BASE}/actuator/metrics`, { headers: auth, signal: controller.signal });
      if (!requestGate.current.isCurrent(request)) return;
      if (!catalogResponse.ok) throw new Error(monitoringError(catalogResponse.status, "metrics"));
      const catalog = await catalogResponse.json() as { names?: string[] };
      if (!requestGate.current.isCurrent(request)) return;
      const resolved = await loadMonitoringMetrics(catalog.names, { apiBase: API_BASE, headers: auth, signal: controller.signal });
      if (requestGate.current.isCurrent(request)) setMetrics(resolved);
    } catch (cause) {
      if (requestGate.current.isCurrent(request)) setError(monitoringRequestFailure(cause, timedOut));
    } finally {
      if (requestGate.current.isCurrent(request)) {
        setLastCheckedAt(Date.now());
        setLoading(false);
      }
      if (activeController.current === controller) {
        if (timeoutHandle.current !== null) window.clearTimeout(timeoutHandle.current);
        timeoutHandle.current = null;
        activeController.current = null;
      }
    }
  }, [token]);

  useEffect(() => {
    const gate = requestGate.current;
    const handle = window.setTimeout(() => { void refresh(); }, 0);
    return () => {
      window.clearTimeout(handle);
      gate.invalidate();
      activeController.current?.abort();
      activeController.current = null;
      if (timeoutHandle.current !== null) window.clearTimeout(timeoutHandle.current);
      timeoutHandle.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, MONITORING_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const ownerMatches = monitoringDataBelongsTo(dataOwnerToken, token);
  const visibleMetrics = ownerMatches ? metrics : [];
  const visibleSummary = ownerMatches ? summary : null;
  const values = new Map(visibleMetrics.map((metric) => [metric.name, metric]));
  const cards = [
    { label: "Application health", value: ownerMatches ? health : "Checking", icon: Server, tone: "green" },
    { label: "Process uptime", value: formatMonitoringValue("process.uptime", values.get("process.uptime")?.value), icon: Activity, tone: "purple" },
    { label: "JVM memory in use", value: formatMonitoringValue("jvm.memory.used", values.get("jvm.memory.used")?.value), icon: HardDrive, tone: "blue" },
    { label: "System CPU load", value: formatMonitoringValue("system.cpu.usage", values.get("system.cpu.usage")?.value), icon: Cpu, tone: "orange" },
  ];

  return <div className="monitoring-page">
    <div className="page-title"><div className="eyebrow">ADMIN · PLATFORM HEALTH</div><h1>Platform monitoring</h1><p>Operational health and aggregate runtime metrics. This view does not include prompts, resumes, or user-level content.</p></div>
    <div className="section-head"><div><h2>Service metrics</h2><p>Data is read from the protected Spring Actuator endpoints. Last checked: {ownerMatches ? formatMonitoringTimestamp(lastCheckedAt) : "Not checked yet"}</p></div><button className="button-secondary" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15}/>{loading ? "Refreshing…" : "Refresh metrics"}</button></div>
    {error && <p className="inline-notice" role="alert">{error}</p>}
    {ownerMatches && healthError && <p className="inline-notice" role="alert">{healthError}</p>}
    <div className="stats-grid">{cards.map(({ label, value, icon: Icon, tone }) => <article className="stat-card" key={label}><div className="stat-top"><span className={`stat-icon ${tone}`}><Icon size={16}/></span></div><div className="stat-value">{value}</div><div className="stat-label">{label}</div><div className="stat-foot">{label === "Application health" ? "Spring Actuator health check" : "Aggregated runtime metric"}</div></article>)}</div>
    {summaryError && <p className="inline-notice" role="alert">{summaryError}</p>}
    {visibleSummary && <section aria-label="Aggregate account summary"><div className="section-head"><div><h2>Aggregate account summary</h2><p>Counts only; no account identifiers or user content are shown.</p></div></div><div className="stats-grid"><article className="stat-card"><div className="stat-value">{visibleSummary.users.toLocaleString()}</div><div className="stat-label">Registered accounts</div><div className="stat-foot">Aggregate count</div></article><article className="stat-card"><div className="stat-value">{visibleSummary.sessions.toLocaleString()}</div><div className="stat-label">Saved interview sessions</div><div className="stat-foot">Aggregate count</div></article><article className="stat-card"><div className="stat-value">{visibleSummary.roles.length}</div><div className="stat-label">Role groups</div><div className="stat-foot">{visibleSummary.roles.map(({ role, count }) => `${role}: ${count.toLocaleString()}`).join(" · ") || "No role counts returned"}</div></article></div></section>}
    <section className="sessions-panel"><div className="section-head panel-head"><div><h2>Metric availability</h2><p>Only metrics exposed by the running backend are listed.</p></div></div><div className="sessions-list">{visibleMetrics.map((metric) => <div className="session-row" key={metric.name}><span className="session-avatar blue"><Activity size={15}/></span><span className="session-person"><b>{metric.name}</b><small>{metric.unavailableReason ?? (metric.value == null ? "No measurement returned" : `${metric.value.toLocaleString()} ${metric.unit}`)}</small></span><span className="session-mode">Spring Actuator</span></div>)}{!visibleMetrics.length&&!error&&<p className="empty-sessions">{loading ? "Loading supported runtime metrics…" : "No supported runtime metrics were returned."}</p>}</div></section>
  </div>;
}
