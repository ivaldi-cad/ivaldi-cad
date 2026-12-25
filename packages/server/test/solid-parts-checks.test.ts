// Step 2.8c: a modelled solid in a whole design: what it runs into, what holds it, and the same rows by command, connector and screen.
// The plates, tubes, table and bed are the program's own. Numbers worked by hand: a 1 in round bar through 1/4 in is pi / 16 = 0.19635.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, cutList, intentOf, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { runChecks, type Check } from "@gerarden-cad/geom";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-checks-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { solidsOf } = await import("../src/solids.ts");
const { run } = await import("@gerarden-cad/cli");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

type Vec = [number, number, number];
const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Solid checks", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
/** A round bar standing on `at`, the middle of its lower end. */
const bar = (name: string, at: Vec, long: number, d = 1) => {
  const { sketch } = T.circle(T.newSketch(`${name} end`, "top", at), [0, 0], [d / 2, 0]);
  sketch.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: d } };
  return [sketch, { kind: "extrude", name, sketch: sketch.name, distance: long, way: "toward" }];
};
/** A block standing on `at`, its low corner. */
const block = (name: string, at: Vec, w: number, d: number, h: number) => {
  const { sketch } = T.rectangle(T.newSketch(`${name} end`, "top", at), [0, 0], [w, d]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: d } });
  return [sketch, { kind: "extrude", name, sketch: sketch.name, distance: h, way: "toward" }];
};
/** 12 x 12 x 1/4, its top face at z. */
const plate = (z: number, holes: unknown[] = []) => ({ kind: "plate", name: "Shelf", stock: "plate 1/4", plane: "top", at: [0, 0, z], w: 12, h: 12, ...(holes.length ? { holes } : {}) });
const OVERLAP = "No two parts overlap", FLOATS = "Nothing floats", SOUND = "Every solid is sound";
async function look(d: Design) {
  const { checks, solids } = await solidsOf({ design: d });
  const row = (name: string): Check => { const c = checks!.find((x) => x.name === name); assert.ok(c, `a row for ${name}`); return c; };
  return { checks: checks!, solids, row, says: (name: string) => [row(name).state, ...(row(name).parts ?? [])] };
}

test("0.19635 cu in: a bar through a plate is a clash that names both and how much they share", async () => {
  const { row, says } = await look(design([plate(3), ...bar("Pin", [6, 6, 0], 6)]));
  assert.equal(says(OVERLAP)[0], "FAIL");
  assert.equal(row(OVERLAP).parts!.length, 1);
  assert.match(row(OVERLAP).parts![0]!, /Shelf/);
  assert.match(row(OVERLAP).parts![0]!, /Pin/);
  assert.match(row(OVERLAP).parts![0]!, /they share 0\.19635 in3/);
  assert.deepEqual(says(SOUND), ["PASS"]);
});

test("0 cu in: a bar through a hole made for it, where the boxes would clash, stands against nothing and floats", async () => {
  const { says } = await look(design([plate(3, [{ x: 6, y: 6, d: 1.5 }]), ...bar("Pin", [6, 6, 0], 6)]));
  assert.deepEqual(says(OVERLAP), ["PASS"]);
  assert.equal(says(FLOATS)[0], "FAIL");
});

test("0 cu in: a bar the plate rests on touches it, and both checks pass", async () => {
  const { says, solids } = await look(design([plate(3.25), ...bar("Post", [6, 6, 0], 3)]));
  assert.deepEqual([says(OVERLAP), says(FLOATS), says(SOUND)], [["PASS"], ["PASS"], ["PASS"]]);
  assert.equal(solids[0]!.notChecked, undefined);
});

test("0.01 in clear: a bar that stops short of the plate is named as floating, and 0.001 in clear still touches, as with today's parts", async () => {
  const short = await look(design([plate(3.25), ...bar("Post", [6, 6, 0], 2.99)]));
  assert.deepEqual(short.says(OVERLAP), ["PASS"]);
  assert.equal(short.says(FLOATS)[0], "FAIL");
  assert.match(short.row(FLOATS).parts!.join(), /Post|Shelf/);
  assert.deepEqual((await look(design([plate(3.25), ...bar("Post", [6, 6, 0], 2.999)]))).says(FLOATS), ["PASS"]);
});

