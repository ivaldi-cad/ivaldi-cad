// Glass in a door's angle box (chunk 5b): R61 ("3/16" regular plate glass with polished edges and
// softened corners, held in with double-sided glass tape and a bead of glue around the perimeter")
// and Dave's pick of 2026-12-08 (PLAN Q6: "glass 3/16, sized like panels (angle OD - 5/8) until
// Brandon says otherwise, other glass a per-job choice"). Glass is bought (Brandon orders it,
// DECISIONS 2026-12-07 Q1), so it is a bought item shown for fit, on the hardware list by size; it
// takes no straps. Other glass (the Client A job's 1/4 wire and 1/8 antique) waits on
// docs/phase5/cabinet-differences.md question 10. Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, consoleCase, cutList, Refusal, type ItemPart, type Part } from "../src/index.ts";

/** The Client A hutch's front at the house's toe: 4 bays of 19, each door 19-1/2 x 44 (its doors' size), one glass box each. */
const glassDoor = (hinge: "L" | "R") => ({ w: 19, door: { hinge, boxes: [{ fill: "glass", h: 42 }] } });
const HUTCH = { W: 92, D: 23, H: 50, side_panels: "wood", back: "closed", dividers: false, bays: [glassDoor("L"), glassDoor("R"), glassDoor("L"), glassDoor("R")] };
const glassOf = (ps: Part[]) => ps.filter((p): p is ItemPart => p.shape === "item" && p.stock === "glass 3/16 plate");
const size = (b: readonly number[]) => [b[1]! - b[0]!, b[3]! - b[2]!, b[5]! - b[4]!].map((x) => +x.toFixed(4));

test("a glass box holds a 3/16 plate at the angle OD - 5/8, behind the flange, with no straps; the door keeps its handle", () => {
  const c = caseGoods.build(HUTCH);
  const tube = c.parts.find((p) => p.name.startsWith("1x1 Tube - Door 1 Top "))!;
  assert.ok(tube.shape === "linear" && tube.length === 19.5);
  assert.ok(c.parts.some((p) => p.shape === "linear" && p.name === "1x1 Tube - Door 1 Left 44 LP"));
  const glass = glassOf(c.parts);
  assert.equal(glass.length, 4);
  for (const g of glass) {
    assert.equal(g.name, "3/16 plate glass, polished edges, softened corners 16-7/8 x 41-3/8");
    assert.equal(g.orderedBy, "Brandon");
    assert.equal(g.qty, 1);
    assert.deepEqual(size(g.bodies![0]!.box), [16.875, 0.1875, 41.375]);
  }
  // The angle box is 17-1/2 x 42 (the tube's inside); the glass sits behind its 1/8 flange, 5/16 in from each edge.
  const door1 = glass.find((g) => g.role === "door.1.box1.glass")!.bodies![0]!.box;
  const ang = c.parts.filter((p) => p.role.startsWith("door.1.box1.frame."));
  assert.equal(ang.length, 4);
  assert.equal(c.parts.filter((p) => /^door\.\d\.box\d\.strap\./.test(p.role)).length, 0);
  assert.equal(door1[2], c.frame.fy0 + 0.125);
  assert.equal(c.parts.filter((p) => /^door\.\d\.handle$/.test(p.role)).length, 4);
  assert.match(c.notes.find((n) => n.startsWith("Door 1:"))!, /angle boxes bottom to top glass 42;/);
});

test("the glass is on the hardware list by size, ordered by Brandon; four the same size are one line of 4", () => {
  const cl = cutList(caseGoods.build(HUTCH).parts);
  const line = cl.hardware.filter((l) => /glass/.test(l.item));
  assert.deepEqual(line.map((l) => [l.qty, l.item, l.orderedBy]), [[4, "3/16 plate glass, polished edges, softened corners 16-7/8 x 41-3/8", "Brandon"]]);
  assert.equal(cl.laser.filter((l) => /glass/i.test(l.where)).length, 0);
  assert.equal(cl.mesh.length, 0);
});

test("glass mixes with other boxes in one door: glass over a wood box; only the wood box gets straps", () => {
  const c = caseGoods.build({ ...HUTCH, bays: [{ w: 19, door: { hinge: "L", boxes: [{ fill: "wood", h: 12 }, { fill: "glass", h: 30 }] } }, glassDoor("R"), glassDoor("L"), glassDoor("R")] });
  assert.equal(c.parts.filter((p) => /^door\.1\.box1\.strap\./.test(p.role)).length, 2);
  assert.equal(c.parts.filter((p) => /^door\.1\.box2\.strap\./.test(p.role)).length, 0);
  assert.deepEqual(size(glassOf(c.parts).find((g) => g.role === "door.1.box2.glass")!.bodies![0]!.box), [16.875, 0.1875, 29.375]);
});

test("glass goes in door boxes only: not on the sides, not on drawer faces", () => {
  assert.throws(() => caseGoods.build({ ...HUTCH, side_panels: "glass" }), (e: Error) => e instanceof Refusal && e.message === "Pick the side panels: wood, mesh or hrpo.");
  assert.throws(() => caseGoods.build({ ...HUTCH, bays: [{ w: 19, drawers: { faces: [22.25, 22.25], fill: "glass" } }, glassDoor("R"), glassDoor("L"), glassDoor("R")] }),
    (e: Error) => e instanceof Refusal && /"fill" is "wood" or "hrpo"/.test(e.message));
  assert.throws(() => caseGoods.build({ ...HUTCH, bays: [{ w: 19, door: { hinge: "L", boxes: [{ fill: "mirror", h: 42 }] } }, glassDoor("R"), glassDoor("L"), glassDoor("R")] }),
    (e: Error) => e instanceof Refusal && e.message === `The door on bay 1, box 1: give { "fill": "wood", "mesh", "hrpo" or "glass", "h": its outside height in inches }.`);
});

test("the customer's spec names glass doors", () => {
  const spec = consoleCase.customer(HUTCH).spec.join("\n");
  assert.match(spec, /4 doors, each a glass panel/);
});
