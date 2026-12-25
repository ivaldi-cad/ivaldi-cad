// Step 2.48: a size in a template's notes that is no sixteenth has its exact size beside it, as the cut list has it. Each template
// is built twice with the same options, at whole sizes and at sizes that are no sixteenths. What the notes say differently is a
// size of the piece, so the parts must have it. A size rounded without a word is in no part, or fits two faces that stood as far
// apart before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cutList, parseInches, SCHEMA, wallPanel, worldBox, type Part } from "../src/index.ts";
import { CLIENT_A } from "./client-a-cabinets.ts";
import { CLIENT_B_BASE, CLIENT_B_ISLAND } from "./client-b-kitchen.ts";

const build = (template: string, params: object) => template === wallPanel.ID ? wallPanel.build({ ...params }) : buildDesign({ schema: SCHEMA, customer: "House", job: "Notes", item: "Sizes", version: "v1", qty: 1, template, params, overrides: [] });
/** The numbers of a note, each as exact as it says: "40-3/8 [40.37]" is 40.37 and a bare "40-3/8" is 40.375. An order's two decimals are not one. */
const sizes = (note: string) => [...note.replaceAll(/ \(ordered as [\d.]+\)/g, "").matchAll(/(\d+-\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?: \[(\d+(?:\.\d+)?)\])?/g)].map((m) => ({ text: m[0], value: m[2] ? Number(m[2]) : parseInches(m[1]!) }));

/** True for a size typed in the settings, and for a distance along one axis between two faces of the parts, or a face and the middle of a part. */
function measured(params: object, parts: Part[]): (x: number) => boolean {
  const boxes = parts.flatMap((p) => p.shape === "item" ? (p.bodies ?? []).map((b) => b.box) : [worldBox(p)]);
  const all = new Set([...JSON.stringify(params).matchAll(/[\d.]+/g)].map((m) => Math.round(Number(m[0]) * 1e4)));
  for (const i of [0, 2, 4]) {
    const faces = [...new Set([0, ...boxes.flatMap((b) => [b[i]!, b[i + 1]!])])], mids = [...new Set(boxes.map((b) => (b[i]! + b[i + 1]!) / 2))];
    for (const a of faces) for (const b of [...faces, ...mids]) all.add(Math.round(Math.abs(a - b) * 1e4));
  }
  return (x) => [-1, 0, 1].some((d) => all.has(Math.round(x * 1e4) + d));
}

const bed = { finish: "gold-satin", pickets: 17, slats: 14 }, table = { finish: "raw-permalac" };
/** The case with each bay `d` wider, `more` changed, and what `bay` gives changed in the bays that have it. */
const wider = (c: { W: number; bays: readonly { w: number }[] }, d: number, more: object, bay: object = {}) =>
  ({ ...c, W: c.W + d * c.bays.length, bays: c.bays.map((b) => ({ ...b, w: b.w + d, ...Object.fromEntries(Object.entries(bay).filter(([k]) => k in b)) })), ...more });
