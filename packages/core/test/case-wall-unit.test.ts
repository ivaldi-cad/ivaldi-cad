// The Client E master vanity wall v2 (signed 8 Dec), its wall unit: a 77 x 12 post frame floor to 104 behind the vanity,
// two mirror doors over three steel shelves each, an open cubby column with two walnut shelves, a cubby band over the
// mirrors, side panels below and above the counter, and the plain walnut crown as drawn (Dave, 9 Dec). Every Fusion body
// is matched by name and box except the differences Dave OK'd (KNOWN-DIFFERENCES), the four ledgers under the walnut cubby
// shelves the file does not draw (Dave, 10 Dec: "All shelves get welded in place"), the 16 front and back ledgers it does not
// draw either (Dave, 11 Dec: "Yes, every shelf"), and three Dave left to Claude's judgement for now (9 Dec night; confirmed 10 Dec, in KNOWN-DIFFERENCES), each pinned below.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, compareToGolden, cutList, goldenParts, Refusal, worldBox, type GoldenPart, type Part } from "../src/index.ts";

const DIR = path.resolve(import.meta.dirname, "../../../goldens/case-goods");
const all = JSON.parse(fs.readFileSync(path.join(DIR, "Client_E_-_Master_Vanity_Wall_77x36_v2.json"), "utf8")) as { comp: string; name: string; bb: number[] }[];
// The wall unit: its own components and the two handles on its doors (the vanity's stand under 40").
const wallRows = all.filter((r) => /^Wall Unit/.test(r.comp) || (r.comp === "Stainless Handle" && r.bb[5]! > 40));
// Fusion's words for ours, names only (every box is compared as drawn): the dividers and the crown carry their sizes in ours
// (R50), and a cubby shelf between dividers of 16 ga (0.0598) is 12.9402 where Fusion's 0.06 sheet made it 12.94.
const NAMES: [RegExp, string][] = [
  [/^16ga Divider (L|R) \(mirror bay \/ cubbies\)$/, "16ga Wall Unit Divider $1 7.9375x64.9402"],
  [/^Walnut Cubby Shelf 12\.94x8x1\.5/, "Walnut Cubby Shelf 12.9402x8x1.5"],
  [/^Walnut Crown Front Fascia /, "Walnut Crown Front Fascia 76.5x3x0.75 "], [/^Walnut Crown Side Fascia (L|R) /, "Walnut Crown Side Fascia $1 12x3x0.75 "],
  [/^Walnut Crown Cap /, "Walnut Crown Cap 78x13.5x0.75 "],
  [/^Body2$/, "Body1"], // the handle's two posts
];
const golden = goldenParts(wallRows, { translate: [0, 0, 0], stripCopySuffix: true, mergeAngleBodies: false, drop: [] })
  .map((g) => ({ ...g, name: NAMES.reduce((n, [re, to]) => n.replace(re, to), g.name) }));

const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 }, about: "front overflow, no faucet hole" };
// The steel shelves' tops as drawn (each on its ledger at 51, 64, 77, 16 ga on top); the walnut cubby shelves' tops (z 54 and 72 plus 1-1/2).
const WALL = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
const VANITY_WALL = {
  W: 77, D: 24, H: 36, gusset_x: [5, 38.5, 72], finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5", side_panels: "wood", back: "open", dividers: true,
  bays: [{ w: 23, door: { hinge: "L" }, sink: SINK }, { w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } }, { w: 23, door: { hinge: "R" }, sink: SINK }], wall_unit: WALL,
};
const build = (p: Record<string, unknown> = VANITY_WALL) => caseGoods.build(p);
const refuses = (wall: unknown, re: RegExp) => assert.throws(() => build({ ...VANITY_WALL, wall_unit: wall }), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));
const handleName = /^Stainless Handle - .* - (post|bar)/;
const ours = (): Part[] => build().parts.filter((p) => p.role.startsWith("wall.")).map((p) => p.shape === "item" && p.bodies
  ? { ...p, bodies: p.bodies.map((b) => ({ ...b, name: handleName.test(b.name) ? ({ post: "Body1", bar: "Body3" } as const)[b.what as "post" | "bar"] : b.name })) } : p) as Part[];

