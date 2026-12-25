// Step 2.44b, part of rows E28 and E47 of the error list: more notes, cut list rows or customer's lines than a sheet holds
// continue on a sheet of their own. The whole set is made, and the text read back from the PDF holds each of them once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { AddressInfo } from "node:net";
import { buildDesign, SCHEMA, v, type Design } from "@gerarden-cad/core";
import { barNotes, CUT_COLUMNS, cutSheetTables, FRAME, NOTES_BOX, NOTES_TEXT, setName, shopDrawingSet, TITLE_BLOCK } from "@gerarden-cad/drawings";
import { PaperDocument } from "@gerarden-cad/shop";

import { CLIENT_A } from "../../core/test/client-a-cabinets.ts";
import { CLIENT_B_BASE, CLIENT_B_ISLAND } from "../../core/test/client-b-kitchen.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-long-"));
process.env.IVALDI_DATA = path.join(dir, "data");
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../../server/src/server.ts");
const SUPPLIED = designs().map((d) => d.design as Design);
const CONSOLE = SUPPLIED.find((d) => d.params.W === 77)!;
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");
const BY = { drawn: "Test", date: "12/25/2026", cover: COVER };

/** Measures a line of notes as the sheet draws it. */
const PAPER = new PaperDocument({ autoFirstPage: false, date: BY.date }).font("Helvetica").fontSize(NOTES_TEXT.body);

interface Run { text: string; x: number; y: number }
/** The runs of each sheet, read back by a separate library, from the top down. */
function read(pdf: Uint8Array): Run[][] {
  const file = path.join(fs.mkdtempSync(path.join(dir, "pdf-")), "set.pdf");
  fs.writeFileSync(file, pdf);
  const pages = JSON.parse(execFileSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 27 })) as { runs: Run[] }[];
  return pages.map((p) => p.runs.sort((a, b) => b.y - a.y || a.x - b.x));
}
const words = (runs: Run[]) => runs.map((r) => r.text).join(" ").replace(/\s+/g, " ");
const MORE = "More notes on the next sheet.", FROM = /^The notes of sheet \d+, continued\.$/;
const count = (text: string, s: string) => text.split(s).length - 1;

/** Every sheet is counted, each note is on paper whole and in its order, the cut list is on the sheet the notes name with every row once. */
function whole(name: string, design: Design, pages: Run[][], per: string): void {
  pages.forEach((p, i) => assert.ok(p.some((r) => r.text === `${i + 1}/${pages.length}`), `${name}: sheet ${i + 1} says ${i + 1}/${pages.length}`));
  const { parts, notes } = buildDesign(design);
  const cuts = pages.flatMap((p, i) => (p.some((r) => r.text.includes(`, PER ${per}`) && r.y > NOTES_BOX.y1) ? [i] : []));
  // The notes of the view sheets: the block at the lower left, or a whole sheet of notes alone.
  const said = pages.slice(1, cuts[0]).map((p) => {
    const alone = p.some((r) => FROM.test(r.text));
    return p.filter((r) => r.x >= NOTES_BOX.x0 && r.x < TITLE_BLOCK.x0 && (alone || r.y < NOTES_BOX.y1));
  });
  said.forEach((p, i) => {
    assert.ok(p.every((r) => r.y > NOTES_BOX.y0 && r.x + PAPER.widthOfString(r.text) <= NOTES_BOX.x1), `${name}: sheet ${i + 2}: the notes stay inside their block`);
    assert.equal(p.some((r) => r.text === MORE), !!said[i + 1]?.some((r) => FROM.test(r.text)), `${name}: sheet ${i + 2} says whether its notes go on`);
  });
  const text = words(said.flat().filter((r) => r.text !== "NOTES" && r.text !== MORE && !FROM.test(r.text)));
  // A picket bed has its notes on both view sheets, a platform bed its side rails on the whole bed's and on their own; the rest are on one.
  const own = design.template === "case.bar@1" ? barNotes(notes) : notes, twice = (n: string) => design.template === "bed.picket@1" || (design.template === "bed.platform@1" && n.startsWith("Side rails"));
  for (const n of own) assert.equal(count(text, n), twice(n) ? 2 : 1, `${name}: "${n}"`);
  // A case has the notes of its inside and back after the others, a platform bed those of its boards.
  const at = own.map((n) => text.indexOf(n)), last = design.template.startsWith("case.") ? /^(Interior|Shel|Back|Floor|Finish)/ : /^(Headboard|Footboard):/;
  const back = own.map((n) => design.template !== "bed.picket@1" && last.test(n));
  for (const group of [false, true]) assert.deepEqual(at.filter((_, i) => back[i] === group), at.filter((_, i) => back[i] === group).sort((a, b) => a - b), `${name}: the notes in their order`);
  const named = [...text.matchAll(/Cut list on sheet (\d+)\./g)].map((m) => Number(m[1]));
  assert.deepEqual(named, design.template.startsWith("bed.") ? [] : [cuts[0]! + 1], `${name}: the sheet of the cut list`);

  const { left, right } = cutSheetTables(parts, { build: design.qty, per });
  for (const [tables, c, floor] of [[left, CUT_COLUMNS.left, FRAME.y0], [right, CUT_COLUMNS.right, TITLE_BLOCK.y1]] as const) {
    const rows = cuts.flatMap((i) => {
      const lines = new Map<number, string[]>();
      let row = 0;
      for (const r of pages[i]!) if (r.x >= c.x0 && r.x < c.x1 && r.y > floor && r.y <= c.top) {
        // A line with nothing in the first column goes on with the row over it (step 2.44c).
        if (r.x < c.x0 + 10) row = r.y;
        lines.set(row, [...(lines.get(row) ?? []), r.text]);
      }
      return [...lines.values()].map((t) => t.join(" "));
    }).filter((t) => !tables.some((q) => t === q.head.join(" ") || t.startsWith(q.title)));
    assert.deepEqual(rows, tables.flatMap((t) => t.rows.map((r) => r.filter(Boolean).join(" "))), `${name}: every row of the cut list once`);
  }
}

