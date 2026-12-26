// Makes the shop sets of the Windows job once more, here, and compares every file with what the installed program made there:
//   node packages/desktop/shop-set.mjs <the folder the job handed over>
// The designs come from this same commit; only the day they were saved, which the papers carry, is read from that folder.
// smoke-update.mjs runs the installed program in UTC, so the day is the same one here, whatever the hour and the time zone.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { designs } from "../server/src/server.ts";
import { readPng } from "../render/src/png.ts";
import { DRAWN, FILES, OWN, SUPPLIED } from "./shop-designs.mjs";

/** The files in a zip by name, unpacked. Throws on one that does not open, or could give two people two different files. */
export function unzip(zip) {
  const end = zip.lastIndexOf("PK\x05\x06", undefined, "latin1"), files = {};
  if (end < 0) throw new Error("no zip");
  for (let i = zip.readUInt16LE(end + 10), at = zip.readUInt32LE(end + 16); i > 0; i--) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("the zip's list of files is broken");
    const [name, extra, comment] = [28, 30, 32].map((o) => zip.readUInt16LE(at + o)), from = zip.readUInt32LE(at + 42);
    const start = from + 30 + zip.readUInt16LE(from + 26) + zip.readUInt16LE(from + 28), body = zip.subarray(start, start + zip.readUInt32LE(at + 20));
    const data = zip.readUInt16LE(at + 10) ? zlib.inflateRawSync(body) : body;
    if (zlib.crc32(data) !== zip.readUInt32LE(at + 16)) throw new Error("a file in the zip is broken");
    const file = zip.toString("utf8", at + 46, at + 46 + name);
    if (Object.hasOwn(files, file)) throw new Error(`"${file}" is in the zip twice`);
    if (!data.length) throw new Error(`"${file}" in the zip is empty`);
    files[file] = data;
    at += 46 + name + extra + comment;
  }
  return files;
}

/**
 * A PDF as a reader opens it: by its own list of where every object is. Every object's words with its stream unpacked, as
 * two versions of Node may pack the same bytes in two ways; the dots of its pictures apart, by the number of their object; the size of every sheet.
 */
export function readPdf(pdf) {
  const text = pdf.toString("latin1"), list = text.slice(Number(text.match(/startxref\s+(\d+)\s+%%EOF\s*$/)?.[1] ?? NaN));
  const [, count, rows, trailer] = list.match(/^xref\n0 (\d+)\n((?:\d{10} \d{5} [nf] \n)+)trailer\n([^]*?)startxref/) ?? [], at = rows?.match(/^\d+/gm).map(Number);
  if (at?.length !== Number(count)) throw new Error("the PDF has no whole list of its objects");
  // The number of a PDF is made from all its bytes, also from how its pictures are packed (packages/shop/src/paper.ts).
  const objects = { trailer: trailer.replace(/\/ID \[.*?\]/, "") }, pictures = {}, sheets = [];
  for (let n = 1; n < at.length; n++) {
    const body = text.indexOf("\nstream\n", at[n]), over = text.indexOf("\nendobj", at[n]), packed = body >= 0 && body < over;
    if (!text.startsWith(`${n} 0 obj\n`, at[n])) throw new Error(`object ${n} of the PDF is not where its list says`);
    const words = text.slice(at[n], packed ? body : over), size = Number(words.match(/\/Length (\d+)/)?.[1]), raw = packed && pdf.subarray(body + 8, body + 8 + size);
    if (packed && !text.startsWith("\nendstream", body + 8 + size)) throw new Error(`object ${n} of the PDF is not as long as it says`);
    const picture = /\/Subtype \/Image/.test(words);
    if (picture) pictures[n] = readPng(asPng(words, raw));
    objects[n] = words.replace(/\/Length \d+/, "") + (packed && !picture ? (/\/FlateDecode/.test(words) ? zlib.inflateSync(raw) : raw).toString("latin1") : "");
    if (/\/Type \/Page\n/.test(words)) sheets.push(words.match(/\/MediaBox \[(.*?)\]/)[1]);
  }
  return { objects, pictures, sheets };
}
/** The picture in a PDF as the PNG it was made from: 8 bits each of red, green and blue, which is what a browser hands over. */
function asPng(words, data) {
  const part = (type, bytes) => { const size = Buffer.alloc(4); size.writeUInt32BE(bytes.length); return Buffer.concat([size, Buffer.from(type), bytes, Buffer.alloc(4)]); };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(Number(words.match(/\/Width (\d+)/)[1]), 0);
  head.writeUInt32BE(Number(words.match(/\/Height (\d+)/)[1]), 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", head), part("IDAT", data), part("IEND", Buffer.alloc(0))]);
}

/** How far two pictures of one size are apart, in steps of 255: on average, at the worst dot, and the share of the dots more than 8 off. */
export function apart(a, b) {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`the pictures are ${a.width} x ${a.height} and ${b.width} x ${b.height}`);
  let sum = 0, most = 0, off = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const [r, g, bl] = [0, 1, 2].map((c) => Math.abs(a.data[i + c] - b.data[i + c])), worst = Math.max(r, g, bl);
    sum += r + g + bl;
    most = Math.max(most, worst);
    if (worst > 8) off++;
  }
  return { average: sum / a.data.length, most, off: off / (a.data.length / 3) };
}

