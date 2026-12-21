import { MAX_SOURCE_CHARS, MAX_STDIN_CHARS, normalizeCodingExecutionResult } from "./codingDraft.mjs";

export const MAX_SQL_SCHEMA_CHARS = 10_000;
export const MAX_SQL_QUERY_CHARS = 10_000;
export const SQL_EXECUTION_TIMEOUT_MS = 20_000;

/** Build only the bounded request accepted by the authenticated SQL sandbox. */
export function buildSqlExecutionRequest({ schema = "", query = "", stdin = "" } = {}) {
  if (typeof schema !== "string" || typeof query !== "string" || typeof stdin !== "string") {
    throw new Error("Schema, query, and standard input must be text.");
  }
  if (schema.length > MAX_SQL_SCHEMA_CHARS) throw new Error(`Schema setup must fit within ${MAX_SQL_SCHEMA_CHARS.toLocaleString("en-US")} characters.`);
  if (query.length > MAX_SQL_QUERY_CHARS) throw new Error(`SQL query must fit within ${MAX_SQL_QUERY_CHARS.toLocaleString("en-US")} characters.`);
  if (!query.trim()) throw new Error("Write a SQL query before running it.");
  if (stdin.length > MAX_STDIN_CHARS) throw new Error(`Standard input must fit within ${MAX_STDIN_CHARS.toLocaleString("en-US")} characters.`);
  const source = [schema.trim(), query.trim()].filter(Boolean).join("\n\n");
  if (source.length > MAX_SOURCE_CHARS) throw new Error(`Schema and query must fit within ${MAX_SOURCE_CHARS.toLocaleString("en-US")} characters combined.`);
  return { language: "sql", source, stdin };
}

/** Build a bounded SQLite plan request without changing the user's stored query. */
export function buildSqlExplainRequest({ schema = "", query = "", stdin = "" } = {}) {
  if (typeof query !== "string" || !query.trim()) throw new Error("Write a SQL query before explaining its plan.");
  return buildSqlExecutionRequest({ schema, query: `EXPLAIN QUERY PLAN ${query.trim()}`, stdin });
}

/** A successful label is possible only after a completed remote result says Accepted/exit 0. */
export function describeSqlExecution(payload) {
  const result = normalizeCodingExecutionResult(payload);
  if (!result.executedRemotely) return { ...result, state: "unconfirmed", label: "Remote execution was not confirmed." };
  if (!result.completed) return { ...result, state: "pending", label: "The remote runner has not returned a final result." };
  if (result.successful) return { ...result, state: "success", label: "SQL run completed successfully." };
  return { ...result, state: "completed", label: `SQL run completed with status: ${result.status}.` };
}

/** Keep independent runner channels visible so stdout cannot mask compile/runtime failures. */
export function sqlExecutionOutputSections(result) {
  if (!result || typeof result !== "object") return [];
  return [
    ["Standard output", result.stdout],
    ["Standard error", result.stderr],
    ["Compiler output", result.compileOutput],
    ["Runner message", result.message],
  ].filter(([, value]) => typeof value === "string" && value.length > 0)
    .map(([label, value]) => ({ label, value }));
}
