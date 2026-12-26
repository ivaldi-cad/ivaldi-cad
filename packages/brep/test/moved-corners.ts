// Steps 2.9k and 2.9l: STEP files with a fault. Each is a sound one we write, with one thing changed in its text.
import assert from "node:assert/strict";
import { makeCylinder, type Shape3D } from "replicad";
import { block, stepText, type Bodies } from "./outside-files.ts";

/** The text of a file with some of its numbers changed: what each line of text was, and is. */
export const changed = (text: string, ...swaps: [RegExp | string, string][]) => swaps.reduce((t, [was, is]) => { const now = t.replaceAll(was, is); assert.notEqual(now, t, `${was} is in the file`); return now; }, text);
export const point = (x: number, y: number, z: number) => `CARTESIAN_POINT('',(${[x, y, z].map((v) => (Number.isInteger(v) ? `${v}.` : v)).join(",")}))`;
export const bytesOf = (text: string) => new Uint8Array(Buffer.from(text, "latin1"));
/** 4 x 4 x 2, 32 cu in. */
export const plain = (more: Bodies = []) => stepText([{ shape: block(0, 0, 0, 4, 4, 2) }, ...more]);
/** Its corner at 4, 4, 2 put `by` further along X. */
export const cornerOff = (text: string, by = 0.5) => changed(text, [point(4, 4, 2), point(4 + by, 4, 2)]);
/** The same block drawn in millimetres, the corner 1/2 in, 12.7 mm, off. */
export const cornerOffMm = async () => changed(await stepText([{ shape: block(0, 0, 0, 4, 4, 2) }], "mm"), [/\(101\.6,101\.6,50\.8\)/g, "(114.3,101.6,50.8)"]);
/** Two corners of one side 0.003 out and two 0.003 in: 0.006 from each other, which is how loose the modeller makes them. */
export const bothWays = async () => changed(await plain(), ...[0, 2].flatMap((z): [string, string][] => [[point(4, 4, z), point(4.003, 4, z)], [point(4, 0, z), point(3.997, 0, z)]]));
/** drilled: a block with a 1/2 in hole at 1, 1, 1 high. The end of the seam of the hole, 1/2 in out along the top. */
export const holeSeamOff = async (drilled: Shape3D) => changed(await stepText([{ shape: drilled }]), [point(1.25, 1, 1), point(1.75, 1, 1)]);
/** A round bar 2 in across and 2 long, the end of its seam 1/2 in out along its end. */
export const barSeamOff = async () => changed(await stepText([{ shape: makeCylinder(1, 2) }]), [/\(1\.,[^,()]*,2\.\)/g, "(1.5,0.,2.)"]);
/** The file's first body put in a second time, inside its second one: turned 90 about Z and moved to `at`. One solid is written, and two are placed. */
export function twice(text: string, at: [number, number, number]): string {
  const next = Math.max(...[...text.matchAll(/^#(\d+)/gm)].map((m) => Number(m[1]))) + 1, [first, second] = [...text.matchAll(/SHAPE_DEFINITION_REPRESENTATION\(#\d+,#(\d+)\)/g)].map((m) => m[1]!);
  const origin = new RegExp(`^#${first} = \\w+\\('',\\((#\\d+)`, "m").exec(text)![1];
  const more = [`REPRESENTATION_MAP(${origin},#${first})`, point(...at), "DIRECTION('',(0.,0.,1.))", "DIRECTION('',(0.,1.,0.))", `AXIS2_PLACEMENT_3D('',#${next + 1},#${next + 2},#${next + 3})`, `MAPPED_ITEM('',#${next},#${next + 4})`];
  return changed(text, [new RegExp(`(?<=^#${second} = \\w+\\('',\\()`, "gm"), `#${next + 5},`], [/ENDSEC;\s*END-ISO/g, `${more.map((m, i) => `#${next + i} = ${m};\n`).join("")}ENDSEC;\nEND-ISO`]);
}
/** The same file with its last solid left without a skin: the modeller cannot read that one, and says nothing of it. */
export const lastUnread = (text: string) => changed(text, [/(?<=MANIFOLD_SOLID_BREP\('',)#\d+(?![\s\S]*MANIFOLD_SOLID_BREP)/g, "$$"]);
