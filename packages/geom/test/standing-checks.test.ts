// A hutch standing on a base (Client A 5, DECISIONS 2026-12-10): its legs stand on 1/8 plates on the base's top, so R32 takes a leg
// on its plate, there is no toe, and the plates are the legs' feet, not sheets on a floor (R67). A plate taken away is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type ItemBody, type ItemPart, type Part } from "@gerarden-cad/core";
import { analyse, runChecks } from "../src/index.ts";
import { CLIENT_A } from "../../core/test/client-a-cabinets.ts";

const H = { W: 92, D: 23, H: 48, standing: true, side_panels: "wood", back: "closed", dividers: false, shelves: [16.5598, 31.0598],
  bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })) };
const check = (ps: Part[]) => runChecks(ps, intentOf({ template: consoleCase.ID, params: H }));

test("a standing hutch: every check passes or does not apply; nothing skips; its legs on their plates, no toe", () => {
  const cs = check(consoleCase.build(H).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(cs.find((c) => c.name === "Legs to the floor")!.measured, "4 of 4 legs reach the floor, 4 on a welded bottom plate (it stands on a base, Client A 5)");
  assert.match(cs.find((c) => c.rule === "R32" && /Toe/.test(c.name))!.measured, /\(a hutch standing on a base: no toe\)/);
});

test("caught: a standing hutch's leg with its plate taken away", () => {
  const ps = consoleCase.build(H).parts;
  ps.splice(ps.findIndex((p) => p.role === "frame.leg.BR.cap"), 1);
  const c = check(ps).find((x) => x.name === "Legs to the floor")!;
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["2x2 Leg BR 46.375: 0.125 off the floor with no end cap under it"]);
});

// The tie bolt runs on through its front plate's tapped hole to the plate's top (his file: z -1-1/2 to 1/8; the fault found by
// client-a-differences.md, hutch group 7). A bolt body on a sheet hole's centre, through the sheet, no wider than the hole plus
// 1/16 (the tap drill under a thread), is the bolt in its own hole, not a clash; moved off the hole, or a pin through it, it is.
test("the tie bolt through its plate's tapped hole is not an overlap; moved 1/8 off the hole, or a pin in its place, it is caught", () => {
  const overlap = (ps: Part[]) => check(ps).find((c) => c.rule === "4.3" && c.name === "No two parts overlap")!;
  assert.equal(overlap(consoleCase.build(H).parts).state, "PASS");
  for (const change of [(b: ItemBody): ItemBody => ({ ...b, box: [b.box[0] + 0.125, b.box[1] + 0.125, b.box[2], b.box[3], b.box[4], b.box[5]] }), (b: ItemBody): ItemBody => ({ ...b, what: "pin" })]) {
    const ps = consoleCase.build(H).parts.map((p) => p.shape === "item" && p.role === "stand.bolt.FL" ? { ...p, bodies: p.bodies!.map((b) => b.what === "bolt" ? change(b) : b) } : p);
    const c = overlap(ps);
    assert.equal(c.state, "FAIL");
    assert.ok(c.parts!.some((x) => /hex bolt .* x 1\/8 Leg Bottom Plate 2x2 FL/.test(x)), c.parts!.join("\n"));
  }
});

// Step 2.51: a standard wide 5/16 flat washer is 7/8 across and 0.083 thick, a hex head 0.577 across its corners and 0.203 high
// (ASME B18.21.1 and B18.2.1). The hutch stands 2 in from the base's left end and flush at its back, on its 37-1/2 top.
test("the tie bolts' washers and heads, at their real size, clear all of the base they come up through", () => {
  const base = consoleCase.build(CLIENT_A.base).parts, hutch = consoleCase.build(CLIENT_A.hutch).parts, at = [2, 2, 37.5];
  const move = (dx: number) => hutch.filter((p): p is ItemPart => p.shape === "item" && p.role.startsWith("stand.bolt."))
    .map((p) => ({ ...p, id: `hutch ${p.id}`, bodies: p.bodies!.filter((b) => b.what === "bolt head").map((b) => ({ ...b, box: b.box.map((x, i) => x + at[i >> 1]! + (i < 2 ? dx : 0)) as unknown as ItemBody["box"] })) }));
  const heads = move(0);
  assert.deepEqual(heads.map((p) => p.bodies.length), [2, 2]);
  assert.deepEqual(analyse([...base, ...heads]).clashes, []);
  // The left one's washer is 9/16 from the base's side rail: 0.55 nearer it still clears, 0.6 nearer the washer is in it and its head is not.
  assert.deepEqual(analyse([...base, ...move(-0.55)]).clashes, []);
  assert.ok(analyse([...base, ...move(-0.6)]).clashes.length > 0);
});
