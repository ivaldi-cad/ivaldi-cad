// The exports of one design (HANDOFF 4.5f): STEP (exact solids, for architects
// and other CAD), GLB (the web), STL (3D printing) and the design file itself as JSON;
// and the forming shop's STEP of each bent plate.
import { buildDesign, safeName, type Design, type SheetPart } from "@gerarden-cad/core";
import { formingStep, initKernel, solids, step, stepOfBodies, type BentPlate } from "@gerarden-cad/brep";
import { flatProfile } from "./dxf.ts";
import { foldMeshes, glb } from "./glb.ts";
import type { JobPiece, LaserPack } from "./laser.ts";
import { stl } from "./stl.ts";
import { solidName, type ShopSolid } from "./solids.ts";

/** The proven shapes of a design's bent plates, by the part's id: the very ones its files were made from. */
export type Bents = ReadonlyMap<string, BentPlate>;
export interface Exports { base: string; step: Uint8Array; glb: Uint8Array; stl: Uint8Array; json: string; bent: Bents }

/** A design's name on its papers. A file of it is called safeName(exportName(d), ending). */
export const exportName = (d: Design) => `${d.customer} - ${d.item} ${d.version}`;

/** modelled: the design's solids and bought parts, each in its place beside the plates and members (step 2.8d). */
export async function exportsOf(input: unknown, modelled: readonly ShopSolid[] = []): Promise<Exports> {
  const { parts, design } = buildDesign(input);
  await initKernel();
  const built = solids(parts, true), folds = foldMeshes(built);
  const file = modelled.length ? stepOfBodies([
    ...built.map((b) => ({ name: `${b.part.assembly} / ${b.part.name}`, shape: b.shape })),
    ...modelled.flatMap((m) => m.shapes.map((shape, i) => ({ name: `${solidName(m)}${m.shapes.length > 1 ? ` (${i + 1} of ${m.shapes.length})` : ""}`, shape }))),
  ]) : step(built);
  const s = new Uint8Array(await file.arrayBuffer());
  return { base: safeName(exportName(design)), step: s, glb: glb(parts, `${design.item} ${design.version}`, modelled, folds), stl: stl(parts, `${design.item} ${design.version}`, modelled, folds), json: JSON.stringify(design, null, 2) + "\n",
    bent: new Map(built.flatMap((b) => (b.bent ? [[b.part.id, b.bent] as const] : []))) };
}

type Bent = SheetPart & { sheetMetal: NonNullable<SheetPart["sheetMetal"]> };
const isBent = (p: JobPiece["parts"][number]): p is Bent => p.shape === "sheet" && !!p.sheetMetal;

/**
 * The forming shop's files: for each bent plate the laser has a file of, one STEP of the same name with the plate folded and its
 * flat beside it. The laser list says which plates are the same and how many there are. bents: each piece's own proven shapes, from
 * its exportsOf, so nothing is folded again here.
 */
export async function formingFiles(pieces: readonly JobPiece[], pack: LaserPack, bents: readonly Bents[]): Promise<{ name: string; step: Uint8Array }[]> {
  const plates = pieces.flatMap((pc, i) => pc.parts.filter(isBent).map((p) => ({ p, shapes: bents[i]!.get(p.id)! })));
  return Promise.all(pack.files.filter((f) => f.profile.marks).map(async (f) => { // only a bent plate has bend lines
    // The laser made its file from the first of the plates that are the same, so that one has the very same profile.
    const own = JSON.stringify(f.profile), { shapes } = plates.find(({ p }) => p.laser === f.part && p.stock === f.stock && JSON.stringify(flatProfile(p.sheetMetal.flat, p.sheetMetal.bendNote)) === own)!;
    const ending = / \S+ x \S+ - \S+ - QTY \S+(?=\.dxf$)/.exec(f.name)![0]; // a long name is cut again: ".step" is a letter longer
    return { name: safeName(f.part, `${ending}.step`), step: new Uint8Array(await formingStep(shapes, f.part).arrayBuffer()) };
  }));
}
