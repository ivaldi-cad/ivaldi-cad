// WORKLIST C1 to C3: the modelled parts in the 3D view and the Extrude, Revolve and Hole tools. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Drawn, DrawnExtrude, DrawnHoleStep, DrawnRevolve, DrawnStep } from "@gerarden-cad/core/drawn";
import { FARTHEST } from "@gerarden-cad/core/drawn-common";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { fraction } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { inches } from "../boxes.tsx";
import type { Shown } from "../viewer.ts";
import type { Ctx } from "../state.tsx";

export interface Modelled { name: string; volume: number; weightLb: number; mesh: Shown["mesh"]; steps: { words: string; status: string; message?: string }[] }
const ASSEMBLY = "Modelled";
const SOLIDS_BUSY_STATUS = 429; // CAD: HTTP status returned while the server is building another solid
const SOLIDS_RETRY_LIMIT = 7; // CAD: cap on retries for one preview request
const SOLIDS_RETRY_INITIAL_MS = 250; // CAD: first retry delay in milliseconds
const SOLIDS_RETRY_MAX_MS = 1000; // CAD: maximum delay between retries in milliseconds
export type SolidStep = DrawnExtrude | DrawnRevolve | DrawnHoleStep;
export const solidLabel = { extrude: "Extrude", revolve: "Revolve", hole: "Hole" } as const;
const isSolid = (step: DrawnStep): step is SolidStep => step.kind === "extrude" || step.kind === "revolve" || step.kind === "hole";
const isNewPart = (step: DrawnStep): step is DrawnExtrude | DrawnRevolve =>
  (step.kind === "extrude" || step.kind === "revolve") && !step.off && (step.op ?? "new") === "new";
const hasCircles = (sketch: DrawnSketch) => Object.values(sketch.items).some((item) => "circle" in item && !item.construction);

export function solidResult(steps: readonly DrawnStep[], parts: readonly Modelled[], step: SolidStep) {
  const target = step.into ?? step.name;
  const index = steps.filter((s) => isSolid(s) && !s.off && (s.into ?? s.name) === target).findIndex((s) => s.name === step.name);
  return parts.find((part) => part.name === target)?.steps[index];
}

/** Put an edited feature back in the same place so the steps that depend on it still follow it. */
function applyPreview(drawn: readonly DrawnStep[], step: SolidStep): DrawnStep[] {
  const at = drawn.findIndex((d) => isSolid(d) && d.name === step.name);
  return at < 0 ? [...drawn, step] : drawn.map((d, i) => i === at ? step : d);
}

export function useSolids(design: { drawn?: DrawnStep[] } | undefined, marker: number | undefined, preview: SolidStep | null) {
  const drawn = design?.drawn ?? [];
  const sent = preview ? { ...design, drawn: applyPreview(drawn, preview) } : design;
  const request = sent && (preview || drawn.some(isSolid))
    ? JSON.stringify({ design: sent, ...(marker !== undefined && !preview ? { marker } : {}) }) : "";
  const [got, setGot] = useState<{ request: string; parts: Modelled[]; error: string }>({ request: "", parts: [], error: "" });
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retries = 0;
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
        setGot(a.ok ? { request, parts: a.solids ?? [], error: "" } : { request, parts: [], error: a.refusal ?? "The solids were refused." });
      } catch {
        if (!signal.aborted) setGot({ request, parts: [], error: "The solids could not be built: the app's server did not answer." });
      }
    };
    let timer = setTimeout(build, 200); // CAD: pause in ms, so typing a distance asks once
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);
  // One array per answer, so the view is redrawn when the solids change and not on every render.
  const current = request !== "" && got.request === request;
  const shown = useMemo<Shown[]>(() => current ? got.parts.filter((p) => p.mesh.indices.length > 0).map((p) => ({ mesh: p.mesh, look: "raw", assembly: ASSEMBLY })) : [], [got, current]);
  return { parts: current ? got.parts : [], error: current ? got.error : "", pending: !!request && !current, shown };
}

const WAYS = [["away", "Away from you"], ["toward", "Toward you"], ["both", "Both ways"]] as const;
const AXES = [["y", "Its up axis (y)"], ["x", "Its across axis (x)"]] as const;
const OPS = [["new", "New part"], ["join", "Join to a part"], ["cut", "Cut from a part"]] as const;

const DIST = "The distance is how far it is pushed, in inches, more than 0.", TURN = "The angle is how far it turns, in degrees, more than 0 and at most 360.";
const DEPTH = `Enter a depth greater than 0 and at most ${FARTHEST} inches, or type through.`;
export function SolidTool({ c, kind }: { c: Ctx; kind: SolidStep["kind"] }) {
  const { drawn, drawHeld, openSolid, preview, sketches } = c;
  const hole = kind === "hole";
  const target = hole ? drawn.filter(isNewPart).at(-1) : undefined;
  const label = solidLabel[kind];
  const sketch = sketches.filter((s) => !s.off && (!hole || hasCircles(s))).at(-1);
  const title = hole ? (!target ? "Make a new extrude or revolve to drill" : !sketch ? "Draw circles in a sketch to place and size the holes" : "Drill the sketch circles into a part")
    : kind === "revolve" ? "Turn a sketch about its axis: new part, join or cut" : "Push a sketch into a solid: new part, join or cut";
  const open = () => {
    if (!sketch) return;
    let n = 1;
    while (drawn.some((s) => s.name.toLowerCase() === `${kind} ${n}`)) n++;
    const step = { name: `${label} ${n}`, sketch: sketch.name };
    if (kind === "hole") {
      if (target) openSolid({ ...step, kind, into: target.name, depth: "through" });
    } else if (kind === "revolve") openSolid({ ...step, kind, axis: "y" });
    else openSolid({ ...step, kind, distance: 1 });
  };
  return <button class="tool" {...{ [`data-${kind}`]: true }} disabled={drawHeld || !sketch || (hole && !target)} aria-expanded={preview?.kind === kind} title={title} onClick={open}><Icon name="plate" /><span>{label}</span></button>;
}

