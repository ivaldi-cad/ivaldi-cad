// Step 2.18, row E38: a damaged design file is refused in words. FAILS at main: "ivaldi check" (and cutlist, parts, price,
// shop, render) runs the solver on the sketches before anything checks them (cli sizedFirst), so one misspelt key inside a
// sketch is "Something went wrong" from the solver.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-hostile-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("../../cli/src/index.ts");
after(() => fs.rmSync(data, { recursive: true, force: true }));

test("E38: a design file with one misspelt key in a sketch line is refused in words, not a crash", async () => {
  const box = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch;
  const l1 = box.items.l1 as { line: [string, string] };
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Hostile", item: "Box", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ ...box, items: { ...box.items, l1: { "l}ne": l1.line } } }, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }] };
  const file = path.join(data, "bad.json");
  fs.writeFileSync(file, JSON.stringify(design));
  const r = await run(["check", file]);
  assert.doesNotMatch(r.text, /^Something went wrong/);
  assert.equal(r.exit, 2, r.text);
});
