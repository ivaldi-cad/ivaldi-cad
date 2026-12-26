// The comparison of the installed program's shop files with the ones made on Linux (step 4.8): it finds nothing in the same
// set made at another time, and every kind of difference by the name of its file. The sets themselves are GitHub's.
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { buildDesign, intentOf } from "@gerarden-cad/core";
import { failed, runChecks } from "@gerarden-cad/geom";
import { PaperDocument, zip } from "@gerarden-cad/shop";
import { DRAWN, FILES, OWN, SUPPLIED } from "../packages/desktop/shop-designs.mjs";
import { apart, compare, dayOf, readPdf } from "../packages/desktop/shop-set.mjs";
import { designs } from "../packages/server/src/server.ts";

/** A picture of one colour, as a browser hands it over, with some of its dots in another. */
function png(grey, spots = 0, w = 40, h = 25, level = 9, spot = grey ^ 0x80) {
  const part = (type, bytes) => { const b = Buffer.alloc(12 + bytes.length); b.writeUInt32BE(bytes.length); b.write(type, 4); bytes.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + bytes.length)), 8 + bytes.length); return b; };
  const head = Buffer.alloc(13), rows = Buffer.alloc(h * (1 + 3 * w), grey);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  for (let y = 0; y < h; y++) rows[y * (1 + 3 * w)] = 0;
  for (let i = 0; i < spots; i++) rows[1 + 3 * i] = spot;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", head), part("IDAT", zlib.deflateSync(rows, { level })), part("IEND", Buffer.alloc(0))]);
}
async function pdf({ words = "TOP PLATE", size = [1224, 792], sheets = 2, picture = png(200), compress = true } = {}) {
  const doc = new PaperDocument({ size, date: "12/25/2026", compress }), parts = [];
  doc.on("data", (d) => parts.push(d));
  const done = new Promise((ok) => doc.on("end", ok));
  doc.image(picture, 0, 0).text(words, 50, 400);
  for (let i = 1; i < sheets; i++) doc.addPage();
  doc.end();
  await done;
  return Buffer.concat(parts);
}
const step = (time, rows = STEP) => `ISO-10303-21;\nHEADER;\nFILE_NAME('Shape','${time}',('Author'),('a'));\nENDSEC;\nDATA;\n${rows.join("\n")}\nENDSEC;\nEND-ISO-10303-21;\n`;
// Two parts, each in its own colour. A name may hold what elsewhere ends an entry or points at another.
const STEP = ["#1 = PART('Leg; #2');", "#2 = PART('Top');", "#3 = COLOUR(0.5);", "#4 = COLOUR(1.);", "#5 = STYLED(#1,\n  #3);", "#6 = STYLED(#2,#4);"];
const laser = (text, when, more = []) => zip([{ name: "Top plate.dxf", data: Buffer.from(text) }, ...more], new Date(when));
const MUST = ["Laser/All.zip", "Laser/Top plate.dxf", "Buy list.csv"];
const set = async (when, more = {}) => ({
  "Drawings/Set.pdf": await pdf(), "Saw Cut List.pdf": await pdf({ sheets: 1 }), "Exports/Block.step": step(when), "Laser/All.zip": laser("LINE\r\n", when), "Laser/Top plate.dxf": "LINE\r\n", "Buy list.csv": "Bolt,4\r\n", ...more,
});

