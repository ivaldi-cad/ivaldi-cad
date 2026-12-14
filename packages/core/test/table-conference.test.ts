// The standard conference table (table.conference@1, DECISIONS 2026-12-09): Codey's subframe print,
// the archways and pedestal from the Fusion models, the pedestal built as the shop's powder-coat
// part sheet says. Shop numbers pinned as literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign } from "../src/build.ts";
import { cutList } from "../src/cutlist.ts";
import { Refusal, SCHEMA, type Design } from "../src/design.ts";
import { worldBox, type Part } from "../src/part.ts";
const isSolid = (p: Part): p is Exclude<Part, { shape: "item" }> => p.shape !== "item";
import * as table from "../src/templates/table-conference.ts";

const build = (params: Record<string, unknown> = {}) => table.build({ finish: "black-matte", ...params });
const box = (parts: Part[]) => {
  // The solid parts and the bought feet's pads, which stand on the floor.
  const bs = [...parts.filter(isSolid).map(worldBox), ...parts.flatMap((p) => (p.shape === "item" ? (p.bodies ?? []).map((b) => b.box) : []))];
  return [0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? Math.max(...bs.map((b) => b[i]!)) : Math.min(...bs.map((b) => b[i]!))));
};
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const qty = (parts: Part[], stock: string) => parts.filter((p) => p.stock === stock).reduce((n, p) => n + (p.shape === "item" ? p.qty : 1), 0);

test("10 ft: the top's wood is 117 x 39 x 1.5 (the 1.5 border waits on Kyle), 31 high, base at Z = 0", () => {
  const b = box(build().parts);
  near(b[1]! - b[0]!, 117, 1e-9, "length");
  near(b[3]! - b[2]!, 39, 1e-9, "width");
  near(b[4]!, 0, 1e-9, "floor");
  near(b[5]!, 31, 1e-9, "height");
  assert.ok(build().notes.some((n) => /border/i.test(n) && /Kyle/.test(n)), "the notes say the border is waiting on Kyle");
});

test("the 10 ft subframe is Codey's print: channel 2x 96 and 2x 26 at 45/45; tube 2x 94, 2x 8 and 4x 7 at 90/90", () => {
  const cl = cutList(build().parts);
  const lines = cl.steel.map((l) => `${l.qty}x ${l.member} ${l.lengthText} ${l.cut}`);
  assert.deepEqual(lines, [
    "2x 2x1 tube 94 90/90",
    "2x 2x1 tube 8 90/90",
    "4x 2x1 tube 7 90/90",
    "2x 2x1x1/8 channel 96 45/45",
    "2x 2x1x1/8 channel 26 45/45",
  ]);
});

for (const [size, L, sub, arch] of [["8ft", 96, 80, 64.5216], ["10ft", 120, 96, 77.3204], ["12ft", 144, 120, 77.3204]] as const) {
  test(`${size}: a ${sub} x 26 subframe, twin ${arch} archways, two pedestals the archway apart`, () => {
    const { parts } = build({ size });
    const cl = cutList(parts);
    assert.ok(cl.steel.some((l) => l.member === "2x1x1/8 channel" && Math.abs(l.length - sub) < 1e-9 && l.qty === 2), `channel ${sub}`);
    assert.ok(cl.steel.some((l) => l.member === "2x1 tube" && Math.abs(l.length - (sub - 2)) < 1e-9 && l.qty === 2), `stringers ${sub - 2}`);
    const archways = parts.filter((p) => p.role.startsWith("archway."));
    assert.equal(archways.length, 2);
    for (const a of archways) near(worldBox(a as never)[1] - worldBox(a as never)[0], arch, 1e-3, "archway length");
    const b = box(parts);
    near(b[1]! - b[0]!, L - 3, 1e-9, "top wood length");
    // The pedestals' inside faces stand the archway plus 1.7393 each end apart (the NMFR model), centred.
    const inner = (k: 1 | 2) => worldBox(parts.find((p) => p.role === `pedestal.${k}.face.inner`) as never);
    near(inner(2)[0] - inner(1)[1], arch + 2 * 1.7393, 2e-3, "inside faces apart");
    near((inner(2)[0] + inner(1)[1]) / 2, L / 2, 1e-9, "centred");
  });
}

