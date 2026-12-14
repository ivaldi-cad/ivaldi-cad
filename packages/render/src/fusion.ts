// A Fusion model, exported body by body (name, component, appearance, triangle
// mesh in inches), turned into meshes the render pipeline takes: each Fusion
// appearance mapped to one house look, and the model moved into our frame.
// For render tests against Fusion's own pictures (HANDOFF 4.5e): the geometry
// is Fusion's, only the frame and the looks are ours. Nothing here builds or
// changes construction.
import type { LookMesh } from "./meshglb.ts";

/** One body as the Fusion export script writes it. */
export interface FusionBody {
  name: string;
  component: string;
  appearance: string | null;
  material?: string | null;
  visible?: boolean;
  /** Inches, in the Fusion model's own frame, Z up. */
  positions: number[];
  indices: number[];
}

export interface FusionExport {
  document: string;
  fusionVersion?: number;
  exported?: string;
  units: string;
  bodies: FusionBody[];
}

/**
 * Fusion appearance to house look. `look` is the house look to use; when the
 * house looks do not (yet) have it, `fallback` is used and the report says so.
 * `look: null` leaves the body out of the render, with the reason.
 */
export interface AppearanceRule { match: string | RegExp; look: string | null; fallback?: string; why: string }

export const FUSION_APPEARANCES: readonly AppearanceRule[] = [
  { match: "Gerarden Black Walnut - Clear Satin", look: "walnut", why: "house walnut (natural walnut, clear coat)" },
  { match: "Gerarden HRPO - Permalac Satin", look: "raw", why: "house raw steel (HRPO with Permalac, R5)" },
  { match: /^Stainless Steel\b/, look: "stainless", fallback: "raw", why: "stainless pulls (R38): house brushed stainless, from this same Fusion appearance; raw steel only where a look list has no stainless" },
  { match: "Pine (slats)", look: "pine", why: "house pine (deck slats)" },
  { match: /^3D Maple\b/, look: "pine", why: "maple drawer boxes, behind the drawer faces: no maple house look, so the pale house wood (pine)" },
  { match: /^Fabric\b/, look: null, why: "the reference mattress: never a body in our renders; its box is kept for the mattress option (off by default)" },
];

/** Which edge of a part is a live edge: the top, the bottom, or both long edges (a live edge that names no side). */
export type LiveEdge = "top" | "bottom" | "long";

/**
 * The live edge a body's own name marks, or null. Fusion's slabs say it in
 * their names ("Live-Edge Black Walnut Slab 1-3/4 - Headboard (live edge top
 * 46.8-49.3)"); a name that does not say "live edge" has none. Never guessed
 * from the shape.
 */
export function liveEdgeOf(name: string): LiveEdge | null {
  const n = name.toLowerCase().replace(/[-_]+/g, " ");
  if (!/\blive edge\b/.test(n)) return null;
  const side = /\blive edge (top|bottom)\b/.exec(n)?.[1] ?? /\b(top|bottom) live edge\b/.exec(n)?.[1];
  return side === "top" || side === "bottom" ? side : "long";
}

export interface MappedLook { look: string | null; rule: AppearanceRule; fellBack: boolean }

/** The house look for a Fusion appearance; refuses an appearance no rule names. */
export function mapAppearance(appearance: string | null, houseLooks: readonly string[], rules: readonly AppearanceRule[] = FUSION_APPEARANCES): MappedLook {
  const name = appearance ?? "";
  const rule = rules.find((r) => (typeof r.match === "string" ? r.match === name : r.match.test(name)));
  if (!rule) throw new Error(`no house look for the Fusion appearance "${name || "(none)"}": add a rule to FUSION_APPEARANCES, never a silent default`);
  if (rule.look === null) return { look: null, rule, fellBack: false };
  if (houseLooks.includes(rule.look)) return { look: rule.look, rule, fellBack: false };
  if (rule.fallback && houseLooks.includes(rule.fallback)) return { look: rule.fallback, rule, fellBack: true };
  throw new Error(`the Fusion appearance "${name}" maps to "${rule.look}", which is not a house look (${houseLooks.join(", ")})`);
}

