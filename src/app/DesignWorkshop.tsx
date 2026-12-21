"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, Blocks, Braces, Database, GitBranch, Layers3, MoveDown, MoveLeft, MoveRight, MoveUp, Plus, Redo2, RotateCcw, Server, Trash2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import styles from "./DesignWorkshop.module.css";
import { autoLayoutDiagram, connectDiagram, createDebouncedDiagramWriter, createDesignExample, createDiagramHistory, designDiagramForDisplay, isDiagramImportFileWithinLimit, layoutSequenceDiagram, limitUmlMemberDraft, moveDiagramNode, normalizeUmlMembers, panDiagramTransform, parseDiagramImport, releaseDiagramExportUrlAfterDownload, removeDiagramNode, zoomDiagramTransformAt } from "./designDiagram.mjs";
import { loadDesignBoard, saveDesignBoard, saveLocalDesignBoard } from "./designBoardPersistence.mjs";
import { rasterizeDesignDiagramSvg, renderDesignDiagramSvg } from "./designDiagramExport.mjs";
import { requestAuthenticatedJson } from "./providerRequest.mjs";
import { buildDesignReviewRequest, createDesignReviewLifecycle, DESIGN_REVIEW_TIMEOUT_MS, parseDesignReviewResponse } from "./designReviewModel.mjs";

type DiagramMode = "HLD" | "LLD";
type NodeKind = "client" | "service" | "database" | "queue" | "class" | "load-balancer" | "api-gateway" | "cache" | "cdn" | "object-storage" | "kubernetes" | "interface" | "participant";
type DiagramNode = { id: string; kind: NodeKind; title: string; detail: string; x: number; y: number; attributes?: string[]; methods?: string[] };
type DiagramEdge = { id: string; from: string; to: string; label: string };
type SavedDiagram = { nodes: DiagramNode[]; edges: DiagramEdge[] };
type DiagramTransform = { scale: number; x: number; y: number };
type NodeDrag = { nodeId: string; offsetX: number; offsetY: number; transform: DiagramTransform; latest: SavedDiagram };
type DesignReviewState = { identity: string; status: "idle" | "busy" | "error" | "ready"; error?: string; review?: string; assumptions?: string[] };
const NODE_WIDTH = 190;
const NODE_HEIGHT = 78;

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8080" : "");
const templates: Record<NodeKind, Omit<DiagramNode, "id"|"x"|"y">> = {
  client: { kind: "client", title: "Client", detail: "Web or mobile app" },
  service: { kind: "service", title: "Service", detail: "Business logic" },
  database: { kind: "database", title: "Database", detail: "Persistent storage" },
  queue: { kind: "queue", title: "Message queue", detail: "Async work" },
  class: { kind: "class", title: "Class / module", detail: "Responsibility + interface" },
  "load-balancer": { kind: "load-balancer", title: "Load balancer", detail: "Distribute incoming traffic" },
  "api-gateway": { kind: "api-gateway", title: "API gateway", detail: "Routing, auth, and rate limits" },
  cache: { kind: "cache", title: "Cache", detail: "Low-latency data access" },
  cdn: { kind: "cdn", title: "CDN", detail: "Edge content delivery" },
  "object-storage": { kind: "object-storage", title: "Object storage", detail: "Files and blob data" },
  kubernetes: { kind: "kubernetes", title: "Kubernetes", detail: "Container orchestration" },
  interface: { kind: "interface", title: "Interface", detail: "Contract and operations" },
  participant: { kind: "participant", title: "Sequence participant", detail: "Actor or service lifeline" },
};
const icons: Record<NodeKind, typeof Server> = { client: Blocks, service: Server, database: Database, queue: GitBranch, class: Braces, "load-balancer": MoveRight, "api-gateway": GitBranch, cache: RotateCcw, cdn: Layers3, "object-storage": ArrowDownToLine, kubernetes: Blocks, interface: Braces, participant: GitBranch };

function freshDiagram(): SavedDiagram { return { nodes: [], edges: [] }; }

