"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Settings2, UserRound } from "lucide-react";
import { accountScopedPreference, createProfileLoadGate, parseAccountProfile, parseProfilePreferences, PROFILE_LOAD_TIMEOUT_MS, PROFILE_PREFERENCE_TIMEOUT_MS, profileLoadTimeoutError, buildProfilePreferenceUpdate, readDefaultInterviewLanguage } from "./profileSettingsModel.mjs";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { VOICE_LANGUAGE_OPTIONS } from "./voiceLanguages.mjs";
import { SESSION_REJECTED_MESSAGE } from "./authSession.mjs";
import styles from "./AccountSettingsStudio.module.css";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type AccountProfile = { id: string; email: string; role: string; createdAt: string; token: string };
type PreferenceStatus = "loading" | "ready" | "saving" | "error";

export default function AccountSettingsStudio({ token, onDefaultLanguageChange, onSessionRejected = () => {} }: { token: string; onDefaultLanguageChange: (language: string) => void; onSessionRejected?: (message: string) => void }) {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [defaultLanguage, setDefaultLanguage] = useState("English");
  const [preferenceOwnerToken, setPreferenceOwnerToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [preferenceStatus, setPreferenceStatus] = useState<PreferenceStatus>("loading");
  const [error, setError] = useState("");
  const [preferenceError, setPreferenceError] = useState("");
  const [retryLanguage, setRetryLanguage] = useState("");
  const [message, setMessage] = useState("");
  const requestGate = useRef(createProfileLoadGate());
  const preferenceSaveGate = useRef(createProfileLoadGate());
  const request = useRef<AbortController | null>(null);
  const preferenceSave = useRef<AbortController | null>(null);
  const languageChangeRef = useRef(onDefaultLanguageChange);
  const sessionRejectedRef = useRef(onSessionRejected);

  useEffect(() => { languageChangeRef.current = onDefaultLanguageChange; }, [onDefaultLanguageChange]);
  useEffect(() => { sessionRejectedRef.current = onSessionRejected; }, [onSessionRejected]);

  const loadProfile = useCallback(async () => {
    const requestId = requestGate.current.begin();
    request.current?.abort();
    request.current = null;
    preferenceSaveGate.current.invalidate();
    preferenceSave.current?.abort();
    preferenceSave.current = null;
    if (!token) {
      setProfile(null);
      setDefaultLanguage("English");
      setLoading(false);
      setPreferenceStatus("error");
      setPreferenceError("Sign in to view account settings.");
      setError("Sign in to view account settings.");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    setPreferenceStatus("loading");
    setPreferenceError("");
    setRetryLanguage("");
    setMessage("");
    setProfile(null);
    try {
      const accountValue = await requestAuthenticatedJson(fetch, `${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      }, () => sessionRejectedRef.current(SESSION_REJECTED_MESSAGE), PROFILE_LOAD_TIMEOUT_MS) as object;
      const account = parseAccountProfile(accountValue);
      if (!requestGate.current.isCurrent(requestId)) return;
      setProfile({ ...account, token });
      setLoading(false);

      try {
        const preferenceValue = await requestAuthenticatedJson(fetch, `${API_BASE}/api/profile/preferences`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          credentials: "omit",
          cache: "no-store",
          signal: controller.signal,
        }, () => sessionRejectedRef.current(SESSION_REJECTED_MESSAGE), PROFILE_PREFERENCE_TIMEOUT_MS) as object;
        const preferences = parseProfilePreferences(preferenceValue);
        if (!requestGate.current.isCurrent(requestId)) return;
        setDefaultLanguage(preferences.defaultInterviewLanguage);
        setPreferenceOwnerToken(token);
        languageChangeRef.current(preferences.defaultInterviewLanguage);
        setPreferenceStatus("ready");
        setPreferenceError("");
      } catch (cause) {
        if (!requestGate.current.isCurrent(requestId) || controller.signal.aborted) return;
        const fallback = cause instanceof TypeError
          ? "Could not reach the saved interview preference. Check your connection and retry."
          : cause instanceof Error ? cause.message : "Could not load the saved interview preference. Retry account settings.";
        let fallbackLanguage = "English";
        try { fallbackLanguage = readDefaultInterviewLanguage(window.localStorage, account.id); }
        catch { fallbackLanguage = "English"; }
        setDefaultLanguage(fallbackLanguage);
        setPreferenceOwnerToken(token);
        setPreferenceStatus("error");
        setPreferenceError(fallback);
      }
    } catch (cause) {
      if (!controller.signal.aborted && requestGate.current.isCurrent(requestId)) {
        setError(cause instanceof TypeError
          ? "Could not reach account settings. Check your connection and retry."
          : cause instanceof Error ? cause.message : profileLoadTimeoutError());
        setPreferenceStatus("error");
        setPreferenceError("Account preferences are unavailable until account details load.");
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (requestGate.current.isCurrent(requestId)) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const activeRequestGate = requestGate.current;
    const activePreferenceSaveGate = preferenceSaveGate.current;
    const timer = window.setTimeout(() => { void loadProfile(); }, 0);
    return () => {
      window.clearTimeout(timer);
      activeRequestGate.invalidate();
      activePreferenceSaveGate.invalidate();
      request.current?.abort();
      request.current = null;
      preferenceSave.current?.abort();
      preferenceSave.current = null;
    };
  }, [loadProfile]);

  async function updateLanguage(language: string) {
    const currentProfile = profile;
    if (!currentProfile || currentProfile.token !== token || preferenceStatus === "saving") return;
    let body: { defaultInterviewLanguage: string };
    try {
      body = buildProfilePreferenceUpdate(language);
    } catch (cause) {
      setPreferenceStatus("error");
      setPreferenceError(cause instanceof Error ? cause.message : "Choose a supported interview language.");
      return;
    }
    const requestId = preferenceSaveGate.current.begin();
    preferenceSave.current?.abort();
    const controller = new AbortController();
    preferenceSave.current = controller;
    setDefaultLanguage(language);
    setPreferenceOwnerToken(token);
    setRetryLanguage("");
    setPreferenceStatus("saving");
    setPreferenceError("");
    setMessage("");
    try {
      const result = await requestAuthenticatedJson(fetch, `${API_BASE}/api/profile/preferences`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
        body: JSON.stringify(body),
        signal: controller.signal,
      }, () => sessionRejectedRef.current(SESSION_REJECTED_MESSAGE), PROFILE_PREFERENCE_TIMEOUT_MS) as object;
      const preferences = parseProfilePreferences(result);
      if (!preferenceSaveGate.current.isCurrent(requestId) || currentProfile.token !== token) return;
      setDefaultLanguage(preferences.defaultInterviewLanguage);
      setPreferenceOwnerToken(token);
      setRetryLanguage("");
      languageChangeRef.current(preferences.defaultInterviewLanguage);
      setPreferenceStatus("ready");
      setMessage("Default interview language saved to your account.");
    } catch (cause) {
      if (!controller.signal.aborted && preferenceSaveGate.current.isCurrent(requestId)) {
        setRetryLanguage(language);
        setPreferenceStatus("error");
        setPreferenceError(cause instanceof TypeError
          ? "Could not save the language preference. Check your connection and retry."
          : cause instanceof Error ? cause.message : "Could not save the language preference. Retry.");
      }
    } finally {
      if (preferenceSave.current === controller) preferenceSave.current = null;
    }
  }

  const visibleProfile = profile?.token === token ? profile : null;
  const visibleLanguage = accountScopedPreference({ token, ownerToken: preferenceOwnerToken, language: defaultLanguage });
  const preferenceBusy = preferenceStatus === "loading" || preferenceStatus === "saving";
  return <section className={styles.root} aria-labelledby="account-settings-title">
    <header className={styles.heading}>
      <div><span className={styles.eyebrow}><Settings2 size={13} aria-hidden="true"/> PROFILE &amp; ACCOUNT</span><h1 id="account-settings-title">Account settings</h1><p>View your account details and set an interview preference that syncs across devices.</p></div>
    </header>
    <div className={styles.grid}>
      <section className={styles.card} aria-labelledby="account-profile-heading">
        <h2 id="account-profile-heading"><UserRound size={15} aria-hidden="true"/> Account profile</h2>
        {loading && <p role="status">Loading account details…</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {visibleProfile && <dl className={styles.profileList}>
          <div><dt>Email</dt><dd>{visibleProfile.email}</dd></div>
          <div><dt>Account role</dt><dd>{visibleProfile.role}</dd></div>
          {visibleProfile.createdAt && <div><dt>Account created</dt><dd>{new Date(visibleProfile.createdAt).toLocaleDateString()}</dd></div>}
        </dl>}
        {!loading && !visibleProfile && <button type="button" className={styles.retry} onClick={() => void loadProfile()}>Retry account details</button>}
        <p className={styles.note}>Profile details are read-only here. Email, password, and account role are not changed by this page.</p>
      </section>
      <section className={styles.card} aria-labelledby="account-preferences-heading">
        <h2 id="account-preferences-heading">Interview preference</h2>
        <label className={styles.preference}>Default interview language
          <select value={visibleLanguage} disabled={!visibleProfile || loading || preferenceBusy} onChange={(event) => void updateLanguage(event.target.value)}>
            {VOICE_LANGUAGE_OPTIONS.map((option) => <option key={option.language} value={option.language}>{option.label}</option>)}
          </select>
        </label>
        {preferenceStatus === "loading" && <p className={styles.status} role="status">Loading the saved account preference…</p>}
        {preferenceStatus === "saving" && <p className={styles.status} role="status">Saving language preference…</p>}
        {preferenceStatus === "error" && <div className={styles.error} role="alert"><p>{preferenceError}</p>{visibleProfile && (retryLanguage ? <button type="button" className={styles.retry} onClick={() => void updateLanguage(retryLanguage)} disabled={loading}>Retry saving language</button> : <button type="button" className={styles.retry} onClick={() => void loadProfile()} disabled={loading}>Retry saved preference</button>)}</div>}
        {message && preferenceStatus === "ready" && <p className={styles.status} role="status">{message}</p>}
        <p className={styles.note}>This preference is stored with your account and applies to future interviews. Changing it does not change an in-progress interview.</p>
      </section>
    </div>
  </section>;
}