// OK'd 8 Dec (goldens/KNOWN-DIFFERENCES.md): the side panels' boards (angle OD - 5/8), the mirrors (sized as glass, 1/4 kept), the
// mirror bay shelves and the cubby floors (1/8 under the depth; 1/4 off a side or a divider, DECISIONS 2026-12-08), and from the shop
// PDF over the model the 80 mm hinge (R52) and the door catches it lists as "NOT IN MODEL" (here on the shelves, R59).
const OKD_GOLDEN = /^(Walnut Plank 3\/4 |Mirror 1\/4 |16ga Shelf Mirror Bay |16ga Cubby Floor over Mirror |Hinge X-04838 )/;
const okdOurs = (p: Part) => /^(Walnut Plank 3\/4 |16ga Shelf Mirror Bay |16ga Cubby Floor over Mirror )/.test(p.name) || /^wall\.door\..*\.mirror$/.test(p.role)
  || /^wall\.door\..*\.(hinge|magnet)/.test(p.role);

test("the frozen vanity wall golden: 116 of its bodies are the wall unit and the handles on its doors", () => {
  assert.equal(wallRows.length, 116);
});

test("Client E's wall unit: every Fusion body matched by name and box, its 12 shelf ledgers included, but the OK'd, the cubby shelves' ledgers and the three 9 Dec picks Dave confirmed on 10 Dec", () => {
  const want: GoldenPart[] = golden.filter((g) => !OKD_GOLDEN.test(g.name));
  const c = compareToGolden(ours().filter((p) => !okdOurs(p)), want, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // Dave, 2026-12-10 ("All shelves get welded in place"): the walnut cubby shelves on welded ledgers too, which the file does not draw.
    ...Array.from({ length: 4 }, () => "extra 1x1x1/8 Angle Shelf Ledger Cubby Walnut 6"),
    // Every shelf also on a ledger along its front and back (Dave 2026-12-11), 2 short of the space (R42; Dave 2026-12-11, "2 short, as R42"; was wall to wall)
    ...["Mirror Bay L", "Mirror Bay R"].flatMap((b) => ["Front", "Back"].flatMap((e) => Array.from({ length: 3 }, () => `extra 1x1x1/8 Angle Shelf Ledger ${b} ${e} 26.9701`))),
    ...["Front", "Back"].flatMap((e) => Array.from({ length: 2 }, () => `extra 1x1x1/8 Angle Shelf Ledger Cubby Walnut ${e} 10.9402`)),
    // Pick 1a (Dave 9 Dec night, confirmed 10 Dec): the straps follow the OK'd side panels (R36), 3/16 in from Fusion's, as Dave OK'd on the vanity's (9 Dec).
    ...["Side L Lower", "Side L Upper", "Side R Lower", "Side R Upper"].flatMap((s) => [`box 1/8x1.5 Strap Bottom - Wall Unit ${s} 7.625`, `box 1/8x1.5 Strap Top - Wall Unit ${s} 7.625`]),
    // Pick 2a (confirmed 10 Dec): the side rails as the model drew them (2x2 at the floor and counter, 2x1 at the top); the sheet says 2x1 and 1x1.
    "extra 2x1 Side L Top Rail 8", "extra 2x1 Side R Top Rail 8", "extra 2x2 Side L Bottom Rail 8", "extra 2x2 Side L Counter Rail 8", "extra 2x2 Side R Bottom Rail 8", "extra 2x2 Side R Counter Rail 8",
    "missing 1x1 Side L Top Rail 8", "missing 1x1 Side R Top Rail 8", "missing 2x1 Side L Bottom Rail 8", "missing 2x1 Side L Counter Rail 8", "missing 2x1 Side R Bottom Rail 8", "missing 2x1 Side R Counter Rail 8",
    // Pick 3a (confirmed 10 Dec): the floor at the counter 1/4 off each side (R42), 70-1/2; drawn 71. Its depth, 7-7/8, is OK'd (8 Dec).
    "extra 16ga Wall Unit Floor 70.5x7.875", "missing 16ga Wall Unit Floor at the counter 71x8",
  ].sort());
  assert.equal(c.goldenCount, 116 - 12 - 4 - 2 - 6 - 2); // less the 12 boards, 4 hinges, 2 mirrors, 6 shelves and 2 cubby floors (OK'd)
  assert.equal(c.matched, c.goldenCount - 8 - 6 - 1); // all but the straps, the side rails and the floor: the 12 ledgers match
});

