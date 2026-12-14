// The house checks on a door pair (R58; Dave, 2026-12-10): the 1x1 centre tube is part of the opening, so each door of
// the pair overlaps it 1/4 (R9), the outer edges keep the 1-3/4 reveal to the legs (R10), and no door is over 30.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const PAIR = { W: 54, D: 24, H: 36, side_panels: "hrpo", back: "closed", dividers: false,
  bays: [{ w: 44, door: { pair: true, boxes: [{ fill: "hrpo", h: 28 }] }, shelves: [18.75] }] };

test("a pair on its centre tube: every check passes or does not apply; nothing skips", () => {
  const cs = runChecks(consoleCase.build(PAIR).parts, intentOf({ template: consoleCase.ID, params: PAIR }));
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  const at = (rule: string, re: RegExp) => cs.find((c) => c.rule === rule && re.test(c.name))!;
  assert.equal(at("R9", /^Doors/).measured, "2 of 2 doors; overlaps 0.250");
  assert.equal(at("R10", /Reveal/).measured, "2 of 2 door edges beside a leg at 1.750");
  assert.equal(at("R58", /door/).measured, "widest 22");
});
