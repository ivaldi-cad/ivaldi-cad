// END-RESULT B5: drawn plates on the shop drawing set. Each plate is drawn flat, as its laser file cuts it (looking at
// its sketch face, the lower left corner at 0, 0), so the sheet, the sketch and the DXF agree whichever plane it was
// drawn on. Sizes: the plate's width and height; where each hole and slot sits, measured from the lower left corner
// (each position once); a callout per hole size and slot size; the corner radius (a round plate or slot by its
// diameter). Up to three plates a sheet. No size or name stands on another, on a line or on the plate, or off the drawing
// area (row E61): a sheet that comes out clean is left as it is, else its plates are drawn with room for them, and what
// still has no place is said in the notes.
import { drawnName, drawnOutline, FINISH_WORDS, fractionWithDecimal, Refusal, segPoints, STOCK, type DrawnPlate } from "@gerarden-cad/core";
import { DIM, dimMarks, dimText, leaderMarks, sides, ruler, type Dim, type Leader, type Line, type Rect } from "./dims.ts";
import { VIEW_AREA, type Label, type ViewSheet } from "./beds.ts";
import { at, ptPerInch, SCALES, type Box2, type Placed, type ViewLines } from "./views.ts";

export const PLATES_PER_SHEET = 3;

const f = (n: number) => +n.toFixed(5);
/** An arc as a fine polyline (chords of 0.02 in at most), in SVG's y-down: v is written as -v. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, move: boolean): string {
  const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r / 0.02));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (a1 - a0) * i / n;
    return `${i === 0 && move ? "M" : "L"} ${f(cx + r * Math.cos(a))} ${f(-(cy + r * Math.sin(a)))}`;
  }).join(" ");
}
/** A rectangle with round corners (radius r, 0 for square), lower left at (x, y). */
function rounded(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 1e-9) return `M ${f(x)} ${f(-y)} L ${f(x + w)} ${f(-y)} L ${f(x + w)} ${f(-(y + h))} L ${f(x)} ${f(-(y + h))} Z`;
  const q = Math.PI / 2;
  return [arc(x + w - r, y + r, r, -q, 0, true), arc(x + w - r, y + h - r, r, 0, q, false),
    arc(x + r, y + h - r, r, q, 2 * q, false), arc(x + r, y + r, r, 2 * q, 3 * q, false), "Z"].join(" ");
}

/** The plate's lines, flat, in its own inches. */
export function plateLines(d: DrawnPlate): ViewLines {
  // A chamfered or notched plate (END-RESULT B9) is drawn from its outline, as its laser file is cut.
  const o = drawnOutline(d);
  const edge = o ? `M ${o.outer.flatMap((g) => segPoints(g, 96)).map((q) => `${f(q[0])} ${f(-q[1])}`).join(" L ")} Z` : "";
  const paths = [o ? edge : rounded(0, 0, d.w, d.h, d.r ?? 0)];
  for (const o of d.holes ?? []) paths.push(arc(o.x, o.y, o.d / 2, 0, 2 * Math.PI, true));
  for (const s of d.slots ?? []) paths.push(rounded(s.x - s.w / 2, s.y - s.h / 2, s.w, s.h, s.r));
  return { dir: "front", paths, box: { u0: 0, v0: 0, u1: d.w, v1: d.h } };
}

/**
 * Is a w x h rectangle with round corners r a circle (a round foot pad, a round slot)? The shop reads it as a disc or a
 * hole of diameter w, and the solid and the laser file cut it as one (QA NEW-01, the same test as the solid's).
 */
const isRound = (w: number, h: number, r: number) => Math.abs(w - h) < 1e-6 && r >= Math.min(w, h) / 2 - 1e-6;

/** How many of each: "4 x" before a callout when there is more than one. */
const times = (n: number) => (n > 1 ? `${n} x ` : "");

/** Each position once, itself and not rounded, so its exact size prints as the cut list has it. */
const once = (xs: number[]) => [...new Map(xs.map((x) => [x.toFixed(4), x])).values()].filter((x) => x > 1e-6).sort((a, b) => a - b); // CAD: rounding

