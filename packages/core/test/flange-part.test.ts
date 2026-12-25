import { test } from "node:test";
import assert from "node:assert/strict";
import fusion from "../src/bends-fusion.json" with { type: "json" };
import bends from "../src/bends.json" with { type: "json" };
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import { bendDeduction, checkDrawn, checkKept, checkOutline, drawnParts, flangePart, loadBendTable, loadRuleSet, outsideSetback, Refusal, SCHEMA, sketchTools, stepList, type Design, type DrawnPlate, type DrawnStep, type Edge, type Flange, type Part, type Plate } from "../src/index.ts";

const table = loadBendTable(fusion);
const rectangle: DrawnPlate = { kind: "plate", name: "Control", stock: "sheet 16ga", plane: "front", at: [2, 3, 4], w: 12, h: 6 };
const up: Flange = { edge: "bottom", way: "up", angle: 90, height: 1.5 };
const down: Flange = { ...up, edge: "top", way: "down" };
const built = (...steps: unknown[]) => drawnParts(checkDrawn(steps), 1)[0]!;
const refuses = (f: () => unknown, reason: RegExp) => assert.throws(f, (e: unknown) => e instanceof Refusal && reason.test(e.message));

test("Part of E50: a new bent part shows which bend rule it uses: a 12 x 6 16ga plate develops opposite up and down bends with uncalibrated provenance (not tried: the screen showing it, the table missing, empty or late)", () => {
  const base = Object.freeze(built(rectangle));
  const part = flangePart(base, [up, down], table);
  const { sheetMetal: { flat, geom, bendNote }, ...original } = part;
  assert.deepEqual(original, base);
  assert.equal(Object.hasOwn(base, "sheetMetal"), false);
  assert.deepEqual(geom.plate, { w: 12, h: 6 });
  assert.equal(geom.row, table.rows[0]);
  assert.deepEqual(flat.bends.map(({ edge, angle, way }) => [edge, angle, way]), [["bottom", 90, "up"], ["top", 90, "down"]]);
  assert.equal(flat.outline.id, base.id);
  checkOutline(flat.outline);
  // Two 1.5 in legs less two 0.103932 in bend deductions for this stand-in.
  assert.equal(flat.w, 12);
  assert.ok(Math.abs(flat.h - 8.792136) < 0.0001);
  assert.ok(Math.abs(flat.area - 12 * 8.792136) < 0.001);
  assert.match(bendNote, /Fusion default stand-in.*published numbers, not calibrated/);
});

test("laser fit uses the developed blank and accepts either orientation", () => {
  const limits = (width: number) => {
    const data = structuredClone(gerarden);
    data.machines.laser.LASER_SHEET_W.value = width;
    data.machines.laser.LASER_SHEET_L.value = 12;
    return loadRuleSet(data);
  };
  const base = built(rectangle);
  assert.doesNotThrow(() => flangePart(base, [up, down], table, limits(9)));
  assert.doesNotThrow(() => flangePart(built({ ...rectangle, w: 6, h: 12 }), [
    { ...up, edge: "left" }, { ...down, edge: "right" },
  ], table, limits(9)));
  refuses(() => flangePart(base, [up, down], table, limits(8)), /developed flat.*will not fit.*8 x 12/);
});

test("flanges refuse a cut into the bend, a shaped or sketch outline, and unsuitable stock", () => {
  const sketch = sketchTools.rectangle(sketchTools.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [12, 6]).sketch;
  const targets: [Part, RegExp][] = [
    [built({ ...rectangle, holes: [{ x: 2, y: 0.6, d: 1 }] }), /hole 1.*bend/],
    [built({ ...rectangle, slots: [{ x: 2, y: 0.6, w: 2, h: 1, r: 0.5 }] }), /slot 1.*bend/],
    [built({ ...rectangle, r: 0.5 }), /plain rectangular/],
    [built({ ...rectangle, chamfer: 0.5 }), /plain rectangular/],
    [built({ ...rectangle, notches: [{ edge: "top", at: 3, w: 1, depth: 1 }] }), /plain rectangular/],
    [built(sketch, { kind: "plate", name: "Profile plate", stock: rectangle.stock, sketch: sketch.name }), /plain rectangular/],
    [built({ ...rectangle, stock: "mesh #9 1/8" }), /solid laser-cut steel/],
    [built({ ...rectangle, stock: "walnut 3/4", grain: "lengthwise" }), /solid laser-cut steel/],
  ];
  for (const [target, reason] of targets) refuses(() => flangePart(target, [up], table), reason);
});

