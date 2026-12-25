// Laser DXFs (HANDOFF 4.5d). One inch DXF per laser part: closed profiles of
// exact LINE, ARC and CIRCLE entities, all on layer 0, no etch geometry. Many
// short segments standing in for a curve trip alarms P00036 and P00153 on the
// laser, so no curve is ever broken into lines here.
//
// The writer is adapted from Gorilla Tables (src/engine/core.js dxfText): R12
// (AC1009), $INSUNITS 1 (inches), entities only. Kyle nests those files today.
// Parts are laid out the way the Fusion exports are: centred on the origin,
// long side along X.
import { decimal, deg, MIN_WEB, norm, SHARPEST_POINT, sweep, thinnestWeb, type Entity, type FlatPattern, type Loop, type Mark, type P2, type Profile, type Seg, type SheetPart, type Web } from "@gerarden-cad/core";

export type { P2, Entity, Loop, Profile, Mark, Web };
export { thinnestWeb, MIN_WEB, SHARPEST_POINT };

type Sheet = Pick<SheetPart, "w" | "h" | "r" | "holes" | "notches" | "outline" | "slots">;

/** An arc shorter than this is no cut (a hair of a corner radius): it is left out and the edges either side meet (QA R-04). */
const TINY = 1e-6;

/** The cut geometry of a sheet part, centred on the origin, long side on X. */
export function profile(s: Sheet): Profile {
  const { w, h, r } = s;
  const out: Entity[] = [];
  const loops: Loop[] = [];
  if (s.outline) {
    // A shop standard outline (core outlines.ts): its lines and true arcs as they are; its own cutouts are slots.
    [s.outline.outer, ...s.outline.holes].forEach((run, k) => {
      const from = out.length;
      for (const g of tidy(run)) {
        if (g.kind === "line") { out.push({ kind: "line", a: g.a, b: g.b }); continue; }
        const [p, q] = g.ccw ? [g.a, g.b] : [g.b, g.a];
        out.push({ kind: "arc", c: g.c, r: Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]), a0: norm(deg(p[0] - g.c[0], p[1] - g.c[1])), a1: norm(deg(q[0] - g.c[0], q[1] - g.c[1])) });
      }
      loops.push({ what: k === 0 ? "the edge" : `slot ${k}`, from, to: out.length });
    });
    // A drawn plate's shaped outline (END-RESULT B9) keeps its round holes (CIRCLEs, so the thin-web check sees them) and slots.
    cutouts(s, out, loops);
    return centred(out, w, h, loops);
  }
  if (r < 0 || 2 * r > Math.min(w, h) + 1e-9) throw new Error(`corner radius ${r} does not fit a ${w} x ${h} sheet`);
  const line = (a: P2, b: P2) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) out.push({ kind: "line", a, b }); };
  // Edges counter-clockwise: start, end, direction t, inward normal m (as geom/outline.ts).
  const edges: { a: P2; b: P2; t: P2; on: (x: number, y: number) => boolean }[] = [
    { a: [r, 0], b: [w - r, 0], t: [1, 0], on: (_x, y) => Math.abs(y) < 1e-9 },
    { a: [w, r], b: [w, h - r], t: [0, 1], on: (x) => Math.abs(x - w) < 1e-9 },
    { a: [w - r, h], b: [r, h], t: [-1, 0], on: (_x, y) => Math.abs(y - h) < 1e-9 },
    { a: [0, h - r], b: [0, r], t: [0, -1], on: (x) => Math.abs(x) < 1e-9 },
  ];
  const corners: [number, number, number][] = [[w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180]];
  let used = 0;
  edges.forEach((e, i) => {
    const along = (x: number, y: number) => (x - e.a[0]) * e.t[0] + (y - e.a[1]) * e.t[1];
    const len = along(e.b[0], e.b[1]);
    const ns = s.notches.filter((n) => e.on(n.x, n.y)).sort((p, q) => along(p.x, p.y) - along(q.x, q.y));
    let cur = e.a;
    for (const n of ns) {
      used++;
      const at = along(n.x, n.y);
      if (at - n.r < along(cur[0], cur[1]) - 1e-9 || at + n.r > len + 1e-9) throw new Error("a notch runs into a corner or another notch");
      line(cur, [n.x - n.r * e.t[0], n.y - n.r * e.t[1]]);
      // The notch bites into the sheet: DXF runs it counter-clockwise from +t to -t.
      out.push({ kind: "arc", c: [n.x, n.y], r: n.r, a0: deg(e.t[0], e.t[1]), a1: deg(-e.t[0], -e.t[1]) });
      cur = [n.x + n.r * e.t[0], n.y + n.r * e.t[1]];
    }
    line(cur, e.b);
    const [cx, cy, a0] = corners[i]!;
    if (r * Math.PI / 2 > TINY) out.push({ kind: "arc", c: [cx, cy], r, a0, a1: a0 + 90 });
  });
  if (used !== s.notches.length) throw new Error("a notch is not centred on an edge of its sheet");
  loops.push({ what: "the edge", from: 0, to: out.length });
  cutouts(s, out, loops);
  return centred(out, w, h, loops);
}

