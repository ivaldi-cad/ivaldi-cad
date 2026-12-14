// The house fonts (tools/fonts.mjs): a printed sheet is built only once every
// house face has loaded from the repo. A computer that has Barlow installed
// would otherwise hide a broken or missing @font-face, and the sheet would
// differ between Dave's PC and a cloud session again.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { houseFontFaces, loadHouseFonts } from "../tools/fonts.mjs";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-fonts-")); made.push(d); return d; };

/** Opens a page whose styles are css, from a file as the sheets are, and runs check on it. */
async function withPage(css, check) {
  const dir = tmp(), file = path.join(dir, "page.html");
  fs.writeFileSync(file, `<!doctype html><style>${css}</style><p style="font-family:Barlow">Fixed file</p>`);
  const b = await chromium.launch();
  try {
    const pg = await b.newPage();
    await pg.goto(pathToFileURL(file).href);
    return await check(pg);
  } finally {
    await b.close();
  }
}

test("every house face loads from tools/fonts", async () => {
  const loaded = await withPage(houseFontFaces(), (pg) => loadHouseFonts(pg));
  assert.deepEqual(loaded, ["Barlow 400", "Barlow 600", "Barlow 700", "Saira Extra Condensed 700", "Saira Extra Condensed 800"]);
});

test("a page whose house fonts did not load is refused, naming the faces", async () => {
  const empty = tmp();
  await withPage(houseFontFaces(empty), (pg) => assert.rejects(loadHouseFonts(pg), /^Error: The house fonts did not load from tools\/fonts: Barlow 400, Barlow 600, Barlow 700, Saira Extra Condensed 700, Saira Extra Condensed 800$/));
});

test("a page with no house fonts at all is refused, whatever this computer has installed", async () => {
  await withPage("", (pg) => assert.rejects(loadHouseFonts(pg), /The house fonts did not load from tools\/fonts: Barlow 400,/));
});