test("Part of E50: a part needing a row the table lacks is refused and no flat is made: flanges refuse missing bend rows and invalid flange geometry (not tried: the refusal naming the part and the file, which today names only the material and thickness; the table missing, empty or late)", () => {
  const base = built(rectangle);
  refuses(() => flangePart(built({ ...rectangle, stock: "plate 1/4" }), [up], table), /no row for steel 0\.25/);
  refuses(() => flangePart(base, [], table), /at least one flange/);
  refuses(() => flangePart(base, [up, up], table), /already has a flange/);
  refuses(() => flangePart(base, [{ ...up, height: 0.1 }], table), /does not clear its own bend/);
  refuses(() => flangePart(base, [{ ...up, from: 0.02 }], table), /bend relief/);
  refuses(() => flangePart(flangePart(base, [up], table), [down], table), /unflanged base/);
});

// Step 3.1e: a change that is offered also fits the largest sheet the laser takes, 60 x 120.
const inUse = loadBendTable(bends); // the one a design is made with
type Offer = [kind: string, plate: Plate, flanges: readonly Flange[]];
/** Every change a message names a number for, made to the plate and its flanges. */
function changes(m: string, p: Plate, fl: readonly Flange[]): Offer[] {
  const out: Offer[] = [], N = "(\\d+(?:\\.\\d+)?)";
  const read = (re: string) => new RegExp(re).exec(m)?.slice(1);
  const on = (edge: string, c: Partial<Flange>) => fl.map((f) => (f.edge === edge ? { ...f, ...c } : f)), across = (edge: string, v: number): Plate => (/bottom|top/.test(edge) ? { ...p, h: v } : { ...p, w: v });
  let x = read(`^The (\\w+) flange is .*make it at least ${N} in`);
  if (x) out.push(["height at least", p, on(x[0]!, { height: Number(x[1]) })]);
  x = read(`^The (\\w+) flange stops .*less than its bend relief: set "(\\w+)" to ${N}(?: or ${N})?`);
  if (x) for (const v of x.slice(2)) if (v !== undefined) out.push(["stop of nothing or one relief", p, on(x[0]!, { [x[1]!]: Number(v) })]);
  x = read(`^The (\\w+) flange(?: and the \\w+ flange)? need a plate .*make it at least ${N} in`);
  if (x) out.push(["plate over its bends", across(x[0]!, Number(x[1])), fl]);
  x = read(`^The (\\w+) flange stops .*: stop at least ${N} in short at its "(\\w+)" end`) ?? read(`stop the (\\w+) flange at least ${N} in short at its "(\\w+)" end`);
  if (x) out.push(["stop at least", p, on(x[0]!, { [x[2]!]: Number(x[1]) })]);
  x = read('^The (\\w+) flange stops .*run it to the corner \\(set its "(\\w+)" to 0\\)') ?? read('set the (\\w+) flange\'s "(\\w+)" to 0');
  if (x) out.push(["stop to 0", p, on(x[0]!, { [x[1]!]: 0 })]);
  x = read("make the (\\w+) flange 90 degrees");
  if (x) out.push(["one flange at 90", p, on(x[0]!, { angle: 90 })]);
  const pair = read("^The (\\w+) flange \\(.*? and the (\\w+) flange \\(");
  for (const [, one, v, unit] of m.matchAll(new RegExp(`make (?:both flanges|the (\\w+) flange) at most ${N} (in high|degrees)`, "g"))) {
    const k = unit === "degrees" ? "angle" : "height";
    out.push([`${k} at most`, p, fl.map((f) => ((one ? f.edge === one : pair!.includes(f.edge)) ? { ...f, [k]: Math.min(f[k], Number(v)) } : f))]);
  }
  x = read(`make the plate at least ${N} in from its (\\w+) edge`);
  if (x) out.push(["plate at least", across(x[1]!, Number(x[0])), fl]);
  return out;
}
const said = (f: () => unknown): string => { try { f(); return ""; } catch (e) { if (e instanceof Refusal) return e.message; throw e; } };
const TURN: Record<Edge, Edge> = { bottom: "right", right: "top", top: "left", left: "bottom" };
/** The same plate a quarter turn round. */
const turned = (p: Plate, fl: readonly Flange[]): [Plate, Flange[]] => [{ w: p.h, h: p.w }, fl.map((f) => ({ ...f, edge: TURN[f.edge] }))];

