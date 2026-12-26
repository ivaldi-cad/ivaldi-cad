// What the packager writes in .ivaldi-offline: every file of the packed program that Ivaldi reads or starts, one on a line.
// start.mjs looks that each is there, so a file that nothing reads must not be on it: a copy without it is a whole one.
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

// Opened by a name that is put together, so no line of code names the file itself. Of the font only its licence is not read.
const OPENED = [/^packages\/app\/dist\/(?!.*\.txt$)/, /^fixtures\/beds\/.*\.design\.json$/, /^fixtures\/consoles\/console\.case\.json$/, /^tools\/fonts\/Barlow-\w+\.ttf$/, /^node_modules\/@esbuild\/[^/]+\/esbuild\.exe$/, /^node_modules\/playwright-core\/browsers\.json$/];
// A file that a line of code names beside itself: a thread, a second program, a picture, the 3D engine, a font of pdfkit's own.
const BESIDE = /import\.meta\.dirname, "([^"]+\.\w+)"|new URL\(["']([^"':]+\.\w+)["'],\s*import\.meta\.url\)|\brequire[$\w]*\(["'](\.[^"']+\.\w+)["']\)/g;

/** The list for the program in this folder, with the workspace packages still linked in its node_modules. */
export async function needed(folder) {
  const found = new Set(["package.json", "package-lock.json"]), is = (file) => fs.existsSync(path.join(folder, file));
  for (const at of ["packages/app/dist", "fixtures", "tools/fonts", "node_modules/@esbuild", "node_modules/playwright-core"]) if (is(at)) for (const name of fs.readdirSync(path.join(folder, at), { recursive: true })) {
    const file = path.posix.join(at, name.replaceAll(path.sep, "/"));
    if (OPENED.some((names) => names.test(file))) found.add(file);
  }
  // From the files that are started: what they import, and what those name beside themselves.
  let next = ["packages/desktop/start.mjs", "tools/shop-files.ts"];
  const asked = new Set();
  while (next.length) {
    const { metafile } = await build({ absWorkingDir: folder, entryPoints: next, bundle: true, write: false, metafile: true, platform: "node", conditions: [], format: "esm", outdir: "out", logLevel: "silent" });
    next = [];
    for (const file of Object.keys(metafile.inputs)) {
      found.add(file);
      const text = fs.readFileSync(path.join(folder, file), "utf8");
      // One that is loaded first in a program it starts, by its name in a package of ours: the rules a shop has on.
      for (const [, name] of text.matchAll(/import\.meta\.resolve\("(@gerarden-cad\/[^"]+)"\)/g)) if (!asked.has(name)) { asked.add(name); next.push(name); }
      for (const [, a, b, c] of text.matchAll(BESIDE)) {
        const named = path.posix.join(path.posix.dirname(file), a ?? b ?? c);
        if (found.has(named) || !is(named)) continue;
        found.add(named);
        if (/\.(ts|[cm]?js)$/.test(named)) next.push(named);
      }
    }
  }
  // Node reads the package.json above a file before the file.
  for (const file of [...found]) {
    let at = path.posix.dirname(file);
    while (at !== "." && !is(`${at}/package.json`)) at = path.posix.dirname(at);
    if (at !== ".") found.add(`${at}/package.json`);
  }
  return [...found].sort().join("\n");
}
