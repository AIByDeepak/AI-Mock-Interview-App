export function providerCredentialLabel(provider) {
  return provider?.configured || provider?.credentialState === "saved" ? "Credential saved" : "No saved credential";
}

export function providerInferenceLabel(provider) {
  if (!provider?.configured) return "Untested";
  const currentModelWasTested = typeof provider.inferenceTestedModel === "string"
    && provider.inferenceTestedModel.length > 0
    && provider.inferenceTestedModel === provider.model;
  if (!currentModelWasTested) return "Untested";

  if (provider.inferenceState === "billing_blocked") return "Billing blocked";
  if (provider.inferenceState === "rate_limited") return "Rate limited";
  if (provider.inferenceState === "unavailable") return "Unavailable";
  if (provider.inferenceState === "verified" && provider.inferenceVerified) return "Verified for selected model";
  return "Untested";
}

export function providerInferenceClass(provider) {
  const state = providerInferenceLabel(provider);
  if (state.startsWith("Verified")) return "verified";
  if (state === "Billing blocked") return "billing-blocked";
  if (state === "Rate limited") return "rate-limited";
  if (state === "Unavailable") return "unavailable";
  return "untested";
}
