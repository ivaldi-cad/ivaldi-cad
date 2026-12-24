// Made-up designs for the library (step L1). Every name is invented. The same count gives the same files.
// node tools/library-designs.ts <empty or new folder> [count, 2000 when left out]
import fs from "node:fs";
import path from "node:path";
import { SCHEMA, type Design } from "../packages/core/src/index.ts";

const PEOPLE = ["Heron House", "Alder Cafe", "Birch and Co", "Cedar Lodge", "Dune Hotel", "Elm Library", "Fern Studio", "Gull Bakery", "Hazel School", "Iris Clinic"];
const ROOMS = ["Kitchen", "Lobby", "Bedroom", "Office", "Patio"];
const THINGS = ["Bench", "Shelf", "Coffee Table", "Desk", "Stool", "Rack", "Bed", "Console"];
const SOURCES = ["On this computer", "Synced one", "Synced two", "Old jobs"];

export function madeUp(n: number): Design {
  const pick = (l: string[], every: number) => l[Math.floor(n / every) % l.length]!;
  return {
    schema: SCHEMA, customer: pick(PEOPLE, 1), job: pick(ROOMS, 10), item: `${pick(THINGS, 3)} ${n}`, version: `v${1 + (n % 4)}`, qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [
      { kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 8 + (n % 40), h: 4, r: 0, holes: [], slots: [] },
      ...Array.from({ length: 12 }, (_, i) => ({ kind: "member", name: `Bar ${i + 1}`, stock: "tube 1x1 16ga", from: [i * 2, 0, 2], to: [i * 2, 24, 2] })),
    ],
  } as unknown as Design;
}

/** Writes count designs, spread over four source folders with a folder for each customer inside, and gives the four. */
export function makeDesigns(root: string, count = 2000): string[] {
  for (let n = 0; n < count; n++) {
    const d = madeUp(n), at = path.join(root, SOURCES[n % SOURCES.length]!, d.customer);
    if (n < SOURCES.length * PEOPLE.length) fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(path.join(at, `${d.item} ${d.version}.json`), JSON.stringify(d, null, 2) + "\n", { flag: "wx" }); // never over a file that is there
  }
  return SOURCES.map((s) => path.join(root, s));
}

if (import.meta.main) {
  const [root, count] = process.argv.slice(2);
  if (!root) { console.error("node tools/library-designs.ts <empty or new folder> [count]"); process.exit(2); }
  console.log(makeDesigns(path.resolve(root), Number(count ?? 2000)).join("\n"));
}
