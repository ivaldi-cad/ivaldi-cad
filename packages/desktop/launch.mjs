// Ivaldi CAD on one computer: builds the app if it is not built, starts the local server (127.0.0.1 only, nothing
// hosted) and opens the browser on it. Windows: double-click "Ivaldi CAD.cmd". Needs Node 22 or newer, nothing else.
// shortcut: this opens the app in the default browser; a window of its own (an .exe wrapper) needs software Dave has not OK'd, add when he does.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { buildApp } from "../app/build.mjs";
import { start } from "../server/src/server.ts";
import { backupDir, dataDir } from "../server/src/journal.ts";
import { handleProof, publish, STARTING, verifyListener } from "./reopen.mjs";
import { startingWords, waitsFor } from "./still-starting.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
// The same .env that npm run app reads (IVALDI_DATA, IVALDI_BACKUP, PORT); a value already in the environment wins.
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e?.code !== "ENOENT") throw e; }

const listeners = new Map();

function directoryIdentity(folder) {
  try {
    const canonical = fs.realpathSync.native(folder);
    const stat = fs.statSync(canonical, { bigint: true });
    if (stat.isDirectory() && stat.ino !== 0n) {
      return { canonical, device: stat.dev, inode: stat.ino, created: stat.birthtimeNs };
    }
  } catch { /* Missing or unverifiable roots may start a new listener but cannot prove reuse. */ }
  return null;
}

function sameDirectory(a, b) {
  return !!a && !!b && a.canonical === b.canonical && a.device === b.device &&
    a.inode === b.inode && a.created === b.created;
}

function matchesRoot(bound, requested) {
  if (bound === undefined) return requested === undefined;
  return sameDirectory(bound, requested) && sameDirectory(bound, directoryIdentity(bound.canonical));
}

function stillAtPath(folder, identity) {
  if (folder === undefined) return true;
  const current = directoryIdentity(folder);
  return identity === null ? current === null : sameDirectory(identity, current);
}

function encodeDirectory(identity) {
  return [identity.canonical, String(identity.device), String(identity.inode), String(identity.created)];
}

// Only the launcher's own fixed phrase: any other error can name the storage folders.
const whichCheck = (error) => error?.check ? ` Check that did not pass: ${error.check}.` : "";

const opener = (url) => process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];

/** { server, url }; server is null when Ivaldi CAD was already running there (the browser is pointed at it). */
export async function launch({ port = Number(process.env.PORT ?? 5178), open = true, rebuild = false } = {}) {
  const data = dataDir();
  const backup = backupDir(data);
  const dataIdentity = directoryIdentity(data);
  const backupIdentity = backup === undefined ? undefined : directoryIdentity(backup);
  const verifyRoots = () => {
    if (!stillAtPath(data, dataIdentity) || !stillAtPath(backup, backupIdentity)) {
      throw new Error("The data or backup folder changed while Ivaldi CAD was starting. Check the folders and try again.");
    }
  };
  const liveRoots = () => {
    if (!stillAtPath(data, dataIdentity) || !stillAtPath(backup, backupIdentity) ||
        !matchesRoot(dataIdentity, dataIdentity) || !matchesRoot(backupIdentity, backupIdentity)) return null;
    return [encodeDirectory(dataIdentity), backupIdentity === undefined ? ["off"] : ["on", encodeDirectory(backupIdentity)]];
  };
  const record = { server: null, ready: false, publication: null, liveRoots };
  const settled = Promise.withResolvers();
  record.settled = settled.promise;
  let server = null;
  try {
    server = await start(port, { data: dataIdentity?.canonical ?? data, backup: backupIdentity?.canonical ?? backup }, (req, res) => {
      if (!record.ready) {
        // For a person who opens the page too soon: it says so, and looks again by itself.
        res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", Refresh: "2", Connection: "close", ...STARTING });
        res.end(startingWords());
        return true;
      }
      const actualPort = record.server.address()?.port;
      return handleProof(req, res, record.publication, actualPort, () =>
        record.server.listening && listeners.get(actualPort) === record ? liveRoots() : null);
    });
  } catch (e) {
    if (e?.code !== "EADDRINUSE") throw e;
  }

  const actualPort = server ? server.address().port : port;
  if (server) {
    record.server = server;
    listeners.set(actualPort, record);
    const forget = () => {
      record.ready = false;
      record.publication = null;
      if (listeners.get(actualPort) === record) listeners.delete(actualPort);
    };
    server.once("close", forget);
    server.once("error", forget);
    try {
      verifyRoots();
      // Only the process that bound the socket may rebuild the app.
      if (rebuild || !fs.existsSync(path.join(ROOT, "packages/app/dist/index.html"))) {
        waitsFor("the app to be built");
        console.log("Building the app (up to a minute the first time)...");
        await buildApp();
      }
      verifyRoots();
      if (process.platform === "win32" && liveRoots()) {
        try {
          record.publication = await publish(actualPort, [dataIdentity.canonical, backupIdentity?.canonical], () => {
            if (!server.listening || listeners.get(actualPort) !== record || !liveRoots()) {
              throw new Error("The listener or its storage changed during startup.");
            }
          });
        }
        catch (e) { throw new Error("The private Ivaldi CAD launcher record could not be verified." + whichCheck(e)); }
      }
      verifyRoots();
      if (!server.listening || listeners.get(actualPort) !== record) throw new Error("The Ivaldi CAD listener stopped during startup.");
      record.ready = true;
    } catch (e) {
      forget();
      server.close();
      throw e;
    } finally { settled.resolve(); }
  } else {
    const current = listeners.get(port);
    let verified = false, failed = "";
    try {
      if (liveRoots()) {
        if (current) {
          await current.settled;
          const bound = current.liveRoots();
          const requested = liveRoots();
          verified = current.ready && current.server.listening && listeners.get(port) === current &&
            !!bound && !!requested && JSON.stringify(bound) === JSON.stringify(requested);
        } else if (process.platform === "win32") {
          verified = await verifyListener(port, liveRoots);
        }
      }
    } catch (e) { failed = whichCheck(e); /* Refuse without exposing the storage identities or record. */ }
    if (verified === "starting") throw new Error("Ivaldi CAD is still starting in another window. Wait until that window says it is running, then open it again.");
    if (!verified || !liveRoots()) {
      throw new Error(`Port ${port} is already in use, and that could not be confirmed as Ivaldi CAD on the same data and backup folders. ` +
        "Close every other Ivaldi CAD window, then open it again. Never run two copies on one data folder: change PORT in .env only when no Ivaldi CAD window is open and another program uses this port." + failed);
    }
  }
  const url = `http://127.0.0.1:${actualPort}`;
  if (open) { const [cmd, args] = opener(url); spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => console.log(`Open ${url} in your browser.`)).unref(); }
  return { server, url };
}

/** Starts Ivaldi CAD from a double-click and says in the window what happened. --no-browser leaves the browser alone. True when it started a server of its own. */
export async function main(options) {
  const { server, url } = await launch({ open: !process.argv.includes("--no-browser"), ...options });
  console.log(server ? `Ivaldi CAD is running at ${url}\nKeep this window open while you work. Close it to stop.` : `Ivaldi CAD is already running at ${url}. Opened it; this window can close.`);
  return !!server;
}

if (process.argv[1] === import.meta.filename) {
  try { await main({ rebuild: true }); }
  catch (e) { console.error(`Ivaldi CAD could not start: ${e.message}`); process.exitCode = 1; }
}
