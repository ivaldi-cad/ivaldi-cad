// Step 2.8d: the solids a design was modelled with (Extrude, Revolve, and what Hole, Fillet, Chamfer, Shell and Combine made of
// them) as the shop's files take them: each one's exact shape in its place, and its flat outline when the laser can cut it.
// A part bought with its supplier's file goes with them, to stand in the 3D files; nothing is made for it.
import { EPS, SMALLEST } from "@gerarden-cad/core/drawn-common";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { cross, decimal, fraction, fractionWithDecimal, loopArea, narrowest, plateFits, Refusal, segPoints, STOCK, type DrawnStep, type P2, type Seg, type SheetStock, type SolidPart } from "@gerarden-cad/core";
import { boxOf, type extrudeFeatures, replayDrawn, volumeOf, type Built } from "@gerarden-cad/brep";
import { MIN_WEB, profile, thinnestWeb, type Profile } from "./dxf.ts";

export type Shape = Built["shape"];
/** A solid the laser cuts: the sheet it is cut from and its outline. */
export interface Flat { stock: string; label: string; profile: Profile }
/** line: its line on the lists. shapes: one, or each body of a bought part. flat, or why not, and steps, those it was built by and those of each part used up in it: only for a part we make. */
export interface ShopSolid { line: SolidPart; shapes: Shape[]; flat?: Flat; notFlat?: string; steps?: ReturnType<typeof extrudeFeatures>[string] }

/** A solid's name as every 3D file has it: "Modelled / Block". */
export const solidName = (s: ShopSolid) => `${s.line.assembly} / ${s.line.name}`;
/** The ones we make. */
export const modelledOf = (solids: readonly ShopSolid[] = []) => solids.filter((s) => !s.line.bought);

/**
 * The solids of a design whose steps all build. drawn: its list with every size worked out. lines: what the modeller measured
 * and checked (core solidsWith). bought: the bodies of each bought part whose file could be read. initKernel first.
 */
export function shopSolids(drawn: readonly DrawnStep[], lines: readonly SolidPart[], bought: ReadonlyMap<string, Shape[]> = new Map()): ShopSolid[] {
  const made = lines.some((l) => !l.bought) ? replayDrawn(drawn) : undefined, replayed = new Map(made ? Array.from(made) : []);
  return lines.flatMap((line): ShopSolid[] => {
    if (line.bought) { const shapes = bought.get(line.name); return shapes ? [{ line, shapes }] : []; }
    const part = replayed.get(line.name), shape = part?.body, box = line.box;
    // What goes to the shop is what was measured and checked, or nothing goes.
    if (!shape || line.volume === null || !box || Math.abs(volumeOf(shape) - line.volume) > 1e-6 * line.volume || boxOf(shape).some((x, i) => Math.abs(x - box[i]!) > 1e-5)) { // CAD: a share of the volume, and inches
      throw new Refusal(`"${line.name}" did not come out as the solid that was measured and checked, so nothing was made. Nothing was written.`);
    }
    const flat = flatOf(shape, line);
    const steps = [part!, ...(part!.consumed ?? [])].flatMap((p) => p.steps).flatMap((s) => (s.status === "ok" ? [s.feature] : []));
    return [{ line, shapes: [shape], steps, ...(typeof flat === "string" ? { notFlat: flat } : { flat }) }];
  });
}

type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const xyz = (p: { x: number; y: number; z: number }): V3 => [p.x, p.y, p.z];
const SAME = 1e-6; // CAD: inches, and the sine of an angle: far under anything cut
const isSheet = (s: { kind: string }): s is SheetStock => s.kind === "sheet";