test("the OK'd parts are built to the rules Dave picked: mirrors as glass, shelves and cubby floors 1/4 off a side or a divider and 1/8 under the depth", () => {
  const b = build();
  const mirror = b.parts.filter((p) => /^wall\.door\..*\.mirror$/.test(p.role));
  assert.deepEqual(mirror.map((p) => p.name), ["1/4 mirror 23-7/8 x 49-7/8", "1/4 mirror 23-7/8 x 49-7/8"]);
  const sh = b.parts.filter((p) => p.role.startsWith("wall.shelf.") || p.role.startsWith("wall.cubbyfloor."));
  assert.equal(sh.length, 8);
  for (const p of sh) assert.match(p.name, /28\.4701x7\.875$/);
  const hinges = b.parts.filter((p) => /^wall\.door\..*\.hinge/.test(p.role));
  assert.equal(hinges.length, 4); // two on each 52-1/2 door (R52: a third only over 60")
  assert.ok(b.notes.some((n) => /Mirror Door L: .* magnet catching on the shelf at 64-1\/16/.test(n)), "the catch closes on the middle shelf (R59)");
  assert.equal(b.parts.filter((p) => /^wall\.door\..*\.tab$/.test(p.role)).length, 0, "no tab: the shelf is the catch plate (R59)");
});

// Every shelf on four angle ledgers (Dave 2026-12-11, in a popup: "Yes, every shelf"), as every case shelf: the two end ledgers
// and one along its front and one along its back, 1 short of each wall (side post or divider; R42, Dave 2026-12-11, "2 short, as R42"), in the inch the end ledgers leave at the
// front and back of the 8 between the posts, the top at the shelf's underside. The walnut cubby shelves sit on the same angle.
test("each wall unit shelf on four ledgers: the ends front to back, the front and back 2 short of the space (R42)", () => {
  const ps = build().parts;
  const box = (role: string) => {
    const p = ps.find((q) => q.role === role);
    assert.ok(p && p.shape !== "item", `no ${role}`);
    return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
  };
  const named = (role: string) => ps.find((q) => q.role === role)!.name;
  assert.deepEqual(box("wall.ledger.1.1.L"), [3, 4, 27, 33, 50.0002, 51.0002]);
  assert.deepEqual(box("wall.ledger.1.1.F"), [4, 30.9701, 26, 27, 50.0002, 51.0002]);
  assert.deepEqual(box("wall.ledger.1.1.B"), [4, 30.9701, 33, 34, 50.0002, 51.0002]);
  assert.deepEqual(box("wall.ledger.3.3.F"), [46.0299, 73, 26, 27, 76.0002, 77.0002]);
  assert.deepEqual(box("wall.woodledger.2.1.F"), [33.0299, 43.9701, 26, 27, 53, 54]);
  assert.deepEqual(box("wall.woodledger.2.2.B"), [33.0299, 43.9701, 33, 34, 71, 72]);
  assert.equal(named("wall.ledger.1.1.F"), "1x1x1/8 Angle Shelf Ledger Mirror Bay L Front 26.9701");
  assert.equal(named("wall.ledger.3.2.B"), "1x1x1/8 Angle Shelf Ledger Mirror Bay R Back 26.9701");
  assert.equal(named("wall.woodledger.2.1.F"), "1x1x1/8 Angle Shelf Ledger Cubby Walnut Front 10.9402");
  for (const p of ps.filter((q) => /^wall\.(wood)?ledger\.\d+\.\d+\.[FB]$/.test(q.role))) assert.equal(p.stock, "angle 1x1x1/8", p.name);
  assert.equal(ps.filter((p) => /^wall\.(wood)?ledger\./.test(p.role)).length, 32); // 8 shelves, 4 each
});

