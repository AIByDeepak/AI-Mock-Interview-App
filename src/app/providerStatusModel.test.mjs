import test from "node:test";
import assert from "node:assert/strict";
import { providerCredentialLabel, providerInferenceClass, providerInferenceLabel } from "./providerStatusModel.mjs";

const base = {
  configured: true,
  credentialState: "saved",
  active: true,
  model: "model-current",
  inferenceState: "untested",
  inferenceVerified: false,
  inferenceTestedModel: "",
  circuitState: "closed",
};

test("credential catalog access is distinct from user-triggered inference verification", () => {
  assert.equal(providerCredentialLabel(base), "Credential saved");
  assert.equal(providerInferenceLabel(base), "Untested");
  assert.equal(providerInferenceClass(base), "untested");
  assert.equal(providerCredentialLabel({ configured: false, credentialState: "missing" }), "No saved credential");
});

test("only successful inference for the currently selected model is verified", () => {
  const provider = { ...base, inferenceState: "verified", inferenceVerified: true, inferenceTestedModel: "model-current" };
  assert.equal(providerInferenceLabel(provider), "Verified for selected model");
  assert.equal(providerInferenceClass(provider), "verified");
  assert.doesNotMatch(providerInferenceLabel(provider), /operational/i);

  assert.equal(providerInferenceLabel({ ...provider, model: "model-next" }), "Untested");
  assert.equal(providerInferenceLabel({ ...provider, inferenceVerified: false }), "Untested");
});

test("sanitized provider failures apply only to the model that was tested", () => {
  for (const [state, expected] of [
    ["billing_blocked", "Billing blocked"],
    ["rate_limited", "Rate limited"],
    ["unavailable", "Unavailable"],
  ]) {
    const provider = { ...base, inferenceState: state, inferenceTestedModel: "model-current" };
    assert.equal(providerInferenceLabel(provider), expected);
    assert.equal(providerInferenceClass(provider), state.replaceAll("_", "-"));
    assert.equal(providerInferenceLabel({ ...provider, model: "different-model" }), "Untested");
  }
});