const steps = (stock: string, p: Plate, fl: readonly Flange[]) => [{ ...rectangle, stock, ...p }, ...fl.map((f) => ({ kind: "flange", name: `Lip ${f.edge}`, plate: "Control", ...f }))];
const STOCKS = [["sheet 16ga", inUse.rows[0]!], ["sheet 14ga", inUse.rows[1]!], ["sheet 11ga", inUse.rows[2]!], ["sheet 7ga", inUse.rows[3]!]] as const;

test("a lip that clears its bend counts at its own height, so a saved plate that fits the sheet by a hair still opens (step 3.1e)", () => {
  const opens = (stock: string, p: Plate, f: Flange, long: number) => {
    const design: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Bends", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: steps(stock, p, [f]) as DrawnStep[] };
    assert.deepEqual(checkKept(structuredClone(design)), design, stock);
    const { flat } = (drawnParts(checkDrawn(design.drawn), 1)[0] as ReturnType<typeof flangePart>).sheetMetal;
    assert.ok(Math.abs(Math.max(flat.w, flat.h) - long) < 1e-6, `${stock}: cut ${Math.max(flat.w, flat.h)} long, not ${long}`);
  };
  // 0.3803 is over the 0.3802192814 that 135 degrees takes, and under the least a message would offer: 119.99998 long.
  opens("sheet 16ga", { w: 4, h: 119.9999 }, { edge: "bottom", way: "up", angle: 135, height: 0.3803 }, 119.9999807186);
  // At 135 the least height is the deduction, at 90 the setback; a hair over either, on a plate that leaves 0.00001.
  for (const [stock, row] of STOCKS) for (const angle of [90, 135]) {
    const height = Math.max(outsideSetback(row, angle), bendDeduction(row, angle)) + 0.00003, long = 119.99999, plate = long - (height - bendDeduction(row, angle));
    opens(stock, { w: 4, h: plate }, { edge: "bottom", way: "up", angle, height }, long);
    opens(stock, { w: plate, h: 4 }, { edge: "right", way: "down", angle, height }, long);
  }
});

test("a change is held against the sheet with every lip of the plate, the ones further down the list too (step 3.1e)", () => {
  const right: Flange = { edge: "right", way: "up", angle: 135, height: 2 }, bottom: Flange = { edge: "bottom", way: "up", angle: 90, height: 1, to: 0.5 }, left: Flange = { edge: "left", way: "up", angle: 90, height: 0.375 };
  const p = { w: 58, h: 118 }, told = (fl: Flange[]) => said(() => checkDrawn(steps("sheet 16ga", p, fl)));
  // A square right lip fits beside the bottom one, and not with the left one that comes after.
  assert.match(told([right, bottom]), /, or make the right flange 90 degrees\.$/);
  const m = told([right, bottom, left]);
  assert.match(m, /: stop the bottom flange at least 1\.4565 in short at its "to" end, or make one of them lower or the plate bigger\.$/);
  assert.equal(told([right, { ...bottom, to: 1.4565 }, left]), "");

  const lips: Flange[] = [{ edge: "bottom", way: "up", angle: 135, height: 2 }, { edge: "top", way: "up", angle: 135, height: 2 }], end: Flange = { edge: "right", way: "up", angle: 90, height: 1.75 };
  const sheet = `"Control 119 x 1": the developed flat at 120.6423 x 4.2396 will not fit the largest sheet the laser takes, 60 x 120 either way round.`;
  for (const fl of [[...lips, end], [end, ...lips], [lips[0]!, end, lips[1]!]]) assert.equal(said(() => checkDrawn(steps("sheet 16ga", { w: 119, h: 1 }, fl))), sheet, fl.map((f) => f.edge).join(", "));
});

