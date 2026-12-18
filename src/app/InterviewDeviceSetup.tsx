"use client";

import { RefObject, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Mic, MicOff } from "lucide-react";
import { releaseMediaResources } from "./mediaCleanup.mjs";
import { attachCameraPreview } from "./cameraPreview.mjs";
import { resumeAudioContextWhileCurrent } from "./deviceSetupLifecycle.mjs";

type DeviceOption = { deviceId: string; label: string };

function deviceError(error: unknown, label: string) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return `${label} permission was denied. Allow access in your browser settings and try again.`;
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") return `No ${label.toLowerCase()} device was found.`;
    if (error.name === "NotReadableError" || error.name === "TrackStartError") return `${label} is unavailable or already in use by another app.`;
    if (error.name === "OverconstrainedError") return `The selected ${label.toLowerCase()} is unavailable. Choose another device.`;
  }
  return `Could not start the ${label.toLowerCase()}. Check browser permissions and device availability.`;
}

export default function InterviewDeviceSetup({ videoRef, onCameraStateChange }: { videoRef: RefObject<HTMLVideoElement | null>; onCameraStateChange: (active: boolean) => void }) {
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraStreamVersion, setCameraStreamVersion] = useState(0);
  const [micBusy, setMicBusy] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<DeviceOption[]>([]);
  const [micDevices, setMicDevices] = useState<DeviceOption[]>([]);
  const [cameraId, setCameraId] = useState("");
  const [micId, setMicId] = useState("");
  const [level, setLevel] = useState(0);
  const [deviceNotice, setDeviceNotice] = useState("");
  const cameraStream = useRef<MediaStream | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const animationFrame = useRef<number | null>(null);
  const mounted = useRef(false);
  const cameraRequest = useRef(false);
  const micRequest = useRef(false);
  const cameraGeneration = useRef(0);
  const micGeneration = useRef(0);

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    // `devicechange` and permission requests can resolve after this panel unmounts.
    // Do not enqueue state updates once the interview room has been removed.
    if (!mounted.current) return;
    const cameras = devices.filter((device) => device.kind === "videoinput").map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Camera ${index + 1}` }));
    const microphones = devices.filter((device) => device.kind === "audioinput").map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Microphone ${index + 1}` }));
    setCameraDevices(cameras);
    setMicDevices(microphones);
    setCameraId((current) => current && cameras.some((device) => device.deviceId === current) ? current : cameras[0]?.deviceId ?? "");
    setMicId((current) => current && microphones.some((device) => device.deviceId === current) ? current : microphones[0]?.deviceId ?? "");
  }

  function stopCamera() {
    cameraGeneration.current += 1;
    cameraRequest.current = false;
    const stream = cameraStream.current;
    cameraStream.current = null;
    releaseMediaResources({ stream, audioContext: null, animationFrame: null });
    setCameraOn(false);
  }

  function stopMic() {
    micGeneration.current += 1;
    micRequest.current = false;
    const frame = animationFrame.current;
    animationFrame.current = null;
    const stream = micStream.current;
    micStream.current = null;
    const context = audioContext.current;
    audioContext.current = null;
    void releaseMediaResources({ stream, audioContext: context, animationFrame: frame });
    setMicOn(false);
    setLevel(0);
  }

  async function startCamera(deviceId = cameraId) {
    if (!navigator.mediaDevices?.getUserMedia) { setDeviceNotice("Camera access requires a secure HTTPS page and a supported browser."); return; }
    const generation = ++cameraGeneration.current;
    cameraRequest.current = true;
    setCameraBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" }), width: { ideal: 640 }, height: { ideal: 360 } }, audio: false });
      if (!mounted.current || generation !== cameraGeneration.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      cameraStream.current = stream;
      setCameraStreamVersion((value) => value + 1);
      stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (cameraStream.current === stream) stopCamera(); }, { once: true });
      setCameraOn(true);
      setDeviceNotice("");
      await refreshDevices();
    } catch (error) { if (mounted.current && generation === cameraGeneration.current) setDeviceNotice(deviceError(error, "Camera")); }
    finally { if (generation === cameraGeneration.current) { cameraRequest.current = false; if (mounted.current) setCameraBusy(false); } }
  }

  async function toggleCamera() {
    setDeviceNotice("");
    if (cameraOn) { stopCamera(); return; }
    if (cameraRequest.current) return;
    await startCamera();
  }

  async function toggleMic() {
    setDeviceNotice("");
    if (micOn) { stopMic(); return; }
    if (micRequest.current) return;
    if (!navigator.mediaDevices?.getUserMedia) { setDeviceNotice("Microphone access requires a secure HTTPS page and a supported browser."); return; }
    const generation = ++micGeneration.current;
    micRequest.current = true;
    setMicBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(micId ? { deviceId: { exact: micId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (!mounted.current || generation !== micGeneration.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      micStream.current = stream;
      const context = new AudioContext();
      audioContext.current = context;
      const resumed = await resumeAudioContextWhileCurrent(context, stream, () => mounted.current && generation === micGeneration.current && micStream.current === stream && audioContext.current === context);
      if (!resumed) {
        if (micStream.current === stream) micStream.current = null;
        if (audioContext.current === context) audioContext.current = null;
        return;
      }
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const measure = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) { const centered = (sample - 128) / 128; sum += centered * centered; }
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
        animationFrame.current = requestAnimationFrame(measure);
      };
      animationFrame.current = requestAnimationFrame(measure);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (micStream.current === stream) stopMic(); }, { once: true });
      setMicOn(true);
      await refreshDevices();
    } catch (error) {
      micStream.current?.getTracks().forEach((track) => track.stop());
      micStream.current = null;
      void audioContext.current?.close();
      audioContext.current = null;
      if (mounted.current) setDeviceNotice(deviceError(error, "Microphone"));
    }
    finally { if (generation === micGeneration.current) { micRequest.current = false; if (mounted.current) setMicBusy(false); } }
  }

  async function changeCamera(deviceId: string) {
    setCameraId(deviceId);
    if (cameraOn || cameraRequest.current) {
      stopCamera();
      setCameraOn(false);
      await startCamera(deviceId);
    }
  }

  async function changeMic(deviceId: string) {
    setMicId(deviceId);
    if (!micOn) return;
    if (micRequest.current) return;
    const generation = ++micGeneration.current;
    micRequest.current = true;
    setMicBusy(true);
    stopMic();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (!mounted.current || generation !== micGeneration.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      micStream.current = stream;
      const context = new AudioContext(); audioContext.current = context;
      const resumed = await resumeAudioContextWhileCurrent(context, stream, () => mounted.current && generation === micGeneration.current && micStream.current === stream && audioContext.current === context);
      if (!resumed) {
        if (micStream.current === stream) micStream.current = null;
        if (audioContext.current === context) audioContext.current = null;
        return;
      }
      const analyser = context.createAnalyser(); analyser.fftSize = 512; context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const measure = () => { analyser.getByteTimeDomainData(samples); let sum = 0; for (const sample of samples) { const centered = (sample - 128) / 128; sum += centered * centered; } setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4)); animationFrame.current = requestAnimationFrame(measure); };
      animationFrame.current = requestAnimationFrame(measure); setMicOn(true);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (micStream.current === stream) stopMic(); }, { once: true });
    } catch (error) { if (mounted.current) { stopMic(); setDeviceNotice(deviceError(error, "Microphone")); } }
    finally { micRequest.current = false; if (mounted.current) setMicBusy(false); }
  }

  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(refreshDevices).catch(() => undefined);
    const onDeviceChange = () => { void refreshDevices().catch(() => undefined); };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => {
      mounted.current = false;
      cameraGeneration.current += 1;
      micGeneration.current += 1;
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
      const camera = cameraStream.current; cameraStream.current = null;
      const microphone = micStream.current; micStream.current = null;
      const frame = animationFrame.current; animationFrame.current = null;
      const context = audioContext.current; audioContext.current = null;
      releaseMediaResources({ stream: camera, audioContext: null, animationFrame: null });
      void releaseMediaResources({ stream: microphone, audioContext: context, animationFrame: frame });
    };
    // Device references are owned by this component; cleanup must run only when the room leaves.
  }, []);

  useEffect(() => { onCameraStateChange(cameraOn); }, [cameraOn, onCameraStateChange]);

  useEffect(() => {
    const video = videoRef.current;
    const stream = cameraStream.current;
    if (!video || !cameraOn || !stream) return;
    return attachCameraPreview(video, stream, (message: string) => {
      if (mounted.current) setDeviceNotice(message);
    });
  }, [cameraOn, cameraStreamVersion, videoRef]);

  return <section className="device-setup" aria-label="Camera and microphone setup">
    <div className="device-setup-head"><div><strong>Device check</strong><small>Camera preview stays on this device. Microphone audio only drives the live input meter.</small></div></div>
    <div className="device-controls">
      <button className={`device-toggle ${cameraOn ? "device-active" : ""}`} type="button" onClick={() => void toggleCamera()} aria-pressed={cameraOn} aria-busy={cameraBusy} disabled={cameraBusy}><span>{cameraOn ? <Camera size={15}/> : <CameraOff size={15}/>}</span>{cameraBusy ? "Waiting for camera permission…" : cameraOn ? "Camera on" : "Turn camera on"}</button>
      <button className={`device-toggle ${micOn ? "device-active" : ""}`} type="button" onClick={() => void toggleMic()} aria-pressed={micOn} aria-busy={micBusy} disabled={micBusy}><span>{micOn ? <Mic size={15}/> : <MicOff size={15}/>}</span>{micBusy ? "Waiting for microphone permission…" : micOn ? "Microphone on" : "Test microphone"}</button>
      {cameraDevices.length > 1 && <label className="device-select">Camera<select value={cameraId} disabled={cameraBusy} onChange={(event) => void changeCamera(event.target.value)}>{cameraDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>}
      {micDevices.length > 1 && <label className="device-select">Microphone<select value={micId} disabled={micBusy} onChange={(event) => void changeMic(event.target.value)}>{micDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>}
      {micOn && <div className="mic-level" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}><span style={{ width: `${Math.round(level * 100)}%` }}/></div>}
    </div>
    {deviceNotice && <p className="device-error" role="alert">{deviceNotice}{/camera/i.test(deviceNotice) && <button className="device-retry" type="button" disabled={cameraBusy} onClick={() => { stopCamera(); void startCamera(cameraId); }}>Restart camera</button>}</p>}
  </section>;
}