test("a bar loose in a square tube floats and does not clash, one touching the inside is held, and one through the wall clashes", async () => {
  const tube = { kind: "member", name: "Sleeve", stock: "tube 1x1 16ga", from: [0, 0, 0], to: [0, 0, 24] };
  const wall = 0.0598, inside = 0.5 - wall - 0.25; // a 1/2 in bar's middle when it lies against the wall
  const loose = await look(design([tube, ...bar("Rod", [0, 0, 0], 12, 0.5)]));
  assert.deepEqual([loose.says(OVERLAP), loose.says(FLOATS)[0]], [["PASS"], "FAIL"]);
  const held = await look(design([tube, ...bar("Rod", [inside, 0, 0], 12, 0.5)]));
  assert.deepEqual([held.says(OVERLAP), held.says(FLOATS)], [["PASS"], ["PASS"]]);
  const through = await look(design([tube, ...bar("Rod", [0.5, 0, 0], 12, 0.5)]));
  assert.match(through.row(OVERLAP).parts!.join(), /Sleeve.*Rod|Rod.*Sleeve/);
});

test("0.5 cu in: two solids that share a corner are named with each other, whichever is drawn first", async () => {
  const a = block("Left", [0, 0, 0], 2, 1, 1), b = block("Right", [1.5, 0, 0], 2, 1, 1);
  for (const drawn of [[...a, ...b], [...b, ...a]]) assert.match((await look(design(drawn))).row(OVERLAP).parts!.join(), /they share 0\.50000 in3/);
  assert.deepEqual((await look(design([...a, ...block("Right", [2, 0, 0], 2, 1, 1)]))).says(OVERLAP), ["PASS"]);
});

test("0.06 cu in: a block into the bent up lip of a plate, which the flat plate would miss, clashes; against the lip it is held", async () => {
  const tray = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" }];
  const bent = (await solidsOf({ design: design(tray) })).solids[0]!.box, front = bent[2]!; // the outside of the lip
  const into = await look(design([...tray, ...block("Stop", [4, front - 1, 1], 4, 1.03, 0.5)]));
  assert.match(into.row(OVERLAP).parts!.join(), /they share 0\.06000 in3/); // 4 x 0.03 x 0.5
  const against = await look(design([...tray, ...block("Stop", [4, front - 1, 1], 4, 1, 0.5)]));
  assert.deepEqual([against.says(OVERLAP), against.says(FLOATS)], [["PASS"], ["PASS"]]);
});

test("a block into a part way flange on a standing plate clashes (step 2.36); far from it the block is checked and clear", async () => {
  const bent = [{ kind: "plate", name: "Base", stock: "sheet 16ga", plane: "front", at: [0, 0, 0], w: 12, h: 6 }, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 1.5, angle: 90, way: "up", from: 2, to: 3 }];
  const near = await look(design([...bent, ...block("Stop", [1.5, -1.2, 0], 1, 1, 1)])); // the lip reaches from y 0 to -1.44, x 2 to 9
  assert.equal(near.solids.find((s) => s.name === "Stop")!.notChecked, undefined);
  assert.match(near.row(OVERLAP).parts!.join(), /Base.*Stop|Stop.*Base/);
  for (const y of [100, 1]) {
    const far = await look(design([...bent, ...block("Stop", [1, y, 0], 1, 1, 1)]));
    assert.deepEqual([far.solids.find((s) => s.name === "Stop")!.notChecked, far.says(OVERLAP)], [undefined, ["PASS"]], `${y - 0.0598} in behind the plate`);
  }
});

test("a bar on a table's wood top is held, one sunk 1/4 in into it clashes; on a bed slat it stands, beside one it floats", async () => {
  const table = { template: "table.leg@1", params: { kind: "coffee", L: 48, H: 19 } };
  const on = await look(design(bar("Post", [24, 12, 19], 3), table));
  assert.deepEqual([on.says(OVERLAP), on.says(FLOATS)], [["PASS"], ["PASS"]]);
  assert.match((await look(design(bar("Post", [24, 12, 18.75], 3), table))).row(OVERLAP).parts!.join(), /Top.*they share 0\.19635 in3/);
  const { drawn: _, ...bed } = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8")) as Design;
  const slat = buildDesign(bed as Design).parts.find((p) => p.shape === "board")!;
  assert.ok(slat);
  const stands = await look({ ...bed, drawn: bar("Post", [40, 3.679, 14], 3) } as unknown as Design); // the first slat: y 2.179 to 5.179, top at z 14
  assert.deepEqual([stands.says(OVERLAP), stands.says(FLOATS)], [["PASS"], ["PASS"]]);
  const beside = await look({ ...bed, drawn: bar("Post", [40, 5.679, 13.2], 0.5) } as unknown as Design);
  assert.deepEqual([beside.says(OVERLAP), beside.says(FLOATS)[0]], [["PASS"], "FAIL"]);
  assert.match(beside.row(FLOATS).parts!.join(), /Post/);
});

