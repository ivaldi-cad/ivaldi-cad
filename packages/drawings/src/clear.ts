// No number on a view sheet stands on a line or on another number (step 2.44d, row E61 of the error list). A sheet where none
// does is drawn as it was laid out. Else each number that stands on something takes the nearest place where it is clear: past
// the end of its own line, or with its line further from the view.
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
 * The sheet with every number clear.
 * shortcut: where no order of placing finds room for them all the sheet stays as it was laid out; draw it at the next smaller
 * scale when a real piece needs that. None of the pieces in view-sizes.test.ts does.
 */
export function clearNumbers(s: ViewSheet, { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }): ViewSheet {
  const area: Rect = [x0, y0, x1, y1];
  const drawn = viewLines(s), frames = s.views.map(({ lines: { box: b }, place }): Rect => [...at(place, b.u0, b.v0), ...at(place, b.u1, b.v1)]);
  const names = (s.labels ?? []).map(labelBox);
  /** Whether a number stands on a line of a view or a name, or nearer to one than this. */
  const onView = (ink: Ink, room: number) => ink.boxes.some((b) => { const g = grow(b, room); return names.some((n) => meet(g, n)) || drawn.some((v) => meet(g, grow(v.box, STEP)) && v.pieces.some((l) => crosses(l, g))); });
  const onOther = (ink: Ink, o: Ink, room: number) => ink.boxes.some((b) => { const g = grow(b, room); return o.boxes.some((x) => meet(g, grow(x, Math.min(room, 0)))) || o.lines.some((l) => crosses(l, g)); });
  const onOwn = (ink: Ink, room: number) => ink.boxes.some((b) => ink.lines.some((l) => crosses(l, grow(b, room))));
  /** Two lines of sizes over one another, or side by side with less than the least room; in a chain one begins where the other ends. */
  const over = (a: Ink, b: Ink) => a.along.length > 0 && b.along.length > 0 && meet(band(a), band(b));

  const items = [...s.dims.map((d) => ({ d, l: undefined, ink: sizeInk(d) })), ...(s.leaders ?? []).map((l) => ({ d: undefined, l, ink: calloutInk(l) }))];
  type Item = (typeof items)[number];
  const bad = items.filter((x) => x.ink.boxes.some((b) => !inside(b, area)) || onOwn(x.ink, ON) || onView(x.ink, ON) || items.some((o) => o !== x && onOther(x.ink, o.ink, ON)));
  if (!bad.length) return s;

  /** The places for a size, the usual one first. */
  function* places(d: Dim): Generator<Dim> {
    const k = d.axis === "h" ? 1 : 0, f = frames.find((q) => meet(grow([...d.a, ...d.a], 1), q)) ?? frames[0]!;
    const lo = f[k]!, hi = f[k + 2]!, out = d.at < lo ? -1 : d.at > hi ? 1 : 0;
    const ends = (x: number) => ([d.clear, 1, -1] as const).map((clear): Dim => ({ ...d, at: x, clear }));
    // A line outside the view goes from its edge outwards; one inside it from its usual place to either side.
    const far = Math.max(area[2] - area[0], area[3] - area[1]); // CAD: corners of a box, by index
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
  const long = (x: Item) => (x.d ? Math.abs(x.d.axis === "h" ? x.d.b[0] - x.d.a[0] : x.d.b[1] - x.d.a[1]) : Infinity);
  /** The sheet with these numbers moved in this order, the rest as they are; or the first that finds no place. */
  function settle(order: Item[]): { at: Map<Item, Item> } | { stuck: Item } {
    const placed = items.filter((x) => !order.includes(x)), at = new Map(placed.map((x) => [x, x]));
    for (const x of order) {
      const fits = (ink: Ink, outside: boolean) => [...ink.boxes, around(ink.lines)].every((b) => inside(b, area)) && !onOwn(ink, OWN)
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
  let order = [...bad].sort((p, q) => long(p) - long(q)), all = false;
  for (let tries = 0; tries < 3 * items.length; tries++) { // CAD: tries, not a size
    const r = settle(order);
    if ("at" in r) { const now = items.map((x) => r.at.get(x)!); return { ...s, dims: now.flatMap((x) => x.d ?? []), ...(s.leaders ? { leaders: now.flatMap((x) => x.l ?? []) } : {}) }; }
    if (r.stuck !== order[0]) order = [r.stuck, ...order.filter((x) => x !== r.stuck)];
    else if (!all) { all = true; order = [...items].sort((p, q) => long(p) - long(q)); }
    else break;
  }
  return s;
}
