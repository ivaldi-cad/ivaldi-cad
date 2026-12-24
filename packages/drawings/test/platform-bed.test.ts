// Step 5.3: every size on the platform bed's view sheets against its parts and its cut list, for each size of bed, an odd
// one, the lowest and a tall one; row E09 of the error list for this bed. platform-bed-changes.test.ts has E16 and E17.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { cutList, drawnName, fraction, fractionWithDecimal } from "@gerarden-cad/core";
import { BEDS, boxes, design, make, platesOf, sizes, sizesOn, wanted, type Bed, type Made } from "./platform-bed-helpers.ts";

const made = new Map<Bed, Made>();
for (const k of Object.keys(BEDS) as Bed[]) made.set(k, await make(design(BEDS[k])));
after(() => { for (const m of made.values()) for (const b of m.built) b.shape.delete(); });
const king = made.get("king")!;
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, not ${b}`);

test("the king's five view sheets carry these sizes, worked by hand from the house numbers: 80 x 85, 44 and 22 tall, rails 6 off the floor", () => {
  // 80-5/8 is 85 less the two 2 in boards and the two 0.1793 in plates; 15 slats of 3 in share it: pitch (80.6414 - 3) / 14.
  assert.deepEqual(king.sheets.map(sizesOn), [
    sizes([85, 80, 36, 36, 74], [44, 22, 6, 81, 2.5458, 5.5458]),
    sizes([80, 36, 36, 78, 1], [44, 21, 2, 6, 16, 39]),
    sizes([80, 36, 36, 78, 1], [22, 9, 2, 6, 17]),
    sizes([81, 80.6414, 81, 80.6414, 4.5, 1.25], [4.5, 1.25, 1]),
    sizes([2, 2, 0.5, 1.5, 4.5, 0.5, 4], [1, 4.5, 0.5, 4, 1, 0.5]),
  ]);
  assert.deepEqual(king.sheets.map((s) => s.scale), ["1:16", "1:8", "1:8", "1:8", "1:1"]);
});

for (const [name, m] of made) {
  test(`${name}: every size on every sheet is the parts' own, none more and none less`, () => {
    assert.deepEqual(m.sheets.map(sizesOn), wanted(m.parts));
  });

  test(`${name}: every size runs between two drawn edges of one view, at that view's scale`, () => {
    m.sheets.forEach((s, i) => {
      const seen = s.views.map(({ lines, place: p }) => {
        const pts = lines.paths.flatMap((d) => {
          const line = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((q) => [p.x + p.s * +q[1]!, p.y - p.s * +q[2]!] as const);
          if (line.length < 3) return line;
          // A round line's own middle counts too: a hole's place is the middle of its circle, through three points of it.
          const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((k) => line[Math.floor((k * line.length) / 3)]!) as [readonly [number, number], readonly [number, number], readonly [number, number]];
          const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)), [A, B, C] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy] as const;
          return [...line, [(A * (by - cy) + B * (cy - ay) + C * (ay - by)) / D, (A * (cx - bx) + B * (ax - cx) + C * (bx - ax)) / D] as const];
        });
        assert.ok(pts.length > 7, `sheet ${i + 2}: a view is empty`);
        return { s: p.s, x: pts.map((q) => q[0]), y: pts.map((q) => q[1]) };
      });
      for (const d of s.dims) {
        const k = d.axis === "h" ? 0 : 1, on = (xs: number[], x: number) => xs.some((y) => Math.abs(x - y) < 0.01);
        const v = seen.filter((q) => on(k ? q.y : q.x, d.a[k]) && on(k ? q.y : q.x, d.b[k]) && Math.abs(Math.abs(d.a[k] - d.b[k]) / q.s - d.value) < 1e-3);
        assert.ok(v.length, `sheet ${i + 2}: ${d.axis} ${d.value} hangs in the air`);
      }
      assert.ok(seen.some((q) => `1:${72 / q.s}` === s.scale), `sheet ${i + 2}: the title block's scale is no view's`);
      for (const [j, q] of seen.entries()) if (`1:${72 / q.s}` !== s.scale) assert.ok(s.labels![j]!.text.endsWith(`(1:${72 / q.s})`), `sheet ${i + 2}: view ${j + 1} does not say its scale`);
    });
  });

  test(`${name}: the sheets and the cut list say the same lengths, plates and counts`, () => {
    const cut = cutList(m.parts), [whole, head, foot, rail] = m.sheets.map(sizesOn), has = (xs: number[], x: number, what: string) => assert.ok(xs.some((y) => Math.abs(x - y) < 1e-3), `${what}: ${x} is not among ${xs}`);
    const of = (re: RegExp, lines = cut.steel) => { const l = lines.filter((q) => re.test(q.where)); assert.ok(l.length, `no cut list line ${re}`); return l; };
    has(rail!.h, of(/^Side rail L \+ R/)[0]!.length, "side rail");
    has(rail!.h, of(/^Center spine/)[0]!.length, "center spine");
    has(whole!.h, of(/^Rail, headboard/)[0]!.length, "room between the side rails is a board rail's length");
    for (const [b, s, h] of [["headboard", head!, "Headboard"], ["footboard", foot!, "Footboard"]] as const) {
      for (const l of of(new RegExp(`^Panel frame.*${b}`))) has([...s.h, ...s.v], l.length, `${b} panel frame`);
      for (const p of of(new RegExp(`^${h} center post`))) has(s.v, p.length, `${b} center post`);
      const leg = of(new RegExp(`^${h} leg`))[0]!.length;
      has(s.v, leg + 1, `${b} leg under its 1 in cap`); // CAD: the 2x1 cap laid flat
      has(s.h, of(/^Cap, headboard/)[0]!.length + 2 * 0.125, `${b} cap and its two 1/8 end caps`);
    }
    const flat = platesOf(m.parts);
    assert.equal(flat.length, cut.laser.length, "a plate on the plate sheet for each laser line");
    flat.forEach((p) => {
      const l = cut.laser.find((q) => q.ids.includes(p.id))!, note = m.said[4]!.find((n) => n.startsWith(p.laser))!;
      assert.ok(note.includes(`${fraction(l.w)} x ${fraction(l.h)}: `) && note.includes(` QTY ${l.qty} PER BED, BUILD ${l.qty}.`), `${note} | cut list ${l.qty} of ${l.sizeText}`);
      assert.ok(m.sheets[4]!.labels!.some((t) => t.text === drawnName({ name: p.laser, w: p.w, h: p.h })), `${p.laser} has its name`);
    });
    const bolts = cut.hardware.find((h) => /bolt/.test(h.item))!, slats = cut.wood.find((w) => /furring/.test(w.part))!;
    assert.ok(m.said[0]!.some((n) => n === `Comes apart for shipping: headboard, footboard, 2 side rails, center spine, ${slats.qty} loose slats. ${bolts.qty} x ${bolts.item} join them.`), m.said[0]!.join("\n"));
  });

  test(`E09: ${name}: the overall sizes hold every point of every part, and are no more than 0.001 in larger`, () => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const b of m.built) { const v = b.shape.mesh({ tolerance: 0.001, angularTolerance: 0.1 }).vertices; v.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3]!, x); hi[i % 3] = Math.max(hi[i % 3]!, x); }); }
    const [w, l, h] = hi.map((x, i) => x - lo[i]!) as [number, number, number], { views: [side, plan], dims } = m.sheets[0]!;
    assert.ok(Math.abs(lo[2]!) < 1e-6, "it stands on the floor");
    const across = dims.filter((d) => d.axis === "h").map((d) => d.value);
    near(Math.max(...across), l, 0.001, "length"); near(across.filter((x) => Math.abs(x - w) <= 0.001).length, 1, 0, `the width ${w} is printed once`);
    near(Math.max(...[1, 2].flatMap((i) => m.sheets[i]!.dims.filter((d) => d.axis === "v").map((d) => d.value))), h, 0.001, "height, the taller board's");
    for (const [v, u, up] of [[side!, l, h], [plan!, w, l]] as const) { near(v.lines.box.u1 - v.lines.box.u0, u, 0.001, "drawn across"); near(v.lines.box.v1 - v.lines.box.v0, up, 0.001, "drawn up"); }
    assert.ok(m.said[0]![0]!.includes(`${fraction(w)} W x ${fraction(l)} L x ${fraction(h)} H overall`), m.said[0]![0]);
  });
}

