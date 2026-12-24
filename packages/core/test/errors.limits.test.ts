// Step 2.18, row E40: a zero, a minus, a blank, a word or a huge number in every size box of a drawn part, and in every setting
// of a template. The boxes that fail are in their own pull requests, so no title here starts with the row's number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign } from "../src/build.ts";
import { checkDesign, SCHEMA, type Design } from "../src/design.ts";
import { Refusal } from "../src/refusal.ts";
import * as T from "../src/sketch-tools.ts";

const blank = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
type Obj = Record<string, unknown>;
/** Every value of the row, and three no box should ever hand on. */
const BAD: unknown[] = [0, -1, "", 100000, "1/0", "abc", Infinity, NaN];

const PLATE = { kind: "plate", name: "Top", stock: "plate 1/4", plane: "front", at: [1, 1, 1], w: 12, h: 8 };
const S = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch;
const PUSH = { kind: "extrude", name: "Block", sketch: "S", distance: 2 };
const on = (name: string, kind: string, more: Obj) => ({ kind, name, into: "Block", ...more });

/** A design, the step the box is on, the box by its path, and the bad values that make sense there (a place may be 0 or less). */
const BOXES: [unknown[], string, string, unknown[]][] = [
  ...["w", "h"].map((k): [unknown[], string, string, unknown[]] => [[PLATE], "Top", k, []]),
  [[{ ...PLATE, r: 0.5 }], "Top", "r", [0]], [[PLATE], "Top", "at.0", [0, -1]],
  ...["x", "y", "d"].map((k): [unknown[], string, string, unknown[]] => [[{ ...PLATE, holes: [{ x: 3, y: 3, d: 0.5 }] }], "Top", `holes.0.${k}`, []]),
  ...["x", "y", "w", "h", "r"].map((k): [unknown[], string, string, unknown[]] => [[{ ...PLATE, slots: [{ x: 6, y: 4, w: 2, h: 0.5, r: 0.25 }] }], "Top", `slots.0.${k}`, k === "r" ? [0] : []]),
  [[{ ...PLATE, chamfer: 0.5 }], "Top", "chamfer", [0]],
  ...["at", "w", "depth"].map((k): [unknown[], string, string, unknown[]] => [[{ ...PLATE, notches: [{ edge: "top", at: 6, w: 1, depth: 0.5 }] }], "Top", `notches.0.${k}`, []]),
  ...["from.0", "to.0"].map((k): [unknown[], string, string, unknown[]] => [[{ kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0, 0], to: [10, 0, 0] }], "Rail", k, k === "from.0" ? [0, -1] : [-1]]),
  [[S, PUSH], "Block", "distance", []],
  [[S, PUSH, T.circle(T.newSketch("C", "top", [0, 0, 0]), [1, 1], [1.25, 1]).sketch, on("Hole", "hole", { sketch: "C", depth: 1 })], "Hole", "depth", []],
  [[S, PUSH, on("Round", "fillet", { edges: { straightAxis: "Z" }, r: 0.25 })], "Round", "r", []],
  [[S, PUSH, on("Bevel", "chamfer", { edges: { straightAxis: "Z" }, d: 0.25 })], "Bevel", "d", []],
  [[T.rectangle(T.newSketch("R", "front", [0, 0, 0]), [1, 0], [2, 1]).sketch, { kind: "revolve", name: "Ring", sketch: "R", axis: "y", angle: 90 }], "Ring", "angle", []],
  ...["height", "angle", "from", "to"].map((k): [unknown[], string, string, unknown[]] => [[{ ...PLATE, name: "Tray", stock: "sheet 11ga" }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up", from: 1, to: 1 }], "Lip", k, k === "from" || k === "to" ? [0] : []]),
];

test("A zero, minus, blank, huge or worded size in a drawn part's boxes is refused in words that name the part, before anything is built (part of E40)", () => {
  for (const [drawn, name, at, fine] of BOXES) {
    assert.doesNotThrow(() => buildDesign(checkDesign(blank(structuredClone(drawn)))), `${name} ${at}, as it is`);
    for (const bad of BAD) {
      const list = structuredClone(drawn) as Obj[], keys = at.split("."), last = keys.pop()!;
      const box = keys.reduce((o, k) => o[k] as Obj, list.find((d) => d.name === name)!);
      box[last] = bad;
      const what = `${name}, ${at} = ${JSON.stringify(bad) ?? bad}`;
      if (fine.includes(bad)) { assert.doesNotThrow(() => buildDesign(checkDesign(blank(list))), what); continue; }
      assert.throws(() => buildDesign(checkDesign(blank(list))), (e: Error) => e instanceof Refusal && (e.message.includes(name) || /bottom flange|developed flat/.test(e.message)), what);
    }
  }
});

test("A template's inch settings refuse the same values in words (part of E40)", () => {
  const TEMPLATES: [string, Obj, string[]][] = [
    ["bed.picket@1", { size: "king", finish: "black-matte" }, ["head_h", "foot_h", "rail_z"]],
    ["bed.platform@1", { size: "king", finish: "black-matte" }, ["head_h", "foot_h", "rail_z", "head_mid_z"]]];
  for (const [template, params, names] of TEMPLATES) for (const name of names) for (const bad of BAD) {
    const d = { ...blank([]), drawn: undefined, template, params: { ...params, [name]: bad } } as unknown as Design;
    assert.throws(() => buildDesign(checkDesign(d)), (e: Error) => e instanceof Refusal && e.message.length > 0, `${template} ${name} = ${JSON.stringify(bad) ?? bad}`);
  }
});
