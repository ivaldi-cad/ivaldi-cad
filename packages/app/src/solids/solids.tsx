// WORKLIST C1 slices 2 and 3: the modelled parts in the 3D view and the Extrude tool. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { DrawnExtrude, DrawnHoleStep, DrawnRevolve, DrawnStep } from "@gerarden-cad/core/drawn";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { fraction } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { inches } from "../boxes.tsx";
import type { Shown } from "../viewer.ts";
import type { Ctx } from "../state.tsx";

export interface Modelled { name: string; volume: number; weightLb: number; mesh: Shown["mesh"]; steps: { words: string; status: string; message?: string }[] }
const ASSEMBLY = "Modelled";

/** The modelled parts of a design now (and with `preview` added as its last step), asked of the server after a short pause. */
export function useSolids(design: { drawn?: unknown[] } | undefined, marker: number | undefined, preview: DrawnExtrude | DrawnRevolve | DrawnHoleStep | null) {
  const [got, setGot] = useState<{ parts: Modelled[]; error: string }>({ parts: [], error: "" });
  const n = useRef(0);
  const drawn = design?.drawn ?? [];
  const wanted = drawn.some((d) => ["extrude", "revolve", "hole"].includes((d as DrawnStep).kind)) || preview !== null;
  useEffect(() => {
    const me = ++n.current;
    if (!design || !wanted) { setGot((g) => (g.parts.length || g.error ? { parts: [], error: "" } : g)); return; }
    const t = setTimeout(async () => {
      try {
        const sent = preview ? { ...design, drawn: [...drawn, preview] } : design;
        const r = await fetch("/api/solids", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design: sent, ...(marker === undefined ? {} : { marker }) }) });
        const a = (await r.json()) as { ok: boolean; solids?: Modelled[]; refusal?: string };
        if (me === n.current) setGot(a.ok ? { parts: a.solids ?? [], error: "" } : { parts: [], error: a.refusal ?? "The solids were refused." });
      } catch {
        if (me === n.current) setGot({ parts: [], error: "The solids could not be built: the app's server did not answer." });
      }
    }, 200); // CAD: pause in ms, so typing a distance asks once
    return () => clearTimeout(t);
  }, [JSON.stringify(design), marker, JSON.stringify(preview)]);
  // One array per answer, so the view is redrawn when the solids change and not on every render.
  const shown = useMemo<Shown[]>(() => got.parts.filter((p) => p.mesh.indices.length > 0).map((p) => ({ mesh: p.mesh, look: "raw", assembly: ASSEMBLY })), [got]);
  return { ...got, shown };
}

const WAYS = [["away", "Away from you"], ["toward", "Toward you"], ["both", "Both ways"]] as const;
const AXES = [["y", "Its up axis (y)"], ["x", "Its across axis (x)"]] as const;
const OPS = [["new", "New part"], ["join", "Join to a part"], ["cut", "Cut from a part"]] as const;

