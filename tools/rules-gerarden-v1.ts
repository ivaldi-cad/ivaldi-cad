// Makes Gerarden's rule set, version 1 (docs/rule-sets.md section 7), from the shop table C in
// packages/core/src/constants.ts as it stood at commit 070426e. It writes two files into
// packages/core/src/rules/: gerarden.json (what the engine loads: the numbers, the four machine
// numbers and the 51 checks) and gerarden.sources.json (where each number came from and when).
//
// It was run once, for version 1, and is kept so anyone can see and re-run how v1 was made.
// After v1 the two files are the record: a change to the set is an edit to them with Dave's
// dated decision, never a re-run of this script.
//
// Run: node tools/rules-gerarden-v1.ts   (no arguments; a re-run gives the same bytes; it refuses over a later version)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const COMMIT = "070426e";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// RULES_V1_OUT points it at another folder, for its own test only (tests/rules-gerarden-v1.test.ts).
const OUT = process.env.RULES_V1_OUT ? path.resolve(process.env.RULES_V1_OUT) : path.join(ROOT, "packages", "core", "src", "rules");

// After v1 the files are the record: refuse, writing nothing, if the set there is already a later version.
const existing = path.join(OUT, "gerarden.json");
if (fs.existsSync(existing)) {
  const had = (JSON.parse(fs.readFileSync(existing, "utf8")) as { version?: unknown }).version;
  if (had !== 1) {
    console.error(`${existing} is version ${String(had)}, not 1. This tool made version 1 once and must never re-run over a later version: it would put version 1 back. Change the set by editing its two files, with Dave's dated decision. Nothing was written.`);
    process.exit(2);
  }
}

interface Old { readonly value: number; readonly unit: string; readonly rule: string; readonly source: string; readonly date: string; readonly note?: string }

// The rule fields that named a document or a job, not a house rule code: they move into the source.
const DOCS = new Set(["bars: enclosure", "drawn", "bars.md", "hanging", "dressers-and-nightstands.md", "Client C v7 job note"]);
const MACHINES = { laser: ["LASER_SHEET_W", "LASER_SHEET_L"], saw: ["SAW_KERF", "STICK_LENGTH"] } as const;
const MACHINE_KEYS = new Set<string>([...MACHINES.laser, ...MACHINES.saw]);

// [check, code, name]: the names checks.ts writes on a PASS or FAIL, all on.
const RULES: readonly (readonly [string, string, string])[] = [
  ["base.z0", "R83", "Z up, base at Z = 0"],
  ["legs.floor", "R32", "Legs to the floor"],
  ["parts.named", "R50", "Every part named with its size and length"],
  ["parts.finish", "R82", "Every part has a material and finish"],
  ["stock.length", "R16", "No part longer than its stock"],
  ["cutlist.sixteenths", "R64", "Cut list lengths to 1/16 (rounding from the model)"],
  ["sheet.off_floor", "R67", "Sheet parts 1/2 off the floor"],
  ["panel.grain", "R48", "Grain on every wood panel"],
  ["panel.fit", "R43", "Panel = angle OD - 5/8; straps = OD - 3/8, two per panel (R36)"],
  ["panel.straps_flush", "R36", "Straps flush with the panel's top and bottom edges"],
  ["panel.boards", "R48a", "Panel boards: full 5\" boards centred, equal fillers"],
  ["parts.overlap", "4.3", "No two parts overlap"],
  ["parts.float", "4.3", "Nothing floats"],
  ["wall.angle_frame", "R34", "Wall panel: one angle frame fills the opening, its flange 1 behind the face (R34)"],
  ["wall.keyholes", "CG wall", "Wall panel: Keyhole plates on studs 16 o.c. on the top tube, a pad under each"],
  ["carcass.face_recess", "R6", "Face frame recessed 1 behind the legs"],
  ["carcass.back_recess", "CG 1", "Back frame recessed 1 in from the back legs"],
  ["carcass.toe", "R32", "Toe 2: bottom face-frame rail 2 off the floor"],
  ["top.overhang", "R31", "Top overhang 1 each side"],
  ["top.gussets", "R17", "Top gussets"],
  ["legtable.overhang", "R31", "Top overhang 1 each side"],
  ["legtable.span", "LT 2", "Open spans along the frame 60 or under"],
  ["legtable.gussets", "R17", "Top gussets"],
  ["legtable.shelf_fit", "R42", "Lower shelf fits between the legs, never notched"],
  ["legtable.ledgers", "R42", "Lower shelf ledgers"],
  ["interior.floor", "R42", "Floor and dividers fit the case"],
  ["interior.shelves", "R42", "Shelves fit the case"],
  ["interior.ledgers", "R42", "Shelf ledgers"],
  ["wallunit.ledgers", "R42", "Wall unit shelf ledgers"],
  ["back.backer", "R57", "Backer laps 3/4"],
  ["travel.clear", "R68", "Doors and drawers clear their travel"],
  ["drawer.overlap", "R9", "Drawer faces overlap their opening 1/4 on every side"],
  ["drawer.slide_plates", "R16", "Slide plates: 1/8 x 1-5/8, the face-frame depth - 1/2, on the rails"],
  ["drawer.boxes", "R53", "Drawer boxes: plate opening - 13/32 by the opening - 1; box and slide inside the carcass"],
  ["drawer.graduated", "R37", "Drawer faces graduated, the top 6-1/2 to 7-1/2"],
  ["drawer.handles", "R38", "Drawer handles centred on the face at mid-height, horizontal"],
  ["drawer.strap", "CG 3", "A 1-1/2 strap under every drawer box"],
  ["door.full_overlay", "R8", "Doors flush with the legs (full overlay)"],
  ["door.overlap", "R9", "Doors overlap their opening 1/4 on every side"],
  ["door.reveal", "R10", "Reveal 1-3/4 from the leg to the door edge"],
  ["door.max_width", "R58", "No single door wider than 30"],
  ["door.hinges", "R52", "Hinges: 2 a door (3 over 60), 2-1/2 from the ends"],
  ["door.hinge_stile", "R3", "Hinges only on a 2x1 stile"],
  ["door.catch", "R59", "A catch on every door"],
  ["door.mesh_no_handle", "R13", "No handle on a mesh door"],
  ["door.handle", "R38", "Handle on the latch tube at mid-height, vertical"],
  ["side.angle_frame", "R34", "Side panels: one angle frame, 1 in from the legs"],
  ["mesh.where", "R12", "No mesh on drawer faces or shelves"],
  ["mesh.diamonds", "4.3", "Mesh diamonds tall"],
  ["casters.locking", "R56", "Casters: locking on all four, on 1/4 mount plates"],
  ["lights.runs", "R63", "Lights: a strip in a channel on every run, a driver and a switch, a 1/2 hole for every grommet"]
];

