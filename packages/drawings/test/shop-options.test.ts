// Step 2.44a. Exercise the options that open or close a gap, including the notes beside the views.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, EPS, SCHEMA } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { CLIENT_B_BASE, CLIENT_B_ISLAND, CLIENT_B_UPPER } from "../../core/test/client-b-kitchen.ts";
import { dimText, type Dim } from "../src/dims.ts";
import { viewSheets } from "../src/shopset.ts";
import { plateSheet } from "../src/plates.ts";

await initKernel();

test("only a real size whose nearest sixteenth is zero prints as a decimal alone", () => {
  assert.deepEqual(dimText(0), { whole: "0" });
  assert.deepEqual(dimText(EPS), { whole: "0" });
  assert.deepEqual(dimText(0.01), { whole: "0.0100" });
  assert.deepEqual(dimText(0.04), { whole: "", num: "1", den: "16", exact: "[0.04]" });
  assert.deepEqual(dimText(1 / 16), { whole: "", num: "1", den: "16" });
});

function noZero(dims: Dim[], page: number) {
  assert.ok(dims.length);
  for (const d of dims) {
    assert.ok(d.value > EPS && Number.isFinite(d.value), `sheet ${page}: ${d.axis} measures ${d.value} in`);
    assert.notEqual(dimText(d.value).whole, "0", `sheet ${page}: ${d.value} in prints as zero`);
  }
}

const header = { schema: SCHEMA, customer: "House", job: "Options", version: "v1", qty: 1, overrides: [] };
type Gap = { axis: "h" | "v"; inches: number; note: string };
function check(template: string, item: string, params: Record<string, unknown>, gap?: Gap) {
  test(`${template} ${item}: no zero on any sheet`, () => {
    const { design, parts, notes } = buildDesign({ ...header, item, template, params });
    const built = solids(parts);
    try {
      const { sheets, notes: said } = viewSheets(design, parts, notes, built, "Shop drawing sets");
      const front = sheets[0]!.dims;
      // The only dimensions below a sixteenth are the named clearances on sheet 2.
      const small = sheets.flatMap((s, i) => s.dims.filter(d => d.value < 1 / 16).map(d => [i + 2, d.axis, dimText(d.value)]));
      assert.deepEqual(small, gap ? [[2, gap.axis, { whole: gap.inches.toFixed(4) }]] : []);
      if (gap) assert.ok(said[0]!.some(n => n.includes(`${gap.inches.toFixed(4)} ${gap.note}`)), said[0]!.join("\n"));
      sheets.forEach((s, i) => noZero(s.dims, i + 2));
      assert.doesNotMatch(said.flat().join("\n"), /\b0 (?:off the floor|\[0\.)/);
      if (params.lower === "stretcher") {
        const height = Number(params.stretcher_z ?? 6);
        const vertical = front.filter(d => d.axis === "v").map(d => d.value);
        assert.equal(vertical.length, height > EPS ? 3 : 2);
        if (height > EPS) assert.ok(Math.abs(vertical.at(-1)! - height) < EPS);
      }
    } finally {
      for (const b of built) b.shape.delete();
    }
  });
}

for (const kind of ["coffee", "end", "sofa"]) {
  for (const p of [{ lower: "none" }, { lower: "shelf", low_z: 0 }, { lower: "steel", low_z: 1 / 16 }, { lower: "stretcher" }, { lower: "stretcher", stretcher_z: 0 }]) {
    check("table.leg@1", `${kind} ${p.lower}${p.stretcher_z === 0 ? " on floor" : ""}`, { kind, ...p });
  }
}
check("table.leg@1", "spine touching", { kind: "coffee", lower: "stretcher", stretcher_z: EPS / 2 });
check("table.leg@1", "spine just clear", { kind: "coffee", lower: "stretcher", stretcher_z: 0.01 }, { axis: "v", inches: 0.01, note: "off the floor" });

for (const [size, width, pickets] of [["queen", 62.5, 58], ["king", 80, 75], ["cal-king", 76, 71]] as const) {
  const bed = { size, finish: "black-matte", rail_z: 1.75 };
  // Two 2 in posts and 1 in pickets. The California king's 3 in slats span 84.6414 in.
  check("bed.picket@1", `${size} ${pickets} pickets`, { ...bed, pickets },
    { axis: "h", inches: (width - 4 - pickets) / (pickets + 1), note: "clear between" });
  const slats = size === "cal-king" ? 28 : 26;
  check("bed.platform@1", `${size} ${slats} slats`, { ...bed, slats, head_mid_z: 3.75 },
    slats === 28 ? { axis: "v", inches: (84.6414 - 3 * slats) / (slats - 1), note: "between two" } : undefined);
}

const base = { W: 30, D: 18, H: 26, back: "closed", bays: [{ w: 20 }] };
for (const no_toe of [false, true]) {
  for (const back of ["open", "closed", "framed"]) for (const shelves of [[], [12]]) {
    check("case.console@1", `${back} toe ${!no_toe} shelves ${shelves.length}`, { ...base, back, no_toe, shelves });
  }
  for (const left of [false, true]) for (const right of [false, true]) {
    // With both appliances on the floor the frame needs a middle bay to carry its rails (step 2.42).
    const middle = left && right ? [{ w: 20 }] : [];
    const W = 62 - (left ? 2 : 0) - (right ? 2 : 0) + 22 * middle.length;
    const bays = [{ w: 25, appliance: { kind: "fridge", on_floor: left } }, ...middle, { w: 25, appliance: { kind: "freezer", on_floor: right } }];
    const gussets = left !== right ? { gusset_x: [12, left ? 31.875 : 28.125, 48] } : {};
    check("case.bar@1", `floor left ${left} right ${right} toe ${!no_toe}`, { W, D: 26, H: 42, back: "closed", dividers: true, bays, no_toe, ...gussets });
  }
}
check("case.console@1", "hanging", { ...base, hang: true });
check("case.console@1", "standing", { ...base, standing: true });
check("case.console@1", "upper", CLIENT_B_UPPER);
check("case.console@1", "casters", CLIENT_B_ISLAND);
check("case.bar@1", "enclosure", CLIENT_B_BASE);
for (const size of ["8ft", "10ft", "12ft"]) {
  check("table.conference@1", size, { size, finish: "black-matte", sub_w: 20, plate_holes: size === "10ft" ? "round" : "slots" });
}

test("a plate with corners on the axes has no zero on its sheet", () => {
  const sheet = plateSheet([{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 4, h: 3,
    shape: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 2, y: 3 }, { x: 0, y: 3 }] }]);
  noZero(sheet.dims, 3);
});
