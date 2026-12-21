import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountScopedPreference, buildProfilePreferenceUpdate, createProfileLoadGate, DEFAULT_INTERVIEW_LANGUAGE, mergeAccountInterviewPreference, parseAccountProfile, parseProfilePreferences, PROFILE_LOAD_TIMEOUT_MS, PROFILE_PREFERENCE_TIMEOUT_MS, profileLoadError, profileLoadTimeoutError, profilePreferenceStorageKey, readDefaultInterviewLanguage, saveDefaultInterviewLanguage } from "./profileSettingsModel.mjs";

const componentSource = readFileSync(new URL("./AccountSettingsStudio.tsx", import.meta.url), "utf8");
const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), values };
}

test("default language preferences are saved under a per-account browser key", () => {
  const store = storage();
  const ownerAKey = profilePreferenceStorageKey("user-a");
  assert.notEqual(ownerAKey, profilePreferenceStorageKey("user-b"));
  assert.equal(readDefaultInterviewLanguage(store, "user-a"), DEFAULT_INTERVIEW_LANGUAGE);
  assert.equal(saveDefaultInterviewLanguage(store, "user-a", "Hindi"), "Hindi");
  assert.equal(readDefaultInterviewLanguage(store, "user-a"), "Hindi");
  assert.equal(readDefaultInterviewLanguage(store, "user-b"), "English");
  assert.throws(() => saveDefaultInterviewLanguage(store, "user-a", "French"), /supported interview language/);
  assert.throws(() => saveDefaultInterviewLanguage(store, "", "Hindi"), /signed-in account/);
});

test("invalid stored language values safely fall back to English", () => {
  const store = storage();
  store.setItem(profilePreferenceStorageKey("user-a"), "<script>");
  assert.equal(readDefaultInterviewLanguage(store, "user-a"), "English");
});

test("profile payload validation accepts the existing read-only API shape only", () => {
  assert.deepEqual(parseAccountProfile({ id: "user-a", email: "a@example.test", role: "USER", created_at: "2026-12-20T00:00:00Z" }), {
    id: "user-a", email: "a@example.test", role: "USER", createdAt: "2026-12-20T00:00:00Z",
  });
  assert.throws(() => parseAccountProfile({ email: "a@example.test" }), /incomplete/);
  assert.equal(parseAccountProfile({ id: "user-a", email: "a@example.test", role: "USER", created_at: "invalid" }).createdAt, "");
});

test("account preferences accept only the server's canonical language allowlist", () => {
  assert.deepEqual(parseProfilePreferences({ defaultInterviewLanguage: "Hindi", updatedAt: "2026-12-21T00:00:00Z" }), {
    defaultInterviewLanguage: "Hindi",
  });
  assert.deepEqual(parseProfilePreferences({ defaultInterviewLanguage: "English" }), { defaultInterviewLanguage: "English" });
  assert.deepEqual(buildProfilePreferenceUpdate("Hinglish"), { defaultInterviewLanguage: "Hinglish" });
  assert.throws(() => parseProfilePreferences({ defaultInterviewLanguage: "French" }), /invalid/);
  assert.throws(() => parseProfilePreferences({}), /invalid/);
  assert.throws(() => buildProfilePreferenceUpdate("en"), /supported interview language/);
});

test("profile preference values are hidden unless loaded for the active account token", () => {
  assert.equal(accountScopedPreference({ token: "token-a", ownerToken: "token-a", language: "Hindi" }), "Hindi");
  assert.equal(accountScopedPreference({ token: "token-b", ownerToken: "token-a", language: "Hindi" }), "English");
  assert.equal(accountScopedPreference({ token: "token-b", ownerToken: "token-b", language: "French" }), "English");
  assert.equal(accountScopedPreference({ token: "", ownerToken: "token-a", language: "Hindi" }), "English");
  assert.match(componentSource, /accountScopedPreference\(\{ token, ownerToken: preferenceOwnerToken, language: defaultLanguage \}\)/);
  assert.match(componentSource, /setPreferenceOwnerToken\(token\)/);
  assert.match(componentSource, /value=\{visibleLanguage\}/);
});

test("saved account language wins while an unsaved account retains its previous device preference", () => {
  assert.deepEqual(mergeAccountInterviewPreference({ defaultInterviewLanguage: "English", updatedAt: null }, "Hindi"), {
    defaultInterviewLanguage: "Hindi", needsMigration: true,
  });
  assert.deepEqual(mergeAccountInterviewPreference({ defaultInterviewLanguage: "English", updatedAt: "2026-12-21T00:00:00Z" }, "Hindi"), {
    defaultInterviewLanguage: "English", needsMigration: false,
  });
  assert.deepEqual(mergeAccountInterviewPreference({ defaultInterviewLanguage: "English" }, "unsupported"), {
    defaultInterviewLanguage: "English", needsMigration: false,
  });
});

