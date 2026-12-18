// WORKLIST C1 to C4: the modelled parts in the 3D view and their editing tools. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Drawn, DrawnChamfer, DrawnExtrude, DrawnFillet, DrawnHoleStep, DrawnRevolve, DrawnStep } from "@gerarden-cad/core/drawn";
import { FARTHEST } from "@gerarden-cad/core/drawn-common";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { fraction } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { inches } from "../boxes.tsx";
import type { Shown } from "../viewer.ts";
import type { Ctx } from "../state.tsx";

export interface Modelled extends History { volume: number; weightLb: number; mesh: Shown["mesh"]; consumed?: History[] }
interface History { name: string; steps: { sourceName: string; words: string; status: string; message?: string }[] }
const ASSEMBLY = "Modelled";
const SOLIDS_BUSY_STATUS = 429; // CAD: HTTP status returned while the server is building another solid
const SOLIDS_RETRY_LIMIT = 7; // CAD: cap on retries for one preview request
const SOLIDS_RETRY_INITIAL_MS = 250; // CAD: first retry delay in milliseconds
const SOLIDS_RETRY_MAX_MS = 1000; // CAD: maximum delay between retries in milliseconds
export type SolidStep = DrawnExtrude | DrawnRevolve | DrawnHoleStep;
type EdgeStep = DrawnFillet | DrawnChamfer;
export type ReplayStep = SolidStep | EdgeStep;
type TimelineStep = ReplayStep | Extract<DrawnStep, { kind: "combine" | "shell" }>;
export const solidLabel = { combine: "Combine", extrude: "Extrude", revolve: "Revolve", hole: "Hole", fillet: "Fillet", chamfer: "Chamfer" } as const;
export const isSolid = (step: DrawnStep): step is SolidStep => step.kind === "extrude" || step.kind === "revolve" || step.kind === "hole";
export const isEdgeStep = (step: DrawnStep): step is EdgeStep => step.kind === "fillet" || step.kind === "chamfer";
export const isReplayStep = (step: DrawnStep): step is TimelineStep => isSolid(step) || isEdgeStep(step) || step.kind === "combine" || step.kind === "shell";
const isNewPart = (step: DrawnStep): step is DrawnExtrude | DrawnRevolve =>
  (step.kind === "extrude" || step.kind === "revolve") && !step.off && (step.op ?? "new") === "new";
const hasCircles = (sketch: DrawnSketch) => Object.values(sketch.items).some((item) => "circle" in item && !item.construction);

const targetOf = (s: TimelineStep) =>
  (s.kind === "extrude" || s.kind === "revolve") && (s.op ?? "new") === "new" ? s.name : s.into;

export function solidResult(steps: readonly DrawnStep[], parts: readonly Modelled[], step: TimelineStep) {
  if (step.off || !steps.includes(step)) return undefined;
  const target = targetOf(step);
  const matches = parts.flatMap((part) => [part, ...(part.consumed ?? [])]).filter((part) => part.name === target);
  const rows = matches[0]?.steps;
  if (matches.length !== 1 || !Array.isArray(rows)) return undefined;
  // Confirm the complete set for this target before using any of its statuses.
  const expected = new Set(steps.filter((s) => isReplayStep(s) && !s.off && targetOf(s) === target).map((s) => s.name));
  for (const row of rows) {
    if (!expected.delete(row?.sourceName)) return undefined;
  }
  if (expected.size) return undefined;
  return rows.find((row) => row.sourceName === step.name);
}

/** Put an edited feature back in the same place so the steps that depend on it still follow it. */
function applyPreview(drawn: readonly DrawnStep[], step: ReplayStep): DrawnStep[] {
  const at = drawn.findIndex((d) => d.kind === step.kind && d.name === step.name);
  return at < 0 ? [...drawn, step] : drawn.map((d, i) => i === at ? step : d);
}

type Replay = { request: string; source: object; closingEdge: boolean };
type ReplayAnswer = { replay: Replay; parts: Modelled[]; error: string };

