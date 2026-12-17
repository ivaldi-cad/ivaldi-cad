// Serve Ivaldi CAD on loopback and open the default browser. Windows users double-click "Ivaldi CAD.cmd".
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ENTRY = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(ENTRY), "../..");
const DIST = path.join(ROOT, "packages/app/dist");
const OFFLINE = path.join(ROOT, ".ivaldi-offline");
const INSTALLED = path.join(ROOT, ".ivaldi-installed");
// The same .env that npm run app reads (IVALDI_DATA, IVALDI_BACKUP, PORT); a value already in the environment wins.
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e?.code !== "ENOENT") throw e; }

/** Starts the server, or, if Ivaldi CAD already runs on that port, says so: two copies must never share the data folder. */
async function listen(port) {
  const { start } = await import("../server/src/server.ts");
  try { const server = await start(port); return { server, url: `http://127.0.0.1:${server.address().port}` }; } catch (e) {
    if (e?.code !== "EADDRINUSE") throw e;
    const url = `http://127.0.0.1:${port}`;
    // one 3 second deadline covers the headers and the body, so a program that never finishes answering cannot hang the launcher
    const page = await fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).catch(() => "");
    if (!page.includes("Ivaldi CAD")) throw new Error(`Port ${port} is in use by another program. Set PORT in .env to a free port and try again.`);
    return { server: null, url };
  }
}

function openBrowser(url) {
  const windows = process.platform === "win32";
  const command = windows ? process.env.ComSpec || "cmd.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = windows ? ["/d", "/c", "start", '""', url] : [url];
  const fallback = () => console.log(`Open ${url} in your browser.`);
  spawn(command, args, { stdio: "ignore", detached: true, windowsHide: true, windowsVerbatimArguments: windows })
    .on("error", fallback)
    .on("exit", (code) => { if (code) fallback(); })
    .unref();
}

function prepareOfflinePackage() {
  const { packages } = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"));
  for (const [name, workspace] of Object.entries(packages)) {
    if (!workspace.link) continue;
    const link = path.join(ROOT, name);
    const target = path.join(ROOT, workspace.resolved);
    fs.mkdirSync(path.dirname(link), { recursive: true });
    // ZIP files cannot carry Windows junctions. Recreate them if the extracted folder has moved.
    try {
      if (path.relative(fs.readlinkSync(link), target) === "") continue;
      fs.unlinkSync(link);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    try { fs.symlinkSync(target, link, "junction"); } catch (error) {
      if (error.code !== "EEXIST" || path.relative(fs.readlinkSync(link), target) !== "") throw error;
    }
  }
}

/** { server, url }; server is null when Ivaldi CAD was already running there (the browser is pointed at it). */
export async function launch({ port = Number(process.env.PORT ?? 5178), open = true, rebuild = false } = {}) {
  if (fs.existsSync(OFFLINE)) {
    for (const file of ["index.html", "app.js", "style.css", "favicon.svg", "worker.js"]) {
      if (!fs.existsSync(path.join(DIST, file))) {
        throw new Error(fs.existsSync(INSTALLED) ? "The installed app is incomplete. Run Ivaldi CAD Setup again." : "The offline package is incomplete. Extract the whole ZIP again.");
      }
    }
    prepareOfflinePackage();
  } else {
    if (!fs.existsSync(path.join(ROOT, "node_modules/esbuild/package.json"))) {
      throw new Error("Install the checkout dependencies with npm ci from the repository folder, then launch again.");
    }
    // Rebuild a checkout on a normal start so it reflects source changes.
    if (rebuild || !fs.existsSync(path.join(DIST, "index.html"))) {
      console.log("Building the app (up to a minute the first time)...");
      const { buildApp } = await import("../app/build.mjs");
      await buildApp();
    }
  }
  const { server, url } = await listen(port);
  if (open) openBrowser(url);
  return { server, url };
}

if (process.argv[1] === ENTRY) {
  try {
    const [major, minor] = process.versions.node.split(".").map(Number);
    if (major < 22 || (major === 22 && minor < 18)) throw new Error("Install Node.js 22.18 or newer from nodejs.org.");
    if (fs.existsSync(INSTALLED) && !process.env.IVALDI_DATA?.trim()) {
      process.env.IVALDI_DATA = path.join(process.env.LOCALAPPDATA, "Ivaldi CAD", "data");
    }
    const { server, url } = await launch({ rebuild: true, open: !process.argv.includes("--no-browser") });
    console.log(server ? `Ivaldi CAD is running at ${url}\nKeep this window open while you work. Close it to stop.` : `Ivaldi CAD is already running at ${url}. Opened it; this window can close.`);
  } catch (e) { console.error(`Ivaldi CAD could not start: ${e.message}`); process.exitCode = 1; }
}
