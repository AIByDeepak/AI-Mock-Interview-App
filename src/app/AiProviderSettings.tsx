"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Eye, EyeOff, KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Trash2, Wifi } from "lucide-react";
import { providerCredentialLabel, providerInferenceClass, providerInferenceLabel } from "./providerStatusModel.mjs";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { createProviderSettingsLoadLifecycle, observeProviderSettingsLoads } from "./providerSettingsLoadLifecycle.mjs";
import { isCurrentProviderOperation, isCurrentProviderSession } from "./providerSession.mjs";
import { parseProviderUsage, providerUsageView, PROVIDER_SETTINGS_TIMEOUT_MS, PROVIDER_WAKE_HINT_DELAY_MS } from "./providerSettingsUsage.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Provider = { id: string; name: string; model: string; configured: boolean; active: boolean; family: string; allowFallback: boolean; credentialState: "missing" | "saved"; selectionState: "inactive" | "active"; inferenceState: "untested" | "verified" | "unavailable" | "rate_limited" | "billing_blocked"; inferenceVerified: boolean; inferenceTestedModel: string; inferenceTestedAt: string; circuitState: "closed" | "open" | "half_open" };
type Usage = { dailyLimit: number; serverMax: number; requestsUsed: number; requestsRemaining: number };
type SettingsLoadResult<T> = { status: "fulfilled"; value: T } | { status: "rejected"; reason: unknown };

