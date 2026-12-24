// Step 2.36: a bolt beside a solid is a round bar, and a flange that runs part of an edge has the shape the flat and the 3D view
// give it. Numbers worked by hand: a 1/4 in bolt through a 2 in block is pi / 32 = 0.09817 cu in (its box would be 0.125).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { bendRow, foldedBox, foldedSteel, intentOf, loadBendTable, SCHEMA, sheetGeom, sketchTools as T, solidId, solidPart, type Design, type Flange, type ItemPart, type Vec3 } from "@gerarden-cad/core";
import bends from "../../core/src/bends.json" with { type: "json" };
import { runChecks, type Check } from "@gerarden-cad/geom";
import * as brep from "@gerarden-cad/brep";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-real-shapes-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { checkSolids, unsound } = await import("../src/solid-checks.ts");
const { solidsOf } = await import("../src/solids.ts");
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("@gerarden-cad/mcp");
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
before(async () => {
  await brep.initKernel();
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ internal: false }).connect(a);
  await client.connect(b);
});
after(async () => { await client.close(); fs.rmSync(data, { recursive: true, force: true }); });

const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Real shapes", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
const OVERLAP = "No two parts overlap";

// ---- bolts

/** An item with a bolt standing up through the z axis at 1, 1: head under z = 0, shank from 0 to 2.25, nut on top of a 2 in block. */
const axes: Record<"x" | "z", (across: number, along: [number, number]) => [number, number, number, number, number, number]> = {
  z: (w, [a, b]) => [1 - w / 2, 1 + w / 2, 1 - w / 2, 1 + w / 2, a, b],
  x: (w, [a, b]) => [a, b, 1 - w / 2, 1 + w / 2, 1 - w / 2, 1 + w / 2],
};
const bolt = (way: "x" | "z" = "z"): ItemPart => ({
  id: "bolt-1", shape: "item", role: "bolt", assembly: "Hardware", name: "1/4 Bolt", stock: "bolt 1/4-20x3/4 + lock washer", finish: "raw", process: "bought", orderedBy: "Kyle or Tone", where: "", qty: 1,
  bodies: [{ name: "shank", what: "bolt", box: axes[way](0.25, [0, 2.25]) }, { name: "head", what: "bolt head", box: axes[way](0.5, [-0.2, 0]) }, { name: "nut", what: "nut", box: axes[way](0.5, [2, 2.25]) }],
});
/** A 2 in cube, with a hole d across along z or x where the bolt goes, or none. */
function through(d: number, way: "x" | "z" = "z") {
  const plane = way === "z" ? { origin: [0, 0, 0] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 } : { origin: [0, 0, 0] as Vec3, x: [0, 1, 0] as Vec3, normal: [1, 0, 0] as Vec3 };
  const shape = brep.runFeatures([{ op: "extrude", plane, region: { outer: { rect: [0, 0, 2, 2] }, ...(d ? { holes: [{ circle: { x: 1, y: 1, r: d / 2 } }] } : {}) }, depth: 2, mode: "new" }]);
  return { name: "Block", key: `block ${way} ${d}`, shape };
}
function meets(d: number, way: "x" | "z" = "z") {
  const block = through(d, way), check = checkSolids([block], [bolt(way)]).get("Block")!;
  const listed = [solidPart("Block", "steel", { name: "Block", volume: brep.volumeOf(block.shape), box: brep.boxOf(block.shape), check })];
  return { check, row: runChecks([bolt(way)], intentOf(design([])), listed).find((c) => c.name === OVERLAP)! };
}

test("a 1/4 in bolt in a 5/16 in hole through a 2 in block is no clash, standing or lying", () => {
  for (const way of ["z", "x"] as const) {
    const { check, row } = meets(0.3125, way);
    assert.equal(check.why, undefined, way);
    assert.deepEqual(check.meets.map((m) => [m.b, m.volume, m.depth]), [["bolt-1", 0, 0]], way); // the head and the nut sit on it
    assert.equal(row.state, "PASS", `${way}: ${row.parts?.join()}`);
  }
});