export function useSolids(design: { drawn?: DrawnStep[] } | undefined, marker: number | undefined, preview: ReplayStep | null, source: object, committedDrawn: Drawn[]) {
  const drawn = design?.drawn ?? [];
  const sent = preview ? { ...design, drawn: applyPreview(drawn, preview) } : design;
  const request = sent && (preview || drawn.some(isReplayStep))
    ? JSON.stringify({ design: sent, ...(marker !== undefined && !preview ? { marker } : {}) }) : "";
  const [got, setGot] = useState<ReplayAnswer | null>(null);
  const checked = useRef<{ source: object; answer: ReplayAnswer } | null>(null);
  const accepted = useRef<{ drawn: Drawn[]; answer: ReplayAnswer } | null>(null);
  const active = useRef<Replay | null>(null);
  const edgeWasOpen = useRef(false);
  const closingEdge = !preview && edgeWasOpen.current;
  const edgeOpen = !!preview && isEdgeStep(preview);
  edgeWasOpen.current = edgeOpen;
  // Keep the viewport request keyed by its bytes. Track the source revision
  // separately so an identical payload alone cannot confirm a Timeline row.
  if (active.current?.request !== request) {
    const saved = checked.current;
    active.current = { request, source, closingEdge };
    // Cancel restores a checked answer for the exact committed payload.
    if (closingEdge && saved?.source === source && saved.answer.replay.request === request && !saved.answer.error) {
      checked.current = { source, answer: { ...saved.answer, replay: active.current } };
    }
  }
  const replay = active.current;
  const answer = got?.replay === replay ? got : checked.current?.answer.replay === replay ? checked.current.answer : null;
  const verifiedPreview = !!preview && !!answer && !answer.error
    && (replay.source === source || (checked.current?.source === source && checked.current.answer === answer));
  const acceptPreview = (next: Drawn[]) => {
    if (answer && verifiedPreview) {
      accepted.current = { drawn: next, answer };
    }
  };
  if (accepted.current) {
    const { drawn: next, answer } = accepted.current;
    accepted.current = null;
    // OK supplied this exact drawn list. The full request also verifies the
    // rest of the design and the effective rollback marker.
    if (!preview && next === committedDrawn && answer.replay === replay) checked.current = { source, answer };
  }
  // An unchanged preview can become the committed answer when its exact bytes
  // still match after closing. The marker only enters the committed payload.
  if (!preview && got?.replay === replay && replay.source === source) {
    checked.current = { source, answer: got };
  }
  useEffect(() => {
    if (!request || checked.current?.answer.replay === replay) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retries = 0;
    const finish = (parts: Modelled[], error: string) => {
      if (signal.aborted || active.current !== replay) return;
      setGot({ replay, parts, error });
    };
    const build = async () => {
      try {
        const r = await fetch("/api/solids", { method: "POST", headers: { "content-type": "application/json" }, body: request, signal });
        const a = (await r.json()) as { ok: boolean; solids?: Modelled[]; refusal?: string };
        if (signal.aborted) return;
        // The server can still be building a superseded request after the browser aborts it.
        if (r.status === SOLIDS_BUSY_STATUS && retries < SOLIDS_RETRY_LIMIT) {
          timer = setTimeout(build, Math.min(SOLIDS_RETRY_INITIAL_MS * 2 ** retries, SOLIDS_RETRY_MAX_MS));
          retries++;
          return;
        }
        if (a.ok) finish(a.solids ?? [], "");
        else finish([], a.refusal ?? "The solids were refused.");
      } catch {
        finish([], "The solids could not be built: the app's server did not answer.");
      }
    };
    let timer = setTimeout(build, 200); // CAD: pause in ms, so typing a distance asks once
    return () => { clearTimeout(timer); controller.abort(); };
  }, [replay]);
  // One array per answer, so the view is redrawn when the solids change and not on every render.
  const current = request !== "" ? answer : null;
  const saved = checked.current?.source === source ? checked.current.answer : null;
  const committedRequest = preview && design ? JSON.stringify({ design, ...(marker !== undefined ? { marker } : {}) }) : request;
  const committed = saved?.replay.request === committedRequest ? saved : null;
  // Keep the last committed mesh while an edge preview builds or is refused.
  const displayed = (edgeOpen && (!current || current.error)) || (replay.closingEdge && !current)
    ? saved : current;
  const displayedParts = displayed?.parts;
  const shown = useMemo<Shown[]>(() => displayedParts ? displayedParts.filter((p) => p.mesh.indices.length > 0).map((p) => ({ mesh: p.mesh, look: "raw", assembly: ASSEMBLY })) : [], [displayedParts]);
  const unverified = !preview && got?.replay === replay && !committed;
  return { parts: displayed?.parts ?? [], previewParts: current?.parts ?? [], error: current?.error ?? "", pending: !!request && !current, shown, committed, unverified, verifiedPreview, acceptPreview };
}

const WAYS = [["away", "Away from you"], ["toward", "Toward you"], ["both", "Both ways"]] as const;
const AXES = [["y", "Its up axis (y)"], ["x", "Its across axis (x)"]] as const;
const OPS = [["new", "New part"], ["join", "Join to a part"], ["cut", "Cut from a part"]] as const;

