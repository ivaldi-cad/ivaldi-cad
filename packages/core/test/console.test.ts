// The console template (case.console@1, turned on by Dave 8 Dec 2026): the case
// builder of chunks 5a, 5b and 5d behind a design file, so the app, the ivaldi
// command and the connector can build one. Drawers are refused in plain words
// until chunk 5c builds them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bar, buildDesign, cabinet, caseGoods, consoleCase, fraction, SCHEMA, TEMPLATES, templateKind, worldBox, type Design } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/consoles/console.case.json"), "utf8")).params;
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

// Step 2.44e. The drawing gives the overall size of all the parts, the height off the floor (view-sizes.test.ts in drawings);
// the customer reads the same size beside it. A conference table's border is in its lines and not built yet (step 5.4).
const { designs } = await import("../../server/src/server.ts"), { listenerFolders } = await import("../../server/src/journal.ts");
const supplied = listenerFolders.run({ data: import.meta.dirname, backup: undefined }, designs).map((d) => d.design as Design).filter((d) => templateKind(d.template) === "case");
const VANITY = supplied.find((d) => d.params.wall_unit)!.params as Record<string, unknown> & { wall_unit: { bays: object[] } };
const HUTCH = { W: 45, D: 24, H: 36, back: "closed", bays: [{ w: 35 }], hutch: { d: 8, h: 72, shelves: [50, 60] } };
const wall = (unit: object) => ({ ...VANITY, wall_unit: { ...VANITY.wall_unit, ...unit } });
const HUNG = { W: 45, D: 24, H: 36, back: "closed", hang: true, bays: [{ w: 35 }] };
/** The design's customer lines, once its overall size is held against its finished parts in both places the customer reads it. */
const sizedLines = (d: Design) => {
  const { parts, customer } = buildDesign(d), bs = parts.flatMap((p) => (p.shape === "item" ? [] : [worldBox(p)]));
  const from = (k: number) => Math.min(...bs.map((b) => b[k]!)), to = (k: number) => Math.max(...bs.map((b) => b[k]!));
  const size = `${fraction(to(1) - from(0))}" W x ${fraction(to(3) - from(2))}" D x ${fraction(to(5))}" H`, who = `${d.template} ${d.item}`;
  assert.equal(customer!.spec[0], `Overall ${size}.`, who);
  assert.equal(customer!.confirm[0], `Overall size (${size} shown).`, who);
  return customer!.spec;
};

test("the customer's lines give the overall size of the whole piece, as the drawing beside them does", () => {
  assert.ok(supplied.length >= 6, "the supplied cases");
  for (const d of [...supplied, ...[HUTCH, wall({}), wall({ crown: "none" }), wall({ d: 10.3, h: 96.4, mid: 80.7 })].map(design)]) sizedLines(d);
});

test("a part moved by hand, or drawn on, changes the size the customer signs", () => {
  const moved = (params: Record<string, unknown>, part: string, move: [number, number, number]) => sizedLines({ ...design(params), overrides: [{ part, move, why: "test" }] });
  assert.equal(moved(VANITY, "wall.crown.cap", [2, 0, 0])[0], `Overall 79-1/2" W x 36" D x 107-3/4" H.`);
  assert.equal(moved(CLIENT_D, "top.slab", [0, 0, 1])[0], `Overall 57" W x 20" D x 18-1/4" H.`);
  assert.match(moved(HUTCH, "hutch.top", [0, 0, 3])[1]!, /^On the 45" W x 24" D x 36" H case, an open hutch 43" W x 8" D, its top 75" above the floor/);
  const shelf = { kind: "plate", name: "Side shelf", stock: "sheet 11ga", plane: "top", at: [57, 0, 10], w: 6, h: 12 };
  assert.equal(sizedLines({ ...design(CLIENT_D), drawn: [shelf] } as unknown as Design)[0], `Overall 63" W x 20" D x 17-1/4" H.`);
});

