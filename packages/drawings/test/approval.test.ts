import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { buildDesign, Refusal, SCHEMA, type Design } from "@gerarden-cad/core";
import { APPROVAL_BLOCK, CUSTOMER_BOX, NOT_FOR_CUSTOMERS, approvalName, approvalSet } from "@gerarden-cad/drawings";
import { PaperDocument } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const design = (k: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `fixtures/beds/${k}.design.json`), "utf8")) as Design;

/** A small solid-grey PNG, so this test does not need the renderer. */
function png(w = 30, h = 20): Uint8Array {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 180); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

type Run = { text: string; x: number; y: number; size: number };
function runs(bytes: Uint8Array, name: string): { size: number[]; runs: Run[] }[] {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-appr-")), name);
  fs.writeFileSync(p, bytes);
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test("the king's approval set: cover and two view sheets, customer notes and the approval block on sheet 2, nothing only the shop should see", async () => {
  const d = design("king");
  assert.equal(approvalName(d), "Client A - Bed King 80x85 v1 r2 - Customer Approval.pdf");
  const pages = runs(await approvalSet(d, { drawn: "David Williams", date: "12/8/2026", cover: png() }), approvalName(d));
  assert.equal(pages.length, 3, "no cut list sheet");
  const text = pages.map((pg) => pg.runs.map((x) => x.text).join(" "));
  pages.forEach((pg, i) => {
    assert.deepEqual(pg.size, [1224, 792]);
    for (const t of ["Client A - Bed King 80x85 v1 r2", "David Williams", `${i + 1}/3`]) assert.ok(text[i]!.includes(t), `sheet ${i + 1}: ${t}`);
    assert.ok(!text[i]!.includes(String.fromCharCode(0x2014)), `sheet ${i + 1}: no em dash`);
    assert.ok(!text[i]!.includes("NOTES") && !text[i]!.includes("BUILD QTY"), `sheet ${i + 1}: no shop notes`);
    assert.ok(!text[i]!.includes("STEEL, PER BED"), `sheet ${i + 1}: no cut list`);
    assert.ok(!/IVALDI|Ivaldi/.test(text[i]!), `sheet ${i + 1}: no Ivaldi CAD mark on what a customer sees (DECISIONS 2026-12-08: inside only)`);
    assert.ok(!/\d lb\b/.test(text[i]!), `sheet ${i + 1}: WEIGHT blank, as Fusion's approval sets (Dave, 2026-12-08)`);
  });
  const at = (t: string) => pages[1]!.runs.find((r) => r.text === t);
  const spec = at("SPECIFICATIONS"), conf = at("PLEASE CONFIRM"), appr = at("FOR CUSTOMER APPROVAL");
  assert.ok(spec && conf && appr && at("Approved by") && at("Date"), text[1]);
  const b = CUSTOMER_BOX, a = APPROVAL_BLOCK;
  assert.ok(Math.abs(spec.x - (b.x0 + 3.6)) < 0.2 && Math.abs(conf.x - (b.x0 + b.split)) < 0.2, "columns at 0.05 in and 4.55 in");
  assert.ok(spec.y > b.y0 && spec.y < b.y1 && conf.y === spec.y, "titles inside the box, level");
  assert.ok(appr.x > a.x0 && appr.x < a.x0 + a.w / 2 && appr.y > a.y0 + a.h - 20 && appr.y < a.y0 + a.h, "approval title at the top of the block");
  for (const n of ["1.", "2.", "3.", "4.", "5."]) assert.ok(at(n), `numbered item ${n}`);
  assert.ok(text[1]!.includes("Fits a King 76\" x 80\" mattress."));
  for (const t of text) for (const re of NOT_FOR_CUSTOMERS) assert.ok(!re.test(t.replace(/Approved by|APPROVED/g, "")), `${re} on a customer sheet`);
});

/** QA R2-02: shop words on a customer set are a Refusal in plain words, naming the words and what to change: never a regex. */
const shopWords = (what: RegExp) => (e: unknown) =>
  e instanceof Refusal && /only the shop should see; /.test(e.message) && what.test(e.message) && !/\\b|\/i\b|\(\?|\[/.test(e.message);

test("a design's own PLEASE CONFIRM list is drawn; one with shop words is refused", async () => {
  const d = design("king");
  const own = { ...d, drawing: { ...d.drawing, customer: { confirm: ["Colour of the slats."] } } } as Design;
  const pages = runs(await approvalSet(own, { drawn: "x", date: "1/1/2027", cover: png() }), "own.pdf");
  assert.ok(pages[1]!.runs.some((r) => r.text === "Colour of the slats.") && !pages[1]!.runs.some((r) => r.text === "2."));
  for (const line of ["Rails per R14.", "11 ga plate.", "Mitre? no: 45/45 corners.", "Hold for Kyle.", "Price $1,200."]) {
    const bad = { ...d, drawing: { ...d.drawing, customer: { spec: [line] } } } as Design;
    await assert.rejects(approvalSet(bad, { drawn: "x", date: "1/1/2027", cover: png() }), shopWords(/^A customer note ".+" has ".+" in it \(.+\), which only the shop should see; change those words in the design, or ask Dave\.$/), line);
  }
  // QA 2026-12-09, M5: gauges written together, mitred, laser, weld, MIG, money, staff, phone, email and file paths.
  const shop = ["Frame of 11ga tube.", "Mitred corners.", "Laser cut legs.", "Welded frame.", "MIG seams ground smooth.", "Markup 30%.",
    "Ask Brandon.", "Kyle cuts the plate.", "Call 515-555-0134.", "Mail dave@example.com.", "See G:\\My Drive\\Jobs.", "On \\\\server\\jobs.", "File C:/jobs/bed.json."];
  for (const line of shop) {
    const bad = { ...d, drawing: { ...d.drawing, customer: { confirm: [line] } } } as Design;
    await assert.rejects(approvalSet(bad, { drawn: "x", date: "1/1/2027", cover: png() }), shopWords(/^A customer note /), line);
  }
  // The title block is checked too: the project line and the item name a customer reads.
  await assert.rejects(approvalSet(d, { drawn: "x", date: "1/1/2027", cover: png(), project: "Hold for Kyle" }), shopWords(/^The project line "Hold for Kyle" has "Hold" in it \(a hold\), which only the shop should see; change the project line\.$/));
  await assert.rejects(approvalSet({ ...d, item: "Bed King 11ga" } as Design, { drawn: "x", date: "1/1/2027", cover: png() }), shopWords(/^The title "Client A - Bed King 11ga v1 r2" has "11ga" in it \(a gauge\), which only the shop should see; rename the customer or the item, or ask Dave\.$/));
  // QA R2-05: DRAWN is a title-block field the customer reads too (and the PDF's author): no shop names, paths or phone numbers.
  for (const [who, word, kind] of [["Kyle Milligan", "Kyle", "a name from the shop"], ["C:\\Users\\dave\\My Drive\\x.json", "C:\\Users\\dave\\My", "a file path"], ["Tone 555-123-4567", "Tone", "a name from the shop"]] as const) {
    const re = new RegExp(`^The drawn-by name "${who.replace(/[\\.]/g, (c) => `\\${c}`)}" has "${word.replace(/[\\.]/g, (c) => `\\${c}`)}" in it \\(${kind}\\), which only the shop should see; give a name the customer may read as who drew it, or ask Dave\\.$`);
    await assert.rejects(approvalSet(d, { drawn: who, date: "1/1/2027", cover: png() }), shopWords(re), who);
  }
});

/** Amounts, each with its sign, code or word on either side of the number, with or without a space, in any case of letters. */
const MONEY = ["$1,200", "US$5", "149 US$", "C$ 149", "\u20ac149", "149,95 \u20ac", "\u00a3149", "149\u00a5", "99\u00a2", "USD 149.95", "149.95 USD", "usd149.95", "149.95usd", "Usd: 149", "149.95 (USD)", "USD-149.95",
  "CAD 149.95", "149.95 CAD", "cad149.95", "149 cad each", "149.95 Cad.", "EUR 1.499,00", "1 499 SEK", "GBP 20", "20 gbp", "AUD 5", "NZD5", "CHF 1'499", "JPY 9000", "MXN 300", "INR 700",
  "Two hundred dollars.", "a dollar a day", "TWELVE BUCKS", "20 bucks", "a buck", "99 cents", "50 cent", "149 euros", "149.95 euro", "149 Euro each"];
/** Words of the shop and of its papers that look like money and are none. */
const NOT_MONEY = ["Shelf 16.34 wide, its top at 64.06.", "2 x 2 x 0.120 legs", "CAD drawing", "2 CAD drawings", "See CAD drawing 4.", "Ivaldi CAD 2 x 4", "Drawn in Ivaldi CAD 2.", "Part 1,499", "Part CAD-204", "Part GRK 1-1/4 T15", "XOU24BCGSX",
  "Holds 200 pounds.", "100 per cent wool", "Centred on 2 legs", "2 euro hinges", "Euro hinges, 35 mm", "4 cad plated bolts", "Sawbuck legs, 2", "Cadence 2 x 4", "2 USDA stamps"];

test("money never reaches a customer, in whatever currency and on either side of its number; sizes and the shop's own words do", async () => {
  const d = design("king"), o = { drawn: "x", date: "1/1/2027", cover: png() };
  const own = (k: "spec" | "confirm", lines: string[]) => ({ ...d, drawing: { ...d.drawing, customer: { [k]: lines } } }) as Design;
  const printed: string[] = [];
  for (const [i, line] of MONEY.entries()) await approvalSet(own(i % 2 ? "spec" : "confirm", ["Oak.", `Legs, ${line}`]), o).then(() => printed.push(line), (e) => assert.match(String(e.message), /^A customer note .* \(money\), which only the shop should see; /, line));
  assert.deepEqual(printed, [], "printed for the customer");
  for (const bad of [{ project: "Bed, 149.95 USD" }, { drawn: "David, 20 bucks" }, { date: "1/1/2027, EUR 20" }]) await assert.rejects(approvalSet(d, { ...o, ...bad }), shopWords(/\(money\)/), JSON.stringify(bad));
  await assert.rejects(approvalSet({ ...d, item: "Bed GBP 149" } as Design, o), shopWords(/^The title .*\(money\)/));
  assert.deepEqual(NOT_MONEY.filter((line) => NOT_FOR_CUSTOMERS.some((re) => re.test(line))), [], "refused, and no money");
  const text = runs(await approvalSet(own("spec", NOT_MONEY), o), "words.pdf").flatMap((p) => p.runs.map((r) => r.text));
  for (const line of NOT_MONEY) assert.ok(text.includes(line), line);
});

test("no line a supplied design gives its customer is refused", async () => {
  process.env.IVALDI_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "gcad-appr-"));
  const { designs } = await import("../../server/src/server.ts");
  const lines = designs().flatMap(({ design: d }) => { const c = buildDesign(d as Design).customer; return c ? [...c.spec, ...c.confirm, (d as Design).item] : []; });
  assert.ok(lines.length > 80, `${lines.length} lines`);
  assert.deepEqual(lines.filter((line) => NOT_FOR_CUSTOMERS.some((re) => re.test(line))), []);
});

test("a confirmation's number never touches its text, however long the list", async () => {
  const d = design("king"), b = CUSTOMER_BOX, paper = new PaperDocument({ autoFirstPage: false, date: "1/1/2027" }).font("Helvetica").fontSize(8);
  for (const n of [9, 12, 100, 1000]) {
    const confirm = Array.from({ length: n }, (_, i) => `Is choice ${i + 1} right, and is it the one that was meant when the two of us spoke?`);
    const pages = runs(await approvalSet({ ...d, drawing: { ...d.drawing, customer: { confirm } } } as Design, { drawn: "x", date: "1/1/2027", cover: png() }), "many.pdf");
    const lines = pages.slice(1, -1).flatMap((p) => p.runs.filter((r) => Math.abs(r.size - 8) < 0.01 && r.x > b.x0 + b.split - 1 && r.x < b.x1).map((r) => ({ ...r, end: r.x + paper.widthOfString(r.text), p })));
    const numbers = lines.filter((r) => /^\d+\.$/.test(r.text)), texts = lines.filter((r) => !/^\d+\.$/.test(r.text));
    assert.deepEqual(numbers.map((r) => r.text), confirm.map((_, i) => `${i + 1}.`));
    assert.equal(new Set(texts.map((r) => r.x)).size, 1, `${n}: the texts stand in one column`);
    // The gap a list of one digit has always had, 5.6 pt, after the widest number.
    const gap = texts[0]!.x - Math.max(...numbers.map((r) => r.end));
    assert.ok(Math.abs(gap - 5.57) < 0.11, `${n}: ${gap.toFixed(2)} pt between the number and its text`);
    assert.ok(texts.every((r) => r.end <= b.x1), `${n}: the text stays in its column`);
  }
});

test("an item that fits a sheet of its own goes there whole; the sheet before it says so", async () => {
  const d = design("king"), long = Array.from({ length: 130 }, (_, i) => `word${i}`).join(" ");
  for (const k of ["spec", "confirm"] as const) {
    const pages = runs(await approvalSet({ ...d, drawing: { ...d.drawing, customer: { [k]: [long, "Oak."] } } } as Design, { drawn: "x", date: "1/1/2027", cover: png() }), "long.pdf");
    const on = pages.map((p) => p.runs.map((r) => r.text).join(" "));
    assert.ok(on[1]!.includes("More on the next sheet.") && !on[1]!.includes("word"), `${k}: ${on[1]}`);
    assert.ok(on[2]!.includes(long) && on[2]!.includes("Oak."), `${k}: ${on[2]}`);
  }
});

test("customer lines too many for the notes box continue on the next sheet, each once and in order, the signature still on the first", async () => {
  const d = design("king"), spec = Array.from({ length: 70 }, (_, i) => `Part ${i} is oak.`), confirm = [...Array.from({ length: 14 }, (_, i) => `Is choice ${i} right?`), "W".repeat(120)];
  const pages = runs(await approvalSet({ ...d, drawing: { ...d.drawing, customer: { spec, confirm } } } as Design, { drawn: "x", date: "1/1/2027", cover: png() }), "long.pdf");
  assert.equal(pages.length, 5, "cover, a view with the first lines, two sheets of lines, the other view");
  pages.forEach((p, i) => assert.ok(p.runs.some((r) => r.text === `${i + 1}/5`), `sheet ${i + 1}`));
  const b = CUSTOMER_BOX, split = b.x0 + b.split;
  const lines = pages.slice(1, 4).map((p) => p.runs.filter((r) => Math.abs(r.size - 8) < 0.01 && r.x < b.x1 && r.y > b.y0).sort((q, r) => r.y - q.y || q.x - r.x));
  const column = (right: boolean) => lines.flat().filter((r) => r.x > split - 1 === right).map((r) => r.text).filter((t) => t !== "More on the next sheet." && t !== "Continued from the sheet before.");
  assert.deepEqual(column(false), spec);
  // A word longer than its column runs on in the next line, under the one number.
  const [w, ...rest] = column(true).slice(29);
  assert.deepEqual(column(true).slice(0, 29), confirm.flatMap((t, i) => [`${i + 1}.`, t]).slice(0, 29));
  assert.equal(w + rest.join(""), "W".repeat(120));
  assert.ok(rest.length > 0);
  assert.deepEqual(pages.map((p) => p.runs.some((r) => r.text === "FOR CUSTOMER APPROVAL")), [false, true, false, false, false]);
  assert.deepEqual(pages.map((p) => p.runs.filter((r) => r.text === "More on the next sheet.").length), [0, 2, 1, 0, 0]);
});

test("approval sets for other templates are refused in plain words", async () => {
  const d = { ...design("king"), template: "case.cabinet@1" } as Design;
  await assert.rejects(approvalSet(d, { drawn: "x", date: "1/1/2027", cover: png() }), /only laid out for beds, consoles, bars and tables so far/);
});

test("Client D's console approval set: cover and his two view sheets, the console's own customer notes and the approval block on sheet 2, nothing only the shop should see", async () => {
  const params = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/consoles/console.case.json"), "utf8")).params;
  const d = { schema: SCHEMA, customer: "Client D", job: "Mae media console", item: "Mae Media Console", version: "v3", qty: 1, template: "case.console@1", params, overrides: [] } as Design;
  assert.equal(approvalName(d), "Client D - Mae Media Console v3 - Customer Approval.pdf");
  const pages = runs(await approvalSet(d, { drawn: "David Williams", date: "12/8/2026", cover: png() }), approvalName(d));
  assert.equal(pages.length, 3, "no cut list sheet");
  const text = pages.map((pg) => pg.runs.map((x) => x.text).join(" "));
  pages.forEach((pg, i) => {
    assert.ok(text[i]!.includes(`${i + 1}/3`), `sheet ${i + 1}`);
    assert.ok(!text[i]!.includes("NOTES") && !text[i]!.includes("PER CONSOLE"), `sheet ${i + 1}: no shop notes or cut list`);
    assert.ok(!text[i]!.includes(String.fromCharCode(0x2014)), `sheet ${i + 1}: no em dash`);
  });
  assert.ok(text[1]!.includes("1:5") && text[2]!.includes("1:5"), "his scales");
  for (const t of ["SPECIFICATIONS", "PLEASE CONFIRM", "FOR CUSTOMER APPROVAL", "Overall 57\" W x 20\" D x 17-1/4\" H.", "Open bay width for your equipment (18\" clear shown)."]) {
    assert.ok(pages[1]!.runs.some((r) => r.text === t), t);
  }
  for (const t of text) for (const re of NOT_FOR_CUSTOMERS) assert.ok(!re.test(t.replace(/Approved by|APPROVED/g, "")), `${re} on a customer sheet`);
});

test("the standard slab top on an approval set (Dave 2026-12-08): a console with no top named reads solid slab and its eased edges; Client D's reads butcher block", async () => {
  const { top_wood: _his, ...params } = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/consoles/console.case.json"), "utf8")).params;
  assert.equal(_his, "walnut butcher block 1.5");
  const d = { schema: SCHEMA, customer: "Client D", job: "Mae media console", item: "Mae Media Console", version: "v3", qty: 1, template: "case.console@1", params, overrides: [] } as Design;
  const sheet2 = runs(await approvalSet(d, { drawn: "David Williams", date: "12/8/2026", cover: png() }), approvalName(d))[1]!.runs.map((r) => r.text).join(" ");
  assert.ok(sheet2.includes(`1-1/2" solid black walnut slab top, straight edges eased 1/8, 1" overhang, Jacobean Oak stain.`), sheet2);
  assert.ok(!/butcher/i.test(sheet2));
});

// QA NEW-05, Dave 12 Dec 2026 ("Yes to all 4"): a design drawn from scratch (blank@1) gets a customer approval set as well
// as its short shop set. It has no view sheets (drawn members get no assembly view yet), and its plate sheets carry the
// shop's callouts (hole sizes, gauges), so its approval set is one sheet: the cover picture, with the customer notes and
// the approval block where the template sets put them. Its notes are made from what is drawn, in the customer's words.
const scratch = (drawn: unknown[], more: object = {}) =>
  ({ schema: SCHEMA, customer: "Shop Stock", job: "Brackets", item: "Wall Bracket", version: "v1", qty: 2, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
const BRACKET = [
  { kind: "plate", name: "Wall Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, chamfer: 0.5, finish: "black-matte", holes: [{ x: 1, y: 2, d: 0.375 }, { x: 5, y: 2, d: 0.375 }] },
  { kind: "member", name: "Arm", stock: "tube 1x1 16ga", from: [3, 0.5, 2], to: [3, 12, 2], finish: "black-matte" },
];
test("a design drawn from scratch: one approval sheet, the cover picture with its overall size, what it is made of and its finish in the customer's words, and the approval block", async () => {
  const d = scratch(BRACKET);
  assert.equal(approvalName(d), "Shop Stock - Wall Bracket v1 - Customer Approval.pdf");
  const pages = runs(await approvalSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }), approvalName(d));
  assert.equal(pages.length, 1, "the cover, carrying the notes and the approval block");
  const [pg] = pages, text = pg!.runs.map((x) => x.text).join(" ");
  assert.deepEqual(pg!.size, [1224, 792]);
  for (const t of ["Gerarden Fabrication", "Shop Stock - Wall Bracket v1", "Claude", "12/12/2026", "1/1"]) assert.ok(text.includes(t), t);
  const at = (t: string) => pg!.runs.find((r) => r.text === t);
  const spec = at("SPECIFICATIONS"), conf = at("PLEASE CONFIRM"), appr = at("FOR CUSTOMER APPROVAL");
  assert.ok(spec && conf && appr && at("Approved by") && at("Date"), text);
  const b = CUSTOMER_BOX, a = APPROVAL_BLOCK;
  assert.ok(Math.abs(spec.x - (b.x0 + 3.6)) < 0.2 && Math.abs(conf.x - (b.x0 + b.split)) < 0.2 && spec.y > b.y0 && spec.y < b.y1, "the notes box where the template sets have it");
  assert.ok(appr.x > a.x0 && appr.x < a.x0 + a.w / 2 && appr.y > a.y0 + a.h - 20 && appr.y < a.y0 + a.h, "the approval block where the template sets have it");
  for (const t of ["Overall 6\" W x 12\" D x 4\" H.", "Made of 1 steel plate and 1 steel tube.", "Steel: black powder coat, matte.",
    "Overall size (6\" W x 12\" D x 4\" H shown).", "Finish: black powder coat, matte, or another colour?"]) assert.ok(pg!.runs.some((r) => r.text === t), `${t}: ${text}`);
  // Nothing only the shop should see: no weight, no cut list, no shop notes, no hole callouts, no Ivaldi CAD mark, no em dash.
  assert.ok(!/\d lb\b/.test(text) && !/NOTES|PER PIECE|BUILD|QTY/.test(text) && !text.includes("Ø") && !/IVALDI|Ivaldi/.test(text), text);
  assert.ok(!text.includes(String.fromCharCode(0x2014)));
  for (const re of NOT_FOR_CUSTOMERS) assert.ok(!re.test(text.replace(/Approved by|APPROVED/g, "")), `${re} on a customer sheet`);
});

test("a design drawn from scratch: wood and mesh in the customer's words, mixed finishes, its own notes kept, and refusals", async () => {
  const words = async (d: Design) => runs(await approvalSet(d, { drawn: "x", date: "1/1/2027", cover: png() }), "s.pdf")[0]!.runs.map((r) => r.text);
  const shelf = await words(scratch([
    { kind: "plate", name: "Shelf", stock: "walnut 3/4", plane: "top", at: [0, 0, 10], w: 24, h: 12, grain: "lengthwise" },
    { kind: "plate", name: "Screen", stock: "mesh #9 1/8", plane: "front", at: [0, 0, 0], w: 24, h: 9.25 },
    { kind: "plate", name: "Cleat", stock: "sheet 11ga", plane: "front", at: [0, 11, 6], w: 4, h: 2, finish: "powder-coat", color: "red" },
  ]));
  for (const t of ["Made of 1 steel plate, 1 steel mesh panel and 1 black walnut panel.", "Steel: raw steel and red powder coat.", "Wood: black walnut.",
    "Wood (black walnut shown).", "Each finish, as the picture shows it."]) assert.ok(shelf.includes(t), `${t}: ${shelf.join(" | ")}`);
  assert.ok(!shelf.some((t) => /stained to match/.test(t)), `no stain is named: ${shelf.join(" | ")}`);
  // A design's own words are drawn in place of the made ones, as on the template sets.
  const own = await words(scratch(BRACKET, { drawing: { customer: { confirm: ["Bolt-on or hang-on bracket."] } } }));
  assert.ok(own.includes("Bolt-on or hang-on bracket.") && own.includes("Overall 6\" W x 12\" D x 4\" H.") && !own.includes("2."), own.join(" | "));
  await assert.rejects(approvalSet(scratch(BRACKET, { drawing: { customer: { spec: ["Laser cut plate."] } } }), { drawn: "x", date: "1/1/2027", cover: png() }), /only the shop should see/);
  await assert.rejects(approvalSet(scratch([]), { drawn: "x", date: "1/1/2027", cover: png() }), (e: unknown) => e instanceof Refusal && e.message === "Wall Bracket has nothing drawn yet: draw its parts, then make its approval set.");
});

// QA R2-03: the customer approves what the top is. A slab, a butcher block and 3/4 boards are named as the template sets
// name them ("solid black walnut slab", "black walnut butcher block"), not all "panel"; and "stained to match" is not
// printed when no stain is named (the console says "Wood: black walnut." and names a stain only when one is given).
test("a design drawn from scratch names its wood by what it is: a solid slab, a butcher block or a panel; no stain unless one is named", async () => {
  const words = async (d: Design) => runs(await approvalSet(d, { drawn: "x", date: "1/1/2027", cover: png() }), "s.pdf")[0]!.runs.map((r) => r.text);
  const top = { kind: "plate", name: "Top", stock: "walnut slab 1.5", plane: "top", toward: true, at: [0, 0, 0], w: 36, h: 12, grain: "vertical" };
  const slab = await words(scratch([top]));
  for (const t of ["Overall 36\" W x 12\" D x 1-1/2\" H.", "Made of 1 solid black walnut slab.", "Wood: black walnut.", "Wood (black walnut shown)."]) {
    assert.ok(slab.includes(t), `${t}: ${slab.join(" | ")}`);
  }
  assert.ok(!slab.some((t) => /stained to match|panel|Finish:/.test(t)), `a slab, and no finish to confirm on wood alone: ${slab.join(" | ")}`);
  const block = await words(scratch([{ ...top, stock: "walnut butcher block 1.5" }]));
  assert.ok(block.includes("Made of 1 black walnut butcher block.") && !block.some((t) => /slab|panel/.test(t)), block.join(" | "));
  const every = await words(scratch([
    { ...top, name: "Shelf", stock: "walnut 3/4", at: [0, 0, 10] }, { ...top, name: "Slab", at: [0, 0, 20] }, { ...top, name: "Block", stock: "walnut butcher block 1.5", at: [0, 0, 30] },
    { ...top, name: "Board", stock: "ebony oak 3/4", at: [0, 0, 40] },
  ]));
  for (const t of ["Made of 1 black walnut panel, 1 solid black walnut slab, 1 black walnut butcher block and 1 Ebony-stained red oak panel.",
    "Wood: black walnut and Ebony-stained red oak.", "Wood (black walnut and Ebony-stained red oak shown)."]) assert.ok(every.join(" ").includes(t), `${t}: ${every.join(" | ")}`);
});

// QA R2-04: a colour goes with a powder coat only, and a finish fits what it is on, so the customer never reads "red
// Gerarden gold powder coat, satin" or "Steel: raw pine." Core refuses them, naming the part, before any words are made.
test("a drawn design whose colour or finish contradicts itself gets no approval set: refused, naming the part", async () => {
  const plate = { kind: "plate", name: "Wall Plate", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 6, h: 4 };
  for (const [bad, why] of [
    [{ ...plate, finish: "gold-satin", color: "red" }, /^"Wall Plate": a colour goes with the powder-coat finish only; Gerarden gold powder coat, satin is its own colour\./],
    [{ ...plate, finish: "pine-raw" }, /^"Wall Plate": raw pine is a finish for wood, and 1\/4 plate is steel\./],
  ] as const) await assert.rejects(approvalSet(scratch([bad]), { drawn: "x", date: "1/1/2027", cover: png() }), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  const red = runs(await approvalSet(scratch([{ ...plate, finish: "powder-coat", color: "red" }]), { drawn: "x", date: "1/1/2027", cover: png() }), "s.pdf")[0]!.runs.map((r) => r.text);
  assert.ok(red.includes("Steel: red powder coat.") && red.includes("Finish: red powder coat, or another colour?"), red.join(" | "));
});
