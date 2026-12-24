// Step 3.1b, row E09: the overall size of a bent part is its folded shape, however it is turned.
// 16 ga from the published defaults: t 0.0598, inside radius R 0.0598, so the outer radius r = R + t = 0.1196.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, flatPattern, placement, SCHEMA, toWorld, worldBox, type Box, type Design, type Flange, type SheetPart, type Vec3 } from "../src/index.ts";

const t = 0.0598, R = 0.0598, r = R + t, c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);

/** A 10 x 6 plate drawn on the top, its underside at z 0 (local x, y, z are world X, Y, Z), with these lips. */
function tray(flanges: Flange[]): SheetPart {
  const drawn = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, t], w: 10, h: 6 },
    ...flanges.map((f, i) => ({ kind: "flange", name: `Lip ${i + 1}`, plate: "Tray", ...f }))];
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design);
  return parts[0] as SheetPart;
}
const lips = (way: "up" | "down"): Flange[] => (["bottom", "right", "top", "left"] as const).map((edge) => ({ edge, height: 2, angle: 90, way }));
/** The same part leaned 30 degrees back about the world X axis. */
const leaned = (p: SheetPart): SheetPart => ({ ...p, place: placement(p.place.o, [1, 0, 0], [0, c, s]) });
function near(box: Box, want: number[], what: string) {
  for (let k = 0; k < 6; k++) assert.ok(Math.abs(box[k]! - want[k]!) <= 0.001, `${what}, side ${"XXYYZZ"[k]}: the overall size says ${box[k]!.toFixed(4)}, by hand ${want[k]!.toFixed(4)}`);
}

test("E09: a 10 x 6 tray with a 2 in lip on each side reads 2 in tall, lips up or down", () => {
  // At 90 degrees each leg's outside face is on the plate's outside edge and ends 2 in from the far face.
  near(worldBox(tray(lips("up"))), [0, 10, 0, 6, 0, 2], "lips up");
  near(worldBox(tray(lips("down"))), [0, 10, 0, 6, t - 2, t], "lips down");
});

test("E09: the same trays leaned 30 degrees, by hand from the bend arcs and the legs' ends", () => {
  // World Y = y cos - z sin, Z = y sin + z cos. Lips up: the back leg's end is (0, 2) and the far leg's (6, 2); the far bend's
  // arc, centre (6 - r, r), is furthest back and the near one, centre (r, r), lowest, each r beyond its centre.
  near(worldBox(leaned(tray(lips("up")))), [0, 10, -2 * s, 6 * c - r * (c + s - 1), r * (s + c - 1), 6 * s + 2 * c], "lips up");
  // Lips down, ends at z = t - 2: the near arc, centre (r, -R), is furthest forward; the far arc, centre (6 - r, -R), highest.
  near(worldBox(leaned(tray(lips("down")))), [0, 10, R * s - r * (1 - c), 6 * c + (2 - t) * s, -(2 - t) * c, (6 - r) * s - R * c + r], "lips down");
});

test("E09: one lip that is not at 90 degrees, on one side only: on that side, the right way up", () => {
  const h = Math.SQRT1_2; // cos 45 = sin 45
  // The leg's outside corner is 2 cos 45 out and 2 sin 45 up; its inside corner is t back and t cos 45 higher.
  near(worldBox(tray([{ edge: "right", height: 2, angle: 45, way: "up" }])), [0, 10 + 2 * h, 0, 6, 0, (2 + t) * h], "right lip at 45");
  near(worldBox(tray([{ edge: "bottom", height: 2, angle: 45, way: "down" }])), [0, 10, -2 * h, 6, t - (2 + t) * h, t], "front lip at 45 down");
  // Past 90 the plate stops short of its own edge: the arc starts r tan(67.5) in from the edge and reaches out r.
  near(worldBox(tray([{ edge: "bottom", height: 2, angle: 135, way: "up" }])), [0, 10, r * (Math.tan((3 * Math.PI) / 8) - 1), 6, 0, 2 * h], "front lip at 135");
  // Stopping one relief short of a corner leaves no steel there: the slot takes it, and the front is still the arc's reach.
  near(worldBox(tray([{ edge: "bottom", height: 2, angle: 135, way: "up", to: t }])), [0, 10, r * (Math.tan((3 * Math.PI) / 8) - 1), 6, 0, 2 * h], "front lip one relief short");
});

/**
 * Every point of the folded part, got a second way: the edge of the flat pattern (what the laser cuts), in small steps, each
 * point bent round its flange's arc on both faces. A point n past the bend's start line is n / (R + K t) round the arc.
 */
