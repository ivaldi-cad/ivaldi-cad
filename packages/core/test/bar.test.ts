// The bar (case.bar@1), built the house way (DECISIONS 2026-12-08, Client C wet
// bar v8: "a) The template builds the house way"). bars.md: a fridge or freezer
// bay holds a 25 x 35 clear opening unless the client gives the appliance; it gets
// the face frame's bottom rails and a 16 ga floor, no header, false front or filler
// above (the gap vents), and a 16 ga divider behind its stiles (Dave 2026-11-10,
// 2026-11-11). Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bar, buildDesign, consoleCase, cutList, SCHEMA, worldBox, type Part } from "../src/index.ts";
import { CLIENT_B_BASE } from "./client-b-kitchen.ts";
import { CLIENT_C } from "./client-c-bar.ts";
import { Refusal } from "../src/design.ts";
// A part's box; a bought item has none, so it fails here by its role.
const boxOf = (p: Part) => { assert.ok(p.shape !== "item", `${p.role} is a bought item, with no box`); return worldBox(p); };

const MESH_DOOR = { hinge: "R", boxes: [{ fill: "mesh", h: 34 }], handle: "none" };
/** A house fridge bar: 89 x 25 x 42 (bars.md "Standard 72" bar / 84" bar: 42-43, 17-25 deep"), fridge | sink door | freezer. */
const HOUSE = {
  W: 89, D: 25, H: 42, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "wood", back: "closed", dividers: true,
  bays: [{ w: 25, appliance: { kind: "fridge" } }, { w: 25, door: MESH_DOOR }, { w: 25, appliance: { kind: "freezer" } }],
};
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => bar.build(p), (e: unknown) => e instanceof Refusal && re.test((e as Error).message), String(re));
const named = (ps: Part[], re: RegExp) => ps.filter((p) => re.test(p.name));

test("a house fridge bar: the fridge and freezer bays are open fronts with the face frame's rails, a 16 ga floor and dividers, and no header", () => {
  const b = bar.build(HOUSE);
  // Face-frame rails run continuous end to end (bars.md "No mid posts"): one front top rail and one front bottom rail across all three bays.
  const top = named(b.parts, /^1x1 Front Top Rail /), bottom = named(b.parts, /^2x1 Front Bottom Rail /);
  assert.equal(top.length, 1); assert.equal(bottom.length, 1);
  assert.deepEqual([boxOf(top[0]!)[0], boxOf(top[0]!)[1]].map((x) => +x.toFixed(4)), [3, 86]);
  // A floor under every bay (the fridge sits on it, never on the room floor), 2 dividers, 1 door, nothing else across a bay's front.
  assert.equal(named(b.parts, /^16ga Floor /).length, 3);
  assert.equal(named(b.parts, /^16ga Divider /).length, 2);
  // The door is over bay 2 only (its opening 32 to 57, the door 1/4 over each side, R9); nothing else is built across a bay's front.
  const door = b.parts.filter((p) => p.role.startsWith("door."));
  assert.ok(door.length > 0);
  for (const p of door.filter((q) => q.shape !== "item")) { const w = boxOf(p); assert.ok(w[0]! >= 31.75 - 1e-6 && w[1]! <= 57.25 + 1e-6, `${p.name}: x ${w[0]} to ${w[1]}`); }
  assert.deepEqual(b.parts.filter((p) => /header|false front|filler|appliance/i.test(p.name)).map((p) => p.name), [], "no header, false front or filler in an appliance bay");
  // The clear opening: from the floor's top (4 up) to the underside of the top rail (42 - 1.5 - 1 = 39.5): 35-1/2, room for the 35 hold.
  const floors = named(b.parts, /^16ga Floor /).map((p) => boxOf(p)[5]);
  assert.deepEqual([...new Set(floors.map((z) => +z!.toFixed(4)))], [4]);
  assert.deepEqual([boxOf(top[0]!)[4]], [39.5]);
});