const lights = { driver: { x: 8, y: 8, z: 1 }, switch: { x: 6, y: 6, z: 1 } };
const HUTCHED = { W: 48, D: 16, H: 30, back: "closed", bays: [{ w: 38 }] };
const WALL = (w: number, mid: number, up: number) => ({ d: 12 + up, h: 104 + up, mid: 90 + up, bays: [{ w, door: { hinge: "L" }, shelves: [51 + up, 64 + up] }, { w: mid, wood_shelves: [55.5 + up] }, { w, door: { hinge: "R" }, shelves: [51 + up] }] });
const sink = { w: 21, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 } };
const VANITY = { W: 77, D: 24, H: 36, back: "open", dividers: true, side_panels: "wood", bays: [{ w: 23, door: { hinge: "L" }, sink }, { w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } }, { w: 23, door: { hinge: "R" } }], wall_unit: WALL(26, 11, 0) };
const T: [string, string, object, object, number[]?][] = [
  ["picket bed", "bed.picket@1", { ...bed, size: "queen", head_h: 48, foot_h: 26 }, { ...bed, size: "king", head_h: 50.37, foot_h: 27.41 }],
  ["platform bed", "bed.platform@1", { finish: "gold-satin", slats: 14, size: "queen", head_h: 48, foot_h: 26 }, { finish: "gold-satin", slats: 14, size: "queen", head_h: 50.37, foot_h: 27.41 }],
  ["coffee table on a spine", "table.leg@1", { kind: "coffee", L: 48, D: 24, H: 18, lower: "stretcher", stretcher_z: 4 }, { kind: "coffee", L: 50.37, D: 25.41, H: 19.27, lower: "stretcher", stretcher_z: 5.13 }],
  ["sofa table with a shelf", "table.leg@1", { kind: "sofa", L: 60, D: 16, H: 30, lower: "shelf", low_z: 6 }, { kind: "sofa", L: 61.37, D: 17.41, H: 31.27, lower: "shelf", low_z: 7.13 }],
  ["long sofa table on a spine", "table.leg@1", { kind: "sofa", L: 120, D: 18, H: 30, lower: "stretcher", stretcher_z: 4 }, { kind: "sofa", L: 121.37, D: 19.41, H: 31.27, lower: "stretcher", stretcher_z: 5.13 }],
  ["conference table", "table.conference@1", { ...table, size: "10ft", top_l: 124, top_w: 39, sub_l: 108, sub_w: 26 }, { ...table, size: "10ft", top_l: 125.37, top_w: 40.41, sub_l: 109.27, sub_w: 26.53 }],
  // The top's holes are in its name, not modelled: 2 in from the hutch's edges, the hutch in the middle of 97.85 and flush at the back.
  ["china base", "case.console@1", CLIENT_A.base, wider(CLIENT_A.base, 0.37, { D: 25.41, H: 37.77, drawer_row: { face: 6.63, drawers: 2 }, holes_for_hutch: { W: 93.13, D: 23.29 } }, { drawers: { faces: [10.41, 12.73] } }), [(97.85 - 93.13) / 2 + 2, (97.85 + 93.13) / 2 - 2, 25.41 - 23.29 + 2]],
  ["hutch with lights", "case.console@1", { ...CLIENT_A.hutch, lights, side_split: true }, wider(CLIENT_A.hutch, 0.37, { D: 24.41, H: 48.27, lights, side_split: true, shelves: [16.63, 31.13] }, { door: { hinge: "L", boxes: [{ fill: "glass", h: 42.27 }] } })],
  ["console with a hutch on it", "case.console@1", { ...HUTCHED, hutch: { d: 10, h: 60, shelves: [48] } }, wider(HUTCHED, 0.37, { D: 17.41, hutch: { d: 11.13, h: 61.29, shelves: [48.41] } })],
  ["vanity and wall unit", "case.console@1", VANITY, { ...wider(VANITY, 0.37, { D: 25.41 }, { sink: { ...sink, y: 10.63 } }), wall_unit: WALL(26.37, 11.37, 0.13) }],
  ["tower", "case.console@1", CLIENT_A.tower, { ...CLIENT_A.tower, D: 25.41, shelves: [17.38], stack: { mid: 30.13, shelves: [31.89, 43.63, 69.63, 82.13] }, bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.63 }] } }] }],
  ["display", "case.console@1", CLIENT_A.display, wider(CLIENT_A.display, 0.37, { D: 13.41 })],
  ["island", "case.console@1", CLIENT_B_ISLAND, wider(CLIENT_B_ISLAND, 0.37, { D: 31.41 })],
  ["wall panel", wallPanel.ID, { W: 50, H: 36 }, { W: 50.37, H: 38.41 }],
  ["bar", "case.bar@1", CLIENT_B_BASE, wider(CLIENT_B_BASE, 0.37, { D: 25.41 }, { drawers: { faces: [6.63, 9.37, 13], fill: "hrpo" }, appliance: { ...CLIENT_B_BASE.bays[0]!.appliance, w: 15.81, h: 33.41 } })],
];
for (const [name, template, whole, odd, also = []] of T) test(`${name}: every size in the notes is one the piece has`, () => {
  const a = build(template, whole), b = build(template, odd), had = measured(whole, a.parts), has = measured([odd, also], b.parts);
  assert.equal(a.notes.length, b.notes.length);
  let moved = 0;
  b.notes.forEach((note, i) => {
    const was = sizes(a.notes[i]!), now = sizes(note);
    assert.equal(now.length, was.length, note);
    now.forEach((s, k) => {
      if (Math.abs(s.value - was[k]!.value) < 1e-9) return;
      moved++;
      assert.ok(has(s.value) && (s.text.includes("[") || !had(s.value)), `"${s.text}" is no size of the piece, in: ${note}`);
    });
  });
  assert.ok(moved > 2, `${moved} sizes moved`);
});

