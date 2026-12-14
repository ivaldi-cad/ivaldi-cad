// Every part is counted on exactly one cut-list line, and each line's ids
// are the parts it counts (the app lights them up from the line).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "../src/build.ts";
import { cutList } from "../src/cutlist.ts";
import { build as platform } from "../src/templates/bed-platform.ts";

const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json"), "utf8"));
for (const [name, parts] of [["picket king", buildDesign(king).parts], ["platform queen", platform({ size: "queen", finish: "raw-permalac" }).parts]] as const) {
  test(`${name}: every part on exactly one cut-list line, and quantities match the ids`, () => {
    const cl = cutList(parts);
    const lines = [...cl.steel, ...cl.straps, ...cl.laser, ...cl.wood, ...cl.hardware];
    const ids = lines.flatMap((l) => l.ids);
    assert.deepEqual([...ids].sort(), parts.map((p) => p.id).sort());
    for (const l of [...cl.steel, ...cl.straps, ...cl.laser, ...cl.wood]) assert.equal(l.qty, l.ids.length);
  });
}

// Client D's console (goldens/consoles/client-d-v3r7.case.json) as a design.
const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const consoleOf = (params: Record<string, unknown>) => buildDesign({ schema: "gerarden-cad/design@1", customer: "T", job: "J", item: "Console", version: "v1", qty: 1, template: "case.console@1", params, overrides: [] });

test("Client D's console: the two end-bay floors are one laser line, qty 2, also when the bay widths leave float noise in their sizes (QA M9)", () => {
  const floors = (params: Record<string, unknown>) => cutList(consoleOf(params).parts).laser.filter((l) => l.where.startsWith("Floor"));
  // As drawn: end bays 12-1/2, centre 18. Floors 15-7/32 (qty 2, the end bays) and 19-15/16 (the centre).
  assert.deepEqual(floors(CLIENT_D).map((l) => [l.qty, l.w, l.h]), [[2, 15.21875, 13.875], [1, 19.9375, 13.875]]);
  // End bays 12.3, centre 18.4: the end floors come out 15.01875 and 15.018749999999997, the same part, and were two lines.
  const bays = [{ ...CLIENT_D.bays[0], w: 12.3 }, { ...CLIENT_D.bays[1], w: 18.4 }, { ...CLIENT_D.bays[2], w: 12.3 }];
  const f = floors({ ...CLIENT_D, bays });
  assert.deepEqual(f.map((l) => l.qty), [2, 1], JSON.stringify(f.map((l) => [l.qty, l.w])));
  assert.ok(Math.abs(f[0]!.w - 15.01875) < 1e-9 && f[0]!.ids.length === 2);
});

test("laser parts the same size with their holes in other places are two lines; the same holes in another order are one (QA M9)", () => {
  const parts = consoleOf(CLIENT_D).parts;
  const backer = cutList(parts).laser.find((l) => l.holes > 0)!;
  const p = parts.find((x) => x.id === backer.ids[0]!)!;
  if (p.shape !== "sheet") throw new Error("the backer is not a sheet part");
  const moved = { ...p, id: "moved", holes: p.holes.map((h, i) => (i === 0 ? { ...h, x: h.x + 0.5 } : h)) };
  const same = { ...p, id: "same", w: p.w + 1e-12, holes: [...p.holes].reverse() };
  assert.deepEqual(cutList([p, moved, same]).laser.map((l) => l.ids), [[p.id, "same"], ["moved"]]);
});

test("a console with door and drawer handles has one handle line for the doors and one for the drawers (QA M10)", () => {
  // Client D's console with two drawers (5-1/4 and 5-1/2 faces) in the 18 in centre bay in place of the open bay.
  const bays = [CLIENT_D.bays[0], { w: 18, drawers: { faces: [5.25, 5.5] } }, CLIENT_D.bays[2]];
  const handles = cutList(consoleOf({ ...CLIENT_D, bays }).parts).hardware.filter((l) => l.item === "Stainless Handle");
  assert.deepEqual(handles.map((l) => [l.qty, l.where.split(",")[0]]), [[2, "door"], [2, "drawer"]]);
  assert.deepEqual(handles.map((l) => l.ids.length), [2, 2]);
});
