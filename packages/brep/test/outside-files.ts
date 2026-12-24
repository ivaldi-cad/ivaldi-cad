// Step 2.4a: the files from outside the tests open, all written here by our own exporter. Nothing of a supplier is in this
// public repo. The broken ones are the good ones with one thing done to their text.
import { cast, exportSTEP, getOC, type Shape3D } from "replicad";
import { runFeatures, stepOfBodies, type Feature, type PlaneSpec } from "../src/index.ts";

export const UP: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] };
/** A plane that stands up, seen from the front: its up is the world's. */
const front = (origin: [number, number, number]): PlaneSpec => ({ origin, x: [1, 0, 0], normal: [0, -1, 0] });
export const block = (x: number, y: number, z: number, w: number, d: number, h: number): Shape3D =>
  runFeatures([{ op: "extrude", plane: { ...UP, origin: [x, y, z] }, region: { outer: { rect: [0, 0, w, d] } }, depth: h, mode: "new" }]);
const turned = (origin: [number, number, number], region: Extract<Feature, { op: "revolve" }>["region"], mode: "new" | "join" = "new"): Feature =>
  ({ op: "revolve", plane: front(origin), region, axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, mode });

/** The four parts of error row E04, each with its volume by formula and its outside size. */
export const roundParts = (): { name: string; shape: Shape3D; volume: number; size: [number, number, number] }[] => {
  const r = 0.25, [a, b, c] = [2 - 2 * r, 2 - 2 * r, 1 - 2 * r];
  return [
    { name: "Block with a half ball", volume: 4 + 2 / 3 * Math.PI, size: [2, 2, 2], shape: runFeatures([
      { op: "extrude", plane: UP, region: { outer: { rect: [0, 0, 2, 2] } }, depth: 1, mode: "new" },
      turned([1, 1, 1], { outer: { loop: [{ kind: "line", a: [0, 0], b: [1, 0] }, { kind: "arc", a: [1, 0], b: [0, 1], c: [0, 0], ccw: true }, { kind: "line", a: [0, 1], b: [0, 0] }] } }, "join")]) },
    { name: "Ring", volume: 2 * Math.PI ** 2 * 1.5 * 0.25 ** 2, size: [3.5, 3.5, 0.5], shape: runFeatures([turned([0, 0, 0], { outer: { circle: { x: 1.5, y: 0, r: 0.25 } } })]) },
    { name: "Cone", volume: Math.PI / 3 * 1 * 2, size: [2, 2, 2], shape: runFeatures([turned([0, 0, 0], { outer: { polygon: [[0, 0], [1, 0], [0, 2]] } })]) },
    { name: "Rounded block", volume: a! * b! * c! + 2 * r * (a! * b! + b! * c! + c! * a!) + Math.PI * r * r * (a! + b! + c!) + 4 / 3 * Math.PI * r ** 3, size: [2, 2, 1], shape: runFeatures([
      { op: "extrude", plane: UP, region: { outer: { rect: [0, 0, 2, 2] } }, depth: 1, mode: "new" }, { op: "fillet", r, edges: "all" }]) },
  ];
};

const bytes = (text: string) => new Uint8Array(Buffer.from(text, "latin1"));
export type Bodies = readonly { name?: string; shape: Shape3D }[];
/** STEP text in inches, as Ivaldi writes it, or in millimetres, as most suppliers do. */
export const stepText = async (bodies: Bodies, unit: "in" | "mm" = "in"): Promise<string> => {
  const named = bodies.map((b, i) => ({ name: b.name ?? `Body ${i + 1}`, shape: b.shape }));
  return (unit === "in" ? stepOfBodies(named) : exportSTEP(named, { unit: "mm", modelUnit: "inch" })).text();
};
export const stepBytes = async (bodies: Bodies, unit?: "in" | "mm") => bytes(await stepText(bodies, unit));

/** A block whose skin has one face missing: still called a solid, or only a loose surface. */
export function open(shape: Shape3D, as: "solid" | "surface"): Shape3D {
  const oc = getOC(), sew = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
  for (const f of shape.faces.slice(1)) sew.Add(f.wrapped);
  sew.Perform();
  const shell = oc.TopoDS.Shell(sew.SewedShape());
  return cast(as === "surface" ? shell : new oc.BRepBuilderAPI_MakeSolid(shell).Solid()) as Shape3D;
}
/** The same STEP with no unit named for its solids. */
export const noUnit = (text: string) => text.replace(/GLOBAL_UNIT_ASSIGNED_CONTEXT\s*\(\([^)]*\)\)/g, "");
/** Two STEP files as one that is drawn in both their units: the second's records are numbered on from the first's. */
export function together(a: string, b: string): string {
  const data = (t: string) => t.slice(t.indexOf("DATA;") + 5, t.lastIndexOf("ENDSEC;")), on = Math.max(...[...a.matchAll(/^#(\d+)/gm)].map((m) => Number(m[1])));
  return a.replace(/ENDSEC;\s*END-ISO/, () => `${data(b).replace(/#(\d+)/g, (_, n) => `#${Number(n) + on}`)}ENDSEC;\nEND-ISO`);
}
/** The same numbers every run, so a file that fails can be made again. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
export function swapLetters(text: string, howMany: number, random: () => number): string {
  const t = [...text];
  for (let i = 0; i < howMany; i++) t[Math.floor(random() * t.length)] = String.fromCharCode(33 + Math.floor(random() * 94));
  return t.join("");
}
