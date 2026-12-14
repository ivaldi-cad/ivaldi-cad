// A sheet with rows of rectangular slots (Client B's vented fridge back, base v8 r2 r3: 16 slots 6 x 1/2 in two columns,
// four rows at each end) triangulates to its area. Found 2026-12-10: the bridges joined slots whose corners share a y, and
// the ear clipping then could not finish ("it crosses itself"). Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { area, sheetLoops, triangulate, type P2 } from "../src/index.ts";
import type { Outline, Seg } from "@gerarden-cad/core";

const rect = (x0: number, y0: number, x1: number, y1: number, ccw: boolean): Seg[] => {
  const pts: P2[] = ccw ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
  return pts.map((a, k) => ({ kind: "line" as const, a, b: pts[(k + 1) % 4]! }));
};

function check(o: Outline, what: string) {
  const { outer, holes } = sheetLoops({ w: o.w, h: o.h, r: 0, holes: [], notches: [], outline: o });
  const pts: P2[] = [...outer, ...holes.flat()];
  const tris = triangulate(outer, holes);
  let a = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const p = pts[tris[i]!]!, q = pts[tris[i + 1]!]!, r = pts[tris[i + 2]!]!;
    const k = ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
    assert.ok(k > -1e-12, `${what}: every triangle counter-clockwise`);
    a += k;
  }
  const want = area(outer) + holes.reduce((n, h) => n + area(h), 0);
  assert.ok(Math.abs(a - want) < 1e-9, `${what}: triangles ${a} against outline ${want}`);
}

test("Client B's vented back: 16 slots in two columns, four rows each end, triangulates to its area", () => {
  const ys = [1.5, 2.75, 4, 5.25, 28.25, 29.5, 30.75, 32];
  const o: Outline = { id: "vented back", source: "test", w: 20.5, h: 34, outer: rect(0, 0, 20.5, 34, true),
    holes: ys.flatMap((y) => [3.5, 11].map((x) => rect(x, y, x + 6, y + 0.5, false))) };
  check(o, "vented back");
  assert.equal(20.5 * 34 - 16 * 3, 649);
});

test("one row of slots, and one column, triangulate to their area", () => {
  check({ id: "row", source: "test", w: 30, h: 4, outer: rect(0, 0, 30, 4, true), holes: [2, 9, 16, 23].map((x) => rect(x, 1.5, x + 5, 2, false)) }, "row");
  check({ id: "column", source: "test", w: 4, h: 30, outer: rect(0, 0, 4, 30, true), holes: [2, 9, 16, 23].map((y) => rect(1, y, 3, y + 0.5, false)) }, "column");
});
