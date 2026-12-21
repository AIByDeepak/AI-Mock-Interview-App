"use client";

import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Mic, MicOff, MonitorOff, MonitorUp } from "lucide-react";
import { releaseMediaResources } from "./mediaCleanup.mjs";
import { attachCameraPreview, createMediaDeviceEnumerationGuard } from "./cameraPreview.mjs";
import { acquireMediaStream, audioResumeFailureNotice, createDeviceRequestGeneration, DEVICE_MEDIA_REQUEST_TIMEOUT_MS, displayShareFailureMessage, isKnownDeviceMissing, isOwnedMicrophoneResource, isUsableCameraStream, isUsableDisplayShareStream, keepCurrentDisplayShareOrStop, microphoneCaptureConstraints, refreshDeviceInventoryInBackground, resumeAudioContextWhileCurrent, stopDisplayShareStream } from "./deviceSetupLifecycle.mjs";

type DeviceOption = { deviceId: string; label: string };

function deviceError(error: unknown, label: string) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return `${label} permission was denied. Allow access in your browser settings and try again.`;
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") return `No ${label.toLowerCase()} device was found.`;
    if (error.name === "NotReadableError" || error.name === "TrackStartError") return `${label} is unavailable or already in use by another app.`;
    if (error.name === "OverconstrainedError") return `The selected ${label.toLowerCase()} is unavailable. Choose another device.`;
  }
  if (error instanceof Error && error.name === "TimeoutError") return `The ${label.toLowerCase()} permission request timed out. Check the browser prompt, then retry.`;
  return `Could not start the ${label.toLowerCase()}. Check browser permissions and device availability.`;
}

