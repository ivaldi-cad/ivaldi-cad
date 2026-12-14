// A drawn plate (END-RESULT step 1) is checked like every other part: named with its size (R50), and it must touch the
// piece ("Nothing floats"); one placed in the air fails, said by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, caseGoods, intentOf } from "@gerarden-cad/core";
import { runChecks } from "@gerarden-cad/geom";

const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json"), "utf8"));
const checks = (plate: object) => {
  const b = buildDesign({ ...structuredClone(king), drawn: [{ kind: "plate", name: "Spacer", stock: "sheet 11ga", plane: "front", w: 2, h: 3, r: 0, ...plate }] });
  return runChecks(b.parts, intentOf(b.design));
};
const state = (cs: ReturnType<typeof checks>, rule: string, name?: string) => cs.filter((c) => c.rule === rule && (!name || c.name === name)).map((c) => c.state);

test("a drawn plate in the air fails Nothing floats; its name with its size passes R50", () => {
  const cs = checks({ at: [-30, 0, 40] });
  assert.deepEqual(state(cs, "R50"), ["PASS"]);
  assert.deepEqual(state(cs, "4.3", "Nothing floats"), ["FAIL"]);
  assert.ok(cs.find((c) => c.name === "Nothing floats")!.measured.includes("2 connected groups"));
});

const scratch = (...drawn: object[]) => {
  const b = buildDesign({ ...structuredClone(king), template: "blank@1", params: {}, overrides: [], drawn });
  return runChecks(b.parts, intentOf(b.design));
};

// QA BUG-06: a post whose end is snapped onto a channel's face lands on its web, inside the open top: nothing overlaps and
// nothing floats (it landed on the open top before, in the air).
test("a post snapped down onto a channel's face stands on its web: no overlap, nothing floats", async () => {
  const { snapPoint } = await import("@gerarden-cad/core");
  const channel = { kind: "member", name: "Channel", stock: "channel 2x1x1/8", from: [0, 0, 0.5], to: [24, 0, 0.5] } as const;
  const post = { kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [12, 0, 10], to: snapPoint([12, 0, 3], channel as never) };
  const cs = scratch(channel, post);
  assert.deepEqual(state(cs, "4.3", "No two parts overlap"), ["PASS"], JSON.stringify(cs.find((c) => c.name === "No two parts overlap")));
  assert.deepEqual(state(cs, "4.3", "Nothing floats"), ["PASS"], JSON.stringify(cs.find((c) => c.name === "Nothing floats")));
  // And a rail run off an angle's inside face, snapped there, does not run into the angle's leg.
  const angle = { kind: "member", name: "Angle", stock: "angle 1.5x1.5x1/8", from: [0, 0, 0], to: [24, 0, 0] } as const;
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [12, 10, 0.75], to: snapPoint([12, 0.5, 0.75], angle as never) };
  const ca = scratch(angle, rail);
  assert.deepEqual(state(ca, "4.3", "No two parts overlap"), ["PASS"], JSON.stringify(ca.find((c) => c.name === "No two parts overlap")));
  assert.deepEqual(state(ca, "4.3", "Nothing floats"), ["PASS"]);
  // QA F4: a post whose line is off the middle, its end snapped to the face, stops on the flange or leg its body is over
  // (the face snap knows the post's own size), or on the web between the flanges; a leaning post's end lands its steel on it.
  const { snapEnd } = await import("@gerarden-cad/core");
  for (const [target, y, x] of [[channel, -0.7, 12], [channel, 0, 12], [channel, 0.7, 12], [angle, 0.3, 12], [angle, 0.75, 12], [channel, 0, 9], [angle, 0.75, 9]] as const) {
    const p = { kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [x, y, 10], to: [12, y, 3] };
    const snapped = { ...p, to: snapEnd(p as never, "to", target as never, "face") };
    const cs = scratch(target, snapped);
    for (const rule of ["No two parts overlap", "Nothing floats"]) {
      assert.deepEqual(state(cs, "4.3", rule), ["PASS"], `${target.name} ${y} ${x}: ${JSON.stringify(snapped.to)} ${JSON.stringify(cs.find((c) => c.name === rule))}`);
    }
  }
});

