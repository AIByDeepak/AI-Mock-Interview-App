"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { beginVoiceTurn, browserSpeechInputFallback, canApplyRecognitionResult, canApplyVoiceResult, collectNewFinalSpeechSegments, createHandsFreeOpeningGate, createPushToTalkController, createRecognitionRestartController, createSpeechOutputController, createVoiceMediaRequestController, createVoiceTurnLifecycle, handsFreeRecognitionRestartDelay, hasBrowserSpeechRecognition, keepCurrentVoiceStreamOrStop, recognitionActivityState, recognitionUnavailableAction, releaseSpeechRecognition, replyEffectAction, shouldAutoSubmitRecognizedTranscript, shouldOfferHandsFreeSpeechRecovery, shouldOfferSpeechRetry, shouldReplayAfterSpeechCancellation, shouldReplaySpokenReply, shouldRestartAfterSpeechError, shouldResumeHandsFreeAfterSpeech, shouldStopManualCaptureForReply, shouldStopVoiceForInputModeChange, speechReplyToggleAction, startSpeechRecognitionAfterBargeIn, stopSpeechRecognitionAndCollectFinalResult } from "./voiceLifecycle.mjs";
import { interviewLanguageForLocale, localeForInterviewLanguage, VOICE_LANGUAGE_OPTIONS } from "./voiceLanguages.mjs";
import { MAX_CLOUD_AUDIO_BYTES, transcribeCloudAudio } from "./cloudVoiceTranscription.mjs";
import { createVoiceSilenceSubmitter } from "./voiceSilenceSubmit.mjs";
import { acquireMediaStream, DEVICE_MEDIA_REQUEST_TIMEOUT_MS, microphoneCaptureConstraints } from "./deviceSetupLifecycle.mjs";
import { isMicrophonePermissionDenied, isSpeechRecognitionPermissionDenied } from "./microphonePermission.mjs";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = Event & { resultIndex: number; results: ArrayLike<RecognitionResult> };
type RecognitionErrorEvent = Event & { error: string };
type BrowserRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onstart: (() => void) | null;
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
  accessToken?: string;
  sessionId?: string;
  interviewLanguage?: string;
  onInterviewLanguageChange?: (language: string) => void | Promise<void>;
  languageChangePending?: boolean;
  onVoiceSubmit?: (transcript: string) => Promise<string | void>;
  onVoiceStateChange?: (state: "idle" | "listening" | "thinking" | "speaking") => void;
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