/**
 * The positions a plate's sheet sizes, from its lower left corner: each hole, slot, notch centre and corner of a free
 * outline, across (below the plate) and up (on its right), each once; its own width and height are sized already.
 */
function positions(d: DrawnPlate): { across: number[]; up: number[] } {
  const cuts = [...(d.holes ?? []).map((o) => [o.x, o.y]), ...(d.slots ?? []).map((s) => [s.x, s.y])] as [number, number][];
  // A notch's centre: along the bottom or top it is an across position, along a side an up one.
  const ns = d.notches ?? [], corners = d.shape ?? [];
  const across = [...cuts.map((c) => c[0]), ...ns.filter((n) => n.edge === "bottom" || n.edge === "top").map((n) => n.at), ...corners.map((p) => p.x)];
  const up = [...cuts.map((c) => c[1]), ...ns.filter((n) => n.edge === "left" || n.edge === "right").map((n) => n.at), ...corners.map((p) => p.y)];
  return { across: once(across).filter((u) => u.toFixed(4) !== d.w.toFixed(4)), up: once(up).filter((v) => v.toFixed(4) !== d.h.toFixed(4)) }; // CAD: rounding
}

/**
 * The plates side by side at the largest scale that fits, each with room for its sizes: its height on the left, its
 * up positions on the right, so one plate's sizes never run into the next plate's.
 */
function placePlates(boxes: Box2[], pads: [number, number][], room?: Room): { n: number; places: Placed[] } | undefined {
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const padW = pads.reduce((t, p) => t + p[0] + p[1], 0);
  const h = Math.max(...boxes.map((b) => b.v1 - b.v0));
  const n = SCALES.find((k) => boxes.reduce((t, b) => t + (b.u1 - b.u0) * ptPerInch(k), 0) + padW <= 0.9 * W && (room ? boxes.every((b, i) => room.below + (b.v1 - b.v0) * ptPerInch(k) + room.above[i]! <= H) : h * ptPerInch(k) <= 0.75 * H));
  if (n === undefined) return undefined;
  const s = ptPerInch(n);
  const space = (W - boxes.reduce((t, b) => t + s * (b.u1 - b.u0), 0) - padW) / (boxes.length + 1);
  const spare = room ? H - room.below - Math.max(...boxes.map((b, i) => (b.v1 - b.v0) * s + room.above[i]!)) : 0; // CAD: points left over
  const floor = room ? VIEW_AREA.y0 + room.below + spare / 2 : (VIEW_AREA.y0 + VIEW_AREA.y1) / 2 - h * s / 2; // CAD: a midpoint
  let x = VIEW_AREA.x0 + space;
  const places = boxes.map((b, i) => {
    x += pads[i]![0];
    const p = { x: x - s * b.u0, y: floor - s * b.v0, s };
    x += s * (b.u1 - b.u0) + pads[i]![1] + space;
    return p;
  });
  return { n, places };
}

/** Points kept under the plates for their position sizes and names, and over each for its width and callouts. */
interface Room { below: number; above: number[] }

/** A name in lines no wider than the sheet, cut at a space where it has one. */
function nameLines(name: string): string[] {
  const wide = 0.95 * (VIEW_AREA.x1 - VIEW_AREA.x0), fits = (s: string) => ruler.font("Helvetica-Bold").fontSize(DIM.size).widthOfString(s) <= wide; // CAD: share of the sheet a line of a name may take
  const out: string[] = [];
  let rest = [...name];
  while (!fits(rest.join(""))) {
    let k = rest.length - 1;
    while (k > 1 && !fits(rest.slice(0, k).join(""))) k--;
    const space = rest.lastIndexOf(" ", k);
    if (space > 0) k = space;
    out.push(rest.slice(0, k).join(""));
    rest = rest.slice(rest[k] === " " ? k + 1 : k);
  }
  return [...out, rest.join("")];
}

