"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Cpu, HardDrive, RefreshCw, Server } from "lucide-react";
import { formatMonitoringValue, monitoringError, readMetricValue, supportedMetricNames } from "./adminMonitoringModel.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type MetricValue = { name: string; value: number | null; unit: string };

export default function AdminMonitoring({ token }: { token: string }) {
  const [health, setHealth] = useState("Checking");
  const [metrics, setMetrics] = useState<MetricValue[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setMetrics([]);
    try {
      const auth = { Authorization: `Bearer ${token}` };
      const healthResponse = await fetch(`${API_BASE}/actuator/health`, { headers: auth });
      if (!healthResponse.ok) throw new Error(monitoringError(healthResponse.status, "health"));
      const healthPayload = await healthResponse.json() as { status?: string };
      setHealth(healthPayload.status ?? "Unknown");
      const catalogResponse = await fetch(`${API_BASE}/actuator/metrics`, { headers: auth });
      if (!catalogResponse.ok) throw new Error(monitoringError(catalogResponse.status, "metrics"));
      const catalog = await catalogResponse.json() as { names?: string[] };
      const available = supportedMetricNames(catalog.names);
      const resolved = await Promise.all(available.map(async (name) => {
        const response = await fetch(`${API_BASE}/actuator/metrics/${encodeURIComponent(name)}`, { headers: auth });
        if (!response.ok) return { name, value: null, unit: "" };
        const payload = await response.json() as { measurements?: { statistic: string; value: number }[]; baseUnit?: string };
        return { name, ...readMetricValue(payload, name) };
      }));
      setMetrics(resolved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load platform monitoring.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const handle = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(handle);
  }, [refresh]);

  const values = new Map(metrics.map((metric) => [metric.name, metric]));
  const cards = [
    { label: "Application health", value: health, icon: Server, tone: "green" },
    { label: "Process uptime", value: formatMonitoringValue("process.uptime", values.get("process.uptime")?.value), icon: Activity, tone: "purple" },
    { label: "JVM memory in use", value: formatMonitoringValue("jvm.memory.used", values.get("jvm.memory.used")?.value), icon: HardDrive, tone: "blue" },
    { label: "System CPU load", value: formatMonitoringValue("system.cpu.usage", values.get("system.cpu.usage")?.value), icon: Cpu, tone: "orange" },
  ];

  return <div className="monitoring-page">
    <div className="page-title"><div className="eyebrow">ADMIN · PLATFORM HEALTH</div><h1>Platform monitoring</h1><p>Operational health and aggregate runtime metrics. This view does not include prompts, resumes, or user-level content.</p></div>
    <div className="section-head"><div><h2>Live service metrics</h2><p>Data is read from the protected Spring Actuator endpoints.</p></div><button className="button-secondary" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15}/>{loading ? "Refreshing…" : "Refresh metrics"}</button></div>
    {error && <p className="inline-notice" role="alert">{error}</p>}
    <div className="stats-grid">{cards.map(({ label, value, icon: Icon, tone }) => <article className="stat-card" key={label}><div className="stat-top"><span className={`stat-icon ${tone}`}><Icon size={16}/></span></div><div className="stat-value">{value}</div><div className="stat-label">{label}</div><div className="stat-foot">Aggregated runtime metric</div></article>)}</div>
    <section className="sessions-panel"><div className="section-head panel-head"><div><h2>Metric availability</h2><p>Only metrics exposed by the running backend are listed.</p></div></div><div className="sessions-list">{metrics.map((metric) => <div className="session-row" key={metric.name}><span className="session-avatar blue"><Activity size={15}/></span><span className="session-person"><b>{metric.name}</b><small>{metric.value == null ? "No measurement returned" : `${metric.value.toLocaleString()} ${metric.unit}`}</small></span><span className="session-mode">Spring Actuator</span></div>)}{!metrics.length&&!error&&<p className="empty-sessions">No supported runtime metrics were returned.</p>}</div></section>
  </div>;
}