test("a size that would round to nothing is said as its decimal, and a rail on the floor stands on the floor", () => {
  const spine = (stretcher_z: number) => build("table.leg@1", { kind: "coffee", L: 48, D: 24, H: 18, lower: "stretcher", stretcher_z }).notes.at(-1)!;
  assert.match(spine(0), /^Spine stretcher on the floor: /);
  assert.match(spine(0.01), /^Spine stretcher 0\.0100 off the floor: /);
  // Four decimals is all a note says: under half of the last one a rail is on the floor, never "0.0000 off the floor".
  assert.match(spine(0.00004), /^Spine stretcher on the floor: /);
  assert.match(spine(0.00006), /^Spine stretcher 0\.0001 off the floor: /);
  assert.match(build("bed.picket@1", { finish: "gold-satin", size: "queen", pickets: 58 }).notes[0]!, /, 0\.0085 clear between$/);
  assert.match(build("table.conference@1", { finish: "raw-permalac", size: "10ft" }).notes[1]!, /77-5\/16 \[77\.3204\] long, 1-3\/4 \[1\.7393\] from/);
});

test("the drawers note and the order line speak of the same boxes, with several sizes in one piece", () => {
  const bay = (w: number, ...faces: number[]) => ({ w, drawers: { faces } });
  const three = (a: number, b: number, c: number) => ({ W: a + b + c + 14, D: 24, H: 36, back: "open", dividers: true, side_panels: "wood", bays: [bay(a, 6.5, 6.5, 7, 8.5), bay(b, 14, 15.5), bay(c, 9, 9, 11)] });
  // Bays in sixteenths, one whose box is 18-1/4 to the last digit, and boxes that end in half a hundredth, which could round either way.
  const cases = [three(19, 24.5, 18.90625), CLIENT_A.base, ...Array.from({ length: 30 }, (_, k) => [three(19.00125 + k / 100, 22.00125 + k / 10, 17.37), wider(CLIENT_A.base, 0.0005 + k / 100, {})]).flat()];
  let several = 0, exactly = 0;
  for (const params of cases) {
    const { parts, notes } = build("case.console@1", params), orders = cutList(parts).drawerBoxes;
    if (new Set(orders.map((o) => o.size.split(" ")[0])).size > 1) several++;
    for (const p of parts) {
      const at = p.role.match(/^drawer\.(?:row|(\d+)-).*\.box$/);
      if (!at || p.shape !== "item") continue;
      const note = notes.find((n) => at[1] ? /^Drawer/.test(n) && n.includes(` in bay ${at[1]},`) : n.startsWith("A drawer row"))!;
      const said = note.match(/box(?:es)? (\S+(?: \[\S+\])?) wide(?: \(ordered as ([\d.]+)\))?, (\d+)" deep/);
      assert.ok(said, note);
      const wide = sizes(said[1]!)[0]!.value, x = p.bodies!.flatMap((b) => [b.box[0], b.box[1]]);
      assert.ok(Math.abs(wide - (Math.max(...x) - Math.min(...x))) < 1e-4, `${p.name}: ${note}`);
      if (!said[2]) exactly++;
      assert.match(orders.find((o) => o.ids.includes(p.id))!.line, new RegExp(`^\\(x\\d+\\) ${(said[2] ?? String(wide)).replace(".", "\\.")}w x ${said[3]}d x `), note);
    }
  }
  assert.ok(several > 30 && exactly > 2, `${several} pieces with several sizes, ${exactly} boxes whose two decimals are all of it`);
});
