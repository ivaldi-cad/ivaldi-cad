// Step 2.4a: a file from outside that a drawn step came from (a supplier's STEP, a DXF), as the design names it: its name,
// the fingerprint of its bytes and, where the file names no unit, the unit the person typed. The copy itself is kept in the
// data folder under the fingerprint (server kept.ts), so the design opens after the first file is deleted.
import { either, isObject, knownKeys } from "./drawn-common.ts";
import { nameText } from "./design.ts";
import { Refusal } from "./refusal.ts";

/** Inches in one of each unit a file may be drawn in. */
export const FILE_UNITS = { in: 1, ft: 12, mm: 1 / 25.4, cm: 1 / 2.54, m: 1 / 0.0254 } as const; // CAD: inches per unit
export type FileUnit = keyof typeof FILE_UNITS;
export const UNIT_WORDS: Readonly<Record<FileUnit, string>> = { in: "inches", ft: "feet", mm: "millimetres", cm: "centimetres", m: "metres" }; // CAD: their words
export const isFileUnit = (u: unknown): u is FileUnit => typeof u === "string" && Object.hasOwn(FILE_UNITS, u);

/** The most a file from outside may be. */
export const FILE_MOST_MB = 10; // CAD: from timing the biggest, docs/steps/2.4a.md

export interface FromFile { name: string; sha256: string;
  /** Only where the file names no unit and the person typed one. */
  unit?: FileUnit }

const FILE_KEYS = ["name", "sha256", "unit"] as const;
/** Checks the "file" of a drawn step. The fingerprint is 64 hex letters and nothing else, so it can never be a path. */
export function checkFromFile(what: string, f: unknown): void {
  if (!isObject(f)) throw new Refusal(`${what}: "file" must be the file it came from, as { "name": "caster.step", "sha256": its fingerprint }.`); // CAD: the key's own name
  knownKeys(what, `"file"`, f, FILE_KEYS);
  if (typeof f.name !== "string" || !f.name) throw new Refusal(`${what}: "file" needs "name", the name of the file it came from.`);
  nameText("name", f.name);
  if (typeof f.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(f.sha256)) throw new Refusal(`${what}: "sha256" is the fingerprint of "${f.name}": 64 letters, 0 to 9 and a to f.`); // CAD: a SHA-256
  if (f.unit !== undefined && !isFileUnit(f.unit)) throw new Refusal(`${what}: "unit" is the unit of "${f.name}", one of ${either(Object.keys(FILE_UNITS))}, not ${JSON.stringify(f.unit)}.`);
}
