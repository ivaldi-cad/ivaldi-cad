// Dave's render sign-off sheet (PROOF.md proof 3, tools/render-signoff.mjs) prints in the house fonts from the repo, as
// the check sheet does: the same sheet on every computer, its text readable back from the PDF. It asked for
// Bahnschrift, a Windows font, so anywhere else it came out in whatever font the computer had.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { png } from "./png.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-signoff-"));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("the sign-off sheet carries its own fonts: Barlow and Saira Extra Condensed, none chosen by this computer, none drawn as pictures, fi and fl as letters", () => {
  const renders = path.join(dir, "renders");
  fs.mkdirSync(renders);
  for (const v of ["front", "iso-left", "iso-right", "back"]) png(path.join(renders, `Test - Bed King - approval - ${v}.png`));
  for (const p of ["lit", "staged"]) png(path.join(renders, `Test - Bed King - ${p} - iso-right.png`));
  const pdf = path.join(dir, "signoff.pdf");
  const r = spawnSync(process.execPath, [path.join(ROOT, "tools/render-signoff.mjs"), renders, "Test bed", pdf, path.join(dir, "pages")], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const read = spawnSync("python", [path.join(ROOT, "tools/pdf_text.py"), pdf], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(read.status, 0, read.stderr);
  const sheet = JSON.parse(read.stdout)[0];
  const names = [...new Set(sheet.fonts.map((f) => f.name.replace(/^\/?[A-Z]{6}\+/, "")))];
  assert.ok(names.some((n) => /^Barlow/.test(n)), `no Barlow in ${names.join(", ")}`);
  assert.ok(names.some((n) => /^SairaExtraCondensed/.test(n)), `no Saira Extra Condensed in ${names.join(", ")}`);
  assert.deepEqual(names.filter((n) => !/^(Barlow|SairaExtraCondensed)/.test(n)), [], "a font this computer chose");
  assert.deepEqual(sheet.fonts.filter((f) => f.subtype === "/Type3").map((f) => f.name), [], "a font drawn as pictures, whose text cannot be read back");
  const text = sheet.pages.join("\n");
  assert.match(text, /the approval renders/);
  assert.match(text, /Sign-off/);
  assert.deepEqual([...text].filter((c) => c >= "ﬀ" && c <= "ﬆ"), [], "joined fi or fl letters in the sheet's text");
});