test("profile request errors are actionable and do not expose response bodies", () => {
  assert.match(profileLoadError(401), /sign-in has expired/i);
  assert.match(profileLoadError(403), /not allowed/i);
  assert.match(profileLoadError(503), /HTTP 503/);
});

test("token changes invalidate stale profile loads", () => {
  const gate = createProfileLoadGate();
  const oldAccount = gate.begin();
  gate.invalidate();
  const newAccount = gate.begin();
  assert.equal(gate.isCurrent(oldAccount), false);
  assert.equal(gate.isCurrent(newAccount), true);
});

test("profile loading times out with an actionable retry state", () => {
  assert.equal(PROFILE_LOAD_TIMEOUT_MS, 8_000);
  assert.equal(PROFILE_PREFERENCE_TIMEOUT_MS, 8_000);
  assert.match(profileLoadTimeoutError(), /retry/i);
  assert.match(componentSource, /requestAuthenticatedJson\(fetch, `\$\{API_BASE\}\/api\/auth\/me`/);
  assert.match(componentSource, /signal: controller\.signal/);
  assert.match(componentSource, /PROFILE_LOAD_TIMEOUT_MS/);
  assert.match(componentSource, /Retry account details/);
});

test("profile reads are authenticated, no-store and stale-account guarded", () => {
  assert.match(componentSource, /requestAuthenticatedJson\(fetch, `\$\{API_BASE\}\/api\/auth\/me`/);
  assert.match(componentSource, /Authorization: `Bearer \$\{token\}`/);
  assert.match(componentSource, /credentials: "omit"/);
  assert.match(componentSource, /cache: "no-store"/);
  assert.match(componentSource, /requestGate\.current\.isCurrent\(requestId\)/);
  assert.match(componentSource, /activeRequestGate\.invalidate\(\)/);
  assert.match(componentSource, /profile\?\.token === token/);
});

test("language interaction only saves supported account-local preferences and has clear feedback", () => {
  assert.equal(PROFILE_PREFERENCE_TIMEOUT_MS, 8_000);
  assert.match(componentSource, /\/api\/profile\/preferences/);
  assert.match(componentSource, /method: "PUT"/);
  assert.match(componentSource, /buildProfilePreferenceUpdate\(language\)/);
  assert.match(componentSource, /disabled=\{!visibleProfile \|\| loading \|\| preferenceBusy\}/);
  assert.match(componentSource, /languageChangeRef\.current\(preferences\.defaultInterviewLanguage\)/);
  assert.match(componentSource, /Loading the saved account preference/);
  assert.match(componentSource, /Saving language preference/);
  assert.match(componentSource, /Retry saved preference/);
  assert.match(componentSource, /setRetryLanguage\(language\)/);
  assert.match(componentSource, /onClick=\{\(\) => void updateLanguage\(retryLanguage\)\}/);
  assert.match(componentSource, /Retry saving language/);
  assert.match(componentSource, /role="status"/);
  assert.match(componentSource, /role="alert"/);
  assert.match(componentSource, /stored with your account/);
});

test("signed-in initialization loads the account language before future interview setup and rejects stale tokens", () => {
  assert.match(pageSource, /loadAccountDefaultLanguage\(savedToken, profile\.id, preferenceController\.signal/);
  assert.match(pageSource, /loadAccountDefaultLanguage\(payload\.accessToken, profile\.id/);
  assert.match(pageSource, /window\.localStorage\.getItem\("interviewos-token"\) !== savedToken/);
  assert.match(pageSource, /onSessionRejected=\{handleSessionRejected\}/);
  assert.match(pageSource, /credentials: "omit"/);
  assert.match(pageSource, /cache: "no-store"/);
  assert.match(pageSource, /mergeAccountInterviewPreference\(value, defaultLanguageForUser\(userId\)\)/);
  assert.match(pageSource, /method: "PUT"/);
  assert.match(componentSource, /onSessionRejected\?: \(message: string\) => void/);
});

test("preference load failure retains the device fallback without overwriting app-wide language", () => {
  const store = storage();
  saveDefaultInterviewLanguage(store, "user-a", "Hindi");
  assert.equal(readDefaultInterviewLanguage(store, "user-a"), "Hindi");
  assert.match(componentSource, /fallbackLanguage = readDefaultInterviewLanguage\(window\.localStorage, account\.id\)/);
  const preferenceFailure = componentSource.slice(componentSource.indexOf('} catch (cause) {'), componentSource.indexOf('} catch (cause) {', componentSource.indexOf('} catch (cause) {') + 1));
  assert.doesNotMatch(preferenceFailure, /languageChangeRef\.current\("English"\)/);
});