/** Where Y = 0 is in the Fusion model: our beds run Y from the head (0) to the foot. */
export type FusionY0 = "head" | "foot";

/**
 * Moves Fusion points into our frame, in place of a copy. Fusion's bed models
 * run Y from the foot; ours from the head. Flipping Y alone would mirror the
 * piece (left and right swapped, faces turned inside out), so the model turns
 * 180 degrees about Z instead: X and Y both flip, which keeps left and right
 * true. Then the piece is moved so its footprint starts at X = 0, Y = 0. Z is
 * untouched: Fusion's floor is our floor (base at Z = 0).
 */
export function toModelFrame(bodies: readonly { positions: number[] }[], y0: FusionY0): { positions: number[] }[] {
  let x0 = Infinity, x1 = -Infinity, ya = Infinity, yb = -Infinity;
  for (const b of bodies) for (let i = 0; i < b.positions.length; i += 3) {
    const x = b.positions[i]!, y = b.positions[i + 1]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < ya) ya = y; if (y > yb) yb = y;
  }
  if (!Number.isFinite(x0)) throw new Error("the export has no points");
  return bodies.map((b) => {
    const p = b.positions.slice();
    for (let i = 0; i < p.length; i += 3) {
      if (y0 === "foot") { p[i] = x1 - p[i]!; p[i + 1] = yb - p[i + 1]!; }
      else { p[i] = p[i]! - x0; p[i + 1] = p[i + 1]! - ya; }
    }
    return { positions: p };
  });
}

export interface Conversion {
  meshes: LookMesh[];
  /** Appearance -> look, body count, and whether a fallback was used. */
  mapping: { appearance: string; look: string | null; bodies: number; fellBack: boolean; why: string }[];
  leftOut: string[];
  /**
   * The model's reference mattress, as a box in our frame (inches), when it has
   * one: never rendered as a body, kept for the mattress option (off by default).
   */
  mattress?: { min: [number, number, number]; max: [number, number, number] };
}

/** A whole Fusion export as house-look meshes in our frame. Hidden bodies are left out. */
export function convertFusion(src: FusionExport, y0: FusionY0, houseLooks: readonly string[], rules: readonly AppearanceRule[] = FUSION_APPEARANCES): Conversion {
  if (src.units !== "inches") throw new Error(`the export is in ${src.units}; it must be in inches`);
  const visible = src.bodies.filter((b) => b.visible !== false);
  const moved = toModelFrame(visible, y0);
  const meshes: LookMesh[] = [], leftOut: string[] = [];
  let mattress: Conversion["mattress"];
  const tally = new Map<string, Conversion["mapping"][number]>();
  visible.forEach((b, i) => {
    const m = mapAppearance(b.appearance, houseLooks, rules);
    const key = b.appearance ?? "(none)";
    const t = tally.get(key) ?? { appearance: key, look: m.look, bodies: 0, fellBack: m.fellBack, why: m.rule.why };
    t.bodies++; tally.set(key, t);
    const group = b.component.replace(/:\d+$/, "");
    if (m.look === null) {
      leftOut.push(`${group} / ${b.name}`);
      if (/mattress/i.test(`${b.component} ${b.name}`)) {
        const p = moved[i]!.positions, lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (let k = 0; k < p.length; k++) { const a = k % 3; lo[a] = Math.min(lo[a]!, p[k]!); hi[a] = Math.max(hi[a]!, p[k]!); }
        if (mattress) throw new Error("the model has two mattresses; the mattress option needs one");
        mattress = { min: lo, max: hi };
      }
      return;
    }
    const live = liveEdgeOf(b.name);
    meshes.push({ name: b.name, group, look: m.look, positions: moved[i]!.positions, indices: b.indices, ...(live ? { extras: { liveEdge: live } } : {}) });
  });
  for (const b of src.bodies) if (b.visible === false) leftOut.push(`${b.component.replace(/:\d+$/, "")} / ${b.name} (hidden in Fusion)`);
  return { meshes, mapping: [...tally.values()].sort((a, b) => b.bodies - a.bodies), leftOut, ...(mattress ? { mattress } : {}) };
}
