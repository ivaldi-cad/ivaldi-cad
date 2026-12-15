// WORKLIST C1 slices 2 and 3: the modelled parts in the 3D view and the Extrude tool. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { DrawnExtrude, DrawnStep } from "@gerarden-cad/core/drawn";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { fraction } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { inches } from "../boxes.tsx";
import type { Shown } from "../viewer.ts";
import type { Ctx } from "../state.tsx";

export interface Modelled { name: string; volume: number; weightLb: number; mesh: Shown["mesh"]; steps: { words: string; status: string; message?: string }[] }
const ASSEMBLY = "Modelled";

/** The modelled parts of a design now (and with `preview` added as its last step), asked of the server after a short pause. */
export function useSolids(design: { drawn?: unknown[] } | undefined, marker: number | undefined, preview: DrawnExtrude | null) {
  const [got, setGot] = useState<{ parts: Modelled[]; error: string }>({ parts: [], error: "" });
  const n = useRef(0);
  const drawn = design?.drawn ?? [];
  const wanted = drawn.some((d) => (d as DrawnStep).kind === "extrude") || preview !== null;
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

const DIST = "The distance is how far it is pushed, in inches, more than 0.";
const WAYS = [["away", "Away from you"], ["toward", "Toward you"], ["both", "Both ways"]] as const;
const OPS = [["new", "New part"], ["join", "Join to a part"], ["cut", "Cut from a part"]] as const;

/** The Extrude button, its dialog (the preview is live in the view while it is open) and the weight of what is modelled. */
export function ExtrudeTool({ c }: { c: Ctx }) {
  const { drawn, modelled, preview, setPreview, setDrawnDraft, sketches } = c;
  const steps = drawn as DrawnStep[];
  const news = steps.filter((s): s is DrawnExtrude => s.kind === "extrude" && (s.op ?? "new") === "new");
  const [text, setText] = useState("1");
  const [bad, setBad] = useState("");
  const name = () => { let i = steps.filter((s) => s.kind === "extrude").length + 1; while (steps.some((s) => s.name === `Extrude ${i}`)) i++; return `Extrude ${i}`; };
  const read = (t: string): number | null => { try { const d = inches(t); return d > 0 ? d : null; } catch { return null; } };
  const open = () => { setText("1"); setBad(""); setPreview({ kind: "extrude", name: name(), sketch: (sketches.at(-1) as DrawnSketch | undefined)?.name ?? "", distance: 1 }); };
  const edit = (o: Partial<DrawnExtrude>) => setPreview({ ...preview!, ...o });
  const ok = () => {
    if (read(text) === null) { setBad(DIST); return; }
    if (modelled.error) { setBad(modelled.error); return; }
    setDrawnDraft([...steps, preview!] as never); setPreview(null);
  };
  return <>
    <button class="tool" data-extrude disabled={sketches.length === 0} title={sketches.length ? "Push a sketch into a solid: new part, join or cut" : "Draw a sketch first"} onClick={open}><Icon name="plate" /><span>Extrude</span></button>
    {modelled.parts.length > 0 && <span class="readout" data-modelled>{modelled.parts.map((p) => `${p.name}: ${p.volume.toFixed(2)} cu in, ${p.weightLb.toFixed(2)} lb steel`).join("; ")}</span>}
    {preview && <section class="solid-dialog" role="dialog" aria-label="Extrude">
      <header>Extrude</header>
      <label>Profile <select aria-label="Profile" value={preview.sketch} onChange={(e) => edit({ sketch: (e.target as HTMLSelectElement).value })}>{sketches.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>
      <label>Distance <input aria-label="Distance" class={bad && read(text) === null ? "num bad" : "num"} value={text} onInput={(e) => { const t = (e.target as HTMLInputElement).value; setText(t); const d = read(t); setBad(d === null ? DIST : ""); if (d !== null) edit({ distance: d }); }} /></label>
      <label>Direction <select aria-label="Direction" value={preview.way ?? "away"} onChange={(e) => edit({ way: (e.target as HTMLSelectElement).value as never })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>
      <label>Operation <select aria-label="Operation" value={preview.op ?? "new"} onChange={(e) => { const op = (e.target as HTMLSelectElement).value as "new" | "join" | "cut"; const { into: _, ...rest } = preview; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>
      {(preview.op ?? "new") !== "new" && <label>Part <select aria-label="Part" value={preview.into ?? ""} onChange={(e) => edit({ into: (e.target as HTMLSelectElement).value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {(bad || modelled.error) && <p class="refusal" role="alert">{bad || modelled.error}</p>}
      <footer><button data-extrude-ok onClick={ok}>OK</button><button data-extrude-cancel onClick={() => setPreview(null)}>Cancel</button></footer>
    </section>}
  </>;
}

/** One line for the timeline: what an extrude step comes to. */
export const extrudeTitle = (d: DrawnExtrude): string => `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
