import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { dimText, pickScale } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
await initKernel();
const bed = (k: string) => solids(buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, `fixtures/beds/${k}.design.json`), "utf8"))).parts);

test("dimension text: to the nearest 1/16, fraction stacked apart from the whole inches", () => {
  assert.deepEqual(dimText(80), { whole: "80" });
  assert.deepEqual(dimText(3.5294), { whole: "3", num: "1", den: "2" });
  assert.deepEqual(dimText(80.6414), { whole: "80", num: "5", den: "8" });
  assert.deepEqual(dimText(0.3125), { whole: "", num: "5", den: "16" });
  assert.deepEqual(dimText(11.97), { whole: "12" });
});

test("the scale is the largest standard one at which the views fit; a piece too big for any scale is refused", () => {
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 80, v1: 44 }, { u0: 0, v0: 0, u1: 80, v1: 44 }]), 12);
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 85, v1: 44 }]), 8);
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 20, v1: 10 }]), 2);
  assert.throws(() => pickScale([{ u0: 0, v0: 0, u1: 10000, v1: 10 }]), /do not fit/);
});

test("a box seen in each view lands where the projection draws it (the plan view was mirrored, 9 Dec)", async () => {
  const { boxOf } = await import("@gerarden-cad/brep");
  const { boxInView, project } = await import("../src/views.ts");
  const king = bed("king").filter((b) => b.part.role === "side-rail.L");
  assert.equal(king.length, 1);
  for (const dir of ["front", "back", "left", "right", "top", "above"] as const) {
    const drawn = project(king.map((b) => b.shape), dir).box, said = boxInView(dir, boxOf(king[0]!.shape));
    for (const k of ["u0", "u1", "v0", "v1"] as const) assert.ok(Math.abs(drawn[k] - said[k]) < 1e-6, `${dir} ${k}: drawn ${drawn[k]}, boxInView ${said[k]}`);
  }
});
