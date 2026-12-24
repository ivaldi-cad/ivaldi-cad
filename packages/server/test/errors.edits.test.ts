// Step 2.18, rows E21, E16 and E32: an edit to an early step, a changed named size, and what the preview showed, through the
// same server the screen uses. A row with a part that fails has no leading number here; its failing test is on its own.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, checkKept, cutList, SCHEMA, sketchTools as T, worldBox, type Design, type DrawnSketch, type LinearPart, type SheetPart } from "@gerarden-cad/core";
import { laserPack } from "@gerarden-cad/shop";
import type { SolidOut } from "../src/solids.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-edits-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { designChanges } = await import("../src/journal.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const near = (a: number, b: number, what: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, not ${b}`);
const post = async (route: string, o: unknown) => {
  const r = await fetch(`${base}/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });
  const a = await r.json();
  assert.equal(r.status, 200, a.refusal);
  return a;
};
const design = (item: string, drawn: unknown[], sizes?: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Edits", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...(sizes ? { sizes } : {}) }) as unknown as Design;
const solidsOf = async (d: Design, marker?: number): Promise<SolidOut[]> => (await post("solids", { design: d, marker })).solids;
/** Saved as a first version, then read back from the design list as the screen opens it. */
async function reopened(d: Design): Promise<Design> {
  const { drawn, sizes, ...from } = d;
  const { saved } = await post("save", { from, params: {}, first: true, drawn, sizes, by: "Test", why: "Edit check" });
  const list = await (await fetch(`${base}/designs`)).json() as { saved?: string; design: Design }[];
  return list.find((e) => e.saved === saved)!.design;
}

function rect(name: string, x: number, w: number, h: number, plane: "top" | "front" = "top"): DrawnSketch {
  const s = T.rectangle(T.newSketch(name, plane, [x, 0, 0]), [0, 0], [w, h]).sketch;
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
}
function circle(name: string, x: number, y: number, d: number, plane: "top" | "front" = "top"): DrawnSketch {
  const s = T.circle(T.newSketch(name, plane, [0, 0, 0]), [x, y], [x + d / 2, y]).sketch;
  s.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: d } };
  return s;
}

/** The row's part: a block pushed 1 in, its four upright edges rounded 1/4, a 1/2 hole 1 in from two edges, a plate on top. */
const later = [
  { kind: "extrude", name: "Block", sketch: "S1", distance: 1, way: "toward" },
  { kind: "fillet", name: "Rounds", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 },
  circle("C1", 1, 1, 0.5), { kind: "hole", name: "Hole", sketch: "C1", into: "Block", depth: "through" },
  { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 2, h: 2, toward: true }];
const ROUNDS = (4 - Math.PI) * 0.25 ** 2, HOLE = Math.PI * 0.25 ** 2;
const said = (s: SolidOut) => s.steps.map((x) => [x.sourceName, x.status]);

test("An early sketch made longer: the hole, the rounds and the plate on top stay right, saved and reopened too (part of E21)", async () => {
  for (const w of [6, 8]) {
    const d = design(`Longer ${w}`, [rect("S1", 0, w, 4), ...later]);
    for (const now of [d, await reopened(d)]) {
      const [block] = await solidsOf(now);
      assert.deepEqual(said(block!), [["Block", "ok"], ["Rounds", "ok"], ["Hole", "ok"]]);
      near(block!.volume, w * 4 - ROUNDS - HOLE, "volume");
      block!.box.forEach((x, i) => near(x, [0, w, 0, 4, 0, 1][i]!, `box ${i}`));
      const box = worldBox(buildDesign(now).parts[0] as SheetPart);
      near(box[4], 1, "the plate sits on the top face"); near(box[0], 0, "at the corner"); near(box[2], 0, "at the corner");
    }
  }
});

