export const VOICE_LANGUAGE_OPTIONS = Object.freeze([
  Object.freeze({ locale: "en-US", label: "English" }),
  Object.freeze({ locale: "hi-IN", label: "Hindi" }),
  // Web Speech has no standardized Hinglish locale; en-IN is its locale for Indian English/code-switching.
  Object.freeze({ locale: "en-IN", label: "Hinglish (Indian English)" }),
]);

export function localeForVoiceLanguage(locale) {
  return VOICE_LANGUAGE_OPTIONS.find((option) => option.locale === locale)?.locale ?? "en-US";
}
