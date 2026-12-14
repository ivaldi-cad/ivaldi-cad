// An appliance on the room floor in its enclosure (Dave, 2026-12-10, "His bay as built"): Client B's fridge bay as his
// base v8 r2 r3 builds it. The end stile stays and runs to the floor; the stile beside the bay runs to the floor, and so does
// the back stile behind it; no depth rails; the divider beside it runs to 1/2 off the floor; 16 ga HRPO liners each side; a
// 1x1x1/8 angle surround and a 1/8 x 1/2 header in front of the face frame; a 16 ga HRPO back with 16 vent slots, 1/2 off the floor,
// where the back frame's end stile and bottom rail would be. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, worldBox, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
import { CLIENT_B_BASE } from "./client-b-kitchen.ts";

const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
};
const named = (ps: Part[], role: string) => ps.find((q) => q.role === role)!.name;

test("his fridge bay's frame: the end stile and the stiles beside it to the floor, no depth rails, the back open where the vented back goes", () => {
  const ps = bar.build(CLIENT_B_BASE).parts;
  assert.deepEqual(box(ps, "face.stile.L"), [3, 5, 2, 3, 0, 34.5]);
  assert.equal(named(ps, "face.stile.L"), "2x1 Stile L 34.5");
  assert.deepEqual(box(ps, "face.stile.2"), [23.5, 25.5, 2, 3, 0, 34.5]);
  assert.deepEqual(box(ps, "back.stile.2"), [23.5, 25.5, 21, 22, 0, 33.5]);
  assert.equal(ps.filter((p) => p.role.startsWith("depth.rail.")).length, 0);
  assert.equal(ps.filter((p) => p.role === "back.stile.L").length, 0);
  assert.deepEqual(box(ps, "back.rail.bottom"), [25.5, 141, 21, 22, 2, 4]);
  assert.equal(named(ps, "back.rail.bottom"), "2x1 Back Bottom Rail 115.5");
  // The divider beside it runs to 1/2 off the floor.
  const d = box(ps, "divider.1");
  assert.deepEqual([d[0], d[1], d[4]], [24.4701, 24.5299, 0.5]);
  assert.match(named(ps, "divider.1"), /^16ga Divider Fridge 17\.9375x33 \(1\/2 off floor\)$/);
});

test("his fridge bay's enclosure: liners, the angle surround, the header and the vented back", () => {
  const ps = bar.build(CLIENT_B_BASE).parts;
  assert.deepEqual(box(ps, "appliance.1.liner.L"), [5.0652, 5.125, 2, 21, 0.5, 34.5]);
  assert.deepEqual(box(ps, "appliance.1.liner.R"), [23.375, 23.4348, 2, 21, 0.5, 34.5]);
  assert.equal(named(ps, "appliance.1.liner.L"), "16ga HRPO Fridge Liner L 19x34 (1/2 off floor)");
  assert.deepEqual(box(ps, "appliance.1.surround.L"), [4.125, 5.125, 1, 2, 0, 34.5]);
  assert.deepEqual(box(ps, "appliance.1.surround.R"), [23.375, 24.375, 1, 2, 0, 34.5]);
  assert.equal(named(ps, "appliance.1.surround.L"), "1x1x1/8 Angle - Fridge Surround Left 34.5 (square cut)");
  assert.deepEqual(box(ps, "appliance.1.header"), [5.125, 23.375, 1, 1.125, 34, 34.5]);
  assert.equal(named(ps, "appliance.1.header"), "1/8x1/2 Flat - Fridge Surround Header 18.25");
  assert.deepEqual(box(ps, "appliance.1.back"), [3, 23.5, 22, 22.0598, 0.5, 34.5]);
  const back = ps.find((p) => p.role === "appliance.1.back") as SheetPart;
  assert.equal(back.name, "16ga HRPO Fridge Back Panel 20.5x34 (16 vent slots 6x0.5, 1/2 off floor)");
  // 16 slots 6 x 1/2: two columns 1-1/2 apart, centred; four rows from 1-1/2 up at 1-1/4, four down from 1-1/2 under its top (his laser file).
  const slots = back.outline!.holes.map((h) => {
    const pts = h.flatMap((s) => [s.a, s.b]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((x) => +x.toFixed(4)).join(",");
  }).sort();
  const want = [3.5, 11].flatMap((x) => [1.5, 2.75, 4, 5.25, 28.25, 29.5, 30.75, 32].map((y) => [x, x + 6, y, y + 0.5].join(","))).sort();
  assert.deepEqual(slots, want);
  assert.match(bar.build(CLIENT_B_BASE).notes.join("\n"), /the fridge in its enclosure \(Client B base v8 r2, Dave 2026-12-10\)/);
});

test("an enclosure only on the room floor, and only on an end bay", () => {
  const p = { ...CLIENT_B_BASE, bays: [{ ...CLIENT_B_BASE.bays[0], appliance: { kind: "fridge", w: 15.75, h: 33.5, enclosure: true } }, ...CLIENT_B_BASE.bays.slice(1)] };
  assert.throws(() => bar.build(p), (e: unknown) => e instanceof Refusal && /Bay 1: an "enclosure" goes with "on_floor": true \(Client B's fridge bay, Dave 2026-12-10\)/.test((e as Error).message));
  const mid = { ...CLIENT_B_BASE, bays: [CLIENT_B_BASE.bays[1], { ...CLIENT_B_BASE.bays[0], w: 18.5 }, CLIENT_B_BASE.bays[2], { ...CLIENT_B_BASE.bays[3], w: 48 }] };
  assert.throws(() => bar.build(mid), (e: unknown) => e instanceof Refusal && /Bay 2: an "enclosure" is built on an end bay only/.test((e as Error).message));
});
