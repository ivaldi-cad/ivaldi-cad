// Builds ../ivaldi.html from the files here. Run: node docs/screens/src/build.mjs
// a.html, b.html and c.html are earlier tries, kept as they were: this does not touch them. Their source is at commit a9ce820.
import fs from "node:fs"; import { join } from "node:path";
const src = import.meta.dirname, read = (f) => fs.readFileSync(join(src, f), "utf8"), repo = join(src, "../../..");
const font = (w, f) => `@font-face{font-family:Barlow;font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(join(repo, `tools/fonts/Barlow-${f}.ttf`)).toString("base64")})}`;
const js = ["core1.js", "core2.js", "core3.js", "core4.js", "core5.js", "core6.js", "frame.js", "ivaldi.js"].map(read).join("");
fs.writeFileSync(join(src, "../ivaldi.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Ivaldi CAD: one screen, two views</title>
<!-- A clickable design, not the program. Barlow is the repo's own copy (tools/fonts, OFL), set inside the page so nothing is fetched. -->
<style>${read("ivaldi.css")}</style><style>${font(400, "Regular")}${font(600, "SemiBold")}</style></head>
<body>
${read("ivaldi.html")}<script>
"use strict";
${js}</script></body></html>
`);
