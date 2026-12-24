// Dave's render check sheet (HANDOFF 4.5e, Phase 4d): Fusion on the left, Ivaldi CAD
// (Blender) on the right, one Letter landscape page per view. These tests never read
// the Drive or the real renders: they point the tool at small pictures made here.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { JOBS, VIEWS, buildSheet, findRender } from "../tools/compare-renders.mjs";
import { png } from "./png.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const EM_DASH = String.fromCharCode(0x2014);

const made = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `ivaldi-compare-${name}-`)); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const readPdf = (file) => {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_text.py"), file], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout)[0];
};
const noEmDash = (dir) => {
  for (const f of fs.readdirSync(dir).filter((f) => /\.(html|pdf)$/.test(f))) {
    if (f.endsWith(".html")) assert.ok(!fs.readFileSync(path.join(dir, f), "utf8").includes(EM_DASH), `${f} has an em dash`);
    assert.ok(!f.includes(EM_DASH), `file name ${f} has an em dash`);
  }
};

test("the Codey mapping: Angle is iso right, Headboard is back, Footboard is front, Side matches none", () => {
  const c = JOBS.codey;
  assert.deepEqual(Object.keys(c.views).sort(), [...VIEWS].sort());
  assert.equal(c.views["iso-right"].file, "Codey-Airbnb-Bed-v1-1-Angle.png");
  assert.equal(c.views.back.file, "Codey-Airbnb-Bed-v1-2-Headboard.png");
  assert.equal(c.views.front.file, "Codey-Airbnb-Bed-v1-3-Footboard.png");
  assert.equal(c.views["iso-left"], null, "Fusion has no iso left picture of Codey's bed");
  assert.deepEqual(c.unmatched.map((u) => u.file), ["Codey-Airbnb-Bed-v1-4-Side.png"]);
  // The second bed: every view has a Fusion picture, and no picture is used twice.
  const a = JOBS.platform, used = [...Object.values(a.views).map((m) => m.file), ...a.unmatched.map((u) => u.file)];
  assert.deepEqual(Object.keys(a.views).sort(), [...VIEWS].sort());
  assert.equal(new Set(used).size, used.length);
  assert.equal(used.length, 10);
});

test("our render is found by view name, approval first, and never mixed up between views", () => {
  const dir = tmp("find");
  for (const f of ["x - approval - front.png", "x - lit - front.png", "iso-left.png", "x - approval - back.png"]) png(path.join(dir, f));
  assert.equal(path.basename(findRender(dir, "front")), "x - approval - front.png");
  assert.equal(path.basename(findRender(dir, "iso-left")), "iso-left.png");
  assert.equal(findRender(dir, "iso-right"), null);
  assert.equal(findRender(path.join(dir, "nope"), "front"), null);
  // The mattress option's pictures (off by default) are never taken for the house render, even when newer.
  const m = tmp("find-mattress");
  png(path.join(m, "x - approval - back.png"));
  png(path.join(m, "x - approval with mattress - back.png"));
  png(path.join(m, "x - approval with mattress - front.png"));
  assert.equal(path.basename(findRender(m, "back")), "x - approval - back.png");
  assert.equal(findRender(m, "front"), null);
});

test("with no renders yet: a cover and one page per view, Letter landscape, dashed placeholders", async () => {
  const out = tmp("none"), renders = tmp("renders-empty"), fusion = path.join(out, "no-drive");
  const r = await buildSheet("codey", { rendersDir: renders, fusionDir: fusion, out, date: "2026-12-08" });
  assert.equal(r.pages, 1 + VIEWS.length);
  assert.deepEqual(r.views.map((v) => v.ours), [null, null, null, null]);
  const pdf = readPdf(r.pdf);
  assert.equal(pdf.sizes.length, 5);
  for (const [w, h] of pdf.sizes) { assert.ok(Math.abs(w - 792) < 0.5 && Math.abs(h - 612) < 0.5, `page is ${w} x ${h} pt`); }
  const text = pdf.pages.join("\n");
  assert.ok(!text.includes(EM_DASH), "an em dash in the PDF text");
  assert.equal(pdf.pages.slice(1).filter((p) => /Not rendered yet/.test(p)).length, 4);
  for (const p of pdf.pages.slice(1)) { assert.match(p, /Pick:/); assert.match(p, /Fusion/); assert.match(p, /Ivaldi CAD \(Blender\)/); assert.match(p, /Notes:/); }
  assert.match(pdf.pages[0], /Tick Fusion or Ivaldi/);
  assert.match(pdf.pages[0], /2026-12-08/);
  assert.equal(r.pngs.length, 5);
  noEmDash(path.join(out, "codey"));
});

