// WORKLIST I3, the DXF half: a DXF outline read into a sketch. Reads the cut geometry a laser or another CAD program writes
// (LINE, ARC, CIRCLE and LWPOLYLINE with bulges, ASCII); ends that meet share one point, so a closed outline stays closed.
// Units come from $INSUNITS and the sketch is in inches. Anything else in the file is named in `skipped`, never guessed at.
// shortcut: no SPLINE, ELLIPSE, TEXT or old-style POLYLINE, and no binary DXF; add them when a real file needs them.
import { Refusal, sketchTools, type DrawnSketch, type SketchPlane } from "@gerarden-cad/core";

export interface DxfIn { sketch: DrawnSketch; /** Entity types in the file that were left out, each once. */ skipped: string[] }
type Group = Map<number, string[]>;

/** Inches per $INSUNITS value (0, unitless, is taken as inches). */
const UNITS: Record<number, number> = { 0: 1, 1: 1, 2: 12, 4: 1 / 25.4, 5: 1 / 2.54, 6: 1 / 0.0254 }; // CAD: inches per DXF unit code
/** Ends closer than this (inches) are one point. */
const JOIN = 1e-4; // CAD: join tolerance
const TAU = 2 * Math.PI;

export function dxfIn(text: string, name: string, plane: SketchPlane = "front", at: [number, number, number] = [0, 0, 0]): DxfIn {
  const lines = text.split(/\r?\n/);
  if (lines.length < 4) throw new Refusal(`${name}: this is not a DXF file.`); // CAD: DXF file format codes
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]!.trim());
    if (!Number.isInteger(code)) throw new Refusal(`${name}: line ${i + 1} is not a DXF group code (is this a binary DXF? save it as ASCII).`);
    pairs.push([code, lines[i + 1]!.trim()]);
  }
  // Units from the header, entities from the ENTITIES section.
  let units = 1;
  const entities: { type: string; g: Group }[] = [];
  let section = "";
  let cur: { type: string; g: Group } | undefined;
  for (let i = 0; i < pairs.length; i++) {
    const [code, v] = pairs[i]!;
    if (code === 0 && v === "SECTION") { section = pairs[i + 1]?.[1] ?? ""; continue; }
    if (code === 0 && v === "ENDSEC") { section = ""; cur = undefined; continue; }
    if (section === "HEADER" && code === 9 && v === "$INSUNITS") { // CAD: DXF file format codes
      const u = Number(pairs[i + 1]?.[1]);
      if (!(u in UNITS)) throw new Refusal(`${name}: its drawing units (INSUNITS ${u}) are not inches, feet, millimetres, centimetres or metres.`);
      units = UNITS[u]!;
    }
    if (section !== "ENTITIES") continue;
    if (code === 0) { cur = { type: v, g: new Map() }; entities.push(cur); continue; }
    if (cur) cur.g.set(code, [...(cur.g.get(code) ?? []), v]);
  }

  const s = sketchTools.newSketch(name, plane, at);
  const skipped: string[] = [];
  const round = (n: number) => Math.round(n * units * 1e9) / 1e9 + 0; // CAD: rounding to 1e-9 in
  const point = (x: number, y: number): string => {
    const p: [number, number] = [round(x), round(y)];
    for (const [id, q] of Object.entries(s.points)) if (Math.hypot(q[0] - p[0], q[1] - p[1]) < JOIN) return id;
    const id = `p${Object.keys(s.points).length + 1}`;
    s.points[id] = p;
    return id;
  };
  const add = (letter: "l" | "a" | "o", it: DrawnSketch["items"][string]) => { s.items[`${letter}${Object.keys(s.items).filter((k) => k[0] === letter).length + 1}`] = it; };
  const n = (g: Group, c: number, i = 0): number => {
    const v = Number(g.get(c)?.[i]);
    if (!Number.isFinite(v)) throw new Refusal(`${name}: a drawing item is missing its number ${c}.`);
    return v;
  };
  /** A counter-clockwise arc about (cx, cy) from angle a0 to a1, radians. */
  const arcAt = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    const ps = point(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    const pe = point(cx + r * Math.cos(a1), cy + r * Math.sin(a1));
    if (ps === pe) throw new Refusal(`${name}: an arc is too short to draw.`);
    add("a", { arc: [point(cx, cy), ps, pe] });
  };

  for (const { type, g } of entities) {
    if (type === "LINE") {
      const a = point(n(g, 10), n(g, 20)), b = point(n(g, 11), n(g, 21)); // CAD: DXF file format codes
      if (a !== b) add("l", { line: [a, b] });
    } else if (type === "CIRCLE") {
      add("o", { circle: point(n(g, 10), n(g, 20)), d: round(2 * n(g, 40)) }); // CAD: DXF file format codes
    } else if (type === "ARC") {
      const a0 = n(g, 50) * Math.PI / 180, a1 = n(g, 51) * Math.PI / 180; // CAD: DXF group codes and degrees
      arcAt(n(g, 10), n(g, 20), n(g, 40), a0, a1 > a0 ? a1 : a1 + TAU); // CAD: DXF group codes and degrees
    } else if (type === "LWPOLYLINE") {
      const count = g.get(10)?.length ?? 0; // CAD: DXF file format codes
      const closed = (Number(g.get(70)?.[0] ?? 0) & 1) === 1; // CAD: DXF file format codes
      for (let i = 0; i < (closed ? count : count - 1); i++) {
        const j = (i + 1) % count;
        const [x0, y0, x1, y1] = [n(g, 10, i), n(g, 20, i), n(g, 10, j), n(g, 20, j)] as [number, number, number, number]; // CAD: DXF file format codes
        const bulge = Number(g.get(42)?.[i] ?? 0); // CAD: DXF file format codes
        if (!bulge) { const a = point(x0, y0), b = point(x1, y1); if (a !== b) add("l", { line: [a, b] }); continue; }
        // A bulge is tan(quarter of the sweep), positive counter-clockwise: the centre is h to the left of the chord's middle.
        const theta = 4 * Math.atan(bulge), d = Math.hypot(x1 - x0, y1 - y0); // CAD: DXF file format codes
        const h = d / 2 / Math.tan(theta / 2), r = Math.abs(d / 2 / Math.sin(theta / 2));
        const cx = (x0 + x1) / 2 - (y1 - y0) / d * h, cy = (y0 + y1) / 2 + (x1 - x0) / d * h;
        const [ax, ay, bx, by] = bulge > 0 ? [x0, y0, x1, y1] : [x1, y1, x0, y0];
        const a0 = Math.atan2(ay - cy, ax - cx), a1 = Math.atan2(by - cy, bx - cx);
        arcAt(cx, cy, r, a0, a1 > a0 ? a1 : a1 + TAU);
      }
    } else if (!skipped.includes(type)) skipped.push(type);
  }
  if (!Object.keys(s.items).length) throw new Refusal(`${name}: no lines, arcs or circles found${skipped.length ? ` (left out: ${skipped.join(", ")})` : ""}.`);
  return { sketch: s, skipped };
}
