// The house-rule checks on a case with an open hutch on its top (the Client E coffee bar v1, R42a): every
// check passes or says why it does not apply; none skips. The hutch posts stand on the top, so they are
// not legs (R32 reads the 4 legs), and the hutch's shelves and top are boards with their grain along
// their length, like the case's own top (R48).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const params = {
  W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5",
  bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open", hutch: { d: 7, h: 84, shelves: [52.5, 67.5] },
};

test("Client E's coffee bar with its hutch: every check passes or does not apply; nothing skips", () => {
  const d = { template: consoleCase.ID, params };
  const checks = runChecks(consoleCase.build(params).parts, intentOf(d));
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
  assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), []);
  const r32 = checks.find((c) => c.rule === "R32" && c.name === "Legs to the floor")!;
  assert.match(r32.measured, /^4 of 4 legs at z 0/);
  assert.equal(checks.find((c) => c.rule === "R48")!.state, "PASS");
});
