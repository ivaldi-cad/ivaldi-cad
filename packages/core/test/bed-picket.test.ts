import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildAround, buildDesign } from "../src/build.ts";
import { Refusal, checkDesign } from "../src/design.ts";
import { cutList } from "../src/cutlist.ts";
import { worldBox, type Part } from "../src/part.ts";
import * as bed from "../src/templates/bed-picket.ts";

const design = (params: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  schema: "gerarden-cad/design@1", customer: "Test", job: "Bed", item: "Bed", version: "v1", qty: 1,
  template: "bed.picket@1", params, overrides: [], ...extra,
});
const refuses = (params: Record<string, unknown>, re: RegExp) =>
  assert.throws(() => buildDesign(design(params)), (e: unknown) => e instanceof Refusal && re.test((e as Error).message));

test("defaults: footboard 22 (DECISIONS Q7), headboard 44, rails at 12, 15 slats; pickets about 3-1/2 apart", () => {
  assert.equal(bed.defaults("king").foot_h, 22);
  assert.equal(bed.defaults("king").head_h, 44);
  assert.equal(bed.defaults("king").rail_z, 12);
  assert.equal(bed.defaults("king").slats, 15);
  assert.equal(bed.defaults("king").pickets, 16); // Codey's king
  assert.equal(bed.defaults("queen").pickets, 12); // Codey's queens
});

test("refusals explain themselves in plain words", () => {
  refuses({ size: "twin", finish: "gold-satin" }, /Pick a bed size/);
  refuses({ size: "king" }, /Pick a finish/);
  refuses({ size: "king", finish: "gold-satin", colour: "red" }, /no setting called "colour"/);
  refuses({ size: "king", finish: "gold-satin", foot_h: 16 }, /footboard is too short/);
  refuses({ size: "king", finish: "gold-satin", head_h: 15 }, /headboard is too short/);
  refuses({ size: "king", finish: "gold-satin", pickets: 80 }, /do not fit/);
  refuses({ size: "king", finish: "gold-satin", slats: 30 }, /slats 3" wide do not fit/);
  refuses({ size: "king", finish: "gold-satin", rail_z: 1 }, /bed plates/);
  refuses({ size: "king", finish: "gold-satin", pickets: 2.5 }, /whole number/);
  refuses({ size: "king", finish: "gold-satin", head_h: "tall" }, /must be a number/);
});

test("the design file is checked before anything is built", () => {
  assert.throws(() => checkDesign({}), /missing "schema"/);
  assert.throws(() => buildDesign({ ...design({ size: "king", finish: "gold-satin" }), schema: "other@9" }), /reads gerarden-cad\/design@1/);
  assert.throws(() => buildDesign({ ...design({ size: "king", finish: "gold-satin" }), qty: 0 }), /qty/);
  assert.throws(() => buildDesign({ ...design({ size: "king", finish: "gold-satin" }), template: "bed.nope@1" }), /no template/);
});

test("an override moves one part, named by its role; unknown or ambiguous names are refused", () => {
  const base = buildDesign(design({ size: "king", finish: "gold-satin" }));
  const moved = buildDesign(design({ size: "king", finish: "gold-satin" }, { overrides: [{ part: "headboard.bottom-rail", move: [0, 0, 1], why: "test" }] }));
  const z = (b: { parts: Part[] }) => { const p = b.parts.find((x) => x.role === "headboard.bottom-rail")!; return p.shape === "item" ? NaN : worldBox(p)[4]; };
  assert.equal(z(moved) - z(base), 1);
  assert.throws(() => buildDesign(design({ size: "king", finish: "gold-satin" }, { overrides: [{ part: "Mid Rail", move: [0, 0, 1], why: "x" }] })), /no part has that name/);
  assert.throws(() => buildDesign(design({ size: "king", finish: "gold-satin" }, { overrides: [{ part: "1x1 Picket Headboard 28", move: [0, 0, 1], why: "x" }] })), /fits 16 parts/);
});

test("bumping the version with no design change moves nothing", () => {
  const a = buildDesign(design({ size: "queen", finish: "black-matte" }));
  const b = buildDesign(design({ size: "queen", finish: "black-matte" }, { version: "v2" }));
  assert.deepEqual(a.parts, b.parts);
});

// Property test (HANDOFF 8.3): random valid settings must always build a sane bed.
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

test("1000 random valid beds: base on the floor, Z up, parts inside the bed, pickets and slats evenly spaced, cut list complete", () => {
  const r = rng(20261208);
  let built = 0;
  for (let i = 0; i < 1000; i++) {
    const size = (["queen", "king", "cal-king"] as const)[Math.floor(r() * 3)]!;
    const rail_z = 4 + Math.round(r() * 12 * 16) / 16;
    const params = {
      size, finish: bed.FINISHES[Math.floor(r() * 3)], rail_z,
      head_h: rail_z + 5 + Math.round(r() * 40), foot_h: rail_z + 5 + Math.round(r() * 20),
      pickets: 4 + Math.floor(r() * 16), slats: 8 + Math.floor(r() * 14),
    };
    const b = buildDesign(design(params));
    const { W, L } = bed.SIZES[size];
    const boxes = b.parts.flatMap((p) => (p.shape === "item" ? [] : [{ p, b: worldBox(p) }]));
    const minZ = Math.min(...boxes.map((x) => x.b[4]));
    assert.ok(Math.abs(minZ) < 1e-9, `base not at Z 0: ${minZ}`);
    for (const { p, b: bx } of boxes) {
      assert.ok(bx[0] >= -1e-9 && bx[1] <= W + 1e-9 && bx[2] >= -1e-9 && bx[3] <= L + 1e-9, `${p.name} outside the bed`);
      assert.ok(bx[1] - bx[0] > 0 && bx[3] - bx[2] > 0 && bx[5] - bx[4] > 0, `${p.name} has no size`);
    }
    for (const a of ["headboard", "footboard"]) {
      const xs = boxes.filter((x) => x.p.role.startsWith(`${a}.picket.`)).map((x) => x.b[0]).sort((m, n) => m - n);
      assert.equal(xs.length, params.pickets);
      const gaps = [2, ...xs.map((x) => x + 1)].map((s, k) => (k < xs.length ? xs[k]! - s : W - 2 - s));
      assert.ok(Math.max(...gaps) - Math.min(...gaps) < 1e-9, "pickets not evenly spaced");
    }
    const sl = boxes.filter((x) => x.p.role.startsWith("slat.")).map((x) => x.b).sort((m, n) => m[2] - n[2]);
    for (let k = 1; k < sl.length; k++) assert.ok(sl[k]![2] >= sl[k - 1]![3] - 1e-9, "slats overlap");
    const cl = cutList(b.parts);
    const steelCount = cl.steel.reduce((n, l) => n + l.qty, 0);
    assert.equal(steelCount, b.parts.filter((p) => p.shape === "linear").length);
    built++;
  }
  assert.equal(built, 1000);
});

test("nothing the program writes for a bed has an em dash", () => {
  const b = buildDesign(design({ size: "king", finish: "raw-permalac" }));
  const text = JSON.stringify({ parts: b.parts, notes: b.notes, customer: b.customer, cut: cutList(b.parts) });
  assert.ok(!text.includes(String.fromCharCode(0x2014)), "em dash in output");
});

test("core holds no costs, rates, prices or margins (they are server-only)", () => {
  const dir = path.resolve(import.meta.dirname, "../src");
  const hits: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return walk(p);
    fs.readFileSync(p, "utf8").split("\n").forEach((line, i) => {
      if (/\$\s?\d|\b(cost|costs|price|prices|pricing|margin|rate|rates)\b/i.test(line)) hits.push(`${e.name}:${i + 1}: ${line.trim()}`);
    });
  });
  walk(dir);
  assert.deepEqual(hits, []);
});

