// END-RESULT B7: a design from scratch (blank@1) builds, checks, and goes out to the laser and to STEP like any design.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cutList, SCHEMA } from "@gerarden-cad/core";
import { runChecks } from "@gerarden-cad/geom";
import { intentOf } from "@gerarden-cad/core";
import { laserPack } from "@gerarden-cad/shop";
import { exportsOf } from "../src/exports.ts";

const design = {
  schema: SCHEMA, customer: "Shop Stock", job: "Brackets", item: "Wall Bracket", version: "v1", qty: 2, template: "blank@1", params: {}, overrides: [],
  drawn: [{ kind: "plate", name: "Wall Bracket", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, chamfer: 0.5, holes: [{ x: 1, y: 2, d: 0.375 }, { x: 5, y: 2, d: 0.375 }] }],
};

test("a design from scratch builds only its drawn parts, and every check passes or says why it does not apply", () => {
  const b = buildDesign(design);
  assert.equal(b.parts.length, 1);
  const checks = runChecks(b.parts, intentOf(b.design));
  assert.deepEqual(checks.filter((c) => c.state !== "PASS" && c.state !== "N/A").map((c) => `${c.rule} ${c.state}`), []);
  assert.ok(checks.some((c) => c.rule === "R83" && c.state === "PASS"), "Z up, base at Z = 0");
  // Nothing drawn yet: nothing to check, no crash.
  const empty = runChecks(buildDesign({ ...design, drawn: [] }).parts, intentOf(buildDesign({ ...design, drawn: [] }).design));
  assert.deepEqual(empty.map((c) => `${c.rule} ${c.state} ${c.measured}`), ["R83 N/A nothing is drawn yet"]);
  // It takes no settings.
  assert.throws(() => buildDesign({ ...design, params: { W: 60 } }), /from scratch takes no settings; it was given W/);
});

test("a design from scratch goes to the laser and to STEP", async () => {
  const b = buildDesign(design);
  const pack = laserPack([{ design: b.design, parts: b.parts }]);
  assert.equal(pack.files.length, 1);
  assert.equal(pack.files[0]!.qty, 2);
  const e = await exportsOf(design);
  assert.ok(e.step.length > 1000, "a STEP file");
  assert.match(e.base, /Shop Stock - Wall Bracket v1/);
});

// END-RESULT B6: a wood panel drawn from scratch goes to the wood shop, not the laser; it is in the STEP like any part.
test("a walnut panel drawn from scratch: no laser file for it, and it is in the STEP", async () => {
  const wood = { ...design, item: "Shelf Back", drawn: [...design.drawn, { kind: "plate", name: "Shelf Back", stock: "walnut 3/4", plane: "front", at: [10, 0, 0], w: 24, h: 12, grain: "vertical" }] };
  const b = buildDesign(wood);
  const pack = laserPack([{ design: b.design, parts: b.parts }]);
  assert.deepEqual(pack.files.map((f) => f.part), ["Wall Bracket"], "only the steel plate is cut on the laser");
  const e = await exportsOf(wood);
  assert.ok(e.step.length > 1000);
  assert.match(Buffer.from(e.step).toString(), /PRODUCT\('Drawn \/ Shelf Back 24 x 12'/, "the panel is named in the STEP");
});

// END-RESULT step 2 (WORKLIST C1): a frame of drawn members from scratch: checked, on the saw list, weighed, in the STEP.
test("a frame of members drawn from scratch: every check passes or says why not, on the saw list, weighed, in the STEP", async () => {
  const frame = {
    ...design, item: "Wall Frame", drawn: [
      { kind: "member", name: "Bottom", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5] },
      { kind: "member", name: "Top", stock: "tube 1x1 16ga", from: [0, 0.5, 23.5], to: [24, 0.5, 23.5] },
      { kind: "member", name: "Left", stock: "tube 1x1 16ga", from: [-0.5, 0.5, 0], to: [-0.5, 0.5, 24] },
      { kind: "member", name: "Right", stock: "tube 1x1 16ga", from: [24.5, 0.5, 0], to: [24.5, 0.5, 24] },
    ],
  };
  const b = buildDesign(frame);
  assert.equal(b.parts.length, 4);
  const checks = runChecks(b.parts, intentOf(b.design));
  assert.deepEqual(checks.filter((c) => c.state !== "PASS" && c.state !== "N/A").map((c) => `${c.rule} ${c.state} ${c.measured}`), []);
  const cl = cutList(b.parts);
  // The four tubes are one piece four times over: one line with every name (step 2.21, E19).
  assert.deepEqual(cl.steel.map((l) => `${l.qty} x ${l.member} ${l.lengthText} ${l.where}`), ["4 x 1x1 tube 24 Bottom, Top, Left, Right"]);
  assert.ok(cl.weightLb > 0);
  // Rails 1/2 short at each end leave the frame in four pieces: the check that every part is joined says so.
  const gapped = { ...frame, drawn: frame.drawn.map((m) => (m.name === "Bottom" || m.name === "Top" ? { ...m, from: [0.5, m.from[1], m.from[2]], to: [23.5, m.to[1], m.to[2]] } : m)) };
  const g = buildDesign(gapped);
  assert.deepEqual(runChecks(g.parts, intentOf(g.design)).filter((c) => c.state === "FAIL").map((c) => `${c.rule} ${c.measured}`), ["4.3 4 connected groups, 0 joints"]);
  const e = await exportsOf(frame);
  for (const n of ["Bottom 24", "Top 24", "Left 24", "Right 24"]) assert.match(Buffer.from(e.step).toString(), new RegExp(`PRODUCT\\('Drawn / ${n}'`));
});

