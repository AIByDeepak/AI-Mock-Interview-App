"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import styles from "./LiveKitVoiceSession.module.css";
import { requestLiveKitJoinToken } from "./liveKitJoinToken.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

type Props = { accessToken: string; sessionId: string };

export default function LiveKitVoiceSession({ accessToken, sessionId }: Props) {
  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [remoteCount, setRemoteCount] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const roomRef = useRef<Room | null>(null);
  const joinAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);

  async function joinRoom() {
    if (connecting || connected) return;
    setConnecting(true);
    setError("");
    setNotice("");
    setNotice("Requesting a private room token for this saved interview…");
    const joinAbort = new AbortController();
    joinAbortRef.current = joinAbort;
    const room = new Room();
    roomRef.current = room;
    room.on(RoomEvent.ParticipantConnected, () => { if (roomRef.current === room) setRemoteCount(room.remoteParticipants.size); });
    room.on(RoomEvent.ParticipantDisconnected, () => { if (roomRef.current === room) setRemoteCount(room.remoteParticipants.size); });
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (roomRef.current === room && track.kind === Track.Kind.Audio && audioRef.current) {
        const element = track.attach();
        element.autoplay = true;
        audioRef.current.appendChild(element);
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
    room.on(RoomEvent.Disconnected, () => {
      if (roomRef.current !== room) return;
      roomRef.current = null;
      setConnected(false);
      setMicrophoneOn(false);
      setRemoteCount(0);
      audioRef.current?.replaceChildren();
      setNotice("Disconnected from the private voice room.");
    });

    try {
      const credentials = await requestLiveKitJoinToken({ apiBase: API_BASE, accessToken, sessionId, signal: joinAbort.signal });
      if (roomRef.current !== room || joinAbort.signal.aborted) return;
      await room.connect(credentials.serverUrl, credentials.participantToken);
      if (roomRef.current !== room || joinAbort.signal.aborted) {
        await room.disconnect();
        return;
      }
      setConnected(true);
      setRemoteCount(room.remoteParticipants.size);
      setNotice(room.remoteParticipants.size > 0
        ? "Transport connected. A remote participant is present; joining this room does not start the AI interviewer."
        : "Transport connected. Waiting for an interviewer participant. Joining this room does not start the AI interviewer.");
    } catch (cause) {
      await room.disconnect();
      if (roomRef.current !== room) return;
      roomRef.current = null;
      setError(cause instanceof Error ? cause.message : "Could not connect to the private voice room.");
      setNotice("");
    } finally {
      if (joinAbortRef.current === joinAbort) joinAbortRef.current = null;
      if (roomRef.current === room) setConnecting(false);
    }
  }

  async function cancelJoiningRoom() {
    const room = roomRef.current;
    const controller = joinAbortRef.current;
    joinAbortRef.current = null;
    controller?.abort();
    roomRef.current = null;
    if (room) await room.disconnect();
    setConnecting(false);
    setError("");
    setNotice("Voice room connection canceled.");
  }

  async function leaveRoom() {
    const room = roomRef.current;
    roomRef.current = null;
    joinAbortRef.current?.abort();
    joinAbortRef.current = null;
    if (room) await room.disconnect();
    setConnected(false);
    setMicrophoneOn(false);
    setRemoteCount(0);
    setNotice("You left the private voice room.");
  }

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room) return;
    try {
      const enabled = !microphoneOn;
      await room.localParticipant.setMicrophoneEnabled(enabled);
      if (roomRef.current !== room) return;
      setMicrophoneOn(enabled);
      setError("");
    } catch {
      if (roomRef.current === room) setError("Microphone access failed. Allow access in your browser or choose another microphone, then retry.");
    }
  }

  useEffect(() => () => {
    joinAbortRef.current?.abort();
    joinAbortRef.current = null;
    const room = roomRef.current;
    roomRef.current = null;
    if (room) void room.disconnect();
  }, [sessionId]);

  return <section className={styles.panel} aria-labelledby="livekit-voice-heading">
    <div className={styles.heading}>
      <div><span className={styles.eyebrow}>PRIVATE LIVE VOICE</span><h2 id="livekit-voice-heading">Voice room</h2></div>
      <span className={connected ? styles.connected : styles.disconnected} aria-live="polite">{connected ? "Connected" : connecting ? "Connecting" : "Not connected"}</span>
    </div>
    <p className={styles.description}>This joins the private LiveKit transport room for a saved interview. It does not start an AI interviewer; you will see a waiting state until a remote participant joins. The interview page owns the local camera preview.</p>
    <div className={styles.controls}>
      {!connected ? <>
        <button type="button" className={styles.primary} onClick={() => void joinRoom()} disabled={connecting || !accessToken || !sessionId} aria-busy={connecting}><Phone size={15}/>{connecting ? "Preparing voice room…" : "Join voice room"}</button>
        {connecting && <button type="button" className={styles.secondary} onClick={() => void cancelJoiningRoom()}>Cancel connection</button>}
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
    {notice && !connected && <p className={styles.status} role="status">{notice}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div ref={audioRef} className={styles.remoteAudio} aria-label="Remote interviewer audio" />
  </section>;
}