// QA BUG-07: a post whose top is snapped to a rail's end butts square under it, flush with the rail's end, instead of
// its centre line meeting the rail's (which ran the post up into the rail); upright or drawn leaning, it is joined and clear.
test("a post snapped by its top to a rail's from end: no overlap, nothing floats, upright or leaning", async () => {
  const { snapEnd } = await import("@gerarden-cad/core");
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 30.5], to: [24, 0.5, 30.5] } as const;
  for (const x of [0.5, 5]) {
    const post = { kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [x, 0.5, 0], to: [x, 0.5, 20] };
    const snapped = { ...post, to: snapEnd(post as never, "to", rail as never, "from") };
    const cs = scratch(rail, snapped);
    assert.deepEqual(state(cs, "4.3", "No two parts overlap"), ["PASS"], `${x}: ${JSON.stringify(snapped.to)} ${JSON.stringify(cs.find((c) => c.name === "No two parts overlap"))}`);
    assert.deepEqual(state(cs, "4.3", "Nothing floats"), ["PASS"], `${x}: ${JSON.stringify(snapped.to)} ${JSON.stringify(cs.find((c) => c.name === "Nothing floats"))}`);
  }
  // QA F3: braces and rails coming at the rail's end from every side, leaning or level, land with their own steel on its
  // steel: joined, nothing overlapping (the 45 brace coming up from the front floated clear of the rail before).
  const low = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 10], to: [24, 0.5, 10] } as const;
  for (const [from, to] of [[[0.5, -10, 0], [0.5, -1, 9]], [[-10, 0.5, 0], [-1, 0.5, 9]], [[10, 0.5, 0], [1, 0.5, 9]], [[-10, -10, 10], [-1, -1, 10]],
    [[0.5, -20, 10], [0.5, -3, 10]], [[0.5, 20, 10], [0.5, 3, 10]], [[-30, 0.5, 10], [-5, 0.5, 10]], [[0.5, 0.5, 20], [0.5, 0.5, 12]]] as const) {
    const m = { kind: "member", name: "Brace", stock: "tube 1x1 16ga", from, to };
    const snapped = { ...m, to: snapEnd(m as never, "to", low as never, "from") };
    const cs = scratch(low, snapped);
    for (const rule of ["No two parts overlap", "Nothing floats"]) {
      assert.deepEqual(state(cs, "4.3", rule), ["PASS"], `from ${JSON.stringify(from)}: ${JSON.stringify(snapped.to)} ${JSON.stringify(cs.find((c) => c.name === rule))}`);
    }
  }
  // An open end (a channel's flange tips wider than the rail) or a thin rail (a strap's 1/8 edge) touches where steel meets
  // steel, not where the end's outline would: the channel's flanges pass either side of the rail and its web meets it.
  for (const [ts, ms, from, to] of [
    ["tube 1x1 16ga", "channel 2x1x1/8", [-10, 0.5, 0], [-1, 0.5, 9]], ["tube 1x1 16ga", "channel 2x1x1/8", [10, 0.5, 0], [1, 0.5, 9]],
    ["strap 1/8x1.5", "channel 2x1x1/8", [-10, 0.5, 0], [-1, 0.5, 9]], ["strap 1/8x1.5", "channel 2x1x1/8", [10, 0.5, 0], [1, 0.5, 9]],
    ["strap 1/8x1.5", "angle 1.5x1.5x1/8", [0.5, -20, 10], [0.5, -3, 10]], ["strap 1/8x1.5", "angle 1.5x1.5x1/8", [0.5, 20, 10], [0.5, 3, 10]],
  ] as const) {
    const rail = { ...low, stock: ts }, m = { kind: "member", name: "Brace", stock: ms, from, to };
    const snapped = { ...m, to: snapEnd(m as never, "to", rail as never, "from") };
    const cs = scratch(rail, snapped);
    for (const rule of ["No two parts overlap", "Nothing floats"]) {
      assert.deepEqual(state(cs, "4.3", rule), ["PASS"], `${ms} to ${ts} from ${JSON.stringify(from)}: ${JSON.stringify(snapped.to)} ${JSON.stringify(cs.find((c) => c.name === rule))}`);
    }
  }
  // A mitred frame corner made by end snaps passes too: a Left snapped to a Bottom's and a Top's ends.
  const ends = ["45 long bottom", "45 long bottom"] as const;
  const bottom = { kind: "member", name: "Bottom", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5], ends } as const;
  const top = { kind: "member", name: "Top", stock: "tube 1x1 16ga", from: [24, 0.5, 23.5], to: [0, 0.5, 23.5], turn: 180, ends } as const;
  let left = { kind: "member", name: "Left", stock: "tube 1x1 16ga", from: [0.5, 0.5, 20], to: [0.5, 0.5, 4], turn: 90, ends } as const as Record<string, unknown> & { from: number[]; to: number[] };
  left = { ...left, to: snapEnd(left as never, "to", bottom as never, "from") };
  left = { ...left, from: snapEnd(left as never, "from", top as never, "to") };
  assert.deepEqual([left.from, left.to], [[0.5, 0.5, 24], [0.5, 0.5, 0]]);
  const cs = scratch(bottom, top, left);
  assert.deepEqual(state(cs, "4.3", "No two parts overlap"), ["PASS"], JSON.stringify(cs.find((c) => c.name === "No two parts overlap")));
  assert.deepEqual(state(cs, "4.3", "Nothing floats"), ["PASS"]);
});

