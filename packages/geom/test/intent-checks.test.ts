// The checks are told what the design means to have (QA 2026-12-09, M13 and
// M14): a part the design needs that is not built is a FAIL, never an N/A,
// and a wall-hung piece is wall-hung everywhere the checks run, from its
// template, in one place (core's intentOf).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, intentOf, wallPanel, type Design } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const design = (template: string, params: Record<string, unknown>): Design => ({
  schema: "gerarden-cad/design@1", customer: "QA", job: "Intent", item: "Piece", version: "v1", qty: 1, template, params, overrides: [],
});
const state = (cs: ReturnType<typeof runChecks>, rule: string, name?: RegExp) => cs.filter((c) => c.rule === rule && (!name || name.test(c.name))).map((c) => c.state);

test("M13: Client D's console without its floor fails R42; without its backer on a closed back fails R57", () => {
  const d = design("case.console@1", CLIENT_D);
  const b = buildDesign(d);
  assert.deepEqual(intentOf(d).expects.sort(), ["back.backer", "floor"]);
  const all = runChecks(b.parts, intentOf(d));
  assert.ok(state(all, "R42", /^Floor/).every((s) => s === "PASS"), "with its floor it passes");
  const noFloor = runChecks(b.parts.filter((p) => !p.role.startsWith("floor.")), intentOf(d));
  assert.deepEqual(state(noFloor, "R42", /^Floor/), ["FAIL"]);
  const noBacker = runChecks(b.parts.filter((p) => p.role !== "back.backer"), intentOf(d));
  assert.deepEqual(state(noBacker, "R57"), ["FAIL"]);
  // An open back expects no backer, so no backer is N/A.
  const open = design("case.console@1", { ...CLIENT_D, back: "open", bays: (CLIENT_D.bays as Record<string, unknown>[]).map((x) => ({ ...x, cord_hole: false })) });
  assert.ok(!intentOf(open).expects.includes("back.backer"));
  assert.deepEqual(state(runChecks(buildDesign(open).parts, intentOf(open)), "R57"), ["N/A"]);
});

test("M13: a bay of drawers wants no floor, so a console of drawers only passes R42 (the clean copy of aa528cc caught this)", () => {
  const d = design("case.console@1", { W: 45, D: 17, H: 36, bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" });
  assert.deepEqual(intentOf(d).expects, []);
  assert.ok(state(runChecks(buildDesign(d).parts, intentOf(d)), "R42", /^Floor/).every((s) => s !== "FAIL"));
});

test("M14: the wall panel is wall-hung wherever the checks run, so R67 is N/A, not a false FAIL", () => {
  const params = { W: 32, H: 32, label: "Dart Panel", finish: "black-matte" };
  const d = design(wallPanel.ID, params);
  assert.equal(intentOf(d).wallHung, true);
  assert.deepEqual(state(runChecks(wallPanel.build(params).parts, intentOf(d)), "R67"), ["N/A"]);
  assert.equal(intentOf(design("bed.platform@1", {})).wallHung, false);
  assert.equal(intentOf(design("case.console@1", CLIENT_D)).wallHung, false);
});
