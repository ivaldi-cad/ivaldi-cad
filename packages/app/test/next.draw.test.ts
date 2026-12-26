// Step S3: the sums behind drawing in the new screen: where a place in the model is on the screen and back, a typed size, and
// what a sketch says of itself.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { sketchTools } from "@gerarden-cad/core";
import { solveSketch } from "@gerarden-cad/solver";
import { along, at3, band, beside, onFlat, pixel, type Flat, type Lens, type P2 } from "../src/next/page.ts";
import { dims, groups, hangsWith, heldAt, looseLocks, outlines, sketchWords, withPlace, withPoint, without, withShape, withSize } from "../src/next/shapes.ts";
import { readSize, showSize, showThick } from "../src/next/size.ts";

const near = (saw: number[], want: number[], what: string) => saw.forEach((n, i) => assert.ok(Math.abs(n - want[i]!) < 1e-6, `${what}: ${saw}, and ${want} was meant`));
const camera = new THREE.PerspectiveCamera(30, 1366 / 768, 1, 10000);
camera.up.set(0, 0, 1); camera.position.set(-20, -30, 24); camera.lookAt(2, 1, 0); camera.setViewOffset(1366, 768, 60, -20, 1366, 768); camera.updateMatrixWorld();
const lens: Lens = { m: new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements.slice(), w: 1366, h: 768 };

