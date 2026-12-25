// Three faults at a bent sheet's corners (step 3.1c), and lips on opposite edges that lean into each other (step 3.1d). The shared-steel check here reads foldedSteel's prisms, not sheet.ts's own test.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { run } from "../../cli/src/index.ts";
import { createServer } from "../../mcp/src/index.ts";
import bends from "../src/bends.json" with { type: "json" };
import fusion from "../src/bends-fusion.json" with { type: "json" };
import { bendAllowance, bendDeduction, buildAround, checkKept, flatPattern, foldedSteel, loadBendTable, outsideSetback, Refusal, SCHEMA, sheetGeom, stepList, type BendRow, type Design, type DrawnStep, type Edge, type Flange, type Plate, type SheetGeom } from "../src/index.ts";

const rows: readonly BendRow[] = [...loadBendTable(bends).rows, ...loadBendTable(fusion).rows];
const sixteen = rows[0]!;
const SHARED_110 = 0.00597; // cubic inches
const seven = rows.find((r) => r.material === "steel" && r.t === 0.1793)!;
const EDGES: readonly Edge[] = ["bottom", "right", "top", "left"];
const lip = (edge: Edge, more: Partial<Flange> = {}): Flange => ({ edge, height: 2, angle: 90, way: "up", ...more });
const attempt = (row: BendRow, plate: Plate, fl: readonly Flange[]): SheetGeom | string => {
  try { return sheetGeom(row, plate, fl); } catch (e) { if (e instanceof Refusal) return e.message; throw e; }
};

/** A message that names a distance: stopping exactly there is never refused the same way again. */
function follow(row: BendRow, plate: Plate, fl: readonly Flange[], message: string): void {
  const asked = (m: string) => {
    const a = /stop the (\w+) flange at least ([\d.]+) in short at its "(\w+)" end/.exec(m)
      ?? /The (\w+) flange stops .* stop at least ([\d.]+) in short at its "(\w+)" end/.exec(m);
    return a && { edge: a[1]!, x: Number(a[2]), end: a[3] as "from" | "to" };
  };
  const m = asked(message);
  if (!m) return;
  const again = attempt(row, plate, fl.map((f) => (f.edge === m.edge ? { ...f, [m.end]: m.x } : f)));
  // Another corner or the other end may still be wrong, but never this distance again.
  if (typeof again === "string") assert.notDeepEqual(asked(again), m, again);
}

// Convex prisms overlap by more than `by` unless some face normal or edge pair separates them.
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function solid(p: { face: readonly V[]; along: V }) {
  const points = [...p.face, ...p.face.map((q): V => [q[0] + p.along[0], q[1] + p.along[1], q[2] + p.along[2]])];
  const edges = [p.along, ...p.face.map((q, i) => sub(p.face[(i + 1) % p.face.length]!, q))];
  const faces = [cross(sub(p.face[1]!, p.face[0]!), sub(p.face[2]!, p.face[0]!)), ...edges.slice(1).map((e) => cross(e, p.along))];
  return { points, edges, faces };
}
function overlaps(a: ReturnType<typeof solid>, b: ReturnType<typeof solid>, by = 1e-4): boolean {
  for (const axis of [...a.faces, ...b.faces, ...a.edges.flatMap((x) => b.edges.map((y) => cross(x, y)))]) {
    const l = Math.hypot(...axis);
    if (l < 1e-9) continue;
    const span = (s: V[]) => { const d = s.map((q) => (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) / l); return [Math.min(...d), Math.max(...d)] as const; };
    const [a0, a1] = span(a.points), [b0, b1] = span(b.points);
    if (Math.min(a1, b1) - Math.max(a0, b0) <= by) return false;
  }
  return true;
}
/** A prism runs along its edge, counter-clockwise, so its sweep says which flange it is. */
const edgeOf = (along: V): Edge => (Math.abs(along[0]) > Math.abs(along[1]) ? (along[0] > 0 ? "bottom" : "top") : along[1] > 0 ? "right" : "left");
function noSharedSteel(g: SheetGeom, what: string): void {
  const all = foldedSteel(g).prisms;
  const each = EDGES.map((edge) => ({ edge, solids: all.filter((s) => edgeOf(s.along) === edge).map(solid) }));
  for (let i = 0; i < each.length; i++) for (let j = i + 1; j < each.length; j++) {
    assert.ok(!each[i]!.solids.some((a) => each[j]!.solids.some((b) => overlaps(a, b))), `${what}: the ${each[i]!.edge} and ${each[j]!.edge} flanges share steel`);
  }
}

