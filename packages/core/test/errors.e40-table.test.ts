// Step 2.18, row E40: a table top 100000 in long is refused by its own setting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, Refusal, SCHEMA, type Design } from "@gerarden-cad/core";

const design = (o: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], ...o }) as unknown as Design;

for (const name of ["top_l", "top_w"]) test(`E40: a conference table with ${name} at 100000 in is refused in words that name the range`, () => {
  const d = design({ template: "table.conference@1", params: { size: "10ft", finish: "black-matte", [name]: 100000 } });
  assert.throws(() => buildDesign(d), Refusal, "a table top over 8000 ft long is built, listed and weighed");
});

test("E40: the largest top, 360 x 120, is built, and a hair over it is refused with the limit named", () => {
  const table = (top: object) => buildDesign(design({ template: "table.conference@1", params: { size: "12ft", finish: "black-matte", ...top } }));
  table({ top_l: 360, top_w: 120 });
  assert.throws(() => table({ top_l: 360.0625 }), /top_l can be at most 360/);
  assert.throws(() => table({ top_w: 120.0625 }), /top_w can be at most 120/);
});