/** The round holes and rounded slots cut inside a sheet, each its own loop, numbered after any the outline has. */
function cutouts(s: Sheet, out: Entity[], loops: Loop[]): void {
  const line = (a: P2, b: P2) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) out.push({ kind: "line", a, b }); };
  s.holes.forEach((o, k) => {
    loops.push({ what: `hole ${k + 1}`, from: out.length, to: out.length + 1 });
    out.push({ kind: "circle", c: [o.x, o.y], r: o.d / 2 });
  });
  const before = loops.filter((l) => l.what.startsWith("slot ")).length;
  // A rounded slot (a backer's cable slot, Client A 15): four lines and four true corner arcs, as Client A's tower backer has it.
  for (const [k, o] of (s.slots ?? []).entries()) {
    const from = out.length;
    if (o.r < 0 || 2 * o.r > Math.min(o.w, o.h) + 1e-9) throw new Error(`a slot's corner radius ${o.r} does not fit its ${o.w} x ${o.h}`);
    const a = o.w / 2 - o.r, b = o.h / 2 - o.r, X = o.x, Y = o.y, A = o.w / 2, B = o.h / 2;
    line([X - a, Y - B], [X + a, Y - B]);
    line([X + A, Y - b], [X + A, Y + b]);
    line([X + a, Y + B], [X - a, Y + B]);
    line([X - A, Y + b], [X - A, Y - b]);
    if (o.r * Math.PI / 2 > TINY) for (const [cx, cy, a0] of [[a, -b, 270], [a, b, 0], [-a, b, 90], [-a, -b, 180]] as const) out.push({ kind: "arc", c: [X + cx, Y + cy], r: o.r, a0, a1: (a0 + 90) % 360 });
    loops.push({ what: `slot ${before + k + 1}`, from, to: out.length });
  }
}

function centred(out: Entity[], w: number, h: number, loops: Loop[]): Profile {
  // Centre on the origin; a tall part turns a quarter turn so its long side runs along X.
  const turn = h > w + 1e-9;
  const map = (p: P2): P2 => {
    const x = p[0] - w / 2, y = p[1] - h / 2;
    return turn ? [-y, x] : [x, y];
  };
  const da = turn ? 90 : 0;
  const entities = out.map((e): Entity => {
    switch (e.kind) {
      case "line": return { kind: "line", a: map(e.a), b: map(e.b) };
      case "arc": return { kind: "arc", c: map(e.c), r: e.r, a0: norm(e.a0 + da), a1: norm(e.a1 + da) };
      case "circle": return { kind: "circle", c: map(e.c), r: e.r };
    }
  });
  return { entities, long: Math.max(w, h), short: Math.min(w, h), loops, plate: { w, h, turned: turn } };
}

/**
 * The laser profile of a flat pattern (F3) with its bend lines (F4): the outline is cut as any outline is, and each bend is a
 * mark on its own layer reading "UP 90" or "DOWN 45", centred and turned with the plate so it stays on its bend.
 */
export function flatProfile(f: FlatPattern, note: string): Profile {
  const pr = profile({ w: f.w, h: f.h, r: 0, holes: [], notches: [], outline: f.outline });
  const g = pr.plate!;
  const map = (p: P2): P2 => { const x = p[0] - g.w / 2, y = p[1] - g.h / 2; return g.turned ? [-y, x] : [x, y]; };
  return { ...pr, note, marks: f.bends.map((b) => ({ a: map(b.a), b: map(b.b), label: `${b.way.toUpperCase()} ${decimal(b.angle)}` })) };
}

