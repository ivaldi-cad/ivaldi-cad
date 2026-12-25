// No number on a view sheet stands on a line or on another number (step 2.44d, row E61 of the error list). A sheet where none
// does is drawn as it was laid out. Else each number that stands on something takes the nearest place where it is clear: past
// the end of its own line, or with its line further from the view. Where no place is left the sheet says so, and its maker
// draws it at the next smaller scale or refuses it.
import { DIM, LEADER, dimInk, leaderMarks, ruler, type Dim, type Leader, type Line, type Rect } from "./dims.ts";
import type { Label, ViewSheet } from "./beds.ts";
import { at } from "./views.ts";

/** Whether a line passes through a box. */
export function crosses([[x0, y0], [x1, y1]]: Line, [l, b, r, t]: Rect): boolean {
  let lo = 0, hi = 1;
  for (const [p, d, a, z] of [[x0, x1 - x0, l, r], [y0, y1 - y0, b, t]] as const) {
    if (Math.abs(d) < 1e-9) { if (p <= a || p >= z) return false; continue; } // CAD: rounding, a line that runs along the other axis
    const u = (a - p) / d, v = (z - p) / d;
    lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
  }
  return lo < hi;
}

/** Where a name stands, as drawViewSheet draws it: centred, hanging from its point. */
export function labelBox(l: Label): Rect {
  const w = ruler.font("Helvetica-Bold").fontSize(DIM.size).widthOfString(l.text);
  return [l.at[0] - w / 2, l.at[1] - DIM.size, l.at[0] + w / 2, l.at[1]]; // CAD: a midpoint
}

/** What one size or callout puts on the sheet. along: the line its number stands in, and that line's arrows. */
interface Ink { boxes: Rect[]; lines: Line[]; along: Line[] }
/** On something: figures reach this far into their own box's edge, points, so nearer is on it (as row E61's test has it). */
const ON = -0.55; // CAD: space on the sheet
/** Room round a number that is given a new place: to its own lines, the least dims.ts leaves one in its gap, and to all else. */
const OWN = 0.5, ROOM = 2.5; // CAD: space on the sheet
/** From one place that is tried to the next, and the least between two lines of sizes side by side. */
const STEP = 2, BESIDE = 6; // CAD: space on the sheet

