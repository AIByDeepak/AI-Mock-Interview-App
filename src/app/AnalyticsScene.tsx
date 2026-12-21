"use client";

import { Component, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { prepareAnalyticsBars, shouldAnimateAnalyticsScene } from "./analyticsSceneModel.mjs";
import styles from "./AnalyticsScene.module.css";

type ModeCount = { mode: string; count: number };
type Bar = ReturnType<typeof prepareAnalyticsBars>[number];

const COLORS = ["#7c6cf1", "#5596e8", "#47b99c", "#e6a257", "#d87595", "#7285cf"];

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (query.addEventListener) query.addEventListener("change", onChange);
  else query.addListener(onChange);
  return () => {
    if (query.removeEventListener) query.removeEventListener("change", onChange);
    else query.removeListener(onChange);
  };
}

function getReducedMotion() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
function subscribeDocumentVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
function getDocumentVisibility() { return document.visibilityState !== "hidden"; }

function PracticeBar({ bar, index, total, animate }: { bar: Bar; index: number; total: number; animate: boolean }) {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !group.current) return;
    group.current.rotation.y = Math.sin(clock.elapsedTime * 0.45 + index * 0.7) * 0.035;
  });
  const spacing = 0.92;
  const start = -((total - 1) * spacing) / 2;
  return <group ref={group} position={[start + index * spacing, -0.78 + bar.height / 2, 0]}>
    <mesh castShadow receiveShadow>
      <boxGeometry args={[0.58, bar.height, 0.62]}/>
      <meshStandardMaterial color={COLORS[index % COLORS.length]} roughness={0.44} metalness={0.08}/>
    </mesh>
    <mesh position={[0, -bar.height / 2 - 0.035, 0]}>
      <boxGeometry args={[0.78, 0.035, 0.78]}/>
      <meshStandardMaterial color="#d9d7e5" roughness={0.8}/>
    </mesh>
  </group>;
}

function CssFallback({ bars }: { bars: Bar[] }) {
  const maximum = Math.max(1, ...bars.map((bar) => bar.count));
  return <div className={styles.fallback} aria-label="Practice mode counts">
    {bars.map(({ mode, count }) => <div className={styles.fallbackRow} key={mode}>
      <span title={mode}>{mode}</span><div className={styles.fallbackTrack}><span style={{ width: `${(count / maximum) * 100}%` }}/></div><b>{count}</b>
    </div>)}
  </div>;
}

class CanvasErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export default function AnalyticsScene({ modeBreakdown }: { modeBreakdown: ModeCount[] }) {
  const bars = useMemo(() => prepareAnalyticsBars(modeBreakdown), [modeBreakdown]);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => true);
  const documentVisible = useSyncExternalStore(subscribeDocumentVisibility, getDocumentVisibility, () => true);
  const animate = shouldAnimateAnalyticsScene({ reducedMotion, documentVisible });

  if (!bars.length) return null;
  const fallback = <CssFallback bars={bars}/>;

  return <section className={styles.root} aria-label="Visual practice summary">
    <div className={styles.heading}><span>3D PRACTICE LANDSCAPE</span><small>{reducedMotion ? "Still view" : "Subtle motion"} · saved session counts</small></div>
    <div className={styles.stage}>
      <CanvasErrorBoundary fallback={fallback}>
        <Canvas aria-hidden="true" fallback={fallback} frameloop={animate ? "always" : "demand"}
          dpr={[1, 1.25]} camera={{ position: [0, 2.1, 7], fov: 42 }} gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}>
          <ambientLight intensity={1.35}/>
          <directionalLight position={[-2, 5, 5]} intensity={2.1}/>
          <group>
            {bars.map((bar, index) => <PracticeBar key={bar.mode} bar={bar} index={index} total={bars.length} animate={animate}/>) }
          </group>
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  </section>;
}