/**
 * A run of an outline as it is cut (QA R-04): a line or arc too short to cut left out, and a line that runs straight
 * back along the line before it folded into one, so no stretch is cut twice. A square notch flush with a square corner
 * came out of the outline as up the corner and straight back down; it is cut as the plain L it is.
 */
function tidy(run: readonly Seg[]): Seg[] {
  const long = (g: Seg) => g.kind === "line" ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 1e-9
    : Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]) * Math.abs(sweep(g)) > TINY;
  let out = run.filter(long);
  for (let again = true; again && out.length > 2;) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      const g = out[i]!, h = out[(i + 1) % out.length]!;
      if (g.kind !== "line" || h.kind !== "line") continue;
      const u = [g.b[0] - g.a[0], g.b[1] - g.a[1]] as const, v = [h.b[0] - h.a[0], h.b[1] - h.a[1]] as const;
      if (u[0] * v[0] + u[1] * v[1] >= 0 || Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-9 * Math.hypot(...u) * Math.hypot(...v)) continue;
      // g runs out and h straight back over it: one line from where g starts to where h ends.
      // The last and the first: start the run at the last, so the two sit side by side.
      const k = i === out.length - 1 ? 0 : i;
      if (k !== i) out = [g, ...out.slice(0, -1)];
      const one: Seg = { kind: "line", a: g.a, b: h.b };
      out.splice(k, 2, ...(long(one) ? [one] : []));
      again = true;
      break;
    }
  }
  return out;
}


const f = (v: number) => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);

/** R12 DXF text, inches, every entity on layer 0. */
export function dxfText(pr: Profile, comment: string): string {
  const xs = pr.entities.flatMap((e) => e.kind === "line" ? [e.a[0], e.b[0]] : [e.c[0] - e.r, e.c[0] + e.r]);
  const ys = pr.entities.flatMap((e) => e.kind === "line" ? [e.a[1], e.b[1]] : [e.c[1] - e.r, e.c[1] + e.r]);
  const o = ["999", (pr.note ? `${comment} ${pr.note}` : comment).replace(/[\u0000-\u001f\u007f]+/g, " "), "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "1",
    "9", "$EXTMIN", "10", f(Math.min(...xs)), "20", f(Math.min(...ys)), "30", f(0),
    "9", "$EXTMAX", "10", f(Math.max(...xs)), "20", f(Math.max(...ys)), "30", f(0),
    "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (const e of pr.entities) {
    if (e.kind === "line") o.push("0", "LINE", "8", "0", "10", f(e.a[0]), "20", f(e.a[1]), "30", f(0), "11", f(e.b[0]), "21", f(e.b[1]), "31", f(0));
    else if (e.kind === "arc") o.push("0", "ARC", "8", "0", "10", f(e.c[0]), "20", f(e.c[1]), "30", f(0), "40", f(e.r), "50", f(e.a0), "51", f(e.a1));
    else o.push("0", "CIRCLE", "8", "0", "10", f(e.c[0]), "20", f(e.c[1]), "30", f(0), "40", f(e.r));
  }
  // Bend lines are layer BEND, apart from the cut on layer 0, so the laser never cuts them (F4). TEXT sits at each line's middle.
  for (const m of pr.marks ?? []) {
    o.push("0", "LINE", "8", "BEND", "10", f(m.a[0]), "20", f(m.a[1]), "30", f(0), "11", f(m.b[0]), "21", f(m.b[1]), "31", f(0));
    o.push("0", "TEXT", "8", "BEND", "10", f((m.a[0] + m.b[0]) / 2), "20", f((m.a[1] + m.b[1]) / 2 + 0.1), "30", f(0), "40", f(0.15), "1", m.label.replace(/[\u0000-\u001f\u007f]+/g, " ")); // CAD: bend line label height and lift on the drawing, not a shop number
  }
  o.push("0", "ENDSEC", "0", "EOF");
  return o.join("\r\n") + "\r\n";
}
