// The console template (case.console@1, turned on by Dave 8 Dec 2026): the case
// builder of chunks 5a, 5b and 5d behind a design file, so the app, the ivaldi
// command and the connector can build one. Drawers are refused in plain words
// until chunk 5c builds them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, caseGoods, consoleCase, SCHEMA, TEMPLATES, type Design } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const design = (params: Record<string, unknown>): Design => ({ schema: SCHEMA, customer: "Client D", job: "Mae Media Console", item: "Console", version: "v3 r7", qty: 1, template: consoleCase.ID, params, overrides: [] });

test("the console is a template: case.console@1 builds Client D's console from a design file, part for part as the case builder does", () => {
  assert.equal(consoleCase.ID, "case.console@1");
  assert.ok(TEMPLATES[consoleCase.ID]);
  const b = buildDesign(design(CLIENT_D));
  const direct = caseGoods.build(CLIENT_D);
  assert.equal(b.parts.length, direct.parts.length);
  assert.deepEqual(b.parts.map((p) => [p.role, p.name]), direct.parts.map((p) => [p.role, p.name]));
  assert.deepEqual(b.notes, direct.notes);
});

test("the console takes drawers in a bay (chunk 5c) and refuses them anywhere else in plain words", () => {
  assert.throws(() => buildDesign(design({ ...CLIENT_D, drawers: 2 })), (e: unknown) => e instanceof Refusal && /^Drawers go in a bay/.test(e.message));
  assert.throws(() => buildDesign(design({ ...CLIENT_D, bays: [CLIENT_D.bays[0], { w: CLIENT_D.bays[1].w, drawers: [7, 7] }, CLIENT_D.bays[2]] })),
    (e: unknown) => e instanceof Refusal && /"drawers" gives the face heights/.test(e.message));
  // Client D's middle bay as three drawers: his 10-3/4 opening takes faces adding up to 10-1/4 (10-3/4 + 3 x 1/2 - 2 rails of 1).
  const drawers = { ...CLIENT_D, bays: [CLIENT_D.bays[0], { w: CLIENT_D.bays[1].w, drawers: { faces: [3.625, 3.625, 3] } }, CLIENT_D.bays[2]] };
  assert.throws(() => buildDesign(design(drawers)), (e: unknown) => e instanceof Refusal && /drawer 3: a 3" face holds a 2-3\/8" panel, too short for its top and bottom straps/.test(e.message));
});

// The customer's notes for the approval set (HANDOFF 4.5b), in the words of the shop's case-good approval sets (Client E's
// coffee bar, 11/15/2026: "Overall 45" W x 17" D x 84" H.", "Soft-close full-extension slides; stainless bar handles.",
// "Walnut plank side panels; open back.", "Steel: hot-rolled, satin clear coat. Wood: black walnut.", then numbered
// confirms). A design's own drawing.customer still wins.
test("the console writes its customer's SPECIFICATIONS and PLEASE CONFIRM from what it builds: Client D's", () => {
  const c = buildDesign(design(CLIENT_D)).customer!;
  assert.deepEqual(c.spec, [
    `Overall 57" W x 20" D x 17-1/4" H.`,
    `1-1/2" black walnut butcher block top, 1" overhang, Jacobean Oak stain.`,
    `2 doors, each a black walnut panel below a steel mesh panel; an 18" open bay between.`,
    `Stainless bar handles.`,
    `Black walnut plank side panels; steel back panel with 3 cord holes.`,
    `Steel: hot-rolled steel, satin clear coat. Wood: black walnut, Jacobean Oak stain.`,
  ]);
  assert.deepEqual(c.confirm, [
    `Overall size (57" W x 20" D x 17-1/4" H shown).`,
    `Bays left to right (12-1/2" door, 18" open, 12-1/2" door shown).`,
    `Open bay width for your equipment (18" clear shown).`,
    `Finish: hot-rolled steel, satin clear coat, or another colour?`,
  ]);
});

test("a drawer console's customer notes: drawers, slides and shelves in the customer's words; nothing only the shop should see", () => {
  const clientE = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
  const c = buildDesign(design(clientE)).customer!;
  assert.ok(c.spec.includes(`3 drawers with vertical 3/4" black walnut plank faces.`), c.spec.join("\n"));
  assert.ok(c.spec.includes(`Soft-close full-extension slides; stainless bar handles.`), c.spec.join("\n"));
  assert.ok(c.spec.includes(`Black walnut plank side panels; open back.`), c.spec.join("\n"));
  const shelved = { ...CLIENT_D, bays: CLIENT_D.bays.map((b: Record<string, unknown>, i: number) => ({ ...b, cord_hole: false, shelves: i === 0 ? [9] : i === 1 ? [7, 11] : [] })) };
  const s = buildDesign(design(shelved)).customer!;
  assert.ok(s.spec.some((x) => /^3 steel shelves\b/.test(x)), s.spec.join("\n"));
  assert.ok(s.confirm.includes(`Shelf heights (bay 1 at 9"; bay 2 at 7", 11" shown).`), s.confirm.join("\n"));
  const shop = [/\bR\d{1,3}\b/, /\bga\b|gauge/i, /\b(45|90)\/(45|90)\b|\bmiter|long point|\bLP\b/i, /\bBlum\b|Permalac/i, /\bhold\b/i, /\$|\bcost|\bmargin|\bprice|\brate\b/i];
  for (const x of [c, s]) for (const line of [...x.spec, ...x.confirm]) for (const re of shop) assert.ok(!re.test(line), `${re}: ${line}`);
  const own = buildDesign({ ...design(CLIENT_D), drawing: { customer: { confirm: ["Cord hole places."] } } }).customer!;
  assert.deepEqual(own.confirm, ["Cord hole places."]);
  assert.equal(own.spec[0], `Overall 57" W x 20" D x 17-1/4" H.`);
});
