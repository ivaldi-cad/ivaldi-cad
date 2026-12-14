// The explode (Dave, 9 Dec: "work how it does for ... Gorilla Tables"): the piece comes apart in stages, each
// assembly straight out the way it would come off (the top up, doors and drawers out the front, side panels
// and rails out to the sides, a headboard back), each stage eased over its own window of the slider, then every
// part spreads a little from its assembly. Once the assembly moves are done nothing has gone through anything:
// no part of one assembly overlaps a part of another (part by part: a vanity's two doors flank its drawers, so the
// box around both doors holds the drawers though no door touches them).
import { test } from "node:test";
import assert from "node:assert/strict";
import { designs } from "../../server/src/server.ts";
import { buildModel } from "../src/model.ts";
import { boxOf, explodeAt, planExplode, type Box3 } from "../src/explode.ts";

const overlap = (a: Box3, b: Box3) => [0, 1, 2].every((k) => a[k]! < b[k + 3]! - 0.01 && b[k]! < a[k + 3]! - 0.01);
const at = (b: Box3, d: [number, number, number]): Box3 => [b[0] + d[0], b[1] + d[1], b[2] + d[2], b[3] + d[0], b[4] + d[1], b[5] + d[2]];

for (const d of designs()) {
  test(`${d.name}: every assembly moves straight out in its stage, and with the stages done no two assemblies overlap`, () => {
    const m = buildModel(d.design);
    const items = m.shown.map((s) => ({ id: s.mesh.id, assembly: s.assembly, box: boxOf(s.mesh.positions) }));
    const plan = planExplode(items, m.side);
    // Together at 0: nothing has moved.
    for (const it of items) assert.deepEqual(explodeAt(plan.moves.get(it.id)!, 0), [0, 0, 0]);
    // Each move is straight along one axis.
    for (const mv of plan.moves.values()) for (const s of mv) assert.equal(s.v.filter((x) => Math.abs(x) > 1e-9).length <= 1 || s.spread === true, true);
    const done = plan.assemblyDone;
    assert.ok(done > 0.5 && done < 1);
    const moved = items.map((it) => ({ a: it.assembly, b: at(it.box, explodeAt(plan.moves.get(it.id)!, done)) }));
    const clash = new Set<string>();
    for (let i = 0; i < moved.length; i++) for (let j = i + 1; j < moved.length; j++) {
      const p = moved[i]!, q = moved[j]!;
      if (p.a !== q.a && overlap(p.b, q.b)) clash.add([p.a, q.a].sort().join(" x "));
    }
    assert.deepEqual([...clash], []);
    // The whole way out it is in order: f = 1 is past every stage.
    assert.ok(explodeAt(plan.moves.get(items[0]!.id)!, 1).every(Number.isFinite));
  });
}

test("the top comes off first and goes up; a console's doors go out the front, a bed's headboard back", () => {
  const all = designs();
  const con = buildModel(all.find((d) => /console/.test(d.name))!.design);
  const p = planExplode(con.shown.map((s) => ({ id: s.mesh.id, assembly: s.assembly, box: boxOf(s.mesh.positions) })), con.side);
  assert.equal(p.order[0], "Top");
  const dir = (a: string) => { const it = con.shown.find((s) => s.assembly === a)!; return explodeAt(p.moves.get(it.mesh.id)!, p.assemblyDone); };
  assert.ok(dir("Top")[2] > 0);
  assert.ok(dir("Doors")[1] < 0, "doors out the front (Y below 0)");
  assert.deepEqual(dir("Frame"), [0, 0, 0]);
  const bed = buildModel(all[0]!.design);
  const q = planExplode(bed.shown.map((s) => ({ id: s.mesh.id, assembly: s.assembly, box: boxOf(s.mesh.positions) })), bed.side);
  const bdir = (a: string) => { const it = bed.shown.find((s) => s.assembly === a)!; return explodeAt(q.moves.get(it.mesh.id)!, q.assemblyDone); };
  assert.ok(bdir("Headboard")[1] < 0 && bdir("Footboard")[1] > 0 && bdir("Slats and Spine")[2] > 0);
});
