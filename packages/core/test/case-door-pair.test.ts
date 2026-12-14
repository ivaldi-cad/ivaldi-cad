// Door pairs (R58; Dave, 2026-12-10, Client B kitchen question 4): where one door would be over 30, a pair, built the way
// Client B's base v8 r2 r3 builds his 48 bay: a 1x1 centre tube in the face frame, rail to rail at the bay's centre,
// and two doors each 1/4 over the stile and 1/4 over the centre tube (R9), hinged on the outer stiles (R3), each with its
// catch (R59). Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

/** A case of one 44 bay (W 54: 54 - 6 = 48 between the legs, less two 2 end stiles), HRPO door boxes, as Client B's. */
const PAIR = { W: 54, D: 24, H: 36, side_panels: "hrpo", back: "closed", dividers: false,
  bays: [{ w: 44, door: { pair: true, boxes: [{ fill: "hrpo", h: 28 }] } }] };
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => consoleCase.build(p), (e: unknown) => e instanceof Refusal && re.test((e as Error).message), String(re));
const solid = (ps: Part[], re: RegExp) => ps.filter((p) => p.shape !== "item" && re.test(p.role)).map((p) => worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4)));

test("a pair over a 44 opening: a 1x1 centre tube rail to rail, and two doors 1/4 over the stiles and the tube", () => {
  const b = consoleCase.build(PAIR);
  // The opening 5 to 49 between the end stiles (legs 1 to 3 and 51 to 53); the centre tube 26.5 to 27.5.
  assert.deepEqual(solid(b.parts, /^face\.centre\.1$/), [[26.5, 27.5, 2, 3, 4, 33.5]]);
  assert.equal(b.parts.find((p) => p.role === "face.centre.1")!.name, "1x1 Door Center 29.5");
  // Door L: 5 - 1/4 to 26.5 + 1/4; door R: 27.5 - 1/4 to 49 + 1/4. Each 22 wide (R58: at most 30).
  const tubes = (L: string) => { const xs = solid(b.parts, new RegExp(`^door\.${L}\.tube\.`)); return [Math.min(...xs.map((x) => x[0]!)), Math.max(...xs.map((x) => x[1]!))]; };
  assert.deepEqual(tubes("L"), [4.75, 26.75]);
  assert.deepEqual(tubes("R"), [27.25, 49.25]);
  // Hinged on the outer stiles, a catch each.
  const hinges = b.parts.filter((p) => /^door\.[LR]\.hinge\./.test(p.role));
  assert.equal(hinges.length, 4);
  for (const h of hinges) {
    const xs = h.shape === "item" ? (h.bodies ?? []).map((q) => (q.box[0] + q.box[1]) / 2) : [];
    assert.ok(h.role.startsWith("door.L") ? xs.every((x) => x < 5) : xs.every((x) => x > 49), h.role);
  }
  assert.equal(b.parts.filter((p) => /^door\.[LR]\.magnet$/.test(p.role)).length, 2);
  assert.match(b.notes.join("\n"), /Bay 1: a pair of doors meeting on a 1x1 centre tube \(R58: one door would be 44-1\/2" wide; Client B base v8 r2, Dave 2026-12-10\)/);
});

test("a pair only where one door would be over 30, and a door over 30 asks for a pair", () => {
  refuses({ ...PAIR, W: 38, bays: [{ w: 28, door: { pair: true } }] },
    /Bay 1: one door would be 28-1\/2" wide, inside the 30" a single door may be \(R58\): a pair goes only where one door would be wider \(Dave, 2026-12-10\)/);
  refuses({ ...PAIR, bays: [{ w: 44, door: { hinge: "L" } }] }, /The door on bay 1 would be 44-1\/2" wide; the widest single door is 30" \(R58\): give it "pair": true/);
  refuses({ ...PAIR, bays: [{ w: 44, door: { pair: true, hinge: "L" } }] }, /The door on bay 1: a pair hinges on its outer stiles: leave "hinge" out/);
});

test("the customer's sheet counts a pair as two doors and names the bay a pair", () => {
  const c = consoleCase.customer(PAIR);
  assert.match(c.spec.join("\n"), /^2 doors, each a steel panel\.$/m);
  assert.doesNotMatch(c.spec.join("\n"), /1 door\b/);
});
