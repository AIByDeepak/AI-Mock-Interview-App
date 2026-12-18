"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import styles from "./LiveKitVoiceSession.module.css";
import { requestLiveKitJoinToken } from "./liveKitJoinToken.mjs";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");

type Props = { accessToken: string; sessionId: string };

export default function LiveKitVoiceSession({ accessToken, sessionId }: Props) {
  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [remoteCount, setRemoteCount] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);

  async function joinRoom() {
    if (connecting || connected) return;
    setConnecting(true);
    setError("");
    setNotice("Requesting a private room token for this saved interview…");
    const room = new Room();
    roomRef.current = room;
    room.on(RoomEvent.ParticipantConnected, () => setRemoteCount(room.remoteParticipants.size));
    room.on(RoomEvent.ParticipantDisconnected, () => setRemoteCount(room.remoteParticipants.size));
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio && audioRef.current) {
        const element = track.attach();
        element.autoplay = true;
        audioRef.current.appendChild(element);
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
    room.on(RoomEvent.Disconnected, () => {
      setConnected(false);
      setMicrophoneOn(false);
      setCameraOn(false);
      setRemoteCount(0);
      setNotice("Disconnected from the private voice room.");
    });

    try {
      const credentials = await requestLiveKitJoinToken({ apiBase: API_BASE, accessToken, sessionId });
      await room.connect(credentials.serverUrl, credentials.participantToken);
      setConnected(true);
      setNotice("Connected. Microphone and camera stay off until you enable them.");
    } catch (cause) {
      await room.disconnect();
      if (roomRef.current === room) roomRef.current = null;
      setError(cause instanceof Error ? cause.message : "Could not connect to the private voice room.");
      setNotice("");
    } finally {
      setConnecting(false);
    }
  }

  async function leaveRoom() {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) await room.disconnect();
    setConnected(false);
    setMicrophoneOn(false);
    setCameraOn(false);
    setRemoteCount(0);
    setNotice("You left the private voice room.");
  }

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room) return;
    try {
      const enabled = !microphoneOn;
      await room.localParticipant.setMicrophoneEnabled(enabled);
      setMicrophoneOn(enabled);
      setError("");
    } catch {
      setError("Microphone access failed. Allow access in your browser or choose another microphone, then retry.");
    }
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room) return;
    try {
      const enabled = !cameraOn;
      await room.localParticipant.setCameraEnabled(enabled);
      setCameraOn(enabled);
      setError("");
    } catch {
      setError("Camera access failed. Allow access in your browser or choose another camera, then retry.");
    }
  }

  useEffect(() => () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) void room.disconnect();
  }, [sessionId]);

  return <section className={styles.panel} aria-labelledby="livekit-voice-heading">
    <div className={styles.heading}>
      <div><span className={styles.eyebrow}>PRIVATE LIVE VOICE</span><h2 id="livekit-voice-heading">Voice room</h2></div>
      <span className={connected ? styles.connected : styles.disconnected} aria-live="polite">{connected ? "Connected" : connecting ? "Connecting" : "Not connected"}</span>
    </div>
    <p className={styles.description}>A short-lived join token is requested for this saved interview. The room name is assigned by the server. Audio and video are off until you enable them.</p>
    <div className={styles.controls}>
      {!connected ? <button type="button" className={styles.primary} onClick={() => void joinRoom()} disabled={connecting || !accessToken || !sessionId} aria-busy={connecting}><Phone size={15}/>{connecting ? "Preparing voice room…" : "Join voice room"}</button> : <>
        <button type="button" className={styles.secondary} onClick={() => void toggleMicrophone()} aria-pressed={microphoneOn}><span className="sr-only">{microphoneOn ? "Mute microphone" : "Enable microphone"}</span>{microphoneOn ? <Mic size={15}/> : <MicOff size={15}/>} {microphoneOn ? "Mute mic" : "Enable mic"}</button>
        <button type="button" className={styles.secondary} onClick={() => void toggleCamera()} aria-pressed={cameraOn}><span className="sr-only">{cameraOn ? "Turn camera off" : "Enable camera"}</span>{cameraOn ? <Video size={15}/> : <VideoOff size={15}/>} {cameraOn ? "Turn camera off" : "Enable camera"}</button>
        <button type="button" className={styles.danger} onClick={() => void leaveRoom()}><PhoneOff size={15}/>Leave room</button>
      </>}
    </div>
    {!accessToken && <p className={styles.hint} role="status">Sign in to join a private voice room.</p>}
    {!sessionId && <p className={styles.hint} role="status">Start a saved interview session before joining a voice room.</p>}
    {notice && <p className={styles.status} role="status">{notice}{connected && ` Remote participants: ${remoteCount}.`}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div ref={audioRef} className={styles.remoteAudio} aria-label="Remote interviewer audio" />
  </section>;
}
