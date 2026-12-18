import test from "node:test";
import assert from "node:assert/strict";
import { formatMonitoringValue, monitoringError, readAdminSummary, readMetricValue, supportedMetricNames } from "./adminMonitoringModel.mjs";

test("exposes only the small approved metric set from the actuator catalog", () => {
  assert.deepEqual(supportedMetricNames(["jvm.memory.used", "user.email", "system.cpu.usage", "custom.secret", "interviewos.admin.summary.requests", "interviewos.admin.summary.duration"]), ["jvm.memory.used", "system.cpu.usage", "interviewos.admin.summary.requests", "interviewos.admin.summary.duration"]);
  assert.deepEqual(supportedMetricNames(undefined), []);
});

test("renders unavailable empty measurements without inventing values", () => {
  assert.deepEqual(readMetricValue({ measurements: [{ statistic: "COUNT", value: 9 }], baseUnit: "bytes" }), { value: null, unit: "bytes" });
  assert.equal(formatMonitoringValue("process.uptime", null), "Unavailable");
  assert.equal(formatMonitoringValue("jvm.memory.used", 1048576), "1 MB");
  assert.equal(formatMonitoringValue("system.cpu.usage", 0.123), "12.3%");
});

test("gives clear access denied and service error states", () => {
  assert.match(monitoringError(403, "metrics"), /Administrator access is required/);
  assert.equal(monitoringError(503, "health"), "Could not read platform health.");
  assert.equal(monitoringError(500, "metrics"), "Could not load platform metrics.");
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
