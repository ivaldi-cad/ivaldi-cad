// What a plate takes, refuses and says, for both screens (src/plate.ts), without a browser: the Tester's six faults of step S4,
// piece A2, each as a rule. How they look and are clicked is in next.holes.browser.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, MIN_WEB, SCHEMA } from "@gerarden-cad/core";
import type { DrawnPlate } from "@gerarden-cad/core/drawn";
import { drawingSizes, editor } from "../src/editing.ts";
import { boxText, changed, cutWords, DRAWN, fourCorners, groupOf, hidesRed, isPat, losesWords, noRepeat, PATTERN, plateAlone, plateProblem, redIn, settleBox, stepped, travel, typeBox, withBox, withOutline, withStock, type PlateEd } from "../src/plate.ts";
import { laserPack } from "../../shop/src/laser.ts";

const SIZES = [{ name: "bolt", value: 0.5 }, { name: "nut", value: 0.75 }, { name: "edge", value: 0.25 }];
const design = (drawn: unknown[] = [], sizes = SIZES) => ({ schema: SCHEMA, customer: "Shop Stock", job: "One", item: "One", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], sizes, drawn });
const resolve = drawingSizes(design() as never);
const plate = (more: object = {}) => ({ kind: "plate", name: "Test", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 12, h: 8, ...more }) as DrawnPlate;
const open = (p: DrawnPlate): PlateEd => ({ ...editor(p, () => p), pat: PATTERN });
/** A box typed in one go, then left. */
const typed = (e: PlateEd, key: string, text: string) => settleBox(typeBox(e, key, text, e, resolve), key, e, resolve);
const slot = (w: number | string, h: number | string, r: number | string) => plate({ slots: [{ x: 6, y: 5, w, h, r }] });
const radius = (p: DrawnPlate) => p.slots![0]!.r as number | string;

test("a slot's radius that is a name or a formula is left as it was typed; the half the screen itself writes follows the width", () => {
  // Left alone, whichever of its sizes changes, also where it makes round ends today.
  for (const r of ["edge", "edge / 2", "(edge)", "(bolt)/2"]) for (const [key, v] of [["sw0", 3], ["sw0", "bolt * 5"], ["sh0", 0.75], ["sh0", "nut"]] as const) assert.equal(radius(withBox(slot(2, 0.5, r), key, v, resolve)), r, `${r}, ${key} ${v}`);
  assert.equal(radius(withBox(slot(2, 0.5, "(bolt) / 2"), "sh0", 0.75, resolve)), "(bolt) / 2", "half of a name that is not its own width");
  // The screen's own half of its own width: a number, another name, and back.
  const named = withBox(slot(2, 0.375, 0.1875), "sh0", "bolt", resolve);
  assert.equal(radius(named), "(bolt) / 2");
  assert.equal(radius(withBox(named, "sh0", 0.75, resolve)), 0.375);
  assert.equal(radius(withBox(named, "sh0", "nut", resolve)), "(nut) / 2");
  assert.equal(radius(withBox(named, "sw0", 3, resolve)), "(bolt) / 2");
  // Plain numbers, as before: round ends stay round, small corners stay small.
  assert.equal(radius(withBox(slot(2, 0.5, 0.25), "sh0", 0.75, resolve)), 0.375);
  assert.equal(radius(withBox(slot(3, 2, 0.25), "sw0", 4, resolve)), 0.25);
  // The size it is named after changes: the laser follows it.
  const arcs = (edge: number) => { const b = buildDesign(design([withBox(slot(2, 0.5, "edge"), "sw0", 3, resolve)], [SIZES[0]!, SIZES[1]!, { name: "edge", value: edge }])); return laserPack([b]).files[0]!.profile.entities.flatMap((x) => (x.kind === "arc" ? [x.r] : [])); };
  assert.deepEqual([arcs(0.25), arcs(0.125)], [[0.25, 0.25, 0.25, 0.25], [0.125, 0.125, 0.125, 0.125]]);
});

