import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createSkillExecutionLifecycle, skillAccountExecutionView } from "./skillExecutionLifecycle.mjs";
import { buildSkillInputPayload, normalizeSkillInputSchema } from "./skillInputModel.mjs";

const source = readFileSync(new URL("./SkillStudio.tsx", import.meta.url), "utf8");

test("starting a newer skill request aborts and invalidates the older generation", () => {
  const lifecycle = createSkillExecutionLifecycle();
  const oldRequest = lifecycle.begin();
  const nextRequest = lifecycle.begin();

  assert.equal(oldRequest.signal.aborted, true);
  assert.equal(lifecycle.isCurrent(oldRequest.generation), false);
  assert.equal(lifecycle.finish(oldRequest.generation), false);
  assert.equal(lifecycle.isCurrent(nextRequest.generation), true);
  assert.equal(lifecycle.finish(nextRequest.generation), true);
});

test("unmount or selection invalidation aborts the request and prevents stale completion", () => {
  const lifecycle = createSkillExecutionLifecycle();
  const request = lifecycle.begin();

  lifecycle.invalidate();

  assert.equal(request.signal.aborted, true);
  assert.equal(lifecycle.isCurrent(request.generation), false);
  assert.equal(lifecycle.finish(request.generation), false);
});

test("skill output and loading state are scoped to the account that started the request", () => {
  assert.deepEqual(skillAccountExecutionView({
    token: "token-a", loading: true, loadingToken: "token-a", result: "Private feedback", resultToken: "token-a",
  }), { loading: true, result: "Private feedback", error: "" });
  assert.deepEqual(skillAccountExecutionView({
    token: "token-b", loading: true, loadingToken: "token-a", result: "Private feedback", resultToken: "token-a",
  }), { loading: false, result: "", error: "" });
  assert.deepEqual(skillAccountExecutionView({
    token: "", loading: true, loadingToken: "token-a", result: "Private feedback", resultToken: "token-a",
  }), { loading: false, result: "", error: "" });
  assert.equal(skillAccountExecutionView({
    token: "token-b", loading: false, loadingToken: "", result: "", resultToken: "",
    error: "Account A failed", errorToken: "token-a",
  }).error, "");
  assert.match(source, /useEffect\(\(\) => \{\s*lifecycle\.invalidate\(\);\s*\}, \[token, lifecycle\]\)/);
  assert.match(source, /skillAccountExecutionView\(\{ token, loading, loadingToken, result, resultToken, error, errorToken \}\)/);
  assert.match(source, /<pre>\{accountExecution\.result\}<\/pre>/);
  assert.match(source, /\{accountExecution\.error && <p/);
});

test("SkillStudio gates result/error/busy updates and aborts when skill selection changes", () => {
  assert.match(source, /signal: request\.signal/);
  assert.match(source, /if \(!lifecycle\.isCurrent\(request\.generation\)\) return;/);
  assert.match(source, /if \(lifecycle\.finish\(request\.generation\)\) setLoading\(false\)/);
  assert.match(source, /useEffect\(\(\) => \(\) => lifecycle\.invalidate\(\)/);
  assert.match(source, /cancelExecution\(\); setSelectedId\(skill\.id\)/);
  assert.match(source, /setSelectedId\(skill\.id\); setFieldValues\(\{\}\)/);
});

test("skill input schemas produce bounded typed fields and reject missing or invalid values", () => {
  const schema = { type: "object", required: ["role", "years"], properties: {
    role: { type: "string", title: "Target role", maxLength: 40 },
    years: { type: "number" },
    level: { type: "string", enum: ["junior", "senior"] },
  } };
  assert.equal(normalizeSkillInputSchema(schema).length, 3);
  assert.deepEqual(buildSkillInputPayload(schema, { role: "Backend Engineer", years: "4", level: "senior" }).input,
    { role: "Backend Engineer", years: 4, level: "senior" });
  assert.match(buildSkillInputPayload(schema, { role: "", years: "4" }).error, /Target role is required/);
  assert.match(buildSkillInputPayload(schema, { role: "Backend", years: "many" }).error, /valid number/);
  assert.match(buildSkillInputPayload(schema, { role: "x".repeat(41), years: "4" }).error, /character limit/);
  assert.match(buildSkillInputPayload({ ...schema, properties: { ...schema.properties, years: { type: "number", minimum: 1, maximum: 8 } } }, { role: "Backend", years: "9" }).error, /at most 8/);
});

test("numeric schema bounds are reflected in the native form control", () => {
  assert.match(source, /type="number" min=\{field\.minimum\} max=\{field\.maximum\} step="any"/);
});

test("all 50 skill manifests define distinct valid one-line bounded JSON input schemas", () => {
  const directory = new URL("../../backend/src/main/resources/skills/", import.meta.url);
  const names = readdirSync(directory).filter((name) => name.endsWith(".md"));
  assert.equal(names.length, 50);
  const schemas = names.map((name) => {
    const manifest = readFileSync(join(new URL(directory).pathname, name), "utf8");
    const line = manifest.split("\n").find((entry) => entry.startsWith("inputSchema: "));
    assert.ok(line, `${name} has an inputSchema`);
    const raw = line.slice("inputSchema: ".length);
    const schema = JSON.parse(raw);
    assert.equal(schema.type, "object");
    assert.ok(schema.properties && Object.keys(schema.properties).length >= 2);
    assert.ok(schema.required.length >= 1);
    for (const definition of Object.values(schema.properties)) {
      assert.ok(["string", "number", "boolean"].includes(definition.type));
      if (definition.type === "string") {
        const boundedLength = Number.isInteger(definition.maxLength) && definition.maxLength >= 1 && definition.maxLength <= 20_000;
        const boundedEnum = Array.isArray(definition.enum) && definition.enum.length > 0 && definition.enum.length <= 20
          && definition.enum.every((value) => typeof value === "string" && value.length > 0 && value.length <= 100);
        assert.ok(boundedLength || boundedEnum, `${name} has an unbounded string property`);
      }
    }
    return raw;
  });
  assert.equal(new Set(schemas).size, 50);
});

test("skills with generic object schemas keep a bounded freeform input and explain the fallback", () => {
  assert.equal(normalizeSkillInputSchema({ type: "object" }), null);
  assert.deepEqual(buildSkillInputPayload({ type: "object" }, {}, "  review this answer  "), { ok: true, input: "review this answer" });
  assert.match(buildSkillInputPayload({ type: "object" }, {}, " ").error, /Add an interview scenario/);
  assert.match(source, /This catalog entry declares only a generic object input/);
  assert.match(source, /inputSchema\?: unknown/);
  assert.match(source, /Authorization: `Bearer \$\{token\}`/);
});