test("the print says what each appliance bay holds, and that the gap above vents", () => {
  const n = bar.build(HOUSE).notes.join("\n");
  assert.match(n, /Bay 1, fridge: HOLD 25 in OPENING, 35-1\/2" clear from the floor to the top rail \(the hold: 25 W x 35 H, bars\.md\)\./);
  assert.match(n, /Bay 3, freezer: HOLD 25 in OPENING, 35-1\/2" clear/);
  assert.match(n, /No header, false front or filler above an appliance: the gap above it stays open and vents \(bars\.md\)\. Check the appliance's front vent clears the bottom rail\./);
  assert.match(n, /Bays left to right: 25 fridge, 25 door, 25 freezer;/);
  assert.doesNotMatch(n, /25 open/);
});

test("a client's appliance is held at its own size, named on the print", () => {
  // At 41 the opening is 34-1/2: her XO fridge (34-1/4) and Summit freezer (34) fit; the house 35 hold would not.
  const door41 = { ...MESH_DOOR, boxes: [{ fill: "mesh", h: 33 }] };
  const p = { ...HOUSE, H: 41, bays: [{ w: 25, appliance: { kind: "fridge", model: "XO XOU24BCGSX", w: 24, h: 34.25 } }, { w: 25, door: door41 }, { w: 25, appliance: { kind: "freezer", model: "Summit SCFF532D", w: 23.625, h: 34 } }] }, b = bar.build(p), asks = bar.customer(p).confirm;
  const n = b.notes.join("\n");
  assert.match(n, /Bay 1, fridge XO XOU24BCGSX \(24 W x 34-1\/4 H\): HOLD 25 in OPENING, 34-1\/2" clear from the floor to the top rail\./);
  assert.match(n, /Bay 3, freezer Summit SCFF532D \(23-5\/8 W x 34 H\): HOLD 25 in OPENING, 34-1\/2" clear/);
  assert.ok(asks.includes(`Your fridge: XO XOU24BCGSX (24" W x 34-1/4" H; a 25" W opening held).`), asks.join("\n"));
  refuses({ ...HOUSE, H: 41 }, /^Bay 1 holds a fridge 35" tall \(the house hold/);
});

test("an appliance that does not fit is refused in plain words, with the height or width that would hold it", () => {
  // bars.md's older 40.5 fridge bar has a 34 opening: the default 35 hold needs 41-1/2.
  refuses({ ...HOUSE, H: 40.5 }, /^Bay 1 holds a fridge 35" tall \(the house hold, 25 x 35, bars\.md\), but the opening is 34" from the floor to the top rail: make the bar at least 41-1\/2" tall, or give the fridge's own size\.$/);
  refuses({ ...HOUSE, bays: [{ w: 24, appliance: { kind: "fridge" } }, { w: 26, door: { ...MESH_DOOR } }, HOUSE.bays[2]] },
    /^Bay 1 is 24" wide; a fridge bay holds a 25" opening \(bars\.md\) unless the client gives the appliance: make it 25", or give the fridge's model, "w" and "h"\.$/);
  refuses({ ...HOUSE, bays: [{ w: 25, appliance: { kind: "fridge", model: "Big", w: 26, h: 30 } }, HOUSE.bays[1], HOUSE.bays[2]] }, /^Bay 1 is 25" wide, narrower than the 26" fridge it holds\.$/);
  refuses({ ...HOUSE, bays: [{ w: 25, appliance: { kind: "fridge", model: "XO" } }, HOUSE.bays[1], HOUSE.bays[2]] }, /^Bay 1: a named appliance needs its "w" and "h" in inches/);
});

test("Client C's v8 sizes are refused the house way: her 34-1/4 fridge does not fit under a 36 top on the house frame", () => {
  // Her bays 24-1/2 | 25 | 24-1/2 fill 78 between flush legs with no end stiles; on the house frame (legs 1 in from the ends, a 2 in stile
  // inside each leg) they need 82 between the legs, so her widths are tried at 88 W here, and still her fridge has 29-1/2 clear (4 up to
  // 33-1/2), not 34-1/4.
  refuses({
    W: 88, D: 30, H: 36, side_panels: "wood", back: "closed", dividers: true,
    bays: [{ w: 24.5, appliance: { kind: "fridge", model: "XO XOU24BCGSX", w: 24, h: 34.25 } }, { w: 25, door: { hinge: "R", boxes: [{ fill: "mesh", h: 28 }] } }, { w: 24.5, appliance: { kind: "freezer", model: "Summit SCFF532D", w: 23.625, h: 34 } }],
  }, /^Bay 1 holds a fridge 34-1\/4" tall, but the opening is 29-1\/2" from the floor to the top rail: make the bar at least 40-3\/4" tall\.$/);
});

test("an appliance bay takes no door, drawers or shelves, and stands between dividers", () => {
  refuses({ ...HOUSE, bays: [{ w: 25, appliance: { kind: "fridge" }, door: MESH_DOOR }, HOUSE.bays[1], HOUSE.bays[2]] }, /^Bay 1 holds a fridge: it takes no door\.$/);
  refuses({ ...HOUSE, bays: [{ w: 25, appliance: { kind: "fridge" }, shelves: [20] }, HOUSE.bays[1], HOUSE.bays[2]] }, /^Bay 1 holds a fridge: it takes no shelves\.$/);
  refuses({ ...HOUSE, dividers: false }, /^An appliance bay is closed off by a 16 ga divider behind each of its stiles \(bars\.md\): set "dividers": true\.$/);
  refuses({ ...HOUSE, bays: [{ w: 25, appliance: { kind: "ice maker" } }, HOUSE.bays[1], HOUSE.bays[2]] }, /^Bay 1: "appliance" "kind" is "fridge" or "freezer"/);
  refuses({ ...HOUSE, bays: [{ w: 25, appliance: { kind: "fridge", header: true } }, HOUSE.bays[1], HOUSE.bays[2]] }, /^Bay 1: "appliance" has no setting called "header"/);
});

test("the cut list carries no appliance: the customer's fridge and freezer are listed for the record, not bought", () => {
  const b = bar.build(HOUSE);
  const cl = cutList(b.parts);
  assert.ok(!cl.hardware.some((l) => /fridge|freezer/i.test(l.item)));
  assert.ok(!b.parts.some((p) => /REF|fridge|freezer/i.test(p.name)));
});

test("the customer's approval notes name the holds and ask for the appliances' make and model", () => {
  const c = bar.customer(HOUSE);
  assert.ok(c.spec.includes(`Fridge bay and freezer bay, each holding a 25" W x 35" H opening for your under-counter appliance; nothing above it, so it vents.`), c.spec.join("\n"));
  assert.ok(c.confirm.includes(`Your fridge's make and model (a 25" W x 35" H opening held).`), c.confirm.join("\n"));
  assert.ok(c.confirm.includes(`Your freezer's make and model (a 25" W x 35" H opening held).`), c.confirm.join("\n"));
  assert.ok(!c.spec.some((s) => /open bay/.test(s)), c.spec.join("\n"));
});

// R43 (Brandon 2026-12-01): wood, mesh and HRPO side panels are all angle OD - 5/8 each way, in one angle frame (R34); R36: straps at the
// panel's top and bottom edges. bars.md (Client C v3, Dave 2026-11-11): "16 ga HRPO sides with straps". Her v8: 23-3/8 x 30-7/8 in a
// 24 x 31-1/2 frame, the sheet 1/8 in behind the angle's face, the straps (23-5/8) right behind the sheet; the laser file a plain rectangle.
test("HRPO side panels: one 16 ga laser sheet at angle OD - 5/8, behind the flange, on two straps flush with its edges", () => {
  const p = { ...HOUSE, D: 30, side_panels: "hrpo" }, b = bar.build(p), { spec } = bar.customer(p);
  for (const s of ["L", "R"]) {
    const sheets = b.parts.filter((p) => p.role.startsWith(`sidepanel.${s}.`) && p.shape === "sheet");
    assert.equal(sheets.length, 1, s);
    const sh = sheets[0]!;
    assert.ok(sh.shape === "sheet");
    assert.equal(sh.role, `sidepanel.${s}.hrpo`);
    assert.equal(sh.name, `16ga HRPO Panel - Side ${s} 23.375x34.875`);
    assert.deepEqual([sh.process, sh.laser, sh.stock, sh.r, sh.holes.length], ["laser", "Side panel", "sheet 16ga", 0, 0]);
    assert.deepEqual([sh.w, sh.h], [23.375, 34.875]);
    assert.equal(b.parts.filter((p) => p.role.startsWith(`sidepanel.${s}.plank.`)).length, 0);
    const box = boxOf(sh);
    // The angle frame 1 in in from the legs' faces (R34): Side L's face at x 2, the sheet from 2-1/8 to 2-1/8 + 16 ga; Side R mirrored at 87.
    const face = s === "L" ? 2 : 87;
    const near = s === "L" ? box[0]! : box[1]!;
    assert.ok(Math.abs(Math.abs(near - face) - 0.125) < 1e-6, `${s}: ${near}`);
    assert.ok(Math.abs(box[1]! - box[0]! - 0.0598) < 1e-6);
    const straps = b.parts.filter((p) => p.role.startsWith(`sidepanel.${s}.strap.`));
    assert.equal(straps.length, 2);
    for (const st of straps) {
      assert.ok(st.shape === "linear" && Math.abs(st.length - 23.625) < 1e-9, st.name);
      const w = boxOf(st);
      assert.ok(Math.abs((s === "L" ? w[0]! : w[1]!) - (s === "L" ? box[1]! : box[0]!)) < 1e-6, `${st.name} right behind the sheet`);
    }
    const zs = straps.map((st) => boxOf(st)).map((w) => [w[4]!, w[5]!]).sort((a, c) => a[0]! - c[0]!);
    assert.ok(Math.abs(zs[0]![0]! - box[4]!) < 1e-6 && Math.abs(zs[1]![1]! - box[5]!) < 1e-6, "flush with the bottom and top edges");
  }
  const cl = cutList(b.parts);
  assert.ok(cl.laser.some((l) => l.qty === 2 && l.material === "16 ga" && l.sizeText === "23-3/8 x 34-7/8"), JSON.stringify(cl.laser));
  assert.match(b.notes.join("\n"), /Sides: 16 ga HRPO panels in one angle frame 24 x 35-1\/2, 1" in from the legs\./);
  assert.ok(spec.some((x) => /^Steel panel sides; steel back panel/.test(x)), spec.join("\n"));
});

test("a console takes HRPO sides too (R43 is every case good's); a low case is refused as for wood, for the straps", () => {
  refuses({ ...HOUSE, side_panels: "steel" }, /^Pick the side panels: wood, mesh or hrpo\.$/);
  const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/consoles/console.case.json"), "utf8")).params;
  const c = consoleCase.build({ ...CLIENT_D, side_panels: "hrpo" });
  assert.deepEqual(c.parts.filter((p) => /^sidepanel\.[LR]\.hrpo$/.test(p.role)).map((p) => p.name), ["16ga HRPO Panel - Side L 13.375x10.125", "16ga HRPO Panel - Side R 13.375x10.125"]);
  // Client D's side frames are 14 x 10-3/4 (OD - 5/8 each way). Too low a case: two 1-1/2 straps + 5/8 need 3-5/8 between the side rails.
  assert.throws(() => consoleCase.build({ ...CLIENT_D, H: 9, side_panels: "hrpo" }), /^Refusal: The sides are too low for an HRPO panel/);
});

// Step 2.44g: the opening the customer reads is the one the shop holds, measured between the parts.
const lines = (params: Record<string, unknown>, ...moves: [string, [number, number, number]][]) => {
  const c = buildDesign({ schema: SCHEMA, customer: "Client C", job: "Bar", item: "Bar", version: "v1", qty: 1, template: bar.ID, params, overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) }).customer!;
  return [...c.spec, ...c.confirm].filter((l) => /opening|^Bays/.test(l));
};

test("an end bay on the room floor opens to the leg, and the customer reads that opening: Client C's 24-1/2, not 22-1/2", () => {
  assert.deepEqual(lines(CLIENT_C), [
    `Fridge bay holding a 24-1/2" W opening for your XO XOU24BCGSX (24" W x 34-1/4" H); nothing above it, so it vents. Freezer bay holding a 24-1/2" W opening for your Summit (23-5/8" W x 34" H); nothing above it, so it vents.`,
    `Bays left to right (24-1/2" fridge, 25" door, 24-1/2" freezer shown).`,
    `Your fridge: XO XOU24BCGSX (24" W x 34-1/4" H; a 24-1/2" W opening held).`,
    `Your freezer: Summit (23-5/8" W x 34" H; a 24-1/2" W opening held).`,
  ]);
  // In an enclosure the opening is inside its surround, as the shop's note has it; the bay stays between its stiles.
  assert.ok(bar.build(CLIENT_B_BASE).notes.some((n) => /HOLD 18-1\/4 in OPENING inside the surround/.test(n)));
  assert.deepEqual(lines(CLIENT_B_BASE), [
    `Fridge bay holding an 18-1/4" W opening for your fridge (15-3/4" W x 33-1/2" H); nothing above it, so it vents.`,
    `Bays left to right (18-1/2" fridge, 27-1/2" door, 34" 3 drawers, 48" pair of doors shown).`,
    `Your fridge: the size given (15-3/4" W x 33-1/2" H; an 18-1/4" W opening held).`,
  ]);
});

test("an appliance's opening follows the parts beside and above it when they are moved by hand", () => {
  const stile = ["face.stile.2", "back.stile.2", "divider.1", "depth.rail.2.top", "depth.rail.2.bottom"].map((part): [string, [number, number, number]] => [part, [-1, 0, 0]]);
  assert.deepEqual(lines(CLIENT_C, ...stile).slice(1, 3), [
    `Bays left to right (23-1/2" fridge, 26" door, 24-1/2" freezer shown).`,
    `Your fridge: XO XOU24BCGSX (24" W x 34-1/4" H; a 23-1/2" W opening held).`,
  ]);
  // The house hold: 25 x 35 in an opening 35-1/2 high, held until the rail comes lower than 35.
  const held = (...moves: [string, [number, number, number]][]) => lines(HOUSE, ...moves).find((l) => l.startsWith("Your fridge"));
  assert.equal(held(), `Your fridge's make and model (a 25" W x 35" H opening held).`);
  assert.equal(held(["face.rail.top", [0, 0, -0.5]]), `Your fridge's make and model (a 25" W x 35" H opening held).`);
  assert.equal(held(["face.rail.top", [0, 0, -2]]), `Your fridge's make and model (a 25" W x 33-1/2" H opening held).`);
  assert.equal(held(["face.stile.2", [1, 0, 0]]), `Your fridge's make and model (a 25" W x 35" H opening held).`, "the back stile and the divider still hold it to 25");
  assert.match(lines(HOUSE, ["face.rail.top", [0, 0, -2]])[0]!, /^Fridge bay and freezer bay, each holding a 25" W x 33-1\/2" H opening /);
  // In an enclosure a liner moved into the opening narrows it as the surround does.
  for (const part of ["appliance.1.liner.L", "appliance.1.surround.L"]) assert.match(lines(CLIENT_B_BASE, [part, [1, 0, 0]])[2]!, /; a 17-1\/4" W opening held/, part);
});

test("an opening lower than the appliance is told with its height, whatever comes into it from above or below (step 2.44g)", () => {
  const your = (params: Record<string, unknown>, ...moves: [string, [number, number, number]][]) => lines(params, ...moves).find((l) => l.startsWith("Your fridge"));
  // A given appliance: only when the opening is lower than it is high.
  assert.equal(your(CLIENT_C, ["top.slab", [0, 0, -0.25]]), `Your fridge: XO XOU24BCGSX (24" W x 34-1/4" H; a 24-1/2" W opening held).`);
  assert.equal(your(CLIENT_C, ["top.slab", [0, 0, -5]]), `Your fridge: XO XOU24BCGSX (24" W x 34-1/4" H; a 24-1/2" W x 29-1/2" H opening held).`);
  assert.match(lines(CLIENT_C, ["top.slab", [0, 0, -5]])[0]!, /^Fridge bay holding a 24-1\/2" W x 29-1\/2" H opening for your XO XOU24BCGSX \(24" W x 34-1\/4" H\); /);
  assert.equal(your(CLIENT_B_BASE, ["appliance.1.header", [0, 0, -5]]), `Your fridge: the size given (15-3/4" W x 33-1/2" H; an 18-1/4" W x 29" H opening held).`);
  // The house hold: what is above and what is below by what they are, however far they moved.
  const house = (high: string, ...moves: [string, [number, number, number]][]) => assert.equal(your(HOUSE, ...moves), `Your fridge's make and model (a 25" W x ${high} H opening held).`, JSON.stringify(moves));
  house(`10-1/2"`, ["face.rail.top", [0, 0, -25]]);
  house(`19-1/2"`, ["floor.1", [0, 0, 16]]);
  house(`30-1/2"`, ["face.rail.top", [15, 0, -5]]); // over half of the bay only
  house(`30-1/2"`, ["back.rail.top", [0, 0, -5]]);
  house(`30-1/2"`, ["back.rail.bottom", [0, 0, 5]]);
  // The rail under the floor: no opening is left, and no number is true.
  assert.equal(your(HOUSE, ["face.rail.top", [0, 0, -36]]), "Your fridge's make and model (an opening held as drawn).");
  assert.match(lines(HOUSE, ["face.rail.top", [0, 0, -36]])[0]!, /^Fridge bay and freezer bay, each holding an opening as drawn for your under-counter appliance; /);
});

test("a bay and the opening held in it are read at their narrowest, front to back, and never say different things (step 2.44g)", () => {
  const read = (params: Record<string, unknown>, ...moves: [string, [number, number, number]][]) => { const [, bays, your] = lines(params, ...moves); return [/\((\S+) (?:fridge|door)/.exec(bays!)![1], /; an? (\S+) W opening held/.exec(your!)![1]]; };
  // Everything at either side of an end bay on the room floor: its back frame's end stile stands behind what it holds, as built.
  assert.deepEqual(read(CLIENT_C), [`24-1/2"`, `24-1/2"`]);
  for (const [part, x] of [["frame.leg.BL", 4], ["side.rail.L.top", 4], ["back.stile.2", -4], ["depth.rail.2.top", -4], ["divider.1", -4]] as const)
    assert.deepEqual(read(CLIENT_C, [part, [x, 0, 0]]), part === "divider.1" ? [`21-1/2"`, `21-1/2"`] : [`20-1/2"`, `20-1/2"`], part);
  // An enclosure's liners and surround narrow it by a little, and what comes in past them narrows both lines.
  assert.deepEqual(read(CLIENT_B_BASE, ["divider.1", [-3, 0, 0]]), [`16-1/2"`, `16-3/8"`]);
  assert.deepEqual(read(CLIENT_B_BASE, ["back.stile.2", [-3, 0, 0]]), [`15-1/2"`, `15-3/8"`]);
  // A middle bay on the room floor.
  const middle = { ...HOUSE, bays: [{ w: 25, door: MESH_DOOR }, { w: 25, appliance: { kind: "fridge", model: "XO", w: 24, h: 34.25, on_floor: true } }, { w: 25, door: MESH_DOOR }] };
  assert.deepEqual(lines(middle, ["depth.rail.2.top", [3, 0, 0]]).slice(1), [`Bays left to right (25" door, 22" fridge, 25" door shown).`, `Your fridge: XO (24" W x 34-1/4" H; a 22" W opening held).`]);
  // One side past the other: no width is true.
  assert.deepEqual(lines(CLIENT_C, ["frame.leg.FL", [50, 0, 0]]).slice(1, 3), [`Bays left to right (fridge as drawn, 25" door, 24-1/2" freezer shown).`, `Your fridge: XO XOU24BCGSX (24" W x 34-1/4" H; an opening held as drawn).`]);
});

// Step 2.44h: the shop holds the opening the parts leave, the one the customer signs.
const shopNotes = (params: Record<string, unknown>, ...moves: [string, [number, number, number]][]) =>
  buildDesign({ schema: SCHEMA, customer: "Client C", job: "Bar", item: "Bar", version: "v1", qty: 1, template: bar.ID, params, overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) }).notes;
const find = (notes: string[], start: string) => notes.find((n) => n.startsWith(start))!;

test("the shop's HOLD follows a stile, a rail and a header moved by hand (step 2.44h)", () => {
  assert.match(find(shopNotes(CLIENT_C), "Bay 1"), /: HOLD 24-1\/2 in OPENING, 34-1\/2" clear from the floor to the top's underside \(on the room floor\)\.$/);
  const stile = [["face.stile.2", [-1, 0, 0]]] as [string, [number, number, number]][];
  assert.match(find(shopNotes(CLIENT_C, ...stile), "Bay 1"), /: HOLD 23-1\/2 in OPENING, 34-1\/2" clear /);
  assert.match(find(shopNotes(CLIENT_C, ...stile), "Bays left"), /^Bays left to right: 23-1\/2 fridge, 25 door, 24-1\/2 freezer; /);
  assert.match(find(shopNotes(CLIENT_C, ["top.slab", [0, 0, -5]]), "Bay 1"), /: HOLD 24-1\/2 in OPENING, 29-1\/2" clear /);
  assert.match(find(shopNotes(CLIENT_B_BASE, ["appliance.1.header", [0, 0, -5]], ["appliance.1.liner.L", [1, 0, 0]]), "Bay 1"), /: HOLD 17-1\/4 in OPENING inside the surround, 29" clear from the floor to the header /);
  assert.match(find(shopNotes(HOUSE, ["face.rail.top", [0, 0, -2]]), "Bay 1"), /: HOLD 25 in OPENING, 33-1\/2" clear from the floor to the top rail /);
  // One side past the other, or the rail under the floor: no number to hold, and the shop is told where to look.
  const none = find(shopNotes(CLIENT_C, ["frame.leg.FL", [50, 0, 0]], ["top.slab", [0, 0, -40]]), "Bay 1");
  assert.match(none, /: HOLD the OPENING as drawn, its clear height as drawn\. As drawn: see the elevations\.$/);
  // The room floor is where the bar stands, also with a leg let down.
  assert.match(find(shopNotes(CLIENT_C, ["frame.leg.FR", [0, 0, -4]]), "Bay 1"), /: HOLD 24-1\/2 in OPENING, 38-1\/2" clear /);
});

test("the stiles are counted front and back: two in front of the wet bar, whose end bays stand on the room floor (step 2.44h)", () => {
  assert.match(find(shopNotes(CLIENT_C), "Bays left"), / freezer; 2 stiles in front and 4 at the back\. /);
  assert.match(find(shopNotes(HOUSE), "Bays left"), / freezer; 4 stiles front and back\. /);
});
