// The house-rule checks on Client E's vanity base with its two sinks (Client E master vanity wall v2), built
// as Dave picked on 9 Dec: the drawers to R37 (6-1/2, 6-1/2, 7, 8-1/2), and the front top gussets that
// would run into the sinks moved onto the side rails beside them, as the shop drew it. Every check
// passes or says why it does not apply; R17 counts the moved gussets with the front rail's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, buildDesign, cabinet, consoleCase, intentOf, Refusal, SCHEMA, TEMPLATES } from "@gerarden-cad/core";
import { failed, runChecks } from "../src/index.ts";
import { makers } from "./furniture-maker.ts";

const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 } };
const params = {
  W: 77, D: 24, H: 36, gusset_x: [5, 38.5, 72], finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5", side_panels: "wood", back: "open", dividers: true,
  bays: [{ w: 23, door: { hinge: "L" }, sink: SINK }, { w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } }, { w: 23, door: { hinge: "R" }, sink: SINK }],
};

test("Client E's vanity with its sinks, as Dave picked it: every check passes or does not apply; nothing skips", () => {
  const d = { template: consoleCase.ID, params };
  const checks = runChecks(consoleCase.build(params).parts, intentOf(d));
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
  assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(checks.find((c) => c.rule === "R17")!.measured, /^front 3 \(2 moved onto the side rails beside the sinks, their slots with the grain as drawn\), back 3 on 71/);
});

test("a gusset on a side rail of a wide top with no sink is still a fault", () => {
  const plain = { ...params, bays: params.bays.map((b) => { const { sink: _s, ...rest } = b as Record<string, unknown>; return rest; }) };
  const parts = consoleCase.build(params).parts.filter((p) => !p.role.startsWith("sink."));
  void plain;
  const r17 = runChecks(parts, intentOf({ template: consoleCase.ID, params: plain })).find((c) => c.rule === "R17")!;
  assert.equal(r17.state, "FAIL");
  assert.ok(r17.parts!.some((x) => /Side L.*on a side rail with no sink/.test(x)), r17.parts!.join("; "));
});

test("the whole vanity wall, its wall unit behind the vanity: every check passes or does not apply; nothing skips (its shelf ledgers since 10 Dec)", () => {
  const wall = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
  const p = { ...params, wall_unit: wall };
  const checks = runChecks(consoleCase.build(p).parts, intentOf({ template: consoleCase.ID, params: p }));
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
  assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(checks.find((c) => c.name === "Wall unit shelf ledgers")!.measured,
    "8 wall unit shelves, each on 4 ledgers: one under each end against a divider or side, and one along its front and back, 2 short of the space");
  // The crown and the cubby shelves are boards, grain along their length (R48); every part carries its size (R50).
  assert.equal(checks.find((c) => c.rule === "R48")!.state, "PASS");
  assert.equal(checks.find((c) => c.rule === "R50")!.state, "PASS");
});

test("caught: a wall unit shelf with a ledger taken away, or one dropped below its shelf", () => {
  const wall = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
  const p = { ...params, wall_unit: wall };
  const run = (mut: (ps: ReturnType<typeof consoleCase.build>["parts"]) => void) => {
    const ps = consoleCase.build(p).parts; mut(ps);
    return runChecks(ps, intentOf({ template: consoleCase.ID, params: p })).find((c) => c.name === "Wall unit shelf ledgers")!;
  };
  const gone = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.woodledger.2.1.R"), 1));
  assert.equal(gone.state, "FAIL");
  assert.equal(gone.parts!.length, 1);
  assert.match(gone.parts![0]!, /^Walnut Cubby Shelf [\d.]+x8x1\.5 z54: no ledger under its right end$/);
  const low = run((ps) => { const q = ps.find((x) => x.role === "wall.ledger.1.1.L")!; if (q.shape !== "item") q.place = { ...q.place, o: [q.place.o[0], q.place.o[1], q.place.o[2] - 0.25] }; });
  assert.deepEqual(low.parts, ["1x1x1/8 Angle Shelf Ledger Mirror Bay L 6: its top 0.250 below the shelf"]);
});

