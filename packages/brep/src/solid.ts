// Exact solids from the part model (HANDOFF 5.2): OCCT through replicad, for
// STEP and the drawings. A part's shape is its feature list (open-up.ts): its
// true section or outline with real arcs, pushed to its length or thickness,
// then each 45 end and notch cut by the same planes the screen meshes use
// (packages/geom), so the two paths cannot disagree on geometry.
import path from "node:path";
import { createRequire } from "node:module";
import opencascade from "replicad-opencascadejs";
import { exportSTEP, getOC, setOC, type Shape3D } from "replicad";
import { Refusal, requireFoldedGeometry, type Part } from "@gerarden-cad/core";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { isSolid, type Solid } from "@gerarden-cad/geom";
import { runFeatures } from "./features.ts";
import { measureVolume } from "./volume.ts";
import { openUp } from "./open-up.ts";
import { bentPlate, foldInPlace, type BentPlate } from "./sheet-step.ts";

let ready: Promise<void> | null = null;
/** Loads the OCCT kernel once (about 1 s). */
export function initKernel(): Promise<void> {
  ready ??= (async () => {
    const req = createRequire(import.meta.url);
    const dir = path.dirname(req.resolve("replicad-opencascadejs/package.json"));
    const wasm = path.join(dir, "dist", "replicad_single.wasm");
    const OC = await (opencascade as unknown as (o: object) => Promise<unknown>)({ locateFile: () => wasm, print: () => {} }); // OCCT talks on every write: keep the run quiet
    setOC(OC as never);
  })();
  return ready;
}

/** One part as an exact solid in world inches: its feature list (open-up.ts) built by replicad. */
export function solid(p: Solid): Shape3D {
  requireFoldedGeometry([p]);
  return runFeatures(openUp(p));
}

/** bent: a bent plate's own two shapes, which its shape in place is made from. */
export interface Built { part: Solid; shape: Shape3D; bent?: BentPlate }
/** What is not written when a bent plate's shape fails. */
export const NO_3D = "no STEP, GLB or STL file";

let made = 0;
/** How many exact solids the kernel has made in this process (for the tests: a design is made once). */
export const solidsMade = () => made;

/** The last few designs' solids, by what they are made from. A run's STEP, shop set and approval set ask for the same ones. */
const KEPT = 4;
const kept = new Map<string, Built[]>();

/**
 * The exact solids of these parts, in order. What was made for the same parts (the same content, whichever list holds
 * them) is handed back, never made again: one shop run makes a design's solids once, not once for each file that draws
 * them (architecture review 13 Dec 2026, weak spot 4). The shapes are shared, so a caller that draws from one clones it
 * first, as project() does, and never deletes it. folds: a bent plate is its folded shape, for whoever can take one; without
 * it such a plate is refused, as the drawings cannot show it yet (step 3.1i).
 */
export function solids(parts: Part[], folds = false): Built[] {
  if (!folds) requireFoldedGeometry(parts);
  const solid_ = parts.filter(isSolid);
  const key = `${activeRules().key} ${JSON.stringify(solid_)}`; // a part names its stock, and the rules say how thick that is
  const had = kept.get(key);
  if (had) {
    kept.delete(key); kept.set(key, had); // most recent last
    return had.map((b, i) => ({ ...b, part: solid_[i]! }));
  }
  const out = solid_.map((part): Built => {
    made++;
    if (part.shape !== "sheet" || !part.sheetMetal) return { part, shape: solid(part) };
    const bent = bentPlate(part.sheetMetal.geom, part.sheetMetal.flat, part.name, NO_3D);
    return { part, shape: foldInPlace(part, bent, NO_3D), bent };
  });
  kept.set(key, out);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return out.map((b) => ({ ...b }));
}

export const volumeOf = (s: Shape3D) => measureVolume(s);

export function boxOf(s: Shape3D): [number, number, number, number, number, number] {
  const [[x0, y0, z0], [x1, y1, z1]] = s.boundingBox.bounds as [[number, number, number], [number, number, number]];
  return [x0, x1, y0, y1, z0, z1];
}

/**
 * STEP with one named product per part ("assembly / name"), in inches. Replicad sets the kernel's STEP units for the
 * export and leaves them set, so any later STEP read in this process would read in inches without saying so: they are
 * put back as they were. Before the kernel's first STEP work they read empty, which stands for OCCT's own millimetres.
 */
export function step(built: Built[]): Blob {
  return stepOfBodies(built.map((b) => ({ name: `${b.part.assembly} / ${b.part.name}`, shape: b.shape })));
}

/** The same export for free bodies (built from a feature list): one named product each, in inches. */
export function stepOfBodies(bodies: { name: string; shape: Shape3D }[]): Blob {
  if (bodies.length === 0) throw new Error("There is nothing to export: no part has been built.");
  const S = getOC().Interface_Static;
  const was = ["xstep.cascade.unit", "write.step.unit"].map((k) => [k, S.CVal(k) || "MM"] as const);
  try {
    return exportSTEP(bodies, { unit: "inch", modelUnit: "inch" });
  } catch {
    // The kernel writes all the parts at once and does not say which one failed: try each alone, to name the ones at fault.
    const bad = bodies.filter((b) => { try { exportSTEP([b], { unit: "inch", modelUnit: "inch" }); return false; } catch { return true; } });
    throw new Refusal(`The STEP file could not be written, so nothing was written. ${bad.length ? "The modeller cannot write" : "Each part can be written alone, but not together:"} ${(bad.length ? bad : bodies).map((b) => `"${b.name}"`).join(", ")}.`);
  } finally {
    for (const [k, v] of was) S.SetCVal(k, v);
  }
}
