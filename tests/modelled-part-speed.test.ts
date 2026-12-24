// Roadmap step 2.5: a speed limit for modelled parts, beside the design limits in speed-limits.test.ts. It times what the 3D
// view waits for on every edit, from the design to its mesh (server solidsOf).
// Measured 24 Dec 2026: a row of 32 holes took 0.7 s on GitHub, 1.3 s on our quiet 8 core server
// and 2.4 s with that server overloaded; a plain box about 10 ms. 3 s passes all three, and fails on GitHub when hole
// drilling gets a little over four times slower. The one-time load of the solid modeller (0.2 to 1.1 s) is timed apart
// and is NOT in the limit.
// shortcut: one limit for all, so a light part can slow many times over unseen; give each its own when that matters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, sketchTools as T, type DrawnStep } from "@gerarden-cad/core";
import { initKernel } from "@gerarden-cad/brep";
import { solidsOf } from "../packages/server/src/solids.ts";

const ONE_MODELLED_PART_MS = 3000;

/** One neutral drawn list for each modelled step the screen offers, from a plain box to its longest hole row (32). */
function modelledParts(): Record<string, DrawnStep[]> {
  const sketch = (name: string) => T.newSketch(name, "top", [0, 0, 0]);
  const rect = (name: string, x: number, y: number, w: number, h: number): DrawnStep => T.rectangle(sketch(name), [x, y], [x + w, y + h]).sketch;
  const circles = (name: string, cols: number, rows: number, pitch: number): DrawnStep => {
    let s = sketch(name);
    for (let i = 0; i < cols * rows; i++) {
      const x = pitch * (1 + i % cols), y = pitch * (1 + Math.floor(i / cols));
      s = T.circle(s, [x, y], [x + 0.25, y]).sketch;
    }
    return s;
  };
  const box: DrawnStep[] = [rect("Outline", 0, 0, 4, 6), { kind: "extrude", name: "Part", sketch: "Outline", distance: 3 }];
  const plate = (w: number, h: number): DrawnStep[] => [rect("Outline", 0, 0, w, h), { kind: "extrude", name: "Part", sketch: "Outline", distance: 1 }];
  const bosses = Array.from({ length: 20 }, (_, i): DrawnStep[] => [
    rect(`Square ${i}`, 1 + (i % 5) * 4, 1 + Math.floor(i / 5) * 4, 1, 1),
    { kind: "extrude", name: `Push ${i}`, sketch: `Square ${i}`, distance: 0.5, way: i % 2 ? "away" : "toward", op: i % 2 ? "cut" : "join", into: "Part" },
  ]).flat();
  return {
    "plain box": box,
    "shelled box": [...box, { kind: "shell", name: "Shell", into: "Part", open: { axis: "Z", side: "max" }, thickness: 0.125 }],
    "filleted box": [...box, { kind: "fillet", name: "Fillet", into: "Part", edges: { straightAxis: "Z" }, r: 0.5 }],
    "chamfered box": [...box, { kind: "chamfer", name: "Chamfer", into: "Part", edges: { straightAxis: "Z" }, d: 0.5 }],
    "revolved ring": [rect("Outline", 1, 1, 2, 3), { kind: "revolve", name: "Part", sketch: "Outline", axis: "y" }],
    "two boxes joined": [...box, rect("Outline 2", 2, 2, 4, 6), { kind: "extrude", name: "Tool", sketch: "Outline 2", distance: 3 }, { kind: "combine", name: "Join", into: "Part", tool: "Tool", op: "join" }],
    "plate with 10 bosses and 10 pockets": [...plate(21, 21), ...bosses],
    "plate with 100 sketched holes": [...plate(11, 11), circles("Centres", 10, 10, 1), { kind: "hole", name: "Hole", sketch: "Centres", into: "Part", depth: "through" }],
    "box with a mirrored pair of holes": [...box, circles("Centres", 1, 1, 1), { kind: "hole", name: "Hole", sketch: "Centres", into: "Part", depth: "through", mirror: { axis: "x", at: 2 } }],
    "bar with a row of 32 holes": [...plate(66, 4), circles("Centres", 1, 1, 2), { kind: "hole", name: "Hole", sketch: "Centres", into: "Part", depth: "through", copies: { row: { n: 32, step: [2, 0, 0] } } }],
  };
}

test(`every modelled part builds in under ${ONE_MODELLED_PART_MS} ms, once the solid modeller is loaded`, async (t) => {
  const t0 = performance.now();
  await initKernel();
  t.diagnostic(`solid modeller loaded once in ${(performance.now() - t0).toFixed(0)} ms, outside the limit`);
  const slow: string[] = [];
  for (const [name, drawn] of Object.entries(modelledParts())) {
    const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
    const expected = drawn.filter((s) => s.kind !== "sketch").map((s) => `${s.name}: ok`).sort();
    await solidsOf({ design }); // warm: the first build also loads code
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t1 = performance.now();
      const { solids } = await solidsOf({ design });
      times.push(performance.now() - t1);
      // The clock has stopped: a build that left something out must never count as a fast one.
      assert.equal(solids.length, 1, `${name}: one part`);
      const { mesh, steps, consumed = [] } = solids[0]!;
      assert.ok(mesh.positions.length > 0 && mesh.indices.length > 0, `${name}: a mesh to show`);
      const built = [...steps, ...consumed.flatMap((c) => c.steps)].map((s) => `${s.sourceName}: ${s.status}`).sort(); // a joined tool keeps its own steps
      assert.deepEqual(built, expected, `${name}: every step is built`);
      if (name === "plate with 100 sketched holes") {
        const left = 11 * 11 * 1 - 100 * Math.PI / 16, { volume } = solids[0]!; // 100 holes of radius 1/4 through 1 inch
        assert.ok(Math.abs(volume - left) < 1e-6, `${name}: volume ${volume}, expected ${left}`);
      }
    }
    const ms = times.sort((a, b) => a - b)[1]!; // the middle of three, as in speed-limits.test.ts
    t.diagnostic(`${name}: ${ms.toFixed(0)} ms`);
    if (ms > ONE_MODELLED_PART_MS) slow.push(`${name}: ${ms.toFixed(0)} ms`);
  }
  assert.deepEqual(slow, [], `over ${ONE_MODELLED_PART_MS} ms`);
});
