"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Check, ChevronDown, Eye, EyeOff, KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Trash2, Wifi } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Provider = { id: string; name: string; model: string; configured: boolean; active: boolean; family: string; allowFallback: boolean };
type Usage = { dailyLimit: number; serverMax: number; requestsUsed: number; requestsRemaining: number };

export default function AiProviderSettings({ token, onConfigured }: { token: string; onConfigured: (configured: boolean) => void }) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [dailyLimitInput, setDailyLimitInput] = useState("");
  const [selected, setSelected] = useState("openai");
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [inferenceTested, setInferenceTested] = useState<{ provider: string; model: string } | null>(null);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    if (init.body) headers.set("Content-Type", "application/json");
    const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || payload.message || `Request failed (${response.status})`);
    return payload;
  }, [token]);

  const load = useCallback(async () => {
    const [items, currentUsage] = await Promise.all([
      request("/api/ai/providers") as Promise<Provider[]>,
      request("/api/ai/usage") as Promise<Usage>,
    ]);
    setProviders(items);
    setUsage(currentUsage);
    setDailyLimitInput(String(currentUsage.dailyLimit));
    const selectedProvider = items.find((provider) => provider.id === selected);
    setModel(selectedProvider?.configured ? selectedProvider.model : "");
    onConfigured(items.some((item) => item.active));
  }, [onConfigured, request, selected]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void load().catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load provider settings."); });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [load]);

  const current = providers.find((provider) => provider.id === selected);

  async function configure(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice(""); setInferenceTested(null);
    try {
      await request(`/api/ai/providers/${selected}`, { method: "POST", body: JSON.stringify({ apiKey, model: current?.configured ? (model || current.model) : model }) });
      setApiKey("");
      setShowApiKey(false);
      const result = await request(`/api/ai/providers/${selected}/test`, { method: "POST" }) as { connected: boolean; models: string[] };
      setModels(result.models); setNotice(`Credential and model-catalog access succeeded. Found ${result.models.length} models; inference has not been tested.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save or test this provider."); }
    finally { setBusy(false); }
  }

  async function discover() {
    setBusy(true); setError(""); setNotice("");
    try { const result = await request(`/api/ai/providers/${selected}/test`, { method: "POST" }) as { connected: boolean; models: string[] }; setModels(result.models); setNotice(`Credential and model-catalog access succeeded. Found ${result.models.length} models; inference has not been tested.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Provider connection failed."); }
    finally { setBusy(false); }
  }

  async function testInference() {
    if (!current?.active || !window.confirm("This sends one short inference request to the active provider and counts toward your daily request cap. Your provider may charge usage. Continue?")) return;
    setBusy(true); setError(""); setNotice(""); setInferenceTested(null);
    try {
      const result = await request(`/api/ai/providers/${selected}/inference-test`, { method: "POST" }) as { provider: string };
      setInferenceTested({ provider: selected, model: current.model });
      setNotice(`One inference request succeeded directly with ${result.provider}. Provider usage may have been incurred.`);
      const currentUsage = await request("/api/ai/usage") as Usage;
      setUsage(currentUsage); setDailyLimitInput(String(currentUsage.dailyLimit));
    } catch (reason) { setInferenceTested(null); setError(reason instanceof Error ? reason.message : "Inference test failed."); }
    finally { setBusy(false); }
  }

  async function chooseModel(value: string) {
    setModel(value); setBusy(true); setError(""); setInferenceTested(null);
    try { await request(`/api/ai/providers/${selected}/model`, { method: "PUT", body: JSON.stringify({ model: value }) }); await load(); setNotice("Model selection saved."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save model selection."); }
    finally { setBusy(false); }
  }

  async function activate() {
    setBusy(true); setError(""); setInferenceTested(null);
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
    const requestedLimit = Number(dailyLimitInput);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || (usage && requestedLimit > usage.serverMax)) {
      setError(`Choose a whole number from 1 to ${usage?.serverMax ?? "the server maximum"}.`);
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const updated = await request("/api/ai/usage/limit", {
        method: "PUT", body: JSON.stringify({ dailyLimit: requestedLimit }),
      }) as Usage;
      setUsage(updated); setDailyLimitInput(String(updated.dailyLimit));
      setNotice("Daily request cap saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the daily request cap."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!window.confirm(`Delete the encrypted ${current?.name ?? "provider"} credential from your account?`)) return;
    setBusy(true); setError(""); setInferenceTested(null);
    try { await request(`/api/ai/providers/${selected}`, { method: "DELETE" }); setModels([]); setNotice("Provider credential deleted."); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete provider credential."); }
    finally { setBusy(false); }
  }

  return <div className="provider-settings">
    <div className="page-title"><div className="eyebrow">AI CONTROL CENTER</div><h1>AI providers &amp; API keys</h1><p>Connect your own provider credentials. Keys are encrypted by the backend and never sent back to this page.</p></div>
    <div className="provider-security-note"><ShieldCheck size={19}/><span><b>Encrypted per account</b><small>Your credential is encrypted at rest, scoped to your user account, and only shown once when you enter it. Provider traffic is sent from the InterviewOS backend.</small></span></div>
    <section className="provider-quota-card" aria-labelledby="provider-quota-title"><div><div className="eyebrow">REQUEST GUARDRAIL</div><h2 id="provider-quota-title">Daily AI request cap</h2><p>{usage ? `${usage.requestsUsed} requests used · ${usage.requestsRemaining} remaining today (UTC)` : "Loading today's request usage…"}</p></div><form onSubmit={(event) => void saveDailyLimit(event)}><label>Maximum requests per UTC day<input aria-label="Maximum AI requests per UTC day" type="number" min={1} max={usage?.serverMax ?? 100} step={1} value={dailyLimitInput} onChange={(event) => setDailyLimitInput(event.target.value)} disabled={busy || !usage} required/></label><button type="submit" className="provider-secondary" disabled={busy || !usage}>Save cap</button></form><small>This caps request count only. Token usage, model pricing, and dollar spend are not measured or capped here; check your provider’s billing controls.</small></section>
    <div className="provider-layout">
      <div className="provider-list">{providers.map((provider) => {
        const lastTestPassed = inferenceTested?.provider === provider.id && inferenceTested.model === provider.model;
        return <button type="button" key={provider.id} className={`provider-choice ${selected === provider.id ? "selected" : ""}`} onClick={() => { setSelected(provider.id); setModel(provider.configured ? provider.model : ""); setModels([]); setApiKey(""); setShowApiKey(false); setNotice(""); setError(""); }}><span className="provider-logo">{provider.name.slice(0, 1)}</span><span className="provider-choice-text"><b>{provider.name}</b><small>{provider.configured ? provider.model : "Not connected"}</small></span>{provider.active ? <span className={lastTestPassed ? "provider-active" : "provider-unverified"}>{lastTestPassed ? <Check size={12}/> : <Activity size={12}/>} {lastTestPassed ? "Inference test passed" : "Active · not tested"}</span> : provider.configured ? <span className="provider-configured">Credential saved</span> : <ChevronDown size={14}/>}</button>;
      })}</div>
      <section className="provider-card">
        <div className="provider-card-head"><div><div className="eyebrow">{current?.family === "anthropic" ? "ANTHROPIC MESSAGES API" : "SPRING AI · OPENAI-COMPATIBLE"}</div><h2>{current?.name ?? "Choose a provider"}</h2><p>Credential storage, model discovery, and inference are separate checks. Only a successful inference test verifies the selected model for this session.</p></div><span className={`provider-status ${current?.active ? inferenceTested?.provider === current.id && inferenceTested.model === current.model ? "verified" : "active" : current?.configured ? "saved" : ""}`}><i/>{current?.active ? inferenceTested?.provider === current.id && inferenceTested.model === current.model ? "Last inference test passed" : "Active · not tested" : current?.configured ? "Credential saved" : "Not connected"}</span></div>
        <form onSubmit={configure} className="provider-form"><label>API key<span style={{position:"relative",display:"block"}}><input type={showApiKey ? "text" : "password"} autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={current?.configured ? "Saved securely · enter a new key to rotate" : "Paste your provider API key"} required minLength={8} maxLength={4096} style={{paddingRight:42}}/><button type="button" aria-label={showApiKey ? "Hide API key" : "Show API key"} aria-pressed={showApiKey} onClick={() => setShowApiKey((visible) => !visible)} disabled={!apiKey} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",border:0,background:"transparent",padding:4,color:"#74758a",display:"grid",placeItems:"center"}}><span className="sr-only">{showApiKey ? "Hide API key" : "Show API key"}</span>{showApiKey ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span><small>The key is transmitted only to this authenticated API over HTTPS. It is not stored in browser storage. After saving, the entry clears from this form.</small></label><label>Model name<input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Provider model ID" maxLength={160}/><small>Choose a model from discovery after connecting, or enter a provider model ID.</small></label><div className="provider-actions"><button className="button-primary" type="submit" disabled={busy || !apiKey}>{busy ? <LoaderCircle className="spin" size={15}/> : <KeyRound size={15}/>} Save key and check model access</button>{current?.configured && <button type="button" className="provider-secondary" onClick={() => void discover()} disabled={busy}><RefreshCw size={14}/> Discover models</button>}</div></form>
        {models.length > 0 && <label className="provider-model-select">Available models<select value={models.includes(model) ? model : ""} onChange={(event) => void chooseModel(event.target.value)}><option value="" disabled>Select a discovered model</option>{models.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
        {error && <p className="provider-error" role="alert">{error}</p>}{notice && <p className="provider-success" role="status">{notice}</p>}
        {current?.configured && <div className="provider-footer"><span><Activity size={15}/> Catalog access and inference are separate checks.</span><div>{!current.active && <button type="button" className="provider-secondary" onClick={() => void activate()} disabled={busy}><Wifi size={14}/> Make active</button>}{current.active && <button type="button" className="provider-secondary" onClick={() => void testInference()} disabled={busy}><Activity size={14}/> Run one inference test</button>}<button type="button" className="provider-danger" onClick={() => void remove()} disabled={busy}><Trash2 size={14}/> Delete key</button></div></div>}
        {current?.configured && (current.id === "groq" || current.id === "gemini" || current.id === "openrouter") && <div className="provider-fallback-consent">
          <label><input type="checkbox" checked={current.allowFallback} onChange={(event) => void setFallbackConsent(event.target.checked)} disabled={busy}/><span><b>Allow this provider as an automatic fallback</b><small>{current.id === "openrouter" ? "OpenRouter is considered only if its current official model catalog reports exactly zero prompt, completion, and per-request rates for this selected model; missing, malformed, paid, or unavailable pricing metadata means no fallback. " : "May be used after transient provider failures or when Anthropic reports insufficient credits. "}This sends interview prompts to {current.name}. InterviewOS cannot cap token/dollar spend or verify any provider free quota; enable only if you attest this model is within your free quota or approved budget.</small></span></label>
        </div>}
        <div className="provider-disclosure"><b>Provider support in this milestone</b><span>OpenAI, Gemini, Groq, OpenRouter, Anthropic, DeepSeek, and Mistral. Llama and Qwen model families are available when the selected provider exposes them. Ollama, arbitrary endpoints, model pricing and hard spending limits are not yet supported.</span></div>
      </section>
    </div>
  </div>;
}
