// Step 2.18, rows E21, E16 and E32: an edit to an early step, a changed named size, and what the preview showed, through the
// same server the screen uses. A row with a part that fails has no leading number here; its failing test is on its own.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, cutList, SCHEMA, sketchTools as T, weight, worldBox, type Design, type DrawnSketch, type LinearPart, type SheetPart } from "@gerarden-cad/core";
import { shopDrawingSet } from "@gerarden-cad/drawings";
import { cutListCSV, laserPack } from "@gerarden-cad/shop";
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

/** The words on every sheet of the shop drawing set, read back by a separate PDF reader. The cover picture is a blank dot. */
async function sheets(d: Design): Promise<string[]> {
  const cover = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const pdf = path.join(data, "set.pdf");
  fs.writeFileSync(pdf, await shopDrawingSet(d, { drawn: "Test", date: "1/1/2026", cover }));
  const r = spawnSync("python", [path.resolve(import.meta.dirname, "../../../tools/pdf_runs.py"), pdf], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return (JSON.parse(r.stdout) as { runs: { text: string }[] }[]).map((pg) => pg.runs.map((x) => x.text).join(" "));
}

// The screen's Sizes table is the one way there is today to change a named size, and it sends the save this test sends. Not
// here: the table itself, a form, a command, and the screen marking the design as changed.
test("Part of E16: one saved design, its named size changed from 24 to 30 and back: each version has the plate, the hole spacing, the tube, the exact weight, the drawing, the cut list and the laser file of its own size", async () => {
  const drawn = [
    { kind: "plate", name: "Panel", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "W", h: 4, holes: [{ x: 2, y: 2, d: 0.5 }, { x: "2 + W/4", y: 2, d: 0.5 }] },
    { kind: "member", name: "Rail", stock: "tube 2x2 11ga", from: [0, 5, 10], to: ["W - 2", 5, 10] },
    { kind: "plate", name: "Other", stock: "sheet 11ga", plane: "front", at: [0, 9, 0], w: 5, h: 3 }];
  // By hand, 11 ga at 0.1196 in and steel at 0.2836 lb a cubic inch. Panel: W x 4 less two 1/2 in holes (0.3927 sq in). Tube:
  // 4 less 1.7608 squared, 0.89958 sq in, W - 2 long. Other: 15 sq in.
  const want: Record<number, { panel: number; rail: number; spacing: string; total: string }> = {
    24: { panel: 3.24286, rail: 5.61268, spacing: "8", total: "9.4" }, 30: { panel: 4.05691, rail: 7.14341, spacing: "9 1 2", total: "11.7" } };
  const OTHER = 0.50878;

  const { drawn: _d, ...from } = design("Named size", drawn);
  const made: { saved: string; version: string; design: Design }[] = [await post("save", { from, params: {}, first: true, drawn, sizes: [{ name: "W", value: 24 }], by: "Test", why: "Named size" })];
  for (const W of [30, 24]) {
    const last = made.at(-1)!.design, sizes = [{ name: "W", value: W }];
    assert.deepEqual(designChanges(last, { ...last, sizes }).map((c) => [c.from, c.to]), [[W === 30 ? 24 : 30, W]], "one change, the size");
    made.push(await post("save", { from: last, params: {}, sizes, by: "Test", why: `W to ${W}` }));
  }
  assert.deepEqual(made.map((m) => m.version), ["v1", "v2", "v3"]);

  // Every version opened again once all three are saved.
  const list = await (await fetch(`${base}/designs`)).json() as { saved?: string; design: Design }[];
  const others: unknown[] = [], rest: unknown[] = [];
  for (const [i, W] of [24, 30, 24].entries()) {
    const now = list.find((e) => e.saved === made[i]!.saved)!.design, is = want[W]!, v = made[i]!.version;
    assert.deepEqual([now.drawn, now.sizes, now.version], [drawn, [{ name: "W", value: W }], v], `${v}: the file keeps the formulas and its own size`);
    const { design: said, parts } = buildDesign(now), cuts = cutList(parts);
    const part = <T>(name: string) => parts.find((p) => p.where === name) as T;
    const panel = part<SheetPart>("Panel"), rail = part<LinearPart>("Rail"), other = part<SheetPart>("Other"), box = worldBox(rail);
    near(panel.w, W, `${v}, plate`); near(panel.holes[1]!.x - panel.holes[0]!.x, W / 4, `${v}, spacing`); near(box[1] - box[0], W - 2, `${v}, tube`);
    near(weight(panel), is.panel, `${v}, plate weight`, 1e-5); near(weight(rail), is.rail, `${v}, tube weight`, 1e-5); near(weight(other), OTHER, `${v}, other weight`, 1e-5);
    near(cuts.weightLb, is.panel + is.rail + OTHER, `${v}, weight`, 3e-5);

    const pack = laserPack([{ design: now, parts }]), cut = pack.files.find((f) => f.profile.short === 4)!;
    const x = [...cut.text.matchAll(/CIRCLE\r?\n(?:.*\r?\n){2}10\r?\n(.*)\r?\n/g)].map((m) => Number(m[1]));
    assert.equal(x.length, 2);
    near(cut.profile.long, W, `${v}, laser file`); near(Math.abs(x[0]! - x[1]!), W / 4, `${v}, laser file spacing`);
    assert.equal(cutListCSV(cuts).trim().replaceAll("\r", ""), ["Section,Qty,Member or part,Size or length,Cut,Where it goes", `Steel,1,2x2 tube,${W - 2},90/90,Rail`,
      `Laser,1,11 ga,${W} x 4,2 holes,Panel`, "Laser,1,11 ga,5 x 3,0 holes,Other", "", `Weight (lb),${is.total}`].join("\n"), `${v}: the exported list`);
    const [cover, table, plates] = await sheets(said); // the shop files are made from the design with its formulas worked out
    for (const s of [cover, table, plates]) assert.ok(s!.includes(`${is.total} lb steel+wood`) && s!.includes(`Named size ${v}`), `${v}: the title block`);
    assert.ok(table!.includes(`tube ${W - 2} 90/90 Rail`) && table!.includes(`11 ga ${W} × 4 Panel`), `${v}: the drawing's cut list`);
    assert.ok(plates!.includes(` ${W} 4 2 ${is.spacing} 2 5 3 2 x Ø1/2 Panel ${W} x 4 Other 5 x 3 `), `${v}: the sizes on the plate drawing: ${plates}`);
    others.push(other); rest.push(parts);
  }
  assert.deepEqual(others[1], others[0], "a part that does not use W is untouched"); assert.deepEqual(others[2], others[0]);
  assert.deepEqual(rest[2], rest[0], "back at 24 every part is as it was");
});

// Not here, because it needs the form on the screen: OK pressed at once, Cancel, a late answer in the form, and dragging. The app's
// own browser tests press those for some of the tools. There is no command that adds a step.
test("Part of E32: what the preview shows is what is saved and reopened: extrude, hole, row, mirror, join, rounded edges and flange", async () => {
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
  // The folded tray by hand. 11 ga is 0.1196 in, bent at an inside radius of the same, so the bend takes 0.2392 in off each leg: a
  // 6 in and a 2 in leg less that, and a quarter ring between them, all 10 in long: 9.3329 cu in.
  // It stands 6 in high at 20 in back, its lip 2 in to the front from the back face.
  const t = 0.1196, TRAY = 10 * ((6 - 2 * t) * t + (2 - 2 * t) * t + Math.PI / 4 * ((2 * t) ** 2 - t ** 2)), TRAY_BOX = [0, 10, 18 + t, 20 + t, 0, 6];
  for (const [what, drawn, volume] of cases) {
    const d = design(`Preview ${what}`, drawn);
    const preview = await solidsOf(d), done = await solidsOf(await reopened(d));
    near(preview[0]!.volume, volume, `${what}, by hand`);
    assert.equal(done.length, what === "flange" ? 2 : 1);
    if (what === "flange") {
      near(preview[1]!.volume, TRAY, "the folded tray, by hand");
      near(preview[1]!.weightLb!, TRAY * 0.2836, "its weight");
      preview[1]!.box.forEach((x, i) => near(x, TRAY_BOX[i]!, `the folded tray, side ${i}`));
    }
    done.forEach((s, i) => { near(s.volume / preview[i]!.volume, 1, `${what}, finished against preview`); assert.deepEqual(s.box, preview[i]!.box); });
    assert.ok(done[0]!.steps.every((s) => s.status === "ok"));
  }
});

test("A preview saves nothing, and a save sent while an older preview is still being worked out keeps the last size (part of E32)", async () => {
  const of = (distance: number) => design("Last size", [rect("S", 0, 6, 4), { kind: "extrude", name: "Block", sketch: "S", distance, way: "toward" }]);
  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort();
  const was = files();
  near((await solidsOf(of(1)))[0]!.volume, 24, "the preview at 1 in");
  assert.deepEqual(files(), was, "looked at and left: nothing is written");
  const [late, now] = await Promise.all([solidsOf(of(1)), reopened(of(2))]);
  near(late[0]!.volume, 24, "the late answer is for the size it was asked");
  near((await solidsOf(now))[0]!.volume, 48, "the saved step has the last size");
});
