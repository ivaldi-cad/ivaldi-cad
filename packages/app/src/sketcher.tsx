// V1 item 3 (14 Dec 2026): the sketcher screen. A design's sketches (lines, arcs and circles on points, held by locks) are
// drawn to scale; the server's solver (the planegcs WASM, loaded on its first solve, never in the page) says what can still
// move and which locks fight; a point is dragged through the locks, so it goes only where they let it.
import type { RefObject } from "preact";
import { useHistoryHold } from "./next/history.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { newSketch, rectangle, circle as drawCircle, arcThrough, slot as drawSlot, line as drawLine, addLock, removeLock, type At } from "@gerarden-cad/core/sketch-tools";
import { arcsNotAsTyped, lockWords, LOCK_KINDS, sketchMoved, type LockKind } from "@gerarden-cad/core/sketch";
import { sketchOnFace, type OnFace } from "@gerarden-cad/core/sketch-face";
import { Refusal } from "@gerarden-cad/core/design";
import { PrecisionRefusal, typedInches } from "@gerarden-cad/core/units";
import { invalidSize } from "./boxes.tsx";
import type { PickedOn } from "./sketch.tsx";
type P2 = Exclude<At, string>; // a place on the page, in inches

interface Solved { status: string; dof: number | null; message: string; loose: string[]; fights: string[]; sketch: DrawnSketch }
const NO_SOLVER = "The app could not get an answer from its server. Try again.";
const HIT = 12; // CAD: a click target 12 screen units wide
const SNAP = 16; // CAD: a drawn point lands on a sixteenth of an inch
const START_WIDTH = 6, START_HEIGHT = 4; // CAD: inches in the starter rectangle and blank drawing frame
const PAD_DRAW = 3; // CAD: inches of empty page around the drawing while a drawing tool is on
const ARC_STEPS = 16; // CAD: places along an arc that frame it on screen
const q = (n: number) => Math.round(n * 1e4) / 1e4;

/** A new sketch's name: Sketch 1, Sketch 2 and on, the first not in use. */
export const nextSketchName = (names: readonly string[]) => { let n = 1; while (names.includes(`Sketch ${n}`)) n++; return `Sketch ${n}`; };
/** A new sketch: a 6 by 4 inch rectangle on the front, nothing locked yet. */
export const startSketch = (name: string): DrawnSketch => rectangle(newSketch(name, "front", [0, 0, 0]), [0, 0], [START_WIDTH, START_HEIGHT]).sketch;

const NO_ANSWER_MS = 20_000; // CAD: how long a question may take, in milliseconds; the slowest sketch that could be made takes 400 (step S12a)
/** One question to the solver. stop: drops it. */
export async function solve(sketch: DrawnSketch, drag?: { point: string; to: [number, number] }, stop = new AbortController()): Promise<Solved | string> {
  const late = setTimeout(() => stop.abort(), NO_ANSWER_MS);
  try {
    const r = await fetch("/api/solve", { method: "POST", signal: stop.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ sketch, ...(drag ? { drag } : {}) }) });
    const a = (await r.json()) as { ok: boolean; refusal?: string } & Solved;
    return a.ok ? a : `The sketch was refused: ${a.refusal}`;
  } catch { return NO_SOLVER; } finally { clearTimeout(late); }
}

