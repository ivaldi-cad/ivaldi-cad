// The exports of one design (HANDOFF 4.5f): STEP (exact solids, for architects
// and other CAD), GLB (the web), STL (3D printing) and the design file itself as JSON.
import { buildDesign, requireFoldedGeometry, safeName, type Design } from "@gerarden-cad/core";
import { initKernel, solids, step } from "@gerarden-cad/brep";
import { glb } from "./glb.ts";
import { stl } from "./stl.ts";

export interface Exports { base: string; step: Uint8Array; glb: Uint8Array; stl: Uint8Array; json: string }

/** A design's name on its papers. A file of it is called safeName(exportName(d), ending). */
export const exportName = (d: Design) => `${d.customer} - ${d.item} ${d.version}`;

export async function exportsOf(input: unknown): Promise<Exports> {
  const { parts, design } = buildDesign(input);
  requireFoldedGeometry(parts);
  await initKernel();
  const s = new Uint8Array(await step(solids(parts)).arrayBuffer());
  return { base: safeName(exportName(design)), step: s, glb: glb(parts, `${design.item} ${design.version}`), stl: stl(parts, `${design.item} ${design.version}`), json: JSON.stringify(design, null, 2) + "\n" };
}
