// Where the model is on the screen, and where the pointer is in the model (step S3). The view says how its camera stands
// (viewer.ts, watch); everything drawn over it (a sketch, a size, the small toolbar) is worked out from that one answer.
export type P2 = [number, number];
export type P3 = [number, number, number];
/** The camera as the view gives it, model inches to the view, 4 by 4 and column by column; and the view's size in pixels. */
export interface Lens { m: number[]; w: number; h: number }

const row = (m: number[], r: number, p: P3, far: 0 | 1) => m[r]! * p[0] + m[r + 4]! * p[1] + m[r + 8]! * p[2] + m[r + 12]! * far; // CAD: a column of a 4 by 4 is 4 long
/** Across, up and how far off, each before the view divides by how far off it is. far is 1 for a place, 0 for a direction. */
const seen = ({ m }: Lens, p: P3, far: 0 | 1 = 1): P3 => [row(m, 0, p, far), row(m, 1, p, far), row(m, 3, p, far)]; // CAD: the row of a 4 by 4 that holds how far off

/** How far off a place is from the eye, to tell what stands before what. */
export const farOff = (lens: Lens, p: P3): number => seen(lens, p)[2];

/** A place in the model, in pixels of the view. */
export function pixel(lens: Lens, p: P3): P2 {
  const [x, y, d] = seen(lens, p);
  return [(1 + x / d) / 2 * lens.w, (1 - y / d) / 2 * lens.h];
}

/** How a place at the pointer is held against a direction in the model: two sums that come to nothing where they meet. */
function against(lens: Lens, [px, py]: P2, dir: P3, far: 0 | 1 = 0): P2 {
  const [x, y, d] = seen(lens, dir, far), nx = 2 * px / lens.w - 1, ny = 1 - 2 * py / lens.h;
  return [(x - nx * d) * lens.w, (y - ny * d) * lens.h];
}

/** A flat page in the model: its zero, which way is across and which way is up. */
export interface Flat { o: P3; u: P3; v: P3 }
export const at3 = ({ o, u, v }: Flat, [x, y]: P2): P3 => [0, 1, 2].map((i) => o[i]! + x * u[i]! + y * v[i]!) as P3;
/** The place on a page under the pointer. */
export function onFlat(lens: Lens, page: Flat, at: P2): P2 {
  const a = against(lens, at, page.u), b = against(lens, at, page.v), c = against(lens, at, page.o, 1), k = a[0] * b[1] - a[1] * b[0];
  return [(b[0] * c[1] - b[1] * c[0]) / k, (a[1] * c[0] - a[0] * c[1]) / k];
}
/** How far along a line from a place the pointer is, nearest to it as they are seen: what a dragged arrow measures. */
export function along(lens: Lens, from: P3, dir: P3, at: P2): number {
  const a = against(lens, at, dir), b = against(lens, at, from, 1);
  return -(a[0] * b[0] + a[1] * b[1]) / (a[0] * a[0] + a[1] * a[1]);
}

/** The band a rubber string would make round these places. */
export function band(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (l: P2[]) => {
    const h: P2[] = [];
    for (const q of l) {
      while (h.length > 1) {
        const [a, b] = [h.at(-2)!, h.at(-1)!];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}

export interface Box { x: number; y: number; w: number; h: number }
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Whether a box lies over a band: some side of the band has the whole box beyond it, or it does. */
function over(r: Box, ring: P2[]): boolean {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  if (!hits(r, { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y })) return false;
  const corners: P2[] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  return !ring.some((a, i) => { const b = ring[(i + 1) % ring.length]!; return corners.every((q) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) < 0); });
}

const GAPS = [30, 48, 70, 100, 140, 190, 250, 320]; // CAD: how far from what is picked the toolbar is tried, in pixels
const LEAD = 14, ROOM = 6; // CAD: pixels its line keeps from its corner, and pixels left clear round it
const COST = { up: 60, side: 90, blocked: 1e6, whole: 700, picked: 1e4 } as const; // CAD: what each place costs, so below is taken before above, and over the part only when nowhere else is left
/**
 * Where a small toolbar stands beside what is picked: inside the clear part of the view, off the whole piece when there is
 * room, over what is picked only when no other place is clear, and over a panel last of all. Also where its line starts and ends. When none of the places
 * near the part is clear, every place that touches a side of something is tried: if any place is clear, one of those is.
 */
export function beside(size: { w: number; h: number }, picked: P2[], piece: P2[], clear: Box, blocks: Box[]): { x: number; y: number; from: P2; to: P2 } {
  const { w, h } = size, mids = picked.map((p, i): P2 => { const q = picked[(i + 1) % picked.length]!; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; });
  const mid: P2 = [mids.reduce((n, p) => n + p[0], 0) / mids.length, mids.reduce((n, p) => n + p[1], 0) / mids.length];
  const hold = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let best: { cost: number; x: number; y: number; from: P2; to: P2 } | null = null;
  const stand = (a: P2, dx: number, atX: number, atY: number, tax: number) => {
    const x = hold(clear.x, atX, clear.x + clear.w - w), y = hold(clear.y, atY, clear.y + clear.h - h);
    const to: P2 = [dx ? (dx > 0 ? x : x + w) : hold(x + LEAD, a[0], x + w - LEAD), hold(y, a[1], y + h)], wide = { x: x - ROOM, y: y - ROOM, w: w + 2 * ROOM, h: h + 2 * ROOM };
    const cost = Math.hypot(to[0] - a[0], to[1] - a[1]) + tax + Math.hypot(a[0] - mid[0], a[1] - mid[1]) / 2
      + (blocks.some((b) => hits(wide, b)) ? COST.blocked : 0) + (over(wide, piece) ? COST.whole : 0) + (over(wide, picked) ? COST.picked : 0);
    if (!best || cost < best.cost) best = { cost, x, y, from: a, to };
  };
  for (const a of mids) for (const [dx, dy, tax] of [[0, 1, 0], [0, -1, COST.up], [1, 0, COST.side], [-1, 0, COST.side]] as const) for (const gap of GAPS) stand(a, dx, a[0] + dx * (gap + w / 2) - w / 2, a[1] + dy * (gap + h / 2) - h / 2, tax);
  if (best!.cost >= COST.picked) {
    const px = picked.map((p) => p[0]), py = picked.map((p) => p[1]), all = [...blocks, { x: Math.min(...px), y: Math.min(...py), w: Math.max(...px) - Math.min(...px), h: Math.max(...py) - Math.min(...py) }];
    const xs = [clear.x, clear.x + clear.w - w, mid[0] - w / 2, ...all.flatMap((b) => [Math.ceil(b.x + b.w) + ROOM, Math.floor(b.x) - ROOM - w])], ys = [clear.y, clear.y + clear.h - h, mid[1] - h / 2, ...all.flatMap((b) => [Math.ceil(b.y + b.h) + ROOM, Math.floor(b.y) - ROOM - h])];
    for (const a of mids) for (const x of xs) for (const y of ys) stand(a, a[1] < y || a[1] > y + h ? 0 : Math.sign(x + w / 2 - a[0]), x, y, 0);
  }
  return best!;
}
