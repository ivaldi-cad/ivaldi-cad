// Step 2.8c: what runChecks says of a modelled solid from what the modeller found of it, with no modeller here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, intentOf, SCHEMA, solidPart, type Box, type Design, type SolidCheck } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  drawn: [{ kind: "plate", name: "Shelf", stock: "plate 1/4", plane: "top", at: [0, 0, 0.25], w: 12, h: 12 }] } as unknown as Design;
const { parts } = buildDesign(design), shelf = parts[0]!;
const rows = (check?: SolidCheck) => {
  const all = runChecks(parts, intentOf(design), [solidPart("Pin", "steel", { name: "Pin", volume: 1, box: [0, 1, 0, 1, 0, 1] as Box, ...(check ? { check } : {}) })]);
  return (name: string) => all.find((c) => c.name === name);
};
const meets = (volume: number, depth: number): SolidCheck => ({ meets: [{ a: "solid:Pin", b: shelf.id, volume, depth, touch: true, bears: false }] });

test("0.001 cu in and 0.002 in: a solid is judged by the limits of today's parts, just under passes and just over names both", () => {
  assert.equal(rows(meets(0.001, 0.002))("No two parts overlap")!.state, "PASS");
  for (const over of [meets(0.0011, 0), meets(0.0001, 0.0021)]) {
    const c = rows(over)("No two parts overlap")!;
    assert.equal(c.state, "FAIL");
    assert.match(c.parts!.join(), /Shelf/);
    assert.match(c.parts!.join(), /Pin/);
  }
});

test("a solid with an open surface is named for it, and one that touches nothing is named as floating", () => {
  const open = rows({ meets: [], bad: "its surface is open", why: "its surface is open" })("Every solid is sound")!;
  assert.deepEqual([open.state, open.parts], ["FAIL", ["Pin: its surface is open"]]);
  const alone = rows({ meets: [] })("Nothing floats")!;
  assert.equal(alone.state, "FAIL");
  assert.match(alone.parts!.join(), /Pin/);
});

test("a solid the modeller did not look at, or was not sure of, is named in the passing rows and never called sound", () => {
  const asked = rows();
  assert.equal(asked("Every solid is sound"), undefined);
  for (const row of [asked, rows({ meets: [], why: "the modeller cannot tell how it meets Shelf" })]) for (const name of ["No two parts overlap", "Nothing floats"]) assert.match(row(name)!.measured, /1 solid not checked yet \(Pin\)/, name);
});
