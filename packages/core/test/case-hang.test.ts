// A case that hangs without being a kitchen's (Client A's wall display, docs/phase5/client-a-survey.md step 3): "hang" gives it
// the upper's frame and mounting (no toe, top flush at the back, 2x2 hanging rail, keyhole plates, pads) while its handles stay
// at mid-height; a kitchen upper still hangs. A hung case's legs do not stand on the floor, so their bottoms are exposed open
// tube ends: a 1/8 laser end cap welded on each, flush with the OD, the leg 1/8 shorter so the height stays, and no plastic
// plugs (R32, Dave 2026-11-08: "Plastic plugs are only for leg bottoms on the floor"). Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const DISPLAY = { W: 84, D: 12, H: 36, hang: true, side_panels: "wood", back: "closed", dividers: false,
  bays: [17, 17, 17, 17].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 30 }] } })) };
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
};

test("hang without kitchen: the upper's frame and mounting, legs 1/8 short on welded 1/8 end caps, no plugs", () => {
  const ps = consoleCase.build(DISPLAY).parts;
  assert.deepEqual(box(ps, "frame.leg.FL"), [1, 3, 1, 3, 0.125, 34.5]);
  assert.deepEqual(box(ps, "frame.leg.BR"), [81, 83, 10, 12, 0.125, 34.5]);
  for (const [k, b] of [["FL", [1, 3, 1, 3]], ["FR", [81, 83, 1, 3]], ["BL", [1, 3, 10, 12]], ["BR", [81, 83, 10, 12]]] as const) {
    const cap = ps.find((p) => p.role === `frame.leg.${k}.cap`);
    assert.ok(cap && cap.shape === "sheet", k);
    assert.equal(cap.name, `1/8 End Cap 2x2 ${k} (bottom of leg, R32)`);
    assert.equal(cap.stock, "plate 1/8");
    assert.deepEqual(box(ps, `frame.leg.${k}.cap`), [...b, 0, 0.125]);
  }
  assert.equal(ps.find((p) => p.role === "frame.leg.FL")!.name, "2x2 Leg FL 34.375");
  assert.equal(ps.find((p) => p.role === "leg-plugs"), undefined);
  assert.deepEqual(box(ps, "face.rail.bottom"), [3, 81, 2, 3, 0, 2]);
  assert.deepEqual(box(ps, "top.slab"), [0, 84, 0, 12, 34.5, 36]);
  assert.ok(ps.some((p) => p.role === "hang.plate.1") && ps.some((p) => p.role === "hang.pad.L"));
  assert.equal(ps.find((p) => p.role === "back.rail.top")!.name.includes("(hanging)"), true);
});

test("a kitchen upper hangs as before and gets the same end caps; a standing case keeps its plugs and full legs", () => {
  const up = consoleCase.build({ ...DISPLAY, hang: undefined, kitchen: "upper" }).parts;
  assert.deepEqual(box(up, "frame.leg.FL"), [1, 3, 1, 3, 0.125, 34.5]);
  assert.equal(up.filter((p) => /^frame\.leg\.\w\w\.cap$/.test(p.role)).length, 4);
  const stand = consoleCase.build({ ...DISPLAY, hang: undefined, bays: DISPLAY.bays.map((b) => ({ w: b.w, door: { hinge: b.door.hinge } })) }).parts;
  assert.equal(box(stand, "frame.leg.FL")[4], 0);
  assert.equal(stand.filter((p) => p.role.endsWith(".cap")).length, 0);
  assert.equal(stand.find((p) => p.role === "leg-plugs")?.shape, "item");
});

test("hang refused with a kitchen base, and when it is not true", () => {
  assert.throws(() => consoleCase.build({ ...DISPLAY, kitchen: "base" }), (e: unknown) => e instanceof Refusal && /stands on the floor/.test(e.message));
  assert.throws(() => consoleCase.build({ ...DISPLAY, hang: "yes" }), (e: unknown) => e instanceof Refusal && /"hang" is true/.test(e.message));
});