test("a radius that was left as typed and no longer fits is said at the width's box, and ends that are no longer round are said beside the slot", () => {
  for (const r of ["edge", "edge / 2"]) {
    const e = open(slot(2, 0.5, r)), tight = typed(e, "sh0", r === "edge" ? "1/4" : "1/8");
    assert.match(tight.bad.sh0 ?? "", /slot 1's corner radius must be from 0 to half its smaller side/, r);
    assert.equal(tight.typed.sh0, r === "edge" ? "1/4" : "1/8");
    assert.equal(tight.item, e.item);
  }
  const wide = typed(open(slot(2, 0.5, "edge")), "sh0", "3/4").item, sized = resolve([wide])[0]!;
  assert.equal(cutWords(wide, "slot", 0, sized), "2 x 3/4 at 6, 5, corners R edge");
  assert.equal(DRAWN.slot(sized.slots![0]!), "2 x 3/4 slot, R 1/4 corners");
  assert.equal(DRAWN.slot({ w: 2, h: 0.5, r: 0.25 }), "2 x 1/2 slot");
  // One step back takes the width and its radius together.
  const named = open(slot(2, "bolt", "(bolt) / 2")), next = changed(typed(named, "sh0", "3/4"), named);
  assert.deepEqual([next.item.slots![0]!.h, radius(next.item)], [0.75, 0.375]);
  assert.deepEqual(travel(next, "past").item.slots, named.item.slots);
});

test("the words on the drawing say a size as its box does, with the decimal when it is off the sixteenths", () => {
  assert.equal(DRAWN.holes(1, 0.4), "3/8 [0.4] hole");
  assert.equal(DRAWN.holes(4, 0.375), "4 x 3/8 holes");
  assert.equal(DRAWN.slot({ w: 2.03, h: 0.4, r: 0.2 }), "2 [2.03] x 3/8 [0.4] slot");
  assert.equal(DRAWN.notch(1.03, 0.52), "1 [1.03] x 1/2 [0.52] notch");
  assert.equal(DRAWN.radius(0.26), "R 1/4 [0.26] corners");
  assert.equal(DRAWN.chamfer(0.26), "1/4 [0.26] x 45 chamfers");
});

test("a size in red is named, and what would take it away waits", () => {
  const e = typed(open(plate({ holes: [{ x: 1, y: 2, d: 0.375 }] })), "hx0", "1.12345");
  assert.deepEqual(redIn(e, "hole"), ["Hole 1 x"]);
  assert.deepEqual(redIn({ ...e, bad: { hd0: "a", hy0: "b", sw0: "c", pn: "d" } }, "hole"), ["Hole 1 size", "Hole 1 y"]);
  assert.deepEqual(redIn({ ...e, bad: { hd0: "a", pn: "d", ps: "e" } }, "pattern"), ["How many", "Spacing"]);
  // Wood takes the pattern with the holes: that waits for a pattern's box as for a hole's.
  assert.equal(hidesRed(e, withStock(e.item, "walnut 3/4")), true);
  assert.equal(hidesRed({ ...e, bad: { ps: "e" } }, withStock(e.item, "walnut 3/4")), true);
  // A count the old screen refused goes with the pattern it was for.
  assert.deepEqual(noRepeat({ ...e, repeat: true, bad: { hx0: "a", pattern: "b", pn: "c" } }).bad, { hx0: "a" });
  assert.deepEqual(typeBox({ ...e, bad: { hx0: "a", pattern: "b" } }, "pn", "5", e, resolve).bad, { hx0: "a" });
  assert.ok(isPat("pn") && !isPat("pattern"));
});

test("Undo: the boxes of a new cut-out are one change with it, every other box is its own, and nothing done on the old screen is jumped over", () => {
  const bare = open(plate()), hole = changed({ ...bare, item: plate({ holes: [{ x: 6, y: 4, d: 0.375 }] }), on: { kind: "hole", i: 0 } }, bare, "new hole 0");
  assert.equal(groupOf(hole, "hx0"), "new hole 0");
  assert.equal(groupOf(hole, "w"), "box w");
  assert.equal(groupOf(hole, "sx0"), "box sx0");
  assert.equal(groupOf(changed(hole, hole, "box w"), "hx0"), "box hx0", "once something else was changed it is a change of its own");
  // The old screen: each change is a step, text not read yet is none, a refusal is one, and what was typed does not come back with the step.
  const half = stepped({ ...hole, typed: { hy0: "5" } }, hole);
  assert.equal(half.past!.length, 1, "typed and not read");
  const read = stepped({ ...half, item: withBox(half.item, "hy0", 5, resolve) }, half);
  assert.equal(read.past!.length, 2);
  assert.deepEqual([travel(read, "past").item, travel(read, "past").typed], [hole.item, {}]);
  const red = stepped({ ...read, typed: { hx0: "abc" }, bad: { hx0: "no" } }, read), more = changed({ ...red, item: plate() }, red);
  assert.deepEqual(travel(more, "past").typed, { hx0: "abc" }, "a size in red is still there");
  const name = (e: PlateEd, to: string) => stepped({ ...e, item: { ...e.item, name: to } }, e, "name");
  assert.equal(name(name(read, "A"), "Ab").past!.length, 3, "a name is one change, not one for each key");
});

test("what goes when a plate is turned to wood or drawn corner by corner is named first, kind by kind", () => {
  const hole = { x: 2, y: 2, d: 0.5 }, cut = { x: 6, y: 5, w: 2, h: 0.5, r: 0.25 }, notch = { edge: "left", at: 4, w: 1, depth: 0.5 };
  const wood = (p: DrawnPlate) => losesWords(p, withStock(p, "walnut 3/4")), corners = (p: DrawnPlate) => losesWords(p, withOutline(p, "corners"));
  assert.match(wood(plate({ notches: [notch] })), /takes notch 1 away/);
  assert.match(wood(plate({ holes: [hole], slots: [cut, cut], notches: [notch] })), /takes hole 1, slots 1 and 2 and notch 1 away/);
  assert.match(wood(plate({ holes: Array(24).fill(hole) })), /takes holes 1 to 24 away/);
  assert.match(corners(plate({ holes: [hole], notches: [notch, notch] })), /takes notches 1 and 2 away/);
  for (const words of [wood(plate({ holes: [], slots: [], r: 0.5 })), corners(plate({ holes: [hole], slots: [cut] })), losesWords(plate({ holes: [hole] }), withStock(plate({ holes: [hole] }), "sheet 16ga"))]) assert.equal(words, "", "nothing goes, nothing is asked");
  assert.match(wood(withOutline(plate({ holes: [hole] }), "corners")), /takes hole 1 and its own outline away/);
  // They do go, and what is left can be made as soon as its grain is said.
  const now = withStock(plate({ holes: [hole], slots: [cut], notches: [notch] }), "walnut 3/4");
  assert.deepEqual([now.holes, now.slots, now.notches], [[], [], undefined]);
  assert.equal(plateAlone(now, resolve), "");
  assert.equal(JSON.stringify(withStock(plate({ holes: [], slots: [] }), "walnut 3/4")), JSON.stringify({ ...plate({ holes: [], slots: [] }), stock: "walnut 3/4", r: 0, finish: "stain per job" }), "the file of a plain one is as it was");
});

test("a side of a plate or a cut-out under nothing is refused in words, and the last good plate stays", () => {
  const p = plate({ holes: [{ x: 3, y: 3, d: 0.5 }], slots: [{ x: 6, y: 3, w: 2, h: 0.5, r: 0.25 }], notches: [{ edge: "top", at: 9, w: 1, depth: 0.5 }] });
  assert.equal(plateAlone(p, resolve), "");
  for (const key of ["w", "h", "hd0", "sw0", "sh0", "nw0", "nd0"]) {
    const left = typed(open(p), key, "-1");
    assert.ok(left.bad[key], `${key} takes -1`); assert.deepEqual(left.item, p, key);
  }
});

test("steel too thin to cut is refused before the plate is made, by the shop file's own rule and number, and never by the design file's", () => {
  const at = (x: number, more: object = {}) => plate({ holes: [{ x, y: 2, d: 0.375 }], ...more });
  const file = (p: DrawnPlate) => { try { laserPack([buildDesign(design([p]))]); return ""; } catch (e) { return (e as Error).message; } };
  const thin: [string, DrawnPlate][] = [["touches the edge", at(0.1875)], ["1/32 left", at(0.21875)], ["a hair under", at(0.2499)], ["two holes", plate({ holes: [{ x: 3, y: 3, d: 0.5 }, { x: 3.53, y: 3, d: 0.5 }] })],
    ["a slot", plate({ slots: [{ x: 6, y: 0.27, w: 2, h: 0.5, r: 0.25 }] })], ["a notch and a hole", plate({ notches: [{ edge: "left", at: 4, w: 1, depth: 1 }], holes: [{ x: 1.27, y: 4, d: 0.5 }] })],
    ["two notches", plate({ notches: [{ edge: "top", at: 2, w: 1, depth: 1 }, { edge: "top", at: 3.03, w: 1, depth: 1 }] })], ["a needle", plate({ shape: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 0, y: 1 }], w: 12, h: 1 })]];
  for (const [what, p] of thin) {
    const said = plateAlone(p, resolve), shop = file(p);
    assert.ok(shop, `${what}: the shop refuses it`);
    assert.match(said, new RegExp(`under the ${MIN_WEB}" the laser can cut`), what);
    // The same sentence but for the part's name and for the files nobody asked for here.
    assert.equal(said.replace(/^"Test": /, ""), shop.replace(/^Test [^:]*: /, "").replace(" No laser files were written.", ""), what);
    assert.equal(plateProblem(p, null, [], resolve), said, what);
  }
  for (const p of [at(0.25), at(0.375), plate(), plate({ r: 4 })]) assert.deepEqual([plateAlone(p, resolve), file(p)], ["", ""]);
  // A design file that has such a hole still builds, and the hole can be put right.
  assert.equal(buildDesign(design([at(0.1875)])).parts.length, 1);
  const e = open(at(0.1875)), right = typed(e, "hx0", "1/4");
  assert.deepEqual([boxText(right.item, "hx0"), right.bad], ["1/4", {}]);
  // Four corners of a hole too near the edge are all too near it.
  assert.match(plateAlone(fourCorners(at(0.2), at(0.2)), resolve), /between hole [1-4] and the edge/);
});