test("customer notes: the bed's own words, every finish named, a design's lists replace the template's", () => {
  const b = buildDesign(design({ size: "queen", finish: "black-matte", head_h: 50 }));
  const c = b.customer!;
  assert.ok(c.spec.some((l) => l.includes("Queen")) && c.confirm.some((l) => l.includes('(50" shown)')), JSON.stringify(c));
  assert.ok(c.confirm.some((l) => l.includes("black powder coat, matte")), "finish in words");
  for (const finish of ["gold-satin", "black-matte", "raw-permalac"]) {
    const t = JSON.stringify(buildDesign(design({ size: "king", finish })).customer);
    assert.ok(!/gold-satin|black-matte|permalac|raw-permalac/i.test(t), `${finish}: no shop finish codes reach the customer: ${t}`);
  }
  const own = buildDesign(design({ size: "king", finish: "gold-satin" }, { drawing: { customer: { confirm: ["Colour of the slats."] } } })).customer!;
  assert.deepEqual(own.confirm, ["Colour of the slats."], "confirm replaced");
  assert.deepEqual(own.spec, buildDesign(design({ size: "king", finish: "gold-satin" })).customer!.spec, "spec kept");
});

test("drawing.customer is checked in plain words", () => {
  const bad = (customer: unknown, re: RegExp) =>
    assert.throws(() => checkDesign(design({ size: "king" }, { drawing: { customer } })), (e: unknown) => e instanceof Refusal && re.test((e as Error).message));
  bad([], /must be an object/);
  bad({ spec: "one line" }, /list of lines of text/);
  bad({ confirm: ["ok", ""] }, /list of lines of text/);
  bad({ price: ["x"] }, /not "price"/);
  assert.throws(() => checkDesign(design({ size: "king" }, { drawing: "x" })), /"drawing" must be an object/);
});

