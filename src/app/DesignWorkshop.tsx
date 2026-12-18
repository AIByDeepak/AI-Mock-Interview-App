"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Blocks, Braces, Database, GitBranch, Layers3, Plus, RotateCcw, Server, Trash2 } from "lucide-react";
import styles from "./DesignWorkshop.module.css";
import { connectDiagram, createDebouncedDiagramWriter, moveDiagramNode, parseDiagram, removeDiagramNode } from "./designDiagram.mjs";

type DiagramMode = "HLD" | "LLD";
type NodeKind = "client" | "service" | "database" | "queue" | "class";
type DiagramNode = { id: string; kind: NodeKind; title: string; detail: string; x: number; y: number };
type DiagramEdge = { id: string; from: string; to: string; label: string };
type SavedDiagram = { nodes: DiagramNode[]; edges: DiagramEdge[] };

const STORAGE_KEY = "interviewos-design-workshop-v1";
const templates: Record<NodeKind, Omit<DiagramNode, "id"|"x"|"y">> = {
  client: { kind: "client", title: "Client", detail: "Web or mobile app" },
  service: { kind: "service", title: "Service", detail: "Business logic" },
  database: { kind: "database", title: "Database", detail: "Persistent storage" },
  queue: { kind: "queue", title: "Message queue", detail: "Async work" },
  class: { kind: "class", title: "Class / module", detail: "Responsibility + interface" },
};
const icons: Record<NodeKind, typeof Server> = { client: Blocks, service: Server, database: Database, queue: GitBranch, class: Braces };

function freshDiagram(): SavedDiagram { return { nodes: [], edges: [] }; }

