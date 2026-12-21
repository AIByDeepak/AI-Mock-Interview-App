import test from "node:test";
import assert from "node:assert/strict";
import { buildSqlExecutionRequest, buildSqlExplainRequest, describeSqlExecution, MAX_SQL_QUERY_CHARS, MAX_SQL_SCHEMA_CHARS, SQL_EXECUTION_TIMEOUT_MS, sqlExecutionOutputSections } from "./sqlPlayground.mjs";

test("SQL request includes schema setup before the query and preserves stdin", () => {
  assert.deepEqual(buildSqlExecutionRequest({
    schema: "CREATE TABLE candidates(id INTEGER);",
    query: "SELECT id FROM candidates;",
    stdin: "unused runner input",
  }), {
    language: "sql",
    source: "CREATE TABLE candidates(id INTEGER);\n\nSELECT id FROM candidates;",
    stdin: "unused runner input",
  });
});

test("SQL request rejects empty query and schema/query/stdin over configured bounds", () => {
  assert.throws(() => buildSqlExecutionRequest({ query: "  " }), /Write a SQL query/);
  assert.throws(() => buildSqlExecutionRequest({ schema: "s".repeat(MAX_SQL_SCHEMA_CHARS + 1), query: "select 1" }), /Schema setup must fit/);
  assert.throws(() => buildSqlExecutionRequest({ query: "q".repeat(MAX_SQL_QUERY_CHARS + 1) }), /SQL query must fit/);
  assert.throws(() => buildSqlExecutionRequest({ schema: "s".repeat(10_000), query: "q".repeat(10_000) }), /combined/);
  assert.throws(() => buildSqlExecutionRequest({ query: "select 1", stdin: "x".repeat(4_001) }), /Standard input must fit/);
});

test("Explain plan prefixes the query, preserves schema/stdin, and enforces composed bounds", () => {
  assert.deepEqual(buildSqlExplainRequest({ schema: "CREATE TABLE t (id INTEGER);", query: "SELECT id FROM t;", stdin: "x" }), {
    language: "sql",
    source: "CREATE TABLE t (id INTEGER);\n\nEXPLAIN QUERY PLAN SELECT id FROM t;",
    stdin: "x",
  });
  assert.throws(() => buildSqlExplainRequest({ query: "q".repeat(MAX_SQL_QUERY_CHARS) }), /SQL query must fit/);
  assert.throws(() => buildSqlExplainRequest({ query: "  " }), /Write a SQL query before explaining/);
});

test("SQL status never claims success before final remote Accepted result", () => {
  assert.equal(describeSqlExecution({ status: "Accepted", exitCode: 0, completed: false, executedRemotely: true }).state, "pending");
  assert.equal(describeSqlExecution({ status: "Accepted", exitCode: 0, completed: true, executedRemotely: false }).state, "unconfirmed");
  assert.equal(describeSqlExecution({ status: "Accepted", exitCode: 0, completed: true, executedRemotely: true }).state, "success");
  assert.equal(describeSqlExecution({ status: "Runtime Error", exitCode: 1, completed: true, executedRemotely: true }).state, "completed");
});

test("SQL results expose stdout, stderr, compiler output, and runner message separately", () => {
  assert.deepEqual(sqlExecutionOutputSections({ stdout: "rows", stderr: "warning", compileOutput: "diagnostic", message: "runner note" }), [
    { label: "Standard output", value: "rows" },
    { label: "Standard error", value: "warning" },
    { label: "Compiler output", value: "diagnostic" },
    { label: "Runner message", value: "runner note" },
  ]);
  assert.deepEqual(sqlExecutionOutputSections({ stdout: "", stderr: "", compileOutput: "", message: "" }), []);
  assert.deepEqual(sqlExecutionOutputSections(null), []);
});

test("SQL sandbox request deadline matches the bounded coding execution window", () => {
  assert.equal(SQL_EXECUTION_TIMEOUT_MS, 20_000);
});