// WORKLIST C4: a mitred frame drawn as a rectangle: its four tubes go out to STEP as mitred solids, joined at the corners.
test("a mitred frame from a rectangle: every check passes, and its four tubes are in the STEP", async () => {
  const { rectFrame } = await import("@gerarden-cad/core");
  const frame = { ...design, item: "Door Frame", drawn: rectFrame({ name: "Door", stock: "tube 1x1 16ga", plane: "front", at: [0, 0, 0], w: 25.5, h: 36 }) };
  const b = buildDesign(frame);
  assert.deepEqual(runChecks(b.parts, intentOf(b.design)).filter((c) => c.state !== "PASS" && c.state !== "N/A").map((c) => `${c.rule} ${c.measured}`), []);
  const text = Buffer.from((await exportsOf(frame)).step).toString();
  for (const n of ["Door Bottom 25-1/2 LP", "Door Top 25-1/2 LP", "Door Left 36 LP", "Door Right 36 LP"]) assert.match(text, new RegExp(`PRODUCT\\('Drawn / ${n}'`));
});

// QA NEW-01: a round plate (a foot pad) and a round or end-round slot are real shop parts. A 4 x 4 plate with corner
// radius 2 is a disc, a 1/2 x 1/2 slot with radius 1/4 a round hole; both went to the laser but stopped the STEP.
test("a round foot pad with a round slot and an upright end-round slot goes out to STEP, its steel the same as its weight", async () => {
  const { initKernel, solids, volumeOf } = await import("@gerarden-cad/brep");
  const { stock: stockOf, v, weight } = await import("@gerarden-cad/core");
  const pad = {
    ...design, item: "Foot Pad", drawn: [
      { kind: "plate", name: "Foot Pad", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.25], w: 4, h: 4, r: 2,
        slots: [{ x: 2, y: 2, w: 0.5, h: 0.5, r: 0.25 }, { x: 1, y: 2, w: 0.375, h: 1.5, r: 0.1875 }] },
      // A chamfered plate (an exact outline) takes the same slots.
      { kind: "plate", name: "Chamfer Pad", stock: "sheet 11ga", plane: "top", at: [10, 0, 0.25], w: 4, h: 4, chamfer: 0.5,
        slots: [{ x: 2, y: 2, w: 0.5, h: 0.5, r: 0.25 }, { x: 1, y: 2, w: 0.375, h: 1.5, r: 0.1875 }] },
    ],
  };
  const b = buildDesign(pad);
  assert.equal(laserPack([{ design: b.design, parts: b.parts }]).files.length, 2);
  const e = await exportsOf(pad);
  assert.match(Buffer.from(e.step).toString(), /PRODUCT\('Drawn \/ Foot Pad 4 x 4'/);
  await initKernel();
  for (const { part, shape } of solids(b.parts)) {
    const want = weight(part) / v("STEEL_DENSITY");
    assert.equal(stockOf(part.stock).kind, "sheet");
    assert.ok(Math.abs(volumeOf(shape) - want) <= 1e-6 * want, `${part.name}: solid ${volumeOf(shape)} in3, weight says ${want} in3`);
  }
});