/** No line of the outline is there twice, has no length, or turns back on itself. */
function cleanOutline(g: SheetGeom, what: string): void {
  const segs = flatPattern(g).outline.outer;
  const lines = segs.flatMap((s) => (s.kind === "line" ? [s] : []));
  for (const s of segs) assert.ok(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-9, `${what}: a line of no length`);
  lines.forEach((s, i) => lines.slice(i + 1).forEach((o) => {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l = Math.hypot(dx, dy);
    const off = (p: readonly [number, number]) => Math.abs((p[0] - s.a[0]) * dy - (p[1] - s.a[1]) * dx) / l;
    const along = (p: readonly [number, number]) => ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / l;
    if (off(o.a) > 1e-9 || off(o.b) > 1e-9) return;
    const shared = Math.min(l, Math.max(along(o.a), along(o.b))) - Math.max(0, Math.min(along(o.a), along(o.b)));
    assert.ok(shared < 1e-9, `${what}: a line drawn twice near ${s.a.map((v) => v.toFixed(4))}`);
  }));
}

/** The flat blank holds the steel the folded part does: the flat middle, and each flange's width along its developed length. */
function sameSteel(g: SheetGeom, what: string): void {
  const { plate: p, row } = g, t = row.t, R = row.inside_r, folded = foldedSteel(g);
  const area = Math.abs(folded.flat.reduce((s, a, i) => { const b = folded.flat[(i + 1) % folded.flat.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  let developed = area, slack = 0.003;
  for (const f of g.flanges) {
    const A = (f.flange.angle * Math.PI) / 180, e = f.flange.edge;
    const u = (q: V) => {
      const out = e === "bottom" ? -q[1] : e === "right" ? q[0] - p.w : e === "top" ? q[1] - p.h : -q[0];
      const x = out + f.setback, y = (f.flange.way === "up" ? q[2] : t - q[2]) - t - R, leg = Math.sqrt(Math.max(0, x * x + y * y - R * R));
      return leg > 1e-6 ? f.allowance + leg : (f.allowance * (Math.atan2(y, x) + Math.PI / 2)) / A;
    };
    for (const s of folded.prisms.filter((x) => edgeOf(x.along) === e)) developed += Math.hypot(...s.along) * (u(s.face[s.face.length - 1]!) - u(s.face[0]!));
    slack += 0.03 * f.allowance; // foldedSteel takes the narrower end of each slice beside a relief
  }
  const flat = flatPattern(g).area;
  assert.ok(flat - developed > -0.003 && flat - developed < slack, `${what}: the flat holds ${flat}, the folded part ${developed}`);
}
const allRules = (g: SheetGeom, what: string) => { noSharedSteel(g, what); cleanOutline(g, what); sameSteel(g, what); };

test("a 10 in edge, 16 ga, stopped 0.1794 short is made", () => {
  assert.equal(typeof attempt(sixteen, { w: 10, h: 6 }, [lip("bottom", { to: 0.1794 }), lip("right")]), "object");
});

test("every distance the message asks for works", () => {
  for (const row of rows) for (const w of [10, 7.3, 1 / 3 + 1, 23.9999, 96.0625, 33.7]) for (const angle of [1, 30, 89.99, 90, 91, 120, 135]) {
    for (const [a, b, end] of [["bottom", "right", "to"], ["right", "bottom", "from"]] as const) {
      const plate = { w, h: w }, fl = [lip(a, { angle, [end]: row.t }), lip(b, { angle })];
      const m = attempt(row, plate, fl);
      const asked = typeof m === "string" && /stop at least ([\d.]+) in short/.exec(m);
      if (!asked) continue;
      const done = attempt(row, plate, [{ ...fl[0]!, [end]: Number(asked[1]) }, fl[1]!]);
      assert.equal(typeof done, "object", `${row.material} ${row.t}, ${w} in, ${angle} deg asked ${asked[1]}: ${done as string}`);
    }
  }
});

test("lips past 90 degrees that meet at a corner share no steel, or are refused saying what to change", () => {
  let made = 0, refused = 0;
  for (const row of rows) for (const angle of [91, 105, 120, 135]) for (const [w1, w2] of [["up", "up"], ["down", "down"], ["up", "down"]] as const) {
    for (const height of [outsideSetback(row, angle) + 0.02, outsideSetback(row, angle) + bendAllowance(row, angle), 2]) {
      const plate = { w: 12, h: 8 }, fl = [lip("bottom", { angle, height, way: w1 }), lip("right", { angle, height, way: w2 })];
      const g = attempt(row, plate, fl), what = `${row.material} ${row.t}, ${angle} deg, ${height} high, ${w1}/${w2}`;
      if (typeof g === "string") {
        if (/would not reach past/.test(g)) continue;
        assert.match(g, /flange 90 degrees|lower or the plate bigger/, what);
        follow(row, plate, fl, g); refused++;
      } else { allRules(g, what); made++; }
    }
  }
  assert.ok(made > 50 && refused > 50, `made ${made}, refused ${refused}`);
});

test("two 120 degree lips short enough to clear are made, with the relief reaching where the bends cross", () => {
  const g = attempt(sixteen, { w: 12, h: 8 }, [lip("bottom", { angle: 120, height: 0.25 }), lip("right", { angle: 120, height: 0.25 })]);
  assert.equal(typeof g, "object", g as string);
  const c = (g as SheetGeom).corners[0]!;
  assert.ok(c.r >= (bendAllowance(sixteen, 120) / 2) * Math.SQRT2 - 1e-12, `radius ${c.r}`);
  allRules(g as SheetGeom, "120 degrees");
});

test("a lip one relief width short of a free corner draws no line twice", () => {
  for (const row of rows) for (const edge of EDGES) for (const end of ["from", "to"] as const) for (const w of [10, 7.3, 33.7]) {
    const g = attempt(row, { w, h: w }, [lip(edge, { [end]: row.t })]);
    assert.equal(typeof g, "object", g as string);
    cleanOutline(g as SheetGeom, `${row.t} ${edge} ${end} ${w}`);
    sameSteel(g as SheetGeom, `${row.t} ${edge} ${end} ${w}`);
  }
});

test("many made-up lips keep the three rules", () => {
  let seed = 20261224; // fixed, so the run repeats
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)]!;
  let made = 0;
  for (let n = 0; n < 1500; n++) {
    const row = pick(rows), plate = { w: pick([10, 7.3, 3.0625, 23.9999]), h: pick([10, 6, 2.7]) };
    const angle = pick([90, 91, 100, 120, 135, 1 + Math.floor(next() * 134)]);
    const stop = () => pick([0, 0, 0, row.t, outsideSetback(row, angle) + row.t, +(row.t + next()).toFixed(4)]);
    const fl = EDGES.filter(() => next() < 0.6).map((edge) => lip(edge, {
      angle: next() < 0.7 ? angle : 90, way: pick(["up", "down"] as const), from: stop(), to: stop(),
      height: +(outsideSetback(row, angle) + pick([0.01, 0.1, next(), 3 * next()])).toFixed(4),
    }));
    const g = attempt(row, plate, fl);
    if (typeof g === "string") { follow(row, plate, fl, g); continue; }
    if (!fl.length) continue;
    allRules(g, `case ${n} ${JSON.stringify({ t: row.t, plate, fl })}`);
    made++;
  }
  assert.ok(made > 300, `made ${made}`);
});

/** Cubic inches two perpendicular flanges' prisms both fill, summed slice by slice in z. */
function sharedSteel(g: SheetGeom): number {
  const solids = foldedSteel(g).prisms.map((s) => {
    const k = Math.abs(s.along[0]) > Math.abs(s.along[1]) ? 0 : 1; // the axis it is swept along
    const ends = [s.face[0]![k], s.face[0]![k] + s.along[k]];
    return { k, lo: Math.min(...ends), hi: Math.max(...ends), face: s.face.map((q) => [q[1 - k]!, q[2]] as const) };
  });
  const section = (face: readonly (readonly [number, number])[], z: number) => {
    let lo = Infinity, hi = -Infinity;
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length]!;
      if ((a[1] - z) * (b[1] - z) > 0 || a[1] === b[1]) return;
      const x = a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    });
    return [lo, hi] as const;
  };
  const len = (a: readonly [number, number], lo: number, hi: number) => Math.max(0, Math.min(a[1], hi) - Math.max(a[0], lo));
  let v = 0;
  for (const p of solids.filter((s) => s.k === 0)) for (const q of solids.filter((s) => s.k === 1)) {
    const zp = p.face.map((c) => c[1]), zq = q.face.map((c) => c[1]);
    const z0 = Math.max(Math.min(...zp), Math.min(...zq)), z1 = Math.min(Math.max(...zp), Math.max(...zq));
    if (z1 <= z0 || len([p.lo, p.hi], Math.min(...q.face.map((c) => c[0])), Math.max(...q.face.map((c) => c[0]))) === 0) continue;
    if (len([q.lo, q.hi], Math.min(...p.face.map((c) => c[0])), Math.max(...p.face.map((c) => c[0]))) === 0) continue;
    const dz = (z1 - z0) / 40; // thin prisms, so 40 slices each pair is plenty
    for (let i = 0; i < 40; i++) {
      const z = z0 + dz * (i + 0.5);
      v += len(section(q.face, z), p.lo, p.hi) * len(section(p.face, z), q.lo, q.hi) * dz;
    }
  }
  return v;
}