test("caught (Dave, 11 Dec: every shelf on four ledgers): a wall unit shelf's front ledger taken away, a back one dropped, one cut short, one moved off the edge", () => {
  const wall = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
  const p = { ...params, wall_unit: wall };
  type Ps = ReturnType<typeof consoleCase.build>["parts"];
  const run = (mut: (ps: Ps) => void) => {
    const ps = consoleCase.build(p).parts; mut(ps);
    return runChecks(ps, intentOf({ template: consoleCase.ID, params: p })).find((c) => c.name === "Wall unit shelf ledgers")!;
  };
  const move = (ps: Ps, role: string, d: [number, number, number]) => {
    const q = ps.find((x) => x.role === role)!;
    if (q.shape !== "item") q.place = { ...q.place, o: [q.place.o[0] + d[0], q.place.o[1] + d[1], q.place.o[2] + d[2]] };
  };
  const gone = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.ledger.1.2.F"), 1));
  assert.equal(gone.state, "FAIL");
  assert.deepEqual(gone.parts, ["16ga Shelf Mirror Bay L 28.4701x7.875: no ledger along its front edge"]);
  const woodGone = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.woodledger.2.2.F"), 1));
  assert.deepEqual(woodGone.parts, ["Walnut Cubby Shelf 12.9402x8x1.5 z72: no ledger along its front edge"]);
  const low = run((ps) => move(ps, "wall.woodledger.2.1.B", [0, 0, -0.125]));
  assert.deepEqual(low.parts, ["1x1x1/8 Angle Shelf Ledger Cubby Walnut Back 10.9402: its top 0.125 below the shelf"]);
  const short = run((ps) => { const q = ps.find((x) => x.role === "wall.ledger.3.1.B")!; if (q.shape === "linear") q.length = 20; });
  assert.equal(short.parts!.length, 1, short.parts!.join("\n"));
  assert.match(short.parts![0]!, /^1x1x1\/8 Angle Shelf Ledger Mirror Bay R Back 26\.9701: 20 long, wanted 27 \(2 short of the space, R42\)$/);
  const fwd = run((ps) => move(ps, "wall.ledger.1.1.F", [0, -0.25, 0]));
  assert.deepEqual(fwd.parts, ["1x1x1/8 Angle Shelf Ledger Mirror Bay L Front 26.9701: 0.250 off the depth ID's front"]);
  // An end ledger taken away is still caught with the front and back ledgers spanning the shelf's ends.
  const end = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.ledger.1.3.L"), 1));
  assert.deepEqual(end.parts, ["16ga Shelf Mirror Bay L 28.4701x7.875: no ledger under its left end"]);
});

// ---- a hutch over a sink (step 2.26): its carrier rail stands in the base, where the sink and its moved gussets are

/** One bay 32 wide with a sink, and a hutch d deep over it. */
const over = (D: number, d: number, y = 10.5) => ({
  W: 32, D, H: 30, back: "closed", bays: [{ w: 22, sink: { ...SINK, y } }], hutch: { d, h: 48, shelves: [40] },
});
/** The refusal in its own words, or nothing when it builds; what builds passes every check. */
function said(p: Record<string, unknown>, template: string = consoleCase.ID): string | undefined {
  let parts;
  try { parts = TEMPLATES[template]!(p).parts; } catch (e) { assert.ok(e instanceof Refusal, `${(e as Error).message} ${JSON.stringify(p)}`); return e.message; }
  assert.deepEqual(failed(runChecks(parts, intentOf({ template, params: p }))).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), [], JSON.stringify(p));
  return undefined;
}
const inches = (s: string) => s.split("-").map((x) => (x.includes("/") ? Number(x.split("/")[0]) / Number(x.split("/")[1]) : Number(x))).reduce((a, b) => a + b, 0);

test("a hutch whose carrier rail would run into the sink is refused, naming both and a depth that works (step 2.26)", () => {
  assert.match(said(over(23, 8)) ?? "", /hutch.*8" deep.*carrier rail.*sink in bay 1: Make the hutch 5" deep and put the centre line .* 10-7\/8" to 11-1\/8"\.$/);
  assert.match(said(over(24, 7)) ?? "", /carrier rail.*sink in bay 1.*Make the hutch 5" to 5-1\/8" deep\.$/);
});