test("the same bolt with no hole is a clash that names both, and shares a round bar's 0.09817 cu in", () => {
  for (const way of ["z", "x"] as const) {
    const { check, row } = meets(0, way);
    assert.ok(Math.abs(check.meets[0]!.volume - Math.PI / 32) < 1e-5, `${way}: ${check.meets[0]!.volume}`);
    assert.equal(row.state, "FAIL");
    assert.match(row.parts!.join(), /(Block x 1\/4 Bolt|1\/4 Bolt x Block).*0\.09817 in3/);
  }
});

test("in a 1/4 in hole the bolt is a line to line fit, which touches and is no clash; 0.24 in is 0.005 in a side too small, which is one", () => {
  const exact = meets(0.25);
  assert.deepEqual([exact.check.why, exact.row.state], [undefined, "PASS"]);
  assert.ok(exact.check.meets[0]!.depth <= 0.002, `${exact.check.meets[0]!.depth}`);
  const small = meets(0.24), m = small.check.meets[0]!;
  assert.equal(small.row.state, "FAIL");
  assert.ok(Math.abs(m.volume - Math.PI / 2 * (0.25 ** 2 - 0.24 ** 2)) < 1e-5, `${m.volume}`); // the ring, 2 in long
  assert.ok(Math.abs(m.depth - 0.005) < 2e-4, `${m.depth}`);
});

test("a body with no two sides alike is not taken for round: it stays its box, never smaller than the part", () => {
  const flat: ItemPart = { ...bolt(), bodies: [{ name: "odd", what: "bolt", box: [0.875, 1.125, 0.9, 1.1, 0, 2] }] };
  const check = checkSolids([through(0.3125)], [flat]).get("Block")!;
  assert.ok(check.meets[0]!.volume > 0, "its corners are in the block");
});

// ---- the standing hutch's tie bolts: a whole design, so the screen, the command and the connector

const HUTCH = { W: 92, D: 23, H: 48, standing: true, side_panels: "wood", back: "closed", dividers: false, shelves: [16.5598, 31.0598],
  bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })) };
/** A sketched and sized rectangle, w x d, its low corner at `at`; hole: a circle that wide in its middle. */
function sized(name: string, at: [number, number, number], w: number, d: number, hole = 0) {
  let { sketch } = T.rectangle(T.newSketch(`${name} end`, "top", at), [0, 0], [w, d]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: d } });
  if (hole) {
    ({ sketch } = T.circle(sketch, [w / 2, d / 2], [(w + hole) / 2, d / 2]));
    Object.assign(sketch.locks ??= {}, { k8: { fixed: "p5" }, k9: { size: "o1", value: hole } });
  }
  return sketch;
}
const extruded = (name: string, sketch: { name: string }, distance: number) => [sketch, { kind: "extrude", name, sketch: sketch.name, distance, way: "toward" }];
/** The piece of the base's 1-1/2 top under the front left leg, x 0..4 and y 0..4, with a hole over the tie bolt at 2, 2 or none. */
const baseTop = (d: number) => extruded("Base top", sized("Base top", [0, 0, -1.5], 4, 4, d), 1.5);
/** The same rows on screen, by command and through the connector; the answer to the overlap row. */
async function everywhere(d: Design) {
  const { checks, solids } = await solidsOf({ design: d });
  const f = path.join(data, "d.json");
  fs.writeFileSync(f, JSON.stringify(d));
  const cli = await run(["check", f]);
  const via = (await client.callTool({ name: "ivaldi_check", arguments: { design: f } })) as unknown as { content: { text: string }[]; structuredContent: Record<string, unknown> };
  assert.equal(via.content[0]!.text, cli.text);
  assert.deepEqual(via.structuredContent, JSON.parse(JSON.stringify(cli.json)));
  assert.deepEqual((cli.json as { checks: Check[] }).checks, checks);
  return { row: checks!.find((c) => c.name === OVERLAP)!, solids };
}

test("a standing hutch's 5/16 tie bolt fits the 3/8 hole in a modelled base top, and clashes with one that has no hole", async () => {
  const hutch = { template: "case.console@1", params: HUTCH };
  const fits = await everywhere(design(baseTop(0.375), hutch));
  assert.equal(fits.solids[0]!.notChecked, undefined);
  assert.doesNotMatch(fits.row.parts?.join() ?? "", /Base top/, "nothing runs into the base top");
  const solid = await everywhere(design(baseTop(0), hutch));
  assert.equal(solid.row.state, "FAIL");
  assert.match(solid.row.parts!.join(), /bolt.*Base top|Base top.*bolt/);
});

