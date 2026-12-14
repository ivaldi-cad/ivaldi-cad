// Codey's picket king and queen (v1 r2) rebuilt from parameters and compared
// with their goldens (HANDOFF 8.1, 8.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "../src/build.ts";
import { cutList } from "../src/cutlist.ts";
import { compareToGolden, goldenParts } from "../src/golden.ts";
import { parseInches, toSixteenths } from "../src/units.ts";

const DIR = path.resolve(import.meta.dirname, "../../../goldens/beds");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
const rules = read("codey-v1r2.rules.json");

for (const size of ["king", "queen"] as const) {
  const design = read(`codey-${size}-v1r2.design.json`);
  const golden = goldenParts(read(`codey_${size}_v1r2.json`), rules);
  const sheet = read(`codey-${size}-v1r2.cutlist.json`);
  const built = buildDesign(design);
  const cl = cutList(built.parts);

  test(`${size}: every golden part matched, same count, boxes within 1/64"`, () => {
    const c = compareToGolden(built.parts, golden);
    assert.deepEqual(c.mismatches, []);
    assert.equal(c.ourCount, c.goldenCount);
    assert.equal(c.matched, size === "king" ? 66 : 58); // 68 / 60 bodies, two angles of two bodies each
    assert.ok(c.worst <= 1 / 64, `worst ${c.worst}`);
  });

  test(`${size}: steel cut list identical line for line (member, qty, length to 1/16, cut, order)`, () => {
    const ours = cl.steel.map((l) => [l.qty, l.member, toSixteenths(l.length), l.cut, l.where]);
    const want = sheet.steel.map((l: Record<string, string | number>) => [l.qty, l.member, toSixteenths(parseInches(String(l.length))), l.cut, l.where]);
    assert.deepEqual(ours, want);
  });

  test(`${size}: laser, wood and hardware lines match the drawing`, () => {
    assert.deepEqual(cl.laser.map((l) => [l.qty, l.material, l.sizeText, l.holes]),
      sheet.laser.map((l: Record<string, unknown>) => [l.qty, l.material, l.size, l.holes]));
    assert.deepEqual(cl.wood.map((l) => [l.qty, l.sizeText]), sheet.wood.map((l: Record<string, unknown>) => [l.qty, l.size]));
    assert.deepEqual(cl.hardware.map((l) => [l.qty, l.item, l.where]),
      sheet.hardware.map((l: Record<string, unknown>) => [l.qty, l.item, l.where]));
  });

  test(`${size}: total weight within 1% of the true-section weight of the golden's parts`, () => {
    // Independent arithmetic from the transcribed cut list and pinned section areas.
    const area: Record<string, number> = { "2x2 tube": 4 - 1.8804 ** 2, "2x1 tube": 2 - 1.8804 * 0.8804, "1x1 tube": 1 - 0.8804 ** 2, "1x1x1/8 angle": 0.234375 };
    const depth: Record<string, number> = { "2x2 tube": 2 };
    let lb = 0;
    for (const l of sheet.steel) {
      const n45 = l.cut === "45/45" ? 2 : l.cut === "45/90" ? 1 : 0;
      lb += l.qty * area[l.member]! * (parseInches(l.length) - n45 * (depth[l.member] ?? 0) / 2) * 0.2836;
    }
    const plate = (w: number, h: number, holes: number) =>
      (w * h - (4 - Math.PI) * 0.0625 - holes * Math.PI * 0.3125 ** 2 / 4 - 4 * Math.PI * 0.0625 ** 2 / 2) * 0.1793 * 0.2836;
    lb += 4 * plate(2, 4.5, 4) + 2 * plate(4.5, 1, 2);
    const slat = parseInches(sheet.wood[0].size.split(" x ")[2]);
    lb += 15 * 3 * 1 * slat * 0.0142;
    assert.ok(Math.abs(cl.weightLb - lb) / lb < 0.01, `ours ${cl.weightLb.toFixed(2)} lb, golden ${lb.toFixed(2)} lb`);
  });
}

test("the frozen golden copies are the files exported on 18 Nov (hash pinned)", async () => {
  const { createHash } = await import("node:crypto");
  const h = (f: string) => createHash("sha256").update(fs.readFileSync(path.join(DIR, f))).digest("hex");
  assert.equal(h("codey_king_v1r2.json"), "4dcc0a04d91bf9a7dcd58eb91675bfbd206d19d7ce0fe003036fbdaeb3cc710c");
  assert.equal(h("codey_queen_v1r2.json"), "de655e41484719e287fb47babc302074bfac0056bc3f392f6aa58486497fb9f0");
});