/** The design's sketches, each drawn to scale with its points to drag and the solver's words under it. */
export function Sketcher({ sketches, saved, onPut, onNew, onTakeOut, facing, drawHeld, pickFace, viewportHost, escapeScope }: {
  sketches: DrawnSketch[];
  /** The sketches of the version that is open, as its file holds them. */
  saved: DrawnSketch[];
  /** A sketch changed (a point dragged): the old one and the new one. */
  onPut: (was: DrawnSketch, now: DrawnSketch) => void;
  onNew: (face?: OnFace) => void; onTakeOut: (s: DrawnSketch) => void;
  facing: boolean;
  drawHeld: boolean;
  viewportHost: RefObject<HTMLDivElement | null>;
  escapeScope: string;
  pickFace: (then: ((f: PickedOn) => void) | null) => void;
}) {
  const [faceError, setFaceError] = useState("");
  useEffect(() => setFaceError(""), [sketches]);
  const picked = (face: PickedOn) => {
    if (!face.box) { setFaceError("The face's extent could not be found. Pick another face."); return; }
    try { onNew(sketchOnFace(face, face.name)); }
    catch (error) {
      if (!(error instanceof Refusal)) throw error;
      setFaceError(error.message);
    }
  };
  return (
    <section class="sketcher" aria-label="Sketches">
      <div class="sketcher-head"><b>Sketches</b>
        <button onClick={() => { pickFace(null); setFaceError(""); onNew(); }}>New sketch</button>
        <button disabled={drawHeld} aria-pressed={facing} onClick={() => { setFaceError(""); pickFace(facing ? null : picked); }}>Sketch on face</button>
      </div>
      {facing && <p class="hint" role="status">Click a face in the 3D view. Escape stops picking.</p>}
      {faceError && <p class="error" role="alert">{faceError}</p>}
      {sketches.length === 0 && <p class="hint">A sketch is lines, arcs and circles held by locks. Start one, then drag its corners.</p>}
      {sketches.map((s) => <SketchCard key={s.name} s={s} saved={saved.find((k) => k.name === s.name)} onPut={onPut} onTakeOut={() => onTakeOut(s)}
        escapeHeld={facing || drawHeld} viewportHost={viewportHost} escapeScope={escapeScope} />)}
    </section>
  );
}

