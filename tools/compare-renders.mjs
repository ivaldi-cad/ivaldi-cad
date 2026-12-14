// Dave's render check (HANDOFF 4.5e "Done when", Phase 4d): for a bed job, one Letter
// landscape page per view with the Fusion render on the left and the Ivaldi CAD (Blender)
// render on the right, in boxes the same size, and a line to tick the one he picks.
// A view we have not rendered yet shows a dashed "Not rendered yet" box, so the sheet can
// be printed before the renders exist. Built like tools/roadmap-pdf.mjs: one HTML .page
// per sheet, printed by Playwright Chromium, a PNG per page, and it refuses if anything
// runs off a page. Read only on the Drive: it only reads the Fusion pictures.
//
// Usage: node tools/compare-renders.mjs <job> [--renders <dir>] [--fusion <dir>] [--out <dir>] [--date YYYY-MM-DD]
//   <job> is codey, platform or slab. Writes <out>/<job>/ (default out/compare/<job>/): the PDF,
//   sheet.html and page-1.png, page-2.png, ...
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { houseFontFaces, loadHouseFonts } from "./fonts.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const USAGE = "Usage: node tools/compare-renders.mjs <job> [--renders <dir>] [--fusion <dir>] [--out <dir>] [--date YYYY-MM-DD]";
/** Where the Fusion design review renders live (read only). */
export const DRIVE_RENDERS = "G:/My Drive/Gerarden Fabrication/Metadata/Design Review Renders";

/** Our camera presets, in the order packages/render renders them. */
export const VIEWS = ["iso-left", "front", "iso-right", "back"];
const VIEW_NAME = { "iso-left": "Iso left", front: "Front", "iso-right": "Iso right", back: "Back" };
// For a bed (packages/render/src/framing.ts): Y = 0 is the head end, front and back are
// literal (where the viewer stands), and the isos stand at the foot, where the customer
// stands, left and right as you face the headboard.
const BED_VIEW = {
  "iso-left": "Three-quarter from above, from the foot, left-hand corner (as you face the headboard)",
  front: "Straight on from the head end, behind the headboard, looking toward the footboard",
  "iso-right": "Three-quarter from above, from the foot, right-hand corner (as you face the headboard)",
  back: "Straight on from the foot, looking at the headboard over the footboard",
};

/**
 * Each job: which Fusion picture matches each of our views (null: Fusion has no picture
 * from there), the Fusion pictures that match none of them and why, and where our renders
 * are (tools/render.ts writes out/renders/<design file name>/ by default). A file may sit
 * in a sub-folder of the job's Fusion folder. `differences` lists what the Fusion model
 * has that ours does not build, for the cover. `render` is the command that makes ours.
 * Never list a file from "clientZ reference": it holds the customer's contact details.
 */