test("the wall unit's cut list: mirrors bought by Brandon, the crown and cubby shelves in walnut, nothing over a stick", () => {
  const cl = cutList(build().parts);
  assert.deepEqual(cl.hardware.filter((l) => /mirror/.test(l.item)).map((l) => [l.qty, l.orderedBy]), [[2, "Brandon"]]);
  assert.ok(cl.wood.some((l) => /Crown/.test(l.where)));
  assert.ok(cl.steel.some((l) => /2x2/.test(l.member) && l.length === 104), "4 posts 104 long");
  const b = build();
  assert.ok(b.notes.some((n) => /^Wall unit: 77 x 12, posts floor to 104, a plain walnut crown to 107-3\/4 \(profile not picked\)/.test(n)), b.notes.join("\n"));
  assert.ok(b.notes.some((n) => /side rails .* as the model drew them \(the shop's sheet names them 2x1 and 1x1\)\.$/.test(n)));
  assert.ok(!b.notes.some((n) => /side rails.*CONFIRM/.test(n)), "the side rails are picked (2a)");
});

test("the wall unit refuses what it cannot build, in plain words", () => {
  refuses({ ...WALL, d: 4 }, /more than 4" deep/);
  refuses({ ...WALL, mid: 40 }, /no room for a door/);
  refuses({ ...WALL, h: 92 }, /under its mid rail/);
  refuses({ ...WALL, bays: [{ w: 27, door: { hinge: "L" } }, { w: 11 }, { w: 26, door: { hinge: "R" } }] }, /add up to 72"/);
  refuses({ ...WALL, bays: [{ w: 30, door: { hinge: "L" } }, { w: 7 }, { w: 26, door: { hinge: "R" } }] }, /widest single door is 30" \(R58\)/);
  refuses({ ...WALL, bays: [{ w: 26, door: { hinge: "L", fill: "wood" } }, { w: 11 }, { w: 26, door: { hinge: "R" } }] }, /no setting called "fill"\. Its fill is a 1\/4 mirror/);
  refuses({ ...WALL, bays: [{ w: 26, door: { hinge: "L" } }, { w: 11, shelves: [60] }, { w: 26, door: { hinge: "R" } }] }, /is open: its shelves are the top's wood/);
  refuses({ ...WALL, bays: [{ w: 26, door: { hinge: "L" }, shelves: [95] }, { w: 11 }, { w: 26, door: { hinge: "R" } }] }, /a shelf at 95" is outside the bay/);
  refuses({ ...WALL, crown: "ogee" }, /"crown" is "plain"/);
  refuses({ ...WALL, top: 1 }, /no setting called "top"/);
  assert.throws(() => build({ ...VANITY_WALL, hutch: { d: 7, h: 84, shelves: [] } }), (e: unknown) => e instanceof Refusal && /both a hutch .* and a wall unit .* not decided/.test(e.message));
});

test("without a wall unit the vanity builds exactly as before", () => {
  const { wall_unit: _, ...base } = VANITY_WALL;
  const a = build(base).parts.map((p) => p.name);
  const b = build().parts.filter((p) => !p.role.startsWith("wall.")).map((p) => p.name);
  assert.deepEqual(b, a);
});
