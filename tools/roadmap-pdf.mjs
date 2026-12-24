// Turns the December picture (docs/history/roadmap-picture-2026-12-24.html) into Dave's printable roadmap: six Letter landscape pages, white
// paper, colours kept. Also writes one PNG per page and refuses if anything runs off a page.
// Usage: node tools/roadmap-pdf.mjs docs/history/roadmap-picture-2026-12-24.html <out.pdf> <png folder>
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { loadHouseFonts } from "./fonts.mjs";

const [src, pdf, pngDir] = process.argv.slice(2);
if (!src || !pdf || !pngDir) { console.error("Usage: node tools/roadmap-pdf.mjs <page.html> <out.pdf> <png folder>"); process.exit(2); }
fs.mkdirSync(pngDir, { recursive: true });
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5 });
await pg.emulateMedia({ media: "print", colorScheme: "light", reducedMotion: "reduce" });
await pg.goto("file:///" + path.resolve(src).split(path.sep).join("/"), { waitUntil: "networkidle" });
await loadHouseFonts(pg);
await pg.evaluate(() => document.fonts.ready);
// Anything whose bottom or right edge runs past its page's padding box is cut off on paper.
const over = await pg.evaluate(() => [...document.querySelectorAll(".page")].flatMap((p, i) => {
  const r = p.getBoundingClientRect(), cs = getComputedStyle(p);
  const bottom = r.bottom - parseFloat(cs.paddingBottom) + 1, right = r.right - parseFloat(cs.paddingRight) + 1;
  return [...p.querySelectorAll("*")].filter((e) => { const q = e.getBoundingClientRect(); return q.height > 0 && (q.bottom > bottom || q.right > right); })
    .slice(0, 3).map((e) => `page ${i + 1}: <${e.tagName.toLowerCase()} class="${e.className?.baseVal ?? e.className}"> ${(e.textContent ?? "").trim().slice(0, 50)}`);
}));
const pages = await pg.$$(".page");
for (const [i, el] of pages.entries()) await el.screenshot({ path: path.join(pngDir, `page-${i + 1}.png`) });
await pg.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
await b.close();
console.log(`${pages.length} pages`);
if (over.length) { console.error("Runs off the page:\n" + over.join("\n")); process.exit(1); }
