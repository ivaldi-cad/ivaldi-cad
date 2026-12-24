// Three faults at a bent sheet's corners (step 3.1c). The shared-steel check here reads foldedSteel's prisms, not sheet.ts's own test.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../../cli/src/index.ts";
import bends from "../src/bends.json" with { type: "json" };
import fusion from "../src/bends-fusion.json" with { type: "json" };
import { bendAllowance, checkKept, flatPattern, foldedSteel, loadBendTable, outsideSetback, Refusal, SCHEMA, sheetGeom, stepList, type BendRow, type Design, type DrawnStep, type Edge, type Flange, type Plate, type SheetGeom } from "../src/index.ts";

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
    if ((j - i) % 2 === 0) continue; // opposite edges share no corner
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
