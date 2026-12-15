// Ivaldi CAD on one computer: builds the app if it is not built, starts the local server (127.0.0.1 only, nothing
// hosted) and opens the browser on it. Windows: double-click "Ivaldi CAD.cmd". Needs Node 22 or newer, nothing else.
// shortcut: this opens the app in the default browser; a window of its own (an .exe wrapper) needs software Dave has not OK'd, add when he does.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { buildApp } from "../app/build.mjs";
import { start } from "../server/src/server.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
// The same .env that npm run app reads (IVALDI_DATA, IVALDI_BACKUP, PORT); a value already in the environment wins.
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e?.code !== "ENOENT") throw e; }

/** Starts the server, or, if Ivaldi CAD already runs on that port, says so: two copies must never share the data folder. */
async function listen(port) {
  try { const server = await start(port); return { server, url: `http://127.0.0.1:${server.address().port}` }; } catch (e) {
    if (e?.code !== "EADDRINUSE") throw e;
    const url = `http://127.0.0.1:${port}`;
    // one 3 second deadline covers the headers and the body, so a program that never finishes answering cannot hang the launcher
    const page = await fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).catch(() => "");
    if (!page.includes("Ivaldi CAD")) throw new Error(`Port ${port} is in use by another program. Set PORT in .env to a free port and try again.`);
    return { server: null, url };
  }
}

const opener = (url) => process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];

/** { server, url }; server is null when Ivaldi CAD was already running there (the browser is pointed at it). */
export async function launch({ port = Number(process.env.PORT ?? 5178), open = true, rebuild = false } = {}) {
  // rebuild: a new start must not serve an older build left in dist after the source changed
  if (rebuild || !fs.existsSync(path.join(ROOT, "packages/app/dist/index.html"))) { console.log("Building the app (up to a minute the first time)..."); await buildApp(); }
  const { server, url } = await listen(port);
  if (open) { const [cmd, args] = opener(url); spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => console.log(`Open ${url} in your browser.`)).unref(); }
  return { server, url };
}

if (process.argv[1] === import.meta.filename) {
  try {
    const { server, url } = await launch({ rebuild: true });
    console.log(server ? `Ivaldi CAD is running at ${url}\nKeep this window open while you work. Close it to stop.` : `Ivaldi CAD is already running at ${url}. Opened it; this window can close.`);
  } catch (e) { console.error(`Ivaldi CAD could not start: ${e.message}`); process.exitCode = 1; }
}
