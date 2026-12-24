// Step 2.44. Only the views and the drawn plates carry dimension lines in a shop set.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, platesOf, SCHEMA, type Design } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { designs } from "../../server/src/server.ts";
import { listenerFolders } from "../../server/src/journal.ts";
import { SCRATCH_TEMPLATE, SET_TEMPLATES, viewSheets } from "../src/shopset.ts";
import { plateGroups, plateSheet } from "../src/plates.ts";

// Read the designs supplied with the program, without looking in anyone's saved jobs.
const samples = listenerFolders.run({ data: import.meta.dirname, backup: undefined }, designs).map(d => d.design as Design);
const odd: Record<string, object> = {
  "bed.picket@1": { head_h: 51.4375, foot_h: 24.3125 },
  "bed.platform@1": { head_h: 51.4375, foot_h: 19.3125, rail_z: 7.5625, head_mid_z: 20.1875 },
  "case.console@1": { D: 24.3125 },
  "case.bar@1": { D: 30.3125 },
  "table.conference@1": { top_l: 121.3125, top_w: 42.4375 },
  "table.leg@1": { L: 49.3125 },
};

test("each template with a shop layout has a supplied design and an odd size", () => {
  assert.deepEqual(new Set(samples.map(d => d.template)), new Set(SET_TEMPLATES));
  assert.deepEqual(new Set(Object.keys(odd)), new Set(SET_TEMPLATES));
});

// The supplied bar has no end stiles. Here the appliances stand on the bar, with a stile at each end.
const header = { schema: SCHEMA, customer: "House", job: "Sheets", version: "v1", qty: 1, overrides: [] };
const bar = (w: number) => ({
  ...header, item: `Bar with ${w} in opening`, template: "case.bar@1",
  params: { W: 12 + w + 25, D: 26, H: 42, back: "closed", dividers: true, bays: [{ w, appliance: { kind: "fridge" } }, { w: 25, appliance: { kind: "freezer" } }] },
});
const scratch = {
  ...header, item: "Plate", template: SCRATCH_TEMPLATE, params: {},
  drawn: [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 4.3125, h: 4, toward: true, holes: [{ x: 1, y: 2, d: 0.375 }] }],
};
const resized = samples.map(d => ({ ...d, item: d.item + " resized", params: { ...d.params, ...odd[d.template] } }));

await initKernel();
for (const d of [bar(25), bar(25.3125), ...samples, ...resized, scratch]) {
  test(`${d.template} ${d.item}: every shop dimension measures at least 1/16 in`, () => {
    const { design, parts, notes } = buildDesign(d);
    const built = solids(parts);
    try {
      const sheets = design.template === SCRATCH_TEMPLATE ? [] : viewSheets(design, parts, notes, built, "Shop drawing sets").sheets;
      const plates = plateGroups(platesOf(design.drawn)).map(plateSheet);
      assert.ok(sheets.length + plates.length > 0);
      if (design.template === "case.bar@1") {
        // The two appliance bays are the outermost openings, with or without end stiles.
        const widths = sheets[0]!.dims.filter(z => z.axis === "h").map(z => z.value);
        const bays = design.params.bays as { w: number }[];
        assert.equal(widths.length, 1 + bays.length); // top and one width per bay
        assert.deepEqual([widths[1], widths.at(-1)], [bays[0]!.w, bays.at(-1)!.w]);
      }
      for (const [i, sheet] of [...sheets, ...plates].entries()) {
        const page = 2 + i + Number(i >= sheets.length); // cut list between views and plates
        assert.deepEqual(sheet.dims.filter(z => !(z.value >= 1 / 16)), [], `sheet ${page}`);
      }
    } finally {
      for (const b of built) b.shape.delete();
    }
  });
}

for (const no_toe of [false, true]) {
  test(`console front and side ${no_toe ? "without" : "with"} toe space only mark a real gap below the rail`, () => {
    const params = { W: 30, D: 18, H: 26, back: "closed", bays: [{ w: 20 }], no_toe };
    const { design, parts, notes } = buildDesign({ ...header, item: "Console", template: "case.console@1", params });
    const built = solids(parts);
    try {
      const { sheets } = viewSheets(design, parts, notes, built, "Shop drawing sets");
      const toe = no_toe ? [] : [2];
      // Lowering the rail also gives the backer another 2 in of height.
      assert.deepEqual(sheets.map(s => s.dims.map(z => z.value)), [
        [30, 26, 24.5, 28, ...toe, 20],
        [18, 1.5, 16, ...toe, no_toe ? 23 : 21, 21.5],
      ]);
    } finally {
      for (const b of built) b.shape.delete();
    }
  });
}