/** Where a text stands and the lines that come with it; own: those of them its own text must keep off too. */
type Marks = { box: Rect; lines: Line[]; own?: Line[] };
const SLACK = 1; // CAD: points two texts may share, as a number's box reaches a little into its own fraction's

/** Whether a line passes through a box. */
function crosses([[x0, y0], [x1, y1]]: Line, [l, b, r, t]: Rect): boolean {
  let lo = 0, hi = 1;
  for (const [p, d, a, z] of [[x0, x1 - x0, l, r], [y0, y1 - y0, b, t]] as const) {
    if (Math.abs(d) < 1e-9) { if (p <= a || p >= z) return false; continue; }
    const u = (a - p) / d, v = (z - p) / d;
    lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
  }
  return lo < hi;
}
const overlap = (a: Rect, b: Rect) => a[0] < b[2] - SLACK && b[0] < a[2] - SLACK && a[1] < b[3] - SLACK && b[1] < a[3] - SLACK; // CAD: corners of a box, by index

/** Whether a text stands on a line of its own, off the drawing area, on a plate, on one of these others, or one's line runs through the other. */
function clashes(m: Marks, others: Marks[], plates: Rect[]): boolean {
  const a = VIEW_AREA, [l, b, r, t] = m.box;
  return (m.own ?? []).some((s) => crosses(s, m.box)) || l < a.x0 || r > a.x1 || b < a.y0 || t > a.y1 || m.lines.flat().some(([x, y]) => x < a.x0 || x > a.x1 || y < a.y0 || y > a.y1)
    || plates.some((p) => overlap(m.box, p))
    || others.some((o) => overlap(m.box, o.box) || o.lines.some((s) => crosses(s, m.box)) || m.lines.some((s) => crosses(s, o.box)));
}

/** A plate's name as drawViewSheet draws it: centred, hanging from its point. */
function labelMarks(l: Label): Marks {
  const w = ruler.font("Helvetica-Bold").fontSize(DIM.size).widthOfString(l.text);
  return { box: [l.at[0] - w / 2, l.at[1] - DIM.size, l.at[0] + w / 2, l.at[1]], lines: [] }; // CAD: a midpoint
}

/** A sheet of drawn plates; left: what had no place on it, in words, plate by plate; bare: what is drawn without its exact size. */
export interface PlateSheet extends ViewSheet { left: string[][]; bare: string[][] }

/** The most a plate has of each on a sheet: rows of position sizes under it, columns of them on its right, callouts over it. More go in the notes. */
interface Most { rows: number; columns: number; calls: number }
/** First fewer rows, then fewer of all, to the plate and its own two sizes alone: a plate that can be cut always gets a drawing. */
const MOST: Most[] = [...[12, 10, 8, 6, 4, 2, 0].map((rows) => ({ rows, columns: 24, calls: 12 })), ...[16, 8, 4, 0].map((n) => ({ rows: Math.min(n, 4), columns: n, calls: Math.min(n, 12) }))]; // CAD: rows on the sheet
/** How far right of its hole a callout may start, points: the usual place first. */
const ELBOWS = [14, 40, 70, 110, 160, -20, -60, -110, -160, -240, -320]; // CAD: places on the sheet, points