/** The laser's file of a solid that is flat, of one thickness and square cut, from a sheet the laser list has; else why not, in words. */
export function flatOf(shape: Shape, { name, material, volume }: Pick<SolidPart, "name" | "material" | "volume">): Flat | string {
  if (material !== "steel") return `it is ${material}, and the laser list has only steel`;
  const faces = shape.faces, flat = faces.filter((f) => f.geomType === "PLANE").map((face) => ({ face, n: xyz(face.normalAt()), c: xyz(face.center) }));
  let best: { t: number; caps: typeof flat } | undefined;
  for (const { n, c } of flat) {
    const [caps, sides] = [flat.filter((f) => Math.abs(dot(f.n, n)) > 1 - SAME), faces.filter((f) => !(f.geomType === "PLANE" && Math.abs(dot(xyz(f.normalAt()), n)) > 1 - SAME))];
    const at = caps.map((f) => dot(f.c, n)), t = dot(c, n) - Math.min(...at);
    if (t < SAME || (best && best.t <= t) || !at.every((h) => Math.abs(h - dot(c, n)) < SAME || Math.abs(h - dot(c, n) + t) < SAME)) continue;
    const square = sides.every((f) => [0.1, 0.5, 0.9].every((u) => [0.1, 0.5, 0.9].every((v) => Math.abs(dot(xyz(f.normalAt(f.pointOnSurface(u, v))), n)) < SAME))); // CAD: where on the face it is asked, as shares of it
    if (square) best = { t, caps };
  }
  // Thicker than its face is wide, it is a bar with a shaped end, not a flat part.
  if (!best || volume === null || best.t ** 3 > volume * (1 + SAME)) return "it is not flat, of one thickness and square cut"; // CAD: a thickness cubed
  const { t, caps } = best, sheet = [...STOCK.values()].filter(isSheet).find((s) => !s.handCut && Math.abs(s.t - t) < 5e-5); // CAD: the same thickness to the four places the list has
  if (!sheet) return `it is ${decimal(t)} in thick, and no sheet on the laser list is`;
  if (/[\\/:*?"<>|]/.test(name)) return "its name has a character a file name cannot hold: give it a name without one";
  // Seen from above, from the front or from the right, as a plate drawn there is.
  const [, big] = caps[0]!.n.reduce(([m, k], x, i) => (Math.abs(x) > m + SAME ? [Math.abs(x), i] : [m, k]), [0, 0]), way = big === 1 ? -1 : 1; // CAD: y is the second axis
  const seen = caps.filter((f) => f.n[big as 0]! * way > 0), [cap] = seen;
  if (!cap || seen.length !== 1) return "its flat face is in more than one piece";
  const across: V3 = big === 0 ? [0, 1, 0] : [1, 0, 0], off = dot(across, cap.n), long = Math.sqrt(1 - off ** 2);
  const u = across.map((x, i) => (x - off * cap.n[i]!) / long) as unknown as V3, v = cross(cap.n, u);
  const flatPoint = (p: { x: number; y: number; z: number }): P2 => [dot(xyz(p), u), dot(xyz(p), v)];
  const wires = [...cap.face.clone().innerWires(), cap.face.clone().outerWire()].reverse().map((w) => loopOf(w.edges, flatPoint));
  if (wires.some((w) => w === undefined)) return "its edge has a curve that is not part of a circle";
  const [outer, ...holes] = wires as Seg[][];
  const area = Math.abs(loopArea(outer!)) - holes.reduce((a, h) => a + Math.abs(loopArea(h)), 0);
  if (Math.abs(area * t - volume) > SAME * volume) return "its outline could not be read";
  const pts = outer!.flatMap((g) => segPoints(g)), x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  const move = (p: P2): P2 => [+(p[0] - x0).toFixed(9), +(p[1] - y0).toFixed(9)]; // CAD: float noise of the kernel
  const moved = (g: Seg): Seg => (g.kind === "line" ? { kind: "line", a: move(g.a), b: move(g.b) } : { ...g, a: move(g.a), b: move(g.b), c: move(g.c) });
  const w = +(Math.max(...pts.map((p) => p[0])) - x0).toFixed(9), h = +(Math.max(...pts.map((p) => p[1])) - y0).toFixed(9); // CAD: as above
  // What a drawn plate is asked (core drawn.ts), in its words: the laser's sheet, and the smallest side, hole and slot.
  try { plateFits("", sheet, w, h, activeRules()); } catch (e) { if (!(e instanceof Refusal)) throw e; return e.message.replace(/^: |\.$/g, ""); }
  // A round hole is a circle to the laser, so it is cut in one go; anything else is its own run of lines and arcs.
  const round = holes.map((l) => { const [a, b] = l; return l.length === 2 && a!.kind === "arc" && b!.kind === "arc" && Math.hypot(a!.c[0] - b!.c[0], a!.c[1] - b!.c[1]) < SAME && Math.abs(Math.abs(loopArea(l)) - Math.PI * radius(a!) ** 2) < SAME ? a! : undefined; });
  const pr = profile({ w, h, r: 0, notches: [], holes: round.flatMap((a) => { if (!a) return []; const [x, y] = move(a.c); return [{ x, y, d: +(2 * radius(a)).toFixed(9) }]; }), // CAD: a diameter, less float noise
    outline: { id: name, source: "a modelled solid", w, h, outer: outer!.map(moved), holes: holes.filter((_, i) => !round[i]).map((l) => l.map(moved)) } });
  for (const [i, { d }] of pr.entities.flatMap((e) => (e.kind === "circle" ? [{ d: 2 * e.r }] : [])).entries()) if (d < SMALLEST - EPS) return `hole ${i + 1} is ${decimal(d)} across, too small to cut; a hole must be at least ${fraction(SMALLEST)}`;
  for (const [i, l] of holes.filter((_, k) => !round[k]).entries()) {
    const across = narrowest(loopArea(l) > 0 ? l.toReversed().map(back) : l); // its air on the right
    if (across < SMALLEST - EPS) return `slot ${i + 1} is ${decimal(across)} across at its narrowest, too small to cut; a slot must be at least ${fraction(SMALLEST)} across`;
  }
  const web = thinnestWeb(pr);
  if (web.off) return `${web.between} is off the part, outside its edge, so the laser would cut it in the air`;
  if (web.web < MIN_WEB - 1e-9) return web.point !== undefined ? `the steel at ${web.between} narrows to nothing` : `the steel between ${web.between} is ${decimal(web.web)} in, under the ${MIN_WEB} in the laser can cut`; // CAD: float noise, as the plates' own test
  return { stock: sheet.id, label: sheet.label, profile: pr };
}

const radius = (g: Extract<Seg, { kind: "arc" }>) => Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]);

