// WORKLIST C1: the solids of a design's extrude steps, for the 3D view. OpenCascade runs here, so the page sends the design
// and gets back each modelled part as a mesh with its volume and weight. Nothing is read from or written to disk.
import { activeSolids, buildAround, checkKept, materialOf, Refusal, rememberSolids, rollBack, solidPart, toWorld, v, walk, type Box, type Design, type SolidMeasure } from "@gerarden-cad/core";
import { meshBox } from "@gerarden-cad/geom";

interface History { name: string; steps: { sourceName: string; words: string; status: string; message?: string }[] }
export interface SolidOut extends History { consumed?: History[]; mesh: { id: string; positions: number[]; indices: number[] }; volume: number; material: string;
  /** null when it is not known, and why says so. */
  weightLb: number | null; why?: string; box: number[] }
export interface SolidsAnswer { solids: SolidOut[] }

const SCREEN_MESH = { tolerance: 0.005, angularTolerance: 0.2 }; // CAD: screen mesh fineness, inches and radians

/**
 * The solids of a design its shop files and checks leave out, measured on the way, so the build after it knows their
 * weights. A Combine that does not work uses nothing up, and only the kernel knows. A design that will not build leaves none
 * out: whoever checks it says why it will not build.
 */
export async function solidsLeftOut(input: Design): Promise<string[]> {
  let design: Design;
  try { ({ design } = buildAround(checkKept(input))); } catch (e) { if (e instanceof Refusal) return []; throw e; }
  const listed = activeSolids(design.drawn);
  if (!listed.length) return [];
  try { return (await solidsOf({ design })).solids.filter((s) => s.mesh.id.startsWith("solid:")).map((s) => s.name); }
  catch (e) { if (e instanceof Refusal) return listed; throw e; } // refused by the kernel's side: still named, and not weighed
}

/** Modelled solids and supported folded sheet parts, built to the marker if one is given. */
export async function solidsOf(o: { design?: unknown; marker?: unknown }): Promise<SolidsAnswer> {
  const brep = await import("@gerarden-cad/brep");
  const { stepWords } = await import("./timeline.ts");
  const source = checkKept(o.design);
  const design = o.marker === undefined ? source : rollBack(source, Number(o.marker));
  let { drawn } = walk(design);
  const built = drawn; // as a build takes them, before the preview sizing below
  // Keep preview sizing across rollback, with only active consumers at the marker driving the solve. A hole that does not
  // build sizes nothing, so the steps that build are all that decides the shape of a design that is not rolled back.
  if ((design === source ? built : walk(source).drawn).some((step) => (step.kind === "hole" || step.kind === "shell") && !step.off)) {
    const { solveSolidPreviewSketches } = await import("@gerarden-cad/solver");
    drawn = await solveSolidPreviewSketches(drawn);
  }
  await brep.initKernel();
  const measures: SolidMeasure[] = [];
  const solids: SolidOut[] = Array.from(brep.replayDrawn(drawn), ([name, r]) => {
    const rows = (list: typeof r.steps) => list.map((s) => ({ sourceName: s.feature.sourceName, words: stepWords(s.feature), status: s.status, ...(s.message ? { message: s.message } : {}) }));
    const steps = rows(r.steps);
    const consumed = r.consumed?.map((h) => ({ name: h.name, steps: rows(h.steps) }));
    const material = materialOf(built.find((d) => d.name === name));
    const m = r.body && brep.measure(r.body), mesh = r.body?.mesh(SCREEN_MESH);
    const measure = { name, volume: m?.volume ?? null, box: m ? [...m.box] as unknown as Box : null };
    measures.push(measure);
    const { weightLb, why } = solidPart(name, material, measure);
    return { name, mesh: { id: `solid:${name}`, positions: mesh?.vertices ?? [], indices: mesh?.triangles ?? [] }, volume: m?.volume ?? 0, material, weightLb, ...(why ? { why } : {}), box: m ? [...m.box] : [], steps, ...(consumed ? { consumed } : {}) };
  });
  if (design === source) rememberSolids(built, measures); // a rolled back preview may be sized by a step after the marker
  if (drawn.some((step) => step.kind === "flange" && !step.off)) {
    for (const part of buildAround(design).parts) {
      if (part.shape !== "sheet" || !part.sheetMetal) continue;
      try {
        const body = brep.foldedSolid(part.sheetMetal.geom);
        const mesh = body.mesh(SCREEN_MESH);
        const positions: number[] = [];
        for (let i = 0; i < mesh.vertices.length; i += 3) { // CAD: one XYZ triplet per mesh vertex
          positions.push(...toWorld(part.place, [mesh.vertices[i]!, mesh.vertices[i + 1]!, mesh.vertices[i + 2]!]));
        }
        const volume = brep.volumeOf(body);
        solids.push({ name: part.where, mesh: { id: part.id, positions, indices: mesh.triangles },
          volume, material: "steel", weightLb: volume * v("STEEL_DENSITY"), box: meshBox({ positions }), steps: [] });
      } catch (error) {
        // A folded solid that STEP cannot build also has no folded preview.
        if (!(error instanceof Refusal)) throw error;
      }
    }
  }
  return { solids };
}
