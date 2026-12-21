import test from "node:test";
import assert from "node:assert/strict";
import { adminSummaryFailure, createMonitoringRequestGate, formatMonitoringTimestamp, formatMonitoringValue, loadMonitoringMetrics, MONITORING_REFRESH_INTERVAL_MS, MONITORING_REQUEST_TIMEOUT_MS, monitoringDataBelongsTo, monitoringError, monitoringHealthFailure, monitoringRequestFailure, readAdminSummary, readHealthStatus, readMetricValue, supportedMetricNames } from "./adminMonitoringModel.mjs";
import { readFileSync } from "node:fs";

const componentSource = readFileSync(new URL("./AdminMonitoring.tsx", import.meta.url), "utf8");

test("exposes only the small approved metric set from the actuator catalog", () => {
  assert.deepEqual(supportedMetricNames(["jvm.memory.used", "user.email", "system.cpu.usage", "custom.secret", "interviewos.admin.summary.requests", "interviewos.admin.summary.duration"]), ["jvm.memory.used", "system.cpu.usage", "interviewos.admin.summary.requests", "interviewos.admin.summary.duration"]);
  assert.deepEqual(supportedMetricNames(undefined), []);
});

test("renders unavailable empty measurements without inventing values", () => {
  assert.deepEqual(readMetricValue({ measurements: [{ statistic: "COUNT", value: 9 }], baseUnit: "bytes" }), { value: null, unit: "bytes" });
  assert.equal(formatMonitoringValue("process.uptime", null), "Unavailable");
  assert.equal(formatMonitoringValue("process.uptime", 55), "55 sec");
  assert.equal(formatMonitoringValue("process.uptime", 125), "2 min");
  assert.equal(formatMonitoringValue("process.uptime", 3660), "1 hr 1 min");
  assert.equal(formatMonitoringValue("process.uptime", -5), "0 sec");
  assert.equal(formatMonitoringValue("jvm.memory.used", 1048576), "1 MB");
  assert.equal(formatMonitoringValue("system.cpu.usage", 0.123), "12.3%");
});

test("gives clear access denied and service error states", () => {
  assert.match(monitoringError(403, "metrics"), /Administrator access is required/);
  assert.match(monitoringError(403, "summary"), /Administrator access is required/);
  assert.match(monitoringError(401, "summary"), /Sign in/);
  assert.equal(monitoringError(503, "health"), "Could not read platform health.");
  assert.equal(monitoringError(500, "metrics"), "Could not load platform metrics.");
  assert.equal(monitoringError(503, "summary"), "Could not load aggregate administrator summary.");
});