export const JOBS = {
  codey: {
    name: "Codey Gerarden - Airbnb Bed v1 (queen)",
    fusionDir: `${DRIVE_RENDERS}/codey airbnb bed v1`,
    rendersDir: "out/renders/codey-queen-v1r2",
    design: "goldens/beds/codey-queen-v1r2.design.json",
    note: "The Fusion pictures are the queen (62-1/2 wide) of v1. Ours is built from the golden v1 r2 design, which has the 24 in footboard (DECISIONS 2026-12-07 Q7), so the footboard height may differ on purpose.",
    differences: [],
    render: "node tools/render.ts goldens/beds/codey-queen-v1r2.design.json",
    views: {
      "iso-left": null,
      front: { file: "Codey-Airbnb-Bed-v1-3-Footboard.png", fusionName: "Footboard" },
      "iso-right": { file: "Codey-Airbnb-Bed-v1-1-Angle.png", fusionName: "Angle" },
      back: { file: "Codey-Airbnb-Bed-v1-2-Headboard.png", fusionName: "Headboard" },
    },
    unmatched: [
      { file: "Codey-Airbnb-Bed-v1-4-Side.png", why: "Side elevation, head on the left. Ivaldi CAD has no side view." },
    ],
  },
  platform: {
    name: "Client G - King Platform Bed v2",
    fusionDir: DRIVE_RENDERS,
    rendersDir: "out/renders/client-g-king-v2",
    design: "out/designs/client-g-king-v2.design.json (bed.platform@1 king, raw steel under satin Permalac)",
    note: "Render test (DECISIONS 2026-12-08): our platform bed template, king, as built today, with only the wood look changed to Jacobean Oak, so it reads like his Fusion renders. It is not his v2: the differences below were not built.",
    differences: [
      "Rail plates: his v2 has 2 x 5 x 1/4 rail plates (4 bolts each); the template uses the standard 7 ga bed plates.",
      "Spine: his v2 has three legs under the spine; the template has none.",
      "Planks: his are 35.75 x 20.75 (head) and 35.75 x 8.75 (foot); the template's are angle OD - 5/8 (35.375 x 20.375 and 35.375 x 8.375).",
      "Wood: his are oak planks with Jacobean Oak stain; ours are the template's walnut panels rendered in the oak look only (--look walnut=oak), not an oak design.",
    ],
    render: "node tools/render.ts out/designs/client-g-king-v2.design.json --look walnut=oak --out out/renders/client-g-king-v2",
    views: {
      "iso-left": { file: "Client G bed v2 - foot_iso.png", fusionName: "foot_iso (Nov 8, lower and closer, mattress on)" },
      front: { file: "client_g_v2_footboard.png", fusionName: "footboard (sent Nov 11)" },
      "iso-right": { file: "client_g_v2_iso.png", fusionName: "iso (sent Nov 11)" },
      back: { file: "client_g_v2_headboard.png", fusionName: "headboard (sent Nov 11)" },
    },
    unmatched: [
      { file: "client_g_v2_side.png", why: "Side elevation, foot on the left. Ivaldi CAD has no side view." },
      { file: "Client G bed v2 - foot_front.png", why: "Also the back view (Nov 8, lower and closer). The Nov 11 picture sent to the customer is used instead." },
      { file: "Client G bed v2 - head_from_bed.png", why: "Close-up of the headboard panels from the bed side. Detail, no match." },
      { file: "Client G bed v2 - corner_detail.png", why: "Close-up of the headboard top rail and centre post. Detail, no match." },
      { file: "Client G bed v2 - cap_end.png", why: "Close-up of a cap end over a leg. Detail, no match." },
      { file: "Client G bed v2 - rail_plate.png", why: "Close-up of a side rail plate bolted to a leg. Detail, no match." },
    ],
  },
  slab: {
    name: "Client Z - King Walnut Slab Bed v4",
    fusionDir: DRIVE_RENDERS,
    rendersDir: "out/renders/client-z-v4",
    design: null,
    note: "Render test (DECISIONS 2026-12-08): rendered from Fusion's own model (v4, exported read-only, geometry unchanged) through the Ivaldi CAD studio and house looks; our templates cannot build this bed. Ours has no mattress (Fusion's pictures show one).",
    differences: [
      "Geometry: Fusion's own v4 model, not an Ivaldi CAD design; never a golden.",
      "Mattress: shown in Fusion's pictures, left out of ours (our bed renders show no mattress; a mattress option, off by default, waits on Dave).",
      "Drawer boxes: maple in Fusion; ours use the pale house wood (pine), as there is no maple house look.",
    ],
    render: "node tools/render.ts out/renders/client-z-v4/client-z-v4.glb --out out/renders/client-z-v4",
    views: {
      "iso-left": { file: "clientZ v4/Client-Z-v4-2-Bed-Angle-Left.png", fusionName: "v4 Bed Angle Left" },
      front: null,
      "iso-right": { file: "clientZ v4/Client-Z-v4-1-Bed-Angle-Right.png", fusionName: "v4 Bed Angle Right" },
      back: { file: "clientZ v3/client-z-v3-foot_end.png", fusionName: "v3 foot_end (v4 has no straight-on foot view)" },
    },
    unmatched: [
      { file: "clientZ v4/Client-Z-v4-3-Foot-End-Low.png", why: "From the foot, low and close. No match." },
      { file: "clientZ v4/Client-Z-v4-4-Right-Side.png", why: "Side elevation. Ivaldi CAD has no side view." },
      { file: "clientZ v4/Client-Z-v4-5-Dog-Step-Open.png", why: "Dog step swung open. Detail, no match." },
      { file: "clientZ v4/Client-Z-v4-6-Dog-Step-Open-Top.png", why: "Dog step open, from above. Detail, no match." },
      { file: "clientZ v4/Client-Z-v4-7-Dog-Step-Open-Bed.png", why: "Dog step open beside the bed. Detail, no match." },
      { file: "clientZ v4/Client-Z-v4-8-Dog-Step-Half-Open.png", why: "Dog step half open. Detail, no match." },
      { file: "clientZ v4/Client-Z-v4-9-Dog-Step-Backer-Close.png", why: "Dog step backer, close up. Detail, no match." },
    ],
  },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
  .replace(new RegExp(String.fromCharCode(0x2014), "g"), "-"); // never an em dash on paper, even from a file name
const url = (f) => pathToFileURL(f).href;

/**
 * Our render of a view in a renders folder: "<view>.png" or "... - <view>.png", approval preset first, then newest.
 * A "with mattress" picture (the mattress option, off by default) is never taken for the house render.
 */
export function findRender(dir, view) {
  if (!dir || !fs.existsSync(dir)) return null;
  const hits = fs.readdirSync(dir).filter((f) => (f === `${view}.png` || f.endsWith(` - ${view}.png`)) && !/with mattress/i.test(f))
    .map((f) => ({ f: path.join(dir, f), approval: / - approval - /.test(f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => Number(b.approval) - Number(a.approval) || b.t - a.t);
  return hits[0]?.f ?? null;
}

/** A path as Dave reads it: from the repo when it is in it, forward slashes. */
const shown = (p) => { const r = path.relative(ROOT, p); return (r && !r.startsWith("..") && !path.isAbsolute(r) ? r : p).split(path.sep).join("/"); };
const fileOf = (dir, f) => { const p = path.join(dir, f); return fs.existsSync(p) ? p : null; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function box(kind, file, empty) {
  if (file) return `<div class="box ${kind}"><img src="${url(file)}" alt=""></div>`;
  return `<div class="box none"><div><b>${esc(empty[0])}</b><span>${esc(empty[1])}</span></div></div>`;
}

const CSS = `
${houseFontFaces()}
@page{size:11in 8.5in;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
:root{--ink:#16181b;--mute:#5b6168;--faint:#8b9199;--rule:#d9dde2;--blue:#15b0de;--blued:#0b7fa3;--tint:#eaf7fc;--tint2:#f6f8f9}
body{color:var(--ink);font:12px/1.4 Barlow,"Segoe UI",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:11in;height:8.5in;padding:.4in .45in .34in;display:flex;flex-direction:column;overflow:hidden;break-after:page;position:relative;background:#fff}
.page:last-child{break-after:auto}
.disp,h1,h2{font-family:"Saira Extra Condensed","Bahnschrift SemiBold Condensed","Bahnschrift Condensed","Arial Narrow",sans-serif;font-weight:700;margin:0;line-height:1}
.bar{display:flex;align-items:center;gap:14px;border-bottom:1.5px solid var(--blue);padding-bottom:7px;margin-bottom:12px}
.bar img{height:.46in;width:auto}
.bar .t{flex:1}
.eyebrow{font:700 9.5px Barlow,"Segoe UI",Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--mute)}
.bar .job{font-size:21px}
.stamp{text-align:right;font:700 9.5px Barlow,"Segoe UI",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
.stamp b{display:block;font:700 20px/1 "Saira Extra Condensed","Bahnschrift SemiBold Condensed","Arial Narrow",sans-serif;color:var(--ink);letter-spacing:.02em;margin-top:2px}
.what{color:var(--mute);margin:0 0 10px;font-size:12.5px}
.what b{color:var(--ink)}
.pair{display:flex;gap:.2in}
.cell{flex:1 1 0;min-width:0}
.lab{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px}
.lab .disp{font-size:20px}
.lab .side{font:700 9.5px Barlow,"Segoe UI",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--blued)}
.box{width:100%;height:3.3in;border:1px solid var(--rule);background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden}
.box img{width:100%;height:100%;object-fit:contain;display:block}
.box.none{border:1.5px dashed var(--faint);background:var(--tint2);text-align:center;color:var(--mute)}
.box.none b{display:block;font:700 22px "Saira Extra Condensed","Bahnschrift SemiBold Condensed","Arial Narrow",sans-serif;color:var(--mute);margin-bottom:4px}
.box.none span{font-size:11px}
.file{margin-top:4px;font-size:9.5px;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pick{margin-top:14px;border:1px solid var(--blue);background:var(--tint);padding:10px 14px 12px;border-radius:2px}
.pick .row{display:flex;align-items:center;gap:26px;font-size:15px}
.pick .row .disp{font-size:20px;color:var(--blued)}
.tick{display:inline-flex;align-items:center;gap:8px}
.tick i{display:inline-block;width:16px;height:16px;border:1.5px solid var(--ink);background:#fff}
.notes{flex:1;display:flex;align-items:flex-end;gap:8px}
.notes .ln{flex:1;border-bottom:1px solid var(--faint);height:18px}
.more{margin-top:14px;border-bottom:1px solid var(--faint);height:18px}
.foot{margin-top:auto;padding-top:6px;border-top:1px solid var(--rule);display:flex;justify-content:space-between;font-size:9.5px;color:var(--faint)}
h1{font-size:46px;margin-top:6px}
h2{font-size:26px;color:var(--blued);margin-top:4px}
.cols{display:flex;gap:.35in;margin-top:16px}
.cols>div{flex:1 1 0;min-width:0}
.sec{font:700 9.5px Barlow,"Segoe UI",Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--blued);border-top:1.5px solid var(--blue);padding-top:6px;margin-bottom:6px}
ol{margin:0;padding-left:18px}
ol li{margin-bottom:5px}
table{border-collapse:collapse;width:100%;font-size:11px}
td,th{text-align:left;padding:4px 6px;border-bottom:1px solid var(--rule);vertical-align:top}
td.nw{white-space:nowrap}
th{font:700 9px Barlow,"Segoe UI",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--mute)}
.yes{color:var(--blued);font-weight:700}
.no{color:var(--mute)}
.note{margin-top:10px;font-size:11px;color:var(--mute)}
.thumbs{display:flex;gap:10px;margin-top:2px}
.thumbs figure{margin:0;flex:1 1 0;max-width:1.45in;min-width:0}
.thumbs .t{height:.95in;border:1px solid var(--rule);display:flex;align-items:center;justify-content:center;overflow:hidden;background:#fff}
.thumbs .t img{width:100%;height:100%;object-fit:contain}
.thumbs .t.none{border-style:dashed;color:var(--faint);font-size:10px}
.thumbs figcaption{font-size:9px;color:var(--mute);margin-top:3px;line-height:1.3}
ul.diff{margin:2px 0 0;padding-left:16px;font-size:10.5px;color:var(--ink);columns:2;column-gap:.35in}
ul.diff li{margin-bottom:3px;break-inside:avoid}
`;

function bar(logo, job, right) {
  return `<div class="bar"><img src="${url(logo)}" alt="Gerarden Fabrication"><div class="t"><div class="eyebrow">Ivaldi CAD | Render check, Fusion or Ivaldi CAD</div><div class="disp job">${esc(job.name)}</div></div><div class="stamp">${right}</div></div>`;
}

/** The sheet as HTML, and what is on each view page. */
export function sheetHtml(jobKey, opts = {}) {
  const job = JOBS[jobKey];
  if (!job) throw new Error(`No job "${jobKey}"; there is: ${Object.keys(JOBS).join(", ")}.`);
  const fusionDir = opts.fusionDir ?? job.fusionDir;
  const rendersDir = path.resolve(ROOT, opts.rendersDir ?? job.rendersDir);
  const date = opts.date ?? today();
  const logo = path.join(ROOT, "docs/roadmap-assets/gerarden-logo.png");
  const views = VIEWS.map((view) => {
    const m = job.views[view];
    return { view, fusionName: m?.fusionName ?? null, fusionFile: m?.file ?? null,
      fusion: m ? fileOf(fusionDir, m.file) : null, ours: findRender(rendersDir, view) };
  });
  const total = views.length + 1;
  const foot = (n) => `<div class="foot"><span>Gerarden Fabrication | ${esc(job.name)} | ${esc(date)}</span><span>Page ${n} of ${total}</span></div>`;

  const rows = views.map((v, i) => `<tr><td>${i + 2}</td><td class="nw"><b>${VIEW_NAME[v.view]}</b></td><td>${v.fusionFile ? esc(v.fusionName) + (v.fusion ? "" : ' <span class="no">(file not found)</span>') : '<span class="no">No Fusion picture</span>'}</td><td class="nw">${v.ours ? '<span class="yes">Rendered</span>' : '<span class="no">Not rendered yet</span>'}</td></tr>`).join("");
  const thumbs = job.unmatched.map((u) => {
    const f = fileOf(fusionDir, u.file);
    return `<figure><div class="t${f ? "" : " none"}">${f ? `<img src="${url(f)}" alt="">` : "File not found"}</div><figcaption><b>${esc(path.basename(u.file).replace(/\.png$/, ""))}</b><br>${esc(u.why)}</figcaption></figure>`;
  }).join("");
  const cover = `<section class="page cover">${bar(logo, job, `Printed<b>${esc(date)}</b>`)}
<h1>Fusion or Ivaldi CAD?</h1>
<h2>Pick the better render, one view at a time</h2>
<div class="cols">
<div><div class="sec">How to use it</div><ol>
<li>Each page after this one is one view of the bed: the Fusion render on the left, the Ivaldi CAD render (Blender) on the right, in boxes the same size.</li>
<li>Tick <b>Fusion</b> or <b>Ivaldi</b> for the one you would send to a customer.</li>
<li>If neither, or something should change (colour, light, angle, scale, a part), write it under Notes.</li>
<li>A dashed box means there is no picture: <b>Not rendered yet</b> is ours still to come; <b>No Fusion picture</b> means Fusion never had that angle.</li>
<li>Give the marked sheet back. The goal (HANDOFF 4.5e) is that you pick the Ivaldi CAD render, or say what to change.</li>
</ol>
<div class="note">Fusion pictures were framed by hand. Ours are framed from one fixed box (R79), so every bed comes out at the same scale; judge the look (material, light, edges) and say if the framing should match Fusion closer.</div>
</div>
<div><div class="sec">What is on this sheet</div><table><tr><th>Page</th><th>View</th><th>Fusion picture</th><th>Ivaldi CAD</th></tr>${rows}</table>
<div class="note">${esc(job.note)}</div>
<div class="note">Ivaldi CAD design: ${job.design ? esc(job.design) : "none (a Fusion model)"}. Renders read from ${esc(shown(rendersDir))}.</div>
</div></div>
${job.differences?.length ? `<div class="sec" style="margin-top:12px">Not built in Ivaldi CAD (what Fusion's model has that ours does not)</div><ul class="diff">${job.differences.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
${job.unmatched.length ? `<div class="sec" style="margin-top:${job.differences?.length ? 10 : 16}px">Fusion pictures with no Ivaldi CAD view (not compared)</div><div class="thumbs">${thumbs}</div>` : ""}
${foot(1)}</section>`;

  const pages = views.map((v, i) => `<section class="page view">${bar(logo, job, `View ${i + 1} of ${views.length}<b>${VIEW_NAME[v.view]}</b>`)}
<p class="what"><b>${VIEW_NAME[v.view]}:</b> ${esc(BED_VIEW[v.view])}.</p>
<div class="pair">
<div class="cell"><div class="lab"><span class="disp">Fusion</span><span class="side">Left</span></div>${box("fusion", v.fusion, v.fusionFile ? ["Fusion picture not found", v.fusionFile] : ["No Fusion picture", "Fusion has no render from this side"])}<div class="file">${v.fusionFile ? esc(path.basename(v.fusionFile)) : "&nbsp;"}</div></div>
<div class="cell"><div class="lab"><span class="disp">Ivaldi CAD (Blender)</span><span class="side">Right</span></div>${box("ours", v.ours, ["Not rendered yet", `${job.render ?? `node tools/render.ts ${job.design ?? "<design>"}`} --view ${v.view}`])}<div class="file">${v.ours ? esc(path.basename(v.ours)) : "&nbsp;"}</div></div>
</div>
<div class="pick"><div class="row"><span class="disp">Pick:</span><span class="tick"><i></i>Fusion</span><span class="tick"><i></i>Ivaldi</span><span class="notes">Notes:<span class="ln"></span></span></div><div class="more"></div><div class="more"></div><div class="more"></div><div class="more"></div></div>
${foot(i + 2)}</section>`).join("\n");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Fusion or Ivaldi CAD - ${esc(job.name)}</title><style>${CSS}</style></head>
<body>
${cover}
${pages}
</body></html>
`;
  return { html, job, views, pages: total };
}

/** Builds the PDF, the HTML and one PNG per page. Refuses (throws) if anything runs off a page or a picture will not load. */
export async function buildSheet(jobKey, opts = {}) {
  const s = sheetHtml(jobKey, opts);
  const outDir = path.resolve(ROOT, opts.out ?? "out/compare", jobKey);
  fs.mkdirSync(outDir, { recursive: true });
  const htmlFile = path.join(outDir, "sheet.html");
  const pdf = path.join(outDir, `${s.job.name.replace(/[<>:"/\\|?*]/g, "-")} - Fusion or Ivaldi CAD.pdf`);
  fs.writeFileSync(htmlFile, s.html);
  const b = await chromium.launch();
  try {
    const pg = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5 });
    await pg.emulateMedia({ media: "print", colorScheme: "light", reducedMotion: "reduce" });
    await pg.goto(url(htmlFile), { waitUntil: "networkidle" });
    await loadHouseFonts(pg);
    await pg.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
    const broken = await pg.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => decodeURI(i.src)));
    if (broken.length) throw new Error("These pictures will not load:\n" + broken.join("\n"));
    // Anything whose bottom or right edge runs past its page's padding box is cut off on paper.
    const over = await pg.evaluate(() => [...document.querySelectorAll(".page")].flatMap((p, i) => {
      const r = p.getBoundingClientRect(), cs = getComputedStyle(p);
      const bottom = r.bottom - parseFloat(cs.paddingBottom) + 1, right = r.right - parseFloat(cs.paddingRight) + 1;
      return [...p.querySelectorAll("*")].filter((e) => { const q = e.getBoundingClientRect(); return q.height > 0 && (q.bottom > bottom || q.right > right); })
        .slice(0, 3).map((e) => `page ${i + 1}: <${e.tagName.toLowerCase()} class="${e.className?.baseVal ?? e.className}"> ${(e.textContent ?? "").trim().slice(0, 50)}`);
    }));
    if (over.length) throw new Error("Runs off the page:\n" + over.join("\n"));
    const els = await pg.$$(".page");
    const pngs = [];
    for (const [i, el] of els.entries()) { const f = path.join(outDir, `page-${i + 1}.png`); await el.screenshot({ path: f }); pngs.push(f); }
    await pg.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
    return { pdf, html: htmlFile, pngs, pages: els.length, views: s.views };
  } finally {
    await b.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), flags = {}, rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) { const v = args[++i]; if (v === undefined) { console.error(`${args[i - 1]} needs a value.\n${USAGE}`); process.exit(2); } flags[args[i - 1].slice(2)] = v; }
    else rest.push(args[i]);
  }
  const bad = Object.keys(flags).filter((k) => !["renders", "fusion", "out", "date"].includes(k));
  if (rest.length !== 1 || bad.length || !JOBS[rest[0]]) {
    console.error((bad.length ? `Unknown option --${bad[0]}.\n` : rest.length === 1 ? `No job "${rest[0]}"; there is: ${Object.keys(JOBS).join(", ")}.\n` : "") + USAGE);
    process.exit(2);
  }
  try {
    const r = await buildSheet(rest[0], { rendersDir: flags.renders, fusionDir: flags.fusion, out: flags.out, date: flags.date });
    for (const v of r.views) console.log(`  ${v.view.padEnd(9)} Fusion: ${v.fusion ? path.basename(v.fusion) : v.fusionFile ? `${v.fusionFile} (not found)` : "none"}  |  Ivaldi CAD: ${v.ours ? path.basename(v.ours) : "not rendered yet"}`);
    console.log(`${r.pages} pages: ${r.pdf}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
