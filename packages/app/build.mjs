// Bundles the app into packages/app/dist (not committed): app.js, index.html, style.css, favicon.svg.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const defaultOut = path.join(here, "dist");

/**
 * Puts a file in dist without ever leaving it empty or half written where a page can read it (found on Dave's PC,
 * 13 Dec 2026: three browser test files build side by side, and a page that loaded app.js while another build rewrote it
 * got nothing). The same bytes are left alone; new bytes go to a file of their own, then take the name in one step.
 */
function put(file, bytes) {
  try { if (fs.readFileSync(file).equals(bytes)) return; } catch { /* not there yet */ }
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, bytes);
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      // Windows refuses the swap while a reader has the file open: wait a moment and try again.
      if (i >= 50 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) { fs.rmSync(tmp, { force: true }); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}
/** style.css is the files of src/styles in name order (a later file beats an earlier one); a lane adds its own file, never lines to another's. */
export const styleText = () => {
  const dir = path.join(here, "src/styles");
  return fs.readdirSync(dir).filter((f) => f.endsWith(".css")).sort().map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("");
};
export async function buildApp({ minify = true, out = defaultOut } = {}) {
  fs.mkdirSync(out, { recursive: true });
  const r = await esbuild.build({
    entryPoints: [path.join(here, "src/main.tsx")], bundle: true, format: "esm", target: "es2022",
    outfile: path.join(out, "app.js"), jsx: "automatic", jsxImportSource: "preact", minify, sourcemap: false,
    metafile: true, logLevel: "warning", write: false,
  });
  // The worker that builds the piece off the page (UI step 5), bundled on its own.
  const w = await esbuild.build({
    entryPoints: [path.join(here, "src/worker.ts")], bundle: true, format: "esm", target: "es2022",
    outfile: path.join(out, "worker.js"), minify, sourcemap: false, metafile: true, logLevel: "warning", write: false,
  });
  for (const o of [...r.outputFiles, ...w.outputFiles]) put(o.path, Buffer.from(o.contents));
  for (const f of ["index.html", "favicon.svg"]) put(path.join(out, f), fs.readFileSync(path.join(here, "src", f)));
  put(path.join(out, "style.css"), Buffer.from(styleText()));
  return { bytes: fs.statSync(path.join(out, "app.js")).size, workerBytes: fs.statSync(path.join(out, "worker.js")).size, appInputs: Object.keys(r.metafile.inputs), inputs: [...new Set([...Object.keys(r.metafile.inputs), ...Object.keys(w.metafile.inputs)])] };
}
if (process.argv[1] === import.meta.filename) {
  const { bytes, workerBytes } = await buildApp();
  console.log(`app built: ${(bytes / 1024).toFixed(0)} KB, its build worker ${(workerBytes / 1024).toFixed(0)} KB`);
}