test("a hutch whose carrier rail would run into a gusset moved to clear the sink is refused the same way (step 2.26)", () => {
  assert.match(said(over(23, 5)) ?? "", /carrier rail.*top gusset moved .* clear the sink in bay 1: Put the centre line .* 10-7\/8" to 11-1\/8"\.$/);
});

test("a hutch clear of the sink builds as before (step 2.26)", () => {
  for (const [D, d] of [[24, 5], [26, 5], [26, 7], [30, 5], [30, 7], [30, 8], [30, 9], [30, 10]] as const) assert.equal(said(over(D, d)), undefined, `D ${D} hutch ${d}`);
});

test("every depth or sink place a refusal gives does build, at both ends (step 2.26)", () => {
  let depths = 0, places = 0;
  for (let D = 22; D <= 32; D += 0.625) for (const d of [4.5, 6, 8, 10, 14]) for (const y of [9, 10.5, 13]) {
    if (y + SINK.d / 2 > D - 4) continue; // on the back gussets: step 2.27, below
    const why = said(over(D, d, y));
    if (!why?.includes("carrier rail would run into")) continue;
    const fix = why.slice(why.search(/(Make the hutch|Put the centre line)/)), [hutch, sink] = fix.split(/ut the centre line/);
    const sizes = (x = "") => [...x.matchAll(/([\d/-]+)"/g)].map((m) => inches(m[1]!));
    const hs = sizes(hutch), ys = sizes(sink);
    assert.ok(hs.length + ys.length, why);
    for (const h of hs.length ? hs : [d]) for (const at of ys.length ? ys : [y]) assert.equal(said(over(D, h, at)), undefined, `D ${D} hutch ${h} sink ${at}, after: ${why}`);
    if (ys.length) places++; else depths++;
  }
  assert.ok(depths > 25 && places > 0, `${depths} refusals gave a depth and ${places} a sink place`);
});

test("the test maker makes hutches over sinks and sinks set far back, some that fit and some refused (steps 2.26 and 2.27)", () => {
  const hutch = [0, 0], back = [0, 0]; // fit, refused
  for (let seed = 1; seed <= 200; seed++) {
    const { aCase } = makers(seed * 7919);
    for (let i = 0; i < 40; i++) {
      const p = aCase(), sinks = (p.bays as { sink?: Sink }[]).flatMap((b) => b.sink ?? []);
      const far = sinks.some((s) => s.y > (p.D as number) / 2 + 0.5); // its centre behind the middle of the case
      if (!sinks.length || !(p.hutch || far)) continue;
      const why = said(p);
      if (p.hutch) { if (why === undefined) hutch[0]!++; else if (why.includes("carrier rail would run into")) hutch[1]!++; }
      if (far) { if (why === undefined) back[0]!++; else if (ON_BACK.test(why)) back[1]!++; }
    }
  }
  assert.ok([...hutch, ...back].every((n) => n >= 5), `hutches: ${hutch[0]} fit and ${hutch[1]} refused; far back: ${back[0]} fit and ${back[1]} refused`);
});

// The review of step 2.26: saved moves, a working move always named, one tolerance, sizes as typed.
const saved = (params: Record<string, unknown>, part: string, move: [number, number, number]) =>
  buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: consoleCase.ID, params, overrides: [{ part, move, why: "clears the rail" }] });
const clashes = (b: { parts: ReturnType<typeof consoleCase.build>["parts"] }, params: Record<string, unknown>) =>
  runChecks(b.parts, intentOf({ template: consoleCase.ID, params })).filter((c) => c.name.startsWith("No two parts overlap") && c.state !== "PASS").map((c) => (c.parts ?? []).join("; "));
const GUSSET = "top.gusset.side.L.2";
/** The review's first case. */
const vanity = { ...over(23, 5), bays: [{ w: 22, sink: { w: 21.1, d: 13.75, h: 7.25, cutout: [19.1, 12.75], y: 10.5 } }] };