// QA CODE-09: drawn from scratch, a furniture rule with nothing of its kind drawn (legs, a face frame, a back frame, a top)
// does not apply and says so; only those named rules turn N/A. Any other check that could not run stays SKIP, which
// fails a release, as on every other piece.
test("from scratch, only the named furniture rules turn N/A; any other check that could not run stays SKIP", () => {
  const cs = scratch({ kind: "plate", name: "Spacer", stock: "sheet 11ga", plane: "front", w: 2, h: 3, r: 0, at: [0, 0, 0] },
    { kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [0.5, 2.5, 0], to: [0.5, 2.5, 20] });
  const none = (c: { measured: string }) => c.measured === "drawn from scratch: there is no furniture of this kind to check";
  assert.deepEqual(cs.filter(none).map((c) => `${c.rule} ${c.name}`), ["R32 Legs to the floor", "R6 Face frame recessed 1 behind the legs",
    "CG 1 Back frame recessed 1 in from the back legs", "R32 Toe 2: bottom face-frame rail 2 off the floor", "R31 Top overhang 1 each side", "R17 Top gussets"]);
  assert.deepEqual(cs.filter((c) => c.state === "SKIP"), []);
  // Drawers with no face frame or back frame to hang them on: the drawer and floor rules have drawers to check and could
  // not, so they stay SKIP; the face frame's and back frame's own rules have none of their kind, and do not apply.
  const CLIENT_E = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
  const parts = caseGoods.build(CLIENT_E).parts.filter((p) => !/^(face|back)\./.test(p.role));
  const cd = runChecks(parts, { template: "blank@1" });
  assert.deepEqual(cd.filter((c) => c.state === "SKIP").map((c) => `${c.rule} ${c.name}`), ["R9 Drawer faces overlap their opening 1/4 on every side",
    "R16 Slide plates: 1/8 x 1-5/8, the face-frame depth - 1/2, on the rails", "R53 Drawer boxes: plate opening - 13/32 by the opening - 1; box and slide inside the carcass",
    "R37 Drawer faces graduated, the top 6-1/2 to 7-1/2", "R38 Drawer handles centred on the face at mid-height, horizontal", "CG 3 A 1-1/2 strap under every drawer box",
    "R42 Floor and dividers fit the case"]);
  assert.deepEqual(cd.filter(none).map((c) => c.rule), ["R6", "CG 1", "R32", "R17"]);
});