test("every size the customer reads is the finished bed's, also when a part is moved by hand (step 2.44g)", () => {
  const lines = (...moves: [string, [number, number, number]][]) =>
    buildDesign(design({ size: "king", finish: "gold-satin" }, { overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) })).customer!;
  const overall = (c: { spec: string[] }) => c.spec[0], fits = (c: { spec: string[] }) => c.spec[1], pickets = (c: { spec: string[] }) => c.spec[2];
  assert.equal(overall(lines()), `Overall 80" W x 85" L; headboard 44" tall, footboard 22" tall.`);
  // The boards' heights, in both places the customer reads them.
  const taller = lines(["headboard.top-rail", [0, 0, 6]], ["footboard.top-rail", [0, 0, 2.5]]);
  assert.equal(overall(taller), `Overall 80" W x 85" L; headboard 50" tall, footboard 24-1/2" tall.`);
  assert.deepEqual(taller.confirm.slice(1, 3), [`Headboard height (50" shown).`, `Footboard height (24-1/2" shown).`]);
  // The width and the length.
  assert.match(overall(lines(["headboard.post.L", [-2, 0, 0]]))!, /^Overall 82" W x 85" L; /);
  assert.match(overall(lines(["footboard.top-rail", [0, 3, 0]]))!, /^Overall 80" W x 88" L; /);
  // The clear height is that of the lowest thing under the bed; the posts and the plates at them are not under it.
  for (const part of ["spine", "side-rail.L", "headboard.bottom-rail"]) {
    const low = lines([part, [0, 0, -2]]);
    assert.ok(low.spec.includes(`10" clear under the bed.`), `${part}: ${low.spec.join("\n")}`);
    assert.ok(low.confirm.includes(`Clear height under the bed (10" shown).`), `${part}: ${low.confirm.join("\n")}`);
  }
  assert.ok(lines(["spine", [0, 0, 2]]).spec.includes(`12" clear under the bed.`), "the rails are the lowest then");
  // Pickets no longer evenly spaced: from the narrowest to the widest gap, never the middle.
  assert.match(pickets(lines())!, /, 3-1\/2" apart\.$/);
  assert.match(pickets(lines(["headboard.picket.3", [1, 0, 0]]))!, /, 2-1\/2" to 4-1\/2" apart\.$/);
  // A mattress that no longer goes in is not said to fit.
  assert.equal(fits(lines()), `Fits a King 76" x 80" mattress.`);
  assert.equal(fits(lines(["footboard.top-rail", [0, -4, 0]])), `Made for a King 76" x 80" mattress, but only 77" between the headboard and the footboard.`);
  assert.equal(fits(lines(["side-rail.L", [6, 0, 0]])), `Made for a King 76" x 80" mattress, but only 74" across the side rails.`);
  // The question about the mattress says the same as the line about it.
  const asks = (c: { confirm: string[] }) => c.confirm[0];
  assert.equal(asks(lines()), `Mattress size (King 76" x 80" shown).`);
  assert.equal(asks(lines(["footboard.top-rail", [0, -4, 0]])), `Mattress size (King 76" x 80", but only 77" between the headboard and the footboard shown).`);
  // Side rails that stand over the slats leave the room between them: a queen's 58-1/2 for a mattress of 60.
  const queen = buildDesign(design({ size: "queen", finish: "gold-satin" }, { overrides: ["side-rail.L", "side-rail.R"].map((part) => ({ part, move: [0, 0, 4] as [number, number, number], why: "test" })) })).customer!;
  assert.equal(fits(queen), `Made for a Queen 60" x 80" mattress, but only 58-1/2" between the side rails.`);
  // The boards pushed into each other: no room is true.
  const none = lines(["footboard.top-rail", [0, -85, 0]]);
  assert.equal(fits(none), `Made for a King 76" x 80" mattress, but the room between the headboard and the footboard is as drawn.`);
  assert.equal(asks(none), `Mattress size (King 76" x 80", but the room between the headboard and the footboard is as drawn).`);
  // A picket pushed into the post or into its neighbour, and one out of its board, leave no gap to give a number to.
  assert.match(pickets(lines(["headboard.picket.1", [-5, 0, 0]]))!, / on the footboard, as drawn\.$/);
  for (const move of [[0, 30, 0], [0, 0, 40], [-20, 0, 0]] as const) assert.match(pickets(lines(["headboard.picket.3", [...move]]))!, / on the footboard, as drawn\.$/, String(move));
  // Heights are from the floor the bed stands on, also when a post is let down under it, as the drawing beside them has it.
  const down = lines(["headboard.post.L", [0, 0, -5]]);
  assert.equal(overall(down), `Overall 80" W x 85" L; headboard 49" tall, footboard 27" tall.`);
  assert.ok(down.spec.includes(`17" clear under the bed.`), down.spec.join("\n"));
  const low = lines(["headboard.bottom-rail", [0, 0, -15]]);
  assert.ok(low.spec.includes("Clear height under the bed as drawn.") && low.confirm.includes("Clear height under the bed (as drawn)."), low.spec.join("\n"));
  // Slats that are not level with the rails are not said to be, nor one out from between them to rest there.
  assert.ok(lines().spec.includes("15 pine slats rest inside the side rails, level with the rail tops."));
  assert.ok(lines(["slat.4", [0, 0, 0.5]]).spec.includes("15 pine slats rest inside the side rails."));
  for (const move of [[50, 0, 0], [0, 0, 20], [0, 90, 0]] as const) assert.ok(lines(["slat.4", [...move]]).spec.includes("15 pine slats, as drawn."), String(move));
});