test("a bar and a cabinet with a wall unit or a hutch read as the console does (step 2.44f)", () => {
  for (const params of [HUTCH, wall({})]) {
    const lines = sizedLines(design(params));
    for (const template of [bar.ID, cabinet.ID]) assert.deepEqual(sizedLines({ ...design(params), template }), lines, template);
  }
  // A bar's fridge is still told right after the top, with the hutch's line above both.
  const fridge = sizedLines({ ...design({ W: 55, D: 24, H: 42, back: "closed", dividers: true, bays: [{ w: 25, appliance: { kind: "fridge" } }, { w: 18 }], hutch: HUTCH.hutch }), template: bar.ID });
  assert.match(fridge[1]!, /^On the 55" W x 24" D x 42" H case, an open hutch /);
  assert.match(fridge[2]!, / top, straight edges eased /);
  assert.match(fridge[3]!, /^Fridge bay, holding /);
});

test("a case that hangs gives its depth with its mounting plates, with a hutch and without, as its drawing does", () => {
  for (const template of [consoleCase.ID, bar.ID, cabinet.ID]) {
    assert.equal(sizedLines({ ...design(HUNG), template })[0], `Overall 45" W x 24-1/8" D x 36" H.`);
    const both = sizedLines({ ...design({ ...HUNG, hutch: HUTCH.hutch }), template });
    assert.equal(both[0], `Overall 45" W x 24-1/8" D x 72" H.`);
    assert.match(both[1]!, /^On the 45" W x 24-1\/8" D x 36" H case, an open hutch 43" W x 8" D, /);
  }
});

test("the customer reads that a wall unit or a hutch is there: its size, doors and shelves", () => {
  const line = (params: Record<string, unknown>) => buildDesign(design(params)).customer!.spec[1];
  const bay = (w: number, more: object = {}) => ({ w, ...more }), door = { door: { hinge: "L" } };
  assert.equal(line(VANITY), `Behind the 77" W x 24" D x 36" H case, a wall unit 75" W x 12" D x 104" H with a black walnut crown: 2 mirror doors, 6 steel shelves behind them, 2 black walnut butcher block shelves in the open bay.`);
  assert.equal(line(wall({ crown: "none", bays: [bay(26, { ...door, shelves: [60] }), bay(11), bay(26)] })), `Behind the 77" W x 24" D x 36" H case, a wall unit 75" W x 12" D x 104" H: 1 mirror door, 1 steel shelf behind it, 2 open bays.`);
  // Not every door or open bay has a shelf: the line says how many do.
  const holds = (...bays: object[]) => line(wall({ crown: "none", bays }))!.split(" H: ")[1];
  assert.equal(holds(bay(26, { wood_shelves: [60] }), bay(11), bay(26, { ...door, shelves: [60] })), "1 mirror door, 1 steel shelf behind it, 1 black walnut butcher block shelf in 1 of the 2 open bays.");
  assert.equal(holds(bay(26, { wood_shelves: [60] }), bay(11, { wood_shelves: [50, 60] }), bay(26, door)), "1 mirror door, 3 black walnut butcher block shelves in the 2 open bays.");
  assert.equal(holds(bay(23, { ...door, shelves: [50, 60] }), bay(17, door), bay(23, door)), "3 mirror doors, 2 steel shelves behind 1 of them.");
  assert.equal(holds(bay(23, { ...door, shelves: [60] }), bay(17, door), bay(23, { ...door, shelves: [60] })), "3 mirror doors, 2 steel shelves behind 2 of them.");
  assert.equal(line(HUTCH), `On the 45" W x 24" D x 36" H case, an open hutch 43" W x 8" D, its top 72" above the floor: 2 solid black walnut shelves.`);
  assert.equal(line({ ...HUTCH, hutch: { d: 8, h: 72, shelves: [] } }), `On the 45" W x 24" D x 36" H case, an open hutch 43" W x 8" D, its top 72" above the floor.`);
  // The doors of a wall unit have handles too, over a case that has none.
  const open = { ...wall({}), bays: [{ w: 67 }], dividers: false };
  assert.ok(buildDesign(design(open)).customer!.spec.includes("Stainless bar handles."));
});

test("the shop's note gives the wall unit the width of its posts, not the case's (step 2.44f)", () => {
  const note = (params: Record<string, unknown>) => buildDesign(design(params)).notes.find((n) => n.startsWith("Wall unit: "))!;
  assert.match(note(VANITY), /^Wall unit: 75 x 12, posts floor to 104, /);
});
