// A strip of plate following a run of lines and arcs (the conference pedestal's side wraps, rolled
// or bent to the outline, DECISIONS 2026-12-09): its section, a band t wide beside the run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { band } from "../src/band.ts";
import { checkOutline, loopArea, outlineArea, type Seg } from "../src/outlines.ts";

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const L = (a: [number, number], b: [number, number]): Seg => ({ kind: "line", a, b });

test("an L of two lines, banded 1 to the left: outer 15, inner 13, area 14, square inside corner", () => {
  const b = band("L", [L([0, 0], [10, 0]), L([10, 0], [10, 5])], 1, "left");
  checkOutline(b.outline);
  near(outlineArea(b.outline), 14, 1e-9, "area");
  near(b.length, 14, 1e-9, "developed length (mid line)");
  assert.ok(loopArea(b.outline.outer) > 0);
  // The inside corner is at (9, 1).
  assert.ok(b.outline.outer.some((s) => Math.hypot(s.a[0] - 9, s.a[1] - 1) < 1e-9));
  assert.deepEqual([b.outline.w, b.outline.h], [10, 5]);
});

test("a quarter arc of R10, banded 1 toward its centre: area (100 - 81) pi / 4, length at R9.5", () => {
  const arc: Seg = { kind: "arc", a: [10, 0], b: [0, 10], c: [0, 0], ccw: true };
  const b = band("arc", [arc], 1, "left");
  checkOutline(b.outline);
  near(outlineArea(b.outline), (100 - 81) * Math.PI / 4, 1e-9, "area");
  near(b.length, 9.5 * Math.PI / 2, 1e-9, "length");
});

test("a line into an arc that is not tangent: the inside corner is where the two offsets cross", () => {
  // Up the right side, then round a concave arc (centre outside, to the right), as the pedestal's flank.
  // R14.1441 through (36, 1.5) and (27, 25.5), its centre outside: the pedestal flank's numbers.
  const a: [number, number] = [36, 1.5], e: [number, number] = [27, 25.5], r = 14.1441;
  const m = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2], hl = Math.hypot(e[0] - a[0], e[1] - a[1]) / 2, k = Math.sqrt(r * r - hl * hl);
  const nrm = [(e[1] - a[1]) / (2 * hl), -(e[0] - a[0]) / (2 * hl)];
  const c: [number, number] = [m[0]! + nrm[0]! * k, m[1]! + nrm[1]! * k];
  assert.ok(c[0] > 30, "centre outside, to the right");
  const run: Seg[] = [L([36, 0], a), { kind: "arc", a, b: e, c, ccw: false }];
  const b = band("flank", run, 0.125, "left");
  checkOutline(b.outline);
  near(outlineArea(b.outline), b.length * 0.125, 1e-9, "area is the mid length times t");
});

test("a closed run banded outward (a window's lining) is a ring: the window is its hole", () => {
  const sq: Seg[] = [L([0, 0], [4, 0]), L([4, 0], [4, 3]), L([4, 3], [0, 3]), L([0, 3], [0, 0])];
  const b = band("ring", sq, 0.5, "right", true);
  checkOutline(b.outline);
  near(outlineArea(b.outline), 5 * 4 - 12, 1e-9, "area");
  assert.equal(b.outline.holes.length, 1);
  assert.deepEqual([b.outline.w, b.outline.h], [5, 4]);
});