const DIST = "The distance is how far it is pushed, in inches, more than 0.", TURN = "The angle is how far it turns, in degrees, more than 0 and at most 360.";
const DEPTH = `Enter a depth greater than 0 and at most ${FARTHEST} inches, or type through.`;
const EDGE_AXES = ["X", "Y", "Z"] as const;
const EDGE_INITIAL_SIZE = 0.125; // CAD: initial dialog value in inches, subject to replay for the chosen box
const BOX_HELP = "Choose an earlier new solid. The selected group includes all straight edges parallel to the given world axis on a rectangular box.";
export function SolidTool({ c, kind }: { c: Ctx; kind: ReplayStep["kind"] }) {
  const { drawn, drawHeld, openSolid, preview, sketches } = c;
  const hole = kind === "hole";
  const edges = kind === "fillet" || kind === "chamfer";
  const target = hole || edges ? drawn.filter(isNewPart).at(-1) : undefined;
  const label = solidLabel[kind];
  const sketch = sketches.filter((s) => !s.off && (!hole || hasCircles(s))).at(-1);
  const title = edges ? BOX_HELP : hole ? (!target ? "Make a new extrude or revolve to drill" : !sketch ? "Draw circles in a sketch to place and size the holes" : "Drill the sketch circles into a part")
    : kind === "revolve" ? "Turn a sketch about its axis: new part, join or cut" : "Push a sketch into a solid: new part, join or cut";
  const open = () => {
    let n = 1;
    while (drawn.some((s) => s.name.toLowerCase() === `${kind} ${n}`)) n++;
    const name = `${label} ${n}`;
    if (edges) {
      if (!target) return;
      c.setMarker(null);
      const step = { name, into: target.name, edges: { straightAxis: "X" as const } };
      openSolid(kind === "fillet" ? { ...step, kind, r: EDGE_INITIAL_SIZE } : { ...step, kind, d: EDGE_INITIAL_SIZE });
      return;
    }
    if (!sketch) return;
    const step = { name, sketch: sketch.name };
    if (kind === "hole") {
      if (target) openSolid({ ...step, kind, into: target.name, depth: "through" });
    } else if (kind === "revolve") openSolid({ ...step, kind, axis: "y" });
    else openSolid({ ...step, kind, distance: 1 });
  };
  return <button class="tool" {...{ [`data-${kind}`]: true }} disabled={drawHeld || (edges ? !target : !sketch || (hole && !target))} aria-expanded={preview?.kind === kind} title={title} onClick={open}><Icon name="plate" /><span>{label}</span></button>;
}