test("a lip further down the list counts for its size only: what is wrong with it is said at its own step (step 3.1e)", () => {
  const long: Flange = { edge: "right", way: "up", angle: 90, height: 1.75 }, base = { ...rectangle, w: 119, h: 4 }, first = { kind: "flange", name: "Lip", plate: "Control", ...up };
  const later = (more: object) => ({ ...first, name: "Later", ...long, ...more });
  const told = (...after: unknown[]) => said(() => checkDrawn([base, first, ...after]));
  assert.match(told(later({})), /will not fit the largest sheet/);
  assert.match(told(later({ angle: 200 })), /angle must be 1 to 135 degrees, not 200/);
  assert.match(told(later({ height: "tall" })), /height must be a number/);
  assert.match(told(later({ edge: "middle" })), /not "middle"/);
  assert.match(told(later({ edge: "bottom", height: 500 })), /the bottom edge already has the flange/);
  assert.match(told(later({ edge: "left", height: 0.2 }), later({ edge: "left", height: 500, name: "Third" })), /the left edge already has the flange "Later"/);
  assert.match(told(null), /Drawn part 3 must be an object/);
  assert.equal(told(later({ off: true })), "");
  assert.equal(told({ ...base, name: "Other", w: 2 }, later({ plate: "Other" })), "");
});

test("a flat too long for the largest sheet is said with its size and the sheet's, and nothing that does not help is offered (step 3.1e)", () => {
  const lean = (height: number): Flange[] => [{ edge: "bottom", way: "up", angle: 135, height }, { edge: "top", way: "up", angle: 135, height }];
  const end = (height: number): Flange => ({ edge: "right", way: "up", angle: 90, height });
  const D = (angle: number) => bendDeduction(inUse.rows[0]!, angle), at = (x: number) => String(+x.toFixed(4));
  const cases: [string, Plate, Flange[], number, number][] = [ // each with the least flat it can have, by hand
    ["the end lip alone makes it too long", { w: 119, h: 1 }, [...lean(2), end(1.75)], 119 + 1.75 - D(90), 1 + 2 * (2 - D(135))],
    ["a lip too low for its bend, on a whole sheet", { w: 120, h: 60 }, [{ ...up, height: 0.05 }], 120, 60 + 0.1197 - D(90)],
    ["a plate too narrow for the bends of two long lips", { w: 100, h: 0.2 }, [{ ...up, height: 30 }, { ...down, height: 30 }], 100, 0.2393 + 2 * (30 - D(90))],
  ];
  for (const [what, p, fl, w, h] of cases) {
    const name = (q: Plate) => built({ ...rectangle, ...q }).name;
    assert.equal(said(() => flangePart(built({ ...rectangle, ...p }), fl, inUse)), `"${name(p)}": the developed flat at ${at(w)} x ${at(h)} will not fit the largest sheet the laser takes, 60 x 120 either way round.`, what);
    const [q, gl] = turned(p, fl);
    assert.equal(said(() => flangePart(built({ ...rectangle, ...q }), gl, inUse)), `"${name(q)}": the developed flat at ${at(h)} x ${at(w)} will not fit the largest sheet the laser takes, 60 x 120 either way round.`, `${what}, turned`);
  }
  // With an end lip that does fit, the three offers are there and each is made.
  const p = { w: 119, h: 1 }, fl = [...lean(2), end(1)], m = said(() => flangePart(built({ ...rectangle, ...p }), fl, inUse)), all = changes(m, p, fl);
  assert.deepEqual(all.map(([kind]) => kind), ["height at most", "angle at most", "plate at least"], m);
  for (const [kind, q, gl] of all) assert.equal(said(() => flangePart(built({ ...rectangle, ...q }), gl, inUse)), "", kind);

  // Something else wrong as well: back to 90 degrees is only said where that flat fits, as square lips take more of the sheet.
  for (const [height, first] of [[29.5, "bring them back to 90 degrees"], [29.8, "make them lower"]] as const) {
    const q = { w: 100, h: 1 }, both = lean(height).map((f, i) => (i ? f : { ...f, to: 0.1 })), words = said(() => flangePart(built({ ...rectangle, ...q }), both, inUse)); // 0.1 leaves a nib the laser cannot cut
    assert.ok(words.endsWith(`: no one change builds the whole plate, so ${first} first.`), words);
    assert.match(said(() => flangePart(built({ ...rectangle, ...q }), both.map((f) => (first === "make them lower" ? { ...f, height: 0.5 } : { ...f, angle: 90 })), inUse)), /under the 0\.0625 in the laser can cut/);
  }
});