test("0.00205 in: a pin that much too big for its hole in 16 gauge clashes; 0.00195 is not called, with the reason; one that fits is checked", async () => {
  const sheet = { ...plate(3, [{ x: 6, y: 6, d: 1 }]), stock: "sheet 16ga" }, pin = async (d: number) => { const l = await look(design([sheet, ...bar("Pin", [6, 6, 0], 6, d)])); return { ...l, why: l.solids[0]!.notChecked }; };
  const over = await pin(1.0041);
  assert.match(over.row(OVERLAP).parts!.join(), /Shelf.*Pin|Pin.*Shelf/);
  const close = await pin(1.0039);
  assert.match(close.why!, /^it goes into Shelf 12 x 12 by about 0\.0019\d in, too near the limit of 0\.002 to tell$/);
  assert.match(close.row(OVERLAP).measured, /1 solid not checked yet \(Pin\)/);
  for (const d of [1.0035, 1, 0.998]) { const fits = await pin(d); assert.deepEqual([fits.says(OVERLAP), fits.says(FLOATS), fits.why], [["PASS"], ["PASS"], undefined], `${d}`); }
});

test("unit cubes at z = 0, 2 and 3: the two in the air touch each other and are the ones named, whichever is drawn first", async () => {
  const cubes = [["Floor", 0], ["Low", 2], ["High", 3]].map(([n, z]) => block(n as string, [0, 0, z as number], 1, 1, 1));
  for (const drawn of [cubes, cubes.toReversed()]) {
    const { says } = await look(design(drawn.flat()));
    assert.deepEqual([says(FLOATS)[0], says(FLOATS).slice(1).sort()], ["FAIL", ["High", "Low"]]);
  }
});

test("two alike solids are two lines on the cut list, each with its material, outside size, weight and how it is made", async () => {
  const d = design([...bar("Pin A", [0, 0, 0], 4), ...bar("Pin B", [1, 0, 0], 4), ...block("Foot", [1.5, 0, 0], 4, 3, 2)]);
  await solidsOf({ design: d });
  const { solids = [], weightLb } = cutList(buildDesign(d).parts);
  assert.deepEqual(solids.map((s) => [s.name, s.material, s.sizeText, s.weightLb!.toFixed(2), s.made]), [
    ["Pin A", "steel", "1 x 1 x 4", "0.89", "not known"], ["Pin B", "steel", "1 x 1 x 4", "0.89", "not known"], ["Foot", "steel", "4 x 3 x 2", "6.81", "machined from a block"]]);
  assert.ok(Math.abs(weightLb - solids.reduce((n, s) => n + s.weightLb!, 0)) < 1e-9);
});

test("the command, the connector's own run, a save, the record and the screen give the same rows for the same file", async () => {
  const post = async (to: string, o: unknown) => { const r = await fetch(`${base}/api/${to}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) }); return (await r.json()) as Record<string, any>; };
  for (const [item, long, result] of [["Held", 3, "pass"], ["Clash", 6, "fail"], ["Short", 2.9, "fail"]] as const) {
    const saved = await post("save", { from: design([], { item }), drawn: [plate(3.25), ...bar("Post", [6, 6, 0], long)], first: true, params: {}, by: "Test", why: "same answer" });
    assert.equal(saved.ok, true, saved.refusal);
    const file = path.join(data, saved.saved), d = JSON.parse(fs.readFileSync(file, "utf8")) as Design;
    const cli = (await run(["check", file])).json as Record<string, any>;
    const screen = (await post("solids", { design: d })).checks as Check[];
    assert.deepEqual(cli.checks, screen, item);
    assert.deepEqual(JSON.parse(JSON.stringify(runChecks(buildDesign(d).parts, intentOf(d)))), screen);
    assert.deepEqual([cli.result, saved.check.result], [result, result], item);
    assert.deepEqual(saved.check.failed.map((c: Check) => c.name), screen.filter((c) => c.state === "FAIL").map((c) => c.name));
  }
});