export function SolidDialog({ c, preview }: { c: Ctx; preview: ReplayStep }) {
  const edge = isEdgeStep(preview), hole = preview.kind === "hole", turn = preview.kind === "revolve", Kind = solidLabel[preview.kind];
  const unitsLabel = preview.kind === "fillet" ? "Radius" : hole ? "Depth" : turn ? "Angle" : "Distance";
  const { drawn, modelled, setPreview, acceptSolid, sketches } = c;
  const steps = drawn as DrawnStep[];
  const at = steps.findIndex((step) => step.name === preview.name);
  const before = at < 0 ? steps : steps.slice(0, at);
  const profiles = sketches.filter((s) => !s.off && before.includes(s) && (!hole || hasCircles(s)));
  const news = before.filter(isNewPart);
  const [text, setText] = useState(String(preview.kind === "fillet" ? preview.r : preview.kind === "chamfer" ? preview.d : hole ? preview.depth : turn ? preview.angle ?? 360 : preview.distance));
  const [bad, setBad] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const read = (t: string): number | null => {
    if ((turn && t.includes('"')) || (edge && /\s[+-]\s/.test(t))) return null;
    try { const d = inches(t); return Number.isFinite(d) && d > 0 && (!turn || d <= 360) ? d : null; } catch { return null; }
  };
  const changeUnits = (value: string) => {
    setText(value);
    const n = read(value);
    if (hole && value.trim().toLowerCase() === "through") {
      setBad("");
      setPreview({ ...preview, depth: "through" });
    } else if (n === null || ((edge || hole) && n > FARTHEST)) {
      setBad(edge ? `Enter a ${unitsLabel.toLowerCase()} greater than 0 and at most ${FARTHEST} inches.` : hole ? DEPTH : turn ? TURN : DIST);
    } else {
      setBad("");
      setPreview(preview.kind === "fillet" ? { ...preview, r: n } : preview.kind === "chamfer" ? { ...preview, d: n }
        : hole ? { ...preview, depth: n } : turn ? { ...preview, angle: n } : { ...preview, distance: n });
    }
  };
  const next = applyPreview(steps, preview);
  const result = solidResult(next, modelled.previewParts, preview);
  const error = modelled.error || (result && result.status !== "ok" ? result.message || result.words : "")
    || (edge && !modelled.pending && (!modelled.verifiedPreview || !result) ? "The build result for this edge finish is unavailable." : "");
  const canCommit = !bad && !error && result?.status === "ok" && (!edge || modelled.verifiedPreview);
  const close = () => {
    setPreview(null);
    c.focusLater(() => at < 0 ? document.querySelector(`[data-${preview.kind}]`) : [...document.querySelectorAll<HTMLButtonElement>(".timeline button[data-step]")].find((b) => b.dataset.step === preview.name) ?? null);
  };
  const ok = () => { if (canCommit) { acceptSolid(next as Drawn[]); close(); } };
  return <section class="solid-dialog" role="dialog" aria-label={Kind} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <header>{Kind}</header>
      {edge ? <>
        <p id="edge-box-help">{BOX_HELP}</p>
        <label>Part <select aria-label="Part" value={preview.into} onChange={(e) => setPreview({ ...preview, into: e.currentTarget.value })}>
          {!news.some((s) => s.name === preview.into) && <option value={preview.into} disabled>Target unavailable</option>}
          {news.map((s) => <option value={s.name}>{s.name}</option>)}
        </select></label>
        <label>Edge group <select aria-label="Edge group" value={preview.edges?.straightAxis ?? ""} onChange={(e) => setPreview({ ...preview, edges: { straightAxis: e.currentTarget.value as EdgeStep["edges"]["straightAxis"] } })}>
          {!EDGE_AXES.includes(preview.edges?.straightAxis) && <option value="" disabled>Choose an axis</option>}
          {EDGE_AXES.map((axis) => <option value={axis}>All straight edges parallel to {axis}</option>)}
        </select></label>
      </> : <label>{hole ? "Circle sketch" : "Profile"} <select value={preview.sketch} onChange={(e) => setPreview({ ...preview, sketch: e.currentTarget.value })}>{profiles.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {hole && <p id="hole-depth-help">The sketch sets the centres and diameters. A depth in inches starts at the sketch plane and drills away from you in the sketch view. Through cuts across the full part along the same axis.</p>}
      {turn && <label>Axis <select aria-label="Axis" value={preview.axis} onChange={(e) => setPreview({ ...preview, axis: e.currentTarget.value as DrawnRevolve["axis"] })}>{AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      <label>{unitsLabel} <input ref={input} aria-label={unitsLabel} aria-describedby={hole ? "hole-depth-help" : edge ? "edge-box-help" : undefined} class={bad ? "num bad" : "num"} value={text} onInput={(e) => changeUnits(e.currentTarget.value)} />{edge && " in"}</label>
      {preview.kind === "extrude" && <label>Direction <select aria-label="Direction" value={preview.way ?? "away"} onChange={(e) => setPreview({ ...preview, way: e.currentTarget.value as DrawnExtrude["way"] })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      {!edge && !hole && <label>Operation <select aria-label="Operation" value={preview.op ?? "new"} onChange={(e) => { const op = e.currentTarget.value as "new" | "join" | "cut"; const { into: _, ...rest } = preview; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v} disabled={v !== "new" && !news.length}>{l}</option>)}</select></label>}
      {!edge && (hole || (preview.op ?? "new") !== "new") && <label>Part <select aria-label="Part" value={preview.into ?? ""} onChange={(e) => setPreview({ ...preview, into: e.currentTarget.value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {(bad || error) && <p class="refusal" role="alert">{bad || error}</p>}
      {modelled.pending && <span role="status">Building preview...</span>}
      <footer><button data-solid-ok disabled={!canCommit} onClick={ok}>OK</button><button data-solid-cancel onClick={close}>Cancel</button></footer>
    </section>;
}

/** One line for the timeline: what an extrude step comes to. */
export const solidTitle = (d: ReplayStep): string => {
  if (d.kind === "fillet" || d.kind === "chamfer") {
    // Tolerant file opening can leave a malformed step on the Timeline.
    const axis = d.edges?.straightAxis, size = d.kind === "fillet" ? d.r : d.d;
    const edges = axis === "X" || axis === "Y" || axis === "Z" ? `straight edges parallel to ${axis}` : "edges";
    const target = typeof d.into === "string" && d.into ? ` on ${d.into}` : "";
    const amount = Number.isFinite(size) && size > 0 ? `, ${size} in ${d.kind === "fillet" ? "radius" : "distance"}` : "";
    return `${d.kind === "fillet" ? "Rounds" : "Chamfers"} ${edges}${target}${amount}`;
  }
  if (d.kind === "hole") return `Drills circles from ${d.sketch} into ${d.into}, ${d.depth === "through" ? "through" : `${d.depth} in deep`}`;
  if (d.kind === "revolve") return `Turns ${d.sketch} ${d.angle ?? 360} degrees about its ${d.axis} axis${d.op === "join" ? ", joined" : d.op === "cut" ? ", cut" : ""}${d.into ? ` into ${d.into}` : ""}`;
  return `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
};
