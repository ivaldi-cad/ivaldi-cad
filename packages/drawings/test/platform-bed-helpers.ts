// The beds the platform bed's sheets are tried on, and what each sheet must say about them, worked out here from the parts'
// own boxes and features (core), never from the drawing code.
import { bedPlatform, buildDesign, SCHEMA, worldBox, type Design, type Part, type SheetPart } from "@gerarden-cad/core";
import { initKernel, solids, type Built } from "@gerarden-cad/brep";
import { platformBedSheets } from "../src/platform-bed.ts";

// The template has no twin (it refuses one), so this narrow bed is the tests' own: a twin mattress is 38 x 75.
Object.assign(bedPlatform.SIZES, { "test-narrow": { W: 40.5, L: 80, mattress: "Test 38 x 75" } });

export const BEDS = {
  queen: { size: "queen" },
  king: { size: "king" },
  "cal king": { size: "cal-king" },
  "odd heights": { size: "queen", head_h: 51.4375, foot_h: 19.3125, rail_z: 7.5625, head_mid_z: 20.1875, slats: 11 },
  // Its footboard's height and panel opening, 24-7/16 and 15-11/16, stand side by side: the widest two numbers get.
  "lowest, fewest slats": { size: "queen", head_h: 14.375, foot_h: 24.4375, rail_z: 1.75, head_mid_z: 3.75, slats: 2 },
  "tall, most slats": { size: "cal-king", head_h: 72.3125, foot_h: 60.5, rail_z: 12.0625, head_mid_z: 40.1875, slats: 26 },
  narrow: { size: "test-narrow", head_h: 40.5625, foot_h: 18.8125, slats: 13 },
} as const;
export type Bed = keyof typeof BEDS;

export const design = (params: Record<string, unknown>, qty = 1): Design => ({
  schema: SCHEMA, customer: "House template", job: "Platform bed", item: "Platform Bed", version: "v1", qty,
  template: bedPlatform.ID, params: { finish: "black-matte", ...params }, overrides: [],
});

export interface Made { design: Design; parts: Part[]; notes: string[]; built: Built[]; sheets: ReturnType<typeof platformBedSheets>["sheets"]; said: string[][] }
export async function make(d: Design): Promise<Made> {
  await initKernel();
  const { parts, notes } = buildDesign(d), built = solids(parts), out = platformBedSheets(d, parts, notes, built);
  return { design: d, parts, notes, built, sheets: out.sheets, said: out.notes };
}

const [X0, X1, Y0, Y1, Z0, Z1] = [0, 1, 2, 3, 4, 5] as const;
/** The boxes of the part with this role, or of every part under it when it ends in a dot. */
export const boxes = (parts: Part[], role: string) => parts.flatMap((p) => (p.shape !== "item" && (role.endsWith(".") ? p.role.startsWith(role) : p.role === role) ? [worldBox(p)] : []));
export const around = (bs: readonly (readonly number[])[]) => [0, 1, 2, 3, 4, 5].map((k) => (k % 2 ? Math.max : Math.min)(...bs.map((b) => b[k]!)));
/** One of each laser cut plate, in the order the parts come. */
export const platesOf = (parts: Part[]) => [...new Map(parts.filter((p): p is SheetPart => p.shape === "sheet").reverse().map((p) => [p.laser, p])).values()].reverse();

export type Sizes = { h: number[]; v: number[] };
const sorted = (xs: number[]) => xs.map((x) => +x.toFixed(3)).sort((a, b) => a - b);
export const sizes = (h: number[], v: number[]): Sizes => ({ h: sorted(h), v: sorted(v) });
export const sizesOn = (s: { dims: { axis: "h" | "v"; value: number }[] }): Sizes => {
  const of = (a: "h" | "v") => s.dims.filter((d) => d.axis === a).map((d) => d.value);
  return sizes(of("h"), of("v"));
};

/** Every size each sheet must carry, across and upright, from the parts: whole bed, headboard, footboard, rail and spine, plates. */
export function wanted(parts: Part[]): Sizes[] {
  const b = (role: string) => around(boxes(parts, role));
  const [head, foot, railL, railR, spine] = ["headboard.", "footboard.", "side-rail.L", "side-rail.R", "spine"].map(b) as [number[], number[], number[], number[], number[]];
  const slats = boxes(parts, "slat.").sort((p, q) => p[Y0] - q[Y0]), k = Math.min(2, slats.length - 2), room = railR[X0]! - railL[X1]!;
  // The room between the first two slats; the step from one slat to the next two further down, where the two sizes do not cross.
  const whole = sizes([foot[Y1]! - head[Y0]!, head[X1]! - head[X0]!, spine[X0]! - railL[X1]!, railR[X0]! - spine[X1]!, room],
    [head[Z1]!, foot[Z1]!, railL[Z0]!, foot[Y0]! - head[Y1]!, slats[1]![Y0] - slats[0]![Y1], slats[k + 1]![Y0] - slats[k]![Y0]]);
  const board = (name: string, rails: string[]) => {
    const all = b(`${name}.`), frame = b(`${name}.frame.L.`), other = b(`${name}.frame.R.`), top = b(`${name}.rail.top`), legs = b(`${name}.leg.`);
    return sizes([all[X1]! - all[X0]!, frame[X1]! - frame[X0]!, other[X1]! - other[X0]!, legs[X1]! - legs[X0]!, top[Y1]! - frame[Y1]!],
      [all[Z1]!, frame[Z1]! - frame[Z0]!, b(`${name}.cap`)[Z0]! - top[Z1]!, ...rails.map((r) => b(`${name}.rail.${r}`)[Z0]!)]);
  };
  const rail = b("side-rail.L"), plates = b("side-plate.L."), ledger = b("ledger.L"), ends = b("spine-plate.");
  const rails = sizes([plates[Y1]! - plates[Y0]!, rail[Y1]! - rail[Y0]!, ends[Y1]! - ends[Y0]!, spine[Y1]! - spine[Y0]!, ends[X1]! - ends[X0]!, spine[X0]! - ends[X0]!],
    [plates[Z1]! - plates[Z0]!, rail[Z0]! - plates[Z0]!, rail[Z1]! - ledger[Z1]!]);
  const flat = platesOf(parts), once = (xs: number[]) => [...new Set(xs.map((x) => +x.toFixed(4)))];
  return [whole, board("headboard", ["bottom", "mid", "top"]), board("footboard", ["bottom", "top"]), rails,
    sizes(flat.flatMap((p) => [p.w, ...once(p.holes.map((q) => q.x))]), flat.flatMap((p) => [p.h, ...once(p.holes.map((q) => q.y))]))];
}
