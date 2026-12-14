// "Open up" a template (V1.md, next-generation part 3): every part a template builds can be shown as an editable
// feature list that rebuilds the very same solid. The snapshot (open-up-snapshot.json) was taken from the solids as
// they were built before this existed, so a feature list that drifts from them fails here by volume and box.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tableLeg } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { boxOf, initKernel, openUp, replay, replaceStep, runFeatures, volumeOf } from "../src/index.ts";
import { DESIGNS } from "./designs.ts";

const snap = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "open-up-snapshot.json"), "utf8")) as Record<string, { name: string; volume: number; box: number[] }[]>;
before(() => initKernel());

for (const [name, make] of DESIGNS) {
  test(`${name}: every part opened up into features rebuilds the same solid`, () => {
    const parts = make().filter(isSolid);
    const want = snap[name]!;
    assert.equal(parts.length, want.length);
    parts.forEach((p, i) => {
      const list = openUp(p);
      assert.ok(list.length >= 1 && list[0]!.op === "extrude", `${p.name}: starts with an extrude`);
      const s = runFeatures(JSON.parse(JSON.stringify(list))); // stored and read back: it is data
      assert.ok(Math.abs(volumeOf(s) - want[i]!.volume) <= 1e-5 * want[i]!.volume + 1e-6, `${p.name}: volume ${volumeOf(s)} against ${want[i]!.volume}`);
      boxOf(s).forEach((v, k) => assert.ok(Math.abs(v - want[i]!.box[k]!) <= 1e-4, `${p.name}: box ${boxOf(s)} against ${want[i]!.box}`));
    });
  });
}

test("a template part opened up, its first step edited, rebuilds longer and says so in the volume", () => {
  const leg = tableLeg.build({}).parts.filter(isSolid).find((p) => p.shape === "linear")!;
  const list = openUp(leg);
  const first = list[0]!;
  assert.equal(first.op, "extrude");
  const before = replay(list);
  assert.equal(before.steps.every((s) => s.status === "ok"), true);
  const longer = replaceStep(list, 0, { ...(first as Extract<typeof first, { op: "extrude" }>), depth: (first as { depth: number }).depth + 10 });
  const after = replay(longer);
  assert.ok(after.steps[0]!.volume! > before.steps[0]!.volume!, "a longer first step is a bigger part");
});
