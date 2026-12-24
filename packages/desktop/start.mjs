// What "Ivaldi CAD.cmd" runs. It gets the folder ready, then hands over to launch.mjs, which cannot even be imported
// until the @gerarden-cad packages are linked: a ZIP or an installer cannot carry those links, so they are made here.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const packaged = fs.existsSync(path.join(ROOT, ".ivaldi-offline"));
const installed = fs.existsSync(path.join(ROOT, ".ivaldi-installed"));

function linkPackages() {
  const { packages } = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"));
  for (const [name, entry] of Object.entries(packages)) {
    if (!entry.link) continue;
    const link = path.join(ROOT, name), target = path.join(ROOT, entry.resolved);
    const linked = () => path.relative(fs.readlinkSync(link), target) === "";
    fs.mkdirSync(path.dirname(link), { recursive: true });
    // The folder may have been moved since the last start, which leaves the links pointing at the old place.
    try { if (linked()) continue; fs.unlinkSync(link); } catch (e) { if (e.code !== "ENOENT") throw e; }
    // A second double-click may have made the same link a moment ago.
    try { fs.symlinkSync(target, link, "junction"); } catch (e) { if (e.code !== "EEXIST" || !linked()) throw e; }
  }
}

try {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) throw new Error("Install Node.js 22.18 or newer from nodejs.org.");
  if (packaged) {
    for (const file of ["index.html", "app.js", "style.css", "favicon.svg", "worker.js"]) {
      if (!fs.existsSync(path.join(ROOT, "packages/app/dist", file))) {
        throw new Error(installed ? "The installed app is incomplete. Run Ivaldi CAD Setup again." : "The offline package is incomplete. Extract the whole ZIP again.");
      }
    }
    linkPackages();
  } else if (!fs.existsSync(path.join(ROOT, "node_modules/esbuild/package.json"))) {
    throw new Error("Install the checkout dependencies with npm ci from the repository folder, then launch again.");
  }
  const { main } = await import("./launch.mjs"); // this also reads .env, so IVALDI_DATA is only known after it
  if (packaged && !process.env.IVALDI_DATA?.trim()) {
    // Made before the start: a folder that is not there yet cannot prove a second double-click is the same Ivaldi CAD.
    process.env.IVALDI_DATA = installed ? path.join(process.env.LOCALAPPDATA, "Ivaldi CAD", "data") : path.join(ROOT, "data");
    fs.mkdirSync(process.env.IVALDI_DATA, { recursive: true });
  }
  await main({ rebuild: !packaged });
} catch (e) { console.error(`Ivaldi CAD could not start: ${e.message}`); process.exitCode = 1; }