/** A line or an arc run the other way. */
const back = (s: Seg): Seg => (s.kind === "line" ? { ...s, a: s.b, b: s.a } : { ...s, a: s.b, b: s.a, ccw: !s.ccw });

/** The edges of one closed wire as lines and arcs, end to end; a whole circle is two halves. Undefined when one is another curve. */
function loopOf(edges: Shape["edges"], at: (p: { x: number; y: number; z: number }) => P2): Seg[] | undefined {
  const segs = edges.flatMap((e): (Seg | undefined)[] => {
    const [a, q, m, b] = [0, 0.25, 0.5, 1].map((k) => at(e.pointAt(k))) as [P2, P2, P2, P2]; // CAD: shares of the edge's length
    if (e.geomType === "LINE") return [{ kind: "line", a, b }];
    if (e.geomType !== "CIRCLE") return [undefined];
    const c = centre(a, q, m), ccw = (q[0] - a[0]) * (m[1] - a[1]) - (q[1] - a[1]) * (m[0] - a[0]) > 0;
    return near(a, b) ? [{ kind: "arc", a, b: m, c, ccw }, { kind: "arc", a: m, b: a, c, ccw }] : [{ kind: "arc", a, b, c, ccw }];
  });
  if (segs.some((s) => !s)) return undefined;
  const left = segs as Seg[], out = [left.shift()!];
  while (left.length) {
    const end = out.at(-1)!.b, i = left.findIndex((s) => near(s.a, end) || near(s.b, end));
    if (i < 0) return undefined;
    const [s] = left.splice(i, 1) as [Seg];
    out.push(near(s.a, end) ? s : back(s));
  }
  return out;
}
const near = (p: P2, q: P2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < SAME;
/** The centre of the circle through three points. */
function centre(a: P2, b: P2, c: P2): P2 {
  const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]], d = 2 * (bx * cy - by * cx), B = bx * bx + by * by, C = cx * cx + cy * cy;
  return [a[0] + (cy * B - by * C) / d, a[1] + (bx * C - cx * B) / d];
}

const FINE = { tolerance: 0.0005, angularTolerance: 0.05 }; // CAD: inches and radians: a 1/2 in hole is a ring of 126 flats
/** All the bodies of a solid as one mesh in inches, for the GLB and the STL. */
export function solidMesh(s: ShopSolid): { positions: number[]; indices: number[] } {
  const positions: number[] = [], indices: number[] = [];
  for (const shape of s.shapes) {
    const { vertices, triangles, faceGroups } = shape.mesh(FINE), from = positions.length / 3; // CAD: three numbers a corner
    // Error row E06: a face the kernel gave no triangles is a hole in the file, so there is no file.
    if (faceGroups.length !== shape.faces.length || faceGroups.some((g) => !g.count)) throw new Refusal(`"${s.line.name}" has a face that came out with no triangles, so its GLB and STL would have a hole in them. Nothing was kept.`);
    for (const x of vertices) positions.push(x);
    for (const i of triangles) indices.push(i + from);
  }
  return { positions, indices };
}

/** The outside sizes of a solid, X x Y x Z, each with its decimal where it is no sixteenth: 11 ga is not 1/8. */
export const solidSizes = ({ box }: Pick<SolidPart, "box">): string[] => (box ? [0, 2, 4].map((i) => fractionWithDecimal(box[i + 1]! - box[i]!)) : []); // CAD: a box is x0 x1 y0 y1 z0 z1