export default function InterviewDeviceSetup({ videoRef, onCameraStateChange, sessionId }: { videoRef: RefObject<HTMLVideoElement | null>; onCameraStateChange: (active: boolean) => void; sessionId: string }) {
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraPreviewReady, setCameraPreviewReady] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraStreamVersion, setCameraStreamVersion] = useState(0);
  const [micBusy, setMicBusy] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenShareBusy, setScreenShareBusy] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<DeviceOption[]>([]);
  const [micDevices, setMicDevices] = useState<DeviceOption[]>([]);
  const [cameraId, setCameraId] = useState("");
  const [micId, setMicId] = useState("");
  const [level, setLevel] = useState(0);
  const [deviceNotice, setDeviceNotice] = useState("");
  const [screenShareNotice, setScreenShareNotice] = useState("");
  const cameraStream = useRef<MediaStream | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const screenPreviewRef = useRef<HTMLVideoElement | null>(null);
  const screenShareRequestPending = useRef(false);
  const screenShareGeneration = useRef(createDeviceRequestGeneration());
  const screenSessionId = useRef(sessionId);
  const audioContext = useRef<AudioContext | null>(null);
  const animationFrame = useRef<number | null>(null);
  const mounted = useRef(false);
  const cameraRequest = useRef(false);
  const micRequest = useRef(false);
  const cameraAcquisition = useRef<AbortController | null>(null);
  const micAcquisition = useRef<AbortController | null>(null);
  const cameraGeneration = useRef(0);
  const micGeneration = useRef(createDeviceRequestGeneration());
  const deviceEnumeration = useRef(createMediaDeviceEnumerationGuard());
  const cameraIdRef = useRef(cameraId);
  const micIdRef = useRef(micId);
  const refreshDevicesRef = useRef<() => Promise<void>>(async () => {});

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const request = deviceEnumeration.current.begin();
    const devices = await navigator.mediaDevices.enumerateDevices();
    // `devicechange` and permission requests can resolve after this panel unmounts.
    // Do not enqueue state updates once the interview room has been removed.
    if (!mounted.current || !deviceEnumeration.current.isCurrent(request)) return;
    const cameras = devices.filter((device) => device.kind === "videoinput").map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Camera ${index + 1}` }));
    const microphones = devices.filter((device) => device.kind === "audioinput").map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Microphone ${index + 1}` }));
    const activeCameraId = cameraStream.current?.getVideoTracks()[0]?.getSettings?.().deviceId || cameraIdRef.current;
    const activeMicId = micStream.current?.getAudioTracks()[0]?.getSettings?.().deviceId || micIdRef.current;
    if (cameraStream.current && isKnownDeviceMissing(activeCameraId, cameras)) {
      stopCamera();
      setDeviceNotice("The active camera was disconnected. Choose another camera and restart the preview.");
    }
    if (micStream.current && isKnownDeviceMissing(activeMicId, microphones)) {
      stopMic();
      setDeviceNotice("The active microphone was disconnected. Choose another microphone or turn the mic test on again.");
    }
    setCameraDevices(cameras);
    setMicDevices(microphones);
    setCameraId((current) => current && cameras.some((device) => device.deviceId === current) ? current : cameras[0]?.deviceId ?? "");
    setMicId((current) => current && microphones.some((device) => device.deviceId === current) ? current : microphones[0]?.deviceId ?? "");
  }
  useEffect(() => { cameraIdRef.current = cameraId; }, [cameraId]);
  useEffect(() => { micIdRef.current = micId; }, [micId]);
  useEffect(() => { refreshDevicesRef.current = refreshDevices; });

  function stopCamera() {
    cameraGeneration.current += 1;
    cameraRequest.current = false;
    cameraAcquisition.current?.abort();
    cameraAcquisition.current = null;
    const stream = cameraStream.current;
    cameraStream.current = null;
    releaseMediaResources({ stream, audioContext: null, animationFrame: null });
    setCameraOn(false);
    setCameraPreviewReady(false);
  }

  function stopMic(invalidateRequest = true) {
    if (invalidateRequest) {
      micGeneration.current.invalidate();
      micRequest.current = false;
      micAcquisition.current?.abort();
      micAcquisition.current = null;
    }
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

  const stopScreenShare = useCallback((notice = "") => {
    screenShareGeneration.current.invalidate();
    screenShareRequestPending.current = false;
    const stream = screenStream.current;
    screenStream.current = null;
    stopDisplayShareStream(stream);
    setScreenSharing(false);
    setScreenShareBusy(false);
    if (notice) setScreenShareNotice(notice);
  }, []);

  async function startScreenShare() {
    const getDisplayMedia = navigator.mediaDevices?.getDisplayMedia;
    if (!getDisplayMedia) {
      setScreenShareNotice("Screen sharing requires a secure HTTPS page and a supported browser.");
      return;
    }
    if (screenShareRequestPending.current) return;
    const generation = screenShareGeneration.current.begin();
    screenShareRequestPending.current = true;
    setScreenShareBusy(true);
    setScreenShareNotice("");
    let adopted = false;
    try {
      // Called directly from the button's click handler so the browser can show its picker.
      const stream = await getDisplayMedia.call(navigator.mediaDevices, { video: true, audio: false });
      if (!keepCurrentDisplayShareOrStop(stream, () => mounted.current && screenShareGeneration.current.isCurrent(generation))) return;
      if (!isUsableDisplayShareStream(stream)) {
        stopDisplayShareStream(stream);
        setScreenShareNotice("The selected screen did not provide an active video track. Choose another screen and retry.");
        return;
      }
      screenStream.current = stream;
      adopted = true;
      setScreenSharing(true);
      stream.getVideoTracks().forEach((track) => track.addEventListener("ended", () => {
        if (screenStream.current === stream && screenShareGeneration.current.isCurrent(generation)) {
          stopScreenShare("Screen sharing ended from the browser picker.");
        }
      }, { once: true }));
    } catch (error) {
      if (mounted.current && screenShareGeneration.current.isCurrent(generation)) setScreenShareNotice(displayShareFailureMessage(error));
    } finally {
      if (screenShareGeneration.current.isCurrent(generation)) {
        screenShareRequestPending.current = false;
        if (!adopted) screenShareGeneration.current.finish(generation);
        setScreenShareBusy(false);
      }
    }
  }

  function toggleScreenShare() {
    if (screenSharing) {
      stopScreenShare("Screen sharing stopped.");
      return;
    }
    if (screenShareRequestPending.current) {
      stopScreenShare("Screen share request canceled. If the browser picker is open, cancel it there; a late selection will be stopped.");
      return;
    }
    void startScreenShare();
  }

  async function startCamera(deviceId = cameraId) {
    if (!navigator.mediaDevices?.getUserMedia) { setDeviceNotice("Camera access requires a secure HTTPS page and a supported browser."); return; }
    const generation = ++cameraGeneration.current;
    setCameraPreviewReady(false);
    cameraIdRef.current = deviceId;
    cameraRequest.current = true;
    setCameraBusy(true);
    const acquisition = new AbortController();
    cameraAcquisition.current = acquisition;
    try {
      const stream = await acquireMediaStream(navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), { video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" }), width: { ideal: 640 }, height: { ideal: 360 } }, audio: false }, { signal: acquisition.signal, timeoutMs: DEVICE_MEDIA_REQUEST_TIMEOUT_MS });
      if (!mounted.current || generation !== cameraGeneration.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      if (!isUsableCameraStream(stream)) {
        stream.getTracks().forEach((track) => track.stop());
        setDeviceNotice("The selected camera returned no active video track. Choose another camera and retry.");
        return;
      }
      cameraStream.current = stream;
      setCameraStreamVersion((value) => value + 1);
      stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (cameraStream.current === stream) { stopCamera(); setDeviceNotice("Camera stopped. Check the connection or select another camera, then restart the preview."); } }, { once: true });
      setCameraOn(true);
      setDeviceNotice("");
      refreshDeviceInventoryInBackground(refreshDevices);
    } catch (error) { if (mounted.current && generation === cameraGeneration.current) setDeviceNotice(deviceError(error, "Camera")); }
    finally { if (cameraAcquisition.current === acquisition) cameraAcquisition.current = null; if (generation === cameraGeneration.current) { cameraRequest.current = false; if (mounted.current) setCameraBusy(false); } }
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
    const generation = micGeneration.current.begin();
    micRequest.current = true;
    setMicBusy(true);
    const acquisition = new AbortController();
    micAcquisition.current = acquisition;
    try {
      const stream = await acquireMediaStream(navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), microphoneCaptureConstraints(navigator.mediaDevices, micId), { signal: acquisition.signal, timeoutMs: DEVICE_MEDIA_REQUEST_TIMEOUT_MS });
      if (!mounted.current || !micGeneration.current.isCurrent(generation)) { stream.getTracks().forEach((track) => track.stop()); return; }
      micStream.current = stream;
      const context = new AudioContext();
      audioContext.current = context;
      const resumed = await resumeAudioContextWhileCurrent(context, stream, () => mounted.current && micGeneration.current.isCurrent(generation) && micStream.current === stream && audioContext.current === context);
      if (!resumed) {
        if (micStream.current === stream) micStream.current = null;
        if (audioContext.current === context) audioContext.current = null;
        const notice = audioResumeFailureNotice(mounted.current, micGeneration.current.isCurrent(generation));
        if (notice) setDeviceNotice(notice);
        return;
      }
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const measure = () => {
        if (!isOwnedMicrophoneResource({ isMounted: mounted.current, stream, currentStream: micStream.current, context, currentContext: audioContext.current })) return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) { const centered = (sample - 128) / 128; sum += centered * centered; }
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
        animationFrame.current = requestAnimationFrame(measure);
      };
      animationFrame.current = requestAnimationFrame(measure);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (micStream.current === stream) { stopMic(); setDeviceNotice("Microphone stopped. Check the connection or select another microphone, then retry."); } }, { once: true });
      setMicOn(true);
      refreshDeviceInventoryInBackground(refreshDevices);
    } catch (error) {
      if (mounted.current && micGeneration.current.isCurrent(generation)) {
        stopMic(false);
        setDeviceNotice(deviceError(error, "Microphone"));
      }
    }
    finally { if (micAcquisition.current === acquisition) micAcquisition.current = null; if (micGeneration.current.finish(generation)) { micRequest.current = false; if (mounted.current) setMicBusy(false); } }
  }

  async function changeCamera(deviceId: string) {
    cameraIdRef.current = deviceId;
    setCameraId(deviceId);
    if (cameraOn || cameraRequest.current) {
      stopCamera();
      setCameraOn(false);
      await startCamera(deviceId);
    }
  }

  async function changeMic(deviceId: string) {
    micIdRef.current = deviceId;
    setMicId(deviceId);
    if (!micOn) return;
    if (micRequest.current) return;
    if (!navigator.mediaDevices?.getUserMedia) { setDeviceNotice("Microphone access requires a secure HTTPS page and a supported browser."); return; }
    // Invalidate and dispose the old request/stream before reserving the replacement generation.
    stopMic();
    const generation = micGeneration.current.begin();
    micRequest.current = true;
    setMicBusy(true);
    const acquisition = new AbortController();
    micAcquisition.current = acquisition;
    try {
      const stream = await acquireMediaStream(navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), microphoneCaptureConstraints(navigator.mediaDevices, deviceId), { signal: acquisition.signal, timeoutMs: DEVICE_MEDIA_REQUEST_TIMEOUT_MS });
      if (!mounted.current || !micGeneration.current.isCurrent(generation)) { stream.getTracks().forEach((track) => track.stop()); return; }
      micStream.current = stream;
      const context = new AudioContext(); audioContext.current = context;
      const resumed = await resumeAudioContextWhileCurrent(context, stream, () => mounted.current && micGeneration.current.isCurrent(generation) && micStream.current === stream && audioContext.current === context);
      if (!resumed) {
        if (micStream.current === stream) micStream.current = null;
        if (audioContext.current === context) audioContext.current = null;
        const notice = audioResumeFailureNotice(mounted.current, micGeneration.current.isCurrent(generation));
        if (notice) setDeviceNotice(notice);
        return;
      }
      const analyser = context.createAnalyser(); analyser.fftSize = 512; context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const measure = () => { if (!isOwnedMicrophoneResource({ isMounted: mounted.current, stream, currentStream: micStream.current, context, currentContext: audioContext.current })) return; analyser.getByteTimeDomainData(samples); let sum = 0; for (const sample of samples) { const centered = (sample - 128) / 128; sum += centered * centered; } setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4)); animationFrame.current = requestAnimationFrame(measure); };
      animationFrame.current = requestAnimationFrame(measure); setMicOn(true);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (micStream.current === stream) { stopMic(); setDeviceNotice("Microphone stopped. Check the connection or select another microphone, then retry."); } }, { once: true });
    } catch (error) {
      if (mounted.current && micGeneration.current.isCurrent(generation)) {
        stopMic(false);
        setDeviceNotice(deviceError(error, "Microphone"));
      }
    }
    finally { if (micAcquisition.current === acquisition) micAcquisition.current = null; if (micGeneration.current.finish(generation)) { micRequest.current = false; if (mounted.current) setMicBusy(false); } }
  }

  useEffect(() => {
    const displayShareRequests = screenShareGeneration.current;
    const micRequestGenerations = micGeneration.current;
    const deviceRequestGuard = deviceEnumeration.current;
    mounted.current = true;
    void Promise.resolve().then(() => refreshDevicesRef.current()).catch(() => undefined);
    const onDeviceChange = () => { void refreshDevicesRef.current().catch(() => undefined); };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => {
      mounted.current = false;
      deviceRequestGuard.invalidate();
      cameraGeneration.current += 1;
      micRequestGenerations.invalidate();
      cameraAcquisition.current?.abort(); cameraAcquisition.current = null;
      micAcquisition.current?.abort(); micAcquisition.current = null;
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
      const camera = cameraStream.current; cameraStream.current = null;
      const microphone = micStream.current; micStream.current = null;
      const frame = animationFrame.current; animationFrame.current = null;
      const context = audioContext.current; audioContext.current = null;
      displayShareRequests.invalidate();
      screenShareRequestPending.current = false;
      const display = screenStream.current; screenStream.current = null;
      stopDisplayShareStream(display);
      releaseMediaResources({ stream: camera, audioContext: null, animationFrame: null });
      void releaseMediaResources({ stream: microphone, audioContext: context, animationFrame: frame });
    };
    // Device references are owned by this component; cleanup must run only when the room leaves.
  }, []);

  useEffect(() => {
    if (screenSessionId.current === sessionId) return;
    screenSessionId.current = sessionId;
    stopScreenShare("Screen sharing stopped because the interview session changed.");
  }, [sessionId, stopScreenShare]);

  useEffect(() => {
    // The outer preview hides its video element while idle. Reveal it when the
    // live track is acquired so the browser compositor can deliver the first
    // frame; the device control still reports "on" only after preview readiness.
    onCameraStateChange(cameraOn);
  }, [cameraOn, onCameraStateChange]);

  useEffect(() => {
    const video = videoRef.current;
    const stream = cameraStream.current;
    if (!video || !cameraOn || !stream) return;
    return attachCameraPreview(video, stream, (message: string) => {
      if (mounted.current) setDeviceNotice(message);
    }, { onReady: (ready: boolean) => { if (mounted.current) setCameraPreviewReady(ready); } });
  }, [cameraOn, cameraStreamVersion, videoRef]);

  useEffect(() => {
    const video = screenPreviewRef.current;
    const stream = screenStream.current;
    if (!screenSharing || !video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {
      if (screenStream.current === stream) setScreenShareNotice("Screen sharing is active, but the local preview could not start. Stop sharing and try again.");
    });
    return () => {
      if (video.srcObject === stream) {
        video.pause();
        video.srcObject = null;
      }
    };
  }, [screenSharing]);

  return <section className="device-setup" aria-label="Camera and microphone setup">
    <div className="device-setup-head"><div><strong>Device check</strong><small>Camera preview stays on this device. Microphone audio only drives the live input meter.</small></div></div>
    <div className="device-controls">
      <button className={`device-toggle ${cameraOn && cameraPreviewReady ? "device-active" : ""}`} type="button" onClick={() => void toggleCamera()} aria-pressed={cameraOn && cameraPreviewReady} aria-busy={cameraBusy || (cameraOn && !cameraPreviewReady)} disabled={cameraBusy}><span>{cameraOn ? <Camera size={15}/> : <CameraOff size={15}/>}</span>{cameraBusy ? "Waiting for camera permission…" : cameraOn ? cameraPreviewReady ? "Camera on" : "Waiting for camera preview…" : "Turn camera on"}</button>
      <button className={`device-toggle ${micOn ? "device-active" : ""}`} type="button" onClick={() => void toggleMic()} aria-pressed={micOn} aria-busy={micBusy} disabled={micBusy}><span>{micOn ? <Mic size={15}/> : <MicOff size={15}/>}</span>{micBusy ? "Waiting for microphone permission…" : micOn ? "Microphone on" : "Test microphone"}</button>
      <button className={`device-toggle ${screenSharing ? "device-active" : ""}`} type="button" onClick={toggleScreenShare} aria-pressed={screenSharing} aria-busy={screenShareBusy}><span>{screenSharing ? <MonitorOff size={15}/> : <MonitorUp size={15}/>}</span>{screenShareBusy ? "Opening screen picker…" : screenSharing ? "Stop screen share" : "Share screen"}</button>
      {cameraDevices.length > 1 && <label className="device-select">Camera<select value={cameraId} disabled={cameraBusy} onChange={(event) => void changeCamera(event.target.value)}>{cameraDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>}
      {micDevices.length > 1 && <label className="device-select">Microphone<select value={micId} disabled={micBusy} onChange={(event) => void changeMic(event.target.value)}>{micDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>}
      {micOn && <div className="mic-level" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}><span style={{ width: `${Math.round(level * 100)}%` }}/></div>}
    </div>
    {screenSharing && <div className="screen-share-preview"><video ref={screenPreviewRef} autoPlay muted playsInline aria-label="Your shared screen preview"/><span>Screen share preview</span></div>}
    {screenShareNotice && <p className="device-error" role="alert">{screenShareNotice}</p>}
    {deviceNotice && <p className="device-error" role="alert">{deviceNotice}{/camera/i.test(deviceNotice) && <button className="device-retry" type="button" disabled={cameraBusy} onClick={() => { stopCamera(); void startCamera(cameraId); }}>Restart camera</button>}</p>}
  </section>;
}
