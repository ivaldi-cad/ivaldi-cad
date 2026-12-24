// Step 3.1b, row E09: the overlap check reaches the bent lips and the steel round each bend, and leaves the hollow, the
// corner reliefs and the relief slots empty. Hand numbers, 16 ga: t = R = 0.0598, so a 90 bend's outer radius is 0.1196,
// centred 0.1196 in from the lip's outside face and up from the plate's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, type Design } from "@gerarden-cad/core";
import { worldBox, type Part, type Vec3 } from "@gerarden-cad/core/part";
import { analyse } from "../src/index.ts";
import { dot, volume } from "../src/convex.ts";
import { pieces, type Solid } from "../src/shape.ts";

const t = 0.0598, s = 0.1196;
type Way = "up" | "down";
type Lip = { edge: string; angle?: number; from?: number; to?: number; way?: Way };
const ALL: Lip[] = ["bottom", "right", "top", "left"].map((edge) => ({ edge }));

/** A 10 x 6 tray with 2 in lips: the plate's outside face at z 0 for lips up, at z 2 for lips down. Parts[0] is the tray. */
function build(way: Way, lips: Lip[], ...more: object[]) {
  const drawn = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, way === "up" ? t : 2], w: 10, h: 6 },
    ...lips.map((l) => ({ kind: "flange", name: `Lip ${l.edge}`, plate: "Tray", height: 2, angle: 90, way, ...l })), ...more];
  const d = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  return buildDesign(d).parts;
}
/** A 16 ga fin standing on edge, its right face at x, from y0 to y1 and, lips up, from z0 to z1 (mirrored about z 1 for lips down). */
const fin = (way: Way, y0: number, y1: number, z0: number, z1: number, x = 5) =>
  ({ kind: "plate", name: "Fin", stock: "sheet 16ga", plane: "side", at: [x, y0, way === "up" ? z0 : 2 - z1], w: y1 - y0, h: z1 - z0 });
const WAYS = ["up", "down"] as const;

test("E09: a blade through a tray's lip is an overlap", () => {
  for (const way of WAYS) {
    const r = analyse(build(way, ALL, fin(way, -0.5, 0.5, 0.5, 1.5)));
    assert.equal(r.clashes.length, 1, `lips ${way}`);
    // Through the front lip, t thick from y 0: t of blade x t of lip x 1 tall.
    assert.ok(Math.abs(r.clashes[0]!.volume - t * t) < 1e-6, `lips ${way}: ${r.clashes[0]!.volume} in3, by hand ${t * t}`);
  }
});

test("E09: a blade through the steel of a bend is an overlap", () => {
  // A 16 ga strip laid flat from y -0.5 to 0.05, filling z 0.0598 to 0.1196: over the plate and under the leg, only the bend is there.
  for (const way of WAYS) {
    const strip = { kind: "plate", name: "Strip", stock: "sheet 16ga", plane: "top", at: [4, -0.5, way === "up" ? s : 2 - t], w: 2, h: 0.55 };
    assert.equal(analyse(build(way, ALL, strip)).clashes.length, 1, `lips ${way}`);
  }
});

test("E09: a face 0.0029 into the outside of a bend is an overlap, not a joint", () => {
  // The Tester's case on PR 169: an 85 degree lip, and a 10 x 1 plate whose face passes 0.1167 from the bend's axis, 0.0029
  // inside its 0.1196 outer radius. The Tester's figures have the tray's underside at z 1; here it is at 0.
  const [tray, plate] = build("up", [{ edge: "bottom", angle: 85 }], { kind: "plate", name: "Plate", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], w: 10, h: 1 }) as [Part, Solid];
  const place = { o: [0, -0.40017139187355794, 1.2655188209081065 - 1] as Vec3, x: [1, 0, 0] as Vec3, y: [0, 0.814959255181988, -0.5795182588954548] as Vec3 };
  const r = analyse([tray, { ...plate, place }]);
  assert.equal(r.clashes.length, 1, `not a clash: ${r.worst?.depth} in deep, ${r.worst?.volume} in3`);
  assert.ok(Math.abs(r.clashes[0]!.depth - 0.0029) < 0.0001, `${r.clashes[0]!.depth} in deep, by hand 0.0029`);
});

test("E09: a part just outside a bend's round corner is clear of it", () => {
  // Its corner at (0.030, 0.030) is 0.1267 from the bend's centre, 0.007 outside the 0.1196 outer radius.
  for (const way of WAYS) {
    const r = analyse(build(way, ALL, fin(way, -0.5, 0.03, -0.5, 0.03)));
    assert.deepEqual([r.clashes.length, r.joints.length], [0, 0], `lips ${way}`);
  }
});

