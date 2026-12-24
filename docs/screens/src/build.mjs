// Builds ../a.html, ../b.html and ../c.html from the files here. Run: node docs/screens/src/build.mjs
import fs from "node:fs"; import { join } from "node:path";
const src=import.meta.dirname, R=f=>fs.readFileSync(join(src,f),"utf8"), repo=join(src,"../../.."), out=join(src,"..");
 const core=[1,2,3,4,5,6].map(n=>R(`core${n}.js`)).join("")+R("frame.js");
const font=(w,f)=>`@font-face{font-family:Barlow;font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(`${repo}/tools/fonts/Barlow-${f}.ttf`).toString("base64")})}`;
const fonts=font(400,"Regular")+font(600,"SemiBold"), T={a:"A, Fusion made clear",b:"B, the bar that knows what you picked",c:"C, hands on the part"};
for(const p of ["a","b","c"]){const css=(R("base.css")+R("frame.css")+(fs.existsSync(join(src,p+".css"))?R(p+".css"):"")).replace(/(\.\d)00(?=\D)/g,"$1");
fs.writeFileSync(`${out}/${p}.html`,`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ivaldi CAD: ${T[p]}</title>
<!-- A clickable design, not the program. Barlow is the repo's own copy (tools/fonts, OFL), set inside the page so nothing is fetched. -->
<style>${css}</style><style>${fonts}</style></head>
<body class="${p}">
${R("shell.html")}<aside id="notes" aria-label="Design notes" hidden></aside><aside id="seven" aria-label="The 7 steps" hidden></aside><div id="live" class="sr" aria-live="polite"></div>
<script>
"use strict";
/* core start: the same in a, b and c */
${core}/* core end */
${R(p+".js")}</script></body></html>
`);}