test("the old 110 degree, 2 in pair is refused: its two flanges filled the same corner", () => {
  const plate = { w: 12, h: 6 }, fl = [lip("bottom", { angle: 110 }), lip("right", { angle: 110 })];
  const said = attempt(sixteen, plate, fl);
  assert.equal(said, 'The bottom flange at 110 degrees and the right flange at 110 degrees lean back into each other at their corner: stop the bottom flange at least 0.7403 in short at its "to" end, or make the bottom flange 90 degrees.');
  assert.equal(typeof attempt(sixteen, plate, [{ ...fl[0]!, to: 0.7403 }, fl[1]!]), "object");
  // The old result, built by hand: a relief circle one inside radius and thickness round, where the neutral lines cross.
  const [p, q] = fl.map((f) => sheetGeom(sixteen, plate, [f]).flanges[0]!) as [SheetGeom["flanges"][number], SheetGeom["flanges"][number]];
  const r = sixteen.inside_r + sixteen.t, chord = Math.sqrt(r * r - p.d * p.d);
  const old: SheetGeom = { row: sixteen, plate, flanges: [{ ...p, b: plate.w - q.d - chord }, { ...q, a: p.d + chord }], corners: [{ after: "bottom", cs: p.d, cn: -q.d, r }] };
  const shared = sharedSteel(old);
  assert.ok(Math.abs(shared - SHARED_110) < 0.0005, `the old corner shared ${shared} cubic inches`);
});

