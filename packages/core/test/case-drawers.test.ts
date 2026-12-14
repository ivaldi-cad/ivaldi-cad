// Chunk 5c: drawers (case-goods-common section 3; R14, R15, R16, R33, R37, R38,
// R42, R53; Dave's 5c answers of 8 Dec 2026). The golden is the Client E coffee
// bar v1 (signed 8 Dec): one 35 in bay of three drawers on a 45 x 17 x 36 base.
// Its drawer rails, slide plates, face frames, boxes, the strap under each box
// and the handles must match by name and box; its face panels are the known
// difference Dave OK'd (angle OD - 5/8 since 18 Nov), so their straps follow
// the panel edge (R36) and are checked against our panel, not Fusion's.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, compareToGolden, cutList, goldenParts, worldBox, type GoldenPart, type ItemPart, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const DIR = path.resolve(import.meta.dirname, "../../../goldens/case-goods");
const rows = JSON.parse(fs.readFileSync(path.join(DIR, "Client_E_-_Coffee_Bar_45x17_v1.json"), "utf8"));
const golden = goldenParts(rows, { translate: [0, 0, 0], stripCopySuffix: true, mergeAngleBodies: false, drop: [] });

/** The coffee bar's base, as Client E's shop drawing gives it: 45 x 17 x 36, one bay, drawer faces 6-1/2, 9-1/2 and 13 top to bottom. */
const CLIENT_E = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
const build = (p: Record<string, unknown> = CLIENT_E) => caseGoods.build(p);
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));

// The golden's drawer parts, less the face panels (KNOWN-DIFFERENCES, Dave 8 Dec) and the face straps that sit on their edges.
const drawerGolden = (): GoldenPart[] => golden.filter((g) => /^(1\/8 Slide Plate Drawer|1\/8x1\.5 Drawer Strap|Maple Drawer|1x1x1\/8 Angle - Drawer|1x1 Drawer Rail|Body[123]$)/.test(g.name))
  .filter((g) => !(g.name.startsWith("Body") && g.box[2] > 0)); // the handles are the bodies standing off the face (Y below 0)
const drawerParts = (parts: Part[]): Part[] => parts.filter((p) => p.role.startsWith("drawer.") && !/\.face\.(plank|strap)\./.test(p.role) || /\.drawerrail\./.test(p.role));
// One handle on a face (named with no "(left)" or "(right)") takes Fusion's body names; a face's two handles keep ours.
const handleName = /^Stainless Handle - Drawer [^()]* - (post|bar)/;

test("Client E's three drawers: rails, slide plates, face frames, boxes, box straps and handles matched by name and box", () => {
  const ours = drawerParts(build().parts).map((p) => p.shape === "item" && p.bodies
    ? { ...p, bodies: p.bodies.map((b) => ({ ...b, name: handleName.test(b.name) ? ({ post: "Body1", bar: "Body3" } as const)[b.what as "post" | "bar"] : b.name })) } : p) as Part[];
  // Fusion's handle has two post bodies named Body1 and Body2: ours are both posts, matched to either by position.
  const want = drawerGolden().map((g) => (g.name === "Body2" ? { ...g, name: "Body1" } : g));
  const c = compareToGolden(ours, want, 1 / 64);
  // Two handles on each 35-1/2 face, a quarter of the opening in from each side (R38; DECISIONS 2026-12-11, "Two handles over 30");
  // his file has one centred on each. Dave, 2026-12-11, "Yes, two on both" (KNOWN-DIFFERENCES, Client E coffee bar drawer handles).
  const two = ["Top", "Mid", "Bottom"].flatMap((d) => ["left", "right"].flatMap((s) => ["bar", "post (left)", "post (right)"].map((b) => `extra Stainless Handle - Drawer ${d} (${s}) - ${b}`)));
  assert.deepEqual(c.mismatches.map((m) => `${m.kind} ${m.name}`).sort(), [...Array.from({ length: 6 }, () => "missing Body1"), ...Array.from({ length: 3 }, () => "missing Body3"), ...two].sort());
  assert.equal(c.goldenCount, 49); // 6 plates, 3 box straps, 15 box bodies, 12 face angles, 4 rails, 3 handles of 3 bodies
  assert.equal(c.matched, 49 - 9); // all but his 3 handles' 9 bodies
  assert.ok(c.worst <= 0.001, `worst ${c.worst}`);
});