test("E09: a lid resting on the lips touches them and does not float", () => {
  for (const way of WAYS) {
    const lid = { kind: "plate", name: "Lid", stock: "sheet 16ga", plane: "top", at: [0, 0, way === "up" ? 2 + t : 0], w: 10, h: 6 };
    const r = analyse(build(way, ALL, lid));
    assert.deepEqual([r.clashes.length, r.joints.length, r.islands.length], [0, 1, 1], `lips ${way}`);
  }
});

test("E09: inside the tray, a part on a lip's inner face is joined and a part clear of the lips is left alone", () => {
  for (const way of WAYS) {
    const on = analyse(build(way, ALL, fin(way, t, 2, 0.5, 1.5)));
    assert.deepEqual([on.clashes.length, on.joints.length, on.islands.length], [0, 1, 1], `lips ${way}, on the lip`);
    const clear = analyse(build(way, ALL, fin(way, 1, 5, 0.5, 1.5)));
    assert.deepEqual([clear.clashes.length, clear.joints.length], [0, 0], `lips ${way}, clear`);
    // Tucked into the corner under the bend: (0.08, 0.08) is 0.056 from the bend's centre, inside its 0.0598 inner radius.
    assert.equal(analyse(build(way, ALL, fin(way, 0.08, 1, 0.08, 1))).clashes.length, 0, `lips ${way}, in the corner`);
  }
});

test("E09: a corner relief, a relief slot and a lip stopping short stay empty, and the steel beside them is found", () => {
  for (const way of WAYS) {
    const count = (lips: Lip[], part: object) => analyse(build(way, lips, part)).clashes.length;
    // The left lip's post: the lips start 0.16 from the corner, so at y 0 to 0.1 there is nothing; at y 1 there is the lip.
    assert.equal(count(ALL, fin(way, 0, 0.1, 0.5, 1.5, t)), 0, `lips ${way}, corner relief`);
    assert.equal(count(ALL, fin(way, 1, 1.1, 0.5, 1.5, t)), 1, `lips ${way}, left lip`);
    // A front lip that starts 2 in along: a slot t wide and 0.1794 deep before it, and no lip before that.
    const short = [{ edge: "bottom", from: 2 }];
    assert.equal(count(short, fin(way, -0.5, 0.17, -0.5, 1, 2)), 0, `lips ${way}, relief slot`);
    assert.equal(count(short, fin(way, -0.5, 0.05, 0.5, 1.5, 1)), 0, `lips ${way}, short of the lip`);
    assert.equal(count(short, fin(way, -0.5, 0.05, 0.5, 1.5, 3)), 1, `lips ${way}, the lip`);
  }
});

test("E09: the overlap check's pieces stay inside the real steel of a lip and leave none of it out", () => {
  // By hand, one 90 lip along the 10 in edge: flat 10 x (6 - s) x t, a quarter ring 10 x pi/4 (s^2 - t^2), leg 10 x (2 - s) x t.
  const steel = 10 * (6 - s) * t + 10 * (Math.PI / 4) * (s * s - t * t) + 10 * (2 - s) * t, e = 1e-9;
  for (const way of WAYS) {
    const tray = pieces(build(way, [{ edge: "bottom" }])[0] as Solid);
    const total = tray.reduce((v, p) => v + volume(p.poly), 0);
    assert.ok(Math.abs(total - steel) < 0.001, `lips ${way}: ${total} in3, by hand ${steel}`);
    for (const { poly } of tray) {
      for (const f of poly.faces) {
        f.pts.forEach((a, i) => {
          const b = f.pts[(i + 1) % f.pts.length]!;
          for (const [x, y, z0] of [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as const]) {
            const z = way === "up" ? z0 : 2 - z0, r = Math.hypot(y - s, z - s);
            const flat = y >= s - e && y <= 6 + e && z >= -e && z <= t + e, leg = z >= s - e && z <= 2 + e && y >= -e && y <= t + e;
            const bend = y <= s + e && z <= s + e && r >= t - 0.001 && r <= s + e;
            assert.ok(x >= -e && x <= 10 + e && (flat || leg || bend), `lips ${way}: (${x}, ${y}, ${z0}) is off the steel`);
          }
        });
      }
    }
  }
});