test("every job's sheet fits its pages with no pictures at all (Drive not synced, nothing rendered yet)", async () => {
  // A cloud session has no Drive; the sheet must still print, every row saying
  // what is missing, rather than refuse because the cover ran long.
  for (const job of Object.keys(JOBS)) {
    const out = tmp(`bare-${job}`);
    const r = await buildSheet(job, { rendersDir: path.join(out, "no-renders"), fusionDir: path.join(out, "no-drive"), out, date: "2026-12-08" });
    assert.equal(r.pages, 1 + VIEWS.length, job);
  }
});

test("with renders and Fusion pictures: both pictures on every matched page, none missing", async () => {
  const out = tmp("full"), renders = tmp("renders"), fusion = tmp("fusion");
  for (const v of VIEWS) png(path.join(renders, `Codey Gerarden - Bed Queen 62.5x85 v1 r2 - approval - ${v}.png`), 120, 80);
  for (const m of Object.values(JOBS.codey.views).filter(Boolean)) png(path.join(fusion, m.file), 100, 60, [196, 156, 72]);
  for (const u of JOBS.codey.unmatched) png(path.join(fusion, u.file), 100, 60, [196, 156, 72]);
  const r = await buildSheet("codey", { rendersDir: renders, fusionDir: fusion, out, date: "2026-12-08" });
  assert.equal(r.pages, 5);
  assert.ok(r.views.every((v) => v.ours), "every view found its render");
  assert.deepEqual(r.views.filter((v) => v.fusion).map((v) => v.view), ["front", "iso-right", "back"]);
  const pdf = readPdf(r.pdf);
  assert.equal(pdf.sizes.length, 5);
  for (const [w, h] of pdf.sizes) { assert.ok(Math.abs(w - 792) < 0.5 && Math.abs(h - 612) < 0.5, `page is ${w} x ${h} pt`); }
  const text = pdf.pages.join("\n");
  assert.ok(!/Not rendered yet/.test(pdf.pages.slice(1).join("\n")), "a placeholder although the render exists");
  assert.ok(!/not found/i.test(text));
  assert.match(pdf.pages[1], /No Fusion picture/, "iso left has no Fusion picture of Codey's bed");
  assert.ok(!text.includes(EM_DASH));
  const html = fs.readFileSync(r.html, "utf8");
  assert.equal((html.match(/<div class="box ours"><img/g) ?? []).length, 4);
  assert.equal((html.match(/<div class="box fusion"><img/g) ?? []).length, 3);
  noEmDash(path.join(out, "codey"));
});

test("an unknown job is refused by name", () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, "tools/compare-renders.mjs"), "nobody"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /No job "nobody"; there is: codey, platform, slab/);
});