const grow = ([l, b, r, t]: Rect, by: number): Rect => [l - by, b - by, r + by, t + by];
const meet = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; // CAD: corners of a box, by index
const inside = (box: Rect, [x0, y0, x1, y1]: Rect) => box[0] >= x0 && box[1] >= y0 && box[2] <= x1 && box[3] <= y1; // CAD: corners of a box, by index
const around = (ls: readonly Line[]): Rect => {
  const xs = ls.flatMap(([a, b]) => [a[0], b[0]]), ys = ls.flatMap(([a, b]) => [a[1], b[1]]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** The room a size's line takes: beside it half the least between two, and to its ends, less a hair. */
const band = (k: Ink): Rect => {
  const [l, b, r, t] = around(k.along), hair = 0.1, wide = BESIDE / 2; // CAD: space on the sheet
  return r - l < t - b ? [l - wide, b + hair, r + wide, t - hair] : [l + hair, b - wide, r - hair, t + wide];
};

const sizeInk = (d: Dim): Ink => { const { boxes, extensions, along } = dimInk(d); return { boxes, lines: [...extensions, ...along], along }; };
function calloutInk(l: Leader): Ink {
  const { box, lines } = leaderMarks(ruler, l);
  return { boxes: [box], lines: [...lines, [l.to, [l.to[0] + LEADER.shoulder, l.to[1]]]], along: [] };
}

/** A view's lines on the sheet, those of each path together with the box round them. */
const viewLines = (s: ViewSheet) => s.views.flatMap(({ lines, place }) => lines.paths.map((d) => {
  const p = [...d.matchAll(/(-?[\d.e-]+) (-?[\d.e-]+)/g)].map((q) => at(place, +q[1]!, -q[2]!));
  const pieces = p.slice(1).map((b, i): Line => [p[i]!, b]);
  return { pieces, box: around(pieces) };
}));

/**
 * The whole piece's sizes its views have to give (whole.ts), each once on a sheet: over the view and left of it, past what is there.
 * One size seen from two sides is the same way along the piece, not along the paper: a width may be as much as a length.
 */
function wholeSizes(s: ViewSheet): Dim[] {
  const out: Dim[] = [], given: { along: "x" | "y" | "z"; value: number }[] = [];
  for (const { lines: { dir, box, overall = [] }, place } of s.views) for (const o of overall) {
    const h = o.axis === "h", value = h ? o.b[0] - o.a[0] : o.b[1] - o.a[1];
    const along = h ? (dir === "left" || dir === "right" ? "y" : "x") : dir === "top" ? "y" : "z";
    if (given.some((g) => g.along === along && Math.abs(g.value - value) < 1e-6)) continue; // CAD: the same size, inches
    given.push({ along, value });
    out.push({ a: at(place, ...o.a), b: at(place, ...o.b), axis: o.axis, at: h ? at(place, 0, box.v1)[1] + DIM.off : at(place, box.u0, 0)[0] - DIM.off, value });
  }
  return out;
}

/** The sheet with every number clear and in the drawing area, or undefined when they do not all find room at this scale. */
export function clearNumbers(s: ViewSheet, { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }): ViewSheet | undefined {
  const area: Rect = [x0, y0, x1, y1];
  const drawn = viewLines(s), frames = s.views.map(({ lines: { box: b }, place }): Rect => [...at(place, b.u0, b.v0), ...at(place, b.u1, b.v1)]);
  if (!frames.every((f) => inside(f, area))) return undefined;
  const names = (s.labels ?? []).map(labelBox);
  /** Whether a number stands on a line of a view or a name, or nearer to one than this. */
  const onView = (ink: Ink, room: number) => ink.boxes.some((b) => { const g = grow(b, room); return names.some((n) => meet(g, n)) || drawn.some((v) => meet(g, grow(v.box, STEP)) && v.pieces.some((l) => crosses(l, g))); });
  const onOther = (ink: Ink, o: Ink, room: number) => ink.boxes.some((b) => { const g = grow(b, room); return o.boxes.some((x) => meet(g, grow(x, Math.min(room, 0)))) || o.lines.some((l) => crosses(l, g)); });
  const onOwn = (ink: Ink, room: number) => ink.boxes.some((b) => ink.lines.some((l) => crosses(l, grow(b, room))));
  /** Two lines of sizes over one another, or side by side with less than the least room; in a chain one begins where the other ends. */
  const over = (a: Ink, b: Ink) => a.along.length > 0 && b.along.length > 0 && meet(band(a), band(b));

  const sizes = wholeSizes(s), items = [...[...s.dims, ...sizes].map((d) => ({ d, l: undefined, ink: sizeInk(d) })), ...(s.leaders ?? []).map((l) => ({ d: undefined, l, ink: calloutInk(l) }))];
  type Item = (typeof items)[number];
  const onSheet = (ink: Ink) => [...ink.boxes, around(ink.lines)].every((b) => inside(b, area));
  const bad = items.filter((x) => (x.d && sizes.includes(x.d)) || !onSheet(x.ink) || onOwn(x.ink, ON) || onView(x.ink, ON) || items.some((o) => o !== x && onOther(x.ink, o.ink, ON)));
  if (!bad.length) return s;

  /** The side of its view a size stands on, 0 in it: the view's edges there, and a name for all the sizes on that side. */
  const home = (d: Dim) => {
    const k = d.axis === "h" ? 1 : 0, f = Math.max(0, frames.findIndex((q) => meet(grow([...d.a, ...d.a], 1), q)));
    const lo = frames[f]![k]!, hi = frames[f]![k + 2]!, out = d.at < lo ? -1 : d.at > hi ? 1 : 0;
    return { k, lo, hi, out, side: `${f} ${k} ${out}` };
  };
  /** The sizes whose number goes past the end of its line and no other way, and past which end. */
  const fan = new Map<Dim, 1 | -1>();
  /** The places for a size, the usual one first. */
  function* places(d: Dim): Generator<Dim> {
    const { k, lo, hi, out } = home(d), way = fan.get(d);
    const ends = (x: number) => (way ? [{ clear: way, past: true as const }] : ([d.clear, 1, -1] as const).map((clear) => ({ clear }))).map((c): Dim => ({ ...d, at: x, ...c }));
    // A line outside the view goes from its edge outwards; one inside it from its usual place to either side.
    const far = out < 0 ? lo - area[k]! : out > 0 ? area[k + 2]! - hi : area[k + 2]! - area[k]!; // CAD: corners of a box, by index
    for (let step = 0; step < far; step += STEP) {
      if (out) yield* ends((out < 0 ? lo : hi) + out * (DIM.off + step));
      else { yield* ends(d.at + step); yield* ends(d.at - step); }
    }
  }
  function* corners(l: Leader): Generator<Leader> {
    yield l;
    const reach = 30, near = Array.from({ length: 2 * reach + 1 }, (_, i) => (i - reach) * 4 * STEP); // CAD: places on the sheet
    const steps = near.flatMap((x) => near.map((y) => [x, y] as const)).sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    for (const [x, y] of steps) yield { ...l, to: [l.to[0] + x, l.to[1] + y] };
  }
  /** Where a size begins and ends along its own line. */
  const span = (d: Dim) => { const k = d.axis === "h" ? 0 : 1; return [Math.min(d.a[k], d.b[k]), Math.max(d.a[k], d.b[k])] as const; };
  const long = (x: Item) => (x.d ? span(x.d)[1] - span(x.d)[0] : Infinity);
  /** The sheet with these numbers moved in this order, the rest as they are; or the first that finds no place. */
  function settle(order: Item[]): { at: Map<Item, Item> } | { stuck: Item } {
    const placed = items.filter((x) => !order.includes(x)), at = new Map(placed.map((x) => [x, x]));
    for (const x of order) {
      const fits = (ink: Ink, outside: boolean) => onSheet(ink) && !onOwn(ink, OWN)
        && !placed.some((o) => onOther(ink, o.ink, ROOM) || onOther(o.ink, ink, ROOM) || over(ink, o.ink))
        && !(outside && frames.some((f) => meet(around(ink.along), f))) && !onView(ink, ROOM);
      let next: Item | undefined;
      if (x.d) for (const d of places(x.d)) { const ink = sizeInk(d); if (fits(ink, !frames.some((f) => meet(around(x.ink.along), f)))) { next = { d, l: undefined, ink }; break; } }
      else for (const l of corners(x.l)) { const ink = calloutInk(l); if (fits(ink, false)) { next = { d: undefined, l, ink }; break; } }
      if (!next) return { stuck: x };
      placed.push(next); at.set(x, next);
    }
    return { at };
  }
  // The shortest first, so it stands nearest the view, as drawings have it. One that finds no place goes before the others.
  const shortest = (xs: Item[]) => [...xs].sort((p, q) => long(p) - long(q));
  let order = shortest(bad), first: Item[] = [], all = false;
  for (;;) {
    let stuck: Item | undefined;
    for (let tries = 0; tries < 3 * items.length; tries++) { // CAD: tries, not a size
      const r = settle([...first, ...order]);
      if ("at" in r) { const now = items.map((x) => r.at.get(x)!); return { ...s, dims: now.flatMap((x) => x.d ?? []), ...(s.leaders ? { leaders: now.flatMap((x) => x.l ?? []) } : {}) }; }
      stuck = r.stuck;
      if (first.includes(stuck)) return undefined;
      if (stuck !== order[0]) order = [stuck, ...order.filter((x) => x !== r.stuck)];
      else if (!all) { all = true; order = shortest(items.filter((x) => !first.includes(x))); }
      else break;
    }
    // Still no place for one: all the sizes on its side of the view stand as a fan, those that reach furthest out next to the
    // view, each number past its line's outer end. No line of a size further from the view then passes a number nearer to it.
    if (!stuck?.d) return undefined;
    const { side } = home(stuck.d), group = items.flatMap((x) => (x.d && home(x.d).side === side ? [{ x, d: x.d, ends: span(x.d) }] : []));
    const middle = (Math.min(...group.map((g) => g.ends[0])) + Math.max(...group.map((g) => g.ends[1]))) / 2; // CAD: a midpoint
    const reach = ({ ends: [a, b] }: (typeof group)[number]) => Math.max(b - middle, middle - a);
    for (const { d, ends: [a, b] } of group) fan.set(d, b - middle >= middle - a ? 1 : -1);
    first = [...first, ...group.sort((p, q) => reach(q) - reach(p)).map((g) => g.x)];
    order = order.filter((x) => !first.includes(x));
  }
}