export function SolidDialog({ c, preview }: { c: Ctx; preview: SolidStep }) {
  const hole = preview.kind === "hole", turn = preview.kind === "revolve", Kind = solidLabel[preview.kind];
  const unitsLabel = hole ? "Depth" : turn ? "Angle" : "Distance";
  const { drawn, modelled, setPreview, setDrawnDraft, sketches } = c;
  const steps = drawn as DrawnStep[];
  const at = steps.findIndex((step) => step.name === preview.name);
  const before = at < 0 ? steps : steps.slice(0, at);
  const profiles = sketches.filter((s) => !s.off && before.includes(s) && (!hole || hasCircles(s)));
  const news = before.filter(isNewPart);
  const [text, setText] = useState(String(hole ? preview.depth : turn ? preview.angle ?? 360 : preview.distance));
  const [bad, setBad] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const read = (t: string): number | null => {
    if (turn && t.includes('"')) return null;
    try { const d = inches(t); return d > 0 && (!turn || d <= 360) ? d : null; } catch { return null; }
  };
  const changeUnits = (value: string) => {
    setText(value);
    const n = read(value);
    if (hole && value.trim().toLowerCase() === "through") {
      setBad("");
      setPreview({ ...preview, depth: "through" });
    } else if (n === null || (hole && n > FARTHEST)) {
      setBad(hole ? DEPTH : turn ? TURN : DIST);
    } else {
      setBad("");
      setPreview(hole ? { ...preview, depth: n } : turn ? { ...preview, angle: n } : { ...preview, distance: n });
    }
  };
  const next = applyPreview(steps, preview);
  const result = solidResult(next, modelled.parts, preview);
  const error = modelled.error || (result && result.status !== "ok" ? result.message || result.words : "");
  const close = () => {
    setPreview(null);
    c.focusLater(() => at < 0 ? document.querySelector(`[data-${preview.kind}]`) : [...document.querySelectorAll<HTMLButtonElement>(".timeline button[data-step]")].find((b) => b.dataset.step === preview.name) ?? null);
  };
  const ok = () => { setDrawnDraft(next as Drawn[]); close(); };
  return <section class="solid-dialog" role="dialog" aria-label={Kind} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <header>{Kind}</header>
      <label>{hole ? "Circle sketch" : "Profile"} <select value={preview.sketch} onChange={(e) => setPreview({ ...preview, sketch: e.currentTarget.value })}>{profiles.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>
      {hole && <p id="hole-depth-help">The sketch sets the centres and diameters. A depth in inches starts at the sketch plane and drills away from you in the sketch view. Through cuts across the full part along the same axis.</p>}
      {turn && <label>Axis <select aria-label="Axis" value={preview.axis} onChange={(e) => setPreview({ ...preview, axis: e.currentTarget.value as DrawnRevolve["axis"] })}>{AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      <label>{unitsLabel} <input ref={input} aria-label={unitsLabel} aria-describedby={hole ? "hole-depth-help" : undefined} class={bad ? "num bad" : "num"} value={text} onInput={(e) => changeUnits(e.currentTarget.value)} /></label>
      {preview.kind === "extrude" && <label>Direction <select aria-label="Direction" value={preview.way ?? "away"} onChange={(e) => setPreview({ ...preview, way: e.currentTarget.value as DrawnExtrude["way"] })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      {!hole && <label>Operation <select aria-label="Operation" value={preview.op ?? "new"} onChange={(e) => { const op = e.currentTarget.value as "new" | "join" | "cut"; const { into: _, ...rest } = preview; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v} disabled={v !== "new" && !news.length}>{l}</option>)}</select></label>}
      {(hole || (preview.op ?? "new") !== "new") && <label>Part <select aria-label="Part" value={preview.into ?? ""} onChange={(e) => setPreview({ ...preview, into: e.currentTarget.value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {(bad || error) && <p class="refusal" role="alert">{bad || error}</p>}
      {modelled.pending && <span role="status">Building preview...</span>}
      <footer><button data-solid-ok disabled={!!bad || !!error || result?.status !== "ok"} onClick={ok}>OK</button><button data-solid-cancel onClick={close}>Cancel</button></footer>
    </section>;
}

/** One line for the timeline: what an extrude step comes to. */
export const solidTitle = (d: SolidStep): string => {
  if (d.kind === "hole") return `Drills circles from ${d.sketch} into ${d.into}, ${d.depth === "through" ? "through" : `${d.depth} in deep`}`;
  if (d.kind === "revolve") return `Turns ${d.sketch} ${d.angle ?? 360} degrees about its ${d.axis} axis${d.op === "join" ? ", joined" : d.op === "cut" ? ", cut" : ""}${d.into ? ` into ${d.into}` : ""}`;
  return `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
};
