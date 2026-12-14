// A small STEP (ISO 10303-21) reader of our own, for the tests only: it does not use OCCT, the kernel that writes the
// file, so a wrong number written by the kernel cannot be read back right by the same kernel and pass. It reads what a
// shop program (Fusion, SolidWorks) is told by the file: each product's name, the length unit of its geometry, and the
// box of its solid, from the solid's vertices and the true extent of each circle or arc on its edges.

export interface StepProduct {
  name: string;
  /** The length unit of the product's geometry, by name, with its size in millimetres (INCH, 25.4). */
  unit: { name: string; mm: number };
  /** The solid's box in the file's own unit: [x0, x1, y0, y1, z0, z1]. */
  box: [number, number, number, number, number, number];
}

export interface StepFile {
  products: StepProduct[];
  /** Entities that would move a product away from where its points say it is (an assembly's placements). */
  transforms: number;
}

/** id to its record: the entity's type (the first, for a complex entity) and its raw argument text. */
type Rec = { type: string; args: string; raw: string };

function records(text: string): Map<number, Rec> {
  const data = text.slice(text.indexOf("DATA;") + 5, text.lastIndexOf("ENDSEC;"));
  const out = new Map<number, Rec>();
  // Statements end at ";" outside a quoted string; strings may hold ";" and doubled quotes.
  let i = 0, start = 0, quoted = false;
  for (; i < data.length; i++) {
    const c = data[i];
    if (c === "'") quoted = !quoted;
    else if (c === ";" && !quoted) {
      const st = data.slice(start, i).replace(/[\r\n]+/g, "").trim();
      start = i + 1;
      const m = /^#(\d+)\s*=\s*(.*)$/s.exec(st);
      if (!m) continue;
      const body = m[2]!.trim();
      const t = /^\(?\s*([A-Z0-9_]+)\s*\(/.exec(body);
      out.set(Number(m[1]), { type: t ? t[1]! : "", args: t ? body.slice(body.indexOf("(", body.indexOf(t[1]!)) + 1) : body, raw: body });
    }
  }
  return out;
}

/** The top-level arguments of an entity's argument text (which runs to its closing bracket and may go past it). */
function split(args: string): string[] {
  const out: string[] = [];
  let depth = 0, quoted = false, cur = "";
  for (const c of args) {
    if (c === "'") quoted = !quoted;
    if (!quoted && c === "(") depth++;
    if (!quoted && c === ")") { if (depth === 0) break; depth--; }
    if (!quoted && c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

const ref = (s: string): number => {
  const m = /^#(\d+)$/.exec(s.trim());
  if (!m) throw new Error(`not a reference: ${s}`);
  return Number(m[1]);
};
const refs = (s: string): number[] => [...s.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
const nums = (s: string): number[] => s.replace(/^\(|\)$/g, "").split(",").map(Number);
const str = (s: string): string => s.replace(/^'|'$/g, "").replace(/''/g, "'");

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

export function readStep(text: string): StepFile {
  if (!text.startsWith("ISO-10303-21;")) throw new Error("not a STEP file");
  const R = records(text);
  const get = (id: number): Rec => { const r = R.get(id); if (!r) throw new Error(`#${id} missing`); return r; };
  const point = (id: number): V3 => nums(split(get(id).args)[1]!) as V3;
  const dir = (id: number): V3 => unit(nums(split(get(id).args)[1]!) as V3);

  /** The length unit a representation context assigns. */
  const lengthUnit = (ctx: number): { name: string; mm: number } => {
    const raw = get(ctx).raw;
    const m = /GLOBAL_UNIT_ASSIGNED_CONTEXT\s*\(\s*\(([^)]*)\)/.exec(raw);
    if (!m) throw new Error(`#${ctx}: no units`);
    for (const u of refs(m[1]!)) {
      const r = get(u).raw;
      if (!/LENGTH_UNIT\(\)/.test(r)) continue;
      const si = /SI_UNIT\(\s*([^,]*),\s*\.METRE\.\)/.exec(r);
      if (si) {
        const prefix = si[1]!.trim();
        const mm = prefix === ".MILLI." ? 1 : prefix === ".CENTI." ? 10 : prefix === "$" ? 1000 : NaN;
        return { name: prefix === ".MILLI." ? "MILLIMETRE" : `${prefix} METRE`, mm };
      }
      const cb = /CONVERSION_BASED_UNIT\(\s*'([^']*)'\s*,\s*#(\d+)\)/.exec(r);
      if (cb) {
        const [value, base] = split(get(Number(cb[2])).args);
        const v = Number(/[-0-9.E+]+/.exec(value!)![0]);
        return { name: cb[1]!, mm: v * lengthUnit0(ref(base!)) };
      }
    }
    throw new Error(`#${ctx}: no length unit`);
  };
  /** A bare unit's size in millimetres (the base of a converted unit). */
  const lengthUnit0 = (u: number): number => {
    const si = /SI_UNIT\(\s*([^,]*),\s*\.METRE\.\)/.exec(get(u).raw);
    if (!si) throw new Error(`#${u}: base unit not a metre`);
    const p = si[1]!.trim();
    return p === ".MILLI." ? 1 : p === ".CENTI." ? 10 : p === "$" ? 1000 : NaN;
  };

  /** Points that bound an edge: its two ends and, on a circle, the arc's own extremes in x, y and z. */
  const edgePoints = (edge: number): V3[] => {
    const [, v1, v2, geom, sense] = split(get(edge).args);
    const a = point(ref(split(get(ref(v1!)).args)[1]!)), b = point(ref(split(get(ref(v2!)).args)[1]!));
    let g = get(ref(geom!));
    if (g.type === "SURFACE_CURVE" || g.type === "SEAM_CURVE") g = get(ref(split(g.args)[1]!));
    if (g.type !== "CIRCLE") return [a, b];
    const [, place, rText] = split(g.args);
    const r = Number(rText);
    const [, loc, axis, refDir] = split(get(ref(place!)).args);
    const c = point(ref(loc!)), n = dir(ref(axis!));
    const xd0 = refDir && refDir !== "$" ? dir(ref(refDir)) : (Math.abs(n[0]) < 0.9 ? unit(cross(n, [1, 0, 0])) : unit(cross(n, [0, 1, 0])));
    const xd = unit(sub(xd0, [n[0] * dot(xd0, n), n[1] * dot(xd0, n), n[2] * dot(xd0, n)]));
    const yd = cross(n, xd);
    const ang = (p: V3) => { const d = sub(p, c); return Math.atan2(dot(d, yd), dot(d, xd)); };
    const at = (t: number): V3 => [0, 1, 2].map((i) => c[i]! + r * (Math.cos(t) * xd[i]! + Math.sin(t) * yd[i]!)) as V3;
    // The curve runs counter-clockwise about its axis; an edge against the curve's sense runs from its end to its start.
    let [t0, t1] = sense === ".T." ? [ang(a), ang(b)] : [ang(b), ang(a)];
    if (Math.hypot(...sub(a, b)) < 1e-9) t1 = t0 + 2 * Math.PI; // a closed circle
    while (t1 <= t0) t1 += 2 * Math.PI;
    const out = [a, b];
    // An arc's extreme along each axis is where its tangent is square to that axis: two angles per axis.
    for (let i = 0; i < 3; i++) {
      const base = Math.atan2(yd[i]!, xd[i]!);
      for (const t of [base, base + Math.PI]) {
        let s = t; while (s < t0) s += 2 * Math.PI; while (s > t0 + 2 * Math.PI) s -= 2 * Math.PI;
        if (s <= t1) out.push(at(s));
      }
    }
    return out;
  };

  const products: StepProduct[] = [];
  let transforms = 0;
  for (const [, r] of R) {
    if (r.type === "ITEM_DEFINED_TRANSFORMATION" || r.type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE") transforms++;
    if (r.type !== "SHAPE_DEFINITION_REPRESENTATION") continue;
    const [pds, rep] = split(r.args).map(ref) as [number, number];
    const pd = ref(split(get(pds).args)[2]!);
    const pdf = ref(split(get(pd).args)[2]!);
    const product = ref(split(get(pdf).args)[2]!);
    const name = str(split(get(product).args)[1]!);
    const rr = get(rep);
    if (rr.type !== "ADVANCED_BREP_SHAPE_REPRESENTATION") throw new Error(`${name}: a ${rr.type}, not a solid`);
    const [, items, ctx] = split(rr.args);
    const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
    // Every edge the solid's faces bound, found by walking down from the solid.
    const seen = new Set<number>();
    const walk = (id: number) => {
      if (seen.has(id)) return;
      seen.add(id);
      const e = get(id);
      if (e.type === "EDGE_CURVE") {
        for (const p of edgePoints(id)) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, p[i]!); hi[i] = Math.max(hi[i]!, p[i]!); }
        return;
      }
      if (["MANIFOLD_SOLID_BREP", "CLOSED_SHELL", "ADVANCED_FACE", "FACE_BOUND", "FACE_OUTER_BOUND", "EDGE_LOOP", "ORIENTED_EDGE", "BREP_WITH_VOIDS", "ORIENTED_CLOSED_SHELL"].includes(e.type)) {
        // A face's own surface is not walked: its edges bound it.
        const args = e.type === "ADVANCED_FACE" ? split(e.args)[1]! : e.type === "ORIENTED_EDGE" ? split(e.args)[3]! : e.args;
        for (const k of refs(args)) walk(k);
      }
    };
    let solids = 0;
    for (const k of refs(items!)) if (get(k).type === "MANIFOLD_SOLID_BREP") { solids++; walk(k); }
    if (solids !== 1) throw new Error(`${name}: ${solids} solids`);
    products.push({ name, unit: lengthUnit(ref(ctx!)), box: [lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]] });
  }
  return { products, transforms };
}