test("a saved design whose moved gusset or rail clears the clash still opens and passes (step 2.26)", () => {
  assert.match(said(vanity) ?? "", /top gusset moved onto the left side rail/);
  const b = saved(vanity, GUSSET, [0, -1, 0]);
  assert.deepEqual(failed(runChecks(b.parts, intentOf({ template: consoleCase.ID, params: vanity }))).map((c) => c.name), []);
  const rail = b.parts.find((p) => p.role === "hutch.carrier")!;
  for (const key of [rail.role, rail.name]) assert.deepEqual(clashes(saved(vanity, key, [0, 0, -1]), vanity), [], key);
});

test("a saved move that does not clear the clash opens, and the overlap check fails it in words (step 2.26)", () => {
  assert.match(clashes(saved(vanity, GUSSET, [0, -0.0625, 0]), vanity).join(), /Hutch Carrier Rail.*Top Gusset|Top Gusset.*Hutch Carrier Rail/);
  // A saved move of a part that is not in the clash does not turn the rule off.
  assert.throws(() => saved(vanity, "top.gusset.back.1", [0.5, 0, 0]), /carrier rail would run into the top gusset/);
});

test("a move that works is named before a deeper case or another sink (step 2.26)", () => {
  const p = (y: number, d = 5) => ({ W: 26, D: 22, H: 30, back: "closed", bays: [{ w: 16, sink: { w: 14, d: 13.75, h: 7, cutout: [12, 12.75], y } }], hutch: { d, h: 48, shelves: [40] } });
  assert.match(said(p(10.5)) ?? "", /: Put the centre line \("y"\) of the sink in bay 1 at (.* to )?10-1\/8"\.$/);
  assert.equal(said(p(10.125)), undefined);
  assert.match(said(p(10.1250000005, 6)) ?? "", /: Make the hutch 5" deep\.$/);
});

test("a typed depth that is not on a 1/16 is shown as typed (step 2.26)", () => {
  const why = said({ ...over(24, 6.13), bays: [{ w: 22, sink: { ...vanity.bays[0]!.sink, y: 11 } }] }) ?? "";
  assert.match(why, /^The hutch is 6\.13" deep/);
  assert.match(why, /: Make the hutch .*6-1\/8" deep\.$/);
});

// ---- a sink set far back (step 2.27): it never runs into the back top gussets, and the refusal names the places that work

type Sink = typeof SINK;
const DRAWERS = { w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } };
/** A case D deep, one bay for each sink or stack of drawers, with a hutch d deep or none. */
const wide = (D: number, across: (Sink | "drawers")[], d?: number): Record<string, unknown> => {
  const bays = across.map((s) => (s === "drawers" ? DRAWERS : { w: 23, sink: s }));
  return { W: bays.reduce((n, b) => n + b.w + 2, 8), D, H: 36, back: "open", bays, ...(bays.length > 1 ? { dividers: true } : {}), ...(d ? { hutch: { d, h: 60, shelves: [48] } } : {}) };
};
/** The sink places a refusal names: each bay with its sizes, both ends of every run. */
const places = (why: string) => [...why.matchAll(/of the sink in bay (\d+) at (.+?)(?=, and |\.$)/g)].map((m) => ({ bay: Number(m[1]) - 1, at: [...m[2]!.matchAll(/([\d./-]+)"/g)].map((x) => inches(x[1]!)) }));
const put = (p: Record<string, unknown>, at: { bay: number; y: number }[]) =>
  ({ ...p, bays: (p.bays as { sink?: Sink }[]).map((b, i) => { const to = at.find((a) => a.bay === i); return to ? { ...b, sink: { ...b.sink!, y: to.y } } : b; }) });
const ON_BACK = /^The sink in bay \d+ has its centre line .*" back and would run into the back top gusset at /;

test("a sink set far back is refused, with or without a hutch, naming it, the gusset and the places that work (step 2.27)", () => {
  const { hutch: _h, ...plain } = over(22.9375, 5, 13);
  assert.equal(said(plain), 'The sink in bay 1 has its centre line 13" back and would run into the back top gusset at 7-5/16": Put the centre line ("y") of the sink in bay 1 at 9-7/8" to 12-1/16".');
  assert.match(said(over(22.9375, 5, 13)) ?? "", /^The sink in bay 1 .* the back top gusset at 7-5\/16"\. The hutch is 5" deep, .*: Put the centre line \("y"\) of the sink in bay 1 at 10-7\/8" to 11-1\/16"\.$/);
});

test("every place named for a sink set far back builds, at both ends: one to three sinks, beside drawers, three templates, hutch or none (step 2.27)", () => {
  const small = { ...SINK, d: 10, cutout: [17.75, 9] };
  const back = (D: number, s: Sink, off = 0) => ({ ...s, y: D - 3 - s.d / 2 - off });
  const kinds = [consoleCase.ID, cabinet.ID, bar.ID];
  let n = 0, refused = 0;
  for (const [D, d] of [[22.9375, undefined], [24, 5], [27.3, 8]] as const) for (const across of [
    [back(D, SINK)], [back(D, SINK), back(D, small, 0.5)], [back(D, small), "drawers"], [back(D, small), SINK], [back(D, SINK), back(D, small), back(D, SINK, 0.25)],
  ] as (Sink | "drawers")[][]) {
    const p = wide(D, across, d), kind = kinds[n++ % 3]!, why = said(p, kind);
    assert.match(why ?? "it builds", ON_BACK, JSON.stringify(p));
    const at = places(why!), hutch = /Make the hutch ([\d/-]+)" deep and put/.exec(why!);
    if (!at.length) { assert.match(why!, /: No (hutch depth or )?place on a 1\/64 clears it: make the case deeper or pick a shallower sink\.$/); continue; }
    refused++;
    for (const end of [0, -1]) {
      const fixed = put(p, at.map((a) => ({ bay: a.bay, y: a.at.at(end)! })));
      assert.equal(said(hutch ? { ...fixed, hutch: { ...(p.hutch as object), d: inches(hutch[1]!) } } : fixed, kind), undefined, `${kind} ${JSON.stringify(p)}, after: ${why}`);
    }
  }
  assert.ok(refused >= 12, `only ${refused} of ${n} named a place`);
});

/** A sink 10 wide in a bay 22 wide, its back 20-1/2 back: 1/2 into the depth of the back gussets, its right edge at 21. */
const corner = (last: number, y = 13.625): Record<string, unknown> => ({ W: 32, D: 24, H: 30, back: "closed", gusset_x: [5, 9, last], bays: [{ w: 22, sink: { w: 10, d: 13.75, h: 7, cutout: [8, 12], y } }] });

test("a sink that passes the overlap check still opens: its corner beside a gusset's slanted side, or 0.0015 into its edge (step 2.27)", () => {
  assert.equal(said(corner(22.625)), undefined);
  assert.match(said(corner(22.625, 14)) ?? "", ON_BACK);
  assert.equal(said(corner(17, 13.1265)), undefined);
  assert.match(said(corner(17, 13.13)) ?? "", ON_BACK);
});

test("sizes are shown as typed when they are not on a 1/16 (step 2.27)", () => {
  assert.match(said(corner(17.03, 13.13)) ?? "", /^The sink in bay 1 has its centre line 13\.13" back and would run into the back top gusset at 17\.03": Put .* to 13-1\/8"\.$/);
});

test("a saved design that moves the back gusset opens and the overlap check judges it; a move of another part changes nothing (step 2.27)", () => {
  const p = corner(22), other = "top.gusset.back.1";
  assert.match(said(p) ?? "", ON_BACK);
  const b = saved(p, "top.gusset.back.3", [0.75, 0, 0]);
  assert.deepEqual(failed(runChecks(b.parts, intentOf({ template: consoleCase.ID, params: p }))).map((c) => c.name), []);
  assert.match(clashes(saved(p, "top.gusset.back.3", [0.0625, 0, 0]), p).join(), /sink.*Top Gusset/i);
  assert.throws(() => saved(p, other, [0.5, 0, 0]), /back top gusset at 22": Put the centre line/);
  // A saved move of a part the bar adds after the case is built does not hide the places.
  const floor = { W: 61, D: 24, H: 42, back: "open", dividers: true, bays: [{ w: 28, appliance: { kind: "fridge", w: 24, h: 34, on_floor: true } }, { w: 23, sink: { ...SINK, y: 14 } }] };
  assert.throws(() => buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: bar.ID, params: floor, overrides: [{ part: "depth.rail.2.bottom", move: [0, 0, 1], why: "clears" }] }),
    // From 10-7/8, not 9-7/8: the bar places its own front gussets, and they are judged too (step 2.31).
    /back top gusset at 48-13\/16": Put the centre line \("y"\) of the sink in bay 2 at 10-7\/8" to 13-1\/8"\.$/);
  // The places are judged with the moved gusset where the move leaves it: in the middle of the case there is no place left.
  assert.throws(() => saved(p, other, [9, -9, 0]), /No place on a 1\/64 clears it/);
});

// The review of step 2.27: places between two sixteenths, one limit in all three directions, both clashes named.

test("a place or hutch depth between two sixteenths is named, on a 1/32 or a 1/64, and builds (step 2.27)", () => {
  const tight = (D: number, d: number, y: number) => ({ W: 32, D, H: 30, back: "closed", gusset_x: [5, 10, 27], bays: [{ w: 22, sink: { w: 10, d, h: 7, cutout: [8, 16], y } }] });
  for (const [D, d, at] of [[23.98, 17.015, 11.515625], [24.02, 17.05, 11.53125]] as const) {
    assert.ok(said(tight(D, d, 11.7))?.endsWith(`: Put the centre line ("y") of the sink in bay 1 at ${at}".`), said(tight(D, d, 11.7)));
    assert.equal(said(tight(D, d, at)), undefined);
  }
  const tooTight = tight(23.98, 17.03, 11.7), advice = said(tooTight) ?? "";
  assert.match(advice, /: Put the front and back gussets' centres \("gusset_x"\) at .*"\.$/);
  const centres = [...advice.split('("gusset_x") at ')[1]!.matchAll(/([\d/-]+)"/g)].map((m) => inches(m[1]!));
  assert.equal(centres.length, 3);
  assert.equal(said({ ...tooTight, gusset_x: centres }), undefined);
  const hutch = (d: number) => ({ W: 48, D: 24.05, H: 30, back: "closed", dividers: true, bays: [{ w: 6 }, { w: 22, sink: { ...SINK, d: 15.04, y: 12.525 } }, { w: 6 }], hutch: { d, h: 48, shelves: [40] } });
  assert.match(said(hutch(8)) ?? "", /: Make the hutch 20\.046875" deep\.$/);
  assert.equal(said(hutch(20.046875)), undefined);
});

test("a new sink place is tried with the deepest hutch too: a back gusset's slanted side can leave more room behind its rail than in front (step 2.27)", () => {
  const p = (d: number, y: number) => ({ W: 48, D: 24, H: 30, back: "closed", dividers: true, gusset_x: [5, 17.3, 43], bays: [{ w: 6 }, { w: 22, sink: { w: 10, d: 15.5, h: 7, cutout: [8, 14], y } }, { w: 6 }], hutch: { d, h: 48, shelves: [40] } });
  assert.match(said(p(8, 12)) ?? "", /: Make the hutch 20" deep and put the centre line \("y"\) of the sink in bay 2 at 12-3\/4" to 12-15\/16"\.$/);
  for (const y of [12.75, 12.9375]) assert.equal(said(p(20, y)), undefined);
});

test("a sink no higher than the overlap check lets by still opens over a gusset (step 2.27)", () => {
  const thin = (h: number) => ({ W: 32, D: 24, H: 30, back: "closed", gusset_x: [5, 9, 17], bays: [{ w: 22, sink: { w: 10, d: 13.75, h, cutout: [8, 12], y: 13.13 } }] });
  assert.equal(said(thin(0.0001)), undefined);
  assert.match(said(thin(0.0025)) ?? "", ON_BACK);
});

test("a sink in the way of a back gusset and of the hutch's rail names both (step 2.27)", () => {
  assert.match(said(over(24, 7, 13.5)) ?? "", /^The sink in bay 1 .* the back top gusset at 7-5\/16"\. The hutch is 7" deep, and its carrier rail would run into the sink in bay 1: (Make|Put) /);
});
