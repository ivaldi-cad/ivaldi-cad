// Step 5.3: row E17 of the error list for the platform bed's view sheets: a moved part takes its sizes along, a part that is gone
// is named, and a bed no scale fits is refused.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bedPlatform } from "@gerarden-cad/core";
import { platformBedSheets } from "../src/platform-bed.ts";
import { design, make, sizesOn, wanted } from "./platform-bed-helpers.ts";

const king = await make(design({ size: "king" }));
after(() => king.built.forEach((b) => b.shape.delete()));

test("E17: a slat moved by hand moves its sizes, and the note then lists every space", async () => {
  const m = await make({ ...design({ size: "king" }), overrides: [{ part: "slat.2", move: [0, 0.5, 0], why: "clear of a bolt" }] });
  assert.deepEqual(m.sheets.map(sizesOn), wanted(m.parts));
  assert.ok(sizesOn(m.sheets[0]!).v.includes(3.0458) && !sizesOn(m.sheets[0]!).v.includes(2.5458), "2.5458 + 0.5 between the first two");
  assert.ok(m.said[0]!.some((n) => n.startsWith("Room between the slats, from the head: 3-1/16 [3.0458], 2-1/16 [2.0458], 2-9/16 [2.5458],")), m.said[0]!.join("\n"));
});

test("E17: with a part gone that a size points at, the part is named and no sheet is made", () => {
  const without = (role: string) => () => {
    const parts = king.parts.filter((p) => p.role !== role);
    return platformBedSheets(king.design, parts, king.notes, king.built.filter((b) => b.part.role !== role));
  };
  const boards = ["headboard", "footboard"].flatMap((b) => [`${b}.leg.L`, `${b}.leg.R`, `${b}.cap`, `${b}.end-cap.L`, `${b}.end-cap.R`, `${b}.rail.bottom`, `${b}.rail.top`]);
  for (const role of [...boards, "headboard.rail.mid", "side-rail.L", "side-rail.R", "side-plate.L.head", "side-plate.L.foot", "ledger.L", "spine", "spine-plate.head", "spine-plate.foot"]) {
    assert.ok(king.parts.some((p) => p.role === role), role);
    assert.throws(without(role), (e: Error) => e.message === `no part with role ${role}`, role);
  }
});

test("a bed too tall for any scale is refused in plain words", async () => {
  const cap = { part: "headboard.cap", move: [0, 0, 400] as [number, number, number], why: "a canopy" };
  await assert.rejects(make({ ...design({ size: "king" }), overrides: [cap] }), { name: "Refusal", message: "The whole bed does not fit a drawing sheet at any standard scale, even 1:64." });
});

test("the tallest bed there is still finds a scale (step 2.44c; refused at 1:48 before)", async () => {
  assert.ok((await make(design({ size: "king", head_h: bedPlatform.maxH() }))).sheets.some((s) => s.scale === "1:64"));
});