test("Client E's drawer faces: angle frames at the opening + 1/2, panels at angle OD - 5/8 in vertical 5 in boards, straps flush with the panel edges (the known difference)", () => {
  const parts = build().parts;
  const panels = ["1", "2", "3"].map((r) => parts.filter((p) => p.role.startsWith(`drawer.1-${r}.face.plank.`)));
  // Top to bottom: 6-1/2, 9-1/2 and 13 faces, 35-1/2 wide; panels 34-7/8 x 5-7/8, 8-7/8, 12-3/8 (KNOWN-DIFFERENCES, Client E drawer face panels).
  for (const [k, h] of [[0, 5.875], [1, 8.875], [2, 12.375]] as const) {
    const ws = panels[k]!.map((p) => (p.shape === "panel" ? p.w : NaN));
    assert.deepEqual(ws, [2.4375, 5, 5, 5, 5, 5, 5, 2.4375], `face ${k + 1} boards`);
    assert.ok(panels[k]!.every((p) => p.shape === "panel" && Math.abs(p.h - h) < 1e-9 && p.grain === "vertical"));
  }
  const straps = parts.filter((p) => /^drawer\.1-\d\.face\.strap\./.test(p.role));
  assert.equal(straps.length, 6);
  assert.ok(straps.every((p) => p.shape === "linear" && Math.abs(p.length - 35.125) < 1e-9), "OD - 3/8");
  // KNOWN-DIFFERENCES (Dave, 2026-12-08: "Yes, log it"): the straps follow our panel edges, so each sits 3/16 in from the 14 Nov
  // model's (bottom straps 3/16 higher, top straps 3/16 lower), same length, same X and Y.
  const fusion = golden.filter((g) => /^1\/8x1\.5 Strap (Bottom|Top) - Drawer (Top|Mid|Bottom) 35\.125$/.test(g.name));
  assert.equal(fusion.length, 6);
  for (const g of fusion) {
    const [, pos, row] = g.name.match(/Strap (Bottom|Top) - Drawer (Top|Mid|Bottom)/)!;
    const ours = straps.find((p) => p.name === g.name)!;
    assert.ok(ours, g.name);
    const b = worldBox(ours as Exclude<Part, ItemPart>);
    const dz = pos === "Bottom" ? 3 / 16 : -3 / 16;
    assert.deepEqual(b.map((x, i) => Number((x - g.box[i]! - (i >= 4 ? dz : 0)).toFixed(6)) + 0), [0, 0, 0, 0, 0, 0], `${row} ${pos}`);
  }
});

test("each box is the opening between the plates - 13/32 by the opening - 1, 12 deep on a 17 deep case, and listed W x D x H with its slides", () => {
  const parts = build().parts;
  const boxes = parts.filter((p): p is ItemPart => p.shape === "item" && p.stock === "drawer box");
  assert.deepEqual(boxes.map((b) => b.name), ["Drawer box 34.34w x 12d x 5h", "Drawer box 34.34w x 12d x 8h", "Drawer box 34.34w x 12d x 11.5h"]);
  const slides = parts.filter((p): p is ItemPart => p.shape === "item" && p.stock.startsWith("slide "));
  assert.deepEqual(slides.map((s) => s.stock), ["slide 12", "slide 12", "slide 12"]);
  const cut = cutList(parts);
  // R64: the drawer boxes are their own section, one line per size as Brandon orders them (KNOWN-DIFFERENCES row 27), not hardware.
  assert.deepEqual(cut.drawerBoxes.map((l) => l.line), ["(x1) 34.34w x 12d x 5h", "(x1) 34.34w x 12d x 8h", "(x1) 34.34w x 12d x 11.5h"]);
  assert.deepEqual(cut.drawerBoxes.map((l) => [l.orderedBy, l.ids.length]), [["Brandon", 1], ["Brandon", 1], ["Brandon", 1]]);
  assert.deepEqual(cut.hardware.filter((l) => /drawer box/i.test(l.item)), []);
  assert.deepEqual(cut.hardware.filter((l) => l.item.startsWith("Blum")).map((l) => [l.qty, l.orderedBy]), [[3, "Brandon"]]);
  // R64: the slide plate lengths are their own section (the golden sheet: 6 at 12-1/2 x 1-5/8), not straps.
  assert.deepEqual(cut.slidePlates.map((l) => [l.qty, l.member, l.length, l.cut]), [[6, "1/8 x 1-5/8 slide plate", 12.5, "90/90"]]);
  assert.match(cut.slidePlates[0]!.where, /Blum mount blank \(R16\)/);
  assert.deepEqual(cut.straps.filter((l) => /slide/i.test(l.member)), []);
  // The golden sheet's straps, all three lines: 6 at 35-1/8 (faces), 3 at 12 (under the boxes), 4 at 10-5/8 (sides).
  assert.deepEqual(cut.straps.map((l) => [l.qty, l.length]).sort(), [[3, 12], [4, 10.625], [6, 35.125]].sort());
  // No floor under drawers (R42); the back is open, so no backer.
  assert.equal(parts.filter((p) => p.role.startsWith("floor.")).length, 0);
});

