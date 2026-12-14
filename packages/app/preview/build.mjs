// Builds the public preview (GitHub Pages) into packages/app/dist-preview: the same app, plus a page shim that answers
// the app's server requests itself (preview.js) and the house templates it opens (preview-data.json). No server, no
// customer data, no costs.
import fs from "node:fs";
import path from "node:path";
import { buildApp } from "../build.mjs";

const here = import.meta.dirname;
const out = path.join(here, "..", "dist-preview");

export async function buildPreview({ minify = true } = {}) {
  await buildApp({ minify, out });
  // shortcut: the house list is copied from the server's designs(), which reads private goldens; share it once the server splits them off.
  const { SCHEMA, bedPlatform, consoleCase, tableConference, tableLeg } = await import("../../core/src/index.ts");
  const sample = (item, params, template = bedPlatform.ID) => ({ schema: SCHEMA, customer: "House template", job: "Sample", item, version: "v1", qty: 1, template, params, overrides: [] });
  const entry = (name, design) => ({ name, design });
  const designs = () => [
    ...["king", "queen"].map((size) => entry(`Platform bed, ${size} (house template)`, sample(`Platform ${size}`, { size, finish: "black-matte" }))),
    entry("Conference table, 10 ft (house template)", sample("Conference 10ft", { size: "10ft", finish: "black-matte" }, tableConference.ID)),
    entry("Nightstand, 24 x 18 x 24 (house design)", sample("Nightstand", { W: 24, D: 18, H: 24, side_panels: "wood", back: "closed", bays: [{ w: 14, drawers: { faces: [6.5, 11] } }] }, consoleCase.ID)),
    entry("Low dresser, 60 x 18 x 30 (house design)", sample("Low Dresser", { W: 60, D: 18, H: 30, side_panels: "wood", back: "closed", dividers: true, bays: [{ w: 24, drawers: { faces: [6.5, 6.5, 10] } }, { w: 24, drawers: { faces: [6.5, 6.5, 10] } }] }, consoleCase.ID)),
    entry("Tall dresser, 36 x 18 x 55 (house design)", sample("Tall Dresser", { W: 36, D: 18, H: 55, side_panels: "wood", back: "closed", side_split: true, bays: [{ w: 26, drawers: { faces: [7, 7.5, 8.5, 10, 14] } }] }, consoleCase.ID)),
    ...[["coffee", "Coffee table, 48 x 24 x 18"], ["end", "End table, 24 x 24 x 21-1/2"], ["sofa", "Sofa table, 120 x 16 x 35"]].map(([kind, words]) => entry(`${words} (house template)`, sample(words.split(",")[0], { kind }, tableLeg.ID))),
  ];
  const { describeTemplates } = await import("../../cli/src/index.ts");
  const house = designs().filter((d) => d.design.customer === "House template");
  // Template help text names the customers a template was first built for; a public page names none (the source's own
  // scrub is another lane's job, this is the belt to its braces).
  const text = JSON.stringify({ designs: house, templates: describeTemplates() })
    .replace(/Client E's|Client E's/g, "a customer's").replace(/\(Client E\)/g, "(a customer)").replace(/Client D/g, "a customer");
  fs.writeFileSync(path.join(out, "preview-data.json"), text);
  fs.copyFileSync(path.join(here, "preview.js"), path.join(out, "preview.js"));
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8").replace('<script type="module" src="app.js">', '<script src="preview.js"></script>\n<script type="module" src="app.js">');
  fs.writeFileSync(path.join(out, "index.html"), html);
  fs.writeFileSync(path.join(out, ".nojekyll"), "");
  return { designs: house.length };
}
if (process.argv[1] === import.meta.filename) console.log(`preview built: ${(await buildPreview()).designs} house designs`);
