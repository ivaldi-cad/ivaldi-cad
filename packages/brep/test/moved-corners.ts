// Steps 2.9k and 2.9l: STEP files whose corners do not meet their faces. Each is a sound one we write, with one place moved in its text.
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
