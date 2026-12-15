// Shared by the looks and presets render tests (looks-presets.test.ts, looks-presets-staged.test.ts).
import fs from "node:fs";
import path from "node:path";
import type { Design } from "@gerarden-cad/core";

export const ROOT = path.resolve(import.meta.dirname, "../../..");
export const codey = (k: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `fixtures/beds/${k}.design.json`), "utf8")) as Design;
export const platformKing = (): Design => ({
  schema: "gerarden-cad/design@1", customer: "Test", job: "Render test", item: "Platform King", version: "v1", qty: 1,
  template: "bed.platform@1", params: { size: "king", finish: "raw-permalac" }, overrides: [],
} as unknown as Design);

/** Hue (degrees) and saturation (HSV) of an sRGB colour. */
export function hueSat(r: number, g: number, b: number): [number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return [0, 0];
  const h = mx === r ? (60 * (g - b)) / (mx - mn) : mx === g ? 120 + (60 * (b - r)) / (mx - mn) : 240 + (60 * (r - g)) / (mx - mn);
  return [(h + 360) % 360, (mx - mn) / mx];
}
