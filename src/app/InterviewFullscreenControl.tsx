"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { createInterviewFullscreenController } from "./interviewFullscreen.mjs";

type Status = { isFullscreen: boolean; supported: boolean; pending: boolean; error: string };

export default function InterviewFullscreenControl({ targetRef }: { targetRef: React.RefObject<HTMLElement | null> }) {
  const [status, setStatus] = useState<Status>({ isFullscreen: false, supported: false, pending: false, error: "" });
  const controller = useRef<ReturnType<typeof createInterviewFullscreenController> | null>(null);

  useEffect(() => {
    const current = createInterviewFullscreenController({ documentRef: document, getTarget: () => targetRef.current, onState: setStatus });
    controller.current = current;
    current.start();
    return () => {
      current.dispose();
      if (controller.current === current) controller.current = null;
    };
  }, [targetRef]);

  return <>
    <button type="button" className="room-fullscreen" onClick={() => void controller.current?.toggle()}
      aria-label={status.isFullscreen ? "Exit fullscreen interview" : "Enter fullscreen interview"}
      aria-pressed={status.isFullscreen} aria-busy={status.pending}
      title={status.supported ? "Toggle fullscreen interview" : "Fullscreen is not supported in this browser"}
      disabled={!status.supported || status.pending}>
      {status.isFullscreen ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}
      {status.pending ? "Changing view…" : status.isFullscreen ? "Exit fullscreen" : "Fullscreen"}
    </button>
    {status.error && <span className="room-fullscreen-error" role="status">{status.error}</span>}
  </>;
}
