// Renders SVG files to PNG with Playwright's Chromium, for looking at drawings.
// Usage: node tools/svg_png.mjs <scale> <in.svg> [...]   (writes in.png beside each)
import { chromium } from "playwright";
import fs from "node:fs";
const [scale, ...files] = process.argv.slice(2);
const browser = await chromium.launch();
for (const f of files) {
  const svg = fs.readFileSync(f, "utf8");
  const [, w, h] = svg.match(/width="([\d.]+)" height="([\d.]+)"/);
  const page = await browser.newPage({ viewport: { width: Math.ceil(+w), height: Math.ceil(+h) }, deviceScaleFactor: +scale });
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: f.replace(/\.svg$/, ".png") });
  await page.close();
}
await browser.close();
