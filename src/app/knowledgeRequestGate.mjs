export function createKnowledgeRequestGate() {
  let generation = 0;
  let ownerToken = "";

  return {
    begin(token) {
      ownerToken = token;
      generation += 1;
      return generation;
    },
    isCurrent(requestId, token) {
      return requestId === generation && token === ownerToken;
    },
    invalidate() {
      generation += 1;
      ownerToken = "";
    },
  };
}
