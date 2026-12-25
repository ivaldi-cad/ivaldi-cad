import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { dimText, pickScale } from "@gerarden-cad/drawings";
import { makeBox } from "replicad";
import type { ViewDir } from "../src/views.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
await initKernel();
const bed = (k: string) => solids(buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, `fixtures/beds/${k}.design.json`), "utf8"))).parts);

test("dimension text: to the nearest 1/16, fraction stacked apart from the whole inches", () => {
  assert.deepEqual(dimText(80), { whole: "80" });
  assert.deepEqual(dimText(3.5294), { whole: "3", num: "1", den: "2", exact: "[3.5294]" });
  assert.deepEqual(dimText(80.6414), { whole: "80", num: "5", den: "8", exact: "[80.6414]" });
  assert.deepEqual(dimText(0.3125), { whole: "", num: "5", den: "16" });
  assert.deepEqual(dimText(11.97), { whole: "12", exact: "[11.97]" });
});

test("the scale is the largest standard one at which the views fit; a piece too big for any scale is refused", () => {
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 80, v1: 44 }, { u0: 0, v0: 0, u1: 80, v1: 44 }]), 12);
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 85, v1: 44 }]), 8);
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 20, v1: 10 }]), 2);
  assert.throws(() => pickScale([{ u0: 0, v0: 0, u1: 10000, v1: 10 }]), /do not fit/);
});

test("a box seen in each view lands where the projection draws it (the plan view was mirrored, 9 Dec)", async () => {
  const { boxOf } = await import("@gerarden-cad/brep");
  const { boxInView, project } = await import("../src/views.ts");
  const king = bed("king").filter((b) => b.part.role === "side-rail.L");
  assert.equal(king.length, 1);
  for (const dir of ["front", "back", "left", "right", "top"] as const) {
    const drawn = project(king.map((b) => b.shape), dir).box, said = boxInView(dir, boxOf(king[0]!.shape));
    for (const k of ["u0", "u1", "v0", "v1"] as const) assert.ok(Math.abs(drawn[k] - said[k]) < 1e-6, `${dir} ${k}: drawn ${drawn[k]}, boxInView ${said[k]}`);
  }
});

// Step 2.30 (E11): each view looks from the side its name says. Every expected picture here is worked by hand, u right
// and v up, never through toView, so the names cannot agree with themselves.
type Rect = readonly [u0: number, u1: number, v0: number, v1: number];
const lines = async (boxes: [number[], number[]][], dir: ViewDir) => (await import("../src/views.ts")).project(boxes.map(([a, b]) => makeBox(a as [number, number, number], b as [number, number, number])), dir)
  .paths.map((d) => { const [x0, y0, x1, y1] = [...d.matchAll(/-?[\d.]+/g)].map(Number) as [number, number, number, number]; return [x0, -y0, x1, -y1] as const; });
/** Whether all four sides of this rectangle are drawn. */
const shows = (drawn: (readonly [number, number, number, number])[], [u0, u1, v0, v1]: Rect) =>
  ([[u0, v0, u1, v0], [u0, v1, u1, v1], [u0, v0, u0, v1], [u1, v0, u1, v1]] as const).every((side) => [0.1, 0.5, 0.9].every((f) => {
    const x = side[0] + f * (side[2] - side[0]), y = side[1] + f * (side[3] - side[1]);
    return drawn.some(([a, b, c, d]) => Math.abs(Math.hypot(x - a, y - b) + Math.hypot(x - c, y - d) - Math.hypot(c - a, d - b)) < 1e-6);
  }));

test("a 2 in block standing on a 4 x 4 x 1/4 plate shows the block's edges from above", async () => {
  const drawn = await lines([[[0, 0, 0], [4, 4, 0.25]], [[1, 1, 0.25], [3, 3, 2.25]]], "top");
  assert.deepEqual(drawn.map(([a, b, c, d]) => +Math.hypot(c - a, d - b).toFixed(3)).sort(), [2, 2, 2, 2, 4, 4, 4, 4]);
});

test("a piece that differs on every side: each named view shows that side's pad where someone standing there sees it", async () => {
  // A 10 in cube with a pad 1 in proud of each face, each a different size in a different corner.
  const piece: [number[], number[]][] = [
    [[0, 0, 0], [10, 10, 10]],
    [[1, -1, 1], [2, 0, 2]], // front
    [[1, 10, 6], [3, 11, 7]], // back
    [[-1, 1, 3], [0, 2, 6]], // left
    [[10, 1, 7], [11, 4, 8]], // right
    [[6, 1, 10], [9, 3, 11]], // top
    [[1, 6, -1], [2, 9, 0]], // bottom
  ];
  // For each view: the near side's pad, and where the far side's pad would be drawn if the eye were over there.
  const cases: [ViewDir, Rect, Rect][] = [
    ["front", [1, 2, 1, 2], [1, 3, 6, 7]],
    ["back", [-3, -1, 6, 7], [-2, -1, 1, 2]],
    ["left", [-2, -1, 3, 6], [-4, -1, 7, 8]], // standing on the left, the front is on the right of the view
    ["right", [1, 4, 7, 8], [1, 2, 3, 6]], // standing on the right, the front is on the left
    ["top", [-9, -6, -3, -1], [-2, -1, -9, -6]], // from above, the front at the top of the view
  ];
  for (const [dir, near, far] of cases) {
    const drawn = await lines(piece, dir);
    assert.ok(shows(drawn, near), `${dir}: the pad on that side is drawn where it is seen`);
    assert.ok(!shows(drawn, far), `${dir}: the pad on the far side is hidden`);
    assert.ok(!shows(drawn, [-near[1], -near[0], near[2], near[3]]), `${dir}: not mirrored left to right`);
  }
});
