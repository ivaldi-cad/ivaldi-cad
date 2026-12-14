// The shop files of a leg table (table.leg@1, DECISIONS 2026-12-11): the laser pack holds its gussets (and a steel shelf), the
// saw list gives the cut on every line (R64), the steel and buy lists carry the plugs and screws, and the STEP and GLB export.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, tableLeg, type Design } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { exportsOf, glb, laserPack, orderLists, sawList } from "@gerarden-cad/shop";

const design = (kind: string, more: Record<string, unknown> = {}): Design => ({
  schema: SCHEMA, customer: "House template", job: "Leg tables", item: `${kind} table`, version: "v1", qty: 1, template: tableLeg.ID, params: { kind, ...more }, overrides: [],
});
const piece = (d: Design, qty?: number) => ({ design: d, parts: buildDesign(d).parts, ...(qty ? { qty } : {}) });

test("laser pack: the shop's gusset file, 10 to a coffee table, 16 to a sofa table, and 4 leg-top end caps, times the qty; a steel shelf has its own file", () => {
  const coffee = laserPack([piece(design("coffee"), 2)]);
  assert.deepEqual(coffee.files.map((f) => f.name), ["End cap 2 x 2 - 0.125in - QTY 8.dxf", "Top gusset rotated slot 3.72 x 1 - 11ga - QTY 20.dxf"]);
  const sofa = laserPack([piece(design("sofa"))]);
  assert.deepEqual(sofa.files.map((f) => f.name), ["End cap 2 x 2 - 0.125in - QTY 4.dxf", "Top gusset rotated slot 3.72 x 1 - 11ga - QTY 16.dxf"]);
  const steel = laserPack([piece(design("coffee", { lower: "steel" }))]);
  assert.equal(steel.files.length, 3);
  assert.ok(steel.files.some((f) => /^Shelf 41\.5 x 17\.875 - 16ga - QTY 1\.dxf$/.test(f.name)), steel.files.map((f) => f.name).join(", "));
});

test("saw list: every line has its cut (R64); the frame 45/45, the legs and rails 90/90; the job sums across tables", () => {
  const s = sawList([piece(design("coffee")), piece(design("end")), piece(design("sofa"))]);
  for (const m of s.members) for (const r of m.rows) assert.match(r.cut, /^(45\/45|90\/90)$/, `${m.member} ${r.lengthText}`);
  const tube21 = s.members.find((m) => m.member === "2x1 tube")!;
  assert.deepEqual(tube21.rows.filter((r) => r.cut === "45/45").map((r) => `${r.qty} @ ${r.lengthText}`), ["2 @ 118", "2 @ 46", "6 @ 22", "2 @ 14"]);
  const tube22 = s.members.find((m) => m.member === "2x2 tube")!;
  assert.deepEqual(tube22.rows.map((r) => `${r.qty} @ ${r.lengthText}`), ["1 @ 114", "4 @ 31-3/8", "4 @ 17-7/8", "4 @ 14-3/8", "2 @ 10"]);
  assert.ok(s.members.some((m) => m.member === "1x1x1/8 angle"));
});

test("buy lists: Brandon's leg plugs and butcher blocks; Kyle and Tone's GRK screws (as the case goods' gussets) and gussets", () => {
  const o = orderLists([piece(design("coffee")), piece(design("end", { legs: "1.5x1.5" }))]);
  const rows = o.brandon.map((r) => `${r.qty} ${r.what}`);
  assert.ok(rows.includes("4 Leg plug, 2x2"), rows.join(" | "));
  assert.ok(rows.includes("4 Leg plug, 1.5x1.5"), rows.join(" | "));
  assert.equal(rows.filter((r) => /Butcher Block/.test(r)).reduce((n, r) => n + Number(r.split(" ")[0]), 0), 3, rows.join(" | "));
  const kt = o.kyleTone.map((r) => `${r.qty} ${r.what}`);
  assert.ok(kt.includes("44 GRK cabinet screw 1-1/4 (T15)"), kt.join(" | ")); // 20 + 20 in the tops, 4 in the coffee table's shelf
  assert.equal(kt.filter((r) => r === "4 1/8 plate laser").length, 2, kt.join(" | ")); // the leg-top end caps, 2x2 and 1.5x1.5
  assert.ok(kt.includes("20 11 ga laser"), kt.join(" | "));
});

test("GLB: one mesh per solid part; STEP: exact solids for each kind", { timeout: 300000 }, async () => {
  for (const kind of ["coffee", "end", "sofa"]) {
    const d = design(kind);
    const { parts } = buildDesign(d);
    const bytes = glb(parts, d.item);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "glTF");
    const json = JSON.parse(new TextDecoder().decode(bytes.slice(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)))) as { meshes: unknown[] };
    assert.equal(json.meshes.length, parts.filter(isSolid).length, kind);
  }
  const e = await exportsOf(design("coffee"));
  const text = new TextDecoder().decode(e.step);
  assert.match(text, /^ISO-10303-21;/);
  assert.ok((text.match(/MANIFOLD_SOLID_BREP/g) ?? []).length >= buildDesign(design("coffee")).parts.filter(isSolid).length, "one solid per part");
});
