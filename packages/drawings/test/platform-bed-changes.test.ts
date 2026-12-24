// Step 5.3: row E16 of the error list for the platform bed's view sheets: a changed setting reaches every sheet that shows it.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bedPlatform } from "@gerarden-cad/core";
import { design, make, sizesOn, type Made } from "./platform-bed-helpers.ts";

const king = await make(design({ size: "king" }));
after(() => king.built.forEach((b) => b.shape.delete()));

const words = (m: Made) => m.said.map((n) => n.join(" "));
test("E16: a changed size reaches every sheet that shows it, and leaves the others alone", async () => {
  // What changes on the king, and on which sheets (2 whole bed, 3 headboard, 4 footboard, 5 rails, 6 plates): old and new, by hand.
  const cases: [Record<string, unknown>, Record<number, [number[], number[]]>][] = [
    [{ head_h: 46 }, { 2: [[44], [46]], 3: [[44, 39, 21], [46, 41, 23]] }],
    [{ foot_h: 24.5 }, { 2: [[22], [24.5]], 4: [[22, 17, 9], [24.5, 19.5, 11.5]] }],
    [{ rail_z: 7.25 }, { 2: [[6], [7.25]], 3: [[6], [7.25]], 4: [[6, 9], [7.25, 7.75]] }],
    [{ head_mid_z: 18 }, { 3: [[16, 21], [18, 19]] }],
    [{ slats: 11 }, { 2: [[2.5458, 5.5458], [4.7641, 7.7641]] }],
    [{ size: "queen" }, { 2: [[80, 36, 36, 74], [62.5, 27.25, 27.25, 56.5]], 3: [[80, 36, 36, 78], [62.5, 27.25, 27.25, 60.5]], 4: [[80, 36, 36, 78], [62.5, 27.25, 27.25, 60.5]] }],
    [{ size: "cal-king" }, { 2: [[80, 85, 36, 36, 74, 81, 2.5458, 5.5458], [76, 89, 34, 34, 70, 85, 2.8315, 5.8315]], 3: [[80, 36, 36, 78], [76, 34, 34, 74]], 4: [[80, 36, 36, 78], [76, 34, 34, 74]], 5: [[81, 81, 80.6414, 80.6414], [85, 85, 84.6414, 84.6414]] }],
  ];
  const flat = (s: Made["sheets"][number]) => { const { h, v } = sizesOn(s); return [...h, ...v]; };
  const less = (a: number[], b: number[]) => { const left = [...b]; return a.filter((x) => { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); return i < 0; }).sort((p, q) => p - q); };
  await Promise.all(cases.map(async ([change, on]) => {
    const m = await make(design({ size: "king", ...change })), what = JSON.stringify(change);
    m.sheets.forEach((s, i) => {
      const [old, now] = on[i + 2] ?? [[], []], was = flat(king.sheets[i]!), is = flat(s);
      assert.deepEqual([less(was, is), less(is, was)], [less(old, now), less(now, old)], `${what}, sheet ${i + 2}: old sizes gone, new sizes there`);
    });
    for (const b of m.built) b.shape.delete();
  }));
});

test("E16: a changed finish, panel pattern or wood reaches the notes that name it, with the old one gone", async () => {
  for (const [change, old, now, on] of [
    [{ finish: "gold-satin" }, "black-matte", "gold-satin", [2, 6]], [{ grain: "diagonal" }, "chevron", "diagonal", [2]], [{ panel_wood: bedPlatform.PANEL_WOODS.find((w) => !/walnut/.test(w))! }, "walnut", "", [2]],
  ] as const) {
    const m = await make(design({ size: "king", ...change }));
    for (const n of on) assert.ok(words(king)[n - 2]!.toLowerCase().includes(old), `sheet ${n} said ${old}`);
    words(m).forEach((t, i) => assert.ok(!t.toLowerCase().includes(old), `sheet ${i + 2} still says ${old}: ${t}`));
    for (const n of on) assert.ok(words(m)[n - 2]!.toLowerCase().includes(now) && words(m)[n - 2] !== words(king)[n - 2], `sheet ${n} says ${now}`);
  }
});