export default function InterviewVoiceControls({ canSpeak, reply, onTranscript, accessToken = "", sessionId = "", interviewLanguage = "English", onInterviewLanguageChange, languageChangePending = false, onVoiceSubmit, onVoiceStateChange }: Props) {
  const [listening, setListening] = useState(false);
  const [inputMode, setInputMode] = useState<"browser" | "cloud">("browser");
  const [cloudRecording, setCloudRecording] = useState(false);
  const [cloudStarting, setCloudStarting] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [autoConversation, setAutoConversation] = useState(false);
  const [pushToTalk] = useState(createPushToTalkController);
  const pushToTalkRef = useRef(pushToTalk);
  const [pushToTalkActive, setPushToTalkActive] = useState(false);
  const [microphonePermissionBlocked, setMicrophonePermissionBlocked] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [speechRetryForReply, setSpeechRetryForReply] = useState("");
  const [localInterviewLanguage, setLocalInterviewLanguage] = useState(interviewLanguage);
  const [voiceNotice, setVoiceNotice] = useState("");
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [recognitionAvailable, setRecognitionAvailable] = useState(false);
  const recognition = useRef<BrowserRecognition | null>(null);
  const stoppingRecognition = useRef<BrowserRecognition | null>(null);
  const listeningRef = useRef(false);
  const restartController = useRef<ReturnType<typeof createRecognitionRestartController> | null>(null);
  const speechOutput = useRef<ReturnType<typeof createSpeechOutputController> | null>(null);
  const openingGate = useRef(createHandsFreeOpeningGate());
  const voiceTurnLifecycle = useRef(createVoiceTurnLifecycle());
  const voiceIdentity = useRef({ accessToken, sessionId });
  const lastSpokenReply = useRef("");
  const lastCompletedSpokenReply = useRef("");
  const recorder = useRef<MediaRecorder | null>(null);
  const microphoneStream = useRef<MediaStream | null>(null);
  const cloudCaptureRequest = useRef(createVoiceMediaRequestController());
  const cloudMediaAcquisition = useRef<AbortController | null>(null);
  const cloudRequestPending = useRef(false);
  const componentMounted = useRef(false);
  const audioChunks = useRef<Blob[]>([]);
  const autoConversationRef = useRef(false);
  const voiceTurnRef = useRef(onVoiceSubmit);
  const stateCallbackRef = useRef(onVoiceStateChange);
  const autoReplyPending = useRef(false);
  const speakRepliesRef = useRef(speakReplies);
  const selectedInterviewLanguage = onInterviewLanguageChange ? interviewLanguage : localInterviewLanguage;
  const voiceLocale = localeForInterviewLanguage(selectedInterviewLanguage);
  const speechInputFallback = browserSpeechInputFallback(recognitionAvailable);
  const languageRef = useRef(voiceLocale);
  const replyRef = useRef(reply);
  const onTranscriptRef = useRef(onTranscript);
  const startListeningRef = useRef<() => void>(() => {});
  const submitVoiceTurnRef = useRef<(transcript: string) => Promise<void>>(async () => {});
  const setVoiceState = useCallback((state: "idle" | "listening" | "thinking" | "speaking") => {
    stateCallbackRef.current?.(state);
  }, []);

  const speakAutoReply = useCallback((text: string) => {
    if (!speechOutput.current) return Promise.resolve({ status: "unavailable" as const });
    lastCompletedSpokenReply.current = "";
    setSpeechRetryForReply("");
    return speechOutput.current.speak(text, {
      lang: languageRef.current,
      onStart: () => setVoiceState("speaking"),
      onEnd: () => { lastCompletedSpokenReply.current = text; setVoiceState("idle"); },
      onError: (event: { error?: string }) => {
        if (shouldOfferSpeechRetry(event.error ?? "synthesis-failed")) {
          setVoiceNotice("Spoken reply failed in this browser. Retry playback or continue with the text response.");
          setSpeechRetryForReply(text);
        }
        setVoiceState("idle");
      },
    });
  }, [setVoiceState]);

  const scheduleHandsFreeListening = useCallback((delayMs = 150) => {
    restartController.current?.schedule(
      () => autoConversationRef.current && !openingGate.current.isWaiting(),
      () => startListeningRef.current(),
      delayMs,
    );
  }, []);

  const continueHandsFreeAfterSpeech = useCallback((text: string, status: string) => {
    autoReplyPending.current = false;
    if (!autoConversationRef.current) return;
    if (shouldResumeHandsFreeAfterSpeech({ status, autoConversation: true, speakReplies: speakRepliesRef.current })) {
      scheduleHandsFreeListening(handsFreeRecognitionRestartDelay({ speechPlaybackEnded: status === "ended" && speakRepliesRef.current }));
      return;
    }
    if (shouldOfferHandsFreeSpeechRecovery({ status, speakReplies: speakRepliesRef.current })) {
      setVoiceNotice("The AI follow-up was not played to completion. Retry playback or continue with text; listening is paused so you do not miss the question.");
      setSpeechRetryForReply(text);
    }
    setVoiceState("idle");
  }, [scheduleHandsFreeListening, setVoiceState]);

  const continueHandsFreeAfterOpening = useCallback((text: string) => {
    if (!autoConversationRef.current) return;
    const output = speechOutput.current;
    if (speakRepliesRef.current && text.trim() && output) {
      if (lastSpokenReply.current === text && output.hasPending()) {
        if (output.isSpeaking()) setVoiceState("speaking");
        void output.waitForCurrent().then((result) => {
          if (!autoConversationRef.current) return;
          if (shouldReplayAfterSpeechCancellation({
            status: result.status,
            text,
            lastSpoken: lastSpokenReply.current,
            lastCompleted: lastCompletedSpokenReply.current,
            speakReplies: speakRepliesRef.current,
          })) {
            lastCompletedSpokenReply.current = "";
            autoReplyPending.current = true;
            void speakAutoReply(text).then((playback) => {
              continueHandsFreeAfterSpeech(text, playback.status);
            });
            return;
          }
          continueHandsFreeAfterSpeech(text, result.status);
        });
        return;
      }
      if (shouldReplaySpokenReply({ text, lastSpoken: lastSpokenReply.current, lastCompleted: lastCompletedSpokenReply.current, hasPending: output.hasPending() })) {
        lastSpokenReply.current = text;
        lastCompletedSpokenReply.current = "";
        autoReplyPending.current = true;
        void speakAutoReply(text).then((playback) => {
          continueHandsFreeAfterSpeech(text, playback.status);
        });
        return;
      }
    }
    scheduleHandsFreeListening(handsFreeRecognitionRestartDelay({
      speechPlaybackEnded: Boolean(speakRepliesRef.current && text.trim() && lastCompletedSpokenReply.current === text),
    }));
  }, [continueHandsFreeAfterSpeech, scheduleHandsFreeListening, setVoiceState, speakAutoReply]);

  const submitVoiceTurn = useCallback(async (transcript: string) => {
    const turnId = beginVoiceTurn(restartController.current, voiceTurnLifecycle.current);
    autoReplyPending.current = autoConversationRef.current;
    const current = recognition.current;
    recognition.current = null;
    releaseSpeechRecognition(current, "stop");
    setListening(false);
    listeningRef.current = false;
    setVoiceState("thinking");
    let interviewerReply: string | void;
    let playbackStatus: string | null = null;
    try {
      interviewerReply = await voiceTurnRef.current?.(transcript);
      if (!voiceTurnLifecycle.current.isCurrent(turnId)) return;
      if (typeof interviewerReply === "string" && interviewerReply.trim() && speakRepliesRef.current) {
        lastSpokenReply.current = interviewerReply;
        lastCompletedSpokenReply.current = "";
        const playback = await speakAutoReply(interviewerReply);
        playbackStatus = playback.status;
      }
    } catch {
      if (!voiceTurnLifecycle.current.isCurrent(turnId)) return;
      autoReplyPending.current = false;
      setVoiceNotice("Could not continue the voice interview. Review your answer and use Send response to retry.");
      autoConversationRef.current = false;
      openingGate.current.stop();
      setAutoConversation(false);
      setVoiceState("idle");
      return;
    }
    if (!voiceTurnLifecycle.current.isCurrent(turnId)) return;
    autoReplyPending.current = false;
    if (autoConversationRef.current) {
      setVoiceState("idle");
      if (typeof interviewerReply === "string" && interviewerReply.trim() && speakRepliesRef.current) {
        continueHandsFreeAfterSpeech(interviewerReply, playbackStatus ?? "unavailable");
      } else restartController.current?.schedule(() => autoConversationRef.current, () => startListeningRef.current());
    } else setVoiceState("idle");
  }, [continueHandsFreeAfterSpeech, setVoiceState, speakAutoReply]);

  const silenceSubmitter = useRef<ReturnType<typeof createVoiceSilenceSubmitter> | null>(null);

  useEffect(() => {
    const submitter = createVoiceSilenceSubmitter({ onSilence: (transcript: string) => submitVoiceTurnRef.current(transcript) });
    silenceSubmitter.current = submitter;
    return () => { submitter.cancel(); silenceSubmitter.current = null; };
  }, []);

  useEffect(() => {
    const controller = createRecognitionRestartController(window.setTimeout.bind(window), window.clearTimeout.bind(window));
    restartController.current = controller;
    return () => { controller.cancel(); restartController.current = null; };
  }, []);

  function stopListening(collectFinalResult = false) {
    voiceTurnLifecycle.current.invalidate();
    autoReplyPending.current = false;
    autoConversationRef.current = false;
    openingGate.current.stop();
    setAutoConversation(false);
    silenceSubmitter.current?.cancel();
    const current = recognition.current;
    recognition.current = null;
    restartController.current?.cancel();
    speechOutput.current?.cancel();
    if (collectFinalResult && current) {
      stoppingRecognition.current = current;
      stopSpeechRecognitionAndCollectFinalResult(current, () => {
        if (stoppingRecognition.current === current) stoppingRecognition.current = null;
      });
    } else {
      stoppingRecognition.current = null;
      releaseSpeechRecognition(current, "stop");
    }
    setListening(false);
    listeningRef.current = false;
    setVoiceState("idle");
  }

  function beginPushToTalk(source: string) {
    if (pushToTalk.press(source) !== "start") return;
    setPushToTalkActive(true);
    if (autoConversationRef.current) {
      voiceTurnLifecycle.current.invalidate();
      autoReplyPending.current = false;
      autoConversationRef.current = false;
      openingGate.current.stop();
      restartController.current?.cancel();
      silenceSubmitter.current?.cancel();
      setAutoConversation(false);
    }
    startListening();
  }

  function endPushToTalk(source: string) {
    if (pushToTalk.release(source) !== "stop") return;
    setPushToTalkActive(false);
    stopListening(true);
  }

  function cancelPushToTalk() {
    if (pushToTalk.cancel() !== "stop") return;
    setPushToTalkActive(false);
    stopListening(true);
  }

  const startListening = useCallback(() => {
    if (recognition.current) return;
    setMicrophonePermissionBlocked(false);
    const browser = window as SpeechWindow;
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice("Speech input is not supported in this browser. Type your answer instead.");
      if (recognitionUnavailableAction(autoConversationRef.current) === "stop-hands-free") {
        autoConversationRef.current = false;
        openingGate.current.stop();
        restartController.current?.cancel();
        silenceSubmitter.current?.cancel();
        setAutoConversation(false);
        setVoiceState("idle");
      }
      return;
    }
    try {
      const instance = new Recognition();
      const seenFinalIndexes = new Set<number>();
      instance.lang = voiceLocale;
      instance.continuous = true;
      instance.interimResults = false;
      instance.onresult = (event) => {
        if (!canApplyRecognitionResult({ componentMounted: componentMounted.current, isCurrentRecognizer: recognition.current === instance, isStoppingRecognizer: stoppingRecognition.current === instance })) return;
        const transcript = collectNewFinalSpeechSegments(event.results, seenFinalIndexes).join(" ");
        if (transcript) onTranscriptRef.current(transcript);
        if (transcript && shouldAutoSubmitRecognizedTranscript(autoConversationRef.current, pushToTalkRef.current.isActive())) {
          silenceSubmitter.current?.add(transcript);
        }
      };
      instance.onstart = () => {
        const nextState = recognitionActivityState("start", recognition.current === instance);
        if (nextState !== "listening") return;
        setListening(true);
        listeningRef.current = true;
        setVoiceState("listening");
      };
      instance.onerror = (event) => {
        const permissionBlocked = isSpeechRecognitionPermissionDenied(event.error);
        const restartHandsFree = shouldRestartAfterSpeechError(event.error, autoConversationRef.current);
        setMicrophonePermissionBlocked(permissionBlocked);
        setVoiceNotice(permissionBlocked
          ? "Microphone permission is blocked. Allow microphone access in your browser’s site settings, then choose Retry microphone access. You can also type your answer."
          : event.error === "audio-capture"
            ? "No usable microphone was found. Connect or select a microphone, then retry."
          : event.error === "no-speech" && autoConversationRef.current
            ? "I didn’t hear speech. Hands-free listening will resume; you can also answer manually."
            : `Speech input stopped (${event.error}). You can retry or type your answer.`);
        if (recognition.current === instance) {
          const nextState = recognitionActivityState("error", true);
          recognition.current = null;
          restartController.current?.cancel();
          setListening(false);
          listeningRef.current = false;
          releaseSpeechRecognition(instance, "abort");
          if (restartHandsFree) {
            restartController.current?.schedule(() => autoConversationRef.current, () => startListeningRef.current(), 600);
          } else {
            autoConversationRef.current = false;
            openingGate.current.stop();
            setAutoConversation(false);
            silenceSubmitter.current?.cancel();
          }
          if (nextState) setVoiceState(nextState);
        }
      };
      instance.onend = () => {
        if (recognition.current === instance) {
          const nextState = recognitionActivityState("end", true);
          recognition.current = null;
          setListening(false);
          listeningRef.current = false;
          if (autoConversationRef.current) {
            restartController.current?.schedule(() => autoConversationRef.current, () => startListeningRef.current());
          }
          if (nextState) setVoiceState(nextState);
        }
      };
      recognition.current = instance;
      setVoiceNotice("");
      setListening(false);
      listeningRef.current = false;
      setVoiceState("idle");
      // Cancel through the controller so the pending TTS promise settles and stale end events are ignored.
      speechOutput.current?.cancel();
      startSpeechRecognitionAfterBargeIn(instance);
      lastSpokenReply.current = replyRef.current;
    } catch (error) {
      const current = recognition.current;
      recognition.current = null;
      releaseSpeechRecognition(current, "abort");
      setListening(false);
      listeningRef.current = false;
      restartController.current?.cancel();
      if (autoConversationRef.current) {
        autoConversationRef.current = false;
        setAutoConversation(false);
        silenceSubmitter.current?.cancel();
      }
      setVoiceState("idle");
      const permissionBlocked = isMicrophonePermissionDenied(error);
      setMicrophonePermissionBlocked(permissionBlocked);
      setVoiceNotice(permissionBlocked
        ? "Microphone permission is blocked. Allow microphone access in your browser’s site settings, then choose Retry microphone access. You can also type your answer."
        : "Could not start speech input. Check microphone permission or type your answer.");
    }
  }, [setVoiceState, voiceLocale]);

  async function startCloudRecording() {
    if (cloudRequestPending.current || cloudStarting || cloudRecording || transcribing) return;
    setMicrophonePermissionBlocked(false);
    if (!accessToken || !sessionId) {
      setVoiceNotice("Sign in and start a saved interview before using cloud transcription.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceNotice("Cloud recording is not supported in this browser. Switch to browser speech input or type your answer.");
      return;
    }
    const requestId = cloudCaptureRequest.current.begin();
    cloudRequestPending.current = true;
    setCloudStarting(true);
    const acquisition = new AbortController();
    cloudMediaAcquisition.current = acquisition;
    try {
      stopListening();
      speechOutput.current?.cancel();
      const stream = await acquireMediaStream(navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), microphoneCaptureConstraints(navigator.mediaDevices), { signal: acquisition.signal, timeoutMs: DEVICE_MEDIA_REQUEST_TIMEOUT_MS });
      if (!keepCurrentVoiceStreamOrStop(stream, () => componentMounted.current && cloudCaptureRequest.current.isCurrent(requestId))) return;
      microphoneStream.current = stream;
      const preferredType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
      const instance = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream);
      audioChunks.current = [];
      instance.ondataavailable = (event) => {
        if (!event.data.size) return;
        const capturedBytes = audioChunks.current.reduce((total, chunk) => total + chunk.size, 0);
        if (capturedBytes + event.data.size > MAX_CLOUD_AUDIO_BYTES) {
          setVoiceNotice("Recording reached the 25 MB limit and was stopped. The captured portion is ready to transcribe.");
          if (instance.state === "recording") instance.stop();
          return;
        }
        audioChunks.current.push(event.data);
      };
      instance.onerror = () => {
        setVoiceNotice("Audio recording stopped unexpectedly. Check microphone access or switch to browser speech input.");
        microphoneStream.current?.getTracks().forEach((track) => track.stop());
        microphoneStream.current = null;
        recorder.current = null;
        setCloudRecording(false);
        setVoiceState("idle");
      };
      instance.onstop = async () => {
        const chunks = audioChunks.current;
        audioChunks.current = [];
        microphoneStream.current?.getTracks().forEach((track) => track.stop());
        microphoneStream.current = null;
        recorder.current = null;
        setCloudRecording(false);
        const blob = new Blob(chunks, { type: instance.mimeType || "audio/webm" });
        const extension = blob.type.includes("mp4") ? "m4a" : "webm";
        const file = new File([blob], `answer.${extension}`, { type: blob.type });
        if (!file.size) { setVoiceNotice("No audio was captured. Try recording again."); setVoiceState("idle"); return; }
        setTranscribing(true);
        setVoiceState("thinking");
        setVoiceNotice("Transcribing with your active OpenAI or Groq provider…");
        try {
          const transcript = await transcribeCloudAudio({ apiBase: API_BASE, accessToken, sessionId, audio: file });
          if (!canApplyVoiceResult({ componentMounted: componentMounted.current, requestIsCurrent: cloudCaptureRequest.current.isCurrent(requestId) })) return;
          onTranscriptRef.current(transcript);
          setVoiceNotice("Transcript added to your answer. Review it before submitting.");
          setVoiceState("idle");
        } catch (error) {
          if (!canApplyVoiceResult({ componentMounted: componentMounted.current, requestIsCurrent: cloudCaptureRequest.current.isCurrent(requestId) })) return;
          setVoiceNotice(error instanceof Error ? error.message : "Cloud transcription failed. Try browser speech input.");
          setVoiceState("idle");
        } finally {
          if (canApplyVoiceResult({ componentMounted: componentMounted.current, requestIsCurrent: cloudCaptureRequest.current.isCurrent(requestId) })) setTranscribing(false);
        }
      };
      recorder.current = instance;
      instance.start();
      setVoiceNotice("Recording locally. Stop when finished to send audio for cloud transcription.");
      setCloudRecording(true);
      setVoiceState("listening");
    } catch (error) {
      if (!componentMounted.current || !cloudCaptureRequest.current.isCurrent(requestId)) return;
      microphoneStream.current?.getTracks().forEach((track) => track.stop());
      microphoneStream.current = null;
      recorder.current = null;
      setCloudRecording(false);
      setVoiceState("idle");
      const permissionBlocked = isMicrophonePermissionDenied(error);
      setMicrophonePermissionBlocked(permissionBlocked);
      setVoiceNotice(permissionBlocked
        ? "Microphone permission is blocked. Allow microphone access in your browser’s site settings, then choose Retry microphone access."
        : error instanceof Error && error.name === "TimeoutError"
          ? "The microphone permission request timed out. Check the browser permission prompt, then retry."
        : "Could not start recording. Check microphone availability or switch to browser speech input.");
    } finally {
      if (cloudMediaAcquisition.current === acquisition) cloudMediaAcquisition.current = null;
      if (cloudCaptureRequest.current.isCurrent(requestId)) {
        cloudRequestPending.current = false;
        setCloudStarting(false);
      }
    }
  }

  function cancelCloudRequest() {
    if (!cloudRequestPending.current) return;
    cloudCaptureRequest.current.invalidate();
    cloudMediaAcquisition.current?.abort();
    cloudMediaAcquisition.current = null;
    cloudRequestPending.current = false;
    setCloudStarting(false);
    setVoiceState("idle");
    setVoiceNotice("Microphone request canceled. If the browser permission prompt is still open, deny it; any late audio stream will be stopped.");
  }

  function stopCloudRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  function toggleAutoConversation() {
    const enabled = !autoConversationRef.current;
    if (enabled) {
      restartController.current?.cancel();
      silenceSubmitter.current?.cancel();
      pushToTalk.cancel();
      setPushToTalkActive(false);
      const current = recognition.current;
      recognition.current = null;
      releaseSpeechRecognition(current, "abort");
      setListening(false);
      listeningRef.current = false;
    }
    autoConversationRef.current = enabled;
    setAutoConversation(enabled);
    silenceSubmitter.current?.cancel();
    if (enabled) {
      const openingReply = reply.trim();
      const gateResult = openingGate.current.start({ canSpeak, reply: openingReply });
      if (gateResult === "waiting-opening") {
        setVoiceNotice("Waiting for the opening AI question before starting the microphone. You can still answer manually.");
        setVoiceState("thinking");
      } else {
        setVoiceNotice("");
        continueHandsFreeAfterOpening(openingReply);
      }
    } else { restartController.current?.cancel(); stopListening(); setVoiceState("idle"); }
  }

  function toggleSpokenReplies() {
    const action = speechReplyToggleAction(speakRepliesRef.current);
    speakRepliesRef.current = action.enabled;
    if (action.cancelCurrentSpeech) { speechOutput.current?.cancel(); setSpeechRetryForReply(""); }
    setVoiceNotice("");
    setSpeakReplies(action.enabled);
  }

  async function retrySpokenReply() {
    const text = replyRef.current.trim();
    if (!text || !speechOutput.current || cloudRecording || transcribing) return;
    restartController.current?.cancel();
    silenceSubmitter.current?.cancel();
    pushToTalk.cancel();
    setPushToTalkActive(false);
    const current = recognition.current;
    recognition.current = null;
    releaseSpeechRecognition(current, "abort");
    setListening(false);
    listeningRef.current = false;
    setVoiceNotice("");
    const playback = await speakAutoReply(text);
    if (autoConversationRef.current) continueHandsFreeAfterSpeech(text, playback.status);
  }

  useEffect(() => {
    voiceTurnRef.current = onVoiceSubmit;
    stateCallbackRef.current = onVoiceStateChange;
    speakRepliesRef.current = speakReplies;
    languageRef.current = voiceLocale;
    replyRef.current = reply;
    onTranscriptRef.current = onTranscript;
    startListeningRef.current = startListening;
    submitVoiceTurnRef.current = submitVoiceTurn;
  }, [onTranscript, onVoiceStateChange, onVoiceSubmit, reply, speakReplies, startListening, submitVoiceTurn, voiceLocale]);

  useEffect(() => {
    const action = replyEffectAction({ listening, cloudRecording, autoReplyPending: autoReplyPending.current });
    if (action === "cancel") {
      if (shouldStopManualCaptureForReply({
        listening,
        cloudRecording,
        autoConversation: autoConversationRef.current,
        autoReplyPending: autoReplyPending.current,
        hasNewReply: Boolean(reply.trim()) && lastSpokenReply.current !== reply,
        canSpeak,
        speechAvailable,
        speakReplies,
      }) && recognition.current) {
        const current = recognition.current;
        recognition.current = null;
        restartController.current?.cancel();
        releaseSpeechRecognition(current, "stop");
        setListening(false);
        listeningRef.current = false;
        setVoiceState("idle");
        return;
      }
      speechOutput.current?.cancel();
      lastSpokenReply.current = reply;
      lastCompletedSpokenReply.current = "";
      return;
    }
    if (action === "defer") return;
    if (autoConversationRef.current && openingGate.current.openingAvailable(reply)) {
      setVoiceNotice("");
      continueHandsFreeAfterOpening(reply);
      return;
    }
    if (!canSpeak || !speechAvailable || !speakReplies || !reply.trim() || lastSpokenReply.current === reply) return;
    lastSpokenReply.current = reply;
    lastCompletedSpokenReply.current = "";
    setSpeechRetryForReply("");
    void speechOutput.current?.speak(reply, {
      lang: voiceLocale,
      onStart: () => { if (!listeningRef.current) setVoiceState("speaking"); },
      onEnd: () => { lastCompletedSpokenReply.current = reply; setVoiceState(listeningRef.current ? "listening" : "idle"); },
      onError: (event: { error?: string }) => {
        if (shouldOfferSpeechRetry(event.error ?? "synthesis-failed")) {
          setVoiceNotice("Spoken reply failed in this browser. Retry playback or continue with the text response.");
          setSpeechRetryForReply(reply);
        }
        setVoiceState(listeningRef.current ? "listening" : "idle");
      },
    });
    return () => {
      speechOutput.current?.cancel();
      if (!listeningRef.current) setVoiceState("idle");
    };
  }, [autoConversation, canSpeak, cloudRecording, continueHandsFreeAfterOpening, listening, reply, setVoiceState, speakReplies, speechAvailable, voiceLocale]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const available = "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
      setRecognitionAvailable(hasBrowserSpeechRecognition(window as SpeechWindow));
      setSpeechAvailable(available);
      if (available) {
        speechOutput.current = createSpeechOutputController({
          speechSynthesis: window.speechSynthesis,
          createUtterance: (text: string) => new SpeechSynthesisUtterance(text),
        });
        setSpeakReplies(true);
      }
    }, 0);
    return () => {
      window.clearTimeout(handle);
      speechOutput.current?.cancel();
      speechOutput.current = null;
    };
  }, []);

  useEffect(() => {
    const voiceCaptureRequests = cloudCaptureRequest.current;
    const conversationGate = openingGate.current;
    const activeTurnLifecycle = voiceTurnLifecycle.current;
    componentMounted.current = true;
    return () => {
      componentMounted.current = false;
      activeTurnLifecycle.invalidate();
      voiceCaptureRequests.invalidate();
      cloudMediaAcquisition.current?.abort();
      cloudMediaAcquisition.current = null;
      cloudRequestPending.current = false;
      autoConversationRef.current = false;
      pushToTalk.cancel();
      conversationGate.stop();
      restartController.current?.cancel();
      silenceSubmitter.current?.cancel();
      const current = recognition.current;
      recognition.current = null;
      stoppingRecognition.current = null;
      releaseSpeechRecognition(current, "abort");
      if (recorder.current?.state === "recording") {
        recorder.current.onstop = null;
        recorder.current.onerror = null;
        recorder.current.stop();
      }
      recorder.current = null;
      microphoneStream.current?.getTracks().forEach((track) => track.stop());
      microphoneStream.current = null;
      speechOutput.current?.cancel();
      setVoiceState("idle");
    };
  }, [pushToTalk, setVoiceState]);

  useEffect(() => {
    const previous = voiceIdentity.current;
    if (previous.accessToken === accessToken && previous.sessionId === sessionId) return;
    voiceIdentity.current = { accessToken, sessionId };
    lastSpokenReply.current = "";
    lastCompletedSpokenReply.current = "";
    voiceTurnLifecycle.current.invalidate();
    autoReplyPending.current = false;
    autoConversationRef.current = false;
    openingGate.current.stop();
    setAutoConversation(false);
    setVoiceState("idle");
    silenceSubmitter.current?.cancel();
    restartController.current?.cancel();
    pushToTalk.cancel();
    setPushToTalkActive(false);
    const current = recognition.current;
    recognition.current = null;
    stoppingRecognition.current = null;
    releaseSpeechRecognition(current, "abort");
    setListening(false);
    listeningRef.current = false;
    cloudCaptureRequest.current.invalidate();
    cloudMediaAcquisition.current?.abort();
    cloudMediaAcquisition.current = null;
    cloudRequestPending.current = false;
    const activeRecorder = recorder.current;
    if (activeRecorder) {
      activeRecorder.ondataavailable = null;
      activeRecorder.onstop = null;
      activeRecorder.onerror = null;
      if (activeRecorder.state === "recording") activeRecorder.stop();
    }
    recorder.current = null;
    audioChunks.current = [];
    microphoneStream.current?.getTracks().forEach((track) => track.stop());
    microphoneStream.current = null;
    setCloudRecording(false);
    setCloudStarting(false);
    setTranscribing(false);
    speechOutput.current?.cancel();
    setVoiceNotice("");
  }, [accessToken, sessionId, pushToTalk, setVoiceState]);

  return <div className="voice-controls" aria-label="Voice interview controls">
    <label className="voice-language">Interview language
      <select value={voiceLocale} disabled={languageChangePending} onChange={(event) => {
        stopListening();
        const nextLanguage = interviewLanguageForLocale(event.target.value);
        setLocalInterviewLanguage(nextLanguage);
        void onInterviewLanguageChange?.(nextLanguage);
      }}>
        {VOICE_LANGUAGE_OPTIONS.map((option) => <option key={option.locale} value={option.locale}>{option.label}</option>)}
      </select>
    </label>
    <label className="voice-language">Speech input mode
      <select value={inputMode} onChange={(event) => { if (cloudStarting) cancelCloudRequest(); if (cloudRecording) stopCloudRecording(); if (shouldStopVoiceForInputModeChange({ handsFreeEnabled: autoConversationRef.current, listening })) stopListening(); autoConversationRef.current = false; setAutoConversation(false); setVoiceState("idle"); setInputMode(event.target.value as "browser" | "cloud"); setVoiceNotice(""); }}>
        <option value="browser">Browser speech (no audio upload)</option>
        <option value="cloud">Cloud transcription (OpenAI / Groq)</option>
      </select>
    </label>
    <button type="button" className={`device-toggle ${autoConversation ? "device-active" : ""}`} aria-pressed={autoConversation} disabled={!onVoiceSubmit || (!autoConversation && !canSpeak) || inputMode !== "browser" || !recognitionAvailable} title={!onVoiceSubmit ? "Automatic voice turns need an interview submit handler" : !autoConversation && !canSpeak ? "Configure an AI provider to enable automatic interviewer turns" : inputMode !== "browser" ? "Automatic turns currently use browser speech input" : !recognitionAvailable ? "Automatic voice input is not supported in this browser; type your answer instead" : undefined} onClick={toggleAutoConversation}>
      {autoConversation ? "End hands-free interview" : "Start hands-free interview"}
    </button>
    {inputMode === "browser" ? <button type="button" className={`device-toggle ${listening ? "device-active" : ""}`} aria-pressed={listening} onClick={listening ? () => stopListening(true) : startListening}>
      {listening ? <MicOff size={15}/> : <Mic size={15}/>} {listening ? "Stop listening" : microphonePermissionBlocked ? "Retry microphone access" : "Answer by voice"}
    </button> : <button type="button" className={`device-toggle ${cloudRecording ? "device-active" : ""}`} aria-pressed={cloudRecording} aria-busy={transcribing || cloudStarting} disabled={transcribing || cloudStarting || (!accessToken || !sessionId)} onClick={cloudRecording ? stopCloudRecording : () => void startCloudRecording()}>
      {cloudRecording ? <MicOff size={15}/> : <Mic size={15}/>} {transcribing ? "Transcribing…" : cloudRecording ? "Stop and transcribe" : cloudStarting ? "Requesting microphone…" : microphonePermissionBlocked ? "Retry microphone access" : "Record for cloud transcription"}
    </button>}
    {inputMode === "cloud" && cloudStarting && <button type="button" className="device-toggle" onClick={cancelCloudRequest}>Cancel microphone request</button>}
    {inputMode === "browser" && <button type="button" className={`device-toggle ${pushToTalkActive ? "device-active" : ""}`} aria-label="Push to talk. Hold the button or press Space to record; release to stop. This will not submit your answer." aria-pressed={pushToTalkActive} disabled={!recognitionAvailable} title={!recognitionAvailable ? "Push-to-talk requires browser speech recognition; type your answer instead" : undefined}
      onPointerDown={(event) => { if (event.button !== 0 && event.pointerType === "mouse") return; event.preventDefault(); try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture may be unavailable in a test or older browser. */ } beginPushToTalk(`pointer:${event.pointerId}`); }}
      onPointerUp={(event) => endPushToTalk(`pointer:${event.pointerId}`)}
      onPointerCancel={(event) => endPushToTalk(`pointer:${event.pointerId}`)}
      onLostPointerCapture={(event) => endPushToTalk(`pointer:${event.pointerId}`)}
      onKeyDown={(event) => { if (event.code !== "Space") return; event.preventDefault(); if (!event.repeat) beginPushToTalk("keyboard:space"); }}
      onKeyUp={(event) => { if (event.code !== "Space") return; event.preventDefault(); endPushToTalk("keyboard:space"); }}
      onBlur={cancelPushToTalk}
      onContextMenu={(event) => event.preventDefault()}>
      {pushToTalkActive ? "Release to stop · no auto-submit" : "Hold to talk · Space"}
    </button>}
    <button type="button" className={`device-toggle ${speakReplies ? "device-active" : ""}`} aria-pressed={speakReplies} disabled={!canSpeak || !speechAvailable} title={!canSpeak ? "Configure an AI provider to enable spoken interviewer replies" : !speechAvailable ? "Spoken replies are not supported in this browser" : undefined} onClick={toggleSpokenReplies}>
      {speakReplies ? <VolumeX size={15}/> : <Volume2 size={15}/>} {speakReplies ? "Voice replies on" : "Hear interviewer"}
    </button>
    {speechRetryForReply === reply && Boolean(reply.trim()) && <button type="button" className="device-toggle" onClick={() => void retrySpokenReply()} disabled={!canSpeak || !speechAvailable || cloudRecording || transcribing}>Retry spoken reply</button>}
    {inputMode === "browser" ? <small className="voice-privacy">Speech recognition may be processed by your browser provider. Audio is not uploaded to or stored by InterviewOS.</small> : <small className="voice-privacy">Cloud mode records in your browser, then sends the audio to your active OpenAI or Groq provider (maximum 25 MB). InterviewOS does not store the audio; review the transcript before submitting.</small>}
    {inputMode === "browser" && speechInputFallback && <small className="voice-privacy" role="status">{speechInputFallback}</small>}
    {inputMode === "cloud" && (!accessToken || !sessionId) && <small className="voice-privacy" role="status">Sign in and start a saved interview to enable cloud transcription.</small>}
    {!speechAvailable && <small className="voice-privacy">Spoken replies are not supported in this browser; interviewer text remains available.</small>}
    {voiceNotice && <p className="device-error" role="status">{voiceNotice}</p>}
  </div>;
}