test("the third bed's mapping: v4 Angle Right is iso right, v4 Angle Left is iso left, v3 foot_end is back, the other v4 pictures match none, and nothing from the reference folder", () => {
  const j = JOBS.slab;
  assert.deepEqual(Object.keys(j.views).sort(), [...VIEWS].sort());
  assert.equal(j.views["iso-right"].file, "clientZ v4/Client-Z-v4-1-Bed-Angle-Right.png");
  assert.equal(j.views["iso-left"].file, "clientZ v4/Client-Z-v4-2-Bed-Angle-Left.png");
  assert.equal(j.views.back.file, "clientZ v3/client-z-v3-foot_end.png");
  assert.equal(j.views.front, null, "Fusion has no picture of that bed from the head end");
  assert.deepEqual(j.unmatched.map((u) => u.file), [3, 4, 5, 6, 7, 8, 9].map((n) => `clientZ v4/Client-Z-v4-${n}-${{ 3: "Foot-End-Low", 4: "Right-Side", 5: "Dog-Step-Open", 6: "Dog-Step-Open-Top", 7: "Dog-Step-Open-Bed", 8: "Dog-Step-Half-Open", 9: "Dog-Step-Backer-Close" }[n]}.png`));
  // The reference folder holds a customer's contact details: never read, never shown.
  const files = [...Object.values(j.views).filter(Boolean).map((m) => m.file), ...j.unmatched.map((u) => u.file)];
  assert.ok(files.every((f) => !/reference/i.test(f)), "a file from the reference folder");
  assert.equal(j.rendersDir, "out/renders/client-z-v4");
  assert.match(j.note, /Fusion's own model/);
  assert.match(j.note, /no mattress/i);
});

test("the check sheet carries its own fonts, so every computer prints the same sheet: Barlow and Saira Extra Condensed as TrueType, none drawn as pictures", async () => {
  // A font the browser picks from the computer differs between Dave's PC and a
  // cloud session, and one it embeds as pictures (Type 3) loses the sheet's text.
  const out = tmp("fonts"), renders = tmp("renders-fonts"), fusion = tmp("fusion-fonts");
  const j = JOBS.platform;
  for (const m of [...Object.values(j.views).filter(Boolean), ...j.unmatched]) {
    fs.mkdirSync(path.dirname(path.join(fusion, m.file)), { recursive: true });
    png(path.join(fusion, m.file), 100, 60, [94, 64, 41]);
  }
  for (const v of VIEWS) png(path.join(renders, `X - approval - ${v}.png`), 120, 80);
  const r = await buildSheet("platform", { rendersDir: renders, fusionDir: fusion, out, date: "2026-12-08" });
  const read = readPdf(r.pdf), fonts = read.fonts;
  const names = [...new Set(fonts.map((f) => f.name.replace(/^\/?[A-Z]{6}\+/, "")))];
  assert.ok(names.some((n) => /^Barlow/.test(n)), `no Barlow in ${names.join(", ")}`);
  assert.ok(names.some((n) => /^SairaExtraCondensed/.test(n)), `no Saira Extra Condensed in ${names.join(", ")}`);
  assert.deepEqual(names.filter((n) => !/^(Barlow|SairaExtraCondensed)/.test(n)), [], "a font this computer chose");
  assert.deepEqual(fonts.filter((f) => f.subtype === "/Type3").map((f) => f.name), [], "a font drawn as pictures, whose text cannot be read back");
  // fi and fl are letters, not joined glyphs: a search for "fixed" finds the word.
  const text = read.pages.join("\n");
  assert.deepEqual([...text].filter((c) => c >= "\uFB00" && c <= "\uFB06"), [], "joined fi or fl letters in the sheet's text");
  assert.match(text, /fixed box/);
});

test("the cover lists what we did not build: one bed's construction differences, another's model and mattress", async () => {
  const a = JOBS.platform.differences.join("\n");
  assert.match(a, /2 ?x ?5 ?x ?1\/4 rail plates/);
  assert.match(a, /7 ga bed plates/);
  assert.match(a, /three legs under the spine/i);
  assert.match(a, /35\.75 x 20\.75/); assert.match(a, /35\.75 x 8\.75/); assert.match(a, /OD - 5\/8/);
  assert.match(a, /Jacobean Oak/); assert.match(a, /look only/);
  assert.equal(JOBS.platform.rendersDir, "out/renders/client-g-king-v2");
  for (const job of ["platform", "slab"]) {
    const out = tmp(`cover-${job}`), renders = tmp(`renders-${job}`), fusion = tmp(`fusion-${job}`);
    const j = JOBS[job];
    for (const m of [...Object.values(j.views).filter(Boolean), ...j.unmatched]) {
      fs.mkdirSync(path.dirname(path.join(fusion, m.file)), { recursive: true });
      png(path.join(fusion, m.file), 100, 60, [94, 64, 41]);
    }
    for (const v of VIEWS) png(path.join(renders, `X - approval - ${v}.png`), 120, 80);
    const r = await buildSheet(job, { rendersDir: renders, fusionDir: fusion, out, date: "2026-12-08" });
    const pdf = readPdf(r.pdf);
    const cover = pdf.pages[0].replace(/\s+/g, " ");
    for (const d of j.differences ?? []) assert.ok(cover.includes(d.replace(/\s+/g, " ").slice(0, 40)), `cover is missing: ${d}`);
    assert.ok(cover.includes(j.note.slice(0, 40)), "cover note");
    assert.ok(!/not found/i.test(pdf.pages.join("\n")), "every picture found");
    const html = fs.readFileSync(r.html, "utf8");
    assert.ok(!/reference/i.test(html.replace(/class="[^"]*"/g, "")), "nothing from a reference folder");
    noEmDash(path.join(out, job));
  }
});