export default function AiProviderSettings({ token, onConfigured, onSessionRejected }: { token: string; onConfigured: (configured: boolean) => void; onSessionRejected: (message: string) => void }) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageStatus, setUsageStatus] = useState<"loading" | "ready" | "error">("loading");
  const [usageWakeHint, setUsageWakeHint] = useState(false);
  const [usageError, setUsageError] = useState("");
  const [usageOwnerToken, setUsageOwnerToken] = useState("");
  const [dailyLimitInput, setDailyLimitInput] = useState("");
  const [usageSaveState, setUsageSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [usageSaveMessage, setUsageSaveMessage] = useState("");
  const [selected, setSelected] = useState("openai");
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loadLifecycle] = useState(() => createProviderSettingsLoadLifecycle());
  const currentToken = useRef(token);

  useEffect(() => { currentToken.current = token; }, [token]);

  const request = useCallback(async (path: string, init: RequestInit = {}, timeoutMs = 12_000) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    if (init.body) headers.set("Content-Type", "application/json");
    return requestAuthenticatedJson(fetch, `${API_BASE}${path}`, { ...init, headers }, (message: string) => {
      if (isCurrentProviderSession(token, currentToken.current)) onSessionRejected(message);
    }, timeoutMs);
  }, [onSessionRejected, token]);

  const load = useCallback(async () => {
    const generation = loadLifecycle.begin();
    setUsageStatus("loading");
    setUsageWakeHint(false);
    setUsageError("");
    await observeProviderSettingsLoads({
      providersPromise: request("/api/ai/providers", { signal: generation.signal }, PROVIDER_SETTINGS_TIMEOUT_MS) as Promise<Provider[]>,
      usagePromise: request("/api/ai/usage", { signal: generation.signal }, PROVIDER_SETTINGS_TIMEOUT_MS) as Promise<Usage>,
      isCurrent: () => loadLifecycle.isCurrent(generation.generation),
      onProviders: (result: SettingsLoadResult<Provider[]>) => {
        if (result.status === "fulfilled") {
          const items = result.value as Provider[];
          setProviders(items);
          const selectedProvider = items.find((provider) => provider.id === selected);
          setModel(selectedProvider?.configured ? selectedProvider.model : "");
          onConfigured(items.some((item) => item.active));
          setError("");
        } else {
          setProviders([]);
          onConfigured(false);
          setError(result.reason instanceof Error ? result.reason.message : "Could not load provider settings.");
        }
      },
      onUsage: (result: SettingsLoadResult<Usage>) => {
        if (result.status === "fulfilled") {
          const currentUsage = result.value as Usage;
          setUsage(currentUsage);
          setUsageOwnerToken(token);
          setDailyLimitInput(String(currentUsage.dailyLimit));
          setUsageStatus("ready");
        } else {
          setUsage(null);
          setUsageOwnerToken(token);
          setDailyLimitInput("");
          setUsageStatus("error");
          setUsageError(result.reason instanceof Error ? result.reason.message : "Could not load daily request usage.");
        }
      },
    });
    loadLifecycle.finish(generation.generation);
  }, [loadLifecycle, onConfigured, request, selected, token]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void load().catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load provider settings."); });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); loadLifecycle.invalidate(); };
  }, [load, loadLifecycle]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setProviders([]);
      setUsage(null);
      setUsageOwnerToken("");
      setUsageStatus("loading");
      setUsageWakeHint(false);
      setDailyLimitInput("");
      setUsageSaveState("idle");
      setUsageSaveMessage("");
      setModels([]);
      setModel("");
      setApiKey("");
      setError("");
      setUsageError("");
      setBusy(false);
      onConfigured(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [onConfigured, token]);

  useEffect(() => {
    if (usageStatus !== "loading") return;
    const timer = window.setTimeout(() => setUsageWakeHint(true), PROVIDER_WAKE_HINT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [usageStatus, token]);

  const current = providers.find((provider) => provider.id === selected);
  const visibleUsage = providerUsageView({ ownerToken: usageOwnerToken, currentToken: token, status: usageStatus, usage, error: usageError });

  async function configure(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedToken = token;
    const submittedProvider = selected;
    const isCurrent = () => isCurrentProviderOperation(submittedToken, currentToken.current, submittedProvider, selected);
    setBusy(true); setError(""); setNotice("");
    try {
      await request(`/api/ai/providers/${selected}`, { method: "POST", body: JSON.stringify({ apiKey, model: current?.configured ? (model || current.model) : model }) });
      if (!isCurrent()) return;
      setApiKey("");
      setShowApiKey(false);
      const result = await request(`/api/ai/providers/${selected}/test`, { method: "POST" }) as { connected: boolean; models: string[] };
      if (!isCurrent()) return;
      setModels(result.models); setNotice(`Credential and model-catalog access succeeded. Found ${result.models.length} models; inference has not been tested.`);
      await load();
    } catch (reason) { if (isCurrent()) setError(reason instanceof Error ? reason.message : "Could not save or test this provider."); }
    finally { if (isCurrent()) setBusy(false); }
  }

  async function discover() {
    const submittedToken = token;
    const submittedProvider = selected;
    const isCurrent = () => isCurrentProviderOperation(submittedToken, currentToken.current, submittedProvider, selected);
    setBusy(true); setError(""); setNotice("");
    try { const result = await request(`/api/ai/providers/${selected}/test`, { method: "POST" }) as { connected: boolean; models: string[] }; if (!isCurrent()) return; setModels(result.models); setNotice(`Credential and model-catalog access succeeded. Found ${result.models.length} models; inference has not been tested.`); }
    catch (reason) { if (isCurrent()) setError(reason instanceof Error ? reason.message : "Provider connection failed."); }
    finally { if (isCurrent()) setBusy(false); }
  }

  async function testInference() {
    if (!current?.active || !window.confirm("This sends one short inference request to the active provider and counts toward your daily request cap. Your provider may charge usage. Continue?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request(`/api/ai/providers/${selected}/inference-test`, { method: "POST" }) as { provider: string; state: string };
      setNotice(`One inference request succeeded directly with ${result.provider}. Provider usage may have been incurred.`);
      await load();
    } catch (reason) {
      await load().catch(() => undefined);
      setError(reason instanceof Error ? reason.message : "Inference test failed.");
    }
    finally { setBusy(false); }
  }

  async function chooseModel(value: string) {
    setModel(value); setBusy(true); setError("");
    try { await request(`/api/ai/providers/${selected}/model`, { method: "PUT", body: JSON.stringify({ model: value }) }); await load(); setNotice("Model selection saved."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save model selection."); }
    finally { setBusy(false); }
  }

  async function activate() {
    setBusy(true); setError("");
    try { await request(`/api/ai/providers/${selected}/active`, { method: "PUT", body: JSON.stringify({ active: true }) }); await load(); setNotice(`${current?.name ?? "Provider"} is now active for your interviews.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not activate provider."); }
    finally { setBusy(false); }
  }

  async function setFallbackConsent(allowed: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      await request(`/api/ai/providers/${selected}/fallback`, { method: "PUT", body: JSON.stringify({ allowed }) });
      await load();
      setNotice(allowed ? "Fallback consent saved. This provider may receive interview prompts after an eligible failure." : "Fallback consent cleared.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update fallback consent."); }
    finally { setBusy(false); }
  }

  async function saveDailyLimit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedToken = token;
    const requestedLimit = Number(dailyLimitInput);
    if (usageStatus !== "ready" || !usage) {
      setUsageSaveState("error");
      setUsageSaveMessage("Daily request usage is unavailable. Retry loading it before saving the cap.");
      return;
    }
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > usage.serverMax) {
      setUsageSaveState("error");
      setUsageSaveMessage(`Choose a whole number from 1 to ${usage.serverMax}.`);
      return;
    }
    setUsageSaveState("saving"); setUsageSaveMessage("");
    setBusy(true); setError(""); setNotice("");
    try {
      const updated = parseProviderUsage(await request("/api/ai/usage/limit", {
        method: "PUT", body: JSON.stringify({ dailyLimit: requestedLimit }),
      }));
      if (!isCurrentProviderSession(submittedToken, currentToken.current)) return;
      setUsage(updated); setDailyLimitInput(String(updated.dailyLimit));
      setUsageSaveState("saved");
    } catch (reason) {
      if (isCurrentProviderSession(submittedToken, currentToken.current)) {
        setUsageSaveState("error");
        setUsageSaveMessage(reason instanceof Error ? reason.message : "Could not save the daily request cap.");
      }
    } finally {
      if (isCurrentProviderSession(submittedToken, currentToken.current)) setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete the encrypted ${current?.name ?? "provider"} credential from your account?`)) return;
    setBusy(true); setError("");
    try { await request(`/api/ai/providers/${selected}`, { method: "DELETE" }); setModels([]); setNotice("Provider credential deleted."); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete provider credential."); }
    finally { setBusy(false); }
  }

  return <div className="provider-settings">
    <div className="page-title"><div className="eyebrow">AI CONTROL CENTER</div><h1>AI providers &amp; API keys</h1><p>Connect your own provider credentials. Keys are encrypted by the backend and never sent back to this page.</p></div>
    <div className="provider-security-note"><ShieldCheck size={19}/><span><b>Encrypted per account</b><small>Your credential is encrypted at rest, scoped to your user account, and only shown once when you enter it. Provider traffic is sent from the InterviewOS backend.</small></span></div>
    <section className="provider-quota-card" aria-labelledby="provider-quota-title"><div><div className="eyebrow">REQUEST GUARDRAIL</div><h2 id="provider-quota-title">Daily AI request cap</h2><p aria-live="polite">{visibleUsage.status === "loading" ? usageWakeHint ? "Waiting for the API to wake from inactivity…" : "Loading today's request usage…" : visibleUsage.status === "error" ? `Usage unavailable: ${visibleUsage.error}` : visibleUsage.usage ? `${visibleUsage.usage.requestsUsed} requests used · ${visibleUsage.usage.requestsRemaining} remaining today (UTC)` : "Daily usage is unavailable."}</p>{visibleUsage.status === "loading" && usageWakeHint && <small>The free backend may take a few minutes to start. This request is bounded and will show a retry option if the service does not respond.</small>}{visibleUsage.status === "error" && <button type="button" className="provider-secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={14}/> Retry usage</button>}</div><form onSubmit={(event) => void saveDailyLimit(event)}><label>Maximum requests per UTC day<input aria-label="Maximum AI requests per UTC day" type="number" min={1} max={visibleUsage.usage?.serverMax ?? 100} step={1} value={visibleUsage.usage ? dailyLimitInput : ""} onChange={(event) => { setDailyLimitInput(event.target.value); setUsageSaveState("idle"); setUsageSaveMessage(""); }} disabled={busy || visibleUsage.status !== "ready" || !visibleUsage.usage} required/></label><button type="submit" className="provider-secondary" disabled={busy || visibleUsage.status !== "ready" || !visibleUsage.usage}>{usageSaveState === "saving" ? "Saving…" : "Save cap"}</button></form>{usageSaveState !== "idle" && <p className={usageSaveState === "error" ? "provider-error" : "provider-success"} role={usageSaveState === "error" ? "alert" : "status"} aria-live="polite">{usageSaveState === "saving" ? "Saving daily request cap…" : usageSaveState === "saved" ? "Daily request cap saved." : usageSaveMessage}</p>}<small>This caps request count only. Token usage, model pricing, and dollar spend are not measured or capped here; check your provider’s billing controls.</small></section>
    <div className="provider-layout">
      <div className="provider-list">{providers.map((provider) => <button type="button" key={provider.id} className={`provider-choice ${selected === provider.id ? "selected" : ""}`} onClick={() => { setSelected(provider.id); setModel(provider.configured ? provider.model : ""); setModels([]); setApiKey(""); setShowApiKey(false); setNotice(""); setError(""); setBusy(false); }}><span className="provider-logo">{provider.name.slice(0, 1)}</span><span className="provider-choice-text"><b>{provider.name}</b><small>{provider.model}</small></span><span className="provider-state-stack"><span className={`provider-state-chip ${provider.configured ? "connected" : "missing"}`}>{providerCredentialLabel(provider)}</span><span className={`provider-state-chip ${providerInferenceClass(provider)}`}>Inference · {providerInferenceLabel(provider)}</span></span></button>)}</div>
      <section className="provider-card">
        <div className="provider-card-head"><div><div className="eyebrow">{current?.family === "anthropic" ? "ANTHROPIC MESSAGES API" : "SPRING AI · OPENAI-COMPATIBLE"}</div><h2>{current?.name ?? "Choose a provider"}</h2><p>Credential storage, model discovery, and inference are separate checks. Only a successful user-triggered inference test verifies this exact model, and it may incur provider usage.</p></div>{current && <div className="provider-status-stack"><span className={`provider-state-chip ${current.configured ? "connected" : "missing"}`}>Credential · {providerCredentialLabel(current)}</span><span className={`provider-state-chip ${providerInferenceClass(current)}`}>Inference · {providerInferenceLabel(current)}</span></div>}</div>
        {current?.inferenceTestedAt && <p className="provider-last-inference">Latest user-triggered inference test: {current.inferenceState.replaceAll("_", " ")} · model {current.inferenceTestedModel} · {new Date(current.inferenceTestedAt).toLocaleString()}</p>}
        {current?.configured && <p className="provider-circuit-note">Circuit breaker: {current.circuitState.replaceAll("_", " ")}. This is shared provider health state and does not initiate a provider request.</p>}
        <form onSubmit={configure} className="provider-form"><label>API key<span style={{position:"relative",display:"block"}}><input type={showApiKey ? "text" : "password"} autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={current?.configured ? "Saved securely · enter a new key to rotate" : "Paste your provider API key"} required minLength={8} maxLength={4096} style={{paddingRight:42}}/><button type="button" aria-label={showApiKey ? "Hide API key" : "Show API key"} aria-pressed={showApiKey} onClick={() => setShowApiKey((visible) => !visible)} disabled={!apiKey} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",border:0,background:"transparent",padding:4,color:"#74758a",display:"grid",placeItems:"center"}}><span className="sr-only">{showApiKey ? "Hide API key" : "Show API key"}</span>{showApiKey ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span><small>The key is transmitted only to this authenticated API over HTTPS. It is not stored in browser storage. After saving, the entry clears from this form.</small></label><label>Model name<input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Provider model ID" maxLength={160}/><small>Choose a model from discovery after connecting, or enter a provider model ID.</small></label><div className="provider-actions"><button className="button-primary" type="submit" disabled={busy || !apiKey}>{busy ? <LoaderCircle className="spin" size={15}/> : <KeyRound size={15}/>} Save key and check model access</button>{current?.configured && <button type="button" className="provider-secondary" onClick={() => void discover()} disabled={busy}><RefreshCw size={14}/> Discover models</button>}</div></form>
        {models.length > 0 && <label className="provider-model-select">Available models<select value={models.includes(model) ? model : ""} onChange={(event) => void chooseModel(event.target.value)}><option value="" disabled>Select a discovered model</option>{models.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
        {models.length > 0 && current?.configured && !models.includes(current.model) && <p className="provider-error" role="alert">The saved model is not in the provider’s current discovered catalog. Select a currently returned model to continue.</p>}
        {error && <p className="provider-error" role="alert">{error}</p>}{notice && <p className="provider-success" role="status">{notice}</p>}
        {current?.configured && <div className="provider-footer"><span><Activity size={15}/> Catalog access and inference are separate checks.</span><div>{!current.active && <button type="button" className="provider-secondary" onClick={() => void activate()} disabled={busy}><Wifi size={14}/> Make active</button>}{current.active && <button type="button" className="provider-secondary" onClick={() => void testInference()} disabled={busy}><Activity size={14}/> Run one inference test</button>}<button type="button" className="provider-danger" onClick={() => void remove()} disabled={busy}><Trash2 size={14}/> Delete key</button></div></div>}
        {current?.configured && (current.id === "groq" || current.id === "gemini" || current.id === "openrouter") && <div className="provider-fallback-consent">
          <label><input type="checkbox" checked={current.allowFallback} onChange={(event) => void setFallbackConsent(event.target.checked)} disabled={busy}/><span><b>Allow this provider as an automatic fallback</b><small>{current.id === "openrouter" ? "OpenRouter is considered only if its current official model catalog reports exactly zero prompt, completion, and per-request rates for this selected model; missing, malformed, paid, or unavailable pricing metadata means no fallback. " : "May be used after transient provider failures or recognized Anthropic billing/credit blocks. "}This sends interview prompts to {current.name}. Key, permission, and model-selection errors do not trigger fallback. InterviewOS cannot verify your quota or cap token/dollar spend; enable only if you attest this account is on a non-billable free tier and this selected model is within that tier&apos;s free quota. Do not enable paid fallback.</small></span></label>
        </div>}
        <div className="provider-disclosure"><b>Provider support in this milestone</b><span>OpenAI, Gemini, Groq, OpenRouter, Anthropic, DeepSeek, and Mistral. Llama and Qwen model families are available when the selected provider exposes them. Ollama, arbitrary endpoints, model pricing and hard spending limits are not yet supported.</span></div>
      </section>
    </div>
  </div>;
}
