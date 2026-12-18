import test from "node:test";
import assert from "node:assert/strict";
import { formatMonitoringValue, monitoringError, readMetricValue, supportedMetricNames } from "./adminMonitoringModel.mjs";

test("exposes only the small approved metric set from the actuator catalog", () => {
  assert.deepEqual(supportedMetricNames(["jvm.memory.used", "user.email", "system.cpu.usage", "custom.secret"]), ["jvm.memory.used", "system.cpu.usage"]);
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
