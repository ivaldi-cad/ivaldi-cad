// True views: the exact solids projected by OCCT's hidden-line removal
// (through replicad), so a part behind another is not drawn, as on the
// shop's Fusion drawings. Only visible sharp edges and outlines are drawn:
// Fusion's sets show no hidden lines and no tangent lines (where a round meets
// a flat), so the smooth-edge set OCCT also offers is left out.
import { GCWithScope, ProjectionCamera, cast, getOC, makeCompound, type Edge, type Shape3D } from "replicad";
import type PDFDocument from "pdfkit";
import { Refusal } from "@gerarden-cad/core";
import { PAGE_H } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;

/**
 * A view is named for the side the eye is on: front -Y, back +Y, left -X, right +X, top above.
 * shortcut: the plan puts the front (Y = 0, a bed's head) at the top of the page; a case piece's plan would want the front at
 * the bottom, so turn it when one gets a plan sheet.
 */
export type ViewDir = "front" | "back" | "left" | "right" | "top";

/** World point (inches, Z up) to view coordinates (u right, v up). */
export function toView(dir: ViewDir, [x, y, z]: readonly [number, number, number]): [number, number] {
  switch (dir) {
    case "front": return [x, z];
    case "back": return [-x, z];
    case "left": return [-y, z];
    case "right": return [y, z];
    case "top": return [-x, -y];
  }
}

/**
 * OCCT's camera for a view, worked out from toView so the two cannot disagree: page right and up are where the world axes
 * go, and the eye is right x up. Not replicad's lookFromPlane: its "left", "right" and "top" look from the far side.
 */
function camera(dir: ViewDir): ProjectionCamera {
  const [x, y, z] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map((axis) => toView(dir, axis));
  const [a, b, c] = [x![0], y![0], z![0]], [d, e, f] = [x![1], y![1], z![1]];
  return new ProjectionCamera([0, 0, 0], [b * f - c * e, c * d - a * f, a * e - b * d], [a, b, c]);
}

/** What is said when a sheet has no room for its views and their sizes, however small they are drawn. */
export class NoScale extends Refusal {}
export const noScale = (what: string) => new NoScale(`${what} not fit a drawing sheet at any standard scale, even 1:${SCALES.at(-1)}.`);

export interface Box2 { u0: number; v0: number; u1: number; v1: number }

/** A world box [x0,x1,y0,y1,z0,z1] seen in a view. */
export function boxInView(dir: ViewDir, b: readonly [number, number, number, number, number, number]): Box2 {
  const us: number[] = [], vs: number[] = [];
  for (const x of [b[0], b[1]]) for (const y of [b[2], b[3]]) for (const z of [b[4], b[5]]) {
    const [u, v] = toView(dir, [x, y, z]); us.push(u); vs.push(v);
  }
  return { u0: Math.min(...us), v0: Math.min(...vs), u1: Math.max(...us), v1: Math.max(...vs) };
}

export interface ViewLines {
  dir: ViewDir;
  /** SVG path data in inches, x = u and y = -v (SVG's y runs down). */
  paths: string[];
  box: Box2;
  /** The whole piece's sizes this view has to give besides its own, each from one end of it to the other (whole.ts). */
  overall?: { axis: "h" | "v"; a: [number, number]; b: [number, number] }[];
}

/** One projected edge as SVG path data: a line exactly, a curve as a fine polyline (chords of 0.02 in at most). */
function edgePath(e: Edge): string {
  const p = (t: number) => { const v = e.pointAt(t); return `${+v.x.toFixed(5)} ${+(-v.y).toFixed(5)}`; };
  if (e.geomType === "LINE") return `M ${p(0)} L ${p(1)}`;
  const n = Math.max(8, Math.ceil(e.length / 0.02));
  return `M ${p(0)}` + Array.from({ length: n }, (_, i) => ` L ${p((i + 1) / n)}`).join("");
}

/** The visible edges of these solids seen from one side, hidden lines removed across all of them. */
export function project(shapes: Shape3D[], dir: ViewDir): ViewLines {
  const oc = getOC();
  const r = GCWithScope();
  // makeCompound takes ownership of (and later frees) what it is given: hand it copies.
  const all = makeCompound(shapes.map((x) => x.clone()));
  const algo = r(new oc.HLRBRep_Algo());
  algo.Add(all.wrapped, 0);
  const eye = camera(dir);
  algo.Projector(r(new oc.HLRAlgo_Projector(eye.wrapped)));
  algo.Update();
  algo.Hide();
  const out = r(new oc.HLRBRep_HLRToShape(algo));
  const edges = [out.VCompound(), out.OutLineVCompound()].flatMap((c) => (c.IsNull() ? [] : (cast(c) as unknown as { edges: Edge[] }).edges));
  const paths = edges.map(edgePath);
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const e of edges) {
    const n = e.geomType === "LINE" ? 1 : 16;
    for (let i = 0; i <= n; i++) {
      const v = e.pointAt(i / n);
      u0 = Math.min(u0, v.x); u1 = Math.max(u1, v.x); v0 = Math.min(v0, v.y); v1 = Math.max(v1, v.y);
    }
  }
  for (const e of edges) e.delete();
  eye.delete(); all.delete();
  return { dir, paths, box: { u0, v0, u1, v1 } };
}

/** Line weights of the Fusion drawings, read from their PDF (points). */
export const WEIGHT = { object: 1.44, thin: 0.72 };

/** Where a view sits on the sheet: PDF point (x, y from the bottom) of view (0, 0), and points per inch. */
export interface Placed { x: number; y: number; s: number }

export const at = (p: Placed, u: number, v: number): [number, number] => [p.x + p.s * u, p.y + p.s * v];

export function drawView(doc: Doc, view: ViewLines, p: Placed): void {
  doc.save().translate(p.x, PAGE_H - p.y).scale(p.s).lineWidth(WEIGHT.object / p.s)
    .strokeColor("#000000").lineCap("butt").lineJoin("miter");
  for (const d of view.paths) doc.path(d).stroke();
  doc.restore();
}

/**
 * Standard drawing scales, largest first: points per inch for 1:n. 1:64 (3/16 in to the foot) takes every template at its
 * tallest, a 24 ft stick (step 2.44c), and is the last: any smaller, the two sides of a 2 in tube run into one line.
 */
export const SCALES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64]; // CAD: standard scales, not shop sizes; 1:5 is Client D's console (r7)
export const ptPerInch = (n: number) => 72 / n;
