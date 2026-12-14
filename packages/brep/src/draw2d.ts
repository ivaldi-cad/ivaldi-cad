// Closed outlines drawn with replicad, shared by the part solids and the feature list.
import { draw, drawCircle, drawRoundedRectangle, type Drawing } from "replicad";
import { sweep, type Seg } from "@gerarden-cad/core";

export const rect = (x0: number, y0: number, x1: number, y1: number): Drawing =>
  draw([x0, y0]).lineTo([x1, y0]).lineTo([x1, y1]).lineTo([x0, y1]).close();

/** A closed loop of lines and true arcs (a shop standard outline, core outlines.ts). */
export function loop(segs: readonly Seg[]): Drawing {
  let pen = draw([segs[0]!.a[0], segs[0]!.a[1]]);
  for (const g of segs) {
    if (g.kind === "line") { pen = pen.lineTo([g.b[0], g.b[1]]); continue; }
    const r = Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]);
    const mid = Math.atan2(g.a[1] - g.c[1], g.a[0] - g.c[0]) + sweep(g) / 2;
    pen = pen.threePointsArcTo([g.b[0], g.b[1]], [g.c[0] + r * Math.cos(mid), g.c[1] + r * Math.sin(mid)]);
  }
  return pen.close();
}

/**
 * A rectangle w x h with round corners r, centred on the origin. Replicad's own cannot start a rectangle that has no
 * straight bottom edge (r at half its width), so a disc (a round foot pad, a round slot) is drawn as a circle and an
 * upright end-round slot as the same slot lying down, turned a quarter (QA NEW-01).
 */
export function roundRect(w: number, h: number, r: number): Drawing {
  if (r <= 0) return rect(-w / 2, -h / 2, w / 2, h / 2);
  const full = r >= Math.min(w, h) / 2 - 1e-6;
  if (full && Math.abs(w - h) < 1e-6) return drawCircle(w / 2);
  if (full && h > w) return drawRoundedRectangle(h, w, w / 2).rotate(90, [0, 0]);
  return drawRoundedRectangle(w, h, full ? h / 2 : r);
}

