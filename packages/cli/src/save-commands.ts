// Step 4.15: one part, one flat face or one sketch of a design saved as a file of its own. The file is made, and refused, by
// packages/server save-out.ts; this only reads what was typed and says where the file went.
import path from "node:path";
import { Refusal, safeName } from "@gerarden-cad/core";
import { dataDir } from "@gerarden-cad/server/src/journal.ts";
import { oneFile, putFile, type Ask } from "@gerarden-cad/server/src/save-out.ts";
import { COMMANDS } from "./guide.ts";
import { inside, keptFolder, readDesign, type Answer } from "./index.ts";

const ENDINGS = { step: /\.(step|stp)$/i, stl: /\.stl$/i, dxf: /\.dxf$/i };
const nothing = (why: string) => new Refusal(`${why} Nothing was written.`);

/** A file goes where a version of a design may go (index.ts allowedOut): the data folder or the folder this runs in, by their real places, and never among Ivaldi's own. The connector is held to less (packages/mcp). */
function allowedPlace(file: string): void {
  const kept = keptFolder(file);
  if (kept) throw nothing(`"${file}" is in "${kept}", a folder Ivaldi keeps for itself. Give --out a file in another folder, or leave --out out.`);
  if (![dataDir(), process.cwd()].some((r) => inside(file, r))) throw nothing(`"${file}" is outside the folders a file may be written in: the data folder (${dataDir()}) or the folder this runs in (${process.cwd()}). Give --out a file inside one of them.`);
}

/** ivaldi save <design.json> part|face|sketch <name> [--as step|stl] [--face name] [--out file] */
export async function saveCommand(a: { pos: string[]; opt: Record<string, string> }): Promise<Answer> {
  const [file, what, name, ...more] = a.pos, { "--as": as, "--face": face, "--out": out } = a.opt;
  if (file === undefined || what === undefined || !name || more.length) throw new Refusal(`Usage: ${COMMANDS.save!.usage}`);
  if (what !== "part" && what !== "face" && what !== "sketch") throw nothing(`"${what}" is not something save does. It can: part, face, sketch.`);
  if (as !== undefined && what !== "part") throw nothing(`A ${what} is saved as a DXF, so leave --as out.`);
  if (as !== undefined && as !== "step" && as !== "stl") throw nothing(`--as is step or stl, not "${as}".${as === "dxf" ? ` For a DXF, save a face: ivaldi save "${file}" face "${name}".` : ""}`);
  if (face !== undefined && what !== "face") throw nothing(`--face goes with face, not with ${what}.`);
  const ask: Ask = what === "part" ? { what, name, as: as ?? "step" } : what === "face" ? { what, name, ...(face === undefined ? {} : { face }) } : { what, name };
  const design = readDesign(file), one = await oneFile(design, ask);
  const to = path.resolve(out ?? path.join(path.dirname(file), one.file)), last = path.basename(to);
  if (!ENDINGS[one.kind].test(last)) throw nothing(`--out must be a file name that ends in .${one.kind}, not "${out}".`);
  const good = safeName(last.slice(0, -path.extname(last).length), path.extname(last));
  if (good !== last) throw nothing(`"${last}" is a name some computers do not take. Use "${good}".`);
  allowedPlace(to);
  putFile(to, one.bytes);
  const { bytes, file: _, lines, ...said } = one;
  return { json: { file: to, what, ...said, bytes: bytes.length, notes: lines, design: { item: design.item, version: design.version } }, text: [`Wrote ${to}`, ...lines.map((l) => `  ${l}`)].join("\n") };
}