/** Saving something else into an old design leaves its own steps, and its own file, as they were. */
async function savesUnaltered(design: Design): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-corners-")), was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir; process.env.IVALDI_BACKUP = "off";
  try {
    const file = path.join(dir, "tray.json"), text = JSON.stringify(design);
    fs.writeFileSync(file, text);
    const saved = await run(["plate", file, "add", "Spare", "stock=sheet 16ga", "w=4", "h=4", "at=20,0,0", "--by", "Test", "--why", "Corner check"]);
    assert.equal(saved.json.ok, true, saved.text);
    const after = JSON.parse(fs.readFileSync(saved.json.file as string, "utf8")) as Design;
    assert.deepEqual(after.drawn!.slice(0, design.drawn!.length), design.drawn);
    assert.equal(fs.readFileSync(file, "utf8"), text);
  } finally {
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("an old design that is now refused still opens and saves, unaltered, and says what to change", async () => {
  const flange = (name: string, edge: Edge): DrawnStep => ({ kind: "flange", name, plate: "Tray", edge, height: 2, angle: 110, way: "up" });
  const drawn: DrawnStep[] = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], w: 12, h: 6 }, flange("Lip A", "bottom"), flange("Lip B", "right")];
  const design: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Corners", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  assert.deepEqual(checkKept(structuredClone(design)), design);
  const steps = stepList(design);
  assert.deepEqual(steps.map((x) => x.state), ["built", "built", "broken"]);
  const x = /stop the bottom flange at least ([\d.]+) in short at its "to" end/.exec(steps[2]!.why!)![1]!;
  assert.deepEqual(stepList({ ...design, drawn: [drawn[0]!, { ...drawn[1]!, to: Number(x) } as DrawnStep, drawn[2]!] }).map((s) => s.state), ["built", "built", "built"]);

  await savesUnaltered(design);
});

// The four cases from the review of pull request 182.
test("review: relief slots on two corners that cross are refused at the design, with a stop that builds", () => {
  const plate = { w: 0.625, h: 1.1875 }, fl = [lip("bottom", { from: 0.1793 }), lip("right", { angle: 75, from: 0.625, to: 0.1793 })];
  const said = attempt(seven, plate, fl) as string;
  assert.match(said, /^The flat would cross or touch itself.*set the bottom flange's "from" to 0\.$/);
  assert.equal(typeof attempt(seven, plate, [{ ...fl[0]!, from: 0 }, fl[1]!]), "object");
});

test("review: two relief slots that only meet make one clean notch", () => {
  const g = attempt(sixteen, { w: 10, h: 6 }, [lip("bottom", { to: 0.2392 }), lip("right", { from: 0.0598 })]);
  assert.equal(typeof g, "object", g as string);
  cleanOutline(g as SheetGeom, "slots that meet");
  assert.equal(flatPattern(g as SheetGeom).outline.outer.length, 12);
});

test("review: a lip that is past the other one's far end where it leans back does not clash with it", () => {
  const g = attempt(sixteen, { w: 2, h: 1 }, [lip("bottom", { angle: 135, height: 3, to: 0.4 }), lip("right", { angle: 110, height: 3, from: 0.4, to: 0.2 })]);
  assert.equal(typeof g, "object", g as string);
  assert.equal(sharedSteel(g as SheetGeom), 0);
});

test("review: a message never asks for a stop that the plate will not take", () => {
  for (const [w, h, edge, end] of [[1, 0.22, "bottom", "to"], [0.22, 1, "right", "from"]] as const) {
    const fl = [lip("bottom", { angle: 110 }), lip("right", { angle: 110 })];
    const said = attempt(sixteen, { w, h }, fl) as string;
    assert.match(said, /no stop distance here builds/);
    assert.doesNotMatch(said, /in short/);
    assert.equal(typeof attempt(sixteen, { w, h }, fl.map((f) => (f.edge === edge ? { ...f, [end]: 0.7403 } : f))), "string");
  }
});

test("an old design with a nib the laser cannot cut still opens and saves, and says why", async () => {
  const drawn: DrawnStep[] = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], w: 10, h: 6 },
    { kind: "flange", name: "Lip A", plate: "Tray", edge: "bottom", height: 2, angle: 135, way: "up", to: 0.1 }];
  const design: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Corners", item: "Nib", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  assert.deepEqual(checkKept(structuredClone(design)), design);
  const steps = stepList(design);
  assert.deepEqual(steps.map((x) => x.state), ["built", "broken"]);
  assert.match(steps[1]!.why!, /under the 0\.0625 in the laser can cut.*set the bottom flange's "to" to 0\./);
  await savesUnaltered(design);
});

