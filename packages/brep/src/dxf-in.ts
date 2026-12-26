// WORKLIST I3 and step 2.4a: a DXF outline read into a sketch that can be edited. Reads the cut geometry a laser or another CAD
// program writes (LINE, ARC, CIRCLE and LWPOLYLINE with bulges, ASCII); ends that meet share one point, so a closed outline
// stays closed. The sketch is in inches, by the unit the file names ($INSUNITS) or, where it names none, the one the person
// typed, and is held as the file has it, so a part can be made from it at once. Anything else in the file is named and counted in `skipped`, never guessed at. The file is from outside: it must be
// whole, and how big it is, how much it draws and how long it takes are all limited.
// shortcut: no SPLINE, ELLIPSE, TEXT or old-style POLYLINE, and no binary DXF; add them when a real file needs them.
import { checkSketch, FILE_MOST_MB, FILE_UNITS, Refusal, sketchTools, UNIT_WORDS, type DrawnSketch, type FileUnit, type SketchItem, type SketchLock, type SketchPlane, type Vec3 } from "@gerarden-cad/core";

export interface DxfIn { sketch: DrawnSketch; unit: FileUnit; /** Across and up, inches. */ size: [number, number]; /** What the file holds that did not come in, each kind named and counted. */ skipped: string[] }
type Pair = readonly [code: number, value: string];
type Pt = [number, number];

/**
 * The most one file may hold. Numbers are what the sketch solver keeps: two for a point, one for a circle, three for an arc.
 * shortcut: 600 of them, because the solver runs out of memory past 700 or so (packages/solver); raise it when that is mended.
 */