test("no change that a message offers is refused by the next check: made-up plates near the largest sheet, both ways round, the whole design, its lips in any order (step 3.1e)", () => {
  let seed = 20261225; // fixed, so the run repeats
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)]!, r4 = (x: number) => +x.toFixed(4);
  const offered: Record<string, number> = {}; let made = 0, tooBig = 0, whole = 0;
  const data = structuredClone(gerarden); data.machines.laser.LASER_SHEET_W.value = data.machines.laser.LASER_SHEET_L.value = 1000;
  const anySheet = loadRuleSet(data);
  for (let n = 0; n < 2000; n++) {
    const [stock, row] = pick(STOCKS), fault = pick(["low", "stop", "narrow", "lean", "lean", "nib"] as const);
    const fl = pick<Edge[]>([["bottom"], ["bottom", "top"], ["bottom", "right"], ["right", "bottom", "top"], ["left", "bottom", "right", "top"]]).map((edge) => {
      const angle = pick([90, 90, 45, 120, 135, 135, 100 + Math.floor(35 * next())]);
      return { edge, angle, way: pick(["up", "up", "down"] as const), height: r4(Math.max(outsideSetback(row, angle), bendDeduction(row, angle)) + 0.02 + pick([0.3, 2, 6]) * next()) } as { -readonly [K in keyof Flange]: Flange[K] };
    });
    const one = pick(fl), stop = pick(["from", "to"] as const);
    if (fault === "low") one.height = r4(outsideSetback(row, one.angle) * next());
    if (fault === "stop") one[stop] = r4(4 * row.t * next());
    if (fault === "lean") for (const f of fl) if (f.edge === "bottom" || f.edge === "top") { f.angle = pick([135, 135, 120]); f.height = r4(f.height + 1.5); }
    if (fault === "nib") one[stop] = r4(row.t + 0.06 * next());
    // The flat ends at the sheet's length or width, give or take a hair; across the lips the plate is often narrow, and then sometimes with lips so long that they reach the sheet's width.
    const grow = (...edges: Edge[]) => fl.filter((f) => edges.includes(f.edge)).reduce((sum, f) => sum + Math.max(0, f.height - bendDeduction(row, f.angle)), 0), hair = () => pick([-3, -0.3, -0.05, 0.02, 0.1]) * next();
    const [long, short] = pick([[120, 60], [60, 120]] as const), thin = fault === "narrow" ? 8 * row.t * next() : 0.3 + 3 * next(), narrow = fault === "narrow" || fault === "lean" || next() < 0.5;
    if (narrow && next() < 0.2) for (const f of fl) if (f.edge === "bottom" || f.edge === "top") f.height = r4((short - thin + hair()) / fl.filter((x) => x.edge === "bottom" || x.edge === "top").length + bendDeduction(row, f.angle));
    let p: Plate = { w: r4(long - grow("left", "right") + hair()), h: r4(narrow ? thin : short - grow("bottom", "top") + hair()) }, list: Flange[] = fl;
    if (next() < 0.5) [p, list] = turned(p, fl);
    if (p.w < 0.07 || p.h < 0.07) continue;
    list = list.map((f) => [next(), f] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const m = said(() => checkDrawn(steps(stock, p, list)));
    if (!m) { const { w, h } = (drawnParts(checkDrawn(steps(stock, p, list)), 1)[0] as ReturnType<typeof flangePart>).sheetMetal.flat; assert.ok(Math.min(w, h) <= 60 + 1e-6 && Math.max(w, h) <= 120 + 1e-6, `${w} x ${h} is past the sheet`); made++; continue; }
    if (/largest sheet/.test(m)) tooBig++;
    // Step 3.1f: the timeline's first broken step says the same. One plate in four, for time: all 2,000 did when it was written.
    if (n % 4 === 0) assert.equal(stepList({ schema: SCHEMA, customer: "Shop Stock", job: "Bends", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: steps(stock, p, list) as DrawnStep[] }).find((s) => s.state === "broken")?.why, m);
    const all = changes(m, p, list);
    if (!all.length) continue;
    // The step that said it: the first that is refused with its own lips built, and those after it counted for size.
    const at = (q: Plate, gl: readonly Flange[], k: number) => said(() => flangePart(built({ ...rectangle, stock, ...q }), gl.slice(0, k), inUse, undefined, gl.slice(k)));
    const k = list.findIndex((_, i) => at(p, list, i + 1)) + 1;
    assert.equal(at(p, list, k), m);
    for (const [kind, q, gl] of all) {
      // On the whole design: that step is now made, with every lip counted for the sheet. A later lip's own fault may stay.
      const what = `${kind}, ${stock} ${JSON.stringify(p)} ${JSON.stringify(list)}: ${m}`, then = said(() => checkDrawn(steps(stock, q, gl)));
      assert.equal(at(q, gl, k), "", what);
      // The one fault that is told as the sheet: a later lip that needs the plate wider still, over both bends.
      if (/largest sheet/.test(then)) assert.match(said(() => flangePart(built({ ...rectangle, stock, ...q }), gl, inUse, anySheet)), /need a plate over their bends/, what);
      if (!then) whole++;
      offered[kind] = (offered[kind] ?? 0) + 1;
    }
  }
  const kinds = ["height at least", "stop of nothing or one relief", "plate over its bends", "stop at least", "stop to 0", "one flange at 90", "height at most", "angle at most", "plate at least"];
  assert.ok(made > 100 && tooBig > 100 && whole > 500 && kinds.every((k) => offered[k]! >= 10), JSON.stringify({ made, tooBig, whole, offered }));
});

