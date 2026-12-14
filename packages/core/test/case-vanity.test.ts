// The Client E master vanity wall v2 (signed 8 Dec), its vanity base: a 77 x 24 x 36 case of a 23"
// sink door bay, four drawers in 17" and a 23" sink door bay, with dividers and an open back, a
// butcher block top (the shop's cut list) with two sink cut-outs, and the client's two undermount
// sinks under it. The wall unit above it (frame, mirror doors, crown) is not built yet. Fusion names the parts by what
// the job is ("Sink Door", "Vanity Side", "Drawer 1 Top", "Divider Stile"); our names come from the
// template, so the test maps Fusion's words to ours (names only: every box is compared as drawn).
// Every vanity body matches by name and box, except the differences Dave OK'd on 8 and 9 Dec. The
// compare builds the drawers as Fusion drew them (6, 6-1/2, 7, 9); the job is built to R37
// (6-1/2, 6-1/2, 7, 8-1/2, Dave 9 Dec), which changes the drawer stack and nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, compareToGolden, cutList, goldenParts, Refusal, type GoldenPart, type Part } from "../src/index.ts";

const DIR = path.resolve(import.meta.dirname, "../../../goldens/case-goods");
const all = JSON.parse(fs.readFileSync(path.join(DIR, "Client_E_-_Master_Vanity_Wall_77x36_v2.json"), "utf8")) as { comp: string; name: string; bb: number[] }[];
// The vanity: its own components and the handles on it (the wall unit's handles stand above 40").
const vanityRows = all.filter((r) => /^Vanity/.test(r.comp) || (r.comp === "Stainless Handle" && r.bb[5]! < 40));
const NAMES: [RegExp, string][] = [
  [/Sink Door/, "Door"], [/Vanity Side/, "Side"], [/Drawer 1 Top/, "Drawer 1"], [/Drawer 4 Bottom/, "Drawer 4"],
  [/Divider Stile L/, "Stile 2"], [/Divider Stile R/, "Stile 3"],
  [/^2x1 Back Stile L 29\.5$/, "2x1 Back Stile 2 29.5"], [/^2x1 Back Stile R 29\.5$/, "2x1 Back Stile 3 29.5"], // the back stiles at the dividers
  [/^Body2$/, "Body1"], // the handle's two posts
  [/^Walnut Vanity Top /, "Black Walnut Butcher Block Top "], // the cut list: "Vanity top, butcher block"
];
const golden = goldenParts(vanityRows, { translate: [0, 0, 0], stripCopySuffix: true, mergeAngleBodies: false, drop: [] })
  .map((g) => ({ ...g, name: NAMES.reduce((n, [re, to]) => n.replace(re, to), g.name) }));

// The client's sink, from its sheet as the shop drew it: 21.1 x 13.75 x 7.25 outside, centred 10-1/2 back from the top's front edge;
// the top's cut-out 17-3/4 x 12-3/4 and three 1-3/8 faucet holes on 8" widespread (sheet 3: "2 cut-outs + 6 faucet holes").
const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 }, about: "front overflow, no faucet hole" };
// gusset_x as drawn: 3 a rail at 5, 38-1/2 and 72; the front ones at 5 and 72 run into the sinks and move onto the side rails (Dave 9 Dec).
const VANITY = {
  W: 77, D: 24, H: 36, gusset_x: [5, 38.5, 72], finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5", side_panels: "wood", back: "open", dividers: true,
  bays: [{ w: 23, door: { hinge: "L" }, sink: SINK }, { w: 17, drawers: { faces: [6, 6.5, 7, 9] } }, { w: 23, door: { hinge: "R" }, sink: SINK }],
};
const handleName = /^Stainless Handle - .* - (post|bar)/;
const build = (p: Record<string, unknown> = VANITY) => caseGoods.build(p);
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));
const withSink = (bay: number, sink: unknown) => ({ ...VANITY, bays: VANITY.bays.map((b, i) => i === bay ? { ...b, sink } : b) });
const ours = (): Part[] => build().parts.map((p) => p.shape === "item" && p.bodies
  ? { ...p, bodies: p.bodies.map((b) => ({ ...b, name: handleName.test(b.name) ? ({ post: "Body1", bar: "Body3" } as const)[b.what as "post" | "bar"] : b.name })) } : p) as Part[];