test("each pedestal is a 1/4 shell 4 deep: two hourglass faces, two foot and two top plates, 1/8 wraps all round and round the window", () => {
  const { parts } = build();
  for (const k of [1, 2]) {
    const ped = parts.filter((p) => p.role.startsWith(`pedestal.${k}.`));
    const faces = ped.filter((p) => /\.face\./.test(p.role));
    assert.equal(faces.length, 2);
    for (const f of faces) { assert.equal(f.stock, "plate 1/4"); assert.equal(f.shape === "sheet" && f.outline?.w, 36); }
    assert.equal(ped.filter((p) => /\.foot\.\w+$/.test(p.role) && p.stock === "plate 1/4").length, 2);
    assert.equal(ped.filter((p) => /\.top\.\w+$/.test(p.role) && p.stock === "plate 1/4").length, 2);
    const wraps = ped.filter((p) => /\.wrap\./.test(p.role));
    assert.equal(wraps.length, 5, "four runs round the outside and one round the window");
    for (const w of wraps) { assert.equal(w.stock, "plate 1/8"); assert.ok(w.shape === "sheet" && w.formed && Math.abs(w.h - 3.5) < 1e-9); }
    // 4 deep: the shell's box along X.
    const pb = box(ped.filter((p) => !p.role.includes(".bracket.") && !p.role.includes(".outer-plate") && !p.role.includes(".foot-pad")));
    near(pb[1]! - pb[0]!, 4, 1e-9, "shell depth");
    near(pb[3]! - pb[2]!, 36, 1e-9, "shell width");
    near(pb[4]!, 0.5, 1e-9, "shell foot: the hex foot's pad and stud under it");
    near(pb[5]!, 27.5, 1e-9, "shell top");
  }
});

test("the archway support bracket: a 3/16 base plate and two 3/16 arms, and a 1/4 outer plate, on each pedestal", () => {
  const { parts } = build();
  for (const k of [1, 2]) {
    assert.equal(parts.filter((p) => p.role === `pedestal.${k}.bracket.base` && p.stock === "plate 3/16").length, 1);
    assert.equal(parts.filter((p) => p.role.startsWith(`pedestal.${k}.bracket.arm.`) && p.stock === "plate 3/16").length, 2);
    assert.equal(parts.filter((p) => p.role === `pedestal.${k}.outer-plate` && p.stock === "plate 1/4").length, 1);
  }
});

test("hardware: 17 archway bolts on 10 and 12 ft, 16 on 8 ft (ARCHWAY SPECS); 4 threaded hex feet", () => {
  assert.equal(qty(build().parts, "bolt archway"), 17);
  assert.equal(qty(build({ size: "12ft" }).parts, "bolt archway"), 17);
  assert.equal(qty(build({ size: "8ft" }).parts, "bolt archway"), 16);
  assert.equal(qty(build().parts, "foot hex threaded"), 4);
});

test("the top: walnut slab by default, butcher block on request, 1.5 thick at 29.5 to 31", () => {
  const top = (w?: string) => build(w ? { top_wood: w } : {}).parts.find((p) => p.role === "top.slab")!;
  assert.equal(top().stock, "walnut slab 1.5");
  assert.equal(top("walnut butcher block 1.5").stock, "walnut butcher block 1.5");
  const b = worldBox(top() as never);
  near(b[4], 29.5, 1e-9, "top underside");
});

test("refused in plain words: 14 ft (a different build), casters (no size in the house docs), a setting it does not have", () => {
  assert.throws(() => build({ size: "14ft" }), (e: unknown) => e instanceof Refusal && /14/.test(e.message));
  assert.throws(() => build({ feet: "casters" }), (e: unknown) => e instanceof Refusal && /caster/i.test(e.message));
  assert.throws(() => build({ height: 30 }), (e: unknown) => e instanceof Refusal && /height/.test(e.message));
  assert.throws(() => table.build({}), (e: unknown) => e instanceof Refusal && /finish/.test(e.message));
});

test("registered: a design file builds through buildDesign", () => {
  const d: Design = { schema: SCHEMA, customer: "House template", job: "Sample", item: "Conference 10ft", version: "v1", qty: 1, template: table.ID, params: { finish: "black-matte" }, overrides: [] };
  assert.equal(table.ID, "table.conference@1");
  assert.ok(buildDesign(d).parts.length > 40);
});

