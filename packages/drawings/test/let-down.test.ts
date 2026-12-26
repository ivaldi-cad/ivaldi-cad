// Step 2.44i: a part let down under the floor counts on the drawing of the platform bed and the two tables as it does in their
// notes, and the platform bed's own notes on its slats and tapped holes give no size that is not there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { viewSheets } from "../src/shopset.ts";

await initKernel();
type Move = [number, number, number];
/** The heights on each sheet, and the first sheet's notes, with one part moved by hand. */
function drawn(template: string, params: object, part: string, move: Move) {
  const { design, parts, notes } = buildDesign({ schema: SCHEMA, customer: "House", job: "Moved", item: "Piece", version: "v1", qty: 1, template, params, overrides: [{ part, move, why: "test" }] });
  const built = solids(parts);
  try {
    const set = viewSheets(design, parts, notes, built, "Shop drawing sets");
    return { up: set.sheets.map((s) => s.dims.filter((d) => d.axis === "v").map((d) => Math.round(d.value * 1e4) / 1e4)), notes: set.notes };
  } finally {
    for (const b of built) b.shape.delete();
  }
}
const has = (lines: string[], words: string) => assert.ok(lines.some((l) => l.includes(words)), `no line has "${words}":\n${lines.join("\n")}`);
const heights = (up: number[], ...want: number[]) => { for (const h of want) assert.ok(up.includes(h), `no height ${h} in ${up}`); };

test("a coffee table's leg let down 4: the drawing and the notes count from its foot", () => {
  const { up, notes } = drawn("table.leg@1", { kind: "coffee" }, "frame.leg.FL", [0, 0, -4]);
  heights(up[0]!, 22, 20.5, 8); // the table, the top's underside, the shelf's top
  heights(up[1]!, 18.5); // the legs, with their caps
  has(notes[0]!, "48 L x 24 W x 22 H overall");
  has(notes[0]!, "Coffee table 48 x 24 x 22: ");
  has(notes[0]!, " frame 5-1/2 off the floor.");
});

test("a conference table's foot plate let down 4: the drawing and the notes count from it", () => {
  const { up, notes } = drawn("table.conference@1", { finish: "black-matte" }, "pedestal.1.foot.left", [0, 0, -4]);
  heights(up[0]!, 34.5, 8.2963); // the table, the archway's ends
  heights(up[1]!, 31); // the pedestal's top
  has(notes[0]!, "117 L");
  has(notes[0]!, " x 34-1/2 H overall");
  has(notes[0]!, ", 34-1/2 high. ");
});

test("a table's top moved up: the height on the drawing is the one in its note", () => {
  heights(drawn("table.leg@1", { kind: "end" }, "top.gusset.left.1", [0, 0, 6]).up[0]!, 26);
});

test("a platform bed's leg let down 4: both boards, the rails and the notes count from its foot", () => {
  const { up, notes } = drawn("bed.platform@1", { size: "king", finish: "black-matte" }, "headboard.leg.L", [0, 0, -4]);
  heights(up[0]!, 48, 26, 10);
  heights(up[1]!, 48, 10, 20, 43);
  heights(up[2]!, 26, 10, 21);
  has(notes[0]!, 'Side rails 2x2 x 80-5/8 [80.6414] at 10-12" (10" clear under the bed)');
  has(notes[1]!, "Headboard: 48 tall");
  has(notes[2]!, "Footboard: 26 tall");
  // The holes are the leg's: they went down with it, and the other leg's did not.
  has(notes[1]!, "4 in each leg, their heights as drawn, ");
  has(notes[2]!, '4 in each leg, 9-1/4" and 12-3/4" off the floor, ');
});

test("the room between the slats: even, as they stand, and none to give where one is on the next", () => {
  const room = (y: number) => drawn("bed.platform@1", { size: "king", finish: "black-matte", slats: 4 }, "slat.3", [0, y, 0]).notes[0]!;
  has(room(0), "Slats evenly spaced: 22-7/8 [22.8805] between two, 25-7/8 [25.8805] from one's edge to the next one's.");
  has(room(2), "Room between the slats, from the head: 22-7/8 [22.8805], 24-7/8 [24.8805], 20-7/8 [20.8805].");
  has(room(24), "Room between the slats as drawn.");
});
