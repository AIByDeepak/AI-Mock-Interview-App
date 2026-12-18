"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { cancelSpeechOutput, isExpectedSpeechCancellation, releaseSpeechRecognition } from "./voiceLifecycle.mjs";
import { localeForVoiceLanguage, VOICE_LANGUAGE_OPTIONS } from "./voiceLanguages.mjs";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = Event & { resultIndex: number; results: ArrayLike<RecognitionResult> };
type RecognitionErrorEvent = Event & { error: string };
type BrowserRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionConstructor = new () => BrowserRecognition;
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

type Props = {
  canSpeak: boolean;
  reply: string;
  onTranscript: (text: string) => void;
};

export default function InterviewVoiceControls({ canSpeak, reply, onTranscript }: Props) {
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [language, setLanguage] = useState("en-US");
  const [voiceNotice, setVoiceNotice] = useState("");
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const recognition = useRef<BrowserRecognition | null>(null);
  const lastSpokenReply = useRef("");

  function stopListening() {
    const current = recognition.current;
    recognition.current = null;
    releaseSpeechRecognition(current, "stop");
    setListening(false);
  }

  function startListening() {
    if (recognition.current) return;
    const browser = window as SpeechWindow;
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice("Speech input is not supported in this browser. Type your answer instead.");
      return;
    }
    try {
      const instance = new Recognition();
      instance.lang = localeForVoiceLanguage(language);
      instance.continuous = true;
      instance.interimResults = false;
      instance.onresult = (event) => {
        const transcript = Array.from(event.results)
          .slice(event.resultIndex)
          .filter((result) => result.isFinal)
          .map((result) => result[0]?.transcript.trim() ?? "")
          .filter(Boolean)
          .join(" ");
        if (transcript) onTranscript(transcript);
      };
      instance.onerror = (event) => {
        setVoiceNotice(event.error === "not-allowed"
          ? "Microphone permission was denied. Allow microphone access or type your answer."
          : event.error === "audio-capture"
            ? "No usable microphone was found. Connect or select a microphone, then retry."
          : `Speech input stopped (${event.error}). You can retry or type your answer.`);
        if (recognition.current === instance) {
          recognition.current = null;
          setListening(false);
          releaseSpeechRecognition(instance, "abort");
        }
      };
      instance.onend = () => {
        if (recognition.current === instance) {
          recognition.current = null;
          setListening(false);
        }
      };
      recognition.current = instance;
      setVoiceNotice("");
      instance.start();
      if ("speechSynthesis" in window) cancelSpeechOutput(window.speechSynthesis);
      lastSpokenReply.current = reply;
      setListening(true);
    } catch {
      const current = recognition.current;
      recognition.current = null;
      releaseSpeechRecognition(current, "abort");
      setListening(false);
      setVoiceNotice("Could not start speech input. Check microphone permission or type your answer.");
    }
  }

  useEffect(() => {
    if (listening) {
      if ("speechSynthesis" in window) cancelSpeechOutput(window.speechSynthesis);
      lastSpokenReply.current = reply;
      return;
    }
    if (!canSpeak || !speechAvailable || !speakReplies || !reply.trim() || lastSpokenReply.current === reply) return;
    lastSpokenReply.current = reply;
    const utterance = new SpeechSynthesisUtterance(reply);
    utterance.lang = localeForVoiceLanguage(language);
    utterance.onerror = (event) => {
      if (!isExpectedSpeechCancellation(event.error)) setVoiceNotice("Spoken reply failed in this browser. You can still read the interviewer response.");
    };
    window.speechSynthesis.speak(utterance);
    return () => { cancelSpeechOutput(window.speechSynthesis); };
  }, [canSpeak, language, listening, reply, speakReplies, speechAvailable]);

  useEffect(() => {
    const handle = window.setTimeout(() => setSpeechAvailable("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined"), 0);
    return () => window.clearTimeout(handle);
  }, []);

  useEffect(() => () => {
    const current = recognition.current;
    recognition.current = null;
    releaseSpeechRecognition(current, "abort");
    if ("speechSynthesis" in window) cancelSpeechOutput(window.speechSynthesis);
  }, []);

  return <div className="voice-controls" aria-label="Voice interview controls">
    <label className="voice-language">Speech language
      <select value={language} onChange={(event) => { stopListening(); setLanguage(event.target.value); }}>
        {VOICE_LANGUAGE_OPTIONS.map((option) => <option key={option.locale} value={option.locale}>{option.label}</option>)}
      </select>
    </label>
    <button type="button" className={`device-toggle ${listening ? "device-active" : ""}`} aria-pressed={listening} onClick={listening ? stopListening : startListening}>
      {listening ? <MicOff size={15}/> : <Mic size={15}/>} {listening ? "Stop listening" : "Answer by voice"}
    </button>
    <button type="button" className={`device-toggle ${speakReplies ? "device-active" : ""}`} aria-pressed={speakReplies} disabled={!canSpeak || !speechAvailable} title={!canSpeak ? "Configure an AI provider to enable spoken interviewer replies" : !speechAvailable ? "Spoken replies are not supported in this browser" : undefined} onClick={() => { setVoiceNotice(""); setSpeakReplies((value) => !value); }}>
      {speakReplies ? <VolumeX size={15}/> : <Volume2 size={15}/>} {speakReplies ? "Voice replies on" : "Hear interviewer"}
    </button>
    <small className="voice-privacy">Speech recognition may be processed by your browser provider. Audio is not uploaded to or stored by InterviewOS.</small>
    {!speechAvailable && <small className="voice-privacy">Spoken replies are not supported in this browser; interviewer text remains available.</small>}
    {voiceNotice && <p className="device-error" role="status">{voiceNotice}</p>}
  </div>;
}