test("a place in the model is found on the screen, and the pointer finds it again on its page and along an arrow", () => {
  const v = new THREE.Vector3(3, -2, 5).project(camera);
  near(pixel(lens, [3, -2, 5]), [(1 + v.x) / 2 * 1366, (1 - v.y) / 2 * 768], "the same place as the view's own camera");
  const top: Flat = { o: [-1, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, side: Flat = { o: [6, 0, 0], u: [0, 1, 0], v: [0, 0, 1] };
  for (const page of [top, side]) for (const p of [[0, 0], [4, 2.5], [-3, 7]] as P2[]) near(onFlat(lens, page, pixel(lens, at3(page, p))), p, "back on the page");
  assert.ok(Math.abs(along(lens, [2, 2, 1], [0, 0, 1], pixel(lens, [2, 2, 4.25])) - 3.25) < 1e-6, "along an arrow that points up");
});

test("the small toolbar stands off the piece when there is room, and never over what is picked when there is any other place", () => {
  const clear = { x: 240, y: 130, w: 1110, h: 570 }, size = { w: 640, h: 44 }, piece: P2[] = [[480, 220], [1000, 220], [1000, 560], [480, 560]], face: P2[] = [[480, 220], [1000, 220], [1000, 400], [480, 400]];
  assert.deepEqual(band([...piece, [700, 300]]).length, 4, "a place inside adds no corner");
  const at = beside(size, face, piece, clear, []), off = (r: typeof at, ring: P2[]) => r.y >= Math.max(...ring.map((p) => p[1])) || r.y + size.h <= Math.min(...ring.map((p) => p[1])) || r.x >= Math.max(...ring.map((p) => p[0])) || r.x + size.w <= Math.min(...ring.map((p) => p[0]));
  assert.ok(off(at, piece), `off the piece: ${JSON.stringify(at)}`);
  assert.ok(at.x >= clear.x && at.y >= clear.y && at.x + size.w <= clear.x + clear.w && at.y + size.h <= clear.y + clear.h, "inside the clear part");
  const word = { x: 600, y: 590, w: 260, h: 40 }, moved = beside(size, face, piece, clear, [word]);
  assert.ok(moved.y + size.h < word.y || moved.y > word.y + word.h || moved.x > word.x + word.w || moved.x + size.w < word.x, "clear of the line of words");
  const big: P2[] = [[200, 100], [1360, 100], [1360, 720], [200, 720]], tight = beside(size, face, big, clear, []);
  assert.ok(off(tight, face), "with no room off the piece it still leaves the picked face alone");
  // A solid at the far right of 1366 x 768, the parts list and a panel open: the gap between them is hardly wider than the toolbar.
  const wide = { w: 706, h: 46 }, lists = [{ x: 8, y: 122, w: 212, h: 340 }, { x: 1038, y: 122, w: 320, h: 586 }], solid: P2[] = [[877, 417], [903, 417], [903, 440], [877, 440]], room = { x: 8, y: 122, w: 1350, h: 586 };
  const free = beside(wide, solid, [[358, 377], [903, 377], [903, 557], [358, 557]], room, lists);
  assert.ok(lists.every((b) => free.x >= b.x + b.w || free.x + wide.w <= b.x || free.y >= b.y + b.h || free.y + wide.h <= b.y) && (free.y > 440 || free.y + wide.h < 417 || free.x > 903 || free.x + wide.w < 877), `clear of both panels and of the solid: ${JSON.stringify(free)}`);
  for (let x = 0; x < 660; x += 60) for (let y = 0; y < 560; y += 40) {
    const hole = { x: 300 + x, y: 130 + y }, walls = [{ x: 0, y: 0, w: hole.x, h: 768 }, { x: hole.x + 212, y: 0, w: 1366, h: 768 }, { x: 0, y: 0, w: 1366, h: hole.y }, { x: 0, y: hole.y + 52, w: 1366, h: 768 }], in_ = beside({ w: 200, h: 40 }, [[10, 700], [20, 700], [20, 710]], [[10, 700], [20, 700], [20, 710]], { x: 0, y: 0, w: 1366, h: 768 }, walls);
    assert.deepEqual([in_.x, in_.y], [hole.x + 6, hole.y + 6], "the one clear place is found, wherever it is");
  }
});

test("a typed size is read in inches, fractions, sums and gauges, and shows as it is typed", () => {
  for (const [text, want] of [["4", 4], ["4.5", 4.5], ["4-1/2", 4.5], ["4 1/2", 4.5], ["3/8", 0.375], ["5 in", 5], ["5\"", 5], ["-1", -1], ["4 + 1/2", 4.5], ["11 ga", 0.1196], ["11ga", 0.1196], ["7 gauge", 0.1793]] as const) assert.equal(readSize(text), want, text);
  for (const bad of ["", "four", "9 ga", "1/0", "3/", "ga"]) assert.equal(readSize(bad), null, bad);
  assert.deepEqual([4, 0.375, 5.5, 0.1196, -1, 0].map(showSize), ["4", "3/8", "5-1/2", "0.1196", "-1", "0"]);
  assert.deepEqual([0.1196, 1, 0.1].map(showThick), ["11 ga", "1", "0.1"]);
  for (const n of [4, 0.375, 5.5, 0.1196, 12.03125]) assert.ok(Math.abs(readSize(showThick(n))! - n) < 1e-4, `${n} reads back as itself`);
});

const empty = () => sketchTools.newSketch("Sketch 1", "top", [0, 0, 0], true);
test("a rectangle with its sizes typed is fully sized, and one drawn by hand is loose until its sizes are fixed", async () => {
  const typed = withShape(empty(), "rect", [0, 0], [6, 4], { w: true, h: true });
  assert.equal((await solveSketch(typed)).dof, 0, "typed");
  assert.equal(sketchWords(typed), "6 x 4");
  const loose = withShape(empty(), "rect", [-1, 0], [-7, 4], { h: true }), was = await solveSketch(loose);
  assert.equal(was.dof, 1, "one size was not typed");
  assert.deepEqual(heldAt(loose, groups(loose)[0]!).at, [-1, 0], "drawn to the left, it is held by the corner it began at");
  let now = loose, dof = was.dof!;
  for (const k of looseLocks(loose)) { if (!dof) break; const next = sketchTools.addLock(now, k).sketch, a = await solveSketch(next); if (a.status === "solved" && a.dof! < dof) { now = next; dof = a.dof!; } }
  assert.equal(dof, 0, "every loose size is fixed");
  assert.equal(sketchWords(now), "6 x 4", "as it stood");
});

test("a sketch says its sizes once each, moves as a whole, and takes a new size through the solver", async () => {
  const s = withShape(withShape(empty(), "rect", [0, 0], [6, 4], { w: true, h: true }), "circle", [1, 1], [1.1875, 1], { w: true });
  const [rect, round] = groups(s);
  assert.deepEqual(dims(s, rect!).map((d) => [d.word, d.value, d.set, d.out.map((n) => n + 0)]), [["Width", 6, true, [0, -1]], ["Height", 4, true, [1, 0]]], "the width reads below, the height to the right");
  assert.deepEqual(dims(s, round!).map((d) => [d.word, d.value, d.set]), [["Across", 0.375, true]]);
  assert.equal(sketchWords(s), "2 shapes");
  const moved = withPlace(s, rect!, [-1, 0]);
  assert.deepEqual([moved.points.p1, moved.points.p3, heldAt(moved, round!).at], [[-1, 0], [5, 4], [1, 1]], "the rectangle moved, the circle did not");
  const five = await solveSketch(withSize(moved, dims(moved, rect!)[0]!.item, 5));
  assert.deepEqual([five.status, five.dof], ["solved", 0]);
  assert.deepEqual(outlines(five.sketch)[0]!.pts.map((p) => p.map((n) => Math.round(n * 1e4) / 1e4)), [[-1, 0], [4, 0], [4, 4], [-1, 4], [-1, 0]], "it grew from the corner it is held by");
});

test("lines drawn one after the other run together, and close when they come back", () => {
  let s = withShape(empty(), "line", [0, 0], [4, 0], { w: true });
  s = withShape(s, "line", "p2", [4, 3], {});
  assert.deepEqual(outlines(s).map((o) => [o.closed, o.pts.length]), [[false, 3]]);
  s = withShape(s, "line", "p3", "p1", {});
  assert.deepEqual(outlines(s).map((o) => [o.closed, o.items.length]), [[true, 3]]);
  assert.deepEqual(Object.values(s.locks!).map((k) => Object.keys(k)[0]), ["fixed", "horizontal", "size", "vertical"], "level and plumb lines stay so, the slanted one is free");
});

test("a shape taken out takes its points and its locks along, and leaves the other one as it was", () => {
  const one = withShape(empty(), "rect", [0, 0], [6, 4], { w: true, h: true }), both = withShape(one, "circle", [9, 1], [9.5, 1], { w: true }), hole = Object.keys(both.items).at(-1)!;
  assert.deepEqual(without(both, hangsWith(both, hole)), one);
  const left = without(both, hangsWith(both, Object.keys(both.items)[0]!));
  assert.deepEqual([Object.keys(left.items), Object.keys(left.points).length, Object.values(left.locks!).map((k) => Object.keys(k)[0])], [[hole], 1, ["fixed", "size"]]);
});

test("the size of a closed shape with an arc in words is that of the arc itself, not of the straight pieces it is drawn in", () => {
  const arc = withShape(empty(), "arc", [0, 0], [20, -20], {}, { at: [20, 20], p: [20, 20] }), [, a, b] = (arc.items.a1 as { arc: string[] }).arc;
  assert.equal(sketchWords(withShape(arc, "line", b!, a!, {})), "40 x 40");
  const half = withShape(empty(), "arc", [0, 0], [4, 0], {}, { at: [1, Math.sqrt(3)], p: [1, Math.sqrt(3)] }), [, c, d] = (half.items.a1 as { arc: string[] }).arc;
  assert.equal(sketchWords(withShape(half, "line", d!, c!, {})), "4 x 2");
  assert.equal(sketchWords(withShape(empty(), "slot", [0, 0], [3, 4.5], {}, { at: [3, 4], p: [3, 4] })), "3.6 x 4.6");
});

test("a pulled corner takes what is level and plumb with it along before the solver has answered, but no fixed point", () => {
  const s = withShape(empty(), "rect", [0, 0], [6, 4], {});
  assert.deepEqual(withPoint(s, "p3", [9, 5]).points, { p1: [0, 0], p2: [9, 0], p3: [9, 5], p4: [0, 5] });
  assert.deepEqual(withPoint(s, "p2", [9, 1]).points, { p1: [0, 0], p2: [9, 1], p3: [9, 4], p4: [0, 4] });
});