async function loadTable(): Promise<Record<string, Old>> {
  // The table as it stood at that commit, kept beside this tool (14 Dec 2026): the public repo
  // starts from a clean snapshot without the old history, and customer names in it are labels.
  const SNAPSHOT = path.join(ROOT, "tools", `rules-v1-constants-${COMMIT}.txt`);
  let text: string;
  try {
    text = fs.readFileSync(SNAPSHOT, "utf8");
  } catch {
    console.error(`The shop table at ${COMMIT} (${SNAPSHOT}) is not here, so it cannot be read. Nothing was written.`);
    process.exit(1);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rules-v1-"));
  try {
    const file = path.join(dir, "constants.ts");
    fs.writeFileSync(file, text);
    return ((await import(pathToFileURL(file).href)) as { C: Record<string, Old> }).C;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// One entry on one line: { "value": 1, "unit": "in", "rule": "R31" }
const one = (o: Record<string, unknown>): string =>
  `{ ${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;
// A level of entries, one per line, at the given indent.
const block = (entries: Record<string, string>, pad: string): string =>
  `{\n${Object.entries(entries).map(([k, v]) => `${pad}  ${JSON.stringify(k)}: ${v}`).join(",\n")}\n${pad}}`;

const C = await loadTable();

const engine = (k: string): string => {
  const c = C[k]!;
  const status = k === "CASTER_H" ? "to-confirm" : c.note !== undefined && c.note.startsWith("estimate") ? "estimate" : undefined;
  return one({ value: c.value, unit: c.unit, rule: DOCS.has(c.rule) ? "" : c.rule, ...(status === undefined ? {} : { status }) });
};
const source = (k: string): string => {
  const c = C[k]!;
  return one({ source: DOCS.has(c.rule) ? `${c.rule}. ${c.source}` : c.source, date: c.date, dated: "sourced", ...(c.note === undefined ? {} : { note: c.note }) });
};

const numberKeys = Object.keys(C).filter((k) => !MACHINE_KEYS.has(k));
const machines = (f: (k: string) => string): string =>
  `{\n${Object.entries(MACHINES).map(([g, ks]) => `    ${JSON.stringify(g)}: ${block(Object.fromEntries(ks.map((k) => [k, f(k)])), "    ")}`).join(",\n")}\n  }`;
const numbers = (f: (k: string) => string): string => block(Object.fromEntries(numberKeys.map((k) => [k, f(k)])), "  ");

const rules = `[\n${RULES.map(([check, code, name]) => `    ${one({ check, code, name, on: true })}`).join(",\n")}\n  ]`;

const gerarden = `{
  "format": "ivaldi-rules@1",
  "id": "gerarden",
  "version": 1,
  "date": "2026-12-13",
  "name": "Gerarden Fabrication",
  "numbers": ${numbers(engine)},
  "machines": ${machines(engine)},
  "rules": ${rules}
}
`;
const sources = `{
  "id": "gerarden",
  "numbers": ${numbers(source)},
  "machines": ${machines(source)}
}
`;

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "gerarden.json"), gerarden);
fs.writeFileSync(path.join(OUT, "gerarden.sources.json"), sources);
console.log(`Wrote gerarden.json and gerarden.sources.json from the shop table at ${COMMIT}: ${numberKeys.length} numbers, ${MACHINE_KEYS.size} machine numbers, ${RULES.length} rules.`);
