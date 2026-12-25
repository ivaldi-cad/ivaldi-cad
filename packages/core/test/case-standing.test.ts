// A hutch that stands on a base (Client A's china hutch; DECISIONS 2026-12-10, Client A 5: "Add a standing hutch setting: no toe,
// 1/8 leg plates, front two tapped 5/16-18 for tie bolts up through the base top, 3/8 pins under the back two, matching holes in
// the base top"). Placed as Client A's file draws them: each leg 1/8 short on its plate, a 5/16-18 x 1-3/4 hex bolt with its head
// and washer under the base's 1-1/2 top (at the size of the standard ones since step 2.51: his file has both 0.625 across), a 3/8 x 3/4 pin welded under each back plate; the base's top drilled 3/8 at the hutch's
// leg centres, the hutch centred on it and flush at the back. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part, type ItemPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const HUTCH = { W: 92, D: 23, H: 48, standing: true, side_panels: "wood", back: "closed", dividers: false, shelves: [16.5598, 31.0598],
  bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })) };
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
};
const bodies = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role) as ItemPart | undefined;
  assert.ok(p && p.shape === "item", `no ${role}`);
  return p.bodies!.map((b) => `${b.name} ${b.box.map((x) => +x.toFixed(4)).join(",")}`);
};

test("a standing hutch: no toe, each leg 1/8 short on a 1/8 plate, the front two tapped for the tie bolts, no plugs", () => {
  const ps = consoleCase.build(HUTCH).parts;
  assert.deepEqual(box(ps, "frame.leg.FL"), [1, 3, 1, 3, 0.125, 46.5]);
  assert.equal(ps.find((p) => p.role === "frame.leg.FL")!.name, "2x2 Leg FL 46.375");
  assert.deepEqual(box(ps, "face.rail.bottom"), [3, 89, 2, 3, 0, 2]);
  assert.equal(ps.find((p) => p.role === "frame.leg.FL.cap")!.name, "1/8 Leg Bottom Plate 2x2 FL (tapped 5/16-18 for the tie bolt)");
  assert.equal(ps.find((p) => p.role === "frame.leg.BR.cap")!.name, "1/8 Leg Bottom Plate 2x2 BR");
  assert.deepEqual(box(ps, "frame.leg.BR.cap"), [89, 91, 20, 22, 0, 0.125]);
  assert.equal(ps.find((p) => p.role === "leg-plugs"), undefined);
  assert.equal(ps.some((p) => p.role.startsWith("hang.")), false);
});

test("two tie bolts up through the base top into the front plates; two pins welded under the back plates", () => {
  const ps = consoleCase.build(HUTCH).parts;
  assert.deepEqual(bodies(ps, "stand.bolt.FL"), [
    "5/16-18 x 1.75 Hex Bolt (up through the base top) FL 1.8438,2.1563,1.8438,2.1563,-1.5,0.125",
    "5/16 Flat Washer FL 1.5625,2.4375,1.5625,2.4375,-1.583,-1.5",
    "5/16 Hex Bolt Head FL 1.7115,2.2885,1.7115,2.2885,-1.786,-1.583",
  ]);
  assert.deepEqual(bodies(ps, "stand.pin.BR"), ["3/8 Locating Pin x 0.75 (welded under BR plate) 89.8125,90.1875,20.8125,21.1875,-0.75,0"]);
  assert.equal(ps.filter((p) => /^stand\.(bolt|pin)\./.test(p.role)).length, 4);
  // The bolt runs on through the plate's tapped hole to its top, as his file (z -1-1/2 to 1/8; it stopped at the plate's underside
  // until 11 Dec, client-a-differences.md hutch group 7); the hole is cut at the 5/16-18 tap drill (F, 0.257).
  const plate = ps.find((p) => p.role === "frame.leg.FL.cap")!;
  assert.ok(plate.shape === "sheet");
  assert.deepEqual(plate.holes, [{ x: 1, y: 1, d: 0.257 }]);
  const back = ps.find((p) => p.role === "frame.leg.BL.cap")!;
  assert.ok(back.shape === "sheet" && back.holes.length === 0);
});

test("the base's top drilled for the hutch: 3/8 at its leg centres, the hutch centred and flush at the back", () => {
  const BASE = { W: 96, D: 25, H: 37.5, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
    holes_for_hutch: { W: 92, D: 23 }, dividers: true, bays: [{ w: 42, door: { pair: true } }, { w: 42, door: { pair: true } }] };
  const b = consoleCase.build(BASE);
  assert.equal(b.parts.find((p) => p.role === "top.slab")!.name, "Ebony Oak Butcher Block Top 96x25x1.5 (2 x 3/8 tie-bolt holes front, 2 x 3/8 pin holes back)");
  assert.ok(b.notes.some((n) => n === "Top drilled for the hutch standing on it (92 x 23, centred, flush at the back): 3/8 holes at x 4 and 92, 4 in from the front for the tie bolts and 2 in from the back for the pins (Client A 5)."), b.notes.join("\n"));
  assert.throws(() => consoleCase.build({ ...BASE, holes_for_hutch: { W: 98, D: 23 } }), (e: unknown) => e instanceof Refusal && /wider than the base/.test(e.message));
});

test("standing refused with hang or a kitchen", () => {
  assert.throws(() => consoleCase.build({ ...HUTCH, hang: true }), (e: unknown) => e instanceof Refusal && /stands on a base/.test(e.message));
  assert.throws(() => consoleCase.build({ ...HUTCH, kitchen: "upper" }), (e: unknown) => e instanceof Refusal && /stands on a base/.test(e.message));
});
