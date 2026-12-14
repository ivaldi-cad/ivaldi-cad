// Dave's sign-off sheet for the approval renders (PROOF.md proof 3): the pictures of one design on
// Letter landscape pages, what to look at, the open render questions and the line he signs. It prints in the
// house fonts from tools/fonts, so it comes out the same on any computer.
// Usage: node tools/render-signoff.mjs <renders folder> <title> <out.pdf> <png folder>
// The folder holds the PNGs `ivaldi render` wrote; each is placed by its preset and view in its name.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { houseFontFaces, loadHouseFonts } from "./fonts.mjs";

const [dir, title, pdf, pngDir] = process.argv.slice(2);
if (!dir || !title || !pdf || !pngDir) { console.error("Usage: node tools/render-signoff.mjs <renders folder> <title> <out.pdf> <png folder>"); process.exit(2); }
const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".png"));
const url = (f) => "file:///" + path.resolve(dir, f).split(path.sep).join("/");
const pick = (preset, view) => files.find((f) => f.includes(` - ${preset} - ${view}.png`));
const views = ["front", "iso-left", "iso-right", "back"];
const approval = views.map((v) => [v, pick("approval", v)]).filter(([, f]) => f);
const lit = pick("lit", "iso-right"), staged = pick("staged", "iso-right");
if (approval.length !== 4 || !lit || !staged) { console.error(`Missing pictures in ${dir}: found ${files.join(", ")}`); process.exit(1); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fig = (f, cap, cls = "") => `<figure class="${cls}"><img src="${url(f)}"><figcaption>${esc(cap)}</figcaption></figure>`;
const today = new Date().toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: 11in 8.5in; margin: 0 }
${houseFontFaces()}
* { box-sizing: border-box } body { margin: 0; font-family: Barlow, sans-serif; color: #1d2329 }
h1, h2 { font-family: "Saira Extra Condensed", sans-serif; font-weight: 700 }
.page { width: 11in; height: 8.5in; padding: 0.45in 0.55in; position: relative; page-break-after: always; overflow: hidden }
.top { display: flex; justify-content: space-between; border-bottom: 3px solid #1ba7dd; padding-bottom: 6px; font-size: 11px; letter-spacing: 2px; font-weight: 600 }
h1 { font-size: 26px; margin: 10px 0 2px } .sub { color: #555; font-size: 13px; margin: 0 0 10px }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px }
figure { margin: 0; border: 1px solid #d8dde2; border-radius: 6px; padding: 4px; background: #fff }
figure img { width: 100%; height: 2.55in; object-fit: contain; display: block }
.big img { height: 3.3in } figcaption { font-size: 11px; color: #444; padding: 2px 4px }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 6px }
h2 { font-size: 15px; margin: 10px 0 4px; color: #0d6e95 } ul, ol { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.45 }
.q b { color: #0d6e95 } .sign { margin-top: 10px; border: 2px solid #1ba7dd; border-radius: 6px; padding: 8px 12px; font-size: 12px }
.line { display: inline-block; border-bottom: 1px solid #333; width: 2.2in; height: 14px; margin: 0 8px }
.foot { position: absolute; bottom: 0.3in; left: 0.55in; right: 0.55in; display: flex; justify-content: space-between; font-size: 10px; color: #777 }
</style></head><body>
<div class="page"><div class="top"><span>IVALDI CAD &middot; PROOF IN THE SHOP</span><span>PROOF 3: THE RENDERS</span></div>
<h1>${esc(title)}: the approval renders</h1><p class="sub">The pictures a customer gets with the approval set: transparent background, one framing box and scale for every bed (R79). Rendered ${esc(today)}.</p>
<div class="grid">${approval.map(([v, f]) => fig(f, `Approval, ${v}`)).join("")}</div>
<div class="foot"><span>Ivaldi CAD by Ergane Group &middot; render sign-off</span><span>1 / 2</span></div></div>
<div class="page"><div class="top"><span>IVALDI CAD &middot; PROOF IN THE SHOP</span><span>PROOF 3: THE RENDERS</span></div>
<div class="two">${fig(lit, "Lit (R77): the piece's own lights", "big")}${fig(staged, "Staged (R27 to R29): in a room", "big")}</div>
<div class="two"><div><h2>What to look at</h2><ul>
<li>Would you send these to a customer as they are, beside the approval drawings?</li>
<li>Steel colour and finish read right; welds and ends look clean.</li>
<li>Wood: grain runs along each board; seams read; colour is true to the wood.</li>
<li>Shadows sit under the bed with no hard edges or grey wedges.</li>
<li>Framing: the bed fills the picture the same way on every view.</li></ul></div>
<div class="q"><h2>Three questions left open on 9 Dec</h2><ol>
<li><b>Mattress</b> in approval pictures: <b>off by default, as built (my pick)</b>, on request per job; or on by default.</li>
<li><b>Framing box</b>: <b>one box for every bed, as built (my pick)</b>, so a queen shows smaller than a king at true scale; or one box per bed size, so each fills the picture.</li>
<li><b>Fill</b>: the box fills <b>95% of the frame on front and back, as built (my pick)</b>; or a little smaller, for more air around it.</li></ol></div></div>
<div class="sign"><b>Sign-off (PROOF.md, proof 3).</b> "The approval renders are good enough to show a customer."
<br><br>Name<span class="line"></span> Date<span class="line"></span><br><br>Words (yes, or what to fix)<span class="line" style="width:7.2in"></span></div>
<div class="foot"><span>Ivaldi CAD by Ergane Group &middot; render sign-off</span><span>2 / 2</span></div></div>
</body></html>`;

fs.mkdirSync(pngDir, { recursive: true });
const htmlPath = pdf.replace(/\.pdf$/i, ".html");
fs.writeFileSync(htmlPath, html);
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1056, height: 816 }, deviceScaleFactor: 1.5 });
await pg.emulateMedia({ media: "print", colorScheme: "light" });
await pg.goto("file:///" + path.resolve(htmlPath).split(path.sep).join("/"), { waitUntil: "networkidle" });
// The house fonts from tools/fonts, every face loaded before a page is printed (as the check sheet does).
await loadHouseFonts(pg);
const pages = await pg.$$(".page");
for (const [i, el] of pages.entries()) await el.screenshot({ path: path.join(pngDir, `page-${i + 1}.png`) });
await pg.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
await b.close();
console.log(`${pages.length} pages: ${pdf}`);
