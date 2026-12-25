// Nothing under a sink's bowl runs into it (step 2.33): a shelf, the floor or the LED strip under the top. The design builds
// with every check passing, or it is refused in words with what works.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, buildDesign, cabinet, intentOf, Refusal, SCHEMA } from "@gerarden-cad/core";
import { failed, runChecks } from "../src/index.ts";
import { makers } from "./furniture-maker.ts";

type Design = Record<string, unknown>;
type Template = typeof cabinet | typeof bar;

const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 11.25 };
/** A cabinet as short as a vanity's base: one door bay with a sink, its bowl down to 8-5/8. */
const low = (more: Design = {}, sink: object = {}): Design => ({ W: 32.4375, D: 24, H: 17.375, back: "open", side_panels: "mesh", bays: [{ w: 22.4375, door: { hinge: "L" }, sink: { ...SINK, ...sink } }], ...more });

const problems = (template: Template, p: Design, parts: ReturnType<typeof cabinet.build>["parts"]) =>
  failed(runChecks(parts, intentOf({ template: template.ID, params: p }))).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).slice(0, 4).join("; ")}`);
/** The refusal in its own words, or nothing when it builds; what builds passes every check. */
function said(p: Design, template: Template = cabinet): string | undefined {
  let parts;
  try { parts = template.build(p).parts; } catch (e) { assert.ok(e instanceof Refusal, `${(e as Error).message} ${JSON.stringify(p)}`); return e.message; }
  assert.deepEqual(problems(template, p, parts), [], JSON.stringify(p));
  return undefined;
}
const inches = (s: string) => s.split("-").map((x) => (x.includes("/") ? Number(x.split("/")[0]) / Number(x.split("/")[1]) : Number(x))).reduce((a, b) => a + b, 0);
/** The first and last of the sizes some words give. */
const ends = (words: string) => { const at = [...words.matchAll(/([\d./-]+)"/g)].map((m) => inches(m[1]!)); return [at[0]!, at.at(-1)!] as const; };
/** The shelf heights a refusal names, lowest and highest. */
const heights = (why: string) => ends(/top at (.*?)(?: \(at least|, or leave)/.exec(why)?.[1] ?? "");

test("a shelf that would run into the bowl above it is refused, naming both and the heights that work (step 2.33)", () => {
  const p = (h: number) => ({ W: 32.4375, D: 28.3125, H: 17.375, back: "open", bays: [{ w: 22.4375, door: { hinge: "L" }, sink: { ...SINK, faucet: { holes: 3, d: 1.375, spread: 8 }, about: "front overflow, no faucet hole" } }],
    finish: "black-matte", panel_wood: "white oak 3/4", side_panels: "mesh", shelves: [h], hutch: { d: 8.9375, h: 36.4375, shelves: [27.375] } });
  assert.equal(said(p(9.375)), 'The shelf at 9-3/8" would run into the sink in bay 1, whose bowl comes down to 8-5/8" up: put the shelf\'s top at 5-1/16" to 8-5/8", or leave it out.');
  for (let h = 5.0625; h <= 8.625; h += 0.0625) assert.equal(said(p(h)), undefined, `shelf at ${h}`);
  // As little as the overlap check counts is refused too.
  assert.match(said(p(8.626)) ?? "", /^The shelf at 8\.626" would run into/);
});

test("two shelves in the bowl are refused together, and heights from the range build, the named distance apart (step 2.33)", () => {
  for (const shelf of ["steel", "wood"]) {
    const why = said(low({ H: 30, shelf, shelves: [23, 26] })) ?? "";
    assert.match(why, /^The shelves at 23" and 26" would run into the sink in bay 1, whose bowl comes down to 21-1\/4" up: put each one's top at .*\(at least [\d/-]+" apart\)/, why);
  }
  const why = said(low({ H: 24, shelves: [16, 20] })) ?? "";
  const [lo, hi] = heights(why), apart = inches(/at least ([\d/-]+)" apart/.exec(why)![1]!);
  for (const shelves of [[lo, lo + apart], [hi - apart, hi]]) assert.equal(said(low({ H: 24, shelves })), undefined, `${shelves} after: ${why}`);
});

test("where only one of two shelves fits under a bowl, the words say so, and one kept there builds (step 2.33)", () => {
  const p = (shelves: number[]) => low({ shelves }, { h: 10.3125 });
  const why = said(p([9, 13])) ?? "";
  assert.equal(why, 'The shelves at 9" and 13" would run into the sink in bay 1, whose bowl comes down to 5-9/16" up: there is room under it for only one, so keep one with its top at 5-1/16" to 5-9/16", or leave them out.');
  for (const h of heights(why)) assert.equal(said(p([h])), undefined, `${h}`);
});

test("a shelf across bays with no divider, and one behind a divider, are each held under their sink (step 2.33)", () => {
  const two = (dividers: boolean): Design => ({ W: 58, D: 24, H: 30, back: "closed", dividers,
    bays: [{ w: 23, door: { hinge: "L" }, sink: SINK, ...(dividers && { shelves: [24] }) }, { w: 23, door: { hinge: "R" }, ...(dividers && { shelves: [24] }) }],
    ...(!dividers && { shelves: [24] }) });
  assert.match(said(two(false)) ?? "", /^The shelf at 24" would run into the sink in bay 1, whose bowl comes down to 21-1\/4" up/);
  // Behind the divider the second bay's shelf stays where it is: only the one under the sink is named.
  const why = said(two(true)) ?? "";
  assert.match(why, /^The shelf at 24" would run into the sink in bay 1/);
  const [lo, hi] = heights(why);
  for (const h of [lo, hi]) {
    const p = two(true);
    (p.bays as { shelves: number[] }[])[0]!.shelves = [h];
    assert.equal(said(p), undefined, `${h} after: ${why}`);
  }
});

test("a door catch that stays put does not rule out another bay's shelf heights (step 2.33)", () => {
  // Bay 2's catch closes on its shelf in the bowl and is in the top rail: that was counted against every height for bay 1.
  const p = (a: number, b: number): Design => ({ W: 59.625, D: 27, H: 22.3125, back: "closed", side_panels: "mesh", dividers: true, bays: [
    { w: 22.875, sink: { w: 18.625, d: 12.3125, h: 7.8125, cutout: [15.625, 10.3125], y: 9.4375 }, shelves: [a] },
    { w: 24.75, door: { hinge: "L" }, sink: { w: 18.625, d: 13.875, h: 4.625, cutout: [15.625, 11.875], y: 14 }, shelves: [b] }] });
  const why = said(p(16.375, 19.6875)) ?? "";
  const ranges = [...why.matchAll(/shelf's top at ([\d/-]+)" to ([\d/-]+)"/g)].map((m) => inches(m[2]!));
  assert.equal(ranges.length, 2, why);
  assert.equal(said(p(ranges[0]!, ranges[1]!)), undefined, why);
});

test("a lit shelf is moved with its light run (step 2.33)", () => {
  const lit = (h: number, runs: unknown[]): Design => low({ H: 30, shelves: [h], lights: { runs, driver: { x: 3, y: 18, z: 28 }, switch: { x: 3, y: 4, z: 28 } } }, { y: 12 });
  const why = said(lit(24, ["top", 24])) ?? "";
  assert.match(why, /^The shelf at 24" would run into/, why);
  const [lo, hi] = heights(why);
  for (const h of [lo, hi]) assert.equal(said(lit(h, ["top", h])), undefined, `${h} after: ${why}`);
});

test("the advice for a lit shelf names the change to the lights' runs too (review of step 2.33)", () => {
  const lit = (h: number | undefined, runs: unknown[]): Design => low({ H: 30, ...(h !== undefined && { shelves: [h] }), lights: { runs, driver: { x: 3, y: 18, z: 28 }, switch: { x: 3, y: 4, z: 28 } } }, { y: 12 });
  const why = said(lit(24, ["top", 24])) ?? "";
  assert.match(why, / Change the lights' "runs" too: the new height in place of 24", or take 24" out with the shelf\.$/, why);
  for (const h of heights(why)) assert.equal(said(lit(h, ["top", h])), undefined, `${h} after: ${why}`);
  assert.equal(said(lit(undefined, ["top"])), undefined);
});

test("where no height on a 1/16 is clear, the range that is clear is named (review of step 2.33)", () => {
  const p = (h: number) => low({ shelves: [h] }, { h: 10.814 });
  assert.equal(said(p(5.0605)), undefined);
  const why = said(p(9)) ?? "";
  const range = /whose bowl comes down to 5\.061" up: no height on a 1\/16 is clear of everything, only ([\d.]+)" to ([\d.]+)", so leave it out, or pick a shallower sink\.$/.exec(why);
  assert.ok(range, why);
  const [lo, hi] = [Number(range[1]), Number(range[2])];
  assert.ok(lo <= 5.0605 && hi >= 5.0605 && hi - lo < 1 / 16, why);
  for (const h of [lo, hi]) assert.equal(said(p(h)), undefined, `${h} after: ${why}`);
});

test("the advice for a shelf or a floor says what is still wrong once it is taken (review of step 2.33)", () => {
  const strip = /That clears the (shelf|floor), but still wrong: The LED strip under the top would run through the sink in bay 1 \(or leave "top" out of the lights' "runs"\)\.$/;
  const lit = (more: Design, sink: object = {}): Design => low({ H: 30, lights: { runs: "all", driver: { x: 3, y: 18, z: 28 }, switch: { x: 3, y: 4, z: 28 } }, ...more }, { y: 10, ...sink });
  const why = said(lit({ shelves: [24] })) ?? "";
  assert.match(why, /^The shelf at 24" would run into/, why);
  assert.match(why, strip);
  for (const h of heights(why)) assert.match(said(lit({ shelves: [h] })) ?? "", /^The LED strip under the top/, `${h} after: ${why}`);
  const floor = said(lit({ H: 17.375, shelves: [] , lights: { runs: ["top"], driver: { x: 3, y: 18, z: 15 }, switch: { x: 3, y: 4, z: 15 } } }, { h: 12 })) ?? "";
  assert.match(floor, /^The sink in bay 1 is 12" deep and would run into the floor under it.*That clears the floor, but still wrong: The LED strip under the top/, floor);
});

// Wide of the mark either way: 2.8 s before the ends came from the boxes, under 0.1 s since.
test("a refusal on a cabinet with three sinks is answered inside a second (review of step 2.33)", () => {
  const bay = { w: 26, door: { hinge: "L" }, sink: { ...SINK, y: 12 }, shelves: [28, 32, 36] };
  const p: Design = { W: 92, D: 32, H: 44, back: "open", dividers: true, lights: { runs: "all", driver: { x: 3, y: 4, z: 40 }, switch: { x: 5, y: 4, z: 40 } }, bays: [bay, bay, bay] };
  const from = performance.now();
  assert.throws(() => cabinet.build(p), /The shelf at 36" would run into the sink in bay 3/);
  assert.ok(performance.now() - from < 1000, `${Math.round(performance.now() - from)} ms`);
});

test("a sink so deep it reaches the floor is refused, with the case height and the sink depth that work (step 2.33)", () => {
  for (const [floor, up] of [["steel", "4"], ["plank", "4-3/4"]] as const) {
    const p = (H: number, h: number) => low({ H, floor }, { h });
    const why = said(p(17.375, 12)) ?? "";
    assert.equal(why, floor === "steel"
      ? 'The sink in bay 1 is 12" deep and would run into the floor under it, whose top is 4" up: make the case at least 17-1/2" tall, or pick a sink at most 11-7/8" deep.'
      : 'The sink in bay 1 is 12" deep and would run into the floor under it, whose top is 4-3/4" up: make the case at least 18-1/4" tall, or pick a sink at most 11-1/8" deep.', `${floor} ${up}`);
    const tall = inches(/at least ([\d/-]+)" tall/.exec(why)![1]!), deep = inches(/at most ([\d/-]+)" deep/.exec(why)![1]!);
    assert.equal(said(p(tall, 12)), undefined);
    assert.equal(said(p(17.375, deep)), undefined);
  }
});

test("the LED strip under the top never runs through a sink: the places that work are named (step 2.33)", () => {
  const lit = (y: number, runs: unknown = "all"): Design => low({ H: 30, lights: { runs, driver: { x: 3, y: 18, z: 28 }, switch: { x: 3, y: 4, z: 28 } }, shelves: [12] }, { y });
  const why = said(lit(10)) ?? "";
  assert.match(why, /^The LED strip under the top would run through the sink in bay 1 \(or leave "top" out of the lights' "runs"\): Put the centre line \("y"\) of the sink in bay 1 at .*"\.$/);
  for (const y of ends(why.split("sink in bay 1 at ")[1]!)) assert.equal(said(lit(y)), undefined, `${y} after: ${why}`);
  assert.equal(said(lit(10, [12])), undefined);
});

test("E05: leaving out the last light run means omitting lights, even after a shelf edit (2.42)", () => {
  const lights = { runs: ["top"], driver: { x: 3, y: 18, z: 28 }, switch: { x: 3, y: 4, z: 28 } };
  for (const shelves of [[], [4.25]]) {
    const why = said(low({ H: 30, lights, shelves }, { y: 10 })) ?? "";
    assert.match(why, /leave "lights" out/i);
    assert.equal(said(low({ H: 30, shelves: [] }, { y: 10 })), undefined);
  }
});

test("a shelf the design has moved out of the bowl still opens (step 2.33)", () => {
  // An open bay: a door's catch closes on the shelf and is a bought item, which no saved move takes along.
  const p = low({ bays: [{ w: 22.4375, sink: SINK }], shelves: [9.375] });
  const overrides = ["shelf.1.1", "ledger.1.1.L", "ledger.1.1.R", "ledger.1.1.F", "ledger.1.1.B"].map((part) => ({ part, move: [0, 0, -1] as [number, number, number], why: "out of the bowl" }));
  const b = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: cabinet.ID, params: p, overrides });
  assert.deepEqual(problems(cabinet, p, b.parts), []);
});

test("a shelf under a bar's sink is refused the same way (step 2.33)", () => {
  const p = (h: number): Design => ({ W: 58, D: 24, H: 34, back: "open", dividers: true, bays: [{ w: 23, door: { hinge: "L" }, sink: SINK, shelves: [h] }, { w: 23, appliance: { kind: "fridge", w: 19, h: 20 } }] });
  const why = said(p(28), bar) ?? "";
  assert.match(why, /^The shelf at 28" would run into the sink in bay 1/, why);
  for (const h of heights(why)) assert.equal(said(p(h), bar), undefined, `${h} after: ${why}`);
});

test("the test maker puts shelves under sinks, some that fit and some refused, and every height named builds (step 2.33)", () => {
  let fit = 0, refused = 0, built = 0;
  // A sink bay is about one design in eighty, so many seeds.
  for (let seed = 1; seed <= 36; seed++) {
    const { aCase } = makers(seed * 4099);
    for (let i = 0; i < 300; i++) {
      const p = aCase(), bays = p.bays as { sink?: { h: number }; shelves?: number[] }[];
      if (!bays.some((b) => b.sink) || !(p.shelves || bays.some((b) => b.sink && b.shelves))) continue;
      let why: string | undefined;
      try { cabinet.build(p); } catch (e) { assert.ok(e instanceof Refusal, `${(e as Error).message} ${JSON.stringify(p)}`); why = e.message; }
      if (!why) { fit++; continue; }
      if (!/^The (shelf|shelves) /.test(why)) continue;
      refused++;
      const [lo, hi] = heights(why);
      for (const h of [lo, hi]) {
        const q = structuredClone(p) as Design & { shelves?: number[]; bays: { sink?: unknown; shelves?: number[] }[] };
        if (q.shelves) q.shelves = [h];
        else for (const b of q.bays) if (b.sink && b.shelves) b.shelves = [h];
        // It builds with every check passing, or what is left to say is another rule's (a hutch over the sink).
        const next = said(q);
        if (next === undefined) built++;
        else assert.doesNotMatch(next, /shel(f|ves) at/, `${h} after: ${why} for ${JSON.stringify(p)}`);
      }
    }
  }
  assert.ok(fit >= 20 && refused >= 8 && built >= 8, `${fit} fit, ${refused} refused, ${built} built as named`);
});

test("E05: a low shelf clears the actual floor and its own ledgers, including the light and door catch (2.42)", () => {
  for (const floor of ["steel", "plank"]) for (const shelf of ["steel", "wood"]) {
    const p = (h: number) => ({ W: 34, D: 24, H: 32, back: "open", bays: [{ w: 24, door: { hinge: "L" } }],
      floor, shelf, shelves: [h], lights: { runs: [h], driver: { x: 6, y: 6, z: 1 }, switch: { x: 8, y: 8, z: 1 } } });
    const why = said(p(4.25)) ?? "";
    assert.match(why, /floor.*ledger.*top at/);
    assert.match(why, /"runs"/);
    const [lo, hi] = heights(why);
    assert.equal(lo, (floor === "steel" ? 4 : 4.75) + (shelf === "steel" ? 1.0625 : 1.75));
    for (const h of [lo, hi]) assert.equal(said(p(h)), undefined, why);
  }
});

test("E05: a shelf too near the one below names heights for just the upper one (2.42)", () => {
  for (const shelf of ["steel", "wood"]) {
    const p = (h: number) => ({ W: 58, D: 24, H: 32, back: "open", dividers: true, shelf,
      bays: [{ w: 23, shelves: [10, h] }, { w: 23, shelves: [10] }] });
    const why = said(p(10.75)) ?? "";
    assert.match(why, /ledger.*shelf at 10".*top at/);
    const [lo, hi] = heights(why);
    assert.equal(lo, shelf === "steel" ? 11.0625 : 11.75);
    for (const h of [lo, hi]) assert.equal(said(p(h)), undefined, why);
    assert.equal(said(p(shelf === "steel" ? 11.0598 : 11.75)), undefined);
  }
});

test("E05: both shelves can foul the same plank even when they clear each other (2.42, cabinet 24513)", () => {
  const p = (shelves: number[]) => ({ W: 34, D: 24, H: 32, back: "open", floor: "plank",
    bays: [{ w: 24, door: { hinge: "R" } }], shelves });
  const why = said(p([4.125, 5.6875])) ?? "";
  assert.match(why, /^The shelves at .* and .*floor.*apart/);
  const [lo, hi] = heights(why), gap = inches(/at least ([\d/-]+)" apart/.exec(why)![1]!);
  for (const hs of [[], [lo, lo + gap], [hi - gap, hi]]) assert.equal(said(p(hs)), undefined, why);
});