test("the tapped holes a note places are the parts' own: they meet the holes of the plates bolted to them", () => {
  // The king by hand: the 4-1/2 side plate is centred on the rail at 6 to 8, so its holes are at 7 - 1-3/4 and 7 + 1-3/4.
  for (const b of [1, 2]) assert.ok(king.said[b]!.some((n) => n === `Tapped 1/4-20 on the bed side: 4 in each leg, 5-1/4" and 8-3/4" off the floor, 1/2" and 1-1/2" from its outside; 2 in the bottom rail, 1-3/4" each side of its middle, 1/2" up from its underside.`), king.said[b]!.join("\n"));
  for (const [name, m] of made) {
    const side = platesOf(m.parts).find((p) => /Side Rail/.test(p.laser))!, z = m.parts.find((p) => p.role === "side-plate.L.head") as typeof side;
    const up = [...new Set(side.holes.map((h) => +(z.place.o[2] + h.y).toFixed(4)))].sort((p, q) => p - q);
    for (const b of [1, 2]) assert.ok(m.said[b]!.some((n) => n.includes(`${up.map((x) => `${fraction(x)}"`).join(" and ")} off the floor`)), `${name}: ${up} in ${m.said[b]}`);
  }
});

test("each plate's callouts and the slat note are the parts' own: hole count and size, corner and notch radius, room and step between slats", () => {
  // The king by hand: the side plate has 4 holes of 5/16 and 1/4 corners, the spine plate 2; its slats are 2.5458 apart.
  assert.deepEqual(king.sheets[4]!.leaders!.map((l) => l.text).sort(), ["2 x \u00d85/16", "4 x \u00d85/16", "R 1/4 TYP", "R 1/4 TYP"]);
  assert.ok(king.said[4]!.includes("The half round notches, R 1/16, are where the tube's edges go."), king.said[4]!.join("\n"));
  assert.ok(king.said[0]!.includes("Slats evenly spaced: 2-9/16 [2.5458] between two, 5-9/16 [5.5458] from one's edge to the next one's."), king.said[0]!.join("\n"));
  for (const [name, m] of made) {
    const plates = platesOf(m.parts);
    assert.deepEqual(m.sheets[4]!.leaders!.map((l) => l.text).sort(), plates.flatMap((p) => [...(p.r ? [`R ${fraction(p.r)} TYP`] : []), ...(p.holes.length ? [`${p.holes.length} x \u00d8${fraction(p.holes[0]!.d)}`] : [])]).sort(), name);
    for (const r of new Set(plates.flatMap((p) => p.notches.map((n) => fraction(n.r))))) assert.ok(m.said[4]!.some((n) => n.includes(`notches, R ${r},`)), `${name}: notch ${r}`);
    const slats = boxes(m.parts, "slat.").map((b) => [b[2], b[3]] as const).sort((p, q) => p[0] - q[0]);
    const note = [slats[1]![0] - slats[0]![1], slats[1]![0] - slats[0]![0]].map(fractionWithDecimal);
    assert.ok(m.said[0]!.includes(`Slats evenly spaced: ${note[0]} between two, ${note[1]} from one's edge to the next one's.`), `${name}: ${note} in ${m.said[0]}`);
  }
});
