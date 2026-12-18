/** Prevents an older asynchronous result from replacing state for newer user input. */
export function createLatestRequestGate() {
  let generation = 0;
  return {
    begin() { generation += 1; return generation; },
    invalidate() { generation += 1; },
    isCurrent(request) { return request === generation; },
  };
}
