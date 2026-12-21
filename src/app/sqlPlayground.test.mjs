import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SQL_SAMPLE_ONLY_NOTICE, sqlSampleState } from "./sqlPlayground.mjs";

const componentSource = readFileSync(new URL("./SqlPlayground.tsx", import.meta.url), "utf8");

test("SQL editor keeps edits as local sample state", () => {
  const sample = sqlSampleState("CREATE TABLE t (id INTEGER);", "SELECT id FROM t;", "");
  assert.deepEqual(sample, {
    schema: "CREATE TABLE t (id INTEGER);",
    query: "SELECT id FROM t;",
    stdin: "",
  });
  assert.match(componentSource, /useState/);
  assert.match(componentSource, /Reset example/);
});

test("SQL UI clearly discloses that execution and database connections are unavailable", () => {
  assert.match(SQL_SAMPLE_ONLY_NOTICE, /does not connect to a database/i);
  assert.match(SQL_SAMPLE_ONLY_NOTICE, /does not .*submit SQL/i);
  assert.match(componentSource, /SQL_SAMPLE_ONLY_NOTICE/);
  assert.match(componentSource, /does not execute queries or connect to a database/i);
});

test("SQL editor has no remote execution or database request path", () => {
  assert.doesNotMatch(componentSource, /requestAuthenticatedJson|fetch\s*\(|\/api\//);
  assert.doesNotMatch(componentSource, /Run SQL|Explain plan|remote runner/);
});
