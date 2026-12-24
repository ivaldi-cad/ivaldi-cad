// Step 2.21, review of E40: the limit on a circle holds on the size a lock gives it, not only on the size drawn.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SCHEMA } from "@gerarden-cad/core";
import { solidsOf } from "../src/solids.ts";

const BIN = path.resolve(import.meta.dirname, "../../cli/src/ivaldi.ts");
// A block with a hole cut from a circle drawn 1 across; `locks` say what size it really is.
const design = (points: object, locks: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
  { kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 4, h: 3 },
  { kind: "extrude", name: "Block", sketch: "S", distance: 2 },
  { kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [4, 0], p3: [4, 3], p4: [0, 3] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } }, locks: { k1: { fixed: "p1" }, k2: { horizontal: "l1" }, k3: { vertical: "l2" }, k4: { horizontal: "l3" }, k5: { vertical: "l4" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } } },
  { kind: "sketch", name: "C", plane: "top", at: [0, 0, 0], points, items: { o1: { circle: "p1", d: 1 } }, locks },
  { kind: "hole", name: "Hole", sketch: "C", into: "Block", depth: 1 },
].sort((a, b) => Number(b.kind === "sketch") - Number(a.kind === "sketch")) });

const parts = (t: { after: (f: () => void) => void }, d: object) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-circle-")), file = path.join(dir, "design.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify(d));
  const r = spawnSync(process.execPath, [BIN, "parts", file], { encoding: "utf8", env: { ...process.env, IVALDI_BACKUP: "off", IVALDI_DATA: dir } });
  return { code: r.status, said: r.stdout + r.stderr };
};

const typed = [{ p1: [2, 1] }, { k1: { fixed: "p1" }, k2: { size: "o1", value: 1001 } }] as const;
// No size typed for the circle: it has to reach a point the locks put 600 from its centre, so it solves 1200 across.
const grown = [{ p1: [2, 1], p2: [3, 1] }, { k1: { fixed: "p1" }, k2: { across: ["p1", "p2"], value: 600 }, k3: { up: ["p1", "p2"], value: 0 }, k4: { on: ["p2", "o1"] } }] as const;

for (const [how, [points, locks]] of [["typed", typed], ["solved", grown]] as const) {
  test(`E40: a circle ${how} more than 1000 across is refused by the command and the preview, with the limit named`, async (t) => {
    const said = parts(t, design(points, locks));
    assert.notEqual(said.code, 0, said.said);
    assert.match(said.said, /more than 1000 across/);
    await assert.rejects(solidsOf({ design: design(points, locks) }), /more than 1000 across/);
  });
}
