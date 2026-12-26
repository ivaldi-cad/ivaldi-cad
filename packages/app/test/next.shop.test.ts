// The files of a shop run by kind, and the parts of a compare's answer (step S4, piece B3): nothing is left out of either.
import { test } from "node:test";
import assert from "node:assert/strict";
import { byKind } from "../src/shop-files.ts";
import { parts } from "../src/what-changed.ts";

const RUN = ["Laser/Shelf 24 x 8 - QTY 2.dxf", "Laser/ProNest_Part_List.csv", "Laser/Job A - Laser DXFs.zip", "Forming/Tray 12 x 7.7846 - 11ga - QTY 1.step", "Job A - Saw Cut List.html", "Job A - Saw Cut List.csv", "Job A - Saw Cut List.pdf",
  "Table v1 - Cut List.csv", "Table v1 - Cut List (QTY 3).csv", "Job A - Steel list (Kyle and Tone).csv", "Job A - Buy list (Brandon).csv", "Exports/Table v1.step", "Exports/Table v1.glb", "Exports/Table v1.stl", "Exports/Table v1.design.json",
  "Drawings/Table v1 - Shop Drawing (QTY 1).pdf", "Drawings/Table v1 - Customer Approval.pdf", "Solids left out.txt", "Something new.xyz"];

test("every file of a run is listed once, in its kind and by a plain name, with either slash; one nobody knows is still there", () => {
  for (const files of [RUN, RUN.map((f) => f.replaceAll("/", "\\"))]) {
    const kinds = byKind(files);
    assert.deepEqual(kinds.map((k) => [k.name, k.files.length]), [["Laser files", 3], ["Saw list and cut lists", 5], ["Steel and buy lists", 2], ["Drawings", 2], ["Forming files", 1], ["3D files", 4], ["Other files", 2]]);
    assert.deepEqual(kinds.flatMap((k) => k.files.map((f) => f.file)).sort(), [...files].sort());
    assert.deepEqual(kinds[0]!.files.map((f) => f.name), ["Shelf 24 x 8 - QTY 2", "The part list for ProNest", "All of the laser files in one"]);
    assert.deepEqual(kinds[4]!.files.map((f) => f.name), ["Tray 12 x 7.7846 - 11ga - QTY 1.step"]);
    assert.equal(kinds.at(-1)!.files.at(-1)!.name, "Something new.xyz");
  }
  assert.deepEqual(byKind([]), []);
});

test("every line of a compare is kept, under its heading", () => {
  assert.deepEqual(parts("A v1 -> v2\n\nWhat it did:\n  Parts: 1 -> 2\n  Weight: 3\n\nCut list:\n  no line changes"), [{ head: "A v1 -> v2", lines: [] }, { head: "What it did:", lines: ["Parts: 1 -> 2", "Weight: 3"] }, { head: "Cut list:", lines: ["no line changes"] }]);
  assert.deepEqual(parts("No difference: a and b say the same thing."), [{ head: "No difference: a and b say the same thing.", lines: [] }]);
});
