// Row E11 of the error list, the two pieces platform-bed-lines.test.ts does not try: the flat sheet of a drawn plate, which
// draws its lines itself, and a round bar in the projection every set's views go through.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCylinder } from "replicad";
import { initKernel } from "@gerarden-cad/brep";
import { plateSheet } from "../src/plates.ts";
import { project, type ViewDir } from "../src/views.ts";

type P2 = [number, number];
/** A drawn path as its straight pieces (Z goes back to the start). */
const pieces = (d: string): [P2, P2][] => {
  const p = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((q): P2 => [+q[1]!, -+q[2]!]);
  if (d.trimEnd().endsWith("Z")) p.push(p[0]!);
  return p.slice(1).map((b, i) => [p[i]!, b]);
};
const length = ([a, b]: [P2, P2]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const total = (ps: [P2, P2][]) => ps.reduce((t, p) => t + length(p), 0);

test("Part of E11: the sheet of a 4 x 4 drawn plate with a 1 in hole has its four 4 in edges and one circle, and nothing else (a plate drawn flat: nothing behind it)", () => {
  const sheet = plateSheet([{ kind: "plate", name: "Pad", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 4, h: 4, holes: [{ x: 2, y: 2, d: 1 }] } as never]);
  assert.equal(sheet.views.length, 1);
  const paths = sheet.views[0]!.lines.paths;
  assert.equal(paths.length, 2, "the edge and the hole");
  const sides = (ps: [P2, P2][]) => ps.map((p) => p.map((q) => q.join()).sort().join(" to ")).sort();
  assert.deepEqual(sides(pieces(paths[0]!)), sides([[[0, 0], [4, 0]], [[4, 0], [4, 4]], [[4, 4], [0, 4]], [[0, 4], [0, 0]]]), "the four edges, each once");
  const hole = pieces(paths[1]!);
  assert.ok(hole.every(([a, b]) => [a, b].every(([x, y]) => Math.abs(Math.hypot(x - 2, y - 2) - 0.5) < 0.001)), "one circle 1 in across in the middle");
  assert.ok(Math.abs(total(hole) - Math.PI) < 0.001, `all of it, once: ${total(hole)}`);
  const turns = hole.map(([[x, y]]) => Math.atan2(y - 2, x - 2)).sort((a, b) => a - b);
  assert.ok(turns.every((t, i) => (i ? t - turns[i - 1]! : t + 2 * Math.PI - turns.at(-1)!) < 0.1), "all the way round");
});

test("Part of E11: a 1 in round bar 10 long seen from the side or from above is a rectangle 1 in high with no line outside it (the projection every set uses; no sheet draws a round bar today)", async () => {
  await initKernel();
  const bar = makeCylinder(0.5, 10, [0, 0, 0], [1, 0, 0]);
  for (const dir of ["front", "above"] as ViewDir[]) {
    const lines = project([bar], dir).paths.flatMap(pieces), u0 = dir === "front" ? 0 : -10;
    // Each side on its own, so one drawn twice never stands in for one left out.
    const sides: ((p: P2) => boolean)[] = [([x, y]) => Math.abs(y - 0.5) < 0.001 && x > u0 - 0.001 && x < u0 + 10.001, ([x, y]) => Math.abs(y + 0.5) < 0.001 && x > u0 - 0.001 && x < u0 + 10.001,
      ([x, y]) => Math.abs(x - u0) < 0.001 && Math.abs(y) < 0.501, ([x, y]) => Math.abs(x - u0 - 10) < 0.001 && Math.abs(y) < 0.501];
    const on = sides.map((side) => lines.filter(([a, b]) => side(a) && side(b)));
    assert.equal(on.flat().length, lines.length, `${dir}: a line off the rectangle`);
    assert.deepEqual(on.map((s) => +total(s).toFixed(3)), [10, 10, 1, 1], `${dir}: two 10 in sides and two 1 in ends`);
  }
  bar.delete();
});
