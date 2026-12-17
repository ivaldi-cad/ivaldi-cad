// WORKLIST C1 and C2: the modelled parts in the 3D view and the Extrude and Revolve tools. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Drawn, DrawnExtrude, DrawnRevolve, DrawnStep } from "@gerarden-cad/core/drawn";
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
export type SolidStep = DrawnExtrude | DrawnRevolve;
const isSolid = (step: DrawnStep): step is SolidStep => step.kind === "extrude" || step.kind === "revolve";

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
export function SolidTool({ c, kind }: { c: Ctx; kind: SolidStep["kind"] }) {
  const { drawn, drawHeld, openSolid, preview, sketches } = c;
  const turn = kind === "revolve";
  const label = turn ? "Revolve" : "Extrude";
  const title = turn ? "Turn a sketch about its axis: new part, join or cut" : "Push a sketch into a solid: new part, join or cut";
  const sketch = sketches.filter((s) => !s.off).at(-1);
  const open = () => {
    if (!sketch) return;
    let n = 1;
    while (drawn.some((s) => s.name.toLowerCase() === `${kind} ${n}`)) n++;
    const step = { name: `${label} ${n}`, sketch: sketch.name };
    openSolid(turn ? { ...step, kind, axis: "y" } : { ...step, kind, distance: 1 });
  };
  return <button class="tool" data-extrude={turn ? undefined : true} data-revolve={turn ? true : undefined} disabled={drawHeld || !sketch} aria-expanded={preview?.kind === kind} title={title} onClick={open}><Icon name="plate" /><span>{label}</span></button>;
}

export function SolidDialog({ c, preview }: { c: Ctx; preview: SolidStep }) {
  const turn = preview.kind === "revolve", Kind = turn ? "Revolve" : "Extrude", dist = turn ? TURN : DIST;
  const { drawn, modelled, setPreview, setDrawnDraft, sketches } = c;
  const steps = drawn as DrawnStep[];
  const at = steps.findIndex((step) => step.name === preview.name);
  const before = at < 0 ? steps : steps.slice(0, at);
  const profiles = sketches.filter((s) => !s.off && before.includes(s));
  const news = before.filter((s) => isSolid(s) && !s.off && (s.op ?? "new") === "new");
  const [text, setText] = useState(String(turn ? preview.angle ?? 360 : preview.distance));
  const [bad, setBad] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const read = (t: string): number | null => {
    if (turn && t.includes('"')) return null;
    try { const d = inches(t); return d > 0 && (!turn || d <= 360) ? d : null; } catch { return null; }
  };
  const edit = (o: Partial<DrawnExtrude> | Partial<DrawnRevolve>) => setPreview({ ...preview, ...o } as SolidStep);
  const next = applyPreview(steps, preview);
  const target = preview.into ?? preview.name;
  const part = modelled.parts.find((p) => p.name === target);
  const index = next.filter((s) => isSolid(s) && !s.off && (s.into ?? s.name) === target).findIndex((s) => s.name === preview.name);
  const result = part?.steps[index];
  const error = modelled.error || (result && result.status !== "ok" ? result.message || result.words : "");
  const close = () => {
    setPreview(null);
    c.focusLater(() => at < 0 ? document.querySelector(`[data-${preview.kind}]`) : [...document.querySelectorAll<HTMLButtonElement>(".timeline button[data-step]")].find((b) => b.dataset.step === preview.name) ?? null);
  };
  const ok = () => { setDrawnDraft(next as Drawn[]); close(); };
  return <section class="solid-dialog" role="dialog" aria-label={Kind} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <header>{Kind}</header>
      <label>Profile <select aria-label="Profile" value={preview.sketch} onChange={(e) => edit({ sketch: (e.target as HTMLSelectElement).value })}>{profiles.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>
      {turn ? <label>Axis <select aria-label="Axis" value={(preview as DrawnRevolve).axis} onChange={(e) => edit({ axis: (e.target as HTMLSelectElement).value as "x" | "y" })}>{AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select></label> : null}
      <label>{turn ? "Angle" : "Distance"} <input ref={input} aria-label={turn ? "Angle" : "Distance"} class={bad ? "num bad" : "num"} value={text} onInput={(e) => { const t = (e.target as HTMLInputElement).value; setText(t); const d = read(t); setBad(d === null ? dist : ""); if (d !== null) edit(turn ? { angle: d } : { distance: d }); }} /></label>
      {!turn && <label>Direction <select aria-label="Direction" value={(preview as DrawnExtrude).way ?? "away"} onChange={(e) => edit({ way: (e.target as HTMLSelectElement).value as never })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      <label>Operation <select aria-label="Operation" value={preview.op ?? "new"} onChange={(e) => { const op = (e.target as HTMLSelectElement).value as "new" | "join" | "cut"; const { into: _, ...rest } = preview; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v} disabled={v !== "new" && !news.length}>{l}</option>)}</select></label>
      {(preview.op ?? "new") !== "new" && <label>Part <select aria-label="Part" value={preview.into ?? ""} onChange={(e) => edit({ into: (e.target as HTMLSelectElement).value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {(bad || error) && <p class="refusal" role="alert">{bad || error}</p>}
      {modelled.pending && <span role="status">Building preview...</span>}
      <footer><button data-solid-ok disabled={!!bad || !!error || result?.status !== "ok"} onClick={ok}>OK</button><button data-solid-cancel onClick={close}>Cancel</button></footer>
    </section>;
}

/** One line for the timeline: what an extrude step comes to. */
export const extrudeTitle = (d: DrawnExtrude | DrawnRevolve): string => d.kind === "revolve" ? `Turns ${d.sketch} ${d.angle ?? 360} degrees about its ${d.axis} axis${d.op === "join" ? ", joined" : d.op === "cut" ? ", cut" : ""}${d.into ? ` into ${d.into}` : ""}` : `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
