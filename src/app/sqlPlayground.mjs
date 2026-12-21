export const SQL_SAMPLE_ONLY_NOTICE = "SQL execution is unavailable. This page is a local sample editor; it does not connect to a database or submit SQL to a remote runner.";

export function sqlSampleState(schema, query, stdin) {
  return { schema, query, stdin };
}
