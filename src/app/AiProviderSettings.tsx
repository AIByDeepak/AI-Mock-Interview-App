"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Check, ChevronDown, Eye, EyeOff, KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Trash2, Wifi } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
type Provider = { id: string; name: string; model: string; configured: boolean; active: boolean; family: string };

export default function AiProviderSettings({ token, onConfigured }: { token: string; onConfigured: (configured: boolean) => void }) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [selected, setSelected] = useState("openai");
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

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
    const items = await request("/api/ai/providers") as Provider[];
    setProviders(items);
    setModel(items.find((provider) => provider.id === selected)?.model ?? "");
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
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await request(`/api/ai/providers/${selected}`, { method: "POST", body: JSON.stringify({ apiKey, model: model || current?.model }) });
      setApiKey("");
      setShowApiKey(false);
      const result = await request(`/api/ai/providers/${selected}/test`, { method: "POST" }) as { connected: boolean; models: string[] };
      setModels(result.models); setNotice(`Connected securely. Found ${result.models.length} available models.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save or test this provider."); }
    finally { setBusy(false); }
  }

  async function discover() {
    setBusy(true); setError(""); setNotice("");
    try { const result = await request(`/api/ai/providers/${selected}/test`, { method: "POST" }) as { connected: boolean; models: string[] }; setModels(result.models); setNotice(`Connection successful. Found ${result.models.length} available models.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Provider connection failed."); }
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
    <div className="provider-layout">
      <div className="provider-list">{providers.map((provider) => <button type="button" key={provider.id} className={`provider-choice ${selected === provider.id ? "selected" : ""}`} onClick={() => { setSelected(provider.id); setModel(provider.model); setModels([]); setApiKey(""); setShowApiKey(false); setNotice(""); setError(""); }}><span className="provider-logo">{provider.name.slice(0, 1)}</span><span className="provider-choice-text"><b>{provider.name}</b><small>{provider.configured ? provider.model : "Not connected"}</small></span>{provider.active ? <span className="provider-active"><Check size={12}/> Active</span> : provider.configured ? <span className="provider-configured">Connected</span> : <ChevronDown size={14}/>}</button>)}</div>
      <section className="provider-card">
        <div className="provider-card-head"><div><div className="eyebrow">{current?.family === "anthropic" ? "ANTHROPIC MESSAGES API" : "SPRING AI · OPENAI-COMPATIBLE"}</div><h2>{current?.name ?? "Choose a provider"}</h2><p>Configure this provider for your account. Your setting takes effect immediately; no app restart is required.</p></div><span className={`provider-status ${current?.configured ? "connected" : ""}`}><i/>{current?.active ? "Active" : current?.configured ? "Connected" : "Not connected"}</span></div>
        <form onSubmit={configure} className="provider-form"><label>API key<span style={{position:"relative",display:"block"}}><input type={showApiKey ? "text" : "password"} autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={current?.configured ? "Saved securely · enter a new key to rotate" : "Paste your provider API key"} required minLength={8} maxLength={4096} style={{paddingRight:42}}/><button type="button" aria-label={showApiKey ? "Hide API key" : "Show API key"} aria-pressed={showApiKey} onClick={() => setShowApiKey((visible) => !visible)} disabled={!apiKey} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",border:0,background:"transparent",padding:4,color:"#74758a",display:"grid",placeItems:"center"}}><span className="sr-only">{showApiKey ? "Hide API key" : "Show API key"}</span>{showApiKey ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span><small>The key is transmitted only to this authenticated API over HTTPS. It is not stored in browser storage. After saving, the entry clears from this form.</small></label><label>Model name<input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Provider model ID" maxLength={160}/><small>Choose a model from discovery after connecting, or enter a provider model ID.</small></label><div className="provider-actions"><button className="button-primary" type="submit" disabled={busy || !apiKey}>{busy ? <LoaderCircle className="spin" size={15}/> : <KeyRound size={15}/>} {current?.configured ? "Save and test key" : "Connect and test"}</button>{current?.configured && <button type="button" className="provider-secondary" onClick={() => void discover()} disabled={busy}><RefreshCw size={14}/> Discover models</button>}</div></form>
        {models.length > 0 && <label className="provider-model-select">Available models<select value={models.includes(model) ? model : ""} onChange={(event) => void chooseModel(event.target.value)}><option value="" disabled>Select a discovered model</option>{models.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
        {error && <p className="provider-error" role="alert">{error}</p>}{notice && <p className="provider-success" role="status">{notice}</p>}
        {current?.configured && <div className="provider-footer"><span><Activity size={15}/> Requests use your selected model and this account’s key.</span><div>{!current.active && <button type="button" className="provider-secondary" onClick={() => void activate()} disabled={busy}><Wifi size={14}/> Make active</button>}<button type="button" className="provider-danger" onClick={() => void remove()} disabled={busy}><Trash2 size={14}/> Delete key</button></div></div>}
        <div className="provider-disclosure"><b>Provider support in this milestone</b><span>OpenAI, Gemini, Groq, OpenRouter, Anthropic, DeepSeek, and Mistral. Llama and Qwen model families are available when the selected provider exposes them. Ollama, arbitrary endpoints, model pricing and hard spending limits are not yet supported.</span></div>
      </section>
    </div>
  </div>;
}