// ---- flanges that run part of an edge

const PLATE = { kind: "plate", name: "Base", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 };
/** On a 12 in edge, a flange that runs from 2 to 3 in along it. */
const LIP = { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up", from: 2, to: 9 };
const block = (x0: number, x1: number, y0: number, y1: number) => extruded("Stop", sized("Stop", [x0, y0, 0.5], x1 - x0, y1 - y0), 1);
const beside = (...stop: [number, number, number, number]) => everywhere(design([PLATE, LIP, ...block(...stop)]));

test("a block 0.5 in into a flange that runs from 2 to 3 in along an edge is a clash", async () => {
  const { row, solids } = await beside(1.5, 2.5, -0.5, 0.5);
  assert.equal(solids.find((s) => s.name === "Stop")!.notChecked, undefined);
  assert.equal(row.state, "FAIL");
  assert.match(row.parts!.join(), /they share 0\.02990 in3/); // 0.5 along the lip x 0.0598 thick x 1 high
});

test("the same block clear of the flange passes, and so does one beside the part of the edge that has none", async () => {
  for (const stop of [[1.5, 2.5, -1, 0], [5, 6, -0.5, 0.5]] as [number, number, number, number][]) {
    const { row, solids } = await beside(...stop);
    assert.equal(solids.find((s) => s.name === "Stop")!.notChecked, undefined, `${stop}`);
    assert.equal(row.state, "PASS", `${stop}: ${row.parts?.join()}`);
  }
});

test("the check's folded shape is the 3D view's: one sound solid with its box and its steel, however the flanges stop", () => {
  const row = bendRow(loadBendTable(bends), "steel", 0.0598);
  const F = (edge: Flange["edge"], more: Partial<Flange> = {}): Flange => ({ edge, height: 2, angle: 90, way: "up", ...more });
  const cases: [string, Flange[]][] = [
    ["from 2 to 3", [F("bottom", { from: 2, to: 9 })]],
    ["stops at one end only, down", [F("left", { from: 1.5, way: "down" })]],
    ["stops one relief short of a corner", [F("bottom", { to: row.t })]],
    ["two full ones that meet at a corner relief", [F("bottom"), F("right")]],
    ["all four edges at 45", [F("bottom", { angle: 45 }), F("right", { angle: 45 }), F("top", { angle: 45 }), F("left", { angle: 45 })]],
    ["135 and part way", [F("top", { angle: 135, from: 2, to: 2 })]],
  ];
  for (const [what, flanges] of cases) {
    const g = sheetGeom(row, { w: 12, h: 6 }, flanges), shape = brep.foldedSolid(g, true);
    assert.equal(unsound(shape), undefined, what);
    foldedBox(g).forEach((v, i) => assert.ok(Math.abs(brep.boxOf(shape)[i]! - v) < 0.001, `${what}: box ${i} ${brep.boxOf(shape)[i]} for ${v}`));
    const steel = foldedSteel(g), area = (p: readonly (readonly number[])[]) => p.reduce<[number, number, number]>((n, a, i) => {
      const b = p[(i + 1) % p.length]!;
      return [n[0] + a[1]! * (b[2] ?? 0) - (a[2] ?? 0) * b[1]!, n[1] + (a[2] ?? 0) * b[0]! - a[0]! * (b[2] ?? 0), n[2] + a[0]! * b[1]! - a[1]! * b[0]!];
    }, [0, 0, 0]);
    const volume = Math.hypot(...area(steel.flat)) / 2 * row.t + steel.prisms.reduce((n, x) => n + Math.abs(area(x.face).reduce((m, a, i) => m + a * x.along[i]!, 0)) / 2, 0);
    assert.ok(Math.abs(brep.volumeOf(shape) - volume) < 0.005 * volume, `${what}: ${brep.volumeOf(shape)} for ${volume}`);
  }
});
