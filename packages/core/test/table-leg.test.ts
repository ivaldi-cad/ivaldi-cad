// The leg table (table.leg@1): coffee, end and sofa tables on legs, as Dave decided them on 11 Dec 2026
// (DECISIONS.md, "Leg tables 1" to "Leg tables 7"). Shop numbers pinned as literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, intentOf } from "../src/build.ts";
import { cutList } from "../src/cutlist.ts";
import { Refusal, SCHEMA } from "../src/design.ts";
import { worldBox, type Part, type SheetPart } from "../src/part.ts";
import { CATALOGUE, shownName } from "../src/catalogue.ts";
import * as table from "../src/templates/table-leg.ts";

const isSolid = (p: Part): p is Exclude<Part, { shape: "item" }> => p.shape !== "item";
const build = (params: Record<string, unknown> = {}) => table.build(params);
const box = (parts: Part[]) => {
  const bs = parts.filter(isSolid).map(worldBox);
  return [0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? Math.max(...bs.map((b) => b[i]!)) : Math.min(...bs.map((b) => b[i]!))));
};
const near = (a: number, b: number, what: string, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const steel = (parts: Part[]) => cutList(parts).steel.map((l) => `${l.qty}x ${l.member} ${l.lengthText} ${l.cut}`);
const qty = (parts: Part[], stock: string) => parts.filter((p) => p.stock === stock).reduce((n, p) => n + (p.shape === "item" ? p.qty : 1), 0);
const refused = (params: Record<string, unknown>, words: RegExp) =>
  assert.throws(() => build(params), (e: unknown) => e instanceof Refusal && words.test(e.message), JSON.stringify(params));
const role = (parts: Part[], r: string) => { const p = parts.find((x) => x.role === r); assert.ok(p, r); return p!; };

test("each kind's defaults: coffee 48 x 24 x 18, end 24 x 24 x 21-1/2, sofa 120 x 16 x 35, base at Z = 0", () => {
  for (const [kind, L, D, H] of [["coffee", 48, 24, 18], ["end", 24, 24, 21.5], ["sofa", 120, 16, 35]] as const) {
    const b = box(build({ kind }).parts);
    near(b[1]! - b[0]!, L, `${kind} length`);
    near(b[3]! - b[2]!, D, `${kind} depth`);
    near(b[4]!, 0, `${kind} floor`);
    near(b[5]!, H, `${kind} height`);
    near(b[0]!, 0, `${kind} left end of the top at X = 0`);
    near(b[2]!, 0, `${kind} front of the top at Y = 0`);
  }
  // Left out, the kind is a coffee table.
  assert.deepEqual(box(build().parts), box(build({ kind: "coffee" }).parts));
});

test("coffee table: legs 14-3/8 (under their 1/8 caps), frame 46 x 22 mitred, a low frame 42 x 18 at 1-1/2, ledgers 40 and 16", () => {
  const { parts } = build({ kind: "coffee" });
  assert.deepEqual(steel(parts), [
    "4x 2x2 tube 14-3/8 90/90",
    "2x 2x1 tube 46 45/45",
    "2x 2x1 tube 22 45/45",
    "2x 2x1 tube 42 90/90",
    "2x 2x1 tube 18 90/90",
    "2x 1x1x1/8 angle 40 90/90",
    "2x 1x1x1/8 angle 16 90/90",
  ]);
  // Every saw line carries its cut (R64).
  for (const l of cutList(parts).steel) assert.match(l.cut, /^(45\/45|90\/90)$/);
  // The top frame: 2x1 on edge (2 tall, 1 wide), directly under the top, outer faces flush with the legs'.
  const front = worldBox(role(parts, "frame.rail.front") as never);
  assert.deepEqual(front.map((x) => Math.round(x * 1e6) / 1e6), [1, 47, 1, 2, 14.5, 16.5]);
  const leg = worldBox(role(parts, "frame.leg.FL") as never);
  assert.deepEqual(leg.map((x) => Math.round(x * 1e6) / 1e6), [1, 3, 1, 3, 0, 14.375]);
  // The low frame: its bottom 1-1/2 off the floor, 2x1 rails between the legs, 90/90.
  const low = worldBox(role(parts, "low.rail.front") as never);
  assert.deepEqual(low.map((x) => Math.round(x * 1e6) / 1e6), [3, 45, 1, 3, 1.5, 2.5]);
});

test("coffee table: a 1-1/2 walnut butcher block shelf 41-1/2 x 17-7/8 between the legs on four ledgers, never notched", () => {
  const { parts } = build({ kind: "coffee" });
  const shelf = role(parts, "shelf.low");
  assert.equal(shelf.shape, "panel");
  assert.equal(shelf.stock, "walnut butcher block 1.5");
  const b = worldBox(shelf as never);
  // 1/4 off the legs at each end (R42, Brandon 18 Nov), 1/8 under the depth between the legs.
  near(b[0]!, 3.25, "shelf left");
  near(b[1]!, 44.75, "shelf right");
  near(b[1]! - b[0]!, 41.5, "shelf length");
  near(b[3]! - b[2]!, 17.875, "shelf depth");
  near(b[2]!, 3, "shelf front edge at the front legs' inside face");
  near(b[4]!, 2.5, "shelf on the ledgers, at the low frame's top");
  const wood = cutList(parts).wood.map((l) => `${l.qty}x ${l.part} ${l.sizeText}`);
  assert.deepEqual(wood, ["1x Black Walnut Butcher Block panel, lengthwise 48 x 24 x 1-1/2", "1x Black Walnut Butcher Block panel, lengthwise 41-1/2 x 17-7/8 x 1-1/2"]);
  // Four ledgers, their tops at the shelf's underside.
  const ledgers = parts.filter((p) => p.role.startsWith("ledger.low."));
  assert.equal(ledgers.length, 4);
  for (const l of ledgers) near(worldBox(l as never)[5]!, 2.5, `${l.name} top`);
  assert.equal(qty(parts.filter((p) => p.role === "shelf-screws"), "screw GRK 1-1/4 T15"), 4, "4 screws up through the ledgers (Dave 2026-12-11)");
});

test("coffee table: 10 gussets (3 on each long rail, 2 on each short), 20 GRK screws in the top and 4 in the shelf, 4 leg plugs", () => {
  const { parts } = build({ kind: "coffee" });
  const g = parts.filter((p): p is SheetPart => p.shape === "sheet" && p.role.startsWith("top.gusset."));
  const on = (s: string) => g.filter((p) => p.role.startsWith(`top.gusset.${s}.`)).length;
  assert.deepEqual([on("front"), on("back"), on("left"), on("right")], [3, 3, 2, 2]);
  for (const p of g) { assert.equal(p.stock, "sheet 11ga"); assert.equal(p.outline?.id, "top gusset"); }
  // Flush under the top, long edge on the rail's inside face.
  for (const p of g) near(worldBox(p)[5]!, 16.5, `${p.name} top`);
  assert.equal(qty(parts, "screw GRK 1-1/4 T15"), 24);
  assert.equal(qty(parts, "leg plug 2x2"), 4);
  // Spaced evenly with half a pitch at each end: on the 44 between the side rails, at 7-1/3, 22, 36-2/3 in.
  const xs = g.filter((p) => p.role.startsWith("top.gusset.front.")).map((p) => { const b = worldBox(p); return (b[0] + b[1]) / 2; });
  [2 + 44 / 6, 24, 46 - 44 / 6].forEach((x, i) => near(xs[i]!, x, `front gusset ${i + 1}`, 1e-6));
});

test("the top: 1-1/2 butcher block, 1 in over the frame and the legs all round, grain along the length, eased 1/8", () => {
  for (const kind of ["coffee", "end", "sofa"]) {
    const { parts } = build({ kind });
    const t = worldBox(role(parts, "top.slab") as never);
    const legs = parts.filter((p) => p.role.startsWith("frame.leg.")).map((p) => worldBox(p as never));
    const lx0 = Math.min(...legs.map((b) => b[0])), lx1 = Math.max(...legs.map((b) => b[1])), ly0 = Math.min(...legs.map((b) => b[2])), ly1 = Math.max(...legs.map((b) => b[3]));
    for (const [what, x] of [["left", lx0 - t[0]], ["right", t[1] - lx1], ["front", ly0 - t[2]], ["back", t[3] - ly1]] as const) near(x, 1, `${kind} ${what} overhang`);
    near(t[5] - t[4], 1.5, `${kind} top thickness`);
    const top = role(parts, "top.slab");
    assert.ok(top.shape === "panel" && top.grain === "lengthwise" && top.w >= top.h);
    assert.match(top.where, /eased 1\/8/);
  }
});

test("a 2 or 3 in top: the legs come down by its extra thickness, the height stays", () => {
  for (const t of [2, 3]) {
    const { parts } = build({ kind: "coffee", top_t: t });
    near(box(parts)[5]!, 18, `${t} top height`);
    const top = role(parts, "top.slab");
    assert.equal(top.stock, `walnut butcher block ${t}`);
    const leg = role(parts, "frame.leg.FL");
    assert.ok(leg.shape === "linear");
    near(leg.length, 18 - t - 2 - 0.125, `${t} leg, under its 1/8 cap`);
  }
  refused({ top_t: 2.5 }, /1-1\/2, 2 or 3/);
});

test("end table: no lower level, 10 gussets, legs 17-7/8", () => {
  const { parts } = build({ kind: "end" });
  assert.deepEqual(steel(parts), ["4x 2x2 tube 17-7/8 90/90", "4x 2x1 tube 22 45/45"]);
  assert.equal(parts.filter((p) => p.role.startsWith("top.gusset.")).length, 10);
  assert.equal(parts.some((p) => p.role.startsWith("low.") || p.role.startsWith("shelf.") || p.role.startsWith("stretcher.")), false);
});

test("sofa table: one 2x1 cross rail in the middle (two 57-1/2 spans, none over 60), a 2x2 spine stretcher 6 off the floor", () => {
  const { parts, notes } = build({ kind: "sofa" });
  assert.deepEqual(steel(parts), [
    "1x 2x2 tube 114 90/90",
    "4x 2x2 tube 31-3/8 90/90",
    "2x 2x2 tube 10 90/90",
    "2x 2x1 tube 118 45/45",
    "2x 2x1 tube 14 45/45",
    "1x 2x1 tube 12 90/90",
  ]);
  const cross = parts.filter((p) => p.role.startsWith("frame.cross."));
  assert.equal(cross.length, 1);
  const c = worldBox(cross[0] as never);
  near((c[0] + c[1]) / 2, 60, "cross rail at the middle");
  near(c[5], 33.5, "cross rail flush with the frame top");
  near(c[1] - c[0], 1, "cross rail 1 wide (2x1 on edge)");
  near(c[5] - c[4], 2, "cross rail 2 tall");
  // The stretcher: end rails between each pair of legs and the spine between them, their bottom 6 off the floor.
  for (const r of ["stretcher.end.L", "stretcher.end.R", "stretcher.spine"]) near(worldBox(role(parts, r) as never)[4], 6, `${r} bottom`);
  const spine = worldBox(role(parts, "stretcher.spine") as never);
  near((spine[2] + spine[3]) / 2, 8, "spine down the middle");
  // Gussets: about one per 2 ft of rail, rounded up in each open span (3 a span, 6 a long rail), 2 on each short rail.
  const on = (s: string) => parts.filter((p) => p.role.startsWith(`top.gusset.${s}.`)).length;
  assert.deepEqual([on("front"), on("back"), on("left"), on("right")], [6, 6, 2, 2]);
  assert.equal(qty(parts, "screw GRK 1-1/4 T15"), 32);
  assert.ok(notes.some((n) => /57-1\/2/.test(n)), notes.join("\n"));
});

test("a longer sofa table takes as many cross rails as keep every span 60 or under", () => {
  // 180 long: frame 178, 176 between the end rails; two cross rails give three spans of 58.
  const { parts } = build({ kind: "sofa", L: 180 });
  assert.equal(parts.filter((p) => p.role.startsWith("frame.cross.")).length, 2);
  // 60 long: 56 between the end rails, no cross rail.
  assert.equal(build({ kind: "sofa", L: 60 }).parts.filter((p) => p.role.startsWith("frame.cross.")).length, 0);
});

test("the lower level is a setting: none, a wood shelf, a 2x2 spine stretcher or a 16 ga steel shelf on ledgers", () => {
  const coffeeSteel = build({ kind: "coffee", lower: "steel" }).parts;
  const s = role(coffeeSteel, "shelf.low");
  assert.ok(s.shape === "sheet" && s.stock === "sheet 16ga");
  const b = worldBox(s as never);
  near(b[5], 2.5, "steel shelf top flush with the low frame's top");
  near(b[1] - b[0], 41.5, "steel shelf length");
  near(b[3] - b[2], 17.875, "steel shelf depth");
  assert.equal(coffeeSteel.filter((p) => p.role.startsWith("ledger.low.")).length, 4);
  const lc = cutList(coffeeSteel).laser;
  assert.ok(lc.some((l) => l.material === "16 ga" && /41-1\/2 x 17-7\/8/.test(l.sizeText)), JSON.stringify(lc));
  assert.equal(build({ kind: "coffee", lower: "none" }).parts.some((p) => p.role.startsWith("low.")), false);
  const st = build({ kind: "coffee", lower: "stretcher", stretcher_z: 4 }).parts;
  near(worldBox(role(st, "stretcher.spine") as never)[4], 4, "stretcher_z");
  const shelfLow = build({ kind: "sofa", lower: "shelf", low_z: 3 }).parts;
  near(worldBox(role(shelfLow, "low.rail.front") as never)[4], 3, "low_z");
  // The sweep (11 Dec): a steel shelf's ledgers hang under the low frame's top by the sheet; on a low frame on the floor they
  // would reach 0.060 under it. Refused in plain words; at low_z 1/16 they clear it, and nothing goes under the floor.
  refused({ kind: "end", lower: "steel", low_z: 0 }, /ledgers.*floor.*low_z/);
  const atSixteenth = build({ kind: "end", lower: "steel", low_z: 0.0625 }).parts;
  assert.ok(Math.min(...atSixteenth.filter((p) => p.shape !== "item").map((p) => worldBox(p as never)[4])) >= 0);
  assert.equal(Math.min(...build({ kind: "coffee", lower: "shelf", low_z: 0 }).parts.filter((p) => p.shape !== "item").map((p) => worldBox(p as never)[4])), 0);
});

test("1.5x1.5 legs and frame on a coffee or end table; refused on a sofa table in plain words", () => {
  const { parts } = build({ kind: "coffee", legs: "1.5x1.5" });
  assert.deepEqual(steel(parts), [
    "2x 1.5x1.5 tube 46 45/45",
    "2x 1.5x1.5 tube 22 45/45",
    "2x 1.5x1.5 tube 43 90/90",
    "2x 1.5x1.5 tube 19 90/90",
    "4x 1.5x1.5 tube 14-7/8 90/90",
    "2x 1x1x1/8 angle 41 90/90",
    "2x 1x1x1/8 angle 17 90/90",
  ]);
  assert.equal(qty(parts, "leg plug 1.5x1.5"), 4);
  assert.equal(qty(parts, "leg plug 2x2"), 0);
  build({ kind: "end", legs: "1.5x1.5" });
  refused({ kind: "sofa", legs: "1.5x1.5" }, /sofa table takes 2x2 legs.*small tables.*1\.1/);
});

test("unknown settings and bad values are refused in plain words", () => {
  refused({ colour: "red" }, /The leg table has no setting called "colour"/);
  refused({ kind: "dining" }, /Pick the kind of table: coffee, end or sofa/);
  refused({ lower: "drawer" }, /Pick the lower level: none, shelf, stretcher or steel/);
  refused({ legs: "3x3" }, /Pick the legs: 2x2 or 1.5x1.5/);
  refused({ top_wood: "walnut slab 1.5" }, /butcher block/);
  refused({ L: "48" }, /"L" is inches/);
  refused({ kind: "end", low_z: 2 }, /low_z.*no low frame/);
  refused({ kind: "coffee", stretcher_z: 6 }, /stretcher_z.*no stretcher/);
  refused({ kind: "coffee", L: 72 }, /over 60.*sofa table/);
  refused({ D: 30, L: 24 }, /longer than it is deep|L is the long side/);
  refused({ kind: "coffee", H: 6 }, /too low/);
  refused({ finish: "chrome" }, /Pick a finish/);
  refused({ finish: "powder-coat" }, /colour/);
});

test("finish: raw HRPO with Permalac satin by default (R5), a house finish or a named powder coat; the wood from the catalogue", () => {
  const leg = role(build().parts, "frame.leg.FL");
  assert.equal(leg.finish, "raw-permalac");
  const red = role(build({ finish: "powder-coat", color: "red" }).parts, "frame.leg.FL");
  assert.equal(red.color, "red");
  const oak = build({ top_wood: "white oak butcher block 1.5" }).parts;
  assert.equal(role(oak, "top.slab").stock, "white oak butcher block 1.5");
  assert.equal(role(oak, "shelf.low").stock, "white oak butcher block 1.5");
});

test("registered: buildDesign, intentOf, the catalogue and its shown name", () => {
  const d = { schema: SCHEMA, customer: "House template", job: "Sample", item: "Coffee table", version: "v1", qty: 1, template: table.ID, params: { kind: "sofa" }, overrides: [] };
  assert.equal(buildDesign(d).parts.length, build({ kind: "sofa" }).parts.length);
  const it = intentOf(d);
  assert.ok(it.choices.includes("kind:sofa"));
  assert.ok(it.expects.includes("stretcher.spine"));
  assert.ok(intentOf({ template: table.ID, params: {} }).expects.includes("shelf.low"));
  assert.ok(CATALOGUE[table.ID]);
  assert.equal(shownName(table.ID, { kind: "sofa" }), "Sofa Table");
  assert.equal(shownName(table.ID, {}), "Coffee Table");
  assert.equal(shownName(table.ID, { kind: "end" }), "End Table");
});

test("no em dash in anything the template writes", () => {
  const EM = String.fromCharCode(0x2014);
  for (const kind of ["coffee", "end", "sofa"]) {
    const b = build({ kind });
    assert.ok(!JSON.stringify(b).includes(EM), kind);
  }
  assert.ok(!JSON.stringify(table.LIMITS).includes(EM));
});

test("leg tops (Dave 2026-12-11, Leg tables sign-off): a 1/8 laser end cap welded on each open leg top, flush with the OD, the leg 1/8 shorter", () => {
  for (const [params, s, legLen] of [[{ kind: "coffee" }, 2, 14.375], [{ kind: "end" }, 2, 17.875], [{ kind: "sofa" }, 2, 31.375], [{ kind: "end", legs: "1.5x1.5" }, 1.5, 18.375]] as const) {
    const { parts } = build(params);
    const caps = parts.filter((p) => /^frame\.leg\.(FL|FR|BL|BR)\.cap$/.test(p.role)) as SheetPart[];
    assert.equal(caps.length, 4, JSON.stringify(params));
    for (const c of caps) {
      assert.equal(c.shape, "sheet");
      assert.equal(c.stock, "plate 1/8");
      assert.equal(c.process, "laser");
      assert.deepEqual([c.w, c.h], [s, s]);
      const leg = worldBox(role(parts, c.role.replace(/\.cap$/, "")) as never), cb = worldBox(c as never);
      near(leg[5] - leg[4], legLen, `${c.role} leg length`);
      near(cb[4], leg[5], `${c.role} sits on the leg`);
      near(cb[5], leg[5] + 0.125, `${c.role} 1/8 thick, under the frame`);
      near(cb[0], leg[0], `${c.role} flush`); near(cb[1], leg[1], `${c.role} flush`); near(cb[2], leg[2], `${c.role} flush`); near(cb[3], leg[3], `${c.role} flush`);
    }
  }
});

test("wood shelf (Dave 2026-12-11): 4 GRK screws up through the ledgers, 1/8 under; none on a table without a wood shelf", () => {
  const { parts, notes } = build({ kind: "coffee" });
  const sc = parts.find((p) => p.role === "shelf-screws");
  assert.ok(sc && sc.shape === "item" && sc.qty === 4 && sc.stock === "screw GRK 1-1/4 T15", JSON.stringify(sc));
  assert.ok(!notes.some((n) => /not set yet/.test(n)), notes.join("\n"));
  for (const p of [{ kind: "end" }, { kind: "sofa" }, { kind: "coffee", lower: "steel" }]) assert.equal(build(p).parts.some((x) => x.role === "shelf-screws"), false, JSON.stringify(p));
});
