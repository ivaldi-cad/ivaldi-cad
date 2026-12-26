// Step 2.8k: many made up solids, each with one to four holes that are drilled again, filled, cut into and joined over. What the note
// of each line says is cut into a fresh block with the same cuts and joins and no holes, and the two are laid on each other: a wrong
// size, depth, angle, side or count leaves steel that only one of them has. Each solid has its own fixed
// seed. The suite takes the first 12; SWEEP=0,100 looks at those from 0 up to 100, in about 70 seconds.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { drawCircle, makeBox, makeCylinder, Plane, type Shape3D, type Sketch } from "replicad";
import { boxOf, initKernel, volumeOf } from "@gerarden-cad/brep";
import type { ShopSolid } from "@gerarden-cad/shop";
import { holeNotes } from "../src/holes.ts";

before(() => initKernel());
type V = [number, number, number];
const [FROM, TO] = (process.env.SWEEP ?? "0,12").split(",").map(Number) as [number, number], RAW = { simplify: false }, SPOTS: [number, number][] = [[2, 1.25], [6, 1.25], [2, 3.75], [6, 3.75]];
const size = (text: string) => { const m = /\[([\d.]+)\]/.exec(text); if (m) return Number(m[1]); return text.trim().split("-").reduce((t, x) => { const [a, b] = x.split("/").map(Number); return t + a! / (b ?? 1); }, 0); };

/** What a countersink takes out, from its own width at the face to the hole's. */
const sink = ([x, y, z]: V, way: number, wide: number, d: number, angle: number) => {
  const ring = (r: number, h: number) => drawCircle(r).sketchOnPlane(new Plane([x, y, z + way * h], null, [0, 0, 1])) as Sketch;
  return ring(wide / 2, 0).loftWith(ring(d / 2, (wide - d) / 2 / Math.tan(angle * Math.PI / 360)), { ruled: true });
};