test("box depth (Dave, 8 Dec, 5c Q1): the deepest of 12, 15, 18, 21 with the box behind the face frame and its slide from the front of it", () => {
  const depth = (D: number) => {
    const parts = build({ ...CLIENT_E, D }).parts;
    return parts.find((p): p is ItemPart => p.shape === "item" && p.stock.startsWith("slide "))!.stock;
  };
  // R39 as built: 17 -> 12, 20 to 21 -> 15, 24 -> 18, 26 and deeper -> 21.
  assert.deepEqual([17, 19.5, 20, 21, 22.5, 23, 24, 25.5, 26, 30].map(depth),
    ["slide 12", "slide 12", "slide 15", "slide 15", "slide 15", "slide 18", "slide 18", "slide 18", "slide 21", "slide 21"]);
  refuses({ ...CLIENT_E, D: 16 }, /Drawers need a case at least 17" deep/);
});

test("drawer refusals in plain words", () => {
  const bay = CLIENT_E.bays[0]!;
  refuses({ ...CLIENT_E, bays: [{ ...bay, drawers: { faces: [6.5, 9.5, 12] } }] }, /drawer faces .* add up to 28"; this bay takes 29"/);
  refuses({ ...CLIENT_E, bays: [{ ...bay, door: { hinge: "L" } }] }, /a door or drawers, not both/);
  refuses({ ...CLIENT_E, back: "closed", bays: [{ ...bay, cord_hole: true }] }, /put the cord hole in a door or open bay/);
  // R12: no mesh on drawer faces; a face holds the panel wood's boards or HRPO (case-goods-common, drawer face).
  refuses({ ...CLIENT_E, bays: [{ ...bay, drawers: { faces: [6.5, 9.5, 13], fill: "mesh" } }] }, /^The drawers in bay 1: "fill" is "wood" or "hrpo"; no mesh on drawer faces \(R12\)\.$/);
  refuses({ ...CLIENT_E, bays: [{ ...bay, drawers: { faces: [6.5, 9.5, 13], pull: "x" } }] }, /has no setting called "pull"/);
  refuses({ ...CLIENT_E, bays: [{ ...bay, drawers: [6.5, 9.5, 13] }] }, /"drawers" gives the face heights/);
  refuses({ ...CLIENT_E, drawers: 3 }, /Drawers go in a bay/);
});

test("a console mixing drawer and door bays: dividers built like the others (Dave, 5c Q2), no floor under the drawers, back drawer rails inside the backer (LOG 9 Nov)", () => {
  const p = { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14, drawers: { faces: [6.5, 7, 9.5] } }, { w: 14.5, door: { hinge: "R" } }],
    side_panels: "wood", back: "closed", dividers: true };
  const parts = build(p).parts;
  // Floor panels in the two door bays only (R42: none under drawers).
  const floors = parts.filter((q) => q.role.startsWith("floor.")).map((q) => worldBox(q as Exclude<Part, ItemPart>));
  assert.equal(floors.length, 2);
  // A floor ending at a divider with nothing beyond stops 1/4 off the divider, like a side (Dave, 2026-12-08). Dividers at x 20.5 and 36.5.
  const dv = parts.filter((q) => q.role.startsWith("divider.")).map((q) => worldBox(q as Exclude<Part, ItemPart>));
  assert.ok(Math.abs(floors[0]![1] - (dv[0]![0] - 0.25)) < 1e-9, `left floor ends at ${floors[0]![1]}`);
  assert.ok(Math.abs(floors[1]![0] - (dv[1]![1] + 0.25)) < 1e-9, `right floor starts at ${floors[1]![0]}`);
  assert.equal(parts.filter((q) => q.role.startsWith("divider.")).length, 2);
  // A 20 deep case takes 15 in boxes.
  assert.ok(parts.some((q) => q.shape === "item" && q.stock === "slide 15"));
  // The back drawer rails sit in the back frame, inside the backer (LOG 9 Nov, Client Y): y 17 to 18 on a 20 deep case, the backer behind.
  const backRails = parts.filter((q) => q.role.startsWith("back.drawerrail."));
  assert.equal(backRails.length, 2);
  const backer = parts.find((q) => q.role === "back.backer")!;
  assert.ok(backRails.every((q) => q.shape !== "item" && Math.abs(worldBox(q)[3] - 18) < 1e-9 && worldBox(backer as Exclude<Part, ItemPart>)[2] >= worldBox(q)[3] - 1e-9));
  refuses({ ...p, dividers: false }, /no floor goes under drawers/);
});
