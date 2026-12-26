// Step 2.9g, E21: what stands on a face of a solid is really on it. Core works out where the face is from the sizes (sketch-face.ts,
// "on"); only the modeller knows whether the face is still there and what is left of it. So a step is made only if its face and the
// two sides it is measured from are found by name, none of them loose, right where core worked them out, and it lies on what is left.
import { cross, decimal, planeFrame, profileOf, type DrawnSketch, type Held, type Seg, type Vec3 } from "@gerarden-cad/core";
import { basicFaceExtrusion, makeVertex, measureDistanceBetween, Vector, type Face, type Shape3D } from "replicad";
import type { BuiltSolid, Skin } from "./faces.ts";
import { runFeatures, type Region } from "./features.ts";
import { interference } from "./measure.ts";

type Named = Skin & { own: number[]; body: BuiltSolid["body"] };
export const SAME = 1e-5; // CAD: inches, as faces.ts takes one surface for another
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const by = (a: Vec3, k: number) => a.map((v) => v * k) as unknown as Vec3;

export const lostWords = (d: Held, role: string, name: string, why: string) => `"${d.name}" has lost ${role}, ${name}: ${why}. Put it on a face again.`;

/** What is left of a face, and the way it looks, out of the solid. */
export interface Footing { pieces: Face[]; looks: Vec3 }

/**
 * What is left of the face d stands on, or in words what it lost. of: the skin of the solid that has a face of that name.
 */
export function footing(d: Held, of: (face: string) => Named): Footing | string {
  const on = d.on!, { x, y } = planeFrame(d.plane, d.at, 0), looks = by(cross(x, y), d.toward === true ? 1 : -1);
  const left = (name: string, way: Vec3, out: number): Face[] | string => {
    const { faces, own, body } = of(name), all = faces.flatMap((f, i) => (f.name === name || f.name.startsWith(`${name} beside `) || f.name.startsWith(`${name} #`) ? [i] : []));
    if (!all.length) return "nothing is left of it";
    const sure = all.filter((i) => !faces[i]!.loose);
    if (!sure.length) return "nothing says for certain which face that is now";
    if (!sure.every((i) => { const f = faces[i]!; return f.kind === "flat" && dot(f.normal, way) > 1 - 1e-9 && Math.abs(dot(f.at, way) - out) <= SAME; })) return "it is not where the sizes put it"; // CAD: level but for rounding
    return body!.faces.filter((_, i) => sure.includes(own[i]!));
  };
  for (const [word, way] of [["left", by(x, -1)], ["right", x], ["bottom", by(y, -1)], ["top", y]] as const) {
    const side = on[word], found = side && left(side.from, way, dot(d.at, way) + side.in);
    if (typeof found === "string") return lostWords(d, `the ${word} side it is measured from`, side!.from, found);
  }
  const pieces = left(on.face, looks, dot(d.at, looks));
  return typeof pieces === "string" ? lostWords(d, "the face it stands on", on.face, pieces) : { pieces, looks };
}

/** A sketch's closed outline as the modeller takes it, and where its lower-left corner is in the room. Round holes are kept apart from cut-out loops. */
export function regionOf(sk: DrawnSketch): { region: Region; origin: Vec3; shift: [number, number] } {
  const { outline, holes, shift } = profileOf(sk), { x, y } = planeFrame(sk.plane, sk.at, 0), loop = (l: readonly Seg[]) => ({ loop: l });
  return { shift, origin: [0, 1, 2].map((k) => sk.at[k]! + shift[0] * x[k]! + shift[1] * y[k]!) as unknown as Vec3,
    region: { outer: loop(outline.outer), holes: [...outline.holes.map(loop), ...holes.map((h) => ({ circle: { x: h.x, y: h.y, r: h.d / 2 } }))] } }; // CAD: a radius is half a diameter
}
const SKIM = 0.01; // CAD: inches out from the face, under the thinnest sheet
/** A sketch's own outline as a thin slab on the face, on the side the face looks at. */
export function slabOn(sk: DrawnSketch, looks: Vec3): Shape3D {
  const { region, origin } = regionOf(sk), { x, y } = planeFrame(sk.plane, sk.at, 0), normal = cross(x, y), under = dot(normal, looks) < 0 ? SKIM : 0;
  return runFeatures([{ op: "extrude", mode: "new", plane: { origin: origin.map((v, k) => v - under * normal[k]!) as unknown as Vec3, x, normal }, region, depth: SKIM }]);
}
/** Whether some of a shape that stands on the face is over what is left of it. Touching its edge is not. */
export const isOver = (shape: Shape3D, { pieces, looks }: Footing): boolean =>
  pieces.some((face) => interference(basicFaceExtrusion(face, new Vector([...by(looks, SKIM)] as [number, number, number])), shape).volume > 0);

/** Why a drilled circle has no footing: the first whose middle is not on what is left of the face. open: how far it is open already round that middle, from an earlier hole down the same line. */
export function holesOff(d: DrawnSketch, feet: Footing, circles: readonly { id: string; x: number; y: number }[], open: (at: Vec3) => number): string | undefined {
  const { x, y } = planeFrame(d.plane, d.at, 0);
  const off = circles.find((c) => {
    const at = [0, 1, 2].map((k) => d.at[k]! + c.x * x[k]! + c.y * y[k]!) as unknown as Vec3, point = makeVertex([...at]);
    return !feet.pieces.some((face) => measureDistanceBetween(point, face) <= SAME + open(at));
  });
  return off && lostWords(d, "the face it stands on", d.on!.face, `circle ${off.id}, at ${decimal(off.x)}, ${decimal(off.y)} in the sketch, is not on what is left of it`);
}
