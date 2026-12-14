// The cabinet (case.cabinet@1): china cabinets, hutches, towers and display cases on the case builder, behind a design file
// (docs/phase5/client-a-survey.md, step 12). The parts are the case builder's; the customer's notes say what a cabinet is in the
// words of the approval sets: wood shelves as wood, the drawer row's drawers counted, open shelves above a stacked case's doors,
// a hutch that stands on its base, a case that hangs, and the cord holes and slots in the back. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cabinet, caseGoods, CATALOGUE, SCHEMA, shownName, TEMPLATES } from "../src/index.ts";
import { CLIENT_A } from "./client-a-cabinets.ts";

const params = (k: keyof typeof CLIENT_A) => structuredClone(CLIENT_A[k]) as Record<string, unknown>;

test("the cabinet is a template of its own, shown as the website sells it, and builds the case builder's parts", () => {
  assert.equal(cabinet.ID, "case.cabinet@1");
  assert.ok(TEMPLATES[cabinet.ID]);
  assert.equal(shownName(cabinet.ID, params("hutch")), "Curio Cabinet, Hutch or Display Case");
  assert.ok(CATALOGUE[cabinet.ID]!.listings.includes("Modern curio cabinet, Industrial hutch, display case"));
  for (const k of ["base", "hutch", "tower", "display"] as const) {
    const d = buildDesign({ schema: SCHEMA, customer: "Client A", job: "Client A cabinets", item: k, version: "v1", qty: 1, template: cabinet.ID, params: params(k), overrides: [] });
    assert.deepEqual(d.parts, caseGoods.build(params(k)).parts, k);
  }
});

test("the base's notes count the drawer row's drawers with the stack's", () => {
  const { spec, confirm } = cabinet.customer(params("base"));
  assert.ok(spec.includes("4 drawers with vertical 3/4\" Ebony-stained red oak plank faces: 2 across the top, 2 in the middle bay."), spec.join("\n"));
  assert.ok(spec.includes("2 steel shelves."));
  assert.ok(confirm.includes("Bays left to right (14\" door, 14\" door, 22\" 2 drawers, 14\" door, 14\" door shown), under a row of 2 drawers."), confirm.join("\n"));
});

test("the hutch's notes say it stands on the base, with glass doors", () => {
  const { spec } = cabinet.customer(params("hutch"));
  assert.ok(spec.includes("4 doors, each a glass panel."));
  assert.ok(spec.includes("Stands on its base on four steel legs, pinned at the back and bolted at the front."), spec.join("\n"));
});

test("the tower's notes say its shelves are wood, the open shelves above its doors, and the cord holes and slot in its back", () => {
  const { spec, confirm } = cabinet.customer(params("tower"));
  assert.ok(spec.includes("1 Ebony-stained red oak shelf behind the doors; 4 open Ebony-stained red oak shelves above them."), spec.join("\n"));
  assert.ok(!spec.some((l) => /steel shel/.test(l)), spec.join("\n"));
  assert.ok(spec.includes("Ebony-stained red oak plank side panels; steel back panel with 7 cord holes and a 15\" x 5\" cable slot."), spec.join("\n"));
  assert.ok(confirm.includes("Shelf heights (17-1/4\" behind the doors; 31-3/4\", 43-1/2\", 69-1/2\", 82\" open above shown)."), confirm.join("\n"));
  assert.ok(confirm.includes("Cord holes and the cable slot where your equipment needs them (shown)?"), confirm.join("\n"));
});

test("the display's notes say it hangs on the wall and its shelves are wood", () => {
  const { spec } = cabinet.customer(params("display"));
  assert.ok(spec.includes("Hangs on the wall."), spec.join("\n"));
  assert.ok(spec.includes("2 Ebony-stained red oak shelves."), spec.join("\n"));
});

test("a console's notes are unchanged by the cabinet's words (steel shelves, no hutch, no hanging)", () => {
  const clientD = { W: 72, D: 20, H: 30, back: "closed", side_panels: "wood", dividers: false, bays: [{ w: 18, door: { hinge: "L" } }, { w: 22 }, { w: 18, door: { hinge: "R" } }], shelves: [14] };
  const { spec } = cabinet.customer(clientD);
  assert.ok(spec.includes("1 steel shelf."), spec.join("\n"));
  assert.ok(!spec.some((l) => /Hangs|Stands on its base|open .* shel/.test(l)), spec.join("\n"));
});
