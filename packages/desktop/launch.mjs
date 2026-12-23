// Ivaldi CAD on one computer: builds the app if it is not built, starts the local server (127.0.0.1 only, nothing
// hosted) and opens the browser on it. Windows: double-click "Ivaldi CAD.cmd". Needs Node 22 or newer, nothing else.
// shortcut: this opens the app in the default browser; a window of its own (an .exe wrapper) needs software Dave has not OK'd, add when he does.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { buildApp } from "../app/build.mjs";
import { portSetting, start } from "../server/src/server.ts";
import { backupDir, dataDir } from "../server/src/journal.ts";
import { handleProof, publish, STARTING, verifyListener } from "./reopen.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
// The same .env that npm run app reads (IVALDI_DATA, IVALDI_BACKUP, PORT); a value already in the environment wins.
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e?.code !== "ENOENT") throw e; }

const listeners = new Map();

/** A folder as it is on disk; undefined when nothing is there yet, null when it cannot be told for sure. */
function directoryIdentity(folder) {
  try {
    const canonical = fs.realpathSync.native(folder);
    const stat = fs.statSync(canonical, { bigint: true });
    if (stat.isDirectory() && stat.ino !== 0n) {
      return { canonical, device: stat.dev, inode: stat.ino, created: stat.birthtimeNs };
    }
  } catch (e) { if (e?.code === "ENOENT") return undefined; }
  return null; // An unverifiable root may start a new listener but cannot prove reuse.
}

function sameDirectory(a, b) {
  return !!a && !!b && a.canonical === b.canonical && a.device === b.device &&
    a.inode === b.inode && a.created === b.created;
}

/** Whether a path is this folder or inside it (mkdir answers with the long form of a Windows path). */
const within = (folder, inside) => {
  const [a, b] = [folder, inside].map(p => path.toNamespacedPath(p).replace(/[\\/]+$/, "") + path.sep);
  return b.startsWith(a);
};

/**
 * One storage folder, held to the one there at launch. A fresh install has none yet: until something is written it is
 * known by its path, then by the folder that very write made. A folder anybody else made first may not be the one the
 * work went to, so once this copy has seen it here it is never proved, not even gone again. live() is what proves it to
 * another copy, null when it cannot.
 */
function storageRoot(folder) {
  let bound = directoryIdentity(folder);
  const same = () => {
    const now = directoryIdentity(folder);
    if (bound === undefined && now !== undefined) { bound = null; return false; }
    return bound ? sameDirectory(bound, now) && sameDirectory(bound, directoryIdentity(bound.canonical)) : bound === now;
  };
  return {
    folder: bound?.canonical ?? folder,
    same,
    look() { if (bound === undefined) same(); },
    writing(dir, made) {
      if (bound === undefined && within(folder, dir)) bound = made && within(made, folder) && directoryIdentity(folder) || null;
    },
    live() {
      if (!same() || bound === null) return null;
      return bound ? [bound.canonical, String(bound.device), String(bound.inode), String(bound.created)] : ["missing", folder];
    },
  };
}

const opener = (url) => process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];

/** { server, url }; server is null when Ivaldi CAD was already running there (the browser is pointed at it). */
export async function launch({ port = portSetting(process.env.PORT), open = true, rebuild = false } = {}) {
  const dataFolder = dataDir();
  const backupFolder = backupDir(dataFolder);
  const data = storageRoot(dataFolder);
  const backup = backupFolder === undefined ? undefined : storageRoot(backupFolder);
  const liveRoots = () => {
    const roots = [data.live(), backup ? backup.live() : ["off"]];
    return roots.every(Boolean) ? roots : null;
  };
  const verifyRoots = () => {
    if (!data.same() || backup && !backup.same()) {
      throw new Error("The data or backup folder changed while Ivaldi CAD was starting. Check the folders and try again.");
    }
  };
  const record = { server: null, ready: false, publication: null, liveRoots };
  const settled = Promise.withResolvers();
  record.settled = settled.promise;
  let server = null;
  try {
    // Each request asks for the data folder right before it reads it: look at it then, so none it showed is forgotten.
    server = await start(port, { get data() { data.look(); return data.folder; }, backup: backup?.folder,
      writing: (dir, made) => { data.writing(dir, made); backup?.writing(dir, made); } }, (req, res) => {
      if (!record.ready) {
        res.writeHead(503, { "Content-Length": 0, Connection: "close", ...STARTING });
        res.end();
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
        console.log("Building the app (up to a minute the first time)...");
        await buildApp();
      }
      verifyRoots();
      if (process.platform === "win32" && liveRoots()) {
        try {
          record.publication = await publish(actualPort, [data.folder, backup?.folder], () => {
            if (!server.listening || listeners.get(actualPort) !== record || !liveRoots()) {
              throw new Error("The listener or its storage changed during startup.");
            }
          });
        }
        catch { throw new Error("The private Ivaldi CAD launcher record could not be verified."); }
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
    let verified = false;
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
    } catch { /* Refuse without exposing the storage identities or record. */ }
    if (verified === "starting") throw new Error("Ivaldi CAD is still starting in another window. Wait until that window says it is running, then open it again.");
    if (!verified || !liveRoots()) {
      throw new Error(`Port ${port} is already in use, and that could not be confirmed as Ivaldi CAD on the same data and backup folders. ` +
        "Close every other Ivaldi CAD window, then open it again. Never run two copies on one data folder: change PORT in .env only when no Ivaldi CAD window is open and another program uses this port.");
    }
  }
  const url = `http://127.0.0.1:${actualPort}`;
  if (open) { const [cmd, args] = opener(url); spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => console.log(`Open ${url} in your browser.`)).unref(); }
  return { server, url };
}

if (process.argv[1] === import.meta.filename) {
  try {
    const { server, url } = await launch({ rebuild: true });
    console.log(server ? `Ivaldi CAD is running at ${url}\nKeep this window open while you work. Close it to stop.` : `Ivaldi CAD is already running at ${url}. Opened it; this window can close.`);
  } catch (e) { console.error(`Ivaldi CAD could not start: ${e.message}`); process.exitCode = 1; }
}
