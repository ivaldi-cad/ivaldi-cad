// A bar with an appliance on the room floor never runs a top gusset into the rail, the liner or the sink (step 2.31): it
// builds with every check passing, or it is refused in words with what works.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, buildDesign, cabinet, intentOf, Refusal, SCHEMA, worldBox, type LinearPart } from "@gerarden-cad/core";
import { failed, runChecks } from "../src/index.ts";
import { makers, oddSize, offers, requestedParts, type OddDesign } from "./furniture-maker.ts";

type Bar = Record<string, unknown> & { D: number; bays: { [key: string]: unknown; sink?: { [key: string]: unknown; y: number } }[] };

const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5 };
const fridge = { kind: "fridge", w: 24, h: 34, on_floor: true };
const beside = (second: object, more: object = {}): Bar => ({ W: 61, D: 24, H: 42, back: "open", dividers: true, ...more, bays: [{ w: 28, appliance: fridge }, { w: 23, ...second }] });

const checked = (p: Bar, parts: ReturnType<typeof bar.build>["parts"]) =>
  failed(runChecks(parts, intentOf({ template: bar.ID, params: p }))).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).slice(0, 4).join("; ")}`);
/** The refusal in its own words, or nothing when it builds; what builds passes every check. */
function said(p: Bar): string | undefined {
  let parts;
  try { parts = bar.build(p).parts; } catch (e) { assert.ok(e instanceof Refusal, `${(e as Error).message} ${JSON.stringify(p)}`); return e.message; }
  assert.deepEqual(checked(p, parts), [], JSON.stringify(p));
  return undefined;
}
const inches = (s: string) => s.split("-").map((x) => (x.includes("/") ? Number(x.split("/")[0]) / Number(x.split("/")[1]) : Number(x))).reduce((a, b) => a + b, 0);

/** The bar as the words say to make it, with each named sink place at its near end and at its far end; nothing when no size is named. */
function asSaid(p: Bar, why: string): Bar[] {
  const out = structuredClone(p);
  // A sink with no place at all names no size to build.
  if (!/make the bar at least|"gusset_x"\) at|ut the centre line/.test(why.split(" Then: ").at(-1)!)) return [];
  const deeper = /make the bar at least ([\d/-]+)" deep/.exec(why), centres = /\("gusset_x"\) at (.*?)\.(?: Then:|$)/.exec(why);
  if (deeper) out.D = inches(deeper[1]!);
  if (centres) out.gusset_x = [...centres[1]!.matchAll(/([\d/-]+)"/g)].map((m) => inches(m[1]!));
  const places = [...(why.split(/ut the centre line \("y"\)/)[1] ?? "").matchAll(/sink in bay (\d+) at ([\d/-]+)"(?: to ([\d/-]+)")?/g)];
  if (!deeper && !centres && !places.length) return [];
  return [2, 3].map((end) => {
    const made = structuredClone(out);
    for (const m of places) made.bays[Number(m[1]) - 1]!.sink!.y = inches(m[end] ?? m[2]!);
    return made;
  });
}

test("a back gusset that would run into the depth rail beside the appliance is refused, naming both and centres that work", () => {
  const p = beside({ door: { hinge: "L" } });
  const why = said(p) ?? "";
  assert.match(why, /^The back top gusset at 30-1\/2" would run into the top depth rail at stile 2 beside the fridge in bay 1: put the back gussets' centres \("gusset_x"\) at .*"\.$/);
  for (const made of asSaid(p, why)) assert.equal(said(made), undefined);
});

test("with a sink too, the centres are named and then the sink places, and both ends build", () => {
  const p = beside({ sink: { ...SINK, y: 14 } });
  const why = said(p) ?? "";
  assert.match(why, /depth rail at stile 2 .*\("gusset_x"\) at .*\. Then: The sink in bay 2 .*Put the centre line \("y"\) of the sink in bay 2 at 10-7\/8" to 13-1\/8"\.$/);
  const made = asSaid(p, why);
  assert.equal(made.length, 2);
  for (const q of made) assert.equal(said(q), undefined);
});

test("a back gusset that would run into an enclosure's liner is refused, naming it and centres that work", () => {
  const p: Bar = { W: 69.8125, D: 24, H: 43.3125, back: "open", dividers: true, side_panels: "mesh", bays: [{ w: 30.25, appliance: { kind: "freezer", w: 28.875, h: 34.625, on_floor: true, enclosure: true } }, { w: 27.5625 }] };
  const why = said(p) ?? "";
  assert.match(why, /^The back top gusset at .*" would run into the freezer's right liner in bay 1: put the back gussets' centres/);
  for (const made of asSaid(p, why)) assert.equal(said(made), undefined);
});

test("a bar too shallow for the gussets beside the appliance is refused with the least depth that works", () => {
  const p = (D: number) => beside({ door: { hinge: "L" } }, { D, gusset_x: [12.1875, 25.375, 48.8125] });
  assert.match(said(p(11)) ?? "", /side rail beside the fridge in bay 1 would run into the back top rail.*: make the bar at least 12-7\/8" deep\.$/);
  assert.equal(said(p(12.875)), undefined);
  assert.match(said(p(12.8125)) ?? "", /make the bar at least 12-7\/8" deep/);
});

test("a bar deeper than wide with an appliance on the room floor is refused in words", () => {
  assert.match(said({ W: 32, D: 40, H: 42, back: "open", bays: [{ w: 24, appliance: { kind: "fridge", on_floor: true } }] }) ?? "", /deeper \(40"\) than it is wide \(32"\).*make it at most 32" deep, or ask Dave\.$/);
});

test("an enclosure on a one-bay bar is refused in words (it stopped the builder before)", () => {
  assert.match(said({ W: 41, D: 19.8125, H: 41.25, back: "open", bays: [{ w: 31, appliance: { kind: "freezer", on_floor: true, enclosure: true }, sink: { w: 18, d: 12, h: 2, cutout: [16, 10], y: 10.4375 } }] }) ?? "", /is in an "enclosure".*a one-bay bar is not decided: add a bay beside it, or ask Dave\.$/);
});

test("a front rail too short for its gussets side by side is refused with how much wider it has to be", () => {
  const p = (w: number): Bar => ({ W: 64 + w, D: 24, H: 42, back: "open", dividers: true, bays: [{ w: 27, appliance: { kind: "fridge", on_floor: true } }, { w }, { w: 27, appliance: { kind: "freezer", on_floor: true } }] });
  const why = said(p(8)) ?? "";
  const wider = /^The front rail over bay 2 is .*too short for its 3 top gussets side by side \(R17\): make it at least ([\d/-]+)" wider/.exec(why);
  assert.ok(wider, why);
  assert.doesNotMatch(said(p(8 + inches(wider[1]!))) ?? "", /too short/);
});

test("a hutch over an appliance on the room floor is refused in words, and what follows leaving it out is said too", () => {
  const p = beside({ door: { hinge: "L" } }, { hutch: { d: 8, h: 66, shelves: [54] } });
  const why = said(p) ?? "";
  assert.match(why, /hutch over an appliance on the room floor is not decided: leave "hutch" out, or ask Dave\. Then: .*"gusset_x"/);
  const { hutch: _h, ...without } = p;
  for (const made of asSaid(without as Bar, why)) assert.equal(said(made), undefined);
});

/** A sink in bay 1 and a fridge on the floor in bay 2: the three front gussets go on the left side rail; the fridge's is on the right. */
const movedBar: Bar = { W: 60, D: 32, H: 41, back: "open", dividers: true, gusset_x: [12, 31.875, 48], bays: [{ w: 23, sink: SINK, door: { hinge: "L" } }, { w: 27, appliance: { kind: "fridge", on_floor: true } }] };
const gussets = (p: Bar) => bar.build(p).parts.map((x) => x.role).filter((r) => r.includes("gusset"));

test("a front gusset a sink moved on to the side rail stays there, off the sink", () => {
  assert.equal(said(movedBar), undefined);
  assert.ok(gussets(movedBar).includes("top.gusset.side.L.1") && !gussets(movedBar).includes("top.gusset.front.1"), gussets(movedBar).join(" "));
});

test("with a sink at each end and the appliance between them, each moved gusset counts on the front rail on its side", () => {
  const sink = { w: 23, sink: SINK, door: { hinge: "L" } };
  const p: Bar = { W: 87, D: 32, H: 41, back: "open", dividers: true, gusset_x: [12, 31.875, 55.125, 75], bays: [sink, { w: 27, appliance: { kind: "fridge", on_floor: true } }, sink] };
  const why = said(p);
  const built = why === undefined ? [p] : asSaid(p, why);
  assert.ok(built.length, why);
  for (const made of built) {
    assert.equal(said(made), undefined);
    assert.equal(gussets(made).filter((r) => /^top\.gusset\.side\.[LR]\./.test(r)).length, 6, gussets(made).join(" "));
  }
});

test("R17 goes by the rail: the appliance's gusset off its 8, a front gusset missing, both at once, or no sink in the piece, each fails", () => {
  type Parts = ReturnType<typeof bar.build>["parts"];
  const r17 = (change: (ps: Parts) => Parts) => {
    const c = runChecks(change(bar.build(movedBar).parts), intentOf({ template: bar.ID, params: movedBar })).find((x) => x.rule === "R17")!;
    return c.state === "PASS" ? [] : c.parts ?? [];
  };
  const drop = (role: string) => (ps: Parts) => ps.filter((p) => p.role !== role);
  const back = (role: string, by: number) => (ps: Parts) => ps.map((p) => (p.role === role && p.shape === "sheet" ? { ...p, place: { ...p.place, o: [p.place.o[0], p.place.o[1] + by, p.place.o[2]] as [number, number, number] } } : p));
  assert.deepEqual(r17((ps) => ps), []);
  assert.match(r17(back("top.gusset.side.R", 1)).join(), /Side R: centred 9\.000 back .*wanted 8\.000/);
  assert.deepEqual(r17(drop("top.gusset.side.L.2")), ["2 on the front rail, 3 wanted"]);
  // Both at once: the misplaced appliance gusset must not stand in for the missing front one.
  const both = r17((ps) => back("top.gusset.side.R", 8)(drop("top.gusset.side.L.2")(ps)));
  assert.match(both.join(), /Side R: centred 16\.000 back .*wanted 8\.000/);
  assert.ok(both.includes("2 on the front rail, 3 wanted"), both.join("; "));
  assert.match(r17((ps) => ps.filter((p) => !p.role.startsWith("sink."))).join(), /Side L.*on a side rail with no sink in the piece/);
});

test("a gusset on a side rail counts only beside the sink it stands clear of (review of step 2.31)", () => {
  type Parts = ReturnType<typeof bar.build>["parts"];
  /** A front gusset turned on to the side rail on one side, as the template places a moved one, 8-3/16 back. */
  const onSide = (ps: Parts, from: number, side: "L" | "R"): Parts => {
    const rail = worldBox(ps.find((p) => p.role === `side.rail.${side}.top`) as LinearPart), into = side === "L" ? 1 : -1;
    return ps.map((p) => (p.role === `top.gusset.front.${from}` && p.shape === "sheet"
      ? { ...p, role: `top.gusset.side.${side}.9`, place: { o: [(side === "L" ? rail[1] : rail[0]) + into * p.h, 8.1667 + (into * p.w) / 2, p.place.o[2]] as [number, number, number], x: [0, -into, 0] as [number, number, number], y: [-into, 0, 0] as [number, number, number] } }
      : p));
  };
  const r17 = (template: typeof bar | typeof cabinet, p: Bar | Record<string, unknown>, from: number, side: "L" | "R") =>
    runChecks(onSide(template.build(p).parts, from, side), intentOf({ template: template.ID, params: p })).find((x) => x.rule === "R17")!;
  const no = (c: ReturnType<typeof r17>) => {
    assert.equal(c.state, "FAIL", c.measured);
    assert.match(c.parts!.join("; "), new RegExp(`on a side rail with no sink beside it.*2 on the front.*rail, 3 wanted|2 on the front.*rail, 3 wanted`));
    assert.match(c.parts!.join("; "), /no sink beside it/);
  };
  const s = { w: 23, sink: { ...SINK, y: 13 }, door: { hinge: "L" } }, floor = { w: 27, appliance: { kind: "fridge", on_floor: true } };
  // A sink only in the middle bay, a fridge at the right, then at the left.
  const mid = (bays: object[], gusset_x: number[]) => ({ W: 85, D: 32, H: 41, back: "open", dividers: true, gusset_x, bays }) as unknown as Bar;
  no(r17(bar, mid([{ w: 23, door: { hinge: "L" } }, s, floor], [12, 33, 56.875, 74]), 1, "L"));
  no(r17(bar, mid([floor, s, { w: 23, door: { hinge: "L" } }], [11, 28.125, 52, 73]), 3, "R"));
  // Two sinks, in the left and the middle bay: only the left side rail has one beside it.
  const two = { W: 83, D: 32, H: 36, back: "open", side_panels: "mesh", dividers: true, bays: [s, s, { w: 23 }] };
  assert.equal(r17(cabinet, two, 1, "L").state, "PASS");
  assert.equal(r17(cabinet, two, 4, "R").state, "FAIL");
  assert.match(r17(cabinet, two, 4, "R").parts!.join("; "), /no sink beside it.*3 on the front rail, 4 wanted/);
  // And mirrored.
  const right = { ...two, bays: [{ w: 23 }, s, s] };
  assert.equal(r17(cabinet, right, 4, "R").state, "PASS");
  assert.match(r17(cabinet, right, 1, "L").parts!.join("; "), /no sink beside it/);
  // Two sinks, both in middle bays, a fridge at the right.
  const inner = { W: 110, D: 32, H: 41, back: "open", dividers: true, bays: [{ w: 23 }, s, s, floor] };
  assert.equal(r17(bar, inner, 1, "L").state, "FAIL");
  assert.match(r17(bar, inner, 1, "L").parts!.join("; "), /no sink beside it/);
});

test("a saved move of the gusset in the way opens the design, and the overlap check judges it", () => {
  const p = beside({ door: { hinge: "L" } });
  const opened = (dx: number) => buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: bar.ID, params: p, overrides: [{ part: "top.gusset.back.2", move: [dx, 0, 0], why: "clears" }] }).parts;
  assert.deepEqual(checked(p, opened(-3)), []);
  assert.match(checked(p, opened(0.0625)).join(), /No two parts overlap/);
});

test("the test maker puts appliances on the floor beside sinks, some that fit and some refused, and every size the words name builds", () => {
  let fit = 0, refused = 0, named = 0;
  const { aBar } = makers(20261224);
  for (let i = 0; i < 100; i++) {
    const p = aBar() as Bar;
    if (!p.bays.some((b) => b.sink)) continue;
    const why = said(p);
    if (why === undefined) { fit++; continue; }
    refused++;
    const made = asSaid(p, why);
    if (made.length) named++;
    for (const q of made) assert.equal(said(q), undefined, `after: ${why}`);
  }
  assert.ok(fit >= 5 && refused >= 20 && named >= 20, `${fit} fit, ${refused} refused, ${named} named a size`);
});

test("E16: a plank floor stops beside the appliance, with no ledger in its opening (2.42)", () => {
  const p = beside({}, { floor: "plank", gusset_x: [12.1875, 25.375, 48.8125] });
  assert.equal(said(p), undefined);
  const ps = bar.build(p).parts;
  assert.ok(!ps.some((x) => x.role === "floor.1" || x.role.startsWith("ledger.1.floor.")));
  assert.equal(ps.filter((x) => x.role.startsWith("ledger.2.floor.")).length, 4);
});

const led = { driver: { x: 6, y: 6, z: 1 }, switch: { x: 8, y: 8, z: 1 } };
const manual = [12.1875, 25.375, 48.8125];
const enclosed = { w: 28, appliance: { ...fridge, enclosure: true } };

test("E16: the offered appliance height starts on the plank, including the restored frame (2.42)", () => {
  const p = { W: 34, D: 24, H: 36, back: "open", floor: "plank", bays: [{ w: 28, appliance: fridge }] };
  const why = said(p) ?? "";
  const [q] = offers(p, why);
  assert.ok(q);
  const parts = bar.build(q).parts;
  const z = (role: string) => worldBox(parts.find((part) => part.role === role) as LinearPart);
  assert.equal(z("face.rail.top")[4] - z("floor.1")[5], fridge.h);
  assert.match(said({ ...q, H: q.H - 1 / 16 }) ?? "", /make the bar at least/);
  assert.deepEqual(checked(q, parts), []);
});

for (const [kind, seed, issue, words] of [
  ["bar", 24305, "a depth rail, a low shelf and a sink on another gusset", /depth rail.*"gusset_x".*shelf.*centre line \("y"\)/],
  ["cabinet", 24209, "a front gusset with no room on the side and a low shelf", /shelf.*front gusset.*centre line \("y"\)/],
  ["bar", 24547, "a middle sink on a front gusset", /middle bay.*centre line \("y"\)/],
  ["cabinet", 24278, "a sink squeezed between the top light and a back gusset", /back top gusset.*"top".*centre line \("y"\)/],
  ["bar", 25371, "a light and a back gusset both in the bowl above a low shelf", /shelf.*back top gusset.*centre line \("y"\)/],
  ["bar", 24279, "every bay on the room floor in a bar deeper than wide", /front rails.*"on_floor"/],
] as const) test("E05, E47: every offer builds for " + issue, () => {
  const t = kind === "bar" ? bar : cabinet, p = oddSize(kind, seed, "original");
  let why = "";
  try { t.build(p); } catch (e) { assert.ok(e instanceof Refusal); why = e.message; }
  assert.match(why, words);
  const edits = offers(p, why);
  assert.ok(edits.length);
  for (const q of edits) {
    const parts = t.build(q).parts;
    assert.deepEqual(failed(runChecks(parts, intentOf({ template: t.ID, params: q }))), [], why);
  }
});

test("E05: the top light cannot cross a depth rail or liner, but a shelf run fits (2.42)", () => {
  for (const enclosure of [false, true]) {
    const p = beside({ shelves: [16] }, { lights: led, gusset_x: manual });
    if (enclosure) { p.W = 63; p.bays[0] = enclosed; }
    const why = said(p) ?? "";
    assert.match(why, enclosure ? /LED.*liner.*"runs".*16/ : /LED.*depth rail.*"runs".*16/);
    assert.equal(said({ ...p, lights: { ...led, runs: [16] } }), undefined);
    assert.match(said({ ...p, lights: { ...led, runs: ["top"] } }) ?? "", /leave "lights" out/);
    assert.equal(said({ ...p, lights: undefined }), undefined);
  }
});

test("E05: a closed back covers the enclosure vents, the same size with an open back builds (2.42)", () => {
  const p = { ...beside({}, { W: 63, gusset_x: manual }), bays: [enclosed, { w: 23 }] };
  assert.match(said({ ...p, back: "closed" }) ?? "", /backer.*vented back panel.*bay 1.*"open"/);
  assert.equal(said(p), undefined);
});

test("E05: the divider beside an enclosure cannot share the next appliance's bottom depth rail (2.42)", () => {
  const p = { W: 91, D: 24, H: 42, back: "open", dividers: true, gusset_x: [12, 27, 52, 78],
    bays: [enclosed, { w: 26, appliance: fridge }, { w: 23 }] };
  assert.match(said(p) ?? "", /divider.*bottom depth rail.*bay 2.*"on_floor".*91"/);
  assert.equal(said({ ...p, bays: [enclosed, { w: 26, appliance: { ...fridge, on_floor: false } }, { w: 23 }] }), undefined);
});

test("E05, E47: every bay on the room floor leaves no face rails, including two enclosures on one back stile (2.42)", () => {
  for (const [W, bays] of [[34, [{ w: 28, appliance: fridge }]], [64, [{ w: 28, appliance: fridge }, { w: 28, appliance: fridge }]], [68, [enclosed, enclosed]]] as const) {
    const p = { W, D: 24, H: 36, back: "open", dividers: bays.length > 1, bays: [...bays] };
    const why = said(p) ?? "";
    assert.match(why, bays[0] === enclosed ? /back bottom rail.*back stile/ : /front rails/);
    const size = /([\d/-]+)" wide.*?([\d/-]+)" tall/.exec(why);
    assert.ok(size, why);
    assert.equal(said({ ...p, W: inches(size[1]!), H: inches(size[2]!), bays: bays.map(() => ({ w: 28, appliance: { ...fridge, on_floor: false } })) }), undefined, why);
  }
});

const single = { W: 34, D: 24, H: 36, back: "open", bays: [{ w: 24, door: { hinge: "L" } }], shelf: "steel" };

function cabinetEdits(p: OddDesign, words: RegExp) {
  let why = "";
  try { cabinet.build(p); } catch (e) { assert.ok(e instanceof Refusal); why = e.message; }
  assert.match(why, words);
  const choices = offers(p, why);
  assert.ok(choices.length);
  for (const q of choices) {
    const parts = cabinet.build(q).parts;
    assert.deepEqual(failed(runChecks(parts, intentOf({ template: cabinet.ID, params: q }))), [], why);
  }
  return choices;
}

test("a middle sink with no clear centre line gets four tested R17 gusset centres, even with a low shelf", () => {
  for (const shelves of [[], [4.25]]) {
    const p = { W: 82, D: 21, H: 36, back: "open", side_panels: "mesh", dividers: true,
      bays: [{ w: 22, shelves }, { w: 24, sink: SINK }, { w: 22 }] };
    for (const q of cabinetEdits(p, /front gusset.*bay 2.*"gusset_x"/)) {
      assert.ok(Array.isArray(q.gusset_x) && q.gusset_x.length === 4);
      assert.equal(q.D, p.D);
      assert.deepEqual(q.bays[1]!.sink, SINK);
    }
  }
});

test("when even the gussets cannot fit beside the sink, name a tested front-to-back size and its cut-out", () => {
  const p = { ...single, D: 20, bays: [{ w: 24, sink: { ...SINK, w: 24, y: 10 } }] };
  for (const q of cabinetEdits(p, /less front to back.*"d".*cut-out/)) {
    assert.equal(q.D, p.D);
    assert.equal(q.bays[0]!.sink!.h, SINK.h);
    assert.ok(q.bays[0]!.sink!.d! < SINK.d);
  }
});

test("the shelf carrying the catch needs room for the magnet under the top rail", () => {
  for (const h of [33.3125, 33.375, 33.4375, 33.5]) {
    const options = cabinetEdits({ ...single, shelves: [h] }, /door catch.*top rail.*to 33-1\/4"/);
    assert.ok(options.some((q) => q.shelves?.includes(33.25)));
  }
  for (const p of [{ ...single, shelves: [33.25] }, { ...single, shelves: [18, 33.5] },
    { ...single, shelf: "wood", shelves: [33.5] }, { ...single, bays: [{ w: 24 }], shelves: [33.5] }]) {
    assert.deepEqual(failed(runChecks(cabinet.build(p).parts, intentOf({ template: cabinet.ID, params: p }))), []);
  }
});

test("a shallow case names the depth that fits the shelf light ahead of the back ledger", () => {
  const p = { ...single, shelves: [16], lights: led };
  for (const D of [8, 8.0625, 8.125, 8.1875, 8.4375])
    cabinetEdits({ ...p, D }, /LED.*back ledger.*8-1\/2" deep/);
  for (const q of [{ ...p, D: 8.5 }, { ...p, D: 8.125, lights: undefined }])
    assert.deepEqual(failed(runChecks(cabinet.build(q).parts, intentOf({ template: cabinet.ID, params: q }))), []);
});

for (const [what, covered] of [
  ["minimum depth", (p: OddDesign) => p.D === 8],
  ["sink under 22 deep", (p: OddDesign) => p.D < 22 && p.bays.some((b) => b.sink)],
  ["shelf under the top rail", (p: OddDesign) => [p, ...p.bays].some((b) => b.shelves?.some((h) => h >= p.H - 2.6875))],
  ["drawer", (p: OddDesign) => p.bays.some((b) => b.drawers)],
] as const) test("the odd-size sweep tries " + what, () => {
  for (const kind of ["bar", "cabinet"] as const) {
    let seen = false;
    for (let seed = 24200; seed < 27200 && !seen; seed++) seen = covered(oddSize(kind, seed));
    assert.ok(seen, kind);
  }
});

// No door here. Its magnet would give away the missing shelf to R59.
const lit = { ...single, bays: [{ w: 24 }], shelves: [16], lights: led };
test("the sweep spots a missing shelf even when its ledgers and light disappear with it", () => {
  const parts = cabinet.build(lit).parts;
  const lost = parts.filter((p) => !/^(shelf|ledger|light\.run)\.1\.1/.test(p.role));
  assert.match(requestedParts(lit, lost).join(), /shelf\.1\.1/);
  assert.deepEqual(requestedParts(lit, parts), []);
});

test("the sweep spots a top light with no length", () => {
  const parts = cabinet.build(lit).parts;
  const top = parts.find((p) => p.role === "light.run.top")!;
  assert.ok(top.shape === "item" && top.bodies?.length);
  for (const body of top.bodies) body.box = [body.box[0], body.box[0], body.box[2], body.box[3], body.box[4], body.box[5]];
  assert.match(requestedParts(lit, parts).join(), /light\.run\.top/);
});

test("the sweep asks for each door, drawer and sink", () => {
  const p = { ...single, W: 86, dividers: true, bays: [...single.bays, { w: 24, drawers: { faces: [7, 22.5] } }, { w: 24, sink: { ...SINK, y: 12 } }] };
  const parts = cabinet.build(p).parts;
  for (const role of ["door.1", "drawer.2-2", "sink.1"])
    assert.ok(requestedParts(p, parts.filter((part) => !part.role.startsWith(role))).some((s) => s.includes(role)));
  assert.deepEqual(requestedParts(p, parts), []);
});

const onlyDrawers = { ...beside({ drawers: { faces: [7, 28.5] } }, { gusset_x: manual }), W: 61, H: 42 };
test("R42: the drawer bay and a fridge on the room floor need no floor panels", () => {
  const seed = oddSize("bar", 24278);
  let why = "";
  try { bar.build(seed); } catch (e) { assert.ok(e instanceof Refusal); why = e.message; }
  assert.match(why, /"gusset_x"/);
  for (const p of [onlyDrawers, ...offers(seed, why)]) {
    const parts = bar.build(p).parts;
    assert.ok(!parts.some((part) => part.role.startsWith("floor.")));
    assert.deepEqual(checked(p, parts), []);
  }
});

test("R42: removing the only required floor still fails in a mixed bar, under a fridge or under shelves", () => {
  const mixed = { ...onlyDrawers, W: 87, bays: [...onlyDrawers.bays, { w: 24 }], gusset_x: [12, 25, 48, 70] };
  for (const [t, p] of [[bar, mixed], [bar, { ...single, bays: [{ w: 24, appliance: { ...fridge, w: 20, h: 25, on_floor: false } }] }],
    [cabinet, { ...single, bays: [{ w: 24 }], shelves: [16] }]] as const) {
    const intent = intentOf({ template: t.ID, params: p });
    assert.ok(intent.expects.includes("floor"));
    const parts = t.build(p).parts;
    assert.deepEqual(failed(runChecks(parts, intent)), []);
    const missing = parts.filter((part) => !part.role.startsWith("floor."));
    assert.equal(missing.length, parts.length - 1);
    assert.ok(failed(runChecks(missing, intent)).some((c) => c.rule === "R42" && c.measured.includes("no floor")));
  }
  for (const on_floor of [undefined, false, 1, "true"])
    assert.ok(intentOf({ template: bar.ID, params: { bays: [{ appliance: { on_floor } }] } }).expects.includes("floor"));
});

test("R17: an appliance gusset past the end of its rail needs a deeper bar, including a shelf light", () => {
  for (const p of [{ ...beside({}, { gusset_x: manual }), W: 61, H: 42, D: 8 }, oddSize("bar", 26271)]) {
    const why = said(p) ?? "";
    assert.match(why, /gusset.*rail.*make the bar at least 12-7\/8" deep/);
    for (const q of offers(p, why)) assert.equal(said(q), undefined, why);
  }
});

test("R17: a hand layout can keep the same sink by turning the end gussets onto the side rails", () => {
  const p = { ...single, D: 21, bays: [{ w: 24, sink: { ...SINK, y: 10 } }] };
  const parts = cabinet.build({ ...p, gusset_x: [5, 9, 25] }).parts;
  assert.deepEqual(failed(runChecks(parts, intentOf({ template: cabinet.ID, params: p }))), []);
  for (const q of cabinetEdits(p, /front gusset.*"gusset_x"/)) {
    assert.deepEqual(q.bays, p.bays);
    assert.ok(Array.isArray(q.gusset_x) && q.gusset_x.length === 3);
  }
});

test("the sweep requires the switch, driver and each requested light run", () => {
  const parts = cabinet.build(lit).parts;
  for (const role of ["light.driver", "light.switch", "light.run.1.1", "light.run.top"])
    assert.ok(requestedParts(lit, parts.filter((p) => p.role !== role)).some((s) => s.includes(role)), role);
});

test("a shallow sink beside a floor appliance gets one tested back layout, even with a second clash at the depth rail", () => {
  for (const gusset_x of [undefined, manual]) {
    const p = { ...beside({ sink: { ...SINK, y: 11 } }, { D: 21, gusset_x }), W: 61, H: 42 };
    assert.equal(said({ ...p, gusset_x: [8, 14, 20] }), undefined);
    const why = said(p) ?? "";
    assert.match(why, /back top gusset.*"gusset_x"/);
    assert.equal(why.match(/"gusset_x"/g)?.length, 1);
    assert.doesNotMatch(why, /less front to back/);
    for (const q of offers(p, why)) {
      assert.deepEqual(q.bays, p.bays);
      assert.equal(said(q), undefined);
    }
  }
});

test("R42: a minimum-depth case needs positive end ledgers on shelves and plank floors", () => {
  for (const p of [oddSize("cabinet", 26198), { ...single, D: 8, floor: "plank" }]) {
    for (const q of cabinetEdits(p, /end ledger would have no length.*8-1\/16" deep/)) {
      const ledgers = cabinet.build(q).parts.filter((part) => part.role.startsWith("ledger."));
      assert.equal(ledgers.length, 4);
      assert.ok(ledgers.every((part) => part.shape === "linear" && part.length > 0));
    }
  }
  // The minimum itself still works with a steel floor and no ledgers.
  const plain = { ...single, D: 8 };
  assert.deepEqual(failed(runChecks(cabinet.build(plain).parts, intentOf({ template: cabinet.ID, params: plain }))), []);
});
