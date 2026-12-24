// Step 2.18, row E42: the sketch does not move after a lock is added, or will not solve though it could.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

test("Part of E42: a 4 x 2 rectangle off centre moves onto its middle line when two corners are locked alike, a width of 4 to 40 and an angle of 30 to 150 go there and back to the same points, and locks that fight are named (the solver has one way of solving, not a second)", async () => {
  let s = T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [-1, 0], [3, 2]).sketch; // p1 to p4, l1 to l4
  s = T.line(s, [0, -5], [0, 5]).sketch; // p5 p6 l5, the middle line
  s.items.l5 = { ...s.items.l5!, construction: true };
  s = T.line(s, [6, 0], [10, 0]).sketch; // p7 p8 l6
  s = T.line(s, "p7", [8.5, 1.5]).sketch; // p9 l7, 3 long, at an angle to l6
  for (const k of [{ fixed: "p5" }, { fixed: "p6" }, { size: "l1", value: 4 }, { size: "l2", value: 2 }, { fixed: "p7" }, { fixed: "p8" }, { size: "l7", value: 3 }, { angle: ["l6", "l7"] as [string, string], value: 30 }]) s = T.addLock(s, k).sketch;

  const solve = async (from: DrawnSketch) => {
    const r = await solveSketch(from);
    assert.equal(r.status, "solved", r.message);
    return r.sketch;
  };
  const at = (of: DrawnSketch, want: Record<string, [number, number]>) => {
    for (const [id, p] of Object.entries(want)) for (const k of [0, 1] as const) assert.ok(Math.abs(of.points[id]![k] - p[k]) <= 1e-6, `${id}: ${of.points[id]} is not ${p}`);
  };
  const set = (of: DrawnSketch, key: "size" | "angle", item: string, value: number) => {
    const c = structuredClone(of);
    const lock = Object.values(c.locks!).find((k) => key in k && String(k[key as keyof typeof k]).includes(item))!;
    (lock as { value: number }).value = value;
    return c;
  };

  // Level and the corner kept where it was: p1 at -1, p2 at 3. Locked alike about the line, 4 wide, they sit at -2 and 2.
  const centred = await solve(T.addLock(s, { symmetric: ["p1", "p2", "l5"] }).sketch);
  const home: Record<string, [number, number]> = { p1: [-2, 0], p2: [2, 0], p3: [2, 2], p4: [-2, 2], p9: [6 + 3 * Math.cos(Math.PI / 6), 1.5] };
  at(centred, home);

  const wide = await solve(set(centred, "size", "l1", 40));
  at(wide, { p1: [-20, 0], p2: [20, 0], p3: [20, 2], p4: [-20, 2] });
  at(await solve(set(wide, "size", "l1", 4)), home);

  const open = await solve(set(centred, "angle", "l7", 150));
  at(open, { p9: [6 - 3 * Math.cos(Math.PI / 6), 1.5] });
  at(await solve(set(open, "angle", "l7", 30)), home);

  const fight = await solveSketch(T.addLock(centred, { vertical: "l1" }).sketch); // l1 is already level
  assert.equal(fight.status, "fight");
  assert.match(fight.message, /^These locks fight: .*\(l1 is plumb\).*Take one off\.$/); // the one just added is named
});
