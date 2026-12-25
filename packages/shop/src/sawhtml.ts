// The saw cut list as one printable page (letter), laid out like the shop's
// current PDF from saw_cutlist.py: logo, SAW CUT LIST in brand blue #15B0DE
// (never orange, R30), a table per member with check boxes, then the stock to
// pull. It prints from any browser; the PDF version waits on PLAN question 2.
import fs from "node:fs";
import path from "node:path";
import { sawSolidWords, stickText, type SawList } from "./lists.ts";

const LOGO = path.resolve(import.meta.dirname, "../assets/gerarden_logo.png");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface SawHead { title: string; subtitle: string; date: string; saw?: string }

/** The drop in italics; a slide plate's plan has none (one blank per plate). */
const italicDrop = (t: string) => (t.includes("drop") ? `${t.replace("drop", "<i>drop")}</i>` : t);

export function sawListHTML(s: SawList, h: SawHead): string {
  const logo = `data:image/png;base64,${fs.readFileSync(LOGO).toString("base64")}`;
  const members = s.members.map((m) => `
<section class="keep">
  <h2><span class="sq">&#9632;</span> ${esc(m.member.toUpperCase())} <small>${m.pcs} pcs</small></h2>
  <table class="cuts"><colgroup><col style="width:0.35in"><col style="width:0.5in"><col style="width:0.9in"><col style="width:0.65in"><col></colgroup>
    <thead><tr><th>&#10003;</th><th>QTY</th><th>LENGTH</th><th>CUT</th><th>WHERE IT GOES</th></tr></thead>
    <tbody>${m.rows.map((r) => `<tr><td class="box">&#9744;</td><td class="n">${r.qty}</td><td class="n">${esc(r.lengthText)}</td><td class="n">${r.cut}</td><td>${esc(r.where)} <span class="tag">[${esc(r.tags)}]</span></td></tr>`).join("")}</tbody>
  </table>
</section>`).join("");
  const solid = sawSolidWords(s);
  const stock = s.members.map((m) => `<tr><td>${esc(m.member)}<br><small>${esc(m.stickLabel)}</small></td><td class="n">${m.sticks.length}</td><td>${m.sticks.map((x, i) => `#${i + 1}: ${italicDrop(esc(stickText(x, m.stick)))}`).join("<br>")}</td></tr>`).join("");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(h.title)} - Saw Cut List</title>
<style>
@page { size: letter; margin: 0.6in 0.6in 0.75in; }
* { box-sizing: border-box; }
body { font: 9pt Helvetica, Arial, sans-serif; color: #111; margin: 0 auto; max-width: 7.3in; }
header { display: flex; align-items: center; gap: 0.2in; border-bottom: 3px solid #15B0DE; padding-bottom: 0.08in; margin-bottom: 0.12in; }
header img { height: 0.95in; }
header .t { flex: 1; }
header .k { color: #15B0DE; font-weight: bold; font-size: 10pt; }
header h1 { font-size: 15pt; margin: 2px 0; }
header .sub { color: #444; }
.who { border: 0.8pt solid #111; width: 1.75in; font-size: 7.5pt; color: #666; }
.who div { padding: 3px 6px; border-bottom: 0.5pt solid #bbb; min-height: 0.28in; }
.who div:last-child { border-bottom: 0; }
.who b { color: #111; font-size: 9.5pt; margin-left: 6px; }
h2 { font-size: 11.5pt; margin: 10px 0 3px; }
h2 .sq { color: #15B0DE; }
h2 small { font-size: 9pt; color: #666; font-weight: normal; }
table { width: 100%; border-collapse: collapse; border: 0.8pt solid #111; table-layout: fixed; }
th { background: #111; color: #fff; font-size: 8.5pt; padding: 3px; border-bottom: 1.5pt solid #15B0DE; }
td { border: 0.4pt solid #9a9a9a; padding: 3px 5px; vertical-align: middle; }
tbody tr:nth-child(even) td { background: #E8F7FC; }
.cuts td.n { font: bold 11pt Helvetica, Arial, sans-serif; text-align: center; white-space: nowrap; }
.cuts td.box { font-size: 13pt; text-align: center; width: 0.35in; }
.tag { color: #555; }
.keep { break-inside: avoid; }
footer { margin-top: 12px; border-top: 0.8pt solid #111; padding-top: 4px; display: flex; justify-content: space-between; font-size: 8pt; color: #666; }
footer b { color: #111; } footer b span { color: #15B0DE; }
@media print { tbody tr:nth-child(even) td, th { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style></head><body>
<header><img src="${logo}" alt="Gerarden Fabrication"><div class="t"><div class="k">SAW CUT LIST</div><h1>${esc(h.title)}</h1><div class="sub">${esc(h.subtitle)}</div></div>
<div class="who"><div>SAW<b>${esc(h.saw ?? "")}</b></div><div>DATE<b>${esc(h.date)}</b></div><div>CUT BY / DONE</div></div></header>
<p>All lengths in inches. <b>45/45 lengths are long point to long point.</b> 16 ga tube unless noted. Check off each line as it is cut. Laser parts, wood and mesh are not on this sheet${solid.length ? ", but for modelled parts" : ""}.</p>${solid.map((t) => `\n<p><b>${esc(t)}</b></p>`).join("")}
${members}
<section class="keep">
  <h2><span class="sq">&#9632;</span> STOCK TO PULL <small>24' sticks unless noted, 1/8" kerf, longest cuts first</small></h2>
  <table><colgroup><col style="width:1.4in"><col style="width:0.65in"><col></colgroup><thead><tr><th>MEMBER</th><th>STICKS</th><th>STICK PLAN (cuts per stick, then drop)</th></tr></thead><tbody>${stock}</tbody></table>
  <p><b>Total: ${s.total} pieces.</b> Use drops from stock on hand first if they are long enough.</p>
</section>
<footer><b>GERARDEN <span>FABRICATION &amp; DESIGN</span></b><span>${esc(h.title)}</span><span></span></footer>
</body></html>
`;
}
