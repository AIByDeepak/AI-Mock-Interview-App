/** Validate AI output before the room advances or clears a candidate response. */
export function requireInterviewRoomResponse(payload, stage) {
  const response = typeof payload?.response === "string" ? payload.response.trim() : "";
  if (response) return response;

  if (stage === "opening") {
    throw new Error("The AI provider returned an empty opening question. Retry the opening question; your session is still saved.");
  }
  throw new Error("The AI provider returned an empty follow-up. Your answer is still in the response box; try sending it again.");
}