export default function DesignWorkshop() {
  const boardRef = useRef<HTMLDivElement>(null);
  const persistence = useRef<ReturnType<typeof createDebouncedDiagramWriter> | null>(null);
  const [mode, setMode] = useState<DiagramMode>("HLD");
  const [diagram, setDiagram] = useState<SavedDiagram>(freshDiagram);
  const [selectedId, setSelectedId] = useState("");
  const [edgeLabel, setEdgeLabel] = useState("request / response");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = parseDiagram(JSON.parse(stored));
          if (parsed) setDiagram(parsed);
          else setNotice("Saved diagram data is invalid. Start a new board or import a backup.");
        }
      } catch { setNotice("Saved diagram could not be read. Start a new board or export a backup."); }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const writer = createDebouncedDiagramWriter((value: SavedDiagram) => {
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); }
      catch { window.setTimeout(() => setNotice("Local storage is full. Export this board before continuing."), 0); }
    });
    persistence.current = writer;
    return () => { writer.flush(); persistence.current = null; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    persistence.current?.schedule(diagram);
  }, [diagram, ready]);

  const selected = diagram.nodes.find((node) => node.id === selectedId);
  const selectedPeers = useMemo(() => diagram.nodes.filter((node) => node.id !== selectedId), [diagram.nodes, selectedId]);

  function addNode(kind: NodeKind) {
    const n = diagram.nodes.length;
    const node: DiagramNode = { ...templates[kind], id: crypto.randomUUID(), x: 60 + (n % 3) * 260, y: 60 + Math.floor(n / 3) * 150 };
    setDiagram((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelectedId(node.id); setNotice("");
  }

  function moveNode(nodeId: string, clientX: number, clientY: number) {
    const board = boardRef.current;
    if (!board) return;
    const bounds = board.getBoundingClientRect();
    const x = clientX - bounds.left - 90;
    const y = clientY - bounds.top - 36;
    setDiagram((current) => ({ ...current, nodes: moveDiagramNode(current.nodes,nodeId,x,y,bounds.width,bounds.height) }));
  }

  function connect(to: string) {
    if (!selectedId || selectedId === to) return;
    try { setDiagram((current) => connectDiagram(current,selectedId,to,edgeLabel)); setNotice("Connection added."); }
    catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not connect these components."); }
  }

  function removeSelected() {
    if (!selectedId) return;
    setDiagram((current) => removeDiagramNode(current,selectedId));
    setSelectedId(""); setNotice("Selected component and its connections removed.");
  }

  function updateSelected(field: "title"|"detail", value: string) {
    if (!selectedId) return;
    setDiagram((current) => ({ ...current, nodes: current.nodes.map((node) => node.id === selectedId ? { ...node, [field]: value.slice(0, field === "title" ? 60 : 140) } : node) }));
  }

  function exportDiagram() {
    const payload = JSON.stringify({ version: 1, mode, ...diagram }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `interviewos-${mode.toLowerCase()}-diagram.json`; anchor.click(); URL.revokeObjectURL(url);
    setNotice("Diagram exported as JSON.");
  }

  function resetDiagram() {
    setDiagram(freshDiagram()); setSelectedId(""); setNotice("Board cleared.");
  }

  const positions = new Map(diagram.nodes.map((node) => [node.id, node]));
  return <div className={styles.page}>
    <header className={styles.heading}><div><div className={styles.eyebrow}><Layers3 size={13}/> SYSTEM DESIGN PRACTICE</div><h1>Design workshop</h1><p>Sketch service boundaries or class relationships. Boards save only in this browser and can be exported as JSON.</p></div><div className={styles.modeSwitch} role="group" aria-label="Diagram detail level"><button className={mode === "HLD" ? styles.modeActive : ""} onClick={() => setMode("HLD")}>High-level design</button><button className={mode === "LLD" ? styles.modeActive : ""} onClick={() => setMode("LLD")}>Low-level design</button></div></header>
    <div className={styles.toolbar}>
      <div className={styles.palette} aria-label="Add design component">
        {(mode === "HLD" ? ["client","service","database","queue"] as NodeKind[] : ["client","class","database","queue"] as NodeKind[]).map((kind) => { const Icon = icons[kind]; return <button key={kind} className={styles.tool} onClick={() => addNode(kind)}><Icon size={15}/><span>{templates[kind].title}</span><Plus size={12}/></button>; })}
      </div>
      <div className={styles.actions}><button onClick={exportDiagram} className={styles.action}><ArrowDownToLine size={14}/> Export</button><button onClick={resetDiagram} className={styles.action}><RotateCcw size={14}/> Clear board</button></div>
    </div>
    <section className={styles.layout}>
      <div ref={boardRef} className={styles.board} aria-label={`${mode} diagram canvas`}>
        <svg className={styles.edges} aria-hidden="true">
          {diagram.edges.map((edge) => { const from = positions.get(edge.from), to = positions.get(edge.to); if (!from || !to) return null; const x1=from.x+90,y1=from.y+40,x2=to.x+90,y2=to.y+40; return <g key={edge.id}><line x1={x1} y1={y1} x2={x2} y2={y2}/><text x={(x1+x2)/2} y={(y1+y2)/2-7}>{edge.label}</text></g>; })}
        </svg>
        {!diagram.nodes.length && <div className={styles.empty}><span><Layers3 size={20}/></span><b>Your {mode} board is ready</b><small>Add components, drag them into place, then connect selected items from the inspector.</small></div>}
        {diagram.nodes.map((node) => { const Icon = icons[node.kind]; return <article key={node.id} className={`${styles.node} ${selectedId === node.id ? styles.nodeSelected : ""}`} style={{ left: node.x, top: node.y, touchAction: "none" }} onPointerDown={(event) => { setSelectedId(node.id); event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (event.buttons === 1) moveNode(node.id,event.clientX,event.clientY); }} onKeyDown={(event) => { const d=event.shiftKey?20:8; const step={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]} as const; const delta=step[event.key as keyof typeof step]; if(delta){event.preventDefault();setDiagram((current)=>({...current,nodes:current.nodes.map((item)=>item.id===node.id?{...item,x:Math.max(8,item.x+delta[0]),y:Math.max(8,item.y+delta[1])}:item)}));} }} tabIndex={0} aria-label={`${node.title}, draggable component`}>
            <div className={styles.nodeIcon}><Icon size={16}/></div><div className={styles.nodeCopy}><b>{node.title || "Untitled"}</b><small>{node.detail || "Add a responsibility"}</small></div>
          </article>; })}
      </div>
      <aside className={styles.inspector} aria-label="Component inspector">
        <div className={styles.inspectorHead}><span className={styles.eyebrow}>INSPECTOR</span><h2>{selected ? "Edit component" : "Connect components"}</h2><p>{selected ? "Move with pointer or arrow keys." : "Select a component to edit or connect it."}</p></div>
        {selected ? <div className={styles.editFields}><label>Component name<input value={selected.title} onChange={(event) => updateSelected("title",event.target.value)} maxLength={60}/></label><label>Responsibility / detail<textarea value={selected.detail} onChange={(event) => updateSelected("detail",event.target.value)} maxLength={140}/></label><label>Connection label<input value={edgeLabel} onChange={(event) => setEdgeLabel(event.target.value)} maxLength={60}/></label><label>Connect to<select value="" onChange={(event) => { if(event.target.value) connect(event.target.value); event.target.value=""; }}><option value="">Choose a component</option>{selectedPeers.map((node) => <option key={node.id} value={node.id}>{node.title || "Untitled"}</option>)}</select></label><button onClick={removeSelected} className={styles.remove}><Trash2 size={14}/> Remove selected</button></div> : <p className={styles.tip}>Choose any component on the canvas, then use the inspector to edit its responsibility and add a labeled connection.</p>}
        <div className={styles.legend}><span><i className={styles.hldDot}/>HLD: boundaries, stores, queues</span><span><i className={styles.lldDot}/>LLD: classes, modules, interfaces</span></div>
      </aside>
    </section>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
  </div>;
}
