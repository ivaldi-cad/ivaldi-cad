// Step 2.18, row E15: the same design gives a different answer the next time. A slotted plate outline held by 15 locks (a
// rectangle 8 x 4 with a 4 x 1 slot), then a design of that plate, a bar, a block joined to a pad and its upright edges
// rounded. Ten times in a fresh start of the program, ten times here with the locks listed in another order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { buildDesign, cutList, SCHEMA, sketchTools as T, type Design, type DrawnSketch } from "@gerarden-cad/core";
import { cutListCSV, laserPack } from "@gerarden-cad/shop";
import { solveSketch } from "@gerarden-cad/solver";
import { solidsOf } from "../src/solids.ts";

const slotted = () => {
  let s = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch;
  s = T.slot(s, [2, 2], [6, 2], 1).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l2", value: 4 }, { fixed: "p5" }, { fixed: "p6" }, { size: "a1", value: 0.5 }]) s = T.addLock(s, k).sketch;
  return s;
};
const box = (name: string, x: number) => T.rectangle(T.newSketch(name, "top", [x, 0, 0]), [0, 0], [4, 3]).sketch;
const designOf = (outline: DrawnSketch) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Same", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
  outline, { kind: "plate", name: "Top", stock: "sheet 11ga", sketch: "Outline" },
  { kind: "member", name: "Bar", stock: "tube 2x2 11ga", from: [12, 1, 0], to: [12, 1, 16] },
  box("A", 20), box("B", 23),
  { kind: "extrude", name: "Block", sketch: "A", distance: 2 }, { kind: "extrude", name: "Pad", sketch: "B", distance: 2 },
  { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" },
  { kind: "fillet", name: "Rounded", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 },
] }) as unknown as Design;

/** The sketch solved, then the design built from the solved points: what must be the same every time. */
async function answer(start: DrawnSketch, deps: { solveSketch: typeof solveSketch; solidsOf: typeof solidsOf; buildDesign: typeof buildDesign; cutList: typeof cutList; cutListCSV: typeof cutListCSV; laserPack: typeof laserPack }, make: typeof designOf) {
  const solved = await deps.solveSketch(start);
  const design = make(solved.sketch!);
  const solids = (await deps.solidsOf({ design })).solids.map((x) => [x.name, x.volume] as const);
  const { parts } = deps.buildDesign(design);
  return { status: solved.status, points: solved.sketch!.points, solids, dxf: deps.laserPack([{ design, parts }]).files.map((f) => [f.name, f.text]), cut: deps.cutListCSV(deps.cutList(parts)) };
}
/** The same points moved a little from where they belong, so there is something to solve; the fixed ones stay. */
const off = (s: DrawnSketch) => ({ ...s, points: Object.fromEntries(Object.entries(s.points).map(([id, [x, y]], i) => [id, ["p1", "p5", "p6"].includes(id) ? [x, y] : [x + 0.03 * Math.sin(i), y + 0.04 * Math.cos(i)]])) }) as DrawnSketch;
const listedAnew = (s: DrawnSketch, turn: number) => { const l = Object.entries(s.locks!).reverse(); return { ...s, locks: Object.fromEntries([...l.slice(turn), ...l.slice(0, turn)]) }; };

test("E15: a slotted plate outline of 15 locks, not the row's 12 (with any one of the 15 taken out it is partly free), and a design of plate, bar, joined block and rounded edges give the same points, volumes, laser DXF and cut list 20 times, half in a fresh start and half with the locks in another order", async () => {
  const start = off(slotted());
  const fresh = `
    const at = (p) => import(p);
    const [core, shop, solver, server] = await Promise.all([at("@gerarden-cad/core"), at("@gerarden-cad/shop"), at("@gerarden-cad/solver"), at(${JSON.stringify(new URL("../src/solids.ts", import.meta.url).href)})]);
    const T = core.sketchTools, SCHEMA = core.SCHEMA;
    const box = ${box};
    const make = ${designOf};
    const answer = ${answer};
    let text = "";
    for await (const chunk of process.stdin) text += chunk;
    console.log(JSON.stringify(await answer(JSON.parse(text), { ...core, ...shop, ...solver, ...server }, make)));
  `;
  const runs: Awaited<ReturnType<typeof answer>>[] = [];
  for (let i = 0; i < 10; i++) {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", fresh], { input: JSON.stringify(start), encoding: "utf8", cwd: import.meta.dirname });
    assert.equal(r.status, 0, r.stderr);
    runs.push(JSON.parse(r.stdout.trim().split("\n").at(-1)!));
  }
  for (let i = 0; i < 10; i++) runs.push(await answer(listedAnew(start, i), { solveSketch, solidsOf, buildDesign, cutList, cutListCSV, laserPack }, designOf));

  const first = runs[0]!, want = slotted().points;
  assert.equal(first.status, "solved");
  for (const [id, p] of Object.entries(want)) for (let k = 0; k < 2; k++) assert.ok(Math.abs(first.points[id]![k]! - p[k]!) < 1e-6, `${id} solves back to where it belongs`);
  // Union of 4 x 3 x 2 and the same moved 3 in: 7 x 3 x 2 = 42, less the four rounded upright corners, (1 - pi/4) r^2 each.
  assert.equal(first.solids.length, 1);
  assert.ok(Math.abs(first.solids[0]![1] - (42 - 4 * (1 - Math.PI / 4) * 0.0625 * 2)) < 1e-4, `${first.solids[0]![1]}`);
  assert.equal(first.dxf.length, 1);
  for (const [i, r] of runs.entries()) {
    assert.equal(r.status, "solved", `run ${i + 1}`);
    for (const [id, p] of Object.entries(first.points)) for (let k = 0; k < 2; k++) assert.ok(Math.abs(r.points[id]![k]! - p[k]!) <= 1e-6, `run ${i + 1}: point ${id} moved`);
    assert.equal(r.solids.length, first.solids.length, `run ${i + 1}`);
    for (const [j, [name, volume]] of r.solids.entries()) assert.ok(name === first.solids[j]![0] && Math.abs(volume - first.solids[j]![1]) <= 1e-6 * first.solids[j]![1], `run ${i + 1}: ${name} ${volume}`);
    assert.deepEqual([r.dxf, r.cut], [first.dxf, first.cut], `run ${i + 1}: the same DXF and cut list`);
  }
});