test("An early sketch moved off the hole, or a corner cut off it: the step that lost its place says so by name and stays in the list (part of E21)", async () => {
  const moved = design("Moved", [rect("S1", 2, 6, 4), ...later]);
  const cut: DrawnSketch = { ...T.newSketch("S1", "top", [0, 0, 0]), points: { p1: [0, 0], p2: [6, 0], p3: [6, 3], p4: [5, 4], p5: [0, 4] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p5"] }, l5: { line: ["p5", "p1"] } }, locks: {} };
  const [a] = await solidsOf(moved);
  assert.deepEqual(said(a!), [["Block", "ok"], ["Rounds", "ok"], ["Hole", "broken"]]);
  assert.match(a!.steps[2]!.message!, /circle o1 does not cut the target part/);
  near(a!.volume, 24 - ROUNDS, "the solid before the hole stays");
  const [b] = await solidsOf(design("Corner", [cut, ...later]));
  assert.equal(b!.steps[1]!.status, "broken");
  assert.match(b!.steps[1]!.message!, /rectangular box/);
  assert.equal(b!.steps[2]!.status, "skipped");
  near(b!.volume, 23.5, "the block with its corner off");
});

test("E16: a named size changed from 24 to 30 and back reaches the plate, the hole spacing, the tube, the file, the weight, the cut list and the laser file at once", async () => {
  const drawn = [
    { kind: "plate", name: "Panel", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "W", h: 4, holes: [{ x: 2, y: 2, d: 0.5 }, { x: "2 + W/4", y: 2, d: 0.5 }] },
    { kind: "member", name: "Rail", stock: "tube 2x2 11ga", from: [0, 5, 10], to: ["W - 2", 5, 10] },
    { kind: "plate", name: "Other", stock: "sheet 11ga", plane: "front", at: [0, 9, 0], w: 5, h: 3 }];
  const at = (W: number) => design(`Named ${W}`, drawn, [{ name: "W", value: W }]);
  const seen = async (W: number) => {
    const now = await reopened(at(W));
    assert.deepEqual(now.drawn, drawn, "the file keeps the formulas");
    const { parts } = buildDesign(now), list = cutList(parts);
    const sheet = (name: string) => parts.find((p) => p.where === name) as SheetPart;
    const panel = sheet("Panel"), rail = parts.find((p) => p.where === "Rail") as LinearPart, box = worldBox(rail);
    near(panel.w, W, "plate"); near(panel.holes[1]!.x - panel.holes[0]!.x, W / 4, "spacing"); near(box[1] - box[0], W - 2, "tube");
    const cut = laserPack([{ design: now, parts }]).files.find((f) => f.profile.short === 4)!.profile;
    near(cut.long, W, "laser file");
    const [p, q] = cut.entities.filter((e) => e.kind === "circle");
    near(Math.abs(p!.c[0] - q!.c[0]), W / 4, "laser file spacing");
    near(list.steel[0]!.length, W - 2, "cut list, tube"); near(list.laser.find((l) => l.h === 4 || l.w === 4)!.w, W, "cut list, plate");
    return { other: sheet("Other"), lb: list.weightLb };
  };
  const a = await seen(24), b = await seen(30);
  assert.deepEqual(b.other, a.other, "a part that does not use W is untouched");
  assert.ok(b.lb > a.lb);
  assert.deepEqual(designChanges(at(24), at(30)).filter((c) => /size/i.test(c.path)).map((c) => [c.from, c.to]), [[24, 30]]);
  const back = checkKept({ ...at(30), item: "Named 24", sizes: [{ name: "W", value: 24 }] });
  assert.deepEqual(buildDesign(back).parts, buildDesign(at(24)).parts);
});

test("E32: what the preview shows is what is saved and reopened: extrude, hole, row, mirror, join, rounded edges and flange", async () => {
  const S = rect("S", 0, 6, 4), block = { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" };
  const hole = { kind: "hole", name: "Hole", sketch: "C", into: "Block", depth: "through" };
  const cases: [string, unknown[], number][] = [
    ["extrude", [S, block], 48],
    ["hole", [S, block, circle("C", 1, 1, 0.5), hole], 48 - 2 * HOLE],
    ["row", [S, block, circle("C", 1, 1, 0.5), { ...hole, copies: { row: { n: 3, step: [2, 0, 0] } } }], 48 - 6 * HOLE],
    ["mirror", [S, block, circle("C", 1, 1, 0.5), { ...hole, mirror: { axis: "x", at: 3 } }], 48 - 4 * HOLE],
    ["join", [S, block, rect("S2", 5, 3, 4), { ...block, name: "Pad", sketch: "S2" }, { kind: "combine", name: "Union", into: "Block", tool: "Pad", op: "join" }], 64],
    ["rounded edge", [S, block, { kind: "fillet", name: "Rounds", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 }], 48 - 2 * ROUNDS],
    ["flange", [S, block, { kind: "plate", name: "Tray", stock: "sheet 11ga", plane: "front", at: [0, 20, 0], w: 10, h: 6 }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" }], 48]];
  for (const [what, drawn, volume] of cases) {
    const d = design(`Preview ${what}`, drawn);
    const preview = await solidsOf(d), done = await solidsOf(await reopened(d));
    near(preview[0]!.volume, volume, `${what}, by hand`);
    assert.equal(done.length, what === "flange" ? 2 : 1);
    done.forEach((s, i) => { near(s.volume / preview[i]!.volume, 1, `${what}, finished against preview`); assert.deepEqual(s.box, preview[i]!.box); });
    assert.ok(done[0]!.steps.every((s) => s.status === "ok"));
  }
});