const bracket = { ...rectangle, stock: "sheet 11ga", holes: [{ x: 3, y: 2, d: 0.5 }] };
const lip = { ...up, kind: "flange", name: "Lip", plate: bracket.name, height: 2, holes: [{ x: 6, y: 1, d: 0.5 }] };
const metal = (plate: unknown, ...lips: unknown[]) => {
  const p = built(plate, ...lips);
  assert.ok(p.shape === "sheet" && p.sheetMetal);
  return p.sheetMetal;
};
test("E33: plate and lip holes develop from different origins and a longer lip moves the flat origin", () => {
  const t = 0.1196, deduction = 4 * t - Math.PI / 2 * 1.4 * t;
  for (const height of [2, 3]) {
    const { flat } = metal(bracket, { ...lip, height });
    const growth = height - deduction;
    checkOutline(flat.outline);
    assert.equal(flat.outline.holes.length, 2);
    flat.outline.holes.forEach((loop, i) => {
      const arc = loop[0]!;
      assert.ok(arc.kind === "arc");
      assert.equal(arc.c[0], i ? 6 : 3);
      assert.ok(Math.abs(arc.c[1] - (i ? height - 1 : 2 + growth)) < 1e-9);
    });
    assert.ok(Math.abs(flat.area - (12 * (6 + growth) - 2 * Math.PI / 16)) < 1e-9);
  }
});

test("E21: both sides of a bend keep the laser web beyond the tangent, including at the printed limit", () => {
  // 2t outside setback + 1/16 web + 1/4 radius.
  for (const y of [0.5516, 0.5517]) {
    const holes = [{ x: 6, y, d: 0.5 }];
    for (const make of [() => metal({ ...bracket, holes }, lip), () => metal(bracket, { ...lip, holes })]) {
      if (y < 0.5517) refuses(make, /hole 1.*bend.*0\.5517/);
      else make();
    }
  }
  refuses(() => metal(bracket, { ...lip, height: 1 }), /hole 1.*height/);
  refuses(() => metal(bracket, { ...lip, from: 6 }), /hole 1/);
  refuses(() => metal({ ...bracket, notches: [{ edge: "left", at: 0.25, w: 0.5, depth: 1 }] }, lip), /notch 1.*bend/);
});

test("a lip cut within another would count the same steel twice", () => {
  refuses(() => metal(bracket, { ...lip, slots: [{ x: 6, y: 1, w: 2, h: 1, r: 0 }] }), /hole 1.*slot 1/);
  refuses(() => metal(bracket, { ...lip, slots: [{ x: 4, y: 0.75, w: 0.25, h: 1, r: 0 }] }), /slot 1.*bend.*0.8017/);
});