test("a saved design with such a nib on a plate that is also too big for the largest sheet still opens and saves (step 3.1e)", async () => {
  const drawn: DrawnStep[] = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], w: 119, h: 4 }, { kind: "flange", name: "Lip", plate: "Tray", edge: "right", height: 2, angle: 90, way: "up", to: 0.1 }];
  const design: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Corners", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  assert.deepEqual(checkKept(structuredClone(design)), design);
  const lip = stepList(design)[1]!;
  assert.equal(lip.state, "broken");
  assert.match(lip.why!, /the developed flat at 120\.8923 x 4 will not fit the largest sheet/);
  await savesUnaltered(design);
  // Too big and nothing else is refused outright, as before.
  assert.throws(() => checkKept({ ...design, drawn: [drawn[0]!, { ...drawn[1]!, to: 0 } as DrawnStep] }), /will not fit the largest sheet/);
});

// Worked from designs that open without the step 3.1e check: lips a hair over their bends on a plate a hair inside the sheet.
test("saved designs a hair inside the largest sheet still open, with the flat they had (step 3.1e)", () => {
  const saved = (drawn: DrawnStep[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Corners", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
  const opens = (drawn: DrawnStep[], states: string, what: string) => {
    const design = saved(drawn);
    assert.deepEqual(checkKept(structuredClone(design)), design, what);
    assert.equal(stepList(design).map((x) => x.state).join(), states, what);
    return (buildAround(design).parts[0] as { sheetMetal: { flat: { w: number; h: number } } }).sheetMetal.flat;
  };
  const round: Record<Edge, Edge> = { bottom: "right", right: "top", top: "left", left: "bottom" };
  for (const [stock, row] of [["sheet 16ga", rows[0]!], ["sheet 14ga", rows[1]!], ["sheet 11ga", rows[2]!], ["sheet 7ga", rows[3]!]] as const) {
    const high = (angle: number) => Math.max(outsideSetback(row, angle), bendDeduction(row, angle)) + 0.00003, adds = (angle: number) => high(angle) - bendDeduction(row, angle);
    const w = 59.99999 - adds(90) - adds(135), h = 119.99999 - adds(135) - adds(90);
    const lips = ([["bottom", 135, "up"], ["right", 90, "down"], ["top", 90, "up"], ["left", 135, "down"]] as const).map(([edge, angle, way]) => ({ edge, angle, way, height: high(angle) }));
    for (const [what, p, fl] of [["as drawn", { w, h }, lips], ["last lip first", { w, h }, [...lips].reverse()], ["a quarter turn round", { w: h, h: w }, lips.map((f) => ({ ...f, edge: round[f.edge] }))]] as const) {
      // Legs this short leave a nib at a corner, so the third lip and the fifth are kept, not built.
      const flat = opens([{ kind: "plate", name: "Tray", stock, plane: "top", at: [0, 0, 0], ...p }, ...fl.map((f): DrawnStep => ({ kind: "flange", name: `Lip ${f.edge}`, plate: "Tray", ...f }))], "built,built,broken,built,broken", `${stock}, ${what}`);
      const added = (...edges: Edge[]) => [fl[0]!, fl[2]!].filter((f) => edges.includes(f.edge)).reduce((sum, f) => sum + adds(f.angle), 0);
      assert.ok(Math.abs(flat.w - (p.w + added("left", "right"))) < 1e-6 && Math.abs(flat.h - (p.h + added("bottom", "top"))) < 1e-6, `${stock}, ${what}: ${flat.w} x ${flat.h}`);
    }
  }
  // A nib kept on one lip, and a lip further down the list that the two together would be too long with.
  const plate: DrawnStep = { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], w: 118, h: 4 };
  const flat = opens([plate, { kind: "flange", name: "Lip", plate: "Tray", edge: "right", height: 2, angle: 90, way: "up", to: 0.1 }, { kind: "flange", name: "End", plate: "Tray", edge: "left", height: 2, angle: 90, way: "up" }], "built,broken,built", "a kept nib and a later lip");
  assert.ok(Math.abs(flat.w - (118 + 2 - bendDeduction(sixteen, 90))) < 1e-6 && flat.h === 4, `${flat.w} x ${flat.h}`);
});

// Step 3.1d: lips on opposite edges. Worked by hand: past 90 degrees a lip H high at angle A reaches S - R sin A - (H - S) cos A
// in from its edge (S the setback, R the inside radius), and two alike meet where that is half the plate.
const NARROW: Plate = { w: 10, h: 1 }, leaning = [lip("bottom", { angle: 135 }), lip("top", { angle: 135 })];
const reach = (row: BendRow, angle: number, height: number) => {
  const a = (angle * Math.PI) / 180, s = outsideSetback(row, angle);
  return s - row.inside_r * Math.sin(a) - (height - s) * Math.cos(a);
};
const MEET = /^The (\w+) flange \([\d.]+ in at [\d.]+ degrees\) and the (\w+) flange \([\d.]+ in at [\d.]+ degrees\) run into each other: /;

/** The plate and lips of each change the message offers; `off` steps past the number it names, to show it is the last that works. */
function offers(plate: Plate, fl: readonly Flange[], message: string, off = 0): { say: string; plate: Plate; fl: Flange[] }[] {
  const [, a, b] = MEET.exec(message)!;
  const caps = [...message.matchAll(/make (both flanges|the (\w+) flange) at most ([\d.]+) (in high|degrees)/g)].map(([say, , one, n, unit]) => {
    const key = unit === "degrees" ? "angle" : "height", most = Number(n) + off * (key === "angle" ? 1 : 1e-4);
    return { say, plate, fl: fl.map((f) => ((one ? f.edge === one : f.edge === a || f.edge === b) ? { ...f, [key]: Math.min(f[key], most) } : f)) };
  });
  const wide = /make the plate at least ([\d.]+) in from its (\w+) edge to its (\w+) edge/.exec(message);
  if (!wide) return caps;
  assert.deepEqual([wide[2], wide[3]], [a, b]);
  return [...caps, { say: wide[0], plate: { ...plate, [a === "bottom" ? "h" : "w"]: Number(wide[1]) - off * 1e-4 }, fl: [...fl] }];
}

test("2 in lips at 135 degrees on the bottom and top of a 10 x 1 plate are refused, and each change offered is the last that builds", () => {
  const said = attempt(sixteen, NARROW, leaning) as string;
  assert.equal(said, "The bottom flange (2 in at 135 degrees) and the top flange (2 in at 135 degrees) run into each other: make both flanges at most 0.6473 in high, or make both flanges at most 102 degrees, or make the plate at least 2.913 in from its bottom edge to its top edge.");
  assert.ok(reach(sixteen, 135, 0.6473) <= 0.5 && reach(sixteen, 135, 0.6474) > 0.5);
  assert.ok(reach(sixteen, 102, 2) <= 0.5 && reach(sixteen, 103, 2) > 0.5);
  assert.ok(2 * reach(sixteen, 135, 2) <= 2.913 && 2 * reach(sixteen, 135, 2) > 2.9129);
  for (const o of offers(NARROW, leaning, said)) {
    const g = attempt(sixteen, o.plate, o.fl);
    assert.equal(typeof g, "object", `${o.say}: ${g as string}`);
    allRules(g as SheetGeom, o.say);
  }
  for (const o of offers(NARROW, leaning, said, 1)) assert.match(attempt(sixteen, o.plate, o.fl) as string, MEET, `one step past "${o.say}"`);
});

test("where something else is wrong as well, it says no one change builds and what to do first, and the next message is the other fault", () => {
  const fl = [{ ...leaning[0]!, to: 0.1 }, leaning[1]!], said = attempt(sixteen, NARROW, fl) as string; // 0.1 leaves a nib the laser cannot cut
  assert.match(said, MEET);
  assert.match(said, /: no one change builds the whole plate, so bring them back to 90 degrees first\.$/);
  assert.match(attempt(sixteen, NARROW, fl.map((f) => ({ ...f, angle: 90 }))) as string, /under the 0\.0625 in the laser can cut/);
});

test("a size between two steps is offered the step beside it when that builds: a whole degree, or the fourth decimal", () => {
  // By hand: 2-1/16 in lips miss each other at 102 degrees and meet at 103; at 102.4 the least plate is 1.002593, and at 135 the last height is 0.647307.
  assert.ok(reach(sixteen, 102, 2.0625) <= 0.5 && reach(sixteen, 103, 2.0625) > 0.5 && reach(sixteen, 135, 0.6473) <= 0.5 && reach(sixteen, 135, 0.64732) > 0.5);
  for (const [h, angle, height, words] of [[1, 102.4, 2.0625, "at most 102 degrees"], [1, 135, 0.64732, "at most 0.6473 in high"], [1.00258, 102.4, 2.0625, "at least 1.0026 in from"]] as const) {
    const plate = { w: 10, h }, fl = [lip("bottom", { angle, height }), lip("top", { angle, height })], said = attempt(sixteen, plate, fl) as string;
    assert.match(said, MEET);
    assert.ok(said.includes(words), `${words}: ${said}`);
    for (const o of offers(plate, fl, said)) assert.equal(typeof attempt(sixteen, o.plate, o.fl), "object", o.say);
    for (const o of offers(plate, fl, said, 1)) assert.match(attempt(sixteen, o.plate, o.fl) as string, MEET, `one step past "${o.say}"`);
  }
});

test("where a very short lip does not build beside the lip at its end, the height that does is still offered", () => {
  for (const edge of ["left", "right"] as const) {
    const fl = [lip(edge, { height: 0.25 }), ...leaning], said = attempt(sixteen, NARROW, fl) as string;
    assert.match(said, /: make both flanges at most 0\.6473 in high, or make both flanges at most 102 degrees, or make the plate at least 2\.913 in from its bottom edge to its top edge\.$/);
    for (const o of offers(NARROW, fl, said)) assert.equal(typeof attempt(sixteen, o.plate, o.fl), "object", o.say);
    for (const o of offers(NARROW, fl, said, 1)) assert.match(attempt(sixteen, o.plate, o.fl) as string, MEET, `one step past "${o.say}"`);
  }
});

test("lips whose ends only touch share no steel and are made, as at a corner; a hair more is refused", () => {
  // The height at which two 135 degree lips meet over the middle of the plate, by hand.
  const s = outsideSetback(sixteen, 135), touch = s + sixteen.inside_r + (0.5 - s) * Math.SQRT2;
  assert.ok(Math.abs(reach(sixteen, 135, touch) - 0.5) < 1e-12);
  const at = (height: number) => attempt(sixteen, NARROW, leaning.map((f) => ({ ...f, height })));
  assert.equal(typeof at(touch), "object", at(touch) as string);
  allRules(at(touch) as SheetGeom, "touching");
  assert.match(at(touch + 1e-5) as string, MEET);
});

test("left and right lips are held to the same rule as bottom and top", () => {
  const turned = [lip("left", { angle: 135 }), lip("right", { angle: 135 })];
  const said = attempt(sixteen, NARROW, leaning) as string, side = attempt(sixteen, { w: 1, h: 10 }, turned) as string;
  assert.equal(side, said.replaceAll("bottom", "left").replaceAll("top", "right"));
  for (const o of offers({ w: 1, h: 10 }, turned, side)) assert.equal(typeof attempt(sixteen, o.plate, o.fl), "object", o.say);
});

test("a lip that leans onto a square one is refused, and only the leaning one is asked to open", () => {
  const fl = [lip("bottom", { angle: 135 }), lip("top")], said = attempt(sixteen, NARROW, fl) as string;
  assert.match(said, MEET);
  assert.match(said, /make the bottom flange at most \d+ degrees/);
  for (const o of offers(NARROW, fl, said)) assert.equal(typeof attempt(sixteen, o.plate, o.fl), "object", o.say);
  // Over the top of a short one it goes past, and down on the other side of the plate it never meets it.
  for (const other of [lip("top", { height: 0.3 }), lip("top", { angle: 135, way: "down" })]) {
    const g = attempt(sixteen, NARROW, [fl[0]!, other]);
    assert.equal(typeof g, "object", g as string);
    allRules(g as SheetGeom, JSON.stringify(other));
  }
});

test("lips that run along different parts of the two edges and never meet are made", () => {
  // Both edges are measured counter-clockwise, so "to" on the bottom and "to" on the top are at opposite ends of the plate.
  const beside = [lip("bottom", { angle: 135, to: 5.5 }), lip("top", { angle: 135, to: 5.5 })];
  const g = attempt(sixteen, NARROW, beside);
  assert.equal(typeof g, "object", g as string);
  allRules(g as SheetGeom, "side by side");
  assert.equal(typeof attempt(sixteen, NARROW, beside.map((f) => ({ ...f, to: 5 }))), "object", "end to end they only touch");
  assert.match(attempt(sixteen, NARROW, beside.map((f) => ({ ...f, to: 4.9 }))) as string, MEET, "0.2 in of them face each other");
});

test("lips at 90 degrees and below are never refused for running into each other", () => {
  let made = 0;
  for (const row of rows) for (const a1 of [1, 30, 45, 60, 89.99, 90]) for (const a2 of [1, 45, 90]) for (const way of ["up", "down"] as const) {
    const need = outsideSetback(row, a1) + outsideSetback(row, a2);
    for (const across of [need + 1e-6, need + row.t, 2 * need, 1]) for (const [a, b] of [["bottom", "top"], ["left", "right"]] as const) {
      const g = attempt(row, a === "bottom" ? { w: 10, h: across } : { w: across, h: 10 }, [lip(a, { angle: a1, height: 6 }), lip(b, { angle: a2, height: 6, way })]);
      if (typeof g === "string") assert.doesNotMatch(g, MEET); else made++;
    }
  }
  assert.ok(made > 1000, `made ${made}`);
});

test("opposite lips are refused exactly when their steel meets, by each one bent alone, and every change offered builds", () => {
  let seed = 20261225; // fixed, so the run repeats
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)]!;
  let made = 0, refused = 0, changes = 0;
  for (let n = 0; n < 800; n++) {
    const row = pick(rows), up = next() < 0.5, across = +(0.7 + 2 * next()).toFixed(4), plate = up ? { w: 10, h: across } : { w: across, h: 10 };
    const fl = (up ? ["bottom", "top"] as const : ["left", "right"] as const).map((edge) => {
      const angle = pick([135, 135, 120, 100, 90, 60, 91 + Math.floor(next() * 45)]);
      return lip(edge, { angle, way: pick(["up", "up", "up", "down"] as const), height: +(outsideSetback(row, angle) + 0.1 + 4 * next()).toFixed(4), from: pick([0, 0, 1, 6]), to: pick([0, 0, 3]) });
    });
    const alone = fl.map((f) => attempt(row, plate, [f])), g = attempt(row, plate, fl), what = `case ${n} ${JSON.stringify({ t: row.t, plate, fl })}`;
    if (alone.some((x) => typeof x === "string")) continue;
    const [p, q] = alone.map((x) => foldedSteel(x as SheetGeom).prisms.map(solid)) as [ReturnType<typeof solid>[], ReturnType<typeof solid>[]];
    const share = (by: number) => p.some((x) => q.some((y) => overlaps(x, y, by)));
    if (typeof g === "object") { assert.ok(!share(2e-3), `${what}: accepted, and the steel meets`); made++; continue; } // CAD: in, twice what a prism may stray from the round
    if (!MEET.test(g)) continue;
    assert.ok(share(-2e-3), `${what}: refused, and the steel is clear: ${g}`); refused++;
    const all = offers(plate, fl, g);
    assert.ok(all.length >= 2, `${what}: ${g}`);
    for (const o of all) { const h = attempt(row, o.plate, o.fl); assert.equal(typeof h, "object", `${what}: ${o.say}: ${h as string}`); changes++; }
  }
  assert.ok(made > 150 && refused > 100 && changes > 250, `made ${made}, refused ${refused}, changes ${changes}`);
});

