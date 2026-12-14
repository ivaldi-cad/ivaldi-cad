// R38 on a kitchen (Dave, 2026-12-10, Client B kitchen question 5): the check measures the handle where a kitchen puts it,
// the bar's end 1-3/4 from the door's top on a base and from its bottom on an upper, and a console's at mid-height.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const CASE = { W: 34, D: 24, H: 36, side_panels: "hrpo", back: "closed", dividers: false, bays: [{ w: 24, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 28 }] } }] };
const UPPER_DOOR = { ...CASE, bays: [{ w: 24, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 30 }] } }] };
const r38 = (built: Record<string, unknown>, checked: Record<string, unknown>) =>
  runChecks(consoleCase.build(built).parts, intentOf({ template: consoleCase.ID, params: checked })).find((c) => c.rule === "R38" && /latch tube/.test(c.name))!;

test("a kitchen base's and upper's handles pass where a kitchen puts them, and say so", () => {
  const UPPER = { ...CASE, bays: [{ w: 24, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 30 }] } }] }; // no toe on an upper: a door 2 taller
  for (const k of ["base", "upper"] as const) {
    const p = { ...(k === "upper" ? UPPER : CASE), kitchen: k };
    const c = r38(p, p);
    assert.equal(c.state, "PASS", `${k}: ${(c.parts ?? []).join("; ")}`);
    assert.equal(c.measured, `1 of 1 handles on the latch tube's centre line, the bar's end 1.750 from the door's ${k === "base" ? "top" : "bottom"} (a kitchen ${k})`);
  }
  assert.equal(r38(CASE, CASE).measured, "1 of 1 handles on the latch tube's centre line at the door's mid-height");
});

test("a handle where a kitchen does not put it fails, with its distance", () => {
  const c = r38(CASE, { ...CASE, kitchen: "base" });
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["Door: handle bar's top 12.000 below the door's top, wanted 1.750 (a kitchen base)"]);
  assert.equal(r38({ ...UPPER_DOOR, kitchen: "upper" }, UPPER_DOOR).state, "FAIL");
});