/** The Extrude button, its dialog (the preview is live in the view while it is open) and the weight of what is modelled. */
const DEEP = "The depth is how deep the hole goes, in inches, more than 0, or through.";
const DIST = "The distance is how far it is pushed, in inches, more than 0.", TURN = "The angle is how far it turns, in degrees, more than 0 and at most 360.";
export function ExtrudeTool({ c, kind = "extrude" }: { c: Ctx; kind?: "extrude" | "revolve" | "hole" }) {
  const turn = kind === "revolve", hole = kind === "hole", Kind = turn ? "Revolve" : hole ? "Hole" : "Extrude", dist = turn ? TURN : hole ? DEEP : DIST;
  const { drawn, modelled, preview, setPreview, setDrawnDraft, sketches } = c;
  const steps = drawn as DrawnStep[];
  const news = steps.filter((s): s is DrawnExtrude | DrawnRevolve => (s.kind === "extrude" || s.kind === "revolve") && (s.op ?? "new") === "new");
  const [text, setText] = useState(turn ? "360" : hole ? "through" : "1");
  const [bad, setBad] = useState("");
  const name = () => { let i = steps.filter((s) => s.kind === kind).length + 1; while (steps.some((s) => s.name === `${Kind} ${i}`)) i++; return `${Kind} ${i}`; };
  const read = (t: string): number | "through" | null => { if (hole && t.trim().toLowerCase() === "through") return "through"; try { const d = inches(t); return d > 0 && (!turn || d <= 360) ? d : null; } catch { return null; } };
  const open = () => { setText(turn ? "360" : hole ? "through" : "1"); setBad(""); const sketch = (sketches.at(-1) as DrawnSketch | undefined)?.name ?? ""; setPreview(hole ? { kind: "hole", name: name(), sketch, into: news[0]?.name ?? "", depth: "through" } : turn ? { kind: "revolve", name: name(), sketch, axis: "y", angle: 360 } : { kind: "extrude", name: name(), sketch, distance: 1 }); };
  const edit = (o: Partial<DrawnExtrude> | Partial<DrawnRevolve> | Partial<DrawnHoleStep>) => setPreview({ ...preview!, ...o } as DrawnExtrude | DrawnRevolve | DrawnHoleStep);
  const ok = () => {
    if (read(text) === null) { setBad(dist); return; }
    if (modelled.error) { setBad(modelled.error); return; }
    setDrawnDraft([...steps, preview!] as never); setPreview(null);
  };
  return <>
    <button class="tool solid" data-extrude={kind === "extrude" ? "" : undefined} data-revolve={turn ? "" : undefined} data-hole={hole ? "" : undefined} disabled={sketches.length === 0} title={sketches.length ? (hole ? "Drill every circle of a sketch into a part, to a depth or through" : turn ? "Turn a sketch about its own axis into a solid: new part, join or cut" : "Push a sketch into a solid: new part, join or cut") : "Draw a sketch first"} onClick={open}><Icon name="plate" /><span>{Kind}</span></button>
    {kind === "extrude" && modelled.parts.length > 0 && <span class="readout" data-modelled>{modelled.parts.map((p) => `${p.name}: ${p.volume.toFixed(2)} cu in, ${p.weightLb.toFixed(2)} lb steel`).join("; ")}</span>}
    {preview?.kind === kind && <section class="solid-dialog" role="dialog" aria-label={Kind}>
      <header>{Kind}</header>
      <label>Profile <select aria-label="Profile" value={preview.sketch} onChange={(e) => edit({ sketch: (e.target as HTMLSelectElement).value })}>{sketches.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>
      {turn ? <label>Axis <select aria-label="Axis" value={(preview as DrawnRevolve).axis} onChange={(e) => edit({ axis: (e.target as HTMLSelectElement).value as "x" | "y" })}>{AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select></label> : null}
      <label>{turn ? "Angle" : hole ? "Depth" : "Distance"} <input aria-label={turn ? "Angle" : hole ? "Depth" : "Distance"} class={bad && read(text) === null ? "num bad" : "num"} value={text} onInput={(e) => { const t = (e.target as HTMLInputElement).value; setText(t); const d = read(t); setBad(d === null ? dist : ""); if (d !== null) edit(turn ? { angle: d as number } : hole ? { depth: d } : { distance: d as number }); }} /></label>
      {kind === "extrude" && <label>Direction <select aria-label="Direction" value={(preview as DrawnExtrude).way ?? "away"} onChange={(e) => edit({ way: (e.target as HTMLSelectElement).value as never })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      {!hole && <label>Operation <select aria-label="Operation" value={(preview as DrawnExtrude).op ?? "new"} onChange={(e) => { const op = (e.target as HTMLSelectElement).value as "new" | "join" | "cut"; const { into: _, ...rest } = preview as DrawnExtrude; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      {(hole || ((preview as DrawnExtrude).op ?? "new") !== "new") && <label>Part <select aria-label="Part" value={(preview as DrawnExtrude).into ?? ""} onChange={(e) => edit({ into: (e.target as HTMLSelectElement).value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {(bad || modelled.error) && <p class="refusal" role="alert">{bad || modelled.error}</p>}
      <footer><button data-solid-ok onClick={ok}>OK</button><button data-solid-cancel onClick={() => setPreview(null)}>Cancel</button></footer>
    </section>}
  </>;
}

/** One line for the timeline: what an extrude step comes to. */
export const extrudeTitle = (d: DrawnExtrude | DrawnRevolve | DrawnHoleStep): string => d.kind === "hole" ? `Drills the circles of ${d.sketch} ${d.depth === "through" ? "through" : `${fraction(d.depth)} deep`} into ${d.into}` : d.kind === "revolve" ? `Turns ${d.sketch} ${d.angle ?? 360} degrees about its ${d.axis} axis${d.op === "join" ? ", joined" : d.op === "cut" ? ", cut" : ""}${d.into ? ` into ${d.into}` : ""}` : `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