test("the command, the connector and the screen give the same answer, and an old design with two such lips still opens and saves, unaltered", async () => {
  const drawn: DrawnStep[] = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], ...NARROW },
    ...leaning.map((f, i): DrawnStep => ({ kind: "flange", name: `Lip ${i + 1}`, plate: "Tray", ...f }))];
  const design: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Corners", item: "Channel", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  assert.deepEqual(checkKept(structuredClone(design)), design);
  const steps = stepList(design), why = attempt(sixteen, NARROW, leaning) as string; // the screen's timeline is drawn from these
  assert.deepEqual(steps.map((x) => x.state), ["built", "built", "broken"]);
  assert.ok(steps[2]!.why!.includes(why), steps[2]!.why);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-lips-")), file = path.join(dir, "channel.json");
  try {
    fs.writeFileSync(file, JSON.stringify(design));
    const command = await run(["step", file, "list"]);
    assert.ok(command.text.includes(why), command.text);
    const [here, there] = InMemoryTransport.createLinkedPair(), client = new Client({ name: "ivaldi-test", version: "0.0.0" });
    await createServer({ internal: false }).connect(there);
    await client.connect(here);
    const connector = await client.callTool({ name: "ivaldi_step", arguments: { design: file, action: "list" } }) as unknown as { content: { text: string }[] };
    assert.ok(connector.content[0]!.text.includes(why), connector.content[0]!.text);
    await client.close();
    for (const o of offers(NARROW, leaning, why)) {
      const typed = path.join(dir, "typed.json");
      fs.writeFileSync(typed, JSON.stringify({ ...design, drawn: [{ ...drawn[0]!, ...o.plate }, ...o.fl.map((f, i) => ({ ...drawn[i + 1]!, ...f }))] }));
      const answer = await run(["step", typed, "list"]);
      assert.equal((answer.text.match(/flange +built/g) ?? []).length, 2, `${o.say}: ${answer.text}`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  await savesUnaltered(design);
});