/** A plate's callouts, one for each hole, slot, notch and corner size, each with the point it starts from (the plate's inches). */
function callouts(d: DrawnPlate): { text: string; from: [number, number] }[] {
  const ns = d.notches ?? [], corners = d.shape ?? [];
  const pt = (u: number, v: number): [number, number] => [u, v];
  const sizes = new Map<string, { n: number; from: [number, number]; text: string }>();
  // Two share a callout only when every size of them is the same, printed alike or not.
  const call = (text: string, of: number[], from: [number, number]) => {
    const k = [text, ...of.map((x) => x.toFixed(6))].join("|"), s = sizes.get(k) ?? { n: 0, from, text }; // CAD: rounding
    s.n++; sizes.set(k, s);
  };
  // From the highest of each size (then the leftmost), so the line up to its callout crosses nothing of the plate.
  const high = <T extends { x: number; y: number }>(xs: T[]) => [...xs].sort((p, q) => q.y - p.y || p.x - q.x);
  // A round slot is a hole to the shop: called by its diameter, and counted with the holes of its size.
  const round = (d.slots ?? []).filter((o) => isRound(o.w, o.h, o.r));
  for (const o of high([...(d.holes ?? []), ...round.map((sl) => ({ x: sl.x, y: sl.y, d: sl.w }))])) call(`Ø${fractionWithDecimal(o.d)}`, [o.d], pt(o.x + o.d / 2 * Math.SQRT1_2, o.y + o.d / 2 * Math.SQRT1_2));
  for (const o of high((d.slots ?? []).filter((sl) => !round.includes(sl))))
    call(`${fractionWithDecimal(o.w)} x ${fractionWithDecimal(o.h)} SLOT${o.r > 1e-9 ? `, R ${fractionWithDecimal(o.r)}` : ""}`, [o.w, o.h, o.r], pt(o.x + o.w / 2 - o.r + o.r * Math.SQRT1_2, o.y + o.r * Math.SQRT1_2));
  for (const n of ns) {
    // From the middle of the notch's floor.
    const mid: [number, number] = n.edge === "bottom" ? [n.at, n.depth] : n.edge === "top" ? [n.at, d.h - n.depth] : n.edge === "left" ? [n.depth, n.at] : [d.w - n.depth, n.at];
    call(`${fractionWithDecimal(n.w)} x ${fractionWithDecimal(n.depth)} DEEP NOTCH`, [n.w, n.depth], mid);
  }
  // The corners, from the top left one: a chamfer from its middle, a radius from its arc's middle.
  const r = d.r ?? 0, ch = d.chamfer ?? 0;
  if (ch > 1e-9) call(`${fractionWithDecimal(ch)} x 45° CHAMFER TYP`, [ch], pt(ch / 2, d.h - ch / 2));
  // A round plate (a foot pad) is a disc to the shop: its diameter, not its corner radius.
  else if (r > 1e-9) call(isRound(d.w, d.h, r) ? `Ø${fractionWithDecimal(d.w)}` : `R ${fractionWithDecimal(r)} TYP`, [r, 0], pt(r - r * Math.SQRT1_2, d.h - r + r * Math.SQRT1_2)); // its own callout: a hole as big is not the plate
  // Each rounded corner of a free outline, from its arc's middle, one callout per radius.
  const o = corners.length ? drawnOutline(d) : undefined;
  // From the highest arc of each radius (then the leftmost), as for holes, so its line crosses the least of the plate.
  const arcs = (o?.outer ?? []).flatMap((g) => {
    if (g.kind !== "arc") return [];
    const rr = Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]);
    const m = [(g.a[0] + g.b[0]) / 2 - g.c[0], (g.a[1] + g.b[1]) / 2 - g.c[1]], ml = Math.hypot(m[0]!, m[1]!) || 1;
    return [{ rr, x: g.c[0] + m[0]! / ml * rr, y: g.c[1] + m[1]! / ml * rr }];
  });
  // A free outline that is all one circle (a round pad's four corners, each rounded half its width: QA R2-06) is the same
  // disc to the laser as a pad drawn with r, so it is called the same way, by its diameter, from its highest arc.
  // A closed loop of arcs alone, all about one centre at one radius, is the whole circle.
  const loop = (o?.outer ?? []).filter((g) => g.kind === "arc" || Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 1e-6);
  const c0 = loop[0]?.kind === "arc" ? loop[0].c : undefined;
  const disc = c0 !== undefined && arcs.every((g) => Math.abs(g.rr - arcs[0]!.rr) < 1e-6)
    && loop.every((g) => g.kind === "arc" && Math.hypot(g.c[0] - c0[0], g.c[1] - c0[1]) < 1e-6);
  if (disc) { const g = high(arcs)[0]!; call(`Ø${fractionWithDecimal(2 * g.rr)}`, [g.rr, 0], pt(g.x, g.y)); }
  else for (const g of high(arcs)) call(`R ${fractionWithDecimal(g.rr)}`, [g.rr], pt(g.x, g.y));
  return [...sizes.values()].map((c) => ({ text: `${times(c.n)}${c.text}`, from: c.from }));
}

