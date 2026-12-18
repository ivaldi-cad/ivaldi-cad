// WORKLIST C1: the solids of a design's extrude steps, for the 3D view. OpenCascade runs here, so the page sends the design
// and gets back each modelled part as a mesh with its volume and weight. Nothing is read from or written to disk.
import { checkDesign, rollBack, v, walk } from "@gerarden-cad/core";

export interface SolidOut { name: string; mesh: { id: string; positions: number[]; indices: number[] }; volume: number; weightLb: number; box: number[]; steps: { sourceName: string; words: string; status: string; message?: string }[] }
export interface SolidsAnswer { solids: SolidOut[] }

/** Each modelled part of the design (one per "new" extrude), built to the marker if one is given. */
export async function solidsOf(o: { design?: unknown; marker?: unknown }): Promise<SolidsAnswer> {
  const brep = await import("@gerarden-cad/brep");
  const { stepWords } = await import("./timeline.ts");
  const source = checkDesign(o.design);
  const design = o.marker === undefined ? source : rollBack(source, Number(o.marker));
  let { drawn } = walk(design);
  // Keep preview sizing across rollback, with only active consumers at the marker driving the solve.
  if (source.drawn?.some((step) => (step.kind === "hole" || step.kind === "shell") && !step.off)) {
    const { solveSolidPreviewSketches } = await import("@gerarden-cad/solver");
    drawn = await solveSolidPreviewSketches(drawn);
  }
  const lists = brep.extrudeFeatures(drawn);
  await brep.initKernel();
  const solids = Object.entries(lists).map(([name, list]) => {
    const r = brep.replay(list);
    const steps = r.steps.map((s) => ({ sourceName: s.feature.sourceName, words: stepWords(s.feature), status: s.status, ...(s.message ? { message: s.message } : {}) }));
    if (!r.body) return { name, mesh: { id: `solid:${name}`, positions: [], indices: [] }, volume: 0, weightLb: 0, box: [], steps };
    const m = brep.measure(r.body), mesh = r.body.mesh({ tolerance: 0.005, angularTolerance: 0.2 }); // CAD: screen mesh fineness, inches and radians
    // shortcut: every modelled part is steel until an extrude names its material, then the rule set's density for it
    return { name, mesh: { id: `solid:${name}`, positions: mesh.vertices, indices: mesh.triangles }, volume: m.volume, weightLb: m.volume * v("STEEL_DENSITY"), box: [...m.box], steps };
  });
  return { solids };
}