test("no note of a made up solid says a wrong size or a wrong count", (t) => {
  let seed = 0;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; }, pick = <X>(xs: readonly X[]) => xs[Math.floor(rnd() * xs.length)]!;
  let lines = 0, bare = 0, gone = 0, sized = 0;
  for (let k = FROM; k < TO; k++) {
    seed = 288 + 7919 * k; rnd(); rnd();
    let body: Shape3D = makeBox([0, 0, 0], [8, 5, 2]), fresh: Shape3D = body.clone();
    const did: string[] = [], drills: { spot: number; step: object }[] = [];
    const box = (op: "cut" | "fuse", lo: V, hi: V) => { body = body[op](makeBox(lo, hi) as never); fresh = fresh[op](makeBox(lo, hi) as never); did.push(`${op} ${lo} to ${hi}`); };
    const change = (spot: number) => {
      const [x, y] = SPOTS[spot]!, z = pick([[0, 2], [0, 1], [1, 2], [1.625, 2], [0.5, 1.5], [1.75, 2.25]] as const);
      const what = pick(["fill", "fill", "over", "over", "top", "bottom", "half", "slot", "hollow"]);
      if (what === "fill") box("fuse", [x - 0.8, y - 0.8, z[0]], [x + 0.8, y + 0.8, z[1]]);
      if (what === "over") box("fuse", [x + pick([0.1, 0.246, 0.3, 0.4]), y - 0.8, z[0]], [x + 0.9, y + 0.8, z[1]]);
      if (what === "top") box("cut", [0, 0, 2 - pick([0.125, 0.25, 0.5])], [8, 5, 3]);
      if (what === "bottom") box("cut", [0, 0, -1], [8, 5, pick([0.25, 0.5, 0.9999])]);
      if (what === "half") box("cut", [0, 0, 1.75], [x, 5, 3]);
      if (what === "slot") box("cut", [0, y - 0.0625, 1.5], [8, y + 0.0625, 3]);
      if (what === "hollow") box("cut", [0, 0.25, 0.75], [8, 4.75, 1.25]);
    };
    const n = 1 + Math.floor(rnd() * 4), shared = rnd() < 0.6;
    for (let i = 0; i < n; i++) {
      // From the top or from the bottom, all the way or part of it, plain or with a wider top.
      const spot = shared ? Math.floor(rnd() * 1.5) : i, [x, y] = SPOTS[spot]!, d = pick([0.25, 0.3, 0.4375, 0.5, 0.5, 0.5001, 0.625]), up = rnd() < 0.3;
      const reach = boxOf(body), at = up ? reach[4] : reach[5], long = pick([6, 6, 0.5, 0.75, 1, 1.25, 1.75]), way = up ? 1 : -1, top = pick(["none", "bore", "sink"]);
      body = body.cut(makeCylinder(d / 2, long, [x, y, at], [0, 0, way]));
      if (top === "bore") body = body.cut(makeCylinder(0.5, 0.375, [x, y, at], [0, 0, way]));
      if (top === "sink") body = body.cut(sink([x, y, at], way, 1, d, 90));
      did.push(`drill ${d} at ${x},${y},${at} ${way * long} ${top}`);
      drills.push({ spot, step: { op: "drill", plane: { origin: [0, 0, at], x: [1, 0, 0], normal: [0, 0, 1] }, circles: [{ id: "o1", x, y, d }], depth: "through" } });
      for (let c = pick([0, 0, 1, 1, 2]); c > 0; c--) change(spot);
    }
    const solid = (steps: object[]) => [{ line: {}, shapes: [body], steps }] as unknown as ShopSolid[], what = `solid ${k}: ${did.join("; ")}`;
    let all = 0;
    for (const [spot, [x, y]] of SPOTS.entries()) {
      const mine = drills.filter((s) => s.spot === spot).map((s) => s.step);
      if (!mine.length) continue;
      const notes = holeNotes(solid(mine));
      lines++; all += notes.reduce((t, s) => t + Number(/: (\d+) x Ø/.exec(s)?.[1] ?? 1), 0);
      if (notes.some((s) => s.startsWith("Drilled"))) { assert.equal(notes.length, 1, what); assert.doesNotMatch(notes[0]!, /Ø|\//, what); bare++; continue; }
      if (notes.length) sized++; else gone++;
      const column = () => makeBox([x - 1, y - 1, -2], [x + 1, y + 1, 4]), is = body.clone().intersect(column(), RAW), was = fresh.clone().intersect(column(), RAW), a = volumeOf(is);
      let slack = 1e-6; // CAD: cubic inches
      const cutters = notes.map((s): Shape3D[][] => {
        const m = /^Hole: Ø(.+?) (?:(through one wall)|(through)|x (.+?) deep)(?:, counterbore Ø(.+?) x (.+?) deep)?(?:, countersink Ø(.+?) at ([\d.]+) degrees)?(?:, its wall not whole all round)?(?:, from the (bottom|top))?\.$/.exec(s);
        assert.ok(m, `${s} ${what}`);
        const [, dia, wall, , deep, bore, seat, cone, angle, side] = m, d = size(dia!), wide = size(bore ?? cone ?? dia!), way = side === "bottom" ? 1 : -1;
        if (cone) slack = 3e-4; // CAD: a width that a planed countersink leaves is rounded to four decimals
        // It goes in at a face with steel under its top. With a hollow in the part there is more than one, and a note says which only by its side.
        const runs = was.clone().intersect(makeCylinder(wide / 2, 6, [x, y, -2]), RAW).solids.map((b) => boxOf(b)).sort((p, q) => way * (p[4] - q[4]));
        return runs.map((run) => {
          const start = run[way === -1 ? 5 : 4], pin = (dd: number, long: number) => makeCylinder(dd / 2, long, [x, y, start], [0, 0, way]);
          return [pin(d, wall ? run[5] - run[4] : deep ? size(deep) : 6), ...(bore ? [pin(wide, size(seat!))] : []), ...(cone ? [sink([x, y, start], way, wide, d, Number(angle))] : [])];
        });
      });
      let off = "";
      const fits = (want: Shape3D, left: Shape3D[][][]): boolean => {
        if (left.length) return left[0]!.some((c) => fits(c.reduce((w, one) => w.cut(one, RAW), want.clone()), left.slice(1)));
        const b = volumeOf(want), both = Math.abs(a - b) < slack ? volumeOf(is.clone().intersect(want, RAW)) : 0;
        off ||= `${a} cu in there, ${b} by the note, ${both} in both`;
        return Math.abs(a - b) < slack && Math.abs(a - both) < slack;
      };
      assert.ok(fits(was, cutters), `${notes.join(" ") || "no note"}: ${off}. ${what}`);
    }
    if (new Set(drills.map((s) => s.spot)).size > 1) assert.equal(holeNotes(solid(drills.map((s) => s.step))).reduce((t, s) => t + Number(/^Drilled in (\d+)/.exec(s)?.[1] ?? /: (\d+) x Ø/.exec(s)?.[1] ?? 1), 0), all, `the count of all. ${what}`);
  }
  assert.ok(sized > lines / 3, "most of them say something");
  t.diagnostic(`${TO - FROM} solids, ${lines} drilled lines: ${sized} with sizes, ${bare} with none, ${gone} with nothing left`);
});