/**
 * What a STEP file holds, whatever its entries are numbered: Open CASCADE writes the colours of two solids in either order.
 * Each entry is its own words and the mark of every entry it points at, so a colour on the wrong part is another entry.
 */
function readStep(text) {
  if (!/\nENDSEC;\s+END-ISO-10303-21;\s*$/.test(text)) throw new Error("it has lost its end");
  const [header, data] = text.split("\nDATA;"), entries = new Map(), marks = new Map();
  // Words in quotes are kept as they are; elsewhere a space or a new line means nothing.
  for (const [, n, words] of data.matchAll(/#(\d+)\s*=((?:'[^']*'|[^';])*);/g)) {
    if (entries.has(n)) throw new Error(`#${n} is there twice`);
    entries.set(n, words.replace(/('[^']*')|\s+/g, (_, quoted) => quoted?.replace(/\r?\n/g, "") ?? ""));
  }
  const mark = (n, from) => {
    if (!entries.has(n)) throw new Error(`#${from} points at #${n}, which is not there`);
    if (!marks.has(n)) marks.set(n, createHash("sha256").update(entries.get(n).replace(/('[^']*')|#(\d+)/g, (_, quoted, to) => quoted ?? `#${mark(to, n)}`)).digest("hex").slice(0, 16));
    return marks.get(n);
  };
  return { header: header.replace(/^(FILE_NAME\('[^']*',)'[^']*'/m, "$1"), "what it holds": [...entries].map(([n, words]) => `${words.replace(/('[^']*')|#\d+/g, (_, quoted) => quoted ?? "#")} ${mark(n)}`).sort().join("\n") };
}

/** What of a file has to be the same: all of it, but for the time a STEP file and a zip say they were made. */
function same(name, bytes) {
  if (name.endsWith(".zip")) return Object.fromEntries(Object.entries(unzip(bytes)).map(([file, data]) => [file, data.toString("latin1")]));
  return name.endsWith(".step") ? readStep(bytes.toString("latin1")) : { "": bytes.toString("latin1") };
}
const files = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(folder, path.join(f.parentPath, f.name)).replaceAll(path.sep, "/")).sort();

/**
 * How far the cover picture may be from the one made here, in steps of 255: Edge draws it there, and Playwright's Chromium here.
 * Measured on GitHub's machines (run 51845115564) and on one computer: 0.021 on average, and no dot more than 1. A hole or a part that is missing is far more in its own dots.
 */
export const COVER = { average: 0.1, most: 8 };

/** Every way in which the shop set in folder `made` is not the one in `here`, or does not hold the files `must`, in words, and what was looked at. */
export function compare(made, here, must) {
  const wrong = [], seen = [], a = files(made), b = files(here);
  for (const file of new Set([...must, ...a, ...b])) {
    if (!a.includes(file) || !b.includes(file)) { wrong.push(`${file}: ${a.includes(file) ? "only in the installed program's set" : b.includes(file) ? "only in the set made here" : "in neither set"}`); continue; }
    try {
      const two = [made, here].map((folder) => fs.readFileSync(path.join(folder, file)));
      if (two.some((bytes) => !bytes.length)) { wrong.push(`${file}: is empty`); continue; }
      const pdf = file.endsWith(".pdf") && two.map(readPdf), [x, y] = pdf ? pdf.map((p) => p.objects) : two.map((bytes) => same(file, bytes));
      for (const part of new Set([...Object.keys(x), ...Object.keys(y)])) if (x[part] !== y[part]) {
        const [m, h] = [x, y].map((all) => (all[part] ?? "nothing").split("\n")), line = m.findIndex((l, i) => l !== h[i]);
        wrong.push(`${file}${part && `, ${part}`}, line ${line + 1}: ${JSON.stringify((m[line] ?? "").slice(0, 200))}, and here ${JSON.stringify((h[line] ?? "").slice(0, 200))}`);
      }
      // The zip is what goes to the laser: every file the set must hold in its folder is in it.
      if (file.endsWith(".zip")) for (const other of must) if (other !== file && path.posix.dirname(other) === path.posix.dirname(file) && !Object.hasOwn(x, path.posix.basename(other))) wrong.push(`${file}: ${path.posix.basename(other)} is not in it`);
      if (!pdf) { seen.push(file); continue; }
      if (pdf[0].sheets.join() !== pdf[1].sheets.join()) wrong.push(`${file}: sheets of ${pdf[0].sheets.join(", ")}, and here of ${pdf[1].sheets.join(", ")}`);
      seen.push(`${file}: ${pdf[0].sheets.length} sheets of ${[...new Set(pdf[0].sheets)].join(" and ")} points`);
      for (const n of new Set(pdf.flatMap((p) => Object.keys(p.pictures)))) {
        const off = apart(pdf[0].pictures[n], pdf[1].pictures[n]), said = `average ${off.average.toFixed(3)}, most ${off.most} of 255, ${(off.off * 100).toFixed(3)}% of its dots more than 8 off`;
        seen.push(`  its picture: ${said}`);
        // The cover alone is drawn by a browser; every other picture is the same to the dot.
        const room = file.startsWith("Drawings/") ? COVER : { average: 0, most: 0 };
        if (off.average > room.average || off.most > room.most) wrong.push(`${file}: its picture is not the same: ${said}`);
      }
    } catch (e) { wrong.push(`${file}: does not open: ${e.message}`); }
  }
  if (!a.length) wrong.push("the installed program's set is empty");
  return { wrong, seen };
}

/** The day on the papers of a design saved then, in UTC. The comparison runs right after the job, so more than a day off is another job's. */
export function dayOf(at, now = new Date()) {
  const [saved, today] = [new Date(at), now].map((d) => d.toLocaleDateString("en-US", { timeZone: "UTC" }));
  if (Math.abs(Date.parse(`${saved} UTC`) - Date.parse(`${today} UTC`)) > 86400000) throw new Error(`The papers were saved on ${saved}, and today is ${today}`);
  return saved;
}

if (process.argv[1] === import.meta.filename) {
  const ROOT = path.resolve(import.meta.dirname, "../.."), handed = path.resolve(process.argv[2]), work = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shop-set-"));
  const bed = { ...designs().find((d) => d.name === SUPPLIED.from).design, ...SUPPLIED.as };
  const all = files(handed);
  let bad = 0;
  for (const design of [bed, ...OWN, ...DRAWN]) {
    const { customer, item, version } = design, name = `${customer} - ${item} ${version}`;
    // Its set is the folder with this design in its Exports, and the day is the one its job record has.
    const runs = all.filter((f) => f.endsWith(`/Exports/${name}.design.json`)), saved = all.filter((f) => f.endsWith(".jsonl")).flatMap((f) => fs.readFileSync(path.join(handed, f), "utf8").trim().split("\n").map((l) => JSON.parse(l)))
      .find((e) => e.kind === "design" && e.item === item && e.version === version);
    if (runs.length !== 1 || !saved) throw new Error(`${name}: ${runs.length} shop sets, and ${saved ? "a" : "no"} job record of it, were handed over`);
    const file = path.join(work, `${item}.json`), out = path.join(work, item);
    fs.writeFileSync(file, JSON.stringify(design));
    execFileSync(process.execPath, [path.join(ROOT, "tools/shop-files.ts"), file, "--drawn", "Installer test", "--date", dayOf(saved.at), "--out", out], { env: { ...process.env, IVALDI_DATA: path.join(work, "data"), IVALDI_BACKUP: "off" }, stdio: ["ignore", "ignore", "inherit"] });
    const { wrong, seen } = compare(path.join(handed, runs[0], "../.."), path.join(out, fs.readdirSync(out)[0]), FILES[item]);
    console.log(`${name}: ${seen.filter((s) => !s.startsWith(" ")).length} files looked at\n  ${seen.join("\n  ")}`);
    for (const w of wrong) console.log(`NOT THE SAME: ${w}`);
    bad += wrong.length;
  }
  fs.rmSync(work, { recursive: true, force: true });
  console.log(bad ? `${bad} differences` : "Every shop file the installed program made is the one made here.");
  process.exitCode = bad ? 1 : 0;
}