function SketchCard({ s, saved, onPut, onTakeOut, escapeHeld, viewportHost, escapeScope }: {
  s: DrawnSketch; saved: DrawnSketch | undefined; onPut: (was: DrawnSketch, now: DrawnSketch) => void; onTakeOut: () => void; escapeHeld: boolean;
  viewportHost: RefObject<HTMLDivElement | null>; escapeScope: string;
}) {
  const [said, setSaid] = useState<Solved | null>(null);
  const [error, setError] = useState("");
  const [lockMsg, setLockMsg] = useState("");
  const [sizing, setSizing] = useState(false);
  const [tool, setTool] = useState<"" | "line" | "rectangle" | "circle" | "arc" | "slot">("");
  const [start, setStart] = useState<At | null>(null);
  const [mid, setMid] = useState<P2 | null>(null);
  const [typed, setTyped] = useState("");
  const hover = useRef<P2>([1, 0]); // the pointer's last place on the page, for the direction of a typed size
  const [picked, setPicked] = useState<string[]>([]);
  const [sizeVal, setSizeVal] = useState<string>();
  const [badBox, setBadBox] = useState("");
  const [kind, setKind] = useState<LockKind>("horizontal");
  const [on, setOn] = useState("");
  const [value, setValue] = useState("");
  // Keep the edit callback from pointer down so all the solver replies in one drag share one undo.
  type Drag = { point: string; busy: boolean; last: [number, number] | null; pull: (d: Drag, to: [number, number]) => Promise<void> };
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<"" | "held" | "landing">(""); // landing: let go, its last answer still on the way
  useHistoryHold(!!(tool || sizing || on || value || dragging));
  const release = () => {
    setDragging(drag.current?.busy ? "landing" : "");
    drag.current = null;
  };
  const svg = useRef<SVGSVGElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const escapeStage = useRef<"" | "drawing" | "return">("");
  const key = JSON.stringify(s);
  useLayoutEffect(() => { escapeStage.current = ""; }, [escapeScope, escapeHeld, key]);
  useLayoutEffect(() => {
    if (escapeHeld || (!tool && escapeStage.current !== "return")) return;
    const reset = () => { escapeStage.current = ""; };
    const viewport = () => {
      const canvas = viewportHost.current?.querySelector("canvas[tabindex='0']");
      return canvas instanceof HTMLCanvasElement && canvas.getClientRects().length &&
        !canvas.closest("[hidden], [inert]") && getComputedStyle(canvas).visibility === "visible" &&
        canvas.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false ? canvas : null;
    };
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) { reset(); return; }
      if (event.repeat) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest('[role="dialog"], [role="menu"]')) { reset(); return; }
      const inField = target.matches("input, select, textarea, [contenteditable]");
      const inCard = card.current?.contains(target);
      const ownsBody = target === document.body && escapeStage.current !== "";
      if (!tool) {
        const returning = escapeStage.current === "return" && !inField && (inCard || ownsBody);
        reset();
        if (returning) viewport()?.focus();
        return;
      }
      escapeStage.current = start !== null && viewport() &&
        (ownsBody || (inCard && (!inField || target.matches('input[aria-label="Size while drawing"]')))) ? "return" : "";
      setTool("");
      setStart(null);
      setMid(null);
      setTyped("");
    };
    // A drawing click or removal of its size input can leave focus on the page.
    window.addEventListener("keydown", cancel);
    window.addEventListener("pointerdown", reset, true);
    window.addEventListener("click", reset, true);
    window.addEventListener("wheel", reset, true);
    window.addEventListener("focusin", reset, true);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("keydown", cancel);
      window.removeEventListener("pointerdown", reset, true);
      window.removeEventListener("click", reset, true);
      window.removeEventListener("wheel", reset, true);
      window.removeEventListener("focusin", reset, true);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [tool, start, escapeHeld, viewportHost]);
  // A drag reply already includes the solve. Rendering that exact object must
  // leave the next pull in flight. A replacement from outside starts a new solve.
  const dragged = useRef<DrawnSketch | null>(null);
  const request = useRef(0);
  useLayoutEffect(() => () => { request.current++; }, []);
  useLayoutEffect(() => {
    if (s === dragged.current) return;
    dragged.current = null;
    drag.current = null; // a drag of the sketch that was here ends with it
    setDragging("");
    const asked = ++request.current;
    void solve(s).then((a) => {
      if (asked !== request.current) return;
      if (typeof a === "string") { setError(a); setSaid(null); return; }
      setError(""); setSaid(a);
      if (a.status === "solved" && sketchMoved(s, a.sketch)) onPut(s, a.sketch);
    });
  }, [s]);

  // An arc's centre can be far from the arc, so the view frames the arc itself (its ends and 16 places along its sweep), not its centre.
  const centres = new Set(Object.values(s.items).flatMap((i) => ("arc" in i ? [i.arc[0]] : [])));
  const swept = Object.values(s.items).flatMap((i) => {
    if (!("arc" in i)) return [];
    const [c, a, b] = [s.points[i.arc[0]]!, s.points[i.arc[1]]!, s.points[i.arc[2]]!];
    const r = Math.hypot(a[0] - c[0], a[1] - c[1]), ta = Math.atan2(a[1] - c[1], a[0] - c[0]);
    let span = Math.atan2(b[1] - c[1], b[0] - c[0]) - ta;
    if (span <= 0) span += Math.PI * 2;
    return Array.from({ length: ARC_STEPS + 1 }, (_, k): [number, number] => [c[0] + r * Math.cos(ta + (span * k) / ARC_STEPS), c[1] + r * Math.sin(ta + (span * k) / ARC_STEPS)]);
  });
  const pts = [...Object.entries(s.points).filter(([id]) => !centres.has(id)).map(([, p]) => p), ...swept];
  const circles = Object.values(s.items).flatMap((i) => ("circle" in i ? [{ c: s.points[i.circle]!, r: i.d / 2 }] : []));
  const xs = [...pts.map((p) => p[0]), ...circles.flatMap(({ c, r }) => [c[0] - r, c[0] + r])], ys = [...pts.map((p) => p[1]), ...circles.flatMap(({ c, r }) => [c[1] - r, c[1] + r])];
  const pad = tool ? PAD_DRAW : 0.6;
  // The drawing is fitted to the sketch, but not while a point is dragged: the inches under the pointer stay what they were.
  const frame = useRef<[number, number, number, number]>([0, 0, 0, 0]);
  if (!dragging) frame.current = [xs.length ? Math.min(...xs) - pad : -pad, xs.length ? Math.max(...xs) + pad : START_WIDTH + pad,
    ys.length ? Math.min(...ys) - pad : -pad, ys.length ? Math.max(...ys) + pad : START_HEIGHT + pad];
  const [x0, x1, y0, y1] = frame.current;
  const w = x1 - x0, h = y1 - y0, X = (x: number) => x - x0, Y = (y: number) => y1 - y;
  const loose = new Set(said?.loose ?? []);

  /** The pointer's place in the sketch's inches. */
  const at = (e: MouseEvent | PointerEvent): [number, number] => {
    // Through the svg's own transform: the drawing is centred with margins when the panel and the sketch differ in shape.
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [x0 + p.x, y1 - p.y];
  };
  // One solve at a time while dragging: the last place the pointer reached is asked for when the one before is back.
  const pull = async (d: NonNullable<typeof drag.current>, last: [number, number]) => {
    d.last = last;
    if (d.busy) return;
    d.busy = true;
    while (d.last) {
      const to = d.last; d.last = null;
      const asked = ++request.current;
      // The next pull can start before the parent has rendered the preceding reply.
      const from = dragged.current ?? s;
      const a = await solve(from, { point: d.point, to: [q(to[0]), q(to[1])] });
      if (asked !== request.current) return; // another drag or sketch has taken over, and ends itself
      if (typeof a === "string") { setError(a); break; }
      setError(""); setSaid(a);
      dragged.current = a.sketch;
      onPut(from, a.sketch);
    }
    d.busy = false;
    if (!drag.current) setDragging("");
  };

  const arcPath = (c: [number, number], a: [number, number], b: [number, number]) => {
    const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const ta = Math.atan2(a[1] - c[1], a[0] - c[0]);
    let span = Math.atan2(b[1] - c[1], b[0] - c[0]) - ta;
    if (span <= 0) span += 2 * Math.PI;
    return `M${X(a[0])},${Y(a[1])} A${r},${r} 0 ${span > Math.PI ? 1 : 0} 0 ${X(b[0])},${Y(b[1])}`;
  };
  // shortcut: locks are added by typing the ids they name (l1, or p1 p2); picking them on the drawing comes with the drawing tools (plan 3).
  const put = (f: () => DrawnSketch) => { try { const now = f(); setLockMsg(""); onPut(s, now); } catch (e) { setLockMsg(e instanceof Error ? e.message : String(e)); } };
  const read = (field: "lock" | "draw" | "size", text: string) => {
    try {
      const n = typedInches(text);
      if (field === "lock" || n > 0) { setBadBox(""); return n; }
    } catch (error) {
      if (error instanceof PrecisionRefusal) { setBadBox(field); setLockMsg(error.message); return; }
    }
    setBadBox(field);
    setLockMsg(field === "lock" ? "Type a number, such as 3 or 4.5." : "Type a size above 0 inches, such as 3 or 4 2.");
  };
  const addOne = () => {
    const ids = on.trim().split(/[\s,]+/).filter(Boolean), n = value.trim() ? read("lock", value) : undefined;
    if (value.trim() && n === undefined) return;
    put(() => addLock(s, { [kind]: ["horizontal", "vertical", "fixed", "size"].includes(kind) ? ids[0] ?? "" : ids, ...(n !== undefined ? { value: n } : {}) }).sketch);
    setOn(""); setValue("");
  };
  // The Size tool (D4): the first click on a line, arc or circle, or the second click on a point, offers the likely size.
  const measure = (ids: string[]): number | null => {
    const [a, b] = ids;
    if (ids.length === 1 && !a!.startsWith("p")) {
      const it = s.items[a!]!;
      if ("circle" in it) return it.d;
      const [c, e] = "line" in it ? it.line : [it.arc[0], it.arc[1]]; // a line's length; an arc's radius
      return Math.hypot(s.points[c]![0] - s.points[e]![0], s.points[c]![1] - s.points[e]![1]);
    }
    return ids.length === 2 && a!.startsWith("p") && b!.startsWith("p") ? Math.hypot(s.points[a!]![0] - s.points[b!]![0], s.points[a!]![1] - s.points[b!]![1]) : null;
  };
  // The Line and Rectangle tools (D2): two clicks, on a point already there or on the page (snapped to a sixteenth of an inch).
  const draw = (a: At, typedSize?: number, typedHeight?: number) => {
    setTyped("");
    if (start === null) { escapeStage.current = "drawing"; setStart(a); return; }
    // The point a pending click named was taken out (Undo changes): start over rather than draw from nothing.
    if (typeof start === "string" && !s.points[start]) { setStart(null); setMid(null); return; }
    const from = start;
    // An arc takes three clicks: its start, a place along it, its end.
    if ((tool === "arc" || tool === "slot") && mid === null) { setMid(typeof a === "string" ? s.points[a]! : a); return; }
    const along = mid;
    setStart(null); setMid(null);
    // A slot: two end centres, then a third click as wide from the centre line as half the slot is (the width is twice that, a Fusion centre-to-centre slot).
    if (tool === "slot") {
      const c1 = typeof from === "string" ? s.points[from]! : from, c2 = along!, p = typeof a === "string" ? s.points[a]! : a;
      const width = (2 * Math.abs((c2[0] - c1[0]) * (p[1] - c1[1]) - (c2[1] - c1[1]) * (p[0] - c1[0]))) / (Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) || 1); // CAD: twice the click's distance from the centre line
      put(() => drawSlot(s, c1, c2, width).sketch);
      return;
    }
    if (tool === "arc") { put(() => arcThrough(s, from, along!, a).sketch); return; }
    if (tool === "line" || tool === "circle") {
      put(() => {
        // A circle's second place is on its edge. Its size lock stores the full diameter.
        const made = tool === "line" ? drawLine(s, from, a)
          : drawCircle(s, from, typeof a === "string" ? s.points[a]! : a);
        return typedSize === undefined ? made.sketch
          : addLock(made.sketch, { size: made.items[0]!, value: typedSize }).sketch;
      });
      return;
    }
    put(() => {
      const made = rectangle(s, from, a);
      if (typedSize === undefined) return made.sketch;
      const [horizontal, vertical] = made.items;
      const sized = addLock(made.sketch, { size: horizontal!, value: typedSize }).sketch;
      return addLock(sized, { size: vertical!, value: typedHeight ?? typedSize }).sketch;
    });
  };
  // Typing a size while drawing (B5): after the first click, a length (line), diameter (circle) or width and height (rectangle) ends the shape that far toward the pointer.
  const typeIt = () => {
    const c = typeof start === "string" ? s.points[start] : start;
    const text = typed.trim();
    let parts = [text];
    if (tool === "rectangle") {
      if (/[,x]/.test(text)) parts = text.split(/[,x]/);
      else if (/^\S+\s+\S+$/.test(text) && !/^\d+\s+\d+\/\d+"?$/.test(text)) {
        // A signed second number can also be part of a sum. A mixed number
        // with a decimal first term has no agreed rectangle shortcut either.
        if (/\s[+-][\d.]|^\d*\.\d+\s+\d+\/\d+/.test(text)) {
          setBadBox("draw");
          setLockMsg("One size or two? Put spaces around a sum's sign, or use a comma for width and height, such as 4, 2.");
          return;
        }
        if (!text.includes("[") && !/[+*/-]\s|\s[+*/-]/.test(text)) parts = text.split(/\s+/);
      }
    }
    if (parts.length > 2) { setBadBox("draw"); setLockMsg("Type width and height, such as 4, 2."); return; }
    const width = read("draw", parts[0]!);
    if (!c || width === undefined) return;
    const height = parts.length === 2 ? read("draw", parts[1]!) : width;
    if (height === undefined) return;
    const dx = hover.current[0] - c[0], dy = hover.current[1] - c[1], len = Math.hypot(dx, dy) || 1;
    const [ux, uy] = Math.hypot(dx, dy) ? [dx / len, dy / len] : [1, 0];
    const end: P2 = tool === "rectangle" ? [c[0] + (dx < 0 ? -width : width), c[1] + (dy < 0 ? -height : height)]
      : [c[0] + ux * (tool === "circle" ? width / 2 : width), c[1] + uy * (tool === "circle" ? width / 2 : width)];
    setLockMsg("");
    draw(end, width, height);
  };
  const pick = (id: string) => {
    if (tool) { draw(id); return; }
    if (!sizing) return;
    const next = id.startsWith("p") && picked.length === 1 && picked[0]!.startsWith("p") && picked[0] !== id ? [picked[0]!, id] : [id];
    setPicked(next);
    setSizeVal(undefined);
  };
  // Round the suggestion for display only. Enter without typing locks the measured distance.
  const measured = sizing && picked.length ? measure(picked) : null;
  const sizeIt = () => {
    if (measured === null) return;
    const n = sizeVal === undefined ? measured : read("size", sizeVal);
    if (n === undefined) return;
    put(() => addLock(s, picked.length === 2 ? { distance: [picked[0]!, picked[1]!], value: n } : { size: picked[0]!, value: n }).sketch);
    setPicked([]); setSizeVal(undefined);
  };
  // Said from the saved file, so before the solve moves the arc and until the next version is saved or the size is typed anew.
  const oldArcs = (saved ? arcsNotAsTyped(saved) : []).filter((o) => Object.values(s.locks ?? {}).some((k) => k.size === o.arc && k.value === o.typed));
  const fights = new Set(said?.fights ?? []);
  // A refused solve returns its input sketch. Only mark geometry for that same sketch.
  const fightingGeometry = new Set(said?.status === "fight" && JSON.stringify(said.sketch) === key
    ? said.fights.flatMap((id) => {
      const lock = s.locks && Object.hasOwn(s.locks, id) ? s.locks[id] : undefined;
      if (lock) return LOCK_KINDS.flatMap((kind) => lock[kind] ?? []);
      // The solver returns `aN:rules` as `aN` for an arc's intrinsic constraints.
      const item = Object.hasOwn(s.items, id) ? s.items[id] : undefined;
      return item && "arc" in item ? [id] : [];
    }) : []);
  const ratio = Math.max(w / 300, h / 220);
  const dot = 5 * ratio;
  return (
    <div ref={card} class="sketch-card" data-source-sketch={s.name}>
      <div class="sketch-card-head"><b>{s.name}</b><span class="plane">on the {s.plane}</span><button aria-pressed={tool === "line"} onClick={() => { setTool(tool === "line" ? "" : "line"); setStart(null); setSizing(false); }}>Line</button><button aria-pressed={tool === "rectangle"} onClick={() => { setTool(tool === "rectangle" ? "" : "rectangle"); setStart(null); setSizing(false); }}>Rectangle</button><button aria-pressed={tool === "circle"} onClick={() => { setTool(tool === "circle" ? "" : "circle"); setStart(null); setSizing(false); }}>Circle</button><button aria-pressed={tool === "arc"} onClick={() => { setTool(tool === "arc" ? "" : "arc"); setStart(null); setMid(null); setSizing(false); }}>Arc</button><button aria-pressed={tool === "slot"} onClick={() => { setTool(tool === "slot" ? "" : "slot"); setStart(null); setMid(null); setSizing(false); }}>Slot</button><button aria-pressed={sizing} onClick={() => { setSizing(!sizing); setPicked([]); setSizeVal(undefined); setTool(""); setStart(null); }}>Size</button><button onClick={onTakeOut}>Take out</button></div>
      {oldArcs.map((o) => <p key={o.arc} class="note" role="status" data-old-arc={o.arc}>{o.words} An older version of Ivaldi drew arcs at half the size typed. Saving keeps the typed radius, {o.typed}. If that was typed double to make up for it, change the size first.</p>)}
      <svg ref={svg} class="sketch-view sketcher-view" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${s.name}: ${Object.keys(s.points).length} points, ${Object.keys(s.items).length} lines, arcs and circles`}
        style={{ width: "100%", maxHeight: "260px", touchAction: "none", overflow: dragging === "held" ? "visible" : undefined }}
        onPointerMove={(e) => { hover.current = at(e); }}
        onClick={(e) => { if (tool && !(e.target as Element).closest("[data-point]")) { const [x, y] = at(e); draw([Math.round(x * SNAP) / SNAP, Math.round(y * SNAP) / SNAP]); } }}>
        {Object.entries(s.items).map(([id, i]) => {
          const cls = `item${i.construction ? " construction" : ""}${fightingGeometry.has(id) ? " fights" : ""}`;
          if ("line" in i) return <line key={id} data-sketch-item={id} class={cls} x1={X(s.points[i.line[0]]![0])} y1={Y(s.points[i.line[0]]![1])} x2={X(s.points[i.line[1]]![0])} y2={Y(s.points[i.line[1]]![1])} />;
          if ("arc" in i) return <path key={id} data-sketch-item={id} class={`${cls} arc`} fill="none" d={arcPath(s.points[i.arc[0]]!, s.points[i.arc[1]]!, s.points[i.arc[2]]!)} />;
          const c = s.points[i.circle]!;
          return <circle key={id} data-sketch-item={id} class={`${cls} round`} fill="none" cx={X(c[0])} cy={Y(c[1])} r={i.d / 2} />;
        })}
        {sizing && Object.entries(s.items).map(([id, i]) => {
          if ("line" in i) return <line key={"h" + id} class="hit" data-item={id} stroke="transparent" stroke-width={HIT * ratio} pointer-events="stroke" x1={X(s.points[i.line[0]]![0])} y1={Y(s.points[i.line[0]]![1])} x2={X(s.points[i.line[1]]![0])} y2={Y(s.points[i.line[1]]![1])} onClick={() => pick(id)} />;
          if ("circle" in i) { const c = s.points[i.circle]!; return <circle key={"h" + id} class="hit" data-item={id} fill="none" stroke="transparent" stroke-width={HIT * ratio} pointer-events="stroke" cx={X(c[0])} cy={Y(c[1])} r={i.d / 2} onClick={() => pick(id)} />; }
          return null;
        })}
        {Object.entries(s.points).map(([id, p]) => (
          <circle key={id} class={`pt${loose.has(id) ? " loose" : ""}${fightingGeometry.has(id) ? " fights" : ""}`} data-point={id} data-x={q(p[0])} data-y={q(p[1])} cx={X(p[0])} cy={Y(p[1])} r={dot}
            tabIndex={0} aria-label={`Point ${id} at ${q(p[0])}, ${q(p[1])}`}
            onPointerDown={(e) => { if (tool) return; (e.target as Element).setPointerCapture(e.pointerId); drag.current = { point: id, busy: false, last: null, pull }; setDragging("held"); e.preventDefault(); }}
            onPointerMove={(e) => { if (drag.current?.point === id) void drag.current.pull(drag.current, at(e)); }}
            onLostPointerCapture={release} onClick={() => pick(id)} onKeyDown={(e) => { if (e.key === "Enter") pick(id); }} />
        ))}
      </svg>
      {error ? <p class="error" role="alert">{error}</p> : said && said.status !== "solved" ? <p class="solved bad" role="alert">{said.message}</p> : <p class="solved" role="status">{said ? said.message : "Solving..."}</p>}
      <ul class="locks" aria-label="Locks">
        {Object.entries(s.locks ?? {}).map(([id, k]) => (
          <li key={id} class={fights.has(id) ? "fights" : ""}><span>{lockWords(k)}</span><button aria-label={`Remove lock ${id}`} onClick={() => put(() => removeLock(s, id))}>Remove</button></li>
        ))}
      </ul>
      <div class="lock-add">
        <select aria-label="Lock kind" value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value as LockKind)}>{LOCK_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select>
        <input aria-label="Lock on" placeholder="l1 or p1 p2" value={on} onInput={(e) => setOn((e.target as HTMLInputElement).value)} />
        <input aria-label="Lock value" {...invalidSize(badBox === "lock")} placeholder="size" inputMode="decimal" value={value} onInput={(e) => setValue((e.target as HTMLInputElement).value)} />
        <button onClick={addOne}>Add lock</button>
      </div>
      {(tool === "line" || tool === "circle" || tool === "rectangle") && start !== null && <input aria-label="Size while drawing" {...invalidSize(badBox === "draw")} inputMode="decimal" placeholder={tool === "rectangle" ? "or type width and height" : tool === "circle" ? "or type a diameter" : "or type a length"} value={typed} onInput={(e) => setTyped((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === "Enter") typeIt(); }} />}
      {tool && <p class="hint" role="status">{start === null ? tool === "slot" ? "Click the first end centre of the slot." : tool === "arc" ? "Click where the arc starts (a point, or anywhere on the page)." : tool === "circle" ? "Click the circle's centre (a point, or anywhere on the page)." : `Click where the ${tool} starts (a point, or anywhere on the page).` : tool === "circle" ? "Click a place on the circle's edge." : tool === "slot" ? (mid === null ? "Click the second end centre." : "Click how wide the slot is: as far from the centre line as half its width.") : tool === "arc" ? (mid === null ? "Click a place along the arc." : "Click where the arc ends.") : `Click where the ${tool} ends.`}</p>}
      {sizing && <div class="lock-add">{measured === null ? <span class="hint">Click a line, a circle, or two points. A circle takes its diameter; the size lock of an arc takes its radius.</span> : <input aria-label="Size value" {...invalidSize(badBox === "size")} inputMode="decimal" value={sizeVal ?? String(q(measured))} onInput={(e) => setSizeVal((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === "Enter") sizeIt(); }} />}</div>}
      {lockMsg && <p class="error" role="alert">{lockMsg}</p>}
    </div>
  );
}