test("the shop's notes give the finished bed's sizes, also when a part is moved by hand (step 2.44h)", () => {
  const notes = (...moves: [string, [number, number, number]][]) =>
    buildDesign(design({ size: "king", finish: "gold-satin" }, { overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) })).notes;
  const SEE = " As drawn: see the elevations.";
  const [head, foot, rails, slats] = notes();
  assert.equal(head, "Headboard: 44 tall, 16 pickets 1x1 x 28, 3-1/2 [3.5294] clear between");
  assert.equal(notes(["headboard.top-rail", [0, 0, 6]])[0], "Headboard: 50 tall, 16 pickets 1x1 x 28, 3-1/2 [3.5294] clear between");
  assert.equal(notes(["headboard.top-rail", [0, 0, 6]])[1], foot);
  assert.equal(notes(["footboard.picket.3", [1, 0, 0]])[1], "Footboard: 22 tall, 16 pickets 1x1 x 6, 2-1/2 [2.5294] to 4-1/2 [4.5294] clear between");
  assert.equal(notes(["footboard.picket.3", [1, 0, 0]])[0], head);
  assert.equal(notes(["headboard.picket.3", [0, 30, 0]])[0], `Headboard: 44 tall, 16 pickets 1x1 x 28, spacing as drawn.${SEE}`);
  // The rails' height, and what is lowest under the bed.
  assert.match(rails!, / at 12-14" \(12" clear under the bed\)$/);
  assert.match(notes(["side-rail.L", [0, 0, 2]], ["side-rail.R", [0, 0, 2]])[2]!, / at 14-16" \(12" clear under the bed\)$/);
  assert.match(notes(["spine", [0, 0, -2]])[2]!, / at 12-14" \(10" clear under the bed\)$/);
  assert.match(notes(["side-rail.L", [0, 0, 2]])[2]!, / at the heights as drawn \(12" clear under the bed\)\. As drawn: see the elevations\.$/);
  assert.match(notes(["headboard.bottom-rail", [0, 0, -15]])[2]!, / at 15-17" \(clear height as drawn\)\. As drawn: see the elevations\.$/);
  // Slats that are not where they were made are not said to be.
  assert.match(slats!, /, loose on 1x1x1\/8 angle ledgers inside the rails, flush with the rail tops$/);
  assert.match(notes(["side-rail.L", [0, 0, 0.5]])[3]!, /, loose on 1x1x1\/8 angle ledgers inside the rails$/);
  assert.match(notes(["slat.4", [0, 0, 0.5]])[3]!, /, placed as drawn\. As drawn: see the elevations\.$/);
  assert.match(notes(["slat.4", [50, 0, 0]])[3]!, /, placed as drawn\. As drawn: see the elevations\.$/);
  // A post let down under the floor: every height is off the floor the bed then stands on.
  const down = notes(["headboard.post.L", [0, 0, -5]]);
  assert.match(down[0]!, /^Headboard: 49 tall, /);
  assert.match(down[2]!, / at 17-19" \(17" clear under the bed\)$/);
});

test("a build writes the shop's notes only for who reads them (step 2.44h)", () => {
  // A website's answer builds hundreds of beds to find the nearest size that works, and reads no note: measuring them each time made it three times as slow.
  const d = design({ size: "king", finish: "gold-satin" });
  for (const b of [buildDesign(d), buildAround(d)]) {
    assert.equal(typeof Object.getOwnPropertyDescriptor(b, "notes")!.get, "function");
    assert.match(b.notes[0]!, /^Headboard: \d+ tall/);
  }
});
