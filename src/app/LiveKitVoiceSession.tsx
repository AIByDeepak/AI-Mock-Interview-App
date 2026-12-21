"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import styles from "./LiveKitVoiceSession.module.css";
import { connectLiveKitRoomWithDeadline, createLiveKitJoinAttemptController, disconnectLiveKitRoomSafely, liveKitConnectionControls, liveKitRoomStatusLabel, requestLiveKitJoinToken, requestLiveKitReadiness } from "./liveKitJoinToken.mjs";
import { canApplyLiveKitMicrophoneState, cleanupLiveKitRoomAudio, createLiveKitConnectionLifecycle, detachLiveKitAudioTrack } from "./liveKitRoomCleanup.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

type Props = { accessToken: string; sessionId: string };
type Readiness = { status: "checking" | "ready" | "not_configured" | "error" | "sign_in"; missingConfiguration: string[]; invalidConfiguration: string[]; message: string };
type AttachedAudioTrack = { detach: () => HTMLElement[] };

export default function LiveKitVoiceSession({ accessToken, sessionId }: Props) {
  const [readiness, setReadiness] = useState<Readiness>({ status: "checking", missingConfiguration: [], invalidConfiguration: [], message: "" });
  const [connecting, setConnecting] = useState(false);
  const [tokenIssued, setTokenIssued] = useState(false);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [remoteCount, setRemoteCount] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const connectionControls = liveKitConnectionControls({ connecting, tokenIssued, connected, reconnecting, retryable: Boolean(error), ready: readiness.status === "ready", accessToken, sessionId });
  const roomStatus = liveKitRoomStatusLabel({ connecting, tokenIssued, connected, reconnecting, error, ready: readiness.status === "ready", accessToken });
  const roomRef = useRef<Room | null>(null);
  const connectionLifecycleRef = useRef<ReturnType<typeof createLiveKitConnectionLifecycle> | null>(null);
  const microphoneOperation = useRef(0);
  const roomAudioTracks = useRef(new Map<Room, Set<AttachedAudioTrack>>());
  const joinAttempts = useRef(createLiveKitJoinAttemptController());
  const readinessAttempt = useRef(0);
  const audioRef = useRef<HTMLDivElement>(null);

  function cleanupRoomAudio(room: Room, clearContainer = true) {
    const tracks = roomAudioTracks.current.get(room);
    cleanupLiveKitRoomAudio(tracks, clearContainer ? audioRef.current : null);
    roomAudioTracks.current.delete(room);
  }

  const checkReadiness = useCallback(async (signal?: AbortSignal) => {
    const attempt = ++readinessAttempt.current;
    if (!accessToken) {
      setReadiness({ status: "sign_in", missingConfiguration: [], invalidConfiguration: [], message: "Sign in to check private voice room configuration." });
      return;
    }
    setReadiness({ status: "checking", missingConfiguration: [], invalidConfiguration: [], message: "" });
    try {
      const result = await requestLiveKitReadiness({ apiBase: API_BASE, accessToken, signal });
      if (attempt !== readinessAttempt.current || signal?.aborted) return;
      setReadiness({
        status: result.configured ? "ready" : "not_configured",
        missingConfiguration: result.missingConfiguration,
        invalidConfiguration: result.invalidConfiguration,
        message: result.configured
          ? "Server-side LiveKit settings are present. Room connectivity has not been tested."
          : "Set the listed environment variable names in the backend service configuration. Values stay server-side; restart or redeploy the backend after configuring them.",
      });
    } catch (cause) {
      if (attempt !== readinessAttempt.current || signal?.aborted) return;
      setReadiness({ status: "error", missingConfiguration: [], invalidConfiguration: [], message: cause instanceof Error ? cause.message : "Could not check voice room configuration. Retry in a moment." });
    }
  }, [accessToken]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void checkReadiness(controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); readinessAttempt.current += 1; };
  }, [checkReadiness]);

  async function joinRoom() {
    if (connecting || connected || reconnecting || roomRef.current || readiness.status !== "ready") return;
    connectionLifecycleRef.current = null;
    microphoneOperation.current += 1;
    setConnecting(true);
    setTokenIssued(false);
    setError("");
    setNotice("");
    setNotice("Requesting a private room token for this saved interview…");
    const attempt = joinAttempts.current.begin();
    const room = new Room();
    roomAudioTracks.current.set(room, new Set());
    const connectionLifecycle = createLiveKitConnectionLifecycle();
    connectionLifecycleRef.current = connectionLifecycle;
    roomRef.current = room;
    room.on(RoomEvent.ParticipantConnected, () => { if (roomRef.current === room) setRemoteCount(room.remoteParticipants.size); });
    room.on(RoomEvent.ParticipantDisconnected, () => { if (roomRef.current === room) setRemoteCount(room.remoteParticipants.size); });
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (roomRef.current === room && track.kind === Track.Kind.Audio && audioRef.current) {
        roomAudioTracks.current.get(room)?.add(track);
        try {
          const element = track.attach();
          element.autoplay = true;
          audioRef.current.appendChild(element);
        } catch {
          setError("Remote audio could not be attached. Leave the room and retry the connection.");
        }
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      roomAudioTracks.current.get(room)?.delete(track);
      detachLiveKitAudioTrack(track);
    });
    room.on(RoomEvent.Reconnecting, () => {
      if (roomRef.current !== room) return;
      connectionLifecycle.markReconnecting();
      microphoneOperation.current += 1;
      setConnected(false);
      setReconnecting(true);
      setMicrophoneOn(false);
      void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      setNotice("Connection interrupted. LiveKit is attempting to reconnect…");
    });
    room.on(RoomEvent.Reconnected, () => {
      if (roomRef.current !== room || !connectionLifecycle.markReconnected()) return;
      setReconnecting(false);
      setConnected(true);
      setMicrophoneOn(false);
      setRemoteCount(room.remoteParticipants.size);
      setNotice("Voice transport reconnected. The room connection still does not start an AI interviewer.");
      setError("");
    });
    room.on(RoomEvent.Disconnected, () => {
      if (roomRef.current !== room) return;
      // A failed initial connect is finalized by the promise catch below. Remember
      // an early disconnect in case the connect promise resolves just afterward.
      if (connectionLifecycle.markDisconnected() === "joining") return;
      roomRef.current = null;
      connectionLifecycleRef.current = null;
      microphoneOperation.current += 1;
      cleanupRoomAudio(room);
      setConnected(false);
      setConnecting(false);
      setReconnecting(false);
      setTokenIssued(false);
      setMicrophoneOn(false);
      setRemoteCount(0);
      setNotice("Voice room connection ended. Retry to join again.");
      setError("The LiveKit room disconnected. Retry the room connection when your network is ready.");
    });

    try {
      const credentials = await requestLiveKitJoinToken({ apiBase: API_BASE, accessToken, sessionId, signal: attempt.signal });
      if (roomRef.current !== room || !joinAttempts.current.isCurrent(attempt.id) || attempt.signal.aborted) return;
      setTokenIssued(true);
      setNotice("A short-lived room token was issued. Connecting to LiveKit…");
      await connectLiveKitRoomWithDeadline(room, credentials.serverUrl, credentials.participantToken, { signal: attempt.signal });
      if (roomRef.current !== room || !joinAttempts.current.isCurrent(attempt.id) || attempt.signal.aborted) {
        await disconnectLiveKitRoomSafely(room);
        return;
      }
      if (!connectionLifecycle.markEstablished()) {
        throw new Error("The LiveKit room disconnected during connection.");
      }
      connectionLifecycleRef.current = connectionLifecycle;
      setConnected(true);
      setReconnecting(false);
      setRemoteCount(room.remoteParticipants.size);
      setNotice(room.remoteParticipants.size > 0
        ? "Transport connected. A remote participant is present; joining this room does not start the AI interviewer."
        : "Transport connected. Waiting for an interviewer participant. Joining this room does not start the AI interviewer.");
    } catch (cause) {
      if (roomRef.current !== room || !joinAttempts.current.isCurrent(attempt.id)) {
        cleanupRoomAudio(room, roomRef.current === null || roomRef.current === room);
        await disconnectLiveKitRoomSafely(room);
        return;
      }
      roomRef.current = null;
      connectionLifecycleRef.current = null;
      microphoneOperation.current += 1;
      cleanupRoomAudio(room);
      await disconnectLiveKitRoomSafely(room);
      setConnected(false);
      setReconnecting(false);
      setTokenIssued(false);
      setMicrophoneOn(false);
      setRemoteCount(0);
      const message = cause instanceof Error ? cause.message : "";
      setError(cause instanceof Error && cause.name === "TimeoutError"
        ? message
        : message.includes("LIVEKIT_URL") || message.includes("Sign in") || message.includes("not found")
        ? message
        : "Could not connect to the private voice room. Check the network and LiveKit service, then retry.");
      setNotice("");
    } finally {
      if (joinAttempts.current.finish(attempt.id)) setConnecting(false);
    }
  }

  async function cancelJoiningRoom() {
    const room = roomRef.current;
    joinAttempts.current.cancel();
    roomRef.current = null;
    connectionLifecycleRef.current = null;
    microphoneOperation.current += 1;
    if (room) cleanupRoomAudio(room);
    await disconnectLiveKitRoomSafely(room);
    setConnecting(false);
    setConnected(false);
    setReconnecting(false);
    setTokenIssued(false);
    setMicrophoneOn(false);
    setRemoteCount(0);
    audioRef.current?.replaceChildren();
    setError("");
    setNotice("Voice room connection canceled.");
  }

  async function leaveRoom() {
    const room = roomRef.current;
    roomRef.current = null;
    connectionLifecycleRef.current = null;
    microphoneOperation.current += 1;
    joinAttempts.current.cancel();
    if (room) cleanupRoomAudio(room);
    await disconnectLiveKitRoomSafely(room);
    setConnected(false);
    setConnecting(false);
    setReconnecting(false);
    setTokenIssued(false);
    setMicrophoneOn(false);
    setRemoteCount(0);
    setError("");
    setNotice("You left the private voice room.");
  }

  async function toggleMicrophone() {
    const room = roomRef.current;
    const lifecycle = connectionLifecycleRef.current;
    if (!room || !lifecycle?.isConnected()) return;
    const operation = ++microphoneOperation.current;
    try {
      const enabled = !microphoneOn;
      await room.localParticipant.setMicrophoneEnabled(enabled);
      if (!canApplyLiveKitMicrophoneState({ roomIsCurrent: roomRef.current === room, transportConnected: lifecycle.isConnected(), operationIsCurrent: microphoneOperation.current === operation })) return;
      setMicrophoneOn(enabled);
      setError("");
    } catch {
      if (canApplyLiveKitMicrophoneState({ roomIsCurrent: roomRef.current === room, transportConnected: lifecycle.isConnected(), operationIsCurrent: microphoneOperation.current === operation })) setError("Microphone access failed. Allow access in your browser or choose another microphone, then retry.");
    }
  }

  useEffect(() => {
    let active = true;
    const resetTimer = window.setTimeout(() => {
      if (!active) return;
      setConnecting(false);
      setConnected(false);
      setReconnecting(false);
      setTokenIssued(false);
      setMicrophoneOn(false);
      setRemoteCount(0);
      setNotice("");
      setError("");
    }, 0);
    const attempts = joinAttempts.current;
    const audioContainer = audioRef.current;
    const tracksByRoom = roomAudioTracks.current;
    return () => {
      active = false;
      window.clearTimeout(resetTimer);
      attempts.cancel();
      const room = roomRef.current;
      roomRef.current = null;
      connectionLifecycleRef.current = null;
      microphoneOperation.current += 1;
      if (room) {
        const tracks = tracksByRoom.get(room);
        cleanupLiveKitRoomAudio(tracks, audioContainer);
        tracksByRoom.delete(room);
      } else audioContainer?.replaceChildren();
      void disconnectLiveKitRoomSafely(room);
    };
  }, [accessToken, sessionId]);

  return <section className={styles.panel} aria-labelledby="livekit-voice-heading">
    <div className={styles.heading}>
      <div><span className={styles.eyebrow}>PRIVATE LIVE VOICE</span><h2 id="livekit-voice-heading">Voice room</h2></div>
      <span className={connected ? styles.connected : styles.disconnected} aria-live="polite">{roomStatus}</span>
    </div>
    <p className={styles.description}>This joins the private LiveKit transport room for a saved interview. It does not start an AI interviewer; you will see a waiting state until a remote participant joins. The interview page owns the local camera preview.</p>
    <div className={styles.readiness} role="status" aria-live="polite">
      <strong>{readiness.status === "checking" ? "Checking LiveKit configuration…" : readiness.status === "ready" ? "LiveKit configuration ready" : readiness.status === "not_configured" ? "LiveKit is not configured" : readiness.status === "sign_in" ? "Sign-in required" : "LiveKit status unavailable"}</strong>
      {readiness.message && <p>{readiness.message}</p>}
      {(readiness.missingConfiguration.length > 0 || readiness.invalidConfiguration.length > 0) && <p>Missing: {readiness.missingConfiguration.join(", ") || "none"}. Invalid: {readiness.invalidConfiguration.join(", ") || "none"}.</p>}
      <button type="button" className={styles.statusRetry} onClick={() => void checkReadiness()} disabled={!accessToken || readiness.status === "checking"}>{readiness.status === "checking" ? "Checking…" : "Retry status check"}</button>
    </div>
    <div className={styles.controls}>
      {!connected ? <>
        <button type="button" className={styles.primary} onClick={() => void joinRoom()} disabled={connectionControls.joinDisabled} aria-busy={connecting || reconnecting}><Phone size={15}/>{connectionControls.joinLabel}</button>
        {connectionControls.showCancel && <button type="button" className={styles.secondary} onClick={() => void cancelJoiningRoom()}>Cancel connection</button>}
        {connectionControls.showLeave && <button type="button" className={styles.danger} onClick={() => void leaveRoom()}><PhoneOff size={15}/>Leave room</button>}
      </> : <>
        <button type="button" className={styles.secondary} onClick={() => void toggleMicrophone()} aria-pressed={microphoneOn}><span className="sr-only">{microphoneOn ? "Mute microphone" : "Enable microphone"}</span>{microphoneOn ? <Mic size={15}/> : <MicOff size={15}/>} {microphoneOn ? "Mute mic" : "Enable mic"}</button>
        <span className={styles.cameraNote} role="note">Camera is controlled by the interview preview to avoid opening a second webcam stream.</span>
        <button type="button" className={styles.danger} onClick={() => void leaveRoom()}><PhoneOff size={15}/>Leave room</button>
      </>}
    </div>
    {!accessToken && <p className={styles.hint} role="status">Sign in to join a private voice room.</p>}
    {!sessionId && <p className={styles.hint} role="status">Start a saved interview session before joining a voice room.</p>}
    {connected && remoteCount === 0 && <p className={styles.waiting} role="status">Waiting for an interviewer participant. Room transport is connected, but no AI interview starts from this connection alone.</p>}
    {connected && remoteCount > 0 && <p className={styles.status} role="status">Remote participant connected ({remoteCount}).</p>}
    {(notice || reconnecting) && !connected && <p className={styles.status} role="status">{notice}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div ref={audioRef} className={styles.remoteAudio} aria-label="Remote interviewer audio" />
  </section>;
}
