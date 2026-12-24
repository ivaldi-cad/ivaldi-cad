// Three faults at a bent sheet's corners (step 3.1c). The shared-steel check here reads foldedSteel's prisms, not sheet.ts's own test.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../src/bends.json" with { type: "json" };
import fusion from "../src/bends-fusion.json" with { type: "json" };
import { bendAllowance, flatPattern, foldedSteel, loadBendTable, outsideSetback, Refusal, sheetGeom, type BendRow, type Edge, type Flange, type Plate, type SheetGeom } from "../src/index.ts";

const rows: readonly BendRow[] = [...loadBendTable(bends).rows, ...loadBendTable(fusion).rows];
const sixteen = rows[0]!;
const EDGES: readonly Edge[] = ["bottom", "right", "top", "left"];
const lip = (edge: Edge, more: Partial<Flange> = {}): Flange => ({ edge, height: 2, angle: 90, way: "up", ...more });
const attempt = (row: BendRow, plate: Plate, fl: readonly Flange[]): SheetGeom | string => {
  try { return sheetGeom(row, plate, fl); } catch (e) { if (e instanceof Refusal) return e.message; throw e; }
};

/** A message that names a distance: stopping exactly there is never refused the same way again. */
function follow(row: BendRow, plate: Plate, fl: readonly Flange[], message: string): void {
  const m = /stop the (\w+) flange at least ([\d.]+) in short at its "(\w+)" end/.exec(message)
    ?? /The (\w+) flange stops .* stop at least ([\d.]+) in short/.exec(message);
  if (!m) return;
  const [, edge, x, end] = m;
  const f = fl.find((g) => g.edge === edge)!;
  // The older message does not name the end: it is the one that is short of less than it asks.
  const ends = end ? [end as "from" | "to"] : (["from", "to"] as const).filter((k) => (f[k] ?? 0) > 0 && f[k]! < Number(x));
  const len = edge === "bottom" || edge === "top" ? plate.w : plate.h;
  for (const k of ends) {
    const g = { ...f, [k]: Number(x) };
    if ((g.from ?? 0) + (g.to ?? 0) >= len) continue;
    const again = attempt(row, plate, fl.map((o) => (o === f ? g : o)));
    if (typeof again !== "string") continue;
    const pair = /^The \w+ (flange|and)[^:]*/.exec(message)![0].replace(/[\d.]+ in short.*/, "");
    assert.ok(!again.startsWith(pair) || !/at least|lean back/.test(again), `asked ${x} of the ${edge} flange, then: ${again}`);
  }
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
        assert.match(g, /90 degrees or less/, what);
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
