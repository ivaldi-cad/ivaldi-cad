// Step 2.9g, row E21, the part this piece can have: a later step can only follow its face if the face keeps its name, and can
// only say it lost it if the name goes. The hole and the plate that follow come in a later piece of the step.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { DrawnStep } from "@gerarden-cad/core";
import { initKernel } from "../src/index.ts";
import { circles, flat, names, near, outline, pick, round, skin } from "./skin.ts";

before(() => initKernel());

const steps = (corners: [number, number][], at: [number, number, number] = [0, 0, 0], more: DrawnStep[] = []): DrawnStep[] =>
  [outline("Plan", corners, at), { kind: "extrude", name: "Block", sketch: "Plan", distance: 1, way: "toward" }, ...more];
const ease: DrawnStep = { kind: "fillet", name: "Ease", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 };
const hole = (x: number): DrawnStep[] => [circles("Dot", [x, 0, 1], [1, 1, 0.5]), { kind: "hole", name: "Drill", sketch: "Dot", into: "Block", depth: "through" }];

test("E21: 6 x 4 drilled and rounded, then 8 x 4, then moved 2 in: every face, edge and corner keeps its name", () => {
  const rect = (w: number): [number, number][] => [[0, 0], [w, 0], [w, 4], [0, 4]];
  const was = skin(steps(rect(6), [0, 0, 0], [ease, ...hole(0)])), wide = skin(steps(rect(8), [0, 0, 0], [ease, ...hole(0)])), moved = skin(steps(rect(8), [2, 0, 0], [ease, ...hole(2)]));
  assert.equal(was.faces.length, 11); // 6 sides, 4 rounds, 1 hole
  for (const s of [wide, moved]) for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(s[k]), names(was[k]));
  flat(wide, "Block > l2", [1, 0, 0], 8);
  flat(moved, "Block > l2", [1, 0, 0], 10);
  flat(moved, "Block > l4", [-1, 0, 0], -2);
  near(round(moved, "Drill > o1").centre, [3, 1, 0.5], "the hole");
  const r = round(moved, "Ease > round beside Block > l2 and Block > l3").centre;
  near([r[0], r[1]], [9.75, 3.75], "the round at the back right");
});

test("E21: one corner cut off: the new face has a new name and no other face takes one", () => {
  const cut = steps([[0, 0], [6, 0], [6, 4], [0, 4]]), plan = cut[0] as ReturnType<typeof outline>;
  // The back right corner: l2 now stops 1 in short, l3 starts 1 in along, and l5 joins them.
  plan.points.p3 = [6, 3]; plan.points.p5 = [5, 4];
  plan.items.l3 = { line: ["p5", "p4"] }; plan.items.l5 = { line: ["p3", "p5"] };
  const s = skin(cut);
  assert.deepEqual(names(s.faces), ["Block > far", "Block > l1", "Block > l2", "Block > l3", "Block > l4", "Block > l5", "Block > near"]);
  flat(s, "Block > l2", [1, 0, 0], 6);
  flat(s, "Block > l3", [0, 1, 0], 4);
  flat(s, "Block > l5", [Math.SQRT1_2, Math.SQRT1_2, 0], 9 * Math.SQRT1_2); // through 6, 3 and 5, 4
  assert.equal(s.corners.filter((c) => c.name === "Block > near + Block > l2 + Block > l3").length, 0, "the corner that is gone has no name left");
});

test("E21: a face that goes away takes its name with it", () => {
  // A cut takes the block's whole right end off: what is there now is the cut's own face.
  const s = skin(steps([[0, 0], [6, 0], [6, 4], [0, 4]], [0, 0, 0], [outline("Saw plan", [[5, -1], [7, -1], [7, 5], [5, 5]]), { kind: "extrude", name: "Saw", sketch: "Saw plan", distance: 1, way: "toward", op: "cut", into: "Block" }]));
  assert.ok(!names(s.faces).some((n) => n.startsWith("Block > l2")));
  flat(s, "Saw > l4", [1, 0, 0], 5);
  assert.equal(pick(s.faces, "Block > near").loose, undefined);
});