test("the same set made at another time is the same; every other difference is named with its file", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-same-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let n = 0;
  const put = (all) => { const dir = path.join(root, String(++n)); for (const [f, data] of Object.entries(all)) if (data !== undefined) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), data); } return dir; };
  const here = put(await set("2026-12-25T14:00:00")), wrong = async (more) => compare(put(await set("2026-12-26T09:30:00", more)), here, MUST).wrong;
  const { wrong: none, seen } = compare(put(await set("2026-12-26T09:30:00")), here, MUST);
  assert.deepEqual(none, []);
  assert.equal(seen.filter((s) => !s.startsWith(" ")).length, 6);
  assert.ok(seen.includes("Drawings/Set.pdf: 2 sheets of 0 0 1224 792 points"), seen.join("\n"));
  // The same words packed another way are the same sheet, and the same dots packed another way the same picture.
  assert.deepEqual(await wrong({ "Drawings/Set.pdf": await pdf({ picture: png(200, 0, 40, 25, 1) }) }), []);

  // Open CASCADE writes the colours in either order, and wraps its lines by the length of the numbers.
  assert.deepEqual(await wrong({ "Exports/Block.step": step("2026-12-26T09:30:00", ["#1 = PART('Leg; #2');", "#2 = PART('Top');", "#13 = COLOUR(1.);", "#4 = COLOUR(0.5);", "#5 = STYLED(#2,#13);", "#6 = STYLED(#1,#4)\n  ;"]) }), []);

  const whole = await pdf(), text = whole.toString("latin1");
  // A zip whose list has another sum for its file than the file has, and nothing else wrong.
  const sum = laser("LINE\r\n", "2026-12-26T09:30:00");
  sum[sum.indexOf("PK\x01\x02", 0, "latin1") + 16] ^= 1;
  for (const [file, data, words] of [
    ["Buy list.csv", undefined, /^Buy list\.csv: only in the set made here$/],
    ["Extra.csv", "a", /^Extra\.csv: only in the installed program's set$/],
    ["Buy list.csv", "Bolt,5\r\n", /^Buy list\.csv, line 1: "Bolt,5\\r", and here "Bolt,4\\r"$/],
    ["Laser/Top plate.dxf", "LINE\n", /^Laser\/Top plate\.dxf, line 1/],
    ["Exports/Block.step", step("2026-12-26T09:30:00", STEP.with(3, "#4 = COLOUR(0.9);")), /^Exports\/Block\.step, what it holds, line \d+: "COLOUR\(0\.9\)/],
    ["Exports/Block.step", step("2026-12-26T09:30:00", STEP.with(5, "#6 = STYLED(#2,#3);")), /^Exports\/Block\.step, what it holds, line \d+: "STYLED/],
    ["Exports/Block.step", step("2026-12-26T09:30:00", STEP.slice(0, 5)), /^Exports\/Block\.step, what it holds, line \d+: /],
    ["Exports/Block.step", step("2026-12-26T09:30:00", STEP.toSpliced(1, 1)), /^Exports\/Block\.step: does not open: #6 points at #2, which is not there$/],
    ["Exports/Block.step", step("2026-12-26T09:30:00").replace("'Author'", "'Other'"), /^Exports\/Block\.step, header, line \d+: /],
    ["Laser/All.zip", laser("ARC\r\n", "2026-12-26T09:30:00"), /^Laser\/All\.zip, Top plate\.dxf, line 1: "ARC/],
    ["Laser/All.zip", laser("LINE\r\n", "2026-12-26T09:30:00").subarray(0, -8), /^Laser\/All\.zip: does not open: /],
    ["Laser/All.zip", sum, /^Laser\/All\.zip: does not open: a file in the zip is broken$/],
    // Whoever unpacks it may get the first, and only the last was looked at.
    ["Laser/All.zip", zip([{ name: "Top plate.dxf", data: Buffer.from("ARC\r\n") }, { name: "Top plate.dxf", data: Buffer.from("LINE\r\n") }], new Date("2026-12-26T09:30:00")), /^Laser\/All\.zip: does not open: "Top plate\.dxf" is in the zip twice$/],
    ["Exports/Block.step", step("2026-12-26T09:30:00", ["#1 = PART('Other');", ...STEP]), /^Exports\/Block\.step: does not open: #1 is there twice$/],
    ["Exports/Block.step", step("2026-12-26T09:30:00").replace("END-ISO-10303-21;\n", ""), /^Exports\/Block\.step: does not open: it has lost its end$/],
    ["Exports/Block.step", step("2026-12-26T09:30:00").replace("ENDSEC;\nEND-ISO", "END-ISO"), /^Exports\/Block\.step: does not open: it has lost its end$/],
    // Its dots are the same, and a reader shows them in other colours.
    ["Drawings/Set.pdf", Buffer.from(text.replace("/ColorSpace /DeviceRGB", "/ColorSpace /DeviceLab"), "latin1"), /^Drawings\/Set\.pdf, \d+, line \d+: "\/ColorSpace \/DeviceLab/],
    ["Drawings/Set.pdf", await pdf({ words: "TOP PLATF" }), /^Drawings\/Set\.pdf, \d+, line \d+: /],
    ["Drawings/Set.pdf", await pdf({ size: [792, 1224] }), /^Drawings\/Set\.pdf: sheets of 0 0 792 1224, 0 0 792 1224, and here of 0 0 1224 792/],
    ["Drawings/Set.pdf", await pdf({ sheets: 3 }), /^Drawings\/Set\.pdf: sheets of/],
    ["Drawings/Set.pdf", whole.subarray(0, -40), /^Drawings\/Set\.pdf: does not open: the PDF has no whole list/],
    ["Drawings/Set.pdf", Buffer.concat([Buffer.from("x"), whole]), /^Drawings\/Set\.pdf: does not open: /],
    ["Drawings/Set.pdf", await pdf({ picture: png(200, 0, 41) }), /^Drawings\/Set\.pdf: does not open: the pictures are 41 x 25 and 40 x 25$/],
    ["Drawings/Set.pdf", await pdf({ picture: png(100) }), /^Drawings\/Set\.pdf: its picture is not the same: average 100\.000, most 100 of 255, 100\.000% /],
    ["Drawings/Set.pdf", await pdf({ picture: png(200, 1) }), /^Drawings\/Set\.pdf: its picture is not the same: average 0\.043, most 128 of 255, 0\.100% /],
    // Every dot one step off is no dot far off, and still not the same picture.
    ["Drawings/Set.pdf", await pdf({ picture: png(201) }), /^Drawings\/Set\.pdf: its picture is not the same: average 1\.000, most 1 of 255, 0\.000% /],
    // Only the cover is drawn by a browser: what is near enough there is wrong in any other picture.
    ["Saw Cut List.pdf", await pdf({ sheets: 1, picture: png(200, 40, 40, 25, 9, 201) }), /^Saw Cut List\.pdf: its picture is not the same: average 0\.013, most 1 of 255, 0\.000% /],
    ["Saw Cut List.pdf", await pdf({ sheets: 1, picture: png(201) }), /^Saw Cut List\.pdf: its picture is not the same: average 1\.000, most 1 of 255, 0\.000% /],
  ]) {
    const all = await wrong({ [file]: data });
    assert.ok(all.some((w) => words.test(w)) && all.every((w) => w.startsWith(file)), `${words}: ${all.join("\n")}`);
  }
  assert.deepEqual(await wrong({ "Drawings/Set.pdf": await pdf({ picture: png(200, 40, 40, 25, 9, 201) }) }), []);
  // What is wrong on both sides is no difference, and still wrong.
  const time = "2026-12-26T09:30:00";
  for (const [more, words] of [
    [{ "Buy list.csv": undefined }, "Buy list.csv: in neither set"],
    [{ "Buy list.csv": "" }, "Buy list.csv: is empty"],
    [{ "Laser/All.zip": zip([], new Date(time)) }, "Laser/All.zip: Top plate.dxf is not in it"],
    [{ "Laser/All.zip": laser("", time) }, 'Laser/All.zip: does not open: "Top plate.dxf" in the zip is empty'],
    [{ "Laser/Second.dxf": "ARC\r\n" }, "Laser/All.zip: Second.dxf is not in it"],
  ]) {
    const both = put(await set(time, more));
    assert.deepEqual(compare(both, both, [...MUST, ...("Laser/Second.dxf" in more ? ["Laser/Second.dxf"] : [])]).wrong, [words]);
  }
  fs.mkdirSync(path.join(root, "empty"));
  assert.ok(compare(path.join(root, "empty"), path.join(root, "empty"), []).wrong.length, "nothing made is no match");
});

test("how far two pictures are apart is counted by the dot", async () => {
  const [a, b] = await Promise.all([png(200), png(200, 10)].map(async (picture) => Object.values(readPdf(await pdf({ picture })).pictures)[0]));
  assert.deepEqual(apart(a, a), { average: 0, most: 0, off: 0 });
  assert.deepEqual(apart(a, b), { average: 128 * 10 / 3000, most: 128, off: 0.01 });
});

test("the designs of the Windows job hold plates, holes, boards, wood, a solid and bends, and pass every house rule", () => {
  const supplied = designs().find((d) => d.name === SUPPLIED.from);
  const parts = buildDesign(supplied.design).parts, has = (shape) => parts.filter((p) => p.shape === shape).length;
  assert.ok(has("sheet") && has("linear") && has("panel") && parts.some((p) => p.holes?.length), "the one that comes with Ivaldi");
  const steps = OWN.flatMap((d) => d.drawn);
  assert.ok(["extrude", "hole", "plate", "flange"].every((kind) => steps.some((s) => s.kind === kind)));
  for (const d of [supplied.design, ...OWN, ...DRAWN]) {
    const b = buildDesign(d);
    assert.deepEqual(failed(runChecks(b.parts, intentOf(b.design))), [], d.item);
  }
});

test("the day on the papers is worked out in UTC, and one more than a day off today is no day of this job", () => {
  assert.equal(dayOf("2026-12-25T23:59:00.000Z", new Date("2026-12-26T00:05:00Z")), "12/25/2026");
  assert.equal(dayOf("2026-12-26T00:01:00.000Z", new Date("2026-12-25T23:59:00Z")), "12/26/2026");
  assert.throws(() => dayOf("2026-12-24T23:59:00.000Z", new Date("2026-12-26T00:05:00Z")), /^Error: The papers were saved on 12\/24\/2026, and today is 12\/26\/2026$/);
});

test("the command makes every set here, says what is not the same and ends badly", { timeout: 180000 }, (t) => {
  // What was handed over has the design of every set and nothing else.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-handed-")), all = [SUPPLIED.as, ...OWN, ...DRAWN];
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  all.forEach(({ customer, item, version }, i) => {
    fs.mkdirSync(path.join(root, `Run ${i}/Exports`), { recursive: true });
    fs.writeFileSync(path.join(root, `Run ${i}/Exports/${customer} - ${item} ${version}.design.json`), "{}");
    fs.appendFileSync(path.join(root, "job.jsonl"), JSON.stringify({ kind: "design", item, version, at: new Date().toISOString() }) + "\n");
  });
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.resolve(import.meta.dirname, "../packages/desktop/shop-set.mjs"), root], { encoding: "utf8", env: { ...process.env, TZ: "Asia/Tokyo" } });
  const wrong = stdout.split("\n").filter((line) => line.startsWith("NOT THE SAME: "));
  // Each file the list names is really made here, so the lists hold what a set holds.
  for (const { item } of all) for (const file of FILES[item]) assert.ok(wrong.some((line) => line.startsWith(`NOT THE SAME: ${file}${file.endsWith(".design.json") ? ", line 1" : ": only in the set made here"}`)), `${file}\n${stdout}${stderr}`);
  assert.equal(wrong.length, all.flatMap(({ item }) => FILES[item]).length, stdout);
  assert.match(stdout, new RegExp(`^${wrong.length} differences$`, "m"));
  assert.equal(status, 1);
});
