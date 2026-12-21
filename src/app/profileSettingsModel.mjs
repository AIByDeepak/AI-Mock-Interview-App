import { VOICE_LANGUAGE_OPTIONS } from "./voiceLanguages.mjs";

export const DEFAULT_INTERVIEW_LANGUAGE = "English";
export const PROFILE_LOAD_TIMEOUT_MS = 8_000;
export const PROFILE_PREFERENCE_TIMEOUT_MS = 8_000;
const allowedLanguages = new Set(VOICE_LANGUAGE_OPTIONS.map(({ language }) => language));

export function profilePreferenceStorageKey(userId) {
  if (typeof userId !== "string" || !userId.trim()) return "";
  return `interviewos-account-preferences-v1-${encodeURIComponent(userId.trim())}`;
}

export function readDefaultInterviewLanguage(storage, userId) {
  const key = profilePreferenceStorageKey(userId);
  if (!key) return DEFAULT_INTERVIEW_LANGUAGE;
  const saved = storage.getItem(key);
  return allowedLanguages.has(saved) ? saved : DEFAULT_INTERVIEW_LANGUAGE;
}

export function saveDefaultInterviewLanguage(storage, userId, language) {
  const key = profilePreferenceStorageKey(userId);
  if (!key) throw new Error("A signed-in account is required to save this preference.");
  if (!allowedLanguages.has(language)) throw new Error("Choose a supported interview language.");
  storage.setItem(key, language);
  return language;
}

export function parseProfilePreferences(value) {
  if (!value || typeof value !== "object" || !allowedLanguages.has(value.defaultInterviewLanguage)) {
    throw new Error("The saved interview preference was invalid. Retry account settings.");
  }
  return { defaultInterviewLanguage: value.defaultInterviewLanguage };
}

/** Preserve a previously saved device preference only when the account has never stored one. */
export function mergeAccountInterviewPreference(value, localLanguage) {
  const account = parseProfilePreferences(value);
  const explicitlySaved = typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));
  if (!explicitlySaved && allowedLanguages.has(localLanguage)) {
    return { defaultInterviewLanguage: localLanguage, needsMigration: localLanguage !== account.defaultInterviewLanguage };
  }
  return { ...account, needsMigration: false };
}

export function buildProfilePreferenceUpdate(language) {
  if (!allowedLanguages.has(language)) throw new Error("Choose a supported interview language.");
  return { defaultInterviewLanguage: language };
}

/** Only expose a preference value to the token that loaded or saved it. */
export function accountScopedPreference({ token, ownerToken, language }) {
  return token && token === ownerToken && allowedLanguages.has(language)
    ? language
    : DEFAULT_INTERVIEW_LANGUAGE;
}

export function profileLoadError(status) {
  if (status === 401) return "Your sign-in has expired. Sign in again to view account settings.";
  if (status === 403) return "This account is not allowed to view these settings.";
  return `Could not load account settings (HTTP ${Number.isFinite(status) ? status : "unknown"}). Retry when the API is available.`;
}

export function profileLoadTimeoutError() {
  return "Account details took too long to load. Check your connection and retry.";
}

export function parseAccountProfile(value) {
  if (!value || typeof value !== "object" || typeof value.id !== "string" || !value.id
    || typeof value.email !== "string" || !value.email || typeof value.role !== "string") {
    throw new Error("The account profile response was incomplete. Retry account settings.");
  }
  return { id: value.id, email: value.email, role: value.role,
    createdAt: typeof value.created_at === "string" && Number.isFinite(Date.parse(value.created_at)) ? value.created_at : "" };
}

export function createProfileLoadGate() {
  let generation = 0;
  return {
    begin() { return ++generation; },
    invalidate() { generation += 1; },
    isCurrent(request) { return request === generation; },
  };
}