test("the supplied 77 x 24 x 36 console gets its whole shop set from the command and from the server, every note and cut list row on it once", { timeout: 480000 }, async () => {
  const pdfIn = (at: string) => read(fs.readFileSync(path.join(at, "Drawings", setName(CONSOLE))));
  const file = path.join(dir, "console.json");
  fs.writeFileSync(file, JSON.stringify(CONSOLE));
  const r = await promisify(execFile)(process.execPath, [path.join(ROOT, "packages/cli/src/ivaldi.ts"), "shop", file, "--drawn", "Test", "--out", path.join(dir, "out"), "--why", "long notes", "--json"])
    .catch((e: { stdout: string; stderr: string }) => assert.fail(e.stdout || e.stderr));
  const byCommand = pdfIn((JSON.parse(r.stdout) as { dir: string }).dir);
  whole("by command", CONSOLE, byCommand, "CONSOLE");

  const server = await start(0);
  try {
    // The console is its own v1 already: it stands in the data folder, where Save writes a version.
    const saved = "designs/House/Console/v1.json";
    fs.mkdirSync(path.join(process.env.IVALDI_DATA!, path.dirname(saved)), { recursive: true });
    fs.copyFileSync(file, path.join(process.env.IVALDI_DATA!, saved));
    const a = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/shop`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saved, print: designs().find((d) => d.saved === saved)!.print, by: "Test", why: "long notes" }) });
    const answer = await a.json() as { dir: string; refusal?: string };
    assert.equal(a.status, 200, answer.refusal);
    const byServer = pdfIn(path.join(process.env.IVALDI_DATA!, answer.dir));
    whole("by the server", CONSOLE, byServer, "CONSOLE");
    assert.deepEqual(byServer.map(words), byCommand.map(words));
  } finally { server.close(); }
});

test("the longest note with exact sizes in it (step 2.48) is on the sheet whole, inside its block", async () => {
  const longest = buildDesign(CONSOLE).notes.reduce((a, b) => b.length > a.length ? b : a);
  assert.match(longest, /51-1\/16 \[51\.06\], 64-1\/16 \[64\.06\], 77-1\/16 \[77\.06\]/);
  whole("the console", CONSOLE, read(await shopDrawingSet(CONSOLE, BY)), "CONSOLE");
});

// Each template with every option it takes together, as large as a sheet holds: a case with its hutch holes and drawer row,
// one lit, one stacked; beds and tables with the most in their notes.
const EVERY: [string, string, string, Record<string, unknown>][] = [
  ["picket bed", "bed.picket@1", "BED", { size: "king", finish: "gold-satin", head_h: 270, foot_h: 270, pickets: 40, slats: 26 }],
  ["platform bed", "bed.platform@1", "BED", { size: "king", finish: "gold-satin", grain: "chevron", head_h: 180, foot_h: 180, slats: 26 }],
  ["conference table", "table.conference@1", "TABLE", { size: "12ft", finish: "powder-coat", color: "a red of the client's own ".repeat(12).trim(), top_l: v("CONF_TOP_MAX_L"), top_w: v("CONF_TOP_MAX_W"), sub_w: 27, plate_holes: "round" }],
  ["sofa table, spine", "table.leg@1", "TABLE", { kind: "sofa", L: 290, D: 40, H: 60, top_t: 3, lower: "stretcher" }],
  ["sofa table, low shelf", "table.leg@1", "TABLE", { kind: "sofa", L: 290, D: 40, H: 60, top_t: 3, lower: "shelf" }],
  ["china base", "case.console@1", "CONSOLE", CLIENT_A.base],
  ["lit hutch", "case.console@1", "CONSOLE", { ...CLIENT_A.hutch, lights: { driver: { x: 8, y: 8, z: 1 }, switch: { x: 6, y: 6, z: 1 } } }],
  ["tower", "case.console@1", "CONSOLE", CLIENT_A.tower],
  ["island on casters", "case.console@1", "CONSOLE", CLIENT_B_ISLAND],
  ["bar with an enclosed fridge", "case.bar@1", "BAR", CLIENT_B_BASE],
  ["a case as wide as a stick", "case.console@1", "CONSOLE", { W: 294, D: 30, H: 60, back: "closed", dividers: true, side_split: true, bays: [28, 111, 111, 28].map((w) => ({ w, shelves: [16, 30, 44], ...(w === 28 ? { door: { hinge: "L" } } : {}) })) }],
];
for (const [name, template, per, params] of EVERY) test(`${name}: a set with every option on is never refused for its notes or its cut list`, async () => {
  const design = { schema: SCHEMA, customer: "House", job: "Sweep", item: name, version: "v1", qty: 1, template, params, overrides: [] } as Design;
  whole(name, design, read(await shopDrawingSet(design, BY)), per);
});
