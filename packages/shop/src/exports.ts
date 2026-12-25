// The exports of one design (HANDOFF 4.5f): STEP (exact solids, for architects
// and other CAD), GLB (the web), STL (3D printing) and the design file itself as JSON.
import { buildDesign, requireFoldedGeometry, safeName, type Design } from "@gerarden-cad/core";
import { initKernel, solids, step, stepOfBodies } from "@gerarden-cad/brep";
import { glb } from "./glb.ts";
import { stl } from "./stl.ts";
import { solidName, type ShopSolid } from "./solids.ts";

export interface Exports { base: string; step: Uint8Array; glb: Uint8Array; stl: Uint8Array; json: string }

/** A design's name on its papers. A file of it is called safeName(exportName(d), ending). */
export const exportName = (d: Design) => `${d.customer} - ${d.item} ${d.version}`;

/** modelled: the design's solids and bought parts, each in its place beside the plates and members (step 2.8d). */
export async function exportsOf(input: unknown, modelled: readonly ShopSolid[] = []): Promise<Exports> {
  const { parts, design } = buildDesign(input);
  requireFoldedGeometry(parts);
  await initKernel();
  const built = solids(parts);
  const file = modelled.length ? stepOfBodies([
    ...built.map((b) => ({ name: `${b.part.assembly} / ${b.part.name}`, shape: b.shape })),
    ...modelled.flatMap((m) => m.shapes.map((shape, i) => ({ name: `${solidName(m)}${m.shapes.length > 1 ? ` (${i + 1} of ${m.shapes.length})` : ""}`, shape }))),
  ]) : step(built);
  const s = new Uint8Array(await file.arrayBuffer());
  return { base: safeName(exportName(design)), step: s, glb: glb(parts, `${design.item} ${design.version}`, modelled), stl: stl(parts, `${design.item} ${design.version}`, modelled), json: JSON.stringify(design, null, 2) + "\n" };
}