function foldTheFlat(p: SheetPart): Vec3[] {
  const g = p.sheetMetal!.geom, { w, h } = g.plate, grow = (e: string) => g.flanges.find((f) => f.flange.edge === e)?.grow ?? 0;
  const out: Vec3[] = [];
  for (const seg of flatPattern(g).outline.outer) {
    let at: (u: number) => [number, number], len: number;
    if (seg.kind === "line") { at = (u) => [seg.a[0] + u * (seg.b[0] - seg.a[0]), seg.a[1] + u * (seg.b[1] - seg.a[1])]; len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]); }
    else {
      assert.equal(seg.kind, "arc");
      const rad = Math.hypot(seg.a[0] - seg.c[0], seg.a[1] - seg.c[1]), from = Math.atan2(seg.a[1] - seg.c[1], seg.a[0] - seg.c[0]);
      const ccw = (Math.atan2(seg.b[1] - seg.c[1], seg.b[0] - seg.c[0]) - from + 4 * Math.PI) % (2 * Math.PI), sweep = seg.ccw ? ccw : ccw - 2 * Math.PI;
      at = (u) => [seg.c[0] + rad * Math.cos(from + u * sweep), seg.c[1] + rad * Math.sin(from + u * sweep)]; len = rad * Math.abs(sweep);
    }
    const steps = Math.ceil(len / 0.002);
    for (let i = 0; i <= steps; i++) {
      const [fx, fy] = at(i / steps), x = fx - grow("left"), y = fy - grow("bottom"); // back in the plate's frame
      // Which flange this point is on, as (how far along its edge, how far out from it).
      const sides = { bottom: [x, -y], right: [y, x - w], top: [w - x, y - h], left: [h - y, -x] } as const;
      const f = g.flanges.find((q) => { const [along, n] = sides[q.flange.edge]; return n > -q.setback && along >= q.a - g.row.t / 2 && along <= q.b + g.row.t / 2; });
      if (!f) { out.push([x, y, 0], [x, y, g.row.t]); continue; }
      const [along, n] = sides[f.flange.edge], A = (f.flange.angle * Math.PI) / 180, on = n + f.setback;
      const th = Math.min(A, (on / f.allowance) * A), leg = Math.max(0, on - f.allowance);
      for (const [rad, z0] of [[g.row.inside_r + g.row.t, 0], [g.row.inside_r, g.row.t]] as const) {
        const nn = -f.setback + rad * Math.sin(th) + leg * Math.cos(A), zz = z0 + rad * (1 - Math.cos(th)) + leg * Math.sin(A);
        const z = f.flange.way === "up" ? zz : g.row.t - zz;
        const [px, py] = ({ bottom: [along, -nn], right: [w + nn, along], top: [w - along, h + nn], left: [-nn, h - along] } as const)[f.flange.edge];
        out.push([px, py, z]);
      }
    }
  }
  return out;
}

test("E09: a stop that leaves a nib the laser cannot cut is refused, saying what to change", () => {
  const lip: Flange = { edge: "bottom", height: 2, angle: 135, way: "up", to: 0.1 }; // 0.1 less the 0.0598 slot leaves 0.0402
  assert.throws(() => tray([lip]), /leaves 0\.0402 in of steel, under the 0\.0625 in the laser can cut.*: set the bottom flange's "to" to 0\.$/);
  assert.ok(tray([{ ...lip, to: 0 }]).sheetMetal);
});

test("E09: the overall size holds every point of the folded part and is no more than 0.001 larger, turned any way", () => {
  const mixed: Flange[] = [{ edge: "bottom", height: 0.5, angle: 45, way: "up" }, { edge: "right", height: 1, angle: 110, way: "down" }, { edge: "top", height: 2, angle: 90, way: "up" }];
  const parts: [string, Flange[]][] = [
    ["lips up", lips("up")], ["lips down", lips("down")], ["mixed angles", mixed],
    ["lips part way", [{ edge: "bottom", height: 2, angle: 135, way: "up", from: 1, to: 2 }, { edge: "left", height: 1, angle: 90, way: "down", from: 0.5 }]],
    ["a sliver of plain edge", [{ edge: "bottom", height: 2, angle: 135, way: "up", to: 0.2 }]],
    ["shallow", [{ edge: "bottom", height: 0.3, angle: 5, way: "up" }, { edge: "right", height: 0.3, angle: 5, way: "up" }]],
  ];
  const turns = [[0, 0, 0], [30, 0, 0], [0, 40, 0], [0, 0, 50], [35, 25, 15], [-55, 65, -20], [90, 45, 0], [125, -35, 200], [200, 15, 70]];
  for (const [name, flanges] of parts) {
    const flat = tray(flanges), local = foldTheFlat(flat);
    for (const turn of turns) {
      const [ax, ay, az] = turn.map((d) => (d * Math.PI) / 180) as [number, number, number];
      const rot = ([x, y, z]: Vec3): Vec3 => {
        const [y1, z1] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
        const [x2, z2] = [x * Math.cos(ay) + z1 * Math.sin(ay), -x * Math.sin(ay) + z1 * Math.cos(ay)];
        return [x2 * Math.cos(az) - y1 * Math.sin(az), x2 * Math.sin(az) + y1 * Math.cos(az), z2];
      };
      const p = { ...flat, place: placement([1, 2, 3], rot([1, 0, 0]), rot([0, 1, 0])) };
      const said = worldBox(p), pts = local.map((l) => toWorld(p.place, l));
      for (let k = 0; k < 3; k++) {
        const vals = pts.map((q) => q[k]!), lo = vals.reduce((a, b) => Math.min(a, b)), hi = vals.reduce((a, b) => Math.max(a, b));
        for (const [side, out] of [[2 * k, said[2 * k]! - lo], [2 * k + 1, hi - said[2 * k + 1]!]] as const) {
          assert.ok(out <= 0.0001, `${name} turned ${turn}, side ${"XXYYZZ"[side]}: a point sticks ${out.toFixed(4)} out of the box`);
          assert.ok(out >= -0.001, `${name} turned ${turn}, side ${"XXYYZZ"[side]}: the box is ${(-out).toFixed(4)} larger than the part`);
        }
      }
    }
  }
});
