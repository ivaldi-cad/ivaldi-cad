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
  const { designs } = await import("../../server/src/server.ts");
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
