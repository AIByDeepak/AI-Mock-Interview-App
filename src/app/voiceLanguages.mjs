export const VOICE_LANGUAGE_OPTIONS = Object.freeze([
  Object.freeze({ language: "English", locale: "en-US", label: "English" }),
  Object.freeze({ language: "Hindi", locale: "hi-IN", label: "Hindi" }),
  // Web Speech has no standardized Hinglish locale; en-IN is its locale for Indian English/code-switching.
  Object.freeze({ language: "Hinglish", locale: "en-IN", label: "Hinglish (Indian English)" }),
]);

export function localeForVoiceLanguage(locale) {
  return VOICE_LANGUAGE_OPTIONS.find((option) => option.locale === locale)?.locale ?? "en-US";
}

export function localeForInterviewLanguage(language) {
  return VOICE_LANGUAGE_OPTIONS.find((option) => option.language.toLowerCase() === String(language ?? "").toLowerCase()
    || option.locale.toLowerCase() === String(language ?? "").toLowerCase())?.locale ?? "en-US";
}

export function interviewLanguageForLocale(locale) {
  return VOICE_LANGUAGE_OPTIONS.find((option) => option.locale === locale)?.language ?? "English";
}