test("E09: the overlap check's pieces reach as far as the part's own box, at other angles and part-way lips", () => {
  const shapes: [string, Lip[]][] = [
    ["45 all round", ALL.map((l) => ({ ...l, angle: 45 }))],
    ["110 all round", ALL.map((l) => ({ ...l, angle: 110, height: 0.25 }))], // taller ones lean into each other at the corners and are refused (3.1c)
    ["135 two sides", [{ edge: "bottom", angle: 135 }, { edge: "top", angle: 135 }]],
    ["part way", [{ edge: "bottom", from: 1, to: 2 }, { edge: "right", angle: 30 }]],
  ];
  for (const way of WAYS) {
    for (const [name, lips] of shapes) {
      const part = build(way, lips)[0] as Solid;
      const pts = pieces(part).flatMap((p) => p.poly.faces.flatMap((f) => f.pts));
      const got = [0, 1, 2].flatMap((i) => [Math.min(...pts.map((p) => p[i]!)), Math.max(...pts.map((p) => p[i]!))]);
      worldBox(part).forEach((v, i) => assert.ok(Math.abs(got[i]! - v) <= 0.001, `${name}, lips ${way}: ${got} against the box ${worldBox(part)}`));
    }
  }
});

test("E09: a lip stopped the least it may be from its neighbour adds no steel", () => {
  // 0.1794 = the neighbour's setback 0.1196 + a relief 0.0598, so at the right the slot's side is on that bend's start line.
  // By hand: flat t x ((10 - 2s)(6 - s), less the two slots' t x t, plus the plain (0.5 - t - s) x s past the left one), and
  // each inch of lip a quarter ring pi/4 (s^2 - t^2) + (2 - s) t.
  const flat = (10 - 2 * s) * (6 - s) - 2 * t * t + (0.5 - t - s) * s;
  const steel = t * flat + ((Math.PI / 4) * (s * s - t * t) + (2 - s) * t) * (6 + 6 + 10 - 0.1794 - 0.5);
  const part = build("up", [{ edge: "right" }, { edge: "top", from: 0.1794, to: 0.5 }, { edge: "left" }])[0] as Solid;
  const total = pieces(part).reduce((v, p) => v + volume(p.poly), 0);
  assert.ok(Math.abs(total - steel) < 0.002, `${total} in3, by hand ${steel}`);
});

test("E09: at 120 degrees the pieces still form, and the bend beside the corner relief is there", () => {
  // 16 ga at 120: setback 0.1196 tan 60 = 0.2072 and the neutral line 0.1195 inside the edge. The relief circle grows from
  // 0.1196 to 0.1240, to where the bends' start lines cross (3.1c). 0.002 before the flat passes the edge it ends 0.159
  // along: x 0.16 of the front lip is steel there (the left lip bends down, out of the way).
  const part = build("up", [{ edge: "bottom", angle: 120 }, { edge: "left", angle: 120, way: "down" }])[0] as Solid;
  const point = [0.16, 0.1444, 0.1903] as const;
  assert.ok(pieces(part).some((p) => p.planes.every((pl) => dot(pl.n, point) - pl.d <= 1e-9)), "no piece holds the point");
});

test("E09: the whole scene leaned 30 degrees, the tray clashes and touches as it did square", () => {
  const c = Math.cos(Math.PI / 6), n = Math.sin(Math.PI / 6);
  const turn = ([x, y, z]: Vec3): Vec3 => [x, y * c - z * n, y * n + z * c];
  const leaned = (parts: Part[]) => analyse(parts.map((p) => (p.shape === "item" ? p : { ...p, place: { o: turn(p.place.o), x: turn(p.place.x), y: turn(p.place.y) } })));
  for (const way of WAYS) {
    // Through the front lip, the same t x t x 1 as square to the room.
    const through = leaned(build(way, ALL, fin(way, -0.5, 0.5, 0.5, 1.5)));
    assert.equal(through.clashes.length, 1, `lips ${way}`);
    assert.ok(Math.abs(through.clashes[0]!.volume - t * t) < 1e-6, `lips ${way}: ${through.clashes[0]!.volume} in3`);
    const on = leaned(build(way, ALL, fin(way, t, 2, 0.5, 1.5)));
    assert.deepEqual([on.clashes.length, on.joints.length, on.islands.length], [0, 1, 1], `lips ${way}, on the lip`);
    const outside = leaned(build(way, ALL, fin(way, -0.5, 0.03, -0.5, 0.03)));
    assert.deepEqual([outside.clashes.length, outside.joints.length], [0, 0], `lips ${way}, outside the corner`);
  }
});
