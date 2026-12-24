// Step 2.4a: a part that is bought, with the real shape its supplier's STEP file gives it. It is never cut: it is one line among
// the bought items, with its count. Its size and volume are not in the design: they come from the file, whose copy is kept.
import { knownKeys, nearOrigin, num } from "./drawn-common.ts";
import { checkFromFile, type FromFile } from "./from-file.ts";
import type { Vec3 } from "./part.ts";
import { Refusal } from "./refusal.ts";
import { SOLID_MATERIALS } from "./solids.ts";

export interface DrawnBought {
  kind: "bought"; name: string; file: FromFile; off?: boolean;
  /** Degrees about X, then Y, then Z, for a file drawn with another side up. Left out, it is not turned. */
  turn?: Vec3;
  /** Where the front left bottom corner of its outside box goes, after the turn. Left out, it is where the file has it. */
  at?: Vec3;
  /** Pounds each, typed. Or a material, and the weight is worked out from its volume. With neither, its weight is not known. */
  weight?: number; material?: string;
}
export const BOUGHT_KEYS = ["kind", "name", "file", "at", "turn", "weight", "material", "off"] as const;

export function checkBought(what: string, d: Record<string, unknown>): void {
  knownKeys(what, "a bought part", d, BOUGHT_KEYS);
  checkFromFile(what, d.file);
  const three = (v: unknown): v is number[] => Array.isArray(v) && v.length === "xyz".length && v.every(num);
  if (d.at !== undefined && !three(d.at)) throw new Refusal(`${what}: "at" is where the front left bottom corner of its outside box goes, after the turn, as [x, y, z] inches.`);
  if (d.at !== undefined) nearOrigin(what, "its corner", d.at as number[]);
  if (d.turn !== undefined && !(three(d.turn) && d.turn.every((n) => Math.abs(n) <= 360))) throw new Refusal(`${what}: "turn" is how far it is turned about X, then Y, then Z, as [x, y, z] degrees, each from -360 to 360.`);
  if (d.weight !== undefined && !(num(d.weight) && (d.weight as number) > 0)) throw new Refusal(`${what}: "weight" is what one weighs, in pounds, above 0, not ${JSON.stringify(d.weight)}.`);
  if (d.weight !== undefined && d.material !== undefined) throw new Refusal(`${what} has a weight typed and a material to work it out from: give one or the other.`);
}

/** What the modeller found of a bought part: its volume, and why that cannot be trusted. */
export interface BoughtMeasure { volume: number; bad?: string | undefined }
/** What one weighs: as typed, or worked out from its material and a volume that can be trusted. Null, with why, when it is not known. */
export function boughtWeight(step: Pick<DrawnBought, "weight" | "material">, m?: BoughtMeasure): { weightLb: number; why?: undefined } | { weightLb: null; why: string } {
  if (step.weight !== undefined) return { weightLb: step.weight };
  const not = (why?: string) => ({ weightLb: null, why: `weight not known${why ? `: ${why}` : ""}` });
  if (step.material === undefined) return not();
  const density = SOLID_MATERIALS.get(step.material.toLowerCase());
  if (!density) return not(`no known density for ${step.material}`);
  return !m ? not("its file was not read") : m.bad ? not(m.bad) : { weightLb: m.volume * density };
}