// OK'd 8 Dec (goldens/KNOWN-DIFFERENCES.md): the boards of the sink doors, drawer faces and vanity sides (angle OD - 5/8);
// the sink bay floors (1/8 under, 1/4 off a divider); and, from the shop PDF over the model, the 80 mm hinge (R52) and the
// magnet tabs and catches the PDF lists as "NOT IN MODEL".
const OKD_GOLDEN = /^(Walnut Plank 3\/4 |16ga Cabinet Floor |Hinge X-04838 )/;
const okdOurs = (p: Part) => /Walnut Plank 3\/4 /.test(p.name) || p.role.startsWith("floor.") || /^(Hinge 80mm|11ga Magnet Tab|Door Catch Magnet)/.test(p.name)
  || (p.shape === "item" && /hinge|catch/i.test(p.name));

test("the frozen vanity wall golden: 305 bodies, 189 of them the vanity base and its handles", () => {
  assert.equal(all.length, 305);
  assert.equal(vanityRows.length, 189);
});

test("Client E's vanity base: every Fusion body matched by name and box but the OK'd and the waiting on Dave", () => {
  const want: GoldenPart[] = golden.filter((g) => !OKD_GOLDEN.test(g.name));
  const c = compareToGolden(ours().filter((p) => !okdOurs(p)), want, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // OK'd 9 Dec (KNOWN-DIFFERENCES): the straps follow the OK'd panels (R36), 3/16 in from Fusion's.
    ...["Door L 21.125", "Door R 21.125", "Drawer 1 17.125", "Drawer 2 17.125", "Drawer 3 17.125", "Drawer 4 17.125", "Side L 17.625", "Side R 17.625"]
      .flatMap((s) => [`box 1/8x1.5 Strap Bottom - ${s}`, `box 1/8x1.5 Strap Top - ${s}`]),
    // OK'd 9 Dec: the dividers stand 1 up off the floor with their tops at the stile top (R57, Brandon 18 Nov); Fusion's sit on the floor.
    "extra 16ga Divider L 17.9375x28.5", "extra 16ga Divider R 17.9375x28.5", "missing 16ga Divider L", "missing 16ga Divider R",
    // OK'd 9 Dec: back stiles at the ends of an open back, as on the coffee bar.
    "extra 2x1 Back Stile L 29.5", "extra 2x1 Back Stile R 29.5",
  ].sort());
  assert.equal(c.goldenCount, 147 - 2 - 4); // the vanity's 147 non-board bodies, less the 2 floors and the 4 old hinges
  assert.equal(c.matched, c.goldenCount - 2 - 16); // all but the 2 dividers and 16 straps
});

test("the sinks: the client's, under the top, centred in their bays; the top names its cut-outs and faucet holes", () => {
  const b = build();
  const top = b.parts.find((p) => p.role === "top.slab")!;
  assert.equal(top.name, "Black Walnut Butcher Block Top 77x24x1.5 - 2 sink cut-outs 17.75x12.75 + 2 x 3 faucet holes 1.375 on 8in widespread");
  const sinks = b.parts.filter((p) => p.role.startsWith("sink."));
  assert.deepEqual(sinks.map((p) => p.shape === "item" ? [p.orderedBy, p.bodies?.[0]?.name, p.bodies?.[0]?.box.map((x) => +x.toFixed(4))] : null), [
    ["Client", "Client Undermount Sink L - 21.1x13.75x7.25, cut-out 17.75x12.75, front overflow, no faucet hole (ref)", [5.95, 27.05, 3.625, 17.375, 27.25, 34.5]],
    ["Client", "Client Undermount Sink R - 21.1x13.75x7.25, cut-out 17.75x12.75, front overflow, no faucet hole (ref)", [49.95, 71.05, 3.625, 17.375, 27.25, 34.5]],
  ]);
  // On the hardware list as the shop's cut list has it: client-supplied, never bought here.
  const hw = cutList(b.parts).hardware.filter((l) => /sink/i.test(l.item));
  assert.deepEqual(hw.map((l) => [l.qty, l.orderedBy]), [[2, "Client"]]);
  assert.ok(b.notes.some((n) => /faucet holes/.test(n) && /CONFIRM/.test(n)), "the note says where the faucet holes sit is not drawn");
});