export const DXF_MOST = { megabytes: FILE_MOST_MB, numbers: 600, seconds: 10 }; // CAD: from timing the biggest, docs/steps/2.4a.md
/** What $INSUNITS says, 0 being none. */
const UNITS: Record<string, FileUnit | undefined> = { 0: undefined, 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" }; // CAD: DXF unit codes
/** Ends closer than this (inches) are one point. */
const JOIN = 1e-4; // CAD: join tolerance
const TAU = 2 * Math.PI;
/** What is left out, in plain words: one, and more than one. A kind not here goes by its own name. */
const WORDS: Record<string, [string, string]> = {
  SPLINE: ["spline", "splines"], ELLIPSE: ["ellipse", "ellipses"], TEXT: ["piece of text", "pieces of text"], HATCH: ["hatch", "hatches"], DIMENSION: ["dimension", "dimensions"],
  INSERT: ["block", "blocks"], POLYLINE: ["old-style polyline", "old-style polylines"], POINT: ["point", "points"], LEADER: ["leader", "leaders"], IMAGE: ["picture", "pictures"],
};
const SAME_AS: Record<string, string> = { MTEXT: "TEXT", ATTDEF: "TEXT", ATTRIB: "TEXT", MULTILEADER: "LEADER", MPOLYGON: "HATCH" };
/** The pieces of another entity, which is counted itself. */
const PIECES = new Set(["VERTEX", "SEQEND"]);

export function dxfIn(bytes: Uint8Array, file: string, to: { name: string; plane?: SketchPlane; at?: Vec3 }, typed?: FileUnit, most = DXF_MOST): DxfIn {
  const refuse = (why: string) => new Refusal(`"${file}" ${why}. Nothing was brought in.`);
  const stop = Date.now() + most.seconds * 1000; // CAD: milliseconds
  if (bytes.length > most.megabytes * 1e6) throw refuse(`is ${(bytes.length / 1e6).toFixed(1)} MB, and the most Ivaldi opens is ${most.megabytes} MB. Ask for a simpler one`); // CAD: bytes in a megabyte
  const lines = Buffer.from(bytes).toString("latin1").split(/\r?\n/);
  if (/^AutoCAD Binary DXF/.test(lines[0]!)) throw refuse("is a binary DXF. Save it as ASCII (plain text) and open that");
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (!/^\s*\d{1,4}\s*$/.test(lines[i]!)) throw refuse(i ? `is broken at line ${i + 1}: that is not a DXF code` : "is not a DXF file, whatever its name says: it does not start as one"); // CAD: a DXF code's digits
    pairs.push([Number(lines[i]), lines[i + 1]!.trim()]);
  }
  if (!pairs.some(([code, v]) => code === 0 && v === "SECTION")) throw refuse("is not a DXF file, whatever its name says: it does not start as one");
  const last = pairs.findLast(([code, v]) => code === 0 || v);
  if (last?.[0] !== 0 || last[1] !== "EOF") throw refuse("is cut off: its last line is missing. Get the file again");

  // The unit from the header, entities from the ENTITIES section.
  const says = new Set<string>(), entities: { type: string; g: Pair[] }[] = [];
  let section = "", cur: Pair[] | undefined;
  pairs.forEach(([code, v], i) => {
    if (code === 0 && v === "SECTION") { section = pairs[i + 1]?.[1] ?? ""; return; }
    if (code === 0 && v === "ENDSEC") { section = ""; cur = undefined; return; }
    if (section === "HEADER" && code === 9 && v === "$INSUNITS") says.add(pairs[i + 1]?.[1] ?? ""); // CAD: DXF file format codes
    if (section !== "ENTITIES") return;
    if (code === 0) entities.push({ type: v, g: (cur = []) });
    else cur?.push(pairs[i]!);
  });
  const named = [...says].filter((u) => Number(u) !== 0);
  if (named.length > 1) throw refuse(`names two drawing units, so its size cannot be trusted. Save it again in one`);
  const said = named.length ? UNITS[Number(named[0])] : undefined;
  if (named.length && !said) throw refuse(`is drawn in units Ivaldi does not read${/^\d{1,3}$/.test(named[0]!) ? ` (its code is ${named[0]})` : ""}. It reads ${Object.values(UNIT_WORDS).join(", ")}`);
  if (said && typed && said !== typed) throw refuse(`says it is drawn in ${UNIT_WORDS[said]}, not ${UNIT_WORDS[typed]}. Leave the unit out`);
  const unit = said ?? typed;
  if (!unit) throw refuse("names no unit, so its size is not known. Say which it is drawn in, like unit=in or unit=mm");

  const s = sketchTools.newSketch(to.name, to.plane ?? "front", [...(to.at ?? [0, 0, 0])], true); // toward you is out, as on a plane drawn on here
  const left = new Map<string, number>(), leave = (type: string) => { const t = SAME_AS[type] ?? type; left.set(t, (left.get(t) ?? 0) + 1); };
  const round = (n: number) => Math.round(n * FILE_UNITS[unit] * 1e9) / 1e9 + 0; // CAD: rounding to 1e-9 in
  // The points by where they are, in squares the size of the join, so one is found among thousands without looking at each.
  const squares = new Map<string, string[]>(), made = { p: 0, l: 0, a: 0, o: 0 };
  const newPoint = (p: [number, number]): string => { const id = `p${++made.p}`; s.points[id] = p; return id; };
  const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
  const point = (x: number, y: number): string => {
    const p: [number, number] = [round(x), round(y)], [i, j] = p.map((n) => Math.floor(n / JOIN)) as [number, number];
    for (const a of [i, i - 1, i + 1]) for (const b of [j, j - 1, j + 1]) for (const id of squares.get(`${a},${b}`) ?? []) if (apart(s.points[id]!, p) < JOIN) return id;
    const id = newPoint(p), square = `${i},${j}`;
    squares.set(square, [...(squares.get(square) ?? []), id]);
    return id;
  };
  const add = (letter: "l" | "a" | "o", it: SketchItem) => {
    s.items[`${letter}${++made[letter]}`] = it;
    if (2 * made.p + made.o + 3 * made.a > most.numbers) throw refuse(`draws too much for one sketch, which takes up to ${most.numbers / 2} joined lines or ${most.numbers / 3} circles, and an arc counts for more. Ask for a simpler one, or a part of it`); // CAD: the numbers a circle and an arc take
  };
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const a = point(x0, y0), b = point(x1, y1);
    if (a === b) leave("line with no length"); else add("l", { line: [a, b] });
  };
  /** A counter-clockwise arc about (cx, cy) from angle a0 on by turn, radians. */
  const arc = (cx: number, cy: number, r: number, a0: number, turn: number) => {
    if (TAU - turn < 1e-9) { add("o", { circle: point(cx, cy), d: round(2 * r) }); return; } // CAD: radians; all the way round is a circle
    const from = point(cx + r * Math.cos(a0), cy + r * Math.sin(a0)), to = point(cx + r * Math.cos(a0 + turn), cy + r * Math.sin(a0 + turn));
    if (from === to) { leave("arc too short to draw"); return; }
    // The centre is the arc's own point, never one shared, so it can be held by one size below.
    const c: [number, number] = [round(cx), round(cy)], p = s.points[from]!, q = s.points[to]!;
    // An end that joined its neighbour's moved a hair, and a sketch's arc ends are the same distance from its centre: the centre
    // moves along the chord until they are, by a hair too.
    const long = apart(p, q), off = (apart(c, q) ** 2 - apart(c, p) ** 2) / (2 * long);
    if (Math.abs(off) < 1e-9) { add("a", { arc: [newPoint(c), from, to] }); return; } // CAD: inches, the rounding above
    if (Math.abs(off) > 10 * JOIN) throw refuse("has a very short arc on a very wide curve that does not meet its neighbours, so it cannot be kept exact. Ask for it with more decimal places"); // CAD: ten times the join
    add("a", { arc: [newPoint([c[0] + (q[0] - p[0]) / long * off, c[1] + (q[1] - p[1]) / long * off]), from, to] });
  };

  for (const { type, g } of entities) {
    if (Date.now() > stop) throw refuse(`took more than ${most.seconds} seconds to read, so it was stopped`);
    if (PIECES.has(type)) continue;
    const n = (code: number, or?: number): number => {
      const v = g.find(([c]) => c === code)?.[1], x = v === undefined ? or ?? NaN : v === "" ? NaN : Number(v);
      if (!Number.isFinite(x)) throw refuse(`is broken: ${/^[AEIOU]/.test(type) ? "an" : "a"} ${type} in it is missing its number ${code}`);
      return x;
    };
    // Only a name of the sort DXF uses is repeated: what is in the file is from outside, and an AI may be reading the answer.
    if (!["LINE", "ARC", "CIRCLE", "LWPOLYLINE"].includes(type)) { leave(/^[A-Z0-9_]{1,30}$/.test(type) ? type : "item of an unknown kind"); continue; } // CAD: longer than any kind DXF has
    if (n(67, 0) === 1) { leave("item on the paper sheet"); continue; } // CAD: DXF file format codes
    if (type === "LINE") {
      if (n(30, 0) !== n(31, 0)) { leave("line that is not flat"); continue; } // CAD: DXF file format codes
      line(n(10), n(20), n(11), n(21)); // CAD: DXF file format codes
      continue;
    }
    // An arc, a circle or a polyline may be drawn as seen from behind, as a mirrored one is: its across then runs the other way.
    const [nx, ny, nz] = [n(210, 0), n(220, 0), n(230, 1)], m = Math.sign(nz); // CAD: DXF file format codes
    if (Math.hypot(nx, ny) > 1e-9 || !m) { leave("curve that is not flat"); continue; } // CAD: a direction's rounding
    if (type === "LWPOLYLINE") {
      // One corner after another, each with its own bulge or none.
      const corners: { x: number; y?: number; bulge: number }[] = [];
      for (const [code, v] of g) {
        const x = v === "" ? NaN : Number(v), at = corners.at(-1);
        if ((code === 10 || code === 20 || code === 42) && !Number.isFinite(x)) throw refuse(`is broken: an LWPOLYLINE in it is missing its number ${code}`); // CAD: DXF file format codes
        if (code === 10) corners.push({ x: x * m, bulge: 0 }); else if (code === 20 && at) at.y = x; else if (code === 42 && at) at.bulge = x * m; // CAD: DXF file format codes
      }
      const says = n(90, corners.length), closed = (n(70, 0) & 1) === 1; // CAD: DXF file format codes
      if (says !== corners.length || corners.some((c) => c.y === undefined)) throw refuse(`is broken: a polyline in it says it has ${says} corners, and ${corners.length} are there`);
      for (let i = 0; i < (closed ? corners.length : corners.length - 1); i++) {
        const { x: x0, y: y0 = 0, bulge } = corners[i]!, { x: x1, y: y1 = 0 } = corners[(i + 1) % corners.length]!, d = Math.hypot(x1 - x0, y1 - y0);
        if (!bulge || !d) { line(x0, y0, x1, y1); continue; }
        // A bulge is tan(quarter of the sweep), positive counter-clockwise: the centre is h to the left of the chord's middle.
        const theta = 4 * Math.atan(bulge), h = d / 2 / Math.tan(theta / 2), r = Math.abs(d / 2 / Math.sin(theta / 2)); // CAD: DXF file format codes
        const cx = (x0 + x1) / 2 - (y1 - y0) / d * h, cy = (y0 + y1) / 2 + (x1 - x0) / d * h;
        const [ax, ay] = bulge > 0 ? [x0, y0] : [x1, y1];
        arc(cx, cy, r, Math.atan2(ay - cy, ax - cx), Math.abs(theta));
      }
      continue;
    }
    const cx = n(10) * m, cy = n(20), r = n(40); // CAD: DXF file format codes
    if (r <= 0) throw refuse(`is broken: ${type === "ARC" ? "an arc" : "a circle"} in it has no radius`);
    if (type === "CIRCLE") { arc(cx, cy, r, 0, TAU); continue; }
    const a0 = n(50) * Math.PI / 180, a1 = n(51) * Math.PI / 180, turn = ((a1 - a0) % TAU + TAU) % TAU || TAU; // CAD: DXF group codes and degrees
    arc(cx, cy, r, m > 0 ? a0 : Math.PI - a1, turn);
  }
  const skipped = [...left].map(([t, n]) => { const [one, many] = WORDS[t] ?? (t === t.toUpperCase() ? [t, t] : [t, t.replace(/^\w+/, "$&s")]); return `${n} ${n === 1 ? one : many}`; });
  if (!Object.keys(s.items).length) throw refuse(`has no lines, arcs or circles to draw${skipped.length ? ` (it has ${skipped.join(", ")})` : ""}`);
  // Held as the file has it: every point where it is, every circle its size. An arc's centre is on the line midway between its
  // ends already, so it takes one size, along the way that line runs most. A person takes a lock off to change something.
  const centres = new Set(Object.values(s.items).flatMap((it) => ("arc" in it ? [it.arc[0]] : [])));
  const locks: SketchLock[] = Object.keys(s.points).filter((id) => !centres.has(id)).map((id) => ({ fixed: id }));
  for (const [id, it] of Object.entries(s.items)) {
    if ("circle" in it) locks.push({ size: id, value: it.d });
    if (!("arc" in it)) continue;
    const [c, p, q] = it.arc.map((x) => s.points[x]!) as [Pt, Pt, Pt], k = Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0]) ? 0 : 1;
    locks.push({ [k ? "up" : "across"]: [it.arc[1], it.arc[0]], value: c[k] - p[k] });
  }
  s.locks = Object.fromEntries(locks.map((lock, i) => [`k${i + 1}`, lock]));
  checkSketch(`"${file}"`, s as never);
  const span = (k: 0 | 1) => {
    let lo = Infinity, hi = -Infinity;
    const at = (n: number) => { lo = Math.min(lo, n); hi = Math.max(hi, n); };
    for (const it of Object.values(s.items)) {
      if ("circle" in it) { const c = s.points[it.circle]![k]; at(c - it.d / 2); at(c + it.d / 2); continue; }
      if ("line" in it) { for (const p of it.line) at(s.points[p]![k]); continue; }
      const c = s.points[it.arc[0]]!, p = s.points[it.arc[1]]!, q = s.points[it.arc[2]]!, r = apart(c, p), from = Math.atan2(p[1]! - c[1]!, p[0]! - c[0]!), turn = (Math.atan2(q[1]! - c[1]!, q[0]! - c[0]!) - from + TAU) % TAU;
      at(p[k]!); at(q[k]!);
      for (const way of [0, 1, 2, 3]) if ((way * TAU / 4 - from + 2 * TAU) % TAU < turn) at(c[k]! + r * [Math.cos, Math.sin][k]!(way * TAU / 4)); // CAD: the four sides of a circle
    }
    return Math.round((hi - lo) * 1e9) / 1e9; // CAD: rounding to 1e-9 in
  };
  return { sketch: s, unit, size: [span(0), span(1)], skipped };
}