test("summary network or malformed-response failures do not block independent health and metric loading", () => {
  assert.equal(adminSummaryFailure(new TypeError("network failure")), "Could not load aggregate administrator summary.");
  const aborted = new Error("request aborted");
  aborted.name = "AbortError";
  assert.throws(() => adminSummaryFailure(aborted), error => error === aborted);
  assert.match(componentSource, /Promise\.allSettled\(\[/);
  assert.match(componentSource, /const catalogResponse = await fetch/);
  assert.match(componentSource, /Could not load aggregate administrator summary\./);
});

test("health endpoint failures are isolated so summary and metrics can still load", () => {
  assert.equal(monitoringHealthFailure(new TypeError("network failure")), "Could not read platform health.");
  const aborted = new Error("request aborted");
  aborted.name = "AbortError";
  assert.throws(() => monitoringHealthFailure(aborted), error => error === aborted);
  assert.match(componentSource, /healthResult\.status === "rejected"/);
  assert.match(componentSource, /const catalogResponse = await fetch/);
  assert.match(componentSource, /ownerMatches && healthError/);
});

test("normalizes known health states and refuses malformed endpoint values", () => {
  assert.equal(readHealthStatus({ status: "up" }), "UP");
  assert.equal(readHealthStatus({ status: "OUT_OF_SERVICE" }), "OUT_OF_SERVICE");
  assert.equal(readHealthStatus({ status: { value: "UP" } }), "Unknown");
  assert.equal(readHealthStatus({ status: "arbitrary html" }), "Unknown");
  assert.equal(readHealthStatus(null), "Unknown");
});

test("a newer refresh or token change invalidates earlier dashboard requests", () => {
  const gate = createMonitoringRequestGate();
  const oldAdminRequest = gate.begin();
  assert.equal(gate.isCurrent(oldAdminRequest), true);
  const nextAccountRequest = gate.begin();
  assert.equal(gate.isCurrent(oldAdminRequest), false);
  assert.equal(gate.isCurrent(nextAccountRequest), true);
  gate.invalidate();
  assert.equal(gate.isCurrent(nextAccountRequest), false);
});

test("monitoring values are hidden until they belong to the current authenticated account", () => {
  assert.equal(monitoringDataBelongsTo("token-a", "token-a"), true);
  assert.equal(monitoringDataBelongsTo("token-a", "token-b"), false);
  assert.equal(monitoringDataBelongsTo("", "token-a"), false);
});

test("monitoring requests have a bounded deadline and actionable timeout/cancel states", () => {
  assert.equal(MONITORING_REQUEST_TIMEOUT_MS, 12_000);
  assert.match(monitoringRequestFailure(new Error("network down"), true), /within 12 seconds.*Retry/);
  const cancelled = new Error("aborted");
  cancelled.name = "AbortError";
  assert.match(monitoringRequestFailure(cancelled), /cancelled.*Retry/);
  assert.equal(monitoringRequestFailure(new Error("backend unavailable")), "backend unavailable");
});

test("monitoring refreshes periodically only while visible and cleans up on unmount", () => {
  assert.equal(MONITORING_REFRESH_INTERVAL_MS, 30_000);
  assert.match(componentSource, /setInterval\(\(\) => \{\s*if \(document\.visibilityState === "visible"\) void refresh\(\);\s*\}, MONITORING_REFRESH_INTERVAL_MS\)/);
  assert.match(componentSource, /return \(\) => window\.clearInterval\(interval\)/);
  assert.match(componentSource, /requestGate\.current\.begin\(\)/);
});

test("monitoring shows a checked time only after an account-owned refresh completes", () => {
  assert.equal(formatMonitoringTimestamp(null), "Not checked yet");
  assert.equal(formatMonitoringTimestamp(Number.NaN), "Not checked yet");
  assert.match(formatMonitoringTimestamp(Date.parse("2026-12-21T06:30:00Z")), /^\d{1,2}:\d{2}\s?(AM|PM)?$/i);
  assert.match(componentSource, /Last checked: \{ownerMatches \? formatMonitoringTimestamp\(lastCheckedAt\) : "Not checked yet"\}/);
  assert.match(componentSource, /setLastCheckedAt\(Date\.now\(\)\)/);
});

test("reads bounded admin counters and maximum timer measurements", () => {
  assert.deepEqual(readMetricValue({ measurements: [{ statistic: "COUNT", value: 8 }] }, "interviewos.admin.summary.requests"), { value: 8, unit: "requests" });
  assert.deepEqual(readMetricValue({ measurements: [{ statistic: "COUNT", value: 2 }] }, "interviewos.admin.summary.errors"), { value: 2, unit: "errors" });
  assert.deepEqual(readMetricValue({ measurements: [{ statistic: "COUNT", value: 4 }, { statistic: "TOTAL_TIME", value: 0.2 }, { statistic: "MAX", value: 0.08 }], baseUnit: "seconds" }, "interviewos.admin.summary.duration"), { value: 0.08, unit: "seconds" });
  assert.deepEqual(readMetricValue({ measurements: [{ statistic: "COUNT", value: 17 }, { statistic: "TOTAL_TIME", value: 2.3 }] }, "http.server.requests"), { value: 17, unit: "requests" });
});

test("validates aggregate admin summary fields and rejects malformed counts", () => {
  assert.deepEqual(readAdminSummary({ users: 10, sessions: 21, roles: [{ role: "ADMIN", count: 1 }, { role: "USER", count: 9 }] }), {
    users: 10, sessions: 21, roles: [{ role: "ADMIN", count: 1 }, { role: "USER", count: 9 }],
  });
  assert.equal(readAdminSummary({ users: -1, sessions: 2, roles: [] }), null);
  assert.equal(readAdminSummary({ users: 1, sessions: "2", roles: [] }), null);
  assert.deepEqual(readAdminSummary({ users: 1, sessions: 2, roles: [{ role: "USER", count: 1 }, { role: "", count: 100 }] }), {
    users: 1, sessions: 2, roles: [{ role: "USER", count: 1 }],
  });
  assert.match(monitoringError(403, "summary"), /Administrator access is required/);
});

test("one failed or malformed metric does not hide successful metrics in the same refresh", async () => {
  const rows = await loadMonitoringMetrics(["process.uptime", "jvm.memory.used", "user.email"], {
    apiBase: "https://api.example.test",
    headers: { Authorization: "Bearer test-token" },
    fetchImpl: async (url) => {
      if (url.endsWith("process.uptime")) return { ok: true, json: async () => ({ measurements: [{ statistic: "VALUE", value: 120 }] }) };
      if (url.endsWith("jvm.memory.used")) return { ok: true, json: async () => { throw new Error("bad json"); } };
      throw new Error("unapproved metric should not be requested");
    },
  });

  assert.deepEqual(rows, [
    { name: "process.uptime", value: 120, unit: "" },
    { name: "jvm.memory.used", value: null, unit: "", unavailableReason: "Could not read this metric." },
  ]);
});
