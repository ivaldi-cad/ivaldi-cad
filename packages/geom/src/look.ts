// How each part looks: one of six house looks, with the physically based
// values the 3D view and the GLB export both use.
import type { Part } from "@gerarden-cad/core/part";

export type Look = "black-matte" | "gold-satin" | "red" | "powder-coat" | "raw" | "walnut" | "pine" | "oak" | "ebony-oak" | "white-oak" | "red-oak" | "maple";
/** The wood looks: render.py draws each with grain (its SPECIES table), every other look as a flat finish. */
export const WOOD_LOOKS: readonly Look[] = ["walnut", "pine", "oak", "ebony-oak", "white-oak", "red-oak", "maple"];
/**
 * Each wood stock's look, by the first words of its id (packages/core stock.ts): its 3/4 panel boards, its butcher block
 * and walnut's slab all start with the wood's name, so a top draws in its panel's colour. Jacobean Oak is the house oak
 * look, which is the Jacobean stain already.
 */
const WOOD_BY_STOCK: readonly (readonly [string, Look])[] = [
  ["walnut", "walnut"], ["pine", "pine"], ["ebony oak", "ebony-oak"], ["jacobean oak", "oak"],
  ["white oak", "white-oak"], ["red oak", "red-oak"], ["maple", "maple"],
];
/**
 * Every house look the renders know: the part looks above plus "stainless" for
 * bought pulls (R38), which no template part has yet (look() never returns it);
 * Fusion models that carry stainless pulls map to it (packages/render fusion.ts).
 */
export type HouseLook = Look | "stainless";

/**
 * Colour (sRGB hex), metalness and roughness, as three.js and glTF take them.
 * Sources:
 * - gold-satin: Fusion appearance "Gerarden Gold Powder Coat - Satin", 196/156/72 (HANDOFF 4.5e, Codey's beds).
 * - raw: "Gerarden HRPO - Permalac Satin", metal_f0 88/88/90, surface_roughness 0.38, dark charcoal (R49b).
 * - oak: Jacobean Oak stain (Minwax Jacobean, dark espresso brown), the "Jacobean Oak (stain)" appearance's
 *   surface_albedo 70/46/30 (gfd-design-agent Client D v1 and Boehnke scripts; the same appearance name is on
 *   Client G's platform bed v2). Roughness is an estimate for stain under a satin clear coat.
 * - stainless: Fusion Appearance Library "Stainless Steel - Brushed Linear Short" (the pulls on Client Z v4),
 *   read from Fusion 2026-12-08: metal_f0 203/203/203, surface_roughness 0.5477, surface_anisotropy 0.65
 *   (the brushing; the renderer applies it along each pull's length).
 * - ebony-oak, white-oak, red-oak, maple (the woods offered from DECISIONS 2026-12-10 and 2026-12-11): approximations
 *   of each wood under its stain or clear coat, picked by eye, NOT sampled from a sample board or a Fusion appearance.
 *   Replace each with a value read from Dave's photos of the shop's sample boards when they come. Ebony: Minwax Ebony
 *   on red oak, a near-black brown. White oak: a light greyish tan. Red oak: a light pinkish tan. Maple: a pale cream.
 *   Roughness as the oak (stain) and walnut (clear) looks.
 */
export const LOOKS: Record<HouseLook, { color: number; metalness: number; roughness: number }> = {
  "black-matte": { color: 0x2e2f33, metalness: 0, roughness: 0.75 }, // Dave, 8 Dec: "Switch to charcoal" (DECISIONS)
  "gold-satin": { color: 0xc49c48, metalness: 0.85, roughness: 0.35 },
  // Powder coat in a colour named per job (Dave 2026-12-11). Red: picked by eye for Client W's table, NOT sampled from
  // the shop's powder chip; replace with the chip's value when Dave has it. A colour with no look here draws as
  // "powder-coat", a plain mid grey, so a new colour needs no change to build or make shop files.
  red: { color: 0x9e1b1b, metalness: 0, roughness: 0.55 },
  "powder-coat": { color: 0x8a8a8a, metalness: 0, roughness: 0.6 },
  raw: { color: 0x58585a, metalness: 1, roughness: 0.38 },
  walnut: { color: 0x5e4029, metalness: 0, roughness: 0.7 },
  pine: { color: 0xdcbf8e, metalness: 0, roughness: 0.8 },
  oak: { color: 0x462e1e, metalness: 0, roughness: 0.65 },
  "ebony-oak": { color: 0x2a201a, metalness: 0, roughness: 0.65 }, // approximate, see above
  "white-oak": { color: 0xb8a586, metalness: 0, roughness: 0.7 }, // approximate, see above
  "red-oak": { color: 0xc89c7e, metalness: 0, roughness: 0.7 }, // approximate, see above
  maple: { color: 0xe6d4b4, metalness: 0, roughness: 0.7 }, // approximate, see above
  stainless: { color: 0xcbcbcb, metalness: 1, roughness: 0.548 },
};

/** Powder coat colours that have their own look; any other colour draws as "powder-coat". */
const POWDER_LOOKS: ReadonlySet<string> = new Set(["red"]);

export function look(p: Part): Look {
  const wood = WOOD_BY_STOCK.find(([w]) => p.stock.startsWith(w));
  if (wood) return wood[1];
  if (p.finish === "black-matte" || p.finish === "gold-satin") return p.finish;
  if (p.finish === "powder-coat") return p.color && POWDER_LOOKS.has(p.color) ? (p.color as Look) : "powder-coat";
  return "raw";
}
