// D3 (sketcher spec section 5): a plate made from a sketch is saved only when that sketch is fully sized. A loose one is
// refused in plain words and nothing is written; a sized one saves.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, drawnAsTyped, SCHEMA, sketchTools as T, v, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solidsOf } from "../src/solids.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sized-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");

let server: http.Server;
let port = 0;
before(async () => { server = await start(0); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (drawn: unknown[] | undefined, changes: Record<string, unknown> = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/save`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: scratch, params: {}, drawn, first: true, by: "Claude test", why: "sized check", ...changes }) });
  return { status: r.status, o: (await r.json()) as { ok: boolean; refusal?: string; saved?: string; arcs?: string[]; design?: { drawn?: unknown[]; sizes?: unknown[]; version: string } } };
};
const scratch = { schema: SCHEMA, customer: "Scratch Co", job: "Brackets", item: "Wall Bracket", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
const rect = () => T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
const sized = () => {
  const s = structuredClone(rect());
  let n = 4;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }] as SketchLock[]) s.locks![`k${++n}`] = k;
  return s;
};
const PLATE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };
const FORMULA_PLATE = { kind: "plate", name: "Formula plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "span + 1", h: 4 };
const FORMULA_SIZES = [{ name: "span", value: 5 }];

test("a plate made from a loose sketch is refused and nothing is written", async () => {
  const { status, o } = await save([rect(), PLATE]);
  assert.equal(status, 400);
  assert.match(o.refusal!, /"Base" is made from "Sketch 1", which is not fully sized/);
  assert.equal(fs.existsSync(path.join(data, "designs")), false);
});

test("a plate made from a fully sized sketch saves", async () => {
  const { status, o } = await save([sized(), PLATE]);
  assert.equal(status, 200, o.refusal);
});

test("a sketch saved with its arc at half the typed radius is saved again at the size typed", async () => {
  // Its points are at 1/2 in, as a save before 24 Dec 2026 left them, and the size typed is 1.
  const old = T.fillet(rect(), "p3", 0.5).sketch;
  for (const k of Object.values(old.locks!)) if (k.size === "a1") k.value = 1;
  Object.assign(old.locks!, { k20: { fixed: "p1" }, k21: { size: "l1", value: 6 }, k22: { size: "l4", value: 4 } });
  const { status, o } = await save([old, PLATE], { from: { ...scratch, item: "Old arc" } });
  assert.equal(status, 200, o.refusal);
  const sketch = o.design!.drawn![0] as typeof old;
  const [c, a] = (sketch.items.a1 as { arc: string[] }).arc.map((p) => sketch.points[p]!);
  assert.ok(Math.abs(Math.hypot(a![0] - c![0], a![1] - c![1]) - 1) < 1e-6);
  assert.ok(Object.values(sketch.locks!).some((k) => k.size === "a1" && k.value === 1), "the size typed is kept");
});

test("a sketch nothing is made from yet is saved at the size typed, by Save and by command, and one whose sizes fight is not saved (step S12a)", async () => {
  // 6 x 4 on its points and 7 typed for it: what the screen holds until the solver answers.
  const typed = rect(), across = (d: unknown) => { const { p1, p2 } = (d as { points: Record<string, number[]> }).points; return Math.hypot(p2![0]! - p1![0]!, p2![1]! - p1![1]!); };
  typed.locks!.k9 = { size: "l1", value: 7 };
  const from = { ...scratch, item: "Loose sketch" };
  const { status, o } = await save([typed], { from });
  assert.equal(status, 200, o.refusal);
  const v1 = path.join(data, o.saved!), on = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")).drawn[0];
  assert.ok(Math.abs(across(on(v1)) - 7) < 1e-6, "drawn at 7 on the disk");
  assert.deepEqual(on(v1).locks, typed.locks);

  // A version from before this step, that holds the two apart, is put right by the next command that saves it.
  const old = path.join(data, "designs", "loose-old-v1.json");
  fs.writeFileSync(old, JSON.stringify({ ...from, item: "Loose old", drawn: [typed] }));
  const { run } = await import("@gerarden-cad/cli"), w = ["--by", "Claude test", "--why", "sized check"];
  const by = await run(["plate", old, "add", "Shelf", "stock=sheet 11ga", "plane=top", "at=0,0,0.1196", "w=2", "h=2", ...w]);
  assert.equal(by.exit, 0, by.text);
  assert.ok(Math.abs(across((by.json.design as { drawn: unknown[] }).drawn[0]) - 7) < 1e-6, "and by command");

  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort(), before = files();
  const fights = { ...typed, locks: { ...typed.locks, k10: { size: "l3", value: 6 } } }; // front 7, back 6, both level and square
  const no = await save([fights], { from: { ...scratch, item: "Fights" } });
  assert.equal(no.status, 400);
  assert.match(no.o.refusal!, /^"Sketch 1" cannot be drawn at its sizes: .*fight.*Nothing was written\.$/);
  assert.deepEqual(files(), before);
});

/** p1 to p2 is 2 across and 1 up, l2 stands square on l1's 100 in, p5 is 1 in over l1; an arc of 2 in and a circle of 3. Every point is held, so no lock can move one; a circle gives way, so the right size stands beside a wrong one. */
const held = (...locks: SketchLock[]) => {
  const points = { p1: [0, 0], p2: [2, 1], p3: [100, 0], p4: [0, 100], p5: [40, 1], p6: [10, 10], p7: [12, 10], p8: [10, 12], p9: [20, 20] } as unknown as DrawnSketch["points"];
  const all = [...Object.keys(points).map((fixed) => ({ fixed })), ...locks];
  return { kind: "sketch", name: "Sketch 1", plane: "top", at: [0, 0, 0], points, items: { l1: { line: ["p1", "p3"] }, l2: { line: ["p1", "p4"] }, a1: { arc: ["p6", "p7", "p8"] }, o1: { circle: "p9", d: 3 } },
    locks: Object.fromEntries(all.map((k, i) => [`k${i + 1}`, k])) } as DrawnSketch;
};
test("every kind of lock with a size is measured as the solver measures it: drawn right it is kept, drawn wrong it is refused in words and nothing is written (step S12a)", async () => {
  // Each as it is drawn, then a hundredth off, then the other way round where a side counts.
  const sizes: [SketchLock, number, ...number[]][] = [
    [{ size: "l1" }, 100, 100.01], [{ size: "a1" }, 2, 2.01], [{ size: "o1" }, 3, 3.01],
    [{ distance: ["p1", "p2"] }, Math.hypot(2, 1), 2.25], [{ distance: ["p5", "l1"] }, 1, 1.01, 3],
    [{ across: ["p1", "p2"] }, 2, 2.01, -2], [{ across: ["p2", "p1"] }, -2, -2.01, 2], [{ up: ["p1", "p2"] }, 1, 1.01, -1], [{ up: ["p2", "p1"] }, -1, -1.01, 1],
    // An angle is the one two lines cross at, whichever way each was drawn. 0.01 degrees is 0.017 in at the end of 100 in.
    [{ angle: ["l1", "l2"] }, 90, 90.01, 89.97, 60], [{ angle: ["l2", "l1"] }, 90, 89.97],
  ];
  // The level line held plumb as well: they fight whatever the size says.
  const all = held(...sizes.map(([lock, right]) => ({ ...lock, value: right })), { vertical: "l1" });
  const kept = await save([all], { from: { ...scratch, item: "Every size right" } });
  assert.equal(kept.status, 200, kept.o.refusal);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, kept.o.saved!), "utf8")).drawn[0], all, "as it was");
  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort(), before = files();
  for (const [lock, right, ...wrong] of sizes) {
    assert.ok(drawnAsTyped(held({ ...lock, value: right })), JSON.stringify(lock));
    for (const value of wrong) {
      const what = JSON.stringify({ ...lock, value }), { status, o } = await save([held({ ...lock, value: right }, { ...lock, value })], { from: { ...scratch, item: "One size wrong" } });
      assert.equal(status, 400, what);
      assert.match(o.refusal!, /^"Sketch 1" cannot be drawn at its sizes: .*Nothing was written\.$/, what);
    }
  }
  assert.deepEqual(files(), before);
});

test("a sketch size that holds a named size is refused in words, naming the lock, and nothing is written", async () => {
  const s = sized();
  Object.assign(s.locks!, { k6: { size: "l1", value: "half" } });
  const { status, o } = await save([s, PLATE], { from: { ...scratch, item: "Named lock" }, sizes: [{ name: "half", value: 6 }] });
  assert.equal(status, 400, o.refusal);
  assert.match(o.refusal!, /^"Sketch 1": lock k6 holds "half"\. A sketch lock takes a plain number/);
  assert.ok(!(fs.readdirSync(data, { recursive: true }) as string[]).some((f) => /Named lock/.test(f)));
});

test("saving only a named size on an old design solves the arc it carries, and leaves v1 as it was", async () => {
  // v1 as a save before 24 Dec 2026 left it: arc a1 at 1/2 in, its typed size 1. The Sketch tab is never opened, so no drawing is sent.
  const sketch = T.fillet(rect(), "p3", 0.5).sketch;
  for (const k of Object.values(sketch.locks!)) if (k.size === "a1") k.value = 1;
  Object.assign(sketch.locks!, { k20: { fixed: "p1" }, k21: { size: "l1", value: 6 }, k22: { size: "l4", value: 4 } });
  const from = { ...scratch, item: "Old arc, new size", drawn: [sketch, PLATE] };
  const v1 = path.join(data, "designs", "old-arc-v1.json"), bytes = JSON.stringify(from);
  fs.mkdirSync(path.dirname(v1), { recursive: true });
  fs.writeFileSync(v1, bytes);
  const { status, o } = await save(undefined, { from, first: false, sizes: [{ name: "gap", value: 2 }] });
  assert.equal(status, 200, o.refusal);
  assert.equal(o.design!.version, "v2");
  assert.deepEqual(o.arcs, ['"Sketch 1" was saved with arc a1 at a radius of 0.5, but the size typed for it is 1. This version has it at 1.']);
  const v2 = path.join(data, o.saved!), kept = JSON.parse(fs.readFileSync(v2, "utf8")).drawn[0] as typeof sketch;
  const [c, a] = (kept.items.a1 as { arc: string[] }).arc.map((p) => kept.points[p]!);
  assert.ok(Math.abs(Math.hypot(a![0] - c![0], a![1] - c![1]) - 1) < 1e-6, "v2 holds the 1 in radius");
  assert.equal(fs.readFileSync(v1, "utf8"), bytes, "v1 is not touched");
  const shop = await (await import("@gerarden-cad/cli")).run(["cutlist", v2]);
  assert.equal(shop.exit, 0, shop.text);
  // A drawing already right is carried exactly as it was, digit for digit.
  const again = await save(undefined, { from: o.design, first: false, sizes: [{ name: "gap", value: 3 }] });
  assert.equal(again.status, 200, again.o.refusal);
  assert.deepEqual(again.o.design!.drawn, o.design!.drawn);
  assert.equal(again.o.arcs, undefined, "nothing moved, so nothing is said");
});

test("Save still requires both the extrude profile and Hole placement sketch to be fully sized", async () => {
  const body = { kind: "extrude", name: "Blank", sketch: "Sketch 1", distance: 1 };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.5, 1]).sketch;
  const locked = { ...placement, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: body.name, depth: 0.5 };
  const from = { ...scratch, item: "Drill blank" };
  const target = await save([rect(), body, locked, hole], { from });
  assert.equal(target.status, 400);
  assert.match(target.o.refusal!, /"Blank" is made from "Sketch 1", which is not fully sized/);
  const circles = await save([sized(), body, placement, hole], { from });
  assert.equal(circles.status, 400);
  assert.match(circles.o.refusal!, /"Drill" is made from "Centres", which is not fully sized/);
});

test("Save and reopen keep a through-hole row as one named operation across rollback and forward", async () => {
  const block = { kind: "extrude", name: "Block", sketch: "Sketch 1", distance: 2 };
  const seed = T.circle(T.newSketch("Centre", "front", [0, 0, 0]), [1, 2], [1.25, 2]).sketch;
  seed.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const row = { kind: "hole", name: "Bolts", sketch: seed.name, into: block.name, depth: "through", copies: { row: { n: 3, step: [2, 0, 0] } } };
  const drawn = [sized(), block, seed, row];
  const { status, o } = await save(drawn, { from: { ...scratch, item: "Bolt row" } });
  assert.equal(status, 200, o.refusal);
  const entries = await (await fetch(`http://127.0.0.1:${port}/api/designs`)).json() as { saved?: string; design: { drawn: unknown[] } }[];
  const design = entries.find((entry) => entry.saved === o.saved)!.design;
  assert.deepEqual(design.drawn.at(-1), row);
  for (const marker of [undefined, 3, 4]) {
    const { solids } = await solidsOf({ design, marker });
    assert.deepEqual(solids.map((s) => [s.name, s.mesh.id]), [["Block", "solid:Block"]]);
    const solid = solids[0]!, active = marker !== 3;
    assert.deepEqual(solid.steps.map((s) => [s.sourceName, s.status]), active ? [["Block", "ok"], ["Bolts", "ok"]] : [["Block", "ok"]]);
    if (active) assert.equal(solid.steps[1]!.words, "Drill 3 holes through (row)");
    const volume = 48 - (active ? 3 * Math.PI * 0.5 ** 2 * 2 : 0);
    assert.ok(Math.abs(solid.volume - volume) < 1e-6);
    assert.ok(Math.abs(solid.weightLb! - volume * v("STEEL_DENSITY")) < 1e-6);
  }
});

test("a drawn plate keeps its named-size expression when saved", async () => {
  const drawn = [FORMULA_PLATE];
  const { status, o } = await save(drawn, { from: { ...scratch, item: "Formula plate" }, sizes: FORMULA_SIZES });
  assert.equal(status, 200, o.refusal);
  assert.deepEqual(o.design?.drawn, drawn);
  const file = JSON.parse(fs.readFileSync(path.join(data, o.saved!), "utf8"));
  assert.deepEqual(file.drawn, drawn);
  assert.deepEqual(file.sizes, FORMULA_SIZES);

  const savedWidth = (design: unknown) => {
    const [part] = buildDesign(design).parts;
    assert.equal(part?.shape, "sheet");
    return part.w;
  };
  assert.equal(savedWidth(file), 6);
  const r = await fetch(`http://127.0.0.1:${port}/api/designs`);
  assert.equal(r.status, 200);
  const entries = (await r.json()) as { saved?: string; design: unknown }[];
  const reopened = entries.find((entry) => entry.saved === o.saved);
  assert.deepEqual(reopened?.design, file);

  const updatedSizes = [{ name: "span", value: "6 + 1/2" }];
  const updated = await save(undefined, { from: reopened!.design, first: false, sizes: updatedSizes });
  assert.equal(updated.status, 200, updated.o.refusal);
  assert.equal(updated.o.design?.version, "v2");
  assert.deepEqual(updated.o.design?.drawn, drawn);
  assert.deepEqual(updated.o.design?.sizes, updatedSizes);
  const updatedFile = JSON.parse(fs.readFileSync(path.join(data, updated.o.saved!), "utf8"));
  assert.deepEqual(updatedFile, updated.o.design);
  assert.equal(savedWidth(updatedFile), 7.5);
});

test("invalid drawn formulas and invalid resolved widths write nothing", async () => {
  const before = fs.readdirSync(data, { recursive: true });
  for (const [w, refusal] of [
    ["spna + 1", /"spna" is not a named size or a setting/],
    ["span - 6", /width and height must be sizes above 0/],
  ] as const) {
    const { status, o } = await save([{ ...FORMULA_PLATE, w }], {
      from: { ...scratch, item: "Rejected formula" }, sizes: FORMULA_SIZES,
    });
    assert.equal(status, 400);
    assert.match(o.refusal!, refusal);
    assert.deepEqual(fs.readdirSync(data, { recursive: true }), before);
  }
});

test("a valid formula does not let an unsized sketch save", async () => {
  const before = fs.readdirSync(data, { recursive: true });
  const { status, o } = await save([FORMULA_PLATE, rect(), PLATE], {
    from: { ...scratch, item: "Rejected loose sketch" }, sizes: FORMULA_SIZES,
  });
  assert.equal(status, 400);
  assert.match(o.refusal!, /"Base" is made from "Sketch 1", which is not fully sized/);
  assert.deepEqual(fs.readdirSync(data, { recursive: true }), before);
});

test("Save refuses malformed sketches used by active steps without changing the saved version", async (t) => {
  const first = await save([FORMULA_PLATE], { from: { ...scratch, item: "Malformed profile" }, sizes: FORMULA_SIZES });
  assert.equal(first.status, 200, first.o.refusal);
  assert.ok(first.o.saved && first.o.design);
  const originalPath = path.join(data, first.o.saved);
  const original = fs.readFileSync(originalPath);
  const v1Sha256 = createHash("sha256").update(original).digest("hex");
  const files = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((file) => [file, fs.statSync(file).isFile() ? fs.readFileSync(file) : null]);
  const before = files();
  const collapsedTangent = sized();
  Object.assign(collapsedTangent.points, { p5: [8, 0], p6: [9, 0], p7: [8, 1], p8: [9, -0.99e-6] });
  collapsedTangent.items.a1 = { arc: ["p5", "p6", "p7"], construction: true };
  collapsedTangent.items.l5 = { line: ["p8", "p6"], construction: true };
  collapsedTangent.locks!.k8 = { tangent: ["l5", "a1"] };
  const cases: { label: string; sketch: unknown; reason: RegExp }[] = [
    { label: "null points", sketch: { ...sized(), points: null }, reason: /"Sketch 1": "points" must be an object/ },
    { label: "missing lock item", sketch: { ...sized(), locks: { k1: { horizontal: "l9" } } }, reason: /lock k1 names l9, and there is no l9/ },
    { label: "malformed suppressed profile", sketch: { ...sized(), off: true, items: { l1: null } }, reason: /"Base".*"Sketch 1".*turned off/ },
    { label: "collapsed tangent line", sketch: collapsedTangent, reason: /"Base".*which is not fully sized: These locks fight: k8/ },
  ];
  const malformedPoints = [
    ["string", "p1,p2,p3"],
    ["number", 42],
    ["null", null],
    ["object", { 0: "p1", 1: "p2", 2: "p3" }],
    ["short array", ["p1"]],
  ] as const;
  for (const kind of ["line", "arc"] as const) {
    const id = kind === "line" ? "l1" : "a1";
    const badPoint = kind === "line" ? ["p1", 2] : ["p1", 2, "p3"];
    for (const [variant, value] of [...malformedPoints, ["array with a non-string endpoint", badPoint] as const]) {
      const items = { ...sized().items, [id]: { [kind]: value } };
      cases.push({ label: `${kind} with ${variant} points`, sketch: { ...sized(), items },
        reason: new RegExp(`"Sketch 1": ${kind} ${id} must name`) });
    }
  }
  for (const { label, sketch, reason } of cases) {
    await t.test(label, async (t) => {
      const result = await save([FORMULA_PLATE, sketch, PLATE], { from: first.o.design, first: false });
      const unchanged = files();
      assert.deepEqual(unchanged, before);
      t.diagnostic(JSON.stringify({ status: result.status, refusal: result.o.refusal, v1Bytes: original.length, v1Sha256, unchanged: true }));
      assert.equal(result.status, 400);
      assert.match(result.o.refusal!, reason);
    });
  }

  const correctedSketch = sized();
  Object.assign(correctedSketch.points, { p5: [8, 2], p6: [9, 2], p7: [8, 3] });
  correctedSketch.items.a1 = { arc: ["p5", "p6", "p7"], construction: true };
  Object.assign(correctedSketch.locks!, { k8: { fixed: "p5" }, k9: { fixed: "p6" }, k10: { fixed: "p7" } });
  const corrected = await save([FORMULA_PLATE, correctedSketch, PLATE], { from: first.o.design, first: false });
  assert.equal(corrected.status, 200, corrected.o.refusal);
  assert.equal(corrected.o.design?.version, "v2");
  assert.deepEqual(corrected.o.design?.drawn?.[0], FORMULA_PLATE);
  assert.deepEqual(corrected.o.design?.drawn?.[1], correctedSketch);
  assert.deepEqual(corrected.o.design?.sizes, FORMULA_SIZES);
  assert.equal(buildDesign(corrected.o.design).parts.length, 2);
  assert.deepEqual(fs.readFileSync(originalPath), original);
});

test("Save preserves a malformed suppressed sketch when its consumer is also suppressed", async () => {
  const profile = { ...sized(), off: true, items: { l1: null, l2: { line: "p1,p2" }, a1: { arc: 42 } } };
  const drawn = [profile, { ...PLATE, off: true }, { ...rect(), name: "Loose draft" }, FORMULA_PLATE];
  const result = await save(drawn, { from: { ...scratch, item: "Suppressed profile" }, sizes: FORMULA_SIZES });
  assert.equal(result.status, 200, result.o.refusal);
  assert.deepEqual(result.o.design?.drawn, drawn);
  // The next version carries it too: a sized arc with no points in it is not one Save can have moved.
  const carried = structuredClone(result.o.design!) as unknown as { drawn: { locks: object }[] };
  carried.drawn[0]!.locks = { k1: { size: "a1", value: 1 } };
  const next = await save(undefined, { from: { ...carried, item: "Suppressed arc" }, first: false, sizes: [{ name: "span", value: 6 }] });
  assert.equal(next.status, 200, next.o.refusal);
  assert.equal(next.o.arcs, undefined);
  assert.deepEqual(buildDesign(result.o.design).parts.map((part) => part.where), ["Formula plate"]);
});