export default function DesignWorkshop({ token }: { token: string }) {
  const boardRef = useRef<HTMLDivElement>(null);
  const persistence = useRef<ReturnType<typeof createDebouncedDiagramWriter> | null>(null);
  const remoteSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const panStart = useRef<{ pointerId: number; clientX: number; clientY: number; transform: DiagramTransform } | null>(null);
  const nodeDrag = useRef<NodeDrag | null>(null);
  const history = useRef({ HLD: createDiagramHistory(freshDiagram()), LLD: createDiagramHistory(freshDiagram()) });
  const reviewLifecycle = useRef(createDesignReviewLifecycle());
  const [mode, setMode] = useState<DiagramMode>("HLD");
  const [lldView, setLldView] = useState<"graph" | "sequence">("graph");
  const [diagram, setDiagram] = useState<SavedDiagram>(freshDiagram);
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 570 });
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const [selectedId, setSelectedId] = useState("");
  const [edgeLabel, setEdgeLabel] = useState("request / response");
  const [umlDraft, setUmlDraft] = useState<{ key: string; value: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [readyIdentity, setReadyIdentity] = useState("");
  const [savedToAccount, setSavedToAccount] = useState(false);
  const [reviewState, setReviewState] = useState<DesignReviewState>({ identity: "", status: "idle" });
  const identity = `${mode}:${token}`;
  const ready = readyIdentity === identity;
  const currentReview = reviewState.identity === identity ? reviewState : { identity, status: "idle" as const };

  useEffect(() => () => reviewLifecycle.current.invalidate(), [identity]);

  async function reviewDesign() {
    if (!token) { setReviewState({ identity, status: "error", error: "Sign in to request an AI design review." }); return; }
    if (!ready) return;
    const prepared = buildDesignReviewRequest(mode, diagram);
    if (!prepared.ok) { setReviewState({ identity, status: "error", error: prepared.error ?? "The diagram cannot be reviewed." }); return; }
    const request = reviewLifecycle.current.begin();
    setReviewState({ identity, status: "busy" });
    try {
      const payload = await requestAuthenticatedJson(fetch, `${API_BASE}/api/design/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(prepared.request),
        signal: request.signal,
      }, () => undefined, DESIGN_REVIEW_TIMEOUT_MS) as { review?: unknown; assumptions?: unknown };
      if (!reviewLifecycle.current.isCurrent(request.generation)) return;
      const result = parseDesignReviewResponse(payload);
      setReviewState({ identity, status: "ready", review: result.review, assumptions: result.assumptions });
    } catch (cause) {
      if (!reviewLifecycle.current.isCurrent(request.generation) || request.signal.aborted) return;
      setReviewState({ identity, status: "error", error: cause instanceof Error ? cause.message : "Could not review this design. Retry the request." });
    } finally {
      reviewLifecycle.current.finish(request.generation);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void loadDesignBoard({ token, mode, apiBase: API_BASE }).then((result) => {
        if (cancelled) return;
        const restored = result.diagram as SavedDiagram;
        history.current[mode].reset(restored);
        setHistoryState({ canUndo: false, canRedo: false });
        setDiagram(restored);
        const viewportWidth = Math.max(260, boardRef.current?.clientWidth ?? 1200);
        const contentWidth = restored.nodes.reduce((max, node) => Math.max(max, node.x + NODE_WIDTH + 16), viewportWidth);
        const contentHeight = restored.nodes.reduce((max, node) => Math.max(max, node.y + NODE_HEIGHT + 16), 570);
        setCanvasSize({ width: contentWidth, height: contentHeight });
        setTransform({ scale: 1, x: 0, y: 0 });
        setSelectedId("");
        setSavedToAccount(result.source === "account");
        setReadyIdentity(identity);
        if (result.warning) setNotice(result.warning);
      }).catch((error: unknown) => {
        if (cancelled) return;
        history.current[mode].reset(freshDiagram());
        setHistoryState({ canUndo: false, canRedo: false });
        setDiagram(freshDiagram());
        setReadyIdentity(identity);
        setNotice(error instanceof Error ? error.message : "Could not load your account design board.");
      });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [identity, mode, token]);

  useEffect(() => {
    let disposed = false;
    const writer = createDebouncedDiagramWriter((value: SavedDiagram) => {
      try { saveLocalDesignBoard(window.localStorage, mode, value, token); }
      catch { window.setTimeout(() => setNotice("Local storage is full. Export this board before continuing."), 0); }
      if (!token) return;
      remoteSaveQueue.current = remoteSaveQueue.current.catch(() => undefined).then(async () => {
        await saveDesignBoard({ token, mode, diagram: value, apiBase: API_BASE });
        if (!disposed) setSavedToAccount(true);
      }).catch((error: unknown) => {
        if (!disposed) setNotice(error instanceof Error ? `Saved in this browser, but account sync failed: ${error.message}` : "Saved in this browser, but account sync failed.");
      });
    });
    persistence.current = writer;
    return () => { writer.flush(); disposed = true; persistence.current = null; };
  }, [mode, token]);

  useEffect(() => {
    if (!ready) return;
    persistence.current?.schedule(diagram);
  }, [diagram, mode, ready]);

  const visibleDiagram = designDiagramForDisplay(diagram, ready) as SavedDiagram;
  const selected = visibleDiagram.nodes.find((node) => node.id === selectedId);
  const selectedPeers = visibleDiagram.nodes.filter((node) => node.id !== selectedId);
  function updateDiagram(next: SavedDiagram | ((current: SavedDiagram) => SavedDiagram)) {
    const value = typeof next === "function" ? next(diagram) : next;
    setDiagram(history.current[mode].commit(value));
    setHistoryState({ canUndo: history.current[mode].canUndo(), canRedo: history.current[mode].canRedo() });
  }

  function restoreHistory(action: "undo" | "redo") {
    if (!ready) return;
    const snapshot = history.current[mode][action]();
    setDiagram(snapshot);
    setHistoryState({ canUndo: history.current[mode].canUndo(), canRedo: history.current[mode].canRedo() });
  }

  function loadExample() {
    if (!ready) return;
    const example = createDesignExample(mode) as SavedDiagram;
    updateDiagram(example);
    setCanvasSize((current) => ({ ...current, height: Math.max(current.height, 260) }));
    setSelectedId(example.nodes[0]?.id ?? "");
    setNotice(`${mode} example loaded. Edit the components and connections to fit your design.`);
  }

  function addNode(kind: NodeKind) {
    if (!ready) return;
    const n = diagram.nodes.length;
    const columns = Math.max(1, Math.floor((canvasSize.width - 60) / 260));
    const node: DiagramNode = { ...templates[kind], id: crypto.randomUUID(), x: 60 + (n % columns) * 260, y: 60 + Math.floor(n / columns) * 150 };
    setCanvasSize((current) => ({ ...current, height: Math.max(current.height, node.y + NODE_HEIGHT + 24) }));
    updateDiagram((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelectedId(node.id); setNotice("");
  }

  function connect(to: string) {
    if (!selectedId || selectedId === to) return;
    try { updateDiagram(connectDiagram(diagram,selectedId,to,edgeLabel)); setNotice("Connection added."); }
    catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not connect these components."); }
  }

  function removeSelected() {
    if (!ready) return;
    if (!selectedId) return;
    updateDiagram(removeDiagramNode(diagram,selectedId));
    setSelectedId(""); setNotice("Selected component and its connections removed.");
  }

  function updateSelected(field: "title"|"detail", value: string) {
    if (!selectedId || !ready) return;
    updateDiagram({ ...diagram, nodes: diagram.nodes.map((node) => node.id === selectedId ? { ...node, [field]: value.slice(0, field === "title" ? 60 : 140) } : node) });
  }

  function updateClassMembers(field: "attributes" | "methods", value: string) {
    if (!selectedId || !ready) return;
    const members = normalizeUmlMembers(value.split("\n"));
    updateDiagram({ ...diagram, nodes: diagram.nodes.map((node) => node.id === selectedId ? { ...node, [field]: members } : node) });
  }

  function commitClassMemberDraft(field: "attributes" | "methods", value: string) {
    updateClassMembers(field, value);
    setUmlDraft(null);
  }

  function changeMode(next: DiagramMode) {
    if (next === mode) return;
    setReadyIdentity("");
    setSelectedId("");
    setTransform({ scale: 1, x: 0, y: 0 });
    setNotice("");
    setMode(next);
  }

  function autoLayout() {
    if (!ready) return;
    const width = Math.max(260, boardRef.current?.clientWidth ?? canvasSize.width);
    const height = Math.max(570, canvasSize.height);
    const layout = autoLayoutDiagram(diagram.nodes, { boardWidth: width, boardHeight: height });
    setCanvasSize({ width: layout.width, height: layout.height });
    updateDiagram({ ...diagram, nodes: layout.nodes as DiagramNode[] });
    setTransform({ scale: 1, x: 0, y: 0 });
    setNotice("Components arranged without overlap.");
  }

  function handleBoardPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest("[data-diagram-node]") || event.button !== 0 || !ready) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panStart.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, transform };
  }

  function handleBoardPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = panStart.current;
    if (!start) return;
    if (start.pointerId !== event.pointerId) return;
    setTransform(panDiagramTransform(start.transform, event.clientX - start.clientX, event.clientY - start.clientY));
  }

  function handleBoardPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (panStart.current?.pointerId === event.pointerId) panStart.current = null;
  }

  function startNodeDrag(event: React.PointerEvent<HTMLElement>, node: DiagramNode) {
    if (!ready || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedId(node.id);
    const bounds = boardRef.current?.getBoundingClientRect();
    const x = bounds ? (event.clientX - bounds.left - transform.x) / transform.scale : node.x;
    const y = bounds ? (event.clientY - bounds.top - transform.y) / transform.scale : node.y;
    nodeDrag.current = { nodeId: node.id, offsetX: x - node.x, offsetY: y - node.y, transform, latest: diagram };
  }

  function dragNode(event: React.PointerEvent<HTMLElement>) {
    const drag = nodeDrag.current;
    const bounds = boardRef.current?.getBoundingClientRect();
    if (!ready || !drag || !bounds || (event.buttons & 1) !== 1) return;
    const x = (event.clientX - bounds.left - drag.transform.x) / drag.transform.scale - drag.offsetX;
    const y = (event.clientY - bounds.top - drag.transform.y) / drag.transform.scale - drag.offsetY;
    drag.latest = { ...drag.latest, nodes: moveDiagramNode(drag.latest.nodes, drag.nodeId, x, y, canvasSize.width, canvasSize.height) };
    setDiagram(drag.latest);
  }

  function finishNodeDrag() {
    const drag = nodeDrag.current;
    if (!drag) return;
    nodeDrag.current = null;
    setDiagram(history.current[mode].commit(drag.latest));
    setHistoryState({ canUndo: history.current[mode].canUndo(), canRedo: history.current[mode].canRedo() });
  }

  function handleBoardWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    setTransform((current) => zoomDiagramTransformAt(current, event.deltaY < 0 ? 1.1 : 0.9,
      { x: event.clientX - bounds.left, y: event.clientY - bounds.top }));
  }

  function zoom(factor: number) {
    const bounds = boardRef.current?.getBoundingClientRect();
    setTransform((current) => zoomDiagramTransformAt(current, factor,
      { x: (bounds?.width ?? 0) / 2, y: (bounds?.height ?? 0) / 2 }));
  }

  function resetView() { setTransform({ scale: 1, x: 0, y: 0 }); }
  function pan(dx: number, dy: number) { setTransform((current) => panDiagramTransform(current, dx, dy)); }

  useEffect(() => {
    const board = boardRef.current;
    if (!board || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setCanvasSize((current) => ({ ...current, width: Math.max(current.width, Math.max(260, width)) }));
    });
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName))) return;
      if (key === "z" || key === "y") {
        if (!ready) return;
        event.preventDefault();
        const snapshot = history.current[mode][key === "y" || event.shiftKey ? "redo" : "undo"]();
        setDiagram(snapshot);
        setHistoryState({ canUndo: history.current[mode].canUndo(), canRedo: history.current[mode].canRedo() });
      } else if (key === "+" || key === "=") {
        event.preventDefault();
        const bounds = boardRef.current?.getBoundingClientRect();
        setTransform((current) => zoomDiagramTransformAt(current, 1.1, { x: (bounds?.width ?? 0) / 2, y: (bounds?.height ?? 0) / 2 }));
      } else if (key === "-") {
        event.preventDefault();
        const bounds = boardRef.current?.getBoundingClientRect();
        setTransform((current) => zoomDiagramTransformAt(current, 0.9, { x: (bounds?.width ?? 0) / 2, y: (bounds?.height ?? 0) / 2 }));
      } else if (key === "0") {
        event.preventDefault(); setTransform({ scale: 1, x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, ready]);

  function exportDiagram() {
    if (!ready) return;
    const payload = JSON.stringify({ version: 1, mode, ...diagram }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `interviewos-${mode.toLowerCase()}-diagram.json`; anchor.click(); releaseDiagramExportUrlAfterDownload(url);
    setNotice("Diagram exported as JSON.");
  }

  async function exportDiagramImage(format: "svg" | "png") {
    if (!ready) return;
    let url = "";
    try {
      const svg = renderDesignDiagramSvg(diagram, mode);
      const blob = format === "svg"
        ? new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
        : await rasterizeDesignDiagramSvg(svg);
      url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `interviewos-${mode.toLowerCase()}-diagram.${format}`;
      anchor.click();
      setNotice(`Diagram exported as ${format.toUpperCase()}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `Could not export diagram as ${format.toUpperCase()}.`);
    } finally {
      if (url) window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  }

  async function importDiagram(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !ready) return;
    try {
      if (!isDiagramImportFileWithinLimit(file.size)) throw new Error("Diagram files must be smaller than 1 MB.");
      const imported = parseDiagramImport(await file.text(), mode) as SavedDiagram;
      const width = Math.max(260, boardRef.current?.clientWidth ?? 1200,
        imported.nodes.reduce((max, node) => Math.max(max, node.x + NODE_WIDTH + 16), 0));
      const height = Math.max(570, imported.nodes.reduce((max, node) => Math.max(max, node.y + NODE_HEIGHT + 16), 0));
      setCanvasSize({ width, height });
      updateDiagram(imported);
      setSelectedId("");
      setTransform({ scale: 1, x: 0, y: 0 });
      setNotice("Diagram imported and saved to this board.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not import this diagram file.");
    }
  }

  function resetDiagram() {
    if (!ready) return;
    updateDiagram(freshDiagram()); setSelectedId(""); setNotice("Board cleared.");
  }

  const positions = new Map(visibleDiagram.nodes.map((node) => [node.id, node]));
  const sequenceLayout = layoutSequenceDiagram(visibleDiagram) as {
    participants: { id: string; title: string; detail: string; x: number; centerX: number; index: number }[];
    messages: { id: string; from: string; to: string; label: string; order: number; y: number }[];
    participantWidth: number; width: number; height: number; lifelineTop: number; lifelineBottom: number;
    hasParticipants: boolean; hasMessages: boolean;
  };
  const sequenceView = mode === "LLD" && lldView === "sequence";
  const stageWidth = sequenceView ? sequenceLayout.width : canvasSize.width;
  const stageHeight = sequenceView ? sequenceLayout.height : canvasSize.height;
  return <div className={styles.page}>
    <header className={styles.heading}><div><div className={styles.eyebrow}><Layers3 size={13}/> SYSTEM DESIGN PRACTICE</div><h1>Design workshop</h1><p>Sketch service boundaries or class relationships. HLD and LLD boards sync to your account and remain available in this browser.</p><small className={styles.syncStatus} role="status">{!ready ? "Loading your board…" : savedToAccount ? "Saved to your account" : "Saving a local draft"}</small></div><div className={styles.modeSwitch} role="group" aria-label="Diagram detail level"><button className={mode === "HLD" ? styles.modeActive : ""} onClick={() => changeMode("HLD")}>High-level design</button><button className={mode === "LLD" ? styles.modeActive : ""} onClick={() => changeMode("LLD")}>Low-level design</button></div></header>
    <div className={styles.toolbar}>
      <div className={styles.palette} aria-label="Add design component">
        {(mode === "HLD" ? ["client","load-balancer","api-gateway","service","cache","database","queue","cdn","object-storage","kubernetes"] as NodeKind[] : ["class","interface","participant","service","database","queue"] as NodeKind[]).map((kind) => { const Icon = icons[kind]; return <button key={kind} className={styles.tool} onClick={() => addNode(kind)}><Icon size={15}/><span>{templates[kind].title}</span><Plus size={12}/></button>; })}
      </div>
      <button type="button" className={styles.action} onClick={loadExample} disabled={!ready} aria-label={`Load ${mode} example diagram`}>Load example</button>
      {mode === "LLD" && <div className={styles.viewToggle} role="group" aria-label="LLD diagram view">
        <button type="button" className={lldView === "graph" ? styles.modeActive : ""} aria-pressed={lldView === "graph"} onClick={() => setLldView("graph")}>Graph</button>
        <button type="button" className={lldView === "sequence" ? styles.modeActive : ""} aria-pressed={lldView === "sequence"} onClick={() => setLldView("sequence")}>Sequence</button>
      </div>}
      <div className={styles.actions} role="group" aria-label="Diagram editing actions">
        <button onClick={() => restoreHistory("undo")} className={styles.action} disabled={!ready || !historyState.canUndo} aria-label="Undo diagram change" title="Undo (Ctrl/Command+Z)"><Undo2 size={14}/> Undo</button>
        <button onClick={() => restoreHistory("redo")} className={styles.action} disabled={!ready || !historyState.canRedo} aria-label="Redo diagram change" title="Redo (Ctrl/Command+Shift+Z)"><Redo2 size={14}/> Redo</button>
        <button onClick={autoLayout} className={styles.action} disabled={!ready || !visibleDiagram.nodes.length} aria-label="Automatically arrange components" title="Arrange components in a non-overlapping grid"><Layers3 size={14}/> Auto layout</button>
        <button onClick={exportDiagram} className={styles.action} disabled={!ready} aria-label="Export diagram as JSON"><ArrowDownToLine size={14}/> Export</button>
        <button onClick={() => void exportDiagramImage("svg")} className={styles.action} disabled={!ready} aria-label="Download diagram as SVG">SVG</button>
        <button onClick={() => void exportDiagramImage("png")} className={styles.action} disabled={!ready} aria-label="Download diagram as PNG">PNG</button>
        <label className={styles.action} aria-label={`Import ${mode} diagram JSON`}>Import<input className={styles.fileInput} type="file" accept="application/json,.json" disabled={!ready} onChange={importDiagram}/></label>
        <button onClick={resetDiagram} className={styles.action} disabled={!ready || !visibleDiagram.nodes.length} aria-label="Clear diagram board"><RotateCcw size={14}/> Clear board</button>
      </div>
      <div className={styles.viewControls} role="group" aria-label="Diagram view controls">
        <button className={styles.action} onClick={() => zoom(0.9)} disabled={!ready} aria-label="Zoom out" title="Zoom out (Ctrl/Command+-)"><ZoomOut size={14}/></button>
        <output className={styles.zoomLevel} aria-label="Current zoom level">{Math.round(transform.scale * 100)}%</output>
        <button className={styles.action} onClick={() => zoom(1.1)} disabled={!ready} aria-label="Zoom in" title="Zoom in (Ctrl/Command++)"><ZoomIn size={14}/></button>
        <button className={styles.action} onClick={resetView} disabled={!ready} aria-label="Reset diagram view" title="Reset zoom and pan (Ctrl/Command+0)">Reset view</button>
        <button className={styles.action} onClick={() => pan(0, 80)} disabled={!ready} aria-label="Pan canvas up" title="Pan canvas up"><MoveUp size={14}/></button>
        <button className={styles.action} onClick={() => pan(-80, 0)} disabled={!ready} aria-label="Pan canvas right" title="Pan canvas right"><MoveLeft size={14}/></button>
        <button className={styles.action} onClick={() => pan(80, 0)} disabled={!ready} aria-label="Pan canvas left" title="Pan canvas left"><MoveRight size={14}/></button>
        <button className={styles.action} onClick={() => pan(0, -80)} disabled={!ready} aria-label="Pan canvas down" title="Pan canvas down"><MoveDown size={14}/></button>
        <small>Drag empty canvas to pan · Ctrl/⌘ + wheel to zoom</small>
      </div>
    </div>
    <section className={styles.layout}>
      <div ref={boardRef} className={styles.board} aria-label={sequenceView ? "LLD sequence diagram canvas" : `${mode} diagram canvas`} aria-busy={!ready} onPointerDown={handleBoardPointerDown} onPointerMove={handleBoardPointerMove} onPointerUp={handleBoardPointerUp} onPointerCancel={handleBoardPointerUp} onWheel={handleBoardWheel}>
        <div className={styles.stage} style={{ width: stageWidth, height: stageHeight, transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}>
        {sequenceView ? <>
          <svg className={styles.sequenceSvg} width={sequenceLayout.width} height={sequenceLayout.height} viewBox={`0 0 ${sequenceLayout.width} ${sequenceLayout.height}`} role="img" aria-label={`Sequence diagram with ${sequenceLayout.participants.length} participants and ${sequenceLayout.messages.length} messages`}>
            <defs><marker id="sequence-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z"/></marker></defs>
            {sequenceLayout.participants.map((participant) => <g key={participant.id}>
              <rect className={styles.sequenceActor} x={participant.x} y={24} width={sequenceLayout.participantWidth} height={44} rx={9}/>
              <text className={styles.sequenceActorTitle} x={participant.centerX} y={43}>{participant.title.slice(0, 24)}</text>
              <text className={styles.sequenceActorDetail} x={participant.centerX} y={57}>{participant.detail.slice(0, 28)}</text>
              <line className={styles.sequenceLifeline} x1={participant.centerX} y1={sequenceLayout.lifelineTop} x2={participant.centerX} y2={sequenceLayout.lifelineBottom}/>
            </g>)}
            {sequenceLayout.messages.map((message) => {
              const from = sequenceLayout.participants.find((participant) => participant.id === message.from);
              const to = sequenceLayout.participants.find((participant) => participant.id === message.to);
              if (!from || !to) return null;
              const direction = from.centerX < to.centerX ? 1 : -1;
              const startX = from.centerX + direction * 8;
              const endX = to.centerX - direction * 8;
              const label = message.label.slice(0, 48);
              return <g key={message.id}>
                <text className={styles.sequenceNumber} x={12} y={message.y + 4}>{message.order}</text>
                <line className={styles.sequenceMessage} x1={startX} y1={message.y} x2={endX} y2={message.y} markerEnd="url(#sequence-arrow)"/>
                <text className={styles.sequenceMessageLabel} x={(from.centerX + to.centerX) / 2} y={message.y - 8}>{label}</text>
              </g>;
            })}
          </svg>
          {!sequenceLayout.hasParticipants && <div className={styles.sequenceEmpty} role="status"><b>No sequence participants yet</b><small>Add participants to represent actors or services. Then connect them in Graph view to create ordered messages.</small><button type="button" className={styles.action} disabled={!ready} onClick={() => { setLldView("graph"); addNode("participant"); }}>Add first participant</button></div>}
          {sequenceLayout.hasParticipants && !sequenceLayout.hasMessages && <div className={styles.sequenceEmpty} role="status"><b>Participants are ready; no messages yet</b><small>Add another participant, then create a connection in Graph view. Connections become sequence messages in their saved order.</small><div className={styles.sequenceEmptyActions}><button type="button" className={styles.action} disabled={!ready} onClick={() => { setLldView("graph"); addNode("participant"); }}>Add participant</button><button type="button" className={styles.action} disabled={!ready} onClick={() => setLldView("graph")}>Open graph view</button></div></div>}
        </> : <>
        <svg className={styles.edges} width={canvasSize.width} height={canvasSize.height} viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`} aria-hidden="true">
          {visibleDiagram.edges.map((edge) => { const from = positions.get(edge.from), to = positions.get(edge.to); if (!from || !to) return null; const x1=from.x+NODE_WIDTH/2,y1=from.y+NODE_HEIGHT/2,x2=to.x+NODE_WIDTH/2,y2=to.y+NODE_HEIGHT/2; return <g key={edge.id}><line x1={x1} y1={y1} x2={x2} y2={y2}/><text x={(x1+x2)/2} y={(y1+y2)/2-7}>{edge.label}</text></g>; })}
        </svg>
        {!visibleDiagram.nodes.length && <div className={styles.empty} role="status"><span><Layers3 size={20}/></span><b>{ready ? `Your ${mode} board is ready` : "Loading your private board…"}</b><small>{ready ? "Add components, drag them into place, then connect selected items from the inspector." : "Your previous board stays hidden until the current account board finishes loading."}</small></div>}
        {visibleDiagram.nodes.map((node) => { const Icon = icons[node.kind]; return <article key={node.id} data-diagram-node="true" role="button" aria-pressed={selectedId === node.id} className={`${styles.node} ${selectedId === node.id ? styles.nodeSelected : ""}`} style={{ left: node.x, top: node.y, touchAction: "none" }} onClick={() => { if (ready) setSelectedId(node.id); }} onPointerDown={(event) => startNodeDrag(event, node)} onPointerMove={dragNode} onPointerUp={finishNodeDrag} onPointerCancel={finishNodeDrag} onLostPointerCapture={finishNodeDrag} onKeyDown={(event) => { if(event.key === "Enter" || event.key === " "){event.preventDefault();if(ready)setSelectedId(node.id);return;} if(event.key === "Escape"){setSelectedId("");return;} const d=event.shiftKey?20:8; const step={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]} as const; const delta=step[event.key as keyof typeof step]; if(delta && ready){event.preventDefault();updateDiagram((current)=>({...current,nodes:moveDiagramNode(current.nodes,node.id,node.x+delta[0],node.y+delta[1],canvasSize.width,canvasSize.height)}));} }} tabIndex={0} aria-label={`${node.title}, draggable component. Press Enter or Space to select. Use arrow keys to move.`}>
            <div className={styles.nodeIcon}><Icon size={16}/></div><div className={styles.nodeCopy}><b>{node.title || "Untitled"}</b><small>{node.detail || "Add a responsibility"}</small></div>
          </article>; })}
        </>}
        </div>
      </div>
      <aside className={styles.inspector} aria-label="Component inspector">
        <div className={styles.inspectorHead}><span className={styles.eyebrow}>INSPECTOR</span><h2>{selected ? "Edit component" : "Connect components"}</h2><p>{selected ? "Move with pointer or arrow keys." : "Select a component to edit or connect it."}</p></div>
        {selected ? <div className={styles.editFields}><label>Component name<input value={selected.title} onChange={(event) => updateSelected("title",event.target.value)} maxLength={60}/></label><label>Responsibility / detail<textarea value={selected.detail} onChange={(event) => updateSelected("detail",event.target.value)} maxLength={140}/></label>{selected.kind === "class" && <div className={styles.umlMembers} aria-label="UML class members"><b>UML members · one per line · max 12 each</b><label>Attributes<textarea aria-label="UML class attributes" value={umlDraft?.key === `${selected.id}:attributes` ? umlDraft.value : (selected.attributes ?? []).join("\n")} maxLength={1_211} placeholder="- status: string\n- createdAt: Instant" onChange={(event) => setUmlDraft({ key: `${selected.id}:attributes`, value: limitUmlMemberDraft(event.target.value) })} onBlur={(event) => { if (umlDraft?.key === `${selected.id}:attributes`) commitClassMemberDraft("attributes", event.target.value); }}/></label><label>Operations<textarea aria-label="UML class operations" value={umlDraft?.key === `${selected.id}:methods` ? umlDraft.value : (selected.methods ?? []).join("\n")} maxLength={1_211} placeholder="+ create(input): Result\n+ cancel(): void" onChange={(event) => setUmlDraft({ key: `${selected.id}:methods`, value: limitUmlMemberDraft(event.target.value) })} onBlur={(event) => { if (umlDraft?.key === `${selected.id}:methods`) commitClassMemberDraft("methods", event.target.value); }}/></label></div>}<label>Connection label<input value={edgeLabel} onChange={(event) => setEdgeLabel(event.target.value)} maxLength={60}/></label><label>Connect to<select value="" onChange={(event) => { if(event.target.value) connect(event.target.value); event.target.value=""; }}><option value="">Choose a component</option>{selectedPeers.map((node) => <option key={node.id} value={node.id}>{node.title || "Untitled"}</option>)}</select></label><button onClick={removeSelected} className={styles.remove}><Trash2 size={14}/> Remove selected</button></div> : <p className={styles.tip}>Choose any component on the canvas, then use the inspector to edit its responsibility and add a labeled connection.</p>}
        <section className={styles.reviewPanel} aria-label="AI design review">
          <button type="button" className={styles.reviewButton} disabled={!ready || !token || currentReview.status === "busy" || !visibleDiagram.nodes.length} onClick={() => void reviewDesign()}>
            {currentReview.status === "busy" ? "Reviewing diagram…" : currentReview.status === "error" ? "Retry AI review" : "Review this design with AI"}
          </button>
          <small className={styles.reviewNote}>Only this {mode} diagram’s components and connections are sent after you click. Review assumptions are shown separately.</small>
          {currentReview.status === "error" && <p className={styles.reviewError} role="alert">{currentReview.error}</p>}
          {currentReview.status === "ready" && <div className={styles.reviewResult} aria-live="polite"><b>AI design review</b><p>{currentReview.review}</p><b>Assumptions</b>{currentReview.assumptions?.length ? <ul>{currentReview.assumptions.map((assumption, index) => <li key={`${index}-${assumption}`}>{assumption}</li>)}</ul> : <p>No explicit assumptions were returned.</p>}</div>}
        </section>
        <div className={styles.legend}><span><i className={styles.hldDot}/>HLD: boundaries, stores, queues</span><span><i className={styles.lldDot}/>LLD: classes, modules, interfaces</span></div>
      </aside>
    </section>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
  </div>;
}