/** The exact sizes in a callout. */
const EXACT = / \[[\d.]+\]/g;

/** One sheet of drawn plates (at most PLATES_PER_SHEET), side by side at one scale. */
export function plateSheet(plates: DrawnPlate[]): PlateSheet {
  const sheet = layPlates(plates);
  if (sheet) return sheet;
  // QA BUG-03: said in plain words, naming the plates, so the shop files are refused rather than failing on the server.
  const list = plates.map((p) => `"${p.name}"`), many = list.length > 1;
  throw new Refusal(`${many ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)} do` : `${list[0]} does`} not fit a drawing sheet at any standard scale, even 1:${SCALES.at(-1)}; draw ${many ? "them" : "it"} in smaller pieces.`);
}

function layPlates(plates: DrawnPlate[]): PlateSheet | undefined {
  const usual = draft(plates), boxes = (s: Draft) => s.views.map(({ lines: l, place: p }): Rect => [...at(p, l.box.u0, l.box.v0), ...at(p, l.box.u1, l.box.v1)]);
  const none = plates.map((): string[] => []);
  const all = usual?.items.map(({ marks }) => marks) ?? [], on = usual ? boxes(usual) : [];
  if (usual && !usual.items.some((it, i) => clashes(it.marks, all.filter((_, j) => j !== i), on))) {
    const { items: _, over: __, ...sheet } = usual;
    return { ...sheet, left: none, bare: none };
  }
  let d: Draft | undefined;
  for (const most of MOST) if ((d = draft(plates, most) ?? draft(plates, most, true))) break;
  if (!d) return undefined;
  // Each in turn takes the first place where it is clear of the plates and of all that is placed already.
  const plate = boxes(d), placed: Marks[] = [], left = d.over.map((o) => [...o]), bare = plates.map((): string[] => []);
  const dims: Dim[] = [], leaders: Leader[] = [], labels: Label[] = [];
  for (const it of d.items) {
    const { dim, leader, label } = it;
    // With its exact size; where that finds no room, the fraction alone and the exact size in the notes. A callout that
    // would then read like another of its plate is not told apart by the notes, so it goes there whole.
    const alone = leader?.text.replace(EXACT, ""), twin = d.items.some((o) => o !== it && o.plate === it.plate && o.leader?.text.replace(EXACT, "") === alone);
    const say = () => bare[it.plate]!.push(it.words);
    const tries: { marks: Marks; put: () => void }[] = dim
      ? (dim.bare || !dimText(dim.value).exact ? [dim] : [dim, { ...dim, bare: true as const }]).flatMap((s) => ([-1, 1] as const).map((clear) => { const x = { ...s, clear }; return { marks: dimMarks(ruler, x), put: () => { dims.push(x); if (x.bare) say(); } }; }))
      : leader ? (alone === leader.text || twin ? [leader.text] : [leader.text, alone!]).flatMap((text) => ELBOWS.map((e) => { const x: Leader = { ...leader, text, to: [leader.from[0] + e, leader.to[1]] }; return { marks: leaderMarks(ruler, x), put: () => { leaders.push(x); if (text !== leader.text) say(); } }; }))
      : [{ marks: it.marks, put: () => labels.push(label!) }];
    const ok = tries.find((t) => !clashes(t.marks, placed, plate));
    if (ok) { placed.push(ok.marks); ok.put(); } else left[it.plate]!.push(it.words);
  }
  return { views: d.views, dims, leaders, labels, scale: d.scale, left, bare };
}

/** A size, callout or name on a sheet being laid out: whose it is, how the notes say it, and where it stands. */
interface Item { plate: number; words: string; marks: Marks; dim?: Dim; leader?: Leader; label?: Label }
interface Draft extends ViewSheet { items: Item[]; /** What is past the most a plate may have, in words. */ over: string[][] }

/** The sheet with everything in its usual place; with most, at a scale that leaves room for that many; bare, no size with its exact size beside it. Undefined: no scale fits. */
function draft(plates: DrawnPlate[], most?: Most, bare?: true): Draft | undefined {
  const lines = plates.map(plateLines);
  const over = plates.map((): string[] => []), items: Item[] = [];
  const pos = plates.map(positions).map(({ across, up }, i) => {
    if (most === undefined) return { across, up };
    over[i]!.push(...across.slice(most.rows).map((u) => `${fractionWithDecimal(u)} across`), ...up.slice(most.columns).map((v) => `${fractionWithDecimal(v)} up`));
    return { across: across.slice(0, most.rows), up: up.slice(0, most.columns) };
  });
  const names = plates.map((d) => (most === undefined ? [drawnName(d)] : nameLines(drawnName(d))));
  const room = most === undefined ? undefined : {
    below: Math.max(...pos.map((q, i) => DIM.off * (q.across.length + 1) + 6 + (DIM.size + 2) * names[i]!.length)), // CAD: the name's place, points
    above: plates.map((d) => DIM.off * 1.8 + 16 * Math.min(callouts(d).length, most.calls)), // CAD: the callouts' rows, points
  };
  // Room for the height on the left (one row of sizes and its text) and the up positions on the right.
  // An upright size's exact size in brackets reaches further right than the usual step, so what is right of it moves out.
  const past = (v: number, next: number) => (!bare && dimText(v).exact ? Math.max(DIM.off, sides(v)[1] + next + DIM.gap) : DIM.off);
  const steps = pos.map((q) => q.up.map((v, k) => (k ? past(q.up[k - 1]!, sides(v)[0]) : DIM.off)));
  const left = plates.map((d) => past(d.h, 0));
  const laid = placePlates(lines.map((l) => l.box), pos.map((q, i) => [left[i]! + DIM.size * 2, steps[i]!.reduce((t, x) => t + x, 0) + Math.max(DIM.size * 2, sides(q.up.at(-1) ?? 0, bare)[1])]), room);
  if (!laid) return undefined;
  const { n, places } = laid;
  const dims: Dim[] = [], leaders: Leader[] = [], labels: Label[] = [];
  plates.forEach((d, i) => {
    const size = (s: Dim, words: string) => { const x: Dim = bare && dimText(s.value).exact ? { ...s, bare } : s; dims.push(x); items.push({ plate: i, words, marks: dimMarks(ruler, x), dim: x }); };
    const P = places[i]!, pt = (u: number, v: number) => at(P, u, v), b: Box2 = lines[i]!.box;
    // The plate's size: its width above, its height on the left.
    size({ a: pt(0, d.h), b: pt(d.w, d.h), axis: "h", at: pt(0, d.h)[1] + DIM.off, value: d.w }, `${fractionWithDecimal(d.w)} wide`);
    size({ a: pt(0, 0), b: pt(0, d.h), axis: "v", at: pt(0, 0)[0] - left[i]!, value: d.h }, `${fractionWithDecimal(d.h)} high`);
    // Where the holes, slots, notches and corners sit, from the lower left corner: each across position once below,
    // each up position once on the right, nearest first.
    const { across: acrossDims, up: upDims } = pos[i]!;
    acrossDims.forEach((u, k) => size({ a: pt(0, 0), b: pt(u, 0), axis: "h", at: pt(0, 0)[1] - DIM.off * (k + 1), value: u }, `${fractionWithDecimal(u)} across`));
    let out = pt(b.u1, 0)[0];
    upDims.forEach((v, k) => size({ a: pt(b.u1, 0), b: pt(b.u1, v), axis: "v", at: out += steps[i]![k]!, value: v }, `${fractionWithDecimal(v)} up`));
    // The callouts stand above the plate, past its width, so no text crosses a line of the plate.
    let up = 0;
    const above = pt(0, d.h)[1] + DIM.off * 1.8;
    // The rightmost start takes the lowest row: each line then stays left of the callouts below it.
    const calls = callouts(d).map((c) => ({ ...c, from: pt(...c.from) }));
    for (const { text, from } of calls.sort((p, q) => q.from[0] - p.from[0])) {
      if (up >= (most?.calls ?? Infinity)) { over[i]!.push(text); continue; }
      const x: Leader = { from, to: [from[0] + 14, above + 16 * up++], text };
      leaders.push(x); items.push({ plate: i, words: text, marks: leaderMarks(ruler, x), leader: x });
    }
    // The plate's name under it, below its position sizes.
    const below = acrossDims.length;
    names[i]!.forEach((text, k) => {
      const x: Label = { at: [pt(d.w / 2, 0)[0], pt(0, 0)[1] - DIM.off * (below + 1) - 6 - (DIM.size + 2) * k], text }; // CAD: line pitch, points
      labels.push(x); items.push({ plate: i, words: "its name", marks: labelMarks(x), label: x });
    });
  });
  // Sizes find their places first, then callouts, then names.
  const kind = (it: Item) => (it.dim ? 0 : it.leader ? 1 : 2); // CAD: an order, not a size
  items.sort((p, q) => kind(p) - kind(q));
  return { items, over, views: lines.map((l, i) => ({ lines: l, place: places[i]! })), dims, leaders, labels, scale: `1:${n}` };
}

/** The sheet's notes: each plate, what it is cut from and its finish, then how the sizes are given. */
export function plateNotes(plates: DrawnPlate[], qty: number, per: string): string[] {
  // A wood panel (END-RESULT B6) says its wood, its finish and which way its grain runs; the wood shop cuts it.
  const wood = (d: DrawnPlate) => STOCK.get(d.stock)?.kind === "wood";
  const what = (d: DrawnPlate) => wood(d)
    ? `${STOCK.get(d.stock)!.label}, ${FINISH_WORDS[d.finish ?? "stain per job"]}, grain ${d.grain}`
    : `${d.stock.replace(/^sheet /, "")}, ${d.finish ?? "raw"}`;
  const cut = plates.some(wood) ? (plates.every(wood) ? "as the wood shop cuts them" : "as the laser and the wood shop cut them") : "as the laser cuts them";
  // The name is in the note itself.
  const sheet = plateSheet(plates), left = sheet.left.map((l) => l.filter((x) => x !== "its name"));
  return [
    ...plates.map((d) => `${drawnName(d)}: ${what(d)}. QTY 1 PER ${per}, BUILD ${qty}.`),
    ...plates.flatMap((d, i) => (left[i]!.length ? [`${drawnName(d)}: no room on this sheet to draw ${left[i]!.join(", ")}.`] : [])),
    ...plates.flatMap((d, i) => (sheet.bare[i]!.length ? [`${drawnName(d)}: no room on this sheet for the exact size of ${sheet.bare[i]!.join(", ")}.`] : [])),
    `Drawn plates are drawn flat, ${cut}. Sizes from the lower left corner.`,
  ];
}

const crowded = (s: PlateSheet | undefined) => !s || [...s.left, ...s.bare].some((l) => l.length);

/** The drawn plates in sheets of PLATES_PER_SHEET; plates that would crowd each other off a sheet get one each. */
export const plateGroups = (plates: DrawnPlate[]): DrawnPlate[][] =>
  Array.from({ length: Math.ceil(plates.length / PLATES_PER_SHEET) }, (_, i) => plates.slice(i * PLATES_PER_SHEET, (i + 1) * PLATES_PER_SHEET))
    .flatMap((g) => (g.length > 1 && crowded(layPlates(g)) ? g.map((d) => [d]) : [g]));
