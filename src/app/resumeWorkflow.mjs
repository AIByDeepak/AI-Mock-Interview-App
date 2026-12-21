/** The structured ATS builder is a valid source when no imported/pasted resume exists. */
export function canOptimizeResume({ resumeText, draftText, jobDescription, canAnalyzeWithContext }) {
  return Boolean(canAnalyzeWithContext
    && (typeof resumeText === "string" && resumeText.trim() || typeof draftText === "string" && draftText.trim())
    && typeof jobDescription === "string" && jobDescription.trim());
}
