// Step 2.18, row E20: the laser file read back on its own, arc by arc, for a plate drawn every way round.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../../core/src/bends.json" with { type: "json" };
import { bendNote, bendRow, buildDesign, flatPattern, loadBendTable, SCHEMA, sheetGeom, sketchTools as T, type Design } from "@gerarden-cad/core";
import { dxfText, flatProfile, laserPack } from "@gerarden-cad/shop";
import { looseEnds } from "./dxf-read.ts";

type P2 = readonly [number, number];
type Ent = Record<string, string>;
const near = (a: number, b: number, what: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, not ${b}`);

/** The file's entities as group code to value, read from the text alone. */
function read(text: string): (Ent & { type: string })[] {
  const t = text.split(/\r?\n/), out: (Ent & { type: string })[] = [];
  let on = false;
  for (let i = 0; i + 1 < t.length; i += 2) {
    const code = t[i]!.trim(), value = t[i + 1]!;
    if (code === "2" && value === "ENTITIES") on = true;
    else if (on && code === "0") out.push({ type: value } as Ent & { type: string });
    else if (on && out.length) out.at(-1)![code] ??= value;
  }
  return out.filter((e) => !["ENDSEC", "EOF"].includes(e.type));
}
interface Edge { a: P2; b: P2; arc?: { c: P2; r: number; sweep: number } }
const n = (e: Ent, k: string) => Number(e[k]);
const same = (p: P2, q: P2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-5;

/** Follows the lines and arcs end to end from the first: one closed outline that uses them all, and the area inside it. */
function outlineArea(ents: (Ent & { type: string })[]): number {
  const left: Edge[] = ents.filter((e) => e.type !== "CIRCLE").map((e) => {
    if (e.type === "LINE") return { a: [n(e, "10"), n(e, "20")], b: [n(e, "11"), n(e, "21")] };
    const c: P2 = [n(e, "10"), n(e, "20")], r = n(e, "40"), a0 = n(e, "50") * Math.PI / 180, a1 = n(e, "51") * Math.PI / 180;
    const at = (t: number): P2 => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
    return { a: at(a0), b: at(a1), arc: { c, r, sweep: ((a1 - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) } };
  });
  const first = left[0]!.a;
  let at = first, area = 0;
  while (left.length) {
    const i = left.findIndex((e) => same(e.a, at) || same(e.b, at));
    assert.ok(i >= 0, `the outline stops at ${at} with ${left.length} pieces not used`);
    const [e] = left.splice(i, 1) as [Edge], fwd = same(e.a, at), to = fwd ? e.b : e.a;
    area += (at[0] * to[1] - to[0] * at[1]) / 2;
    // The slice between an arc and its chord, on the side the file says the arc bulges.
    if (e.arc) area += (fwd ? 1 : -1) * e.arc.r ** 2 / 2 * (e.arc.sweep - Math.sin(e.arc.sweep));
    at = to;
  }
  assert.ok(same(at, first), "the outline closes");
  return Math.abs(area);
}

/** The row's plate, 8 x 4: 1 in corners, a 1/2 in hole, a half round bite of 3/4 in in the bottom edge; each place moved by to. */
function plate(to: (p: P2) => P2, flipped: boolean) {
  const arcs: [P2, P2, P2][] = [[[7, 1], [7, 0], [8, 1]], [[7, 3], [8, 3], [7, 4]], [[1, 3], [1, 4], [0, 3]], [[1, 1], [0, 1], [1, 0]]];
  const bite: [P2, P2, P2] = [[3, 0], [3.75, 0], [2.25, 0]]; // over the top of the bite, so into the steel
  const lines: [P2, P2][] = [[[1, 0], [2.25, 0]], [[3.75, 0], [7, 0]], [[8, 1], [8, 3]], [[7, 4], [1, 4]], [[0, 3], [0, 1]]];
  let s = T.newSketch("S", "front", [0, 0, 0]);
  const id = new Map<string, string>();
  const at = (p: P2) => { const q = to(p), k = q.join(); return id.get(k) ?? q; };
  const keep = () => { for (const [k, p] of Object.entries(s.points)) id.set(p.join(), k); };
  for (const [a, b] of lines) { s = T.line(s, at(a) as never, at(b) as never).sketch; keep(); }
  for (const [c, a, b] of [...arcs, bite]) { s = T.arc(s, at(c) as never, at(flipped ? b : a) as never, at(flipped ? a : b) as never).sketch; keep(); }
  s = T.circle(s, to([5.5, 2.5]) as never, (([x, y]) => [x + 0.25, y])(to([5.5, 2.5])) as never).sketch;
  return { sketch: s, centres: [...arcs.map((x) => ({ c: to(x[0]), r: 1 })), { c: to(bite[0]), r: 0.75 }] };
}

test("E20: an 8 x 4 plate with round corners, a hole and a half round bite reads back from its laser file as drawn, also mirrored, turned over and turned a quarter", () => {
  const AREA = 32 - (4 - Math.PI) - Math.PI * 0.25 ** 2 - Math.PI * 0.75 ** 2 / 2;
  near(AREA, 30.0617, "the area by hand", 1e-4);
  const ways: [string, (p: P2) => P2, boolean, number, number][] = [
    ["as drawn", ([x, y]) => [x, y], false, 8, 4], ["mirrored", ([x, y]) => [8 - x, y], true, 8, 4],
    ["turned over", ([x, y]) => [x, 4 - y], true, 8, 4], ["turned a quarter", ([x, y]) => [4 - y, x], false, 4, 8]];
  for (const [way, to, flipped, w, h] of ways) {
    const { sketch, centres } = plate(to, flipped);
    const { design, parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
      drawn: [sketch, { kind: "plate", name: "Plate", stock: "plate 1/4", sketch: "S" }] } as unknown as Design);
    const { files } = laserPack([{ design, parts }]);
    assert.equal(files.length, 1, way);
    const ents = read(files[0]!.text), arcs = ents.filter((e) => e.type === "ARC"), circles = ents.filter((e) => e.type === "CIRCLE");
    assert.deepEqual([arcs.length, circles.length, ents.length], [5, 1, 11], way);
    assert.ok(ents.every((e) => e["8"] === "0"), way);
    assert.deepEqual(looseEnds(files[0]!.text), [], way);
    near(outlineArea(ents) - Math.PI * n(circles[0]!, "40") ** 2, AREA, `${way}, area`, 1e-3);
    // The file is centred, its long side along X: a tall plate goes in turned a quarter to the left.
    const place = ([x, y]: P2): P2 => { const u = x - w / 2, v = y - h / 2; return h > w ? [-v, u] : [u, v]; };
    for (const { c, r } of centres) {
      const [x, y] = place(c);
      assert.ok(arcs.some((e) => Math.abs(n(e, "10") - x) < 1e-5 && Math.abs(n(e, "20") - y) < 1e-5 && Math.abs(n(e, "40") - r) < 1e-5), `${way}: an arc of ${r} about ${x}, ${y}`);
    }
    const [hx, hy] = place(to([5.5, 2.5]));
    near(n(circles[0]!, "10"), hx, `${way}, hole across`, 1e-5); near(n(circles[0]!, "20"), hy, `${way}, hole up`, 1e-5); near(n(circles[0]!, "40"), 0.25, `${way}, hole`, 1e-5);
  }
});

test("E20: a bend note in the laser file has its words, its height and its place on the bend line, off the cut layer", () => {
  const table = loadBendTable(bends), row = bendRow(table, "steel", 0.0598);
  for (const [w, h] of [[12, 6], [6, 12]] as const) {
    const flat = flatPattern(sheetGeom(row, { w, h }, [{ edge: "bottom", height: 2, angle: 90, way: "up" }, { edge: "top", height: 1, angle: 45, way: "down" }]));
    const pr = flatProfile(flat, bendNote(table)), ents = read(dxfText(pr, "test"));
    const notes = ents.filter((e) => e.type === "TEXT"), lines = ents.filter((e) => e.type === "LINE" && e["8"] === "BEND");
    assert.deepEqual(notes.map((e) => e["1"]).sort(), ["DOWN 45", "UP 90"]);
    assert.ok(notes.every((e) => e["8"] === "BEND"));
    for (const bend of flat.bends) {
      // Where the bend is on the flat, from the flat's own corner, put where the file puts the plate.
      const mid: P2 = [(bend.a[0] + bend.b[0]) / 2 - flat.w / 2, (bend.a[1] + bend.b[1]) / 2 - flat.h / 2];
      const [x, y] = flat.h > flat.w + 1e-9 ? [-mid[1], mid[0]] : mid;
      const note = notes.find((e) => e["1"] === `${bend.way.toUpperCase()} ${bend.angle}`)!;
      near(n(note, "10"), x, "note across", 1e-5); near(n(note, "20"), y + 0.1, "note 0.1 in above the middle of its line", 1e-5); near(n(note, "40"), 0.15, "note height", 1e-9);
      assert.ok(lines.some((e) => Math.abs((n(e, "10") + n(e, "11")) / 2 - x) < 1e-5 && Math.abs((n(e, "20") + n(e, "21")) / 2 - y) < 1e-5), "its bend line is there");
    }
  }
});
