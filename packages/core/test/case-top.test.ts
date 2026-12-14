// The standard case-goods top (DECISIONS 2026-12-08, Dave, five rows): "A solid wood slab is the
// standard top, not butcher block"; 1-1/2 thick, "so heights, gussets and screws stay as they are";
// edges "Straight, eased 1/8"; butcher block "Kept as a per-job option (Client D's r7 is one)";
// the slab's wood "Matches the panel wood, as R17 pairs them today (walnut panels, walnut slab)".
// The slab is the stock "walnut slab 1.5". Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bar, buildDesign, caseGoods, consoleCase, cutList, Refusal, SCHEMA, stock, type Design, type Part } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params as Record<string, unknown>;
/** Client D's console with no top named: the standard top. */
const { top_wood: _his, ...STANDARD } = CLIENT_D;
const top = (ps: Part[]) => ps.find((p) => p.role === "top.slab")!;

test("left out, the top is a solid slab in the panel wood, 1-1/2 thick: walnut panels get a Black Walnut Slab", () => {
  const c = caseGoods.carcass({ W: 60, D: 18, H: 30 });
  const t = top(c.parts);
  assert.equal(t.name, "Black Walnut Slab Top 60x18x1.5");
  assert.equal(t.stock, "walnut slab 1.5");
  assert.ok(t.shape === "panel" && t.grain === "lengthwise" && t.w === 60 && t.h === 18);
  assert.equal(t.orderedBy, "Brandon");
  assert.equal(t.process, "wood shop");
  assert.match(t.where, /solid slab/);
  assert.match(t.where, /straight edges eased 1\/8/);
  const s = stock("walnut slab 1.5");
  assert.ok(s.kind === "wood" && s.t === 1.5 && s.species === "black walnut" && s.label === "Black Walnut Slab");
  assert.match(c.notes[1]!, /^Top: Black Walnut Slab 1-1\/2, 60 x 18, 1" overhang all round, straight edges eased 1\/8, grain along the length; /);
});

test("butcher block by name: Client D's r7 names it, so his top is the one his golden has", () => {
  assert.equal(CLIENT_D.top_wood, "walnut butcher block 1.5");
  const t = top(caseGoods.build(CLIENT_D).parts);
  assert.equal(t.name, "Black Walnut Butcher Block Top 57x20x1.5 (Jacobean Oak stain)");
  assert.equal(t.stock, "walnut butcher block 1.5");
  assert.equal(t.process, "bought panel");
  assert.match(t.where, /butcher block/);
});

test("the slab changes the top and nothing else: same heights, gussets and screws as the butcher block (1-1/2 both)", () => {
  const slab = caseGoods.build(STANDARD).parts, block = caseGoods.build(CLIENT_D).parts;
  const rest = (ps: Part[]) => ps.filter((p) => p.role !== "top.slab").map((p) => JSON.stringify({ ...p, id: "" }));
  assert.deepEqual(rest(slab), rest(block));
  const box = (p: Part) => p.shape === "panel" ? [p.place.o, p.w, p.h] : [];
  assert.deepEqual(box(top(slab)), box(top(block)));
});

// The woods beside walnut and their tops (DECISIONS 2026-12-10 and 2026-12-11) are pinned in woods.test.ts.
test("R17 pairs the top with the panel wood: walnut panels take the walnut slab (standard) or walnut butcher block, nothing else", () => {
  assert.deepEqual(caseGoods.TOP_WOODS.filter((t) => t.startsWith("walnut")), ["walnut slab 1.5", "walnut butcher block 1.5"]);
  assert.throws(() => caseGoods.carcass({ W: 60, D: 18, H: 30, top_wood: "oak" }),
    (e: Error) => e instanceof Refusal && e.message === "Pick a top: walnut slab 1.5 (the standard, a solid slab) or walnut butcher block 1.5 (a per-job option).");
});

test("the cut list's wood line names the slab and its size", () => {
  const wood = cutList(caseGoods.carcass({ W: 60, D: 18, H: 30 }).parts).wood;
  assert.deepEqual(wood.map((l) => [l.qty, l.part, l.sizeText]), [[1, "Black Walnut Slab panel, lengthwise", "60 x 18 x 1-1/2"]]);
});

test("the approval set's words: a slab top says so and its eased edges; Client D's still reads butcher block", () => {
  assert.equal(consoleCase.customer(STANDARD).spec[1], `1-1/2" solid black walnut slab top, straight edges eased 1/8, 1" overhang, Jacobean Oak stain.`);
  assert.equal(consoleCase.customer(CLIENT_D).spec[1], `1-1/2" black walnut butcher block top, 1" overhang, Jacobean Oak stain.`);
});

test("the console and bar templates take the same top setting: the slab left out, butcher block by name", () => {
  const d = (template: string, params: Record<string, unknown>) => ({ schema: SCHEMA, customer: "Test", job: "Top", item: "Top", version: "v1", qty: 1, template, params, overrides: [] }) as Design;
  assert.equal(top(buildDesign(d("case.console@1", STANDARD)).parts).stock, "walnut slab 1.5");
  assert.equal(top(buildDesign(d("case.console@1", CLIENT_D)).parts).stock, "walnut butcher block 1.5");
  const BAR = { W: 88, D: 30, H: 41.5, side_panels: "wood", back: "closed", dividers: true,
    bays: [{ w: 25, appliance: { kind: "fridge" } }, { w: 25, door: { hinge: "L" } }, { w: 24, door: { hinge: "R" } }] };
  assert.equal(top(bar.build(BAR).parts).name, "Black Walnut Slab Top 88x30x1.5");
  assert.equal(top(bar.build({ ...BAR, top_wood: "walnut butcher block 1.5" }).parts).name, "Black Walnut Butcher Block Top 88x30x1.5");
  assert.match(bar.customer(BAR).spec.join("\n"), /solid black walnut slab top/);
});
