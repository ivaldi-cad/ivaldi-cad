// WORKLIST D6: the model the app draws opens a design with a broken step, leaves that step out, and says what became of each step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA } from "@gerarden-cad/core";
import { buildModel } from "../src/model.ts";

test("a design with a broken step still makes a model, with the step list", () => {
  const good = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
  const bad = { ...good, name: "Bad rail", from: ["nope", 30, 10] };
  const m = buildModel({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Steps", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [bad, good] });
  assert.deepEqual(m.parts.map((p) => p.where), ["Rail"]);
  assert.deepEqual(m.steps.map((s) => `${s.name}:${s.state}`), ["Bad rail:broken", "Rail:built"]);
  const row = m.checks.find((c) => c.name === 'Step "Bad rail"')!;
  assert.equal(row.state, "FAIL");
  assert.match(row.measured, /"nope" is not a named size/);
});

test("a turned-off step is one N/A row, not a fault", () => {
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10], off: true };
  const m = buildModel({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Steps", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail] });
  assert.deepEqual(m.checks.filter((c) => c.rule === "STEP").map((c) => [c.state, c.measured]), [["N/A", "turned off"]]);
});
