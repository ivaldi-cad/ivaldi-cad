// Step 2.8c: what runChecks says of a modelled solid from what the modeller found of it, with no modeller here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, intentOf, SCHEMA, solidPart, type Box, type Design, type SolidCheck } from "@gerarden-cad/core";
import { analyse, runChecks, standing } from "../src/index.ts";
import { DESIGNS } from "../../brep/test/designs.ts";

const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  drawn: [{ kind: "plate", name: "Shelf", stock: "plate 1/4", plane: "top", at: [0, 0, 0.25], w: 12, h: 12 }] } as unknown as Design;
const { parts } = buildDesign(design), shelf = parts[0]!;
const rows = (check?: SolidCheck) => {
  const all = runChecks(parts, intentOf(design), [solidPart("Pin", "steel", { name: "Pin", volume: 1, box: [0, 1, 0, 1, 0, 1] as Box, ...(check ? { check } : {}) })]);
  return (name: string) => all.find((c) => c.name === name);
};
const meets = (volume: number, depth: number): SolidCheck => ({ meets: [{ a: "solid:Pin", b: shelf.id, volume, depth, touch: true, bears: false }] });

test("0.001 cu in and 0.002 in: a solid is judged by the limits of today's parts, just under passes and just over names both", () => {
  assert.equal(rows(meets(0.001, 0.002))("No two parts overlap")!.state, "PASS");
  for (const over of [meets(0.0011, 0), meets(0.0001, 0.0021)]) {
    const c = rows(over)("No two parts overlap")!;
    assert.equal(c.state, "FAIL");
    assert.match(c.parts!.join(), /Shelf/);
    assert.match(c.parts!.join(), /Pin/);
  }
});

test("a solid with an open surface is named for it, and one that touches nothing is named as floating", () => {
  const open = rows({ meets: [], bad: "its surface is open", why: "its surface is open" })("Every solid is sound")!;
  assert.deepEqual([open.state, open.parts], ["FAIL", ["Pin: its surface is open"]]);
  const alone = rows({ meets: [] })("Nothing floats")!;
  assert.equal(alone.state, "FAIL");
  assert.match(alone.parts!.join(), /Pin/);
});

test("a solid the modeller did not look at, or was not sure of, is named in the passing rows and never called sound", () => {
  const asked = rows();
  assert.equal(asked("Every solid is sound"), undefined);
  for (const row of [asked, rows({ meets: [], why: "the modeller cannot tell how it meets Shelf" })]) for (const name of ["No two parts overlap", "Nothing floats"]) assert.match(row(name)!.measured, /1 solid not checked yet \(Pin\)/, name);
});

const cube = (name: string, z: number, on?: string, why?: string) => solidPart(name, "steel", { name, volume: 1, box: [0, 1, 0, 1, z, z + 1] as Box,
  check: { meets: on ? [{ a: `solid:${name}`, b: `solid:${on}`, volume: 0, depth: 0, touch: true, bears: true }] : [], ...(why ? { why } : {}) } });
const floats = (solids: ReturnType<typeof cube>[], ps = [] as typeof parts) => { const c = runChecks(ps, intentOf(design), solids).find((x) => x.name === "Nothing floats")!; return [c.state, ...(c.parts ?? []).toSorted()]; };

test("1 cube on the floor and 2 in the air that touch each other: the 2 float, for what stands lowest is what holds the rest up", () => {
  assert.deepEqual(floats([cube("Floor", 0), cube("Low", 2, "High"), cube("High", 3)]), ["FAIL", "High", "Low"]);
  assert.deepEqual(floats([cube("Alone", 0), cube("One", 0, "Two"), cube("Two", 1)]), ["FAIL", "Alone"]); // both on the floor: the biggest
  assert.deepEqual(floats([cube("Alone", 0), cube("One", 0.001, "Two"), cube("Two", 1.001)]), ["FAIL", "Alone"]); // and within a touch of it
});

test("a cube nobody could tell about, under the design, does not make the design float", () => {
  assert.deepEqual(floats([cube("Foot", -1, undefined, "the modeller cannot tell how it meets Shelf")], parts), ["PASS"]);
});

test("in every house template and every old file of one, what stands lowest is the biggest group, as the check always took it", () => {
  const dir = path.resolve(import.meta.dirname, "../../core/test/old-files"), old = fs.readdirSync(dir).filter((f) => f !== "answers.json").map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Design] as const).filter(([, d]) => d.template !== "blank@1");
  assert.ok(old.length >= 7);
  for (const [name, made] of [...DESIGNS, ...old.map(([f, d]) => [f, () => buildDesign(d).parts] as const)]) { const ps = made(), { islands } = analyse(ps); assert.equal(standing(islands, ps, []), islands[0], name); }
});

test("a cube 1 in up beside a bent plate that stands on its flange: the cube floats, for the plate is as low as its flange", () => {
  const bent = buildDesign({ ...design, drawn: [{ kind: "plate", name: "Bench", stock: "sheet 16ga", plane: "top", at: [0, 0, 3], w: 12, h: 6 }, { kind: "flange", name: "Leg", plate: "Bench", edge: "bottom", height: 3, angle: 90, way: "down" }] } as unknown as Design).parts;
  assert.deepEqual(floats([cube("Cube", 1)], bent), ["FAIL", "Cube"]);
});