test("thin steel names the cuts and the web in the coordinates of each face", () => {
  const pair = [{ x: 2, y: 1, d: 0.5 }, { x: 2.53, y: 1, d: 0.5 }];
  for (const edge of ["bottom", "right", "top", "left"]) {
    refuses(() => metal(bracket, { ...lip, edge, holes: pair }), /Lip.*holes 1 and 2.*2\.265, 1.*lip/i);
    refuses(() => metal({ ...bracket, holes: pair }, { ...lip, edge, holes: [] }), /Control.*holes 1 and 2.*2\.265, 1.*plate/);
  }
  refuses(() => metal(bracket, { ...lip, holes: [pair[0]], slots: [{ x: 2.53, y: 1, w: 0.5, h: 0.5, r: 0 }] }), /hole 1 and slot 1/);
});

test("a stopped lip quotes the least usable distance by both relief slots, including their corners", () => {
  const stopped = { ...lip, from: 3, to: 3 };
  const make = (x: number, y: number) => metal({ ...bracket, holes: [{ x, y, d: 0.5 }] }, stopped);
  // Setback 0.2392, relief 0.1196 wide and that much deeper, radius plus web 0.3125.
  for (const end of [3, 9]) for (let i = -48; i <= 48; i++) {
    const x = end + i / 100, along = end === 3 ? x - end : end - x;
    const gap = Math.max(0, along, -along - 0.1196);
    if (along < 0 && gap >= 0.3125) { make(x, 0.32); continue; }
    const relief = gap >= 0.3125 ? 0 : 0.3588 + Math.sqrt(0.3125 ** 2 - gap ** 2);
    const expected = Math.ceil((Math.max(along >= 0 ? 0.5517 : 0, relief) - 1e-9) * 10000) / 10000;
    let distance = NaN;
    assert.throws(() => make(x, 0.32), (e: Error) => {
      distance = Number(e.message.match(/at least ([\d.]+) in/)?.[1]);
      return /hole 1/.test(e.message);
    });
    assert.equal(distance, expected, `at x ${x}`);
    make(x, distance);
    assert.throws(() => make(x, distance - 0.0001), /hole 1/);
  }
});

test("a plate hole beside a stopped lip may sit below the bend tangent", () => {
  metal({ ...bracket, holes: [{ x: 1, y: 0.32, d: 0.5 }] }, { ...lip, from: 3 });
});

test("a right lip turns an unequal slot a quarter turn on the blank", () => {
  const { flat } = metal(rectangle, { ...lip, edge: "right", holes: [], slots: [{ x: 2, y: 1, w: 1.5, h: 0.5, r: 0 }] });
  const pts = flat.outline.holes[0]!.map(s => s.a);
  assert.deepEqual(pts.map(p => p[1]).sort(), [1.25, 1.25, 2.75, 2.75]);
  for (const [x] of pts) assert.ok(Math.abs(Math.abs(x - (flat.w - 1)) - 0.25) < 1e-9);
});

test("a slot beside a side bend clears it by half its width, not half its height", () => {
  const place = (x: number) => metal({ ...bracket, slots: [{ x, y: 4, w: 1, h: 0.25, r: 0 }] }, { ...lip, edge: "left", holes: [] });
  refuses(() => place(0.8016), /slot 1.*0\.8017/);
  place(0.8017);
});

test("two notches on each of the top and left walk back from the far corner in order", () => {
  const notches = ["top", "left"].flatMap(edge => [2, 4].map(at => ({ edge, at, w: 0.5, depth: 0.25 })));
  const { flat } = metal({ ...rectangle, notches }, { ...lip, holes: [] });
  const path = flat.outline.outer.map(s => s.a);
  assert.deepEqual(path.filter(p => p[1] === flat.h - 0.25).map(p => p[0]), [4.25, 3.75, 2.25, 1.75]);
  const left = path.filter(p => p[0] === 0.25).map(p => +(p[1] - flat.h + 6).toFixed(4));
  assert.deepEqual(left, [4.25, 3.75, 2.25, 1.75]);
});