test("Dave 9 Dec: a front gusset that would run into a sink moves onto the side rail beside it, as far back from the corner as it stood from it", () => {
  const g = build().parts.filter((p) => p.role.startsWith("top.gusset."));
  assert.deepEqual(g.map((p) => p.role), ["top.gusset.front.2", "top.gusset.back.1", "top.gusset.back.2", "top.gusset.back.3", "top.gusset.side.L.1", "top.gusset.side.R.3"]);
  assert.ok(build().notes.some((n) => /2 front gussets moved onto the side rails beside the sinks/.test(n)));
  // A sink in a middle bay has no side rail beside it: refused until it is decided.
  refuses({ ...VANITY, gusset_x: undefined, bays: [{ w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } }, { w: 23, door: { hinge: "L" }, sink: SINK }, { w: 23, door: { hinge: "R" } }] },
    /front gusset at 38-1\/2" runs into the sink in bay 2, a middle bay with no side rail beside it/);
});

test("the job as Dave picked it (9 Dec): the drawers to R37, 6-1/2, 6-1/2, 7, 8-1/2; only the drawer stack changes", () => {
  const r37 = { ...VANITY, bays: VANITY.bays.map((b, i) => i === 1 ? { ...b, drawers: { faces: [6.5, 6.5, 7, 8.5] } } : b) };
  const key = (p: Part) => JSON.stringify(p);
  const a = new Set(build().parts.map(key)), c = new Set(build(r37).parts.map(key));
  const changed = [...build(r37).parts.filter((p) => !a.has(key(p))), ...build().parts.filter((p) => !c.has(key(p)))].map((p) => p.role.split(".").slice(0, 2).join("."));
  assert.ok(changed.length > 0);
  // the drawers, and the 1x1 drawer rails between them on the face and back frames
  assert.deepEqual([...new Set(changed.map((r) => r.replace(/^drawer\..*/, "drawer")))].sort(), ["back.drawerrail", "drawer", "face.drawerrail"]);
});

test("a sink is refused where it cannot go, in plain words", () => {
  refuses({ ...VANITY, bays: VANITY.bays.map((b, i) => i === 1 ? { ...b, sink: SINK } : b) }, /Bay 2 has drawers: a sink goes in a door or open bay/);
  refuses(withSink(0, { ...SINK, w: 23.5 }), /sink in bay 1 is 23-1\/2" wide, but the bay opens 23"/);
  refuses(withSink(0, { ...SINK, cutout: [22, 12.75] }), /cut-out in bay 1 \(22 x 12-3\/4\) must be smaller than the sink \(21-1\/8 x 13-3\/4\)/);
  refuses(withSink(0, { ...SINK, y: 9 }), /sink in bay 1 runs from 2-1\/8" to 15-7\/8" back, but the inside runs from 3" to 21"/);
  refuses(withSink(0, { w: 21.1 }), /The sink in bay 1 needs/);
  refuses(withSink(0, { ...SINK, colour: "white" }), /The sink in bay 1 has no setting called "colour"/);
  refuses(withSink(0, { ...SINK, faucet: { holes: 0, d: 1.375, spread: 8 } }), /"faucet" is \{ "holes": how many/);
});