test("customer notes for the approval set: the size, the top, the feet and the finish in plain words, nothing only the shop should see", () => {
  const c = build().customer!;
  assert.ok(c, "the table has customer notes");
  const all = [...c.spec, ...c.confirm].join("\n");
  assert.match(all, /120" L x 42" W x 31" H/);
  assert.match(all, /walnut/i);
  assert.match(all, /leveling feet/i);
  assert.match(all, /Black/i);
  assert.doesNotMatch(all, /Kyle|Brandon|Tone|\bga\b|1\/8|3\/16|\bR\d|cost|price|laser|weld/i);
  assert.ok(!all.includes(String.fromCharCode(0x2014)), "no em dash");
  assert.ok(c.confirm.length >= 3);
});

test("laser names hold nothing a file name cannot (the 10 and 12 ft archway was \"10/12 ft\", a folder; timed run 9 Dec)", () => {
  for (const size of ["8ft", "10ft", "12ft"]) {
    for (const p of build({ size }).parts) if (p.shape === "sheet") assert.doesNotMatch(p.laser, /[\\/:*?"<>|]/, p.laser);
  }
  assert.ok(build().parts.some((p) => p.shape === "sheet" && p.laser === "Conference archway 10 and 12 ft"));
});

// Client W's table (released 12/10, gfd-design-agent client_w_conf_packet.py): the shop's 8 ft base under a custom
// 108 x 38 top in red, a 92 x 26-9/16 subframe, and the 1/4 mounting plates over the pedestals (tables.md, Brandon
// 2026-12-10), drawn with round 1/2 holes (Dave 2026-12-10); the cross pieces beside the plates (Dave 2026-12-11).
export const CLIENT_W = { size: "8ft", finish: "powder-coat", color: "red", top_l: 108, top_w: 38, sub_l: 92, sub_w: 26.578, plate_holes: "round" };

test("Client W: wood 105 x 35 x 1-1/2 inside the 108 x 38 border, 31 high, centred over the 8 ft base", () => {
  const { parts } = build(CLIENT_W);
  const top = worldBox(parts.find((p) => p.role === "top.slab") as never);
  near(top[1] - top[0], 105, 1e-9, "wood length");
  near(top[3] - top[2], 35, 1e-9, "wood width");
  near(top[0], 1.5, 1e-9, "inside the border");
  near(top[5], 31, 1e-9, "height");
  const inner = (k: 1 | 2) => worldBox(parts.find((p) => p.role === `pedestal.${k}.face.inner`) as never);
  near((inner(2)[0] + inner(1)[1]) / 2, 54, 1e-9, "the base centred on the 108 top");
});

test("Client W: the subframe cut list is the packet's saw list (channel 2x 92 and 2x 26-9/16; tube 2x 90, 4x 7, 2x 8-9/16)", () => {
  const lines = cutList(build(CLIENT_W).parts).steel.map((l) => `${l.qty}x ${l.member} ${l.lengthText} ${l.cut}`);
  assert.deepEqual(lines, [
    "2x 2x1 tube 90 90/90",
    "2x 2x1 tube 8-9/16 [8.578] 90/90",
    "4x 2x1 tube 7 90/90",
    "2x 2x1x1/8 channel 92 45/45",
    "2x 2x1x1/8 channel 26-9/16 [26.578] 45/45",
  ]);
  const ch = worldBox(build(CLIENT_W).parts.find((p) => p.role === "subframe.channel.front") as never);
  near(ch[0], 8, 1e-9, "8 in from the left end");
  near(ch[1], 100, 1e-9, "8 in from the right end");
});

test("Client W: two 1/4 mounting plates 24-9/16 x 4, 10 to centre from each subframe end, round 1/2 holes on the pedestal bolts", () => {
  const { parts } = build(CLIENT_W);
  const plates = parts.filter((p) => p.role.startsWith("subframe.plate."));
  assert.equal(plates.length, 2);
  for (const p of plates) {
    assert.ok(p.shape === "sheet");
    if (p.shape !== "sheet") continue;
    assert.equal(p.stock, "plate 1/4");
    near(p.w, 24.578, 1e-9, "plate length = the subframe's inside width");
    near(p.h, 4, 1e-9, "plate width");
    assert.equal(p.holes.length, 2);
    for (const h of p.holes) near(h.d, 0.5, 1e-9, "1/2 hole");
    near(Math.abs(p.holes[1]!.x - p.holes[0]!.x), 14.248, 1e-3, "holes 14-1/4 apart, as the pedestal's top plates");
    assert.ok(!(p.slots ?? []).length, "no slots on Client W");
    const b = worldBox(p as never);
    near(b[4], 27.5, 1e-9, "flush with the subframe's bottom");
    near(b[5], 27.75, 1e-9, "1/4 thick");
    near(b[2], 6.711, 1e-9, "between the channel webs");
  }
  const centres = plates.map((p) => { const b = worldBox(p as never); return (b[0] + b[1]) / 2; }).sort((a, b) => a - b);
  near(centres[0]! - 8, 10, 1e-3, "10 to centre from the left subframe end");
  near(100 - centres[1]!, 10, 1e-3, "10 to centre from the right subframe end");
});

test("the stringers notch 4 x 1/4 over each plate; the cross pieces stand tight beside each plate on the centre side", () => {
  const { parts } = build(CLIENT_W);
  for (const k of ["front", "back"]) {
    const s = parts.find((p) => p.role === `subframe.stringer.${k}`)!;
    assert.ok(s.shape === "linear" && s.features.filter((f) => f.kind === "notch").length === 2, `${k} stringer has 2 notches`);
  }
  for (const k of [1, 2] as const) {
    const plate = worldBox(parts.find((p) => p.role === `subframe.plate.${k}`) as never);
    for (const row of ["front", "mid", "back"]) {
      const c = worldBox(parts.find((p) => p.role === `subframe.cross.${k}.${row}`) as never);
      if (k === 1) near(c[0], plate[1], 1e-9, `pedestal 1 ${row}: against the plate's centre-side edge`);
      else near(c[1], plate[0], 1e-9, `pedestal 2 ${row}: against the plate's centre-side edge`);
    }
  }
});

test("a standard table gets the plates too, with 3/4 x 1-1/4 slots along them (Brandon 2026-12-10)", () => {
  const { parts, notes } = build();
  const plates = parts.filter((p) => p.role.startsWith("subframe.plate."));
  assert.equal(plates.length, 2);
  for (const p of plates) {
    if (p.shape !== "sheet") { assert.fail("a sheet"); continue; }
    near(p.w, 24, 1e-9, "24 long in the 26 subframe");
    assert.equal(p.holes.length, 0);
    assert.equal(p.slots!.length, 2);
    for (const s of p.slots!) { near(s.w, 1.25, 1e-9, "1-1/4 along the plate"); near(s.h, 0.75, 1e-9, "3/4 across"); }
  }
  assert.ok(notes.some((n) => /slots 3\/4 x 1-1\/4/.test(n)));
  assert.ok(!notes.some((n) => /slotted plates/.test(n)), "the plates are no longer waiting on Kyle");
});

test("Client W: red powder coat on every steel part; the customer reads red powder coat and the custom size", () => {
  const { parts, customer } = build(CLIENT_W);
  for (const p of parts.filter((q) => q.shape !== "item" && q.orderedBy === "Kyle or Tone")) { assert.equal(p.finish, "powder-coat", p.name); assert.equal(p.color, "red", p.name); }
  const all = [...customer!.spec, ...customer!.confirm].join("\n");
  assert.match(all, /108" L x 38" W x 31" H/);
  assert.match(all, /red powder coat/);
  assert.doesNotMatch(all, /Kyle|Brandon|Tone|\bga\b|1\/8|3\/16|\bR\d|cost|price|laser|weld/i);
});

test("refused in plain words: a powder coat with no colour, a colour on a house finish, a top shorter than the base, a subframe too short for its plates", () => {
  assert.throws(() => build({ finish: "powder-coat" }), (e: unknown) => e instanceof Refusal && /colour/.test(e.message));
  assert.throws(() => build({ color: "red" }), (e: unknown) => e instanceof Refusal && /powder-coat/.test(e.message));
  assert.throws(() => build({ size: "8ft", top_l: 70 }), (e: unknown) => e instanceof Refusal && /pedestals/.test(e.message));
  assert.throws(() => build({ size: "8ft", sub_l: 70 }), (e: unknown) => e instanceof Refusal && /sub_l/.test(e.message));
  assert.throws(() => build({ sub_w: 18 }), (e: unknown) => e instanceof Refusal && /sub_w/.test(e.message));
  assert.throws(() => build({ plate_holes: "square" }), (e: unknown) => e instanceof Refusal && /slots or round/.test(e.message));
});
