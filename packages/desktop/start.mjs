// What "Ivaldi CAD.cmd" runs. It gets the folder ready, then hands over to launch.mjs, which cannot even be imported
// until the @gerarden-cad packages are linked: a ZIP or an installer cannot carry those links, so they are made here.
import fs from "node:fs";
import path from "node:path";
import util from "node:util"; // whole: an old Node has no parseEnv, and has to get as far as the message that says so

const ROOT = path.resolve(import.meta.dirname, "../..");
const marker = path.join(ROOT, ".ivaldi-installed");
// What the installer wrote there is the test copy's name and port (copies.mjs); the real copy's marker is empty.
const installed = fs.existsSync(marker) && { name: "Ivaldi CAD", ...JSON.parse(fs.readFileSync(marker, "utf8") || "{}") };
const LIST = ".ivaldi-offline", offline = fs.existsSync(path.join(ROOT, LIST)), packaged = offline || !!installed;

/** The ports the test copy must leave alone: the real copy's usual one, and the one it is set to. */
async function realPorts(outside) {
  const { REAL } = await import("./copies.mjs");
  let own;
  // shortcut: a real copy installed in a folder of the person's own choice is not looked at, ask Windows where it is when someone does that and gives it port 5179.
  try { own = util.parseEnv(fs.readFileSync(path.join(process.env.LOCALAPPDATA, "Programs", REAL.name, ".env"), "utf8")).PORT; } catch (e) { if (e.code !== "ENOENT") throw e; }
  return [REAL.port, Number(outside || own || REAL.port)];
}

/** Stops with the name of every kind of part that is not there. The list is the packager's (parts.mjs). */
function lookForParts() {
  // Windows takes a name in other capitals for the same file, and some programs copy it that way.
  const named = process.platform === "win32" ? (name) => name.toLowerCase() : (name) => name;
  // Folder by folder: asking for hundreds of files one at a time takes five times as long.
  const inside = new Map(), there = (file) => {
    const folder = path.dirname(file);
    if (!inside.has(folder)) try { inside.set(folder, new Set(fs.readdirSync(path.join(ROOT, folder)).map(named))); } catch (e) { if (e.code !== "ENOENT") throw e; inside.set(folder, new Set()); }
    return inside.get(folder).has(named(path.basename(file)));
  };
  const gone = (offline ? fs.readFileSync(path.join(ROOT, LIST), "utf8") : LIST).split("\n").filter((file) => file && !there(file)), kinds = {};
  if (!gone.length) return;
  for (const file of gone) kinds[/\.ttf$/.test(file) ? "a font" : file.startsWith("packages/app/dist/") ? "the page" : /\/planegcs\//.test(file) ? "the sketch solver" : /\/replicad/.test(file) ? "the 3D engine" : "a program file"] ??= file;
  const words = Object.entries(kinds).map(([kind, file]) => `${kind} (${file})`), more = gone.length - words.length;
  throw new Error(`a part of it is missing: ${words.join(", ")}${more ? `, and ${more} more ${more > 1 ? "files" : "file"}` : ""}. ${installed ? "Run Ivaldi CAD Setup again." : "Extract the whole ZIP again."}`);
}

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

let done = () => {};
try {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) throw new Error("Install Node.js 22.18 or newer from nodejs.org.");
  if (packaged) {
    lookForParts();
    linkPackages();
  } else if (!fs.existsSync(path.join(ROOT, "node_modules/esbuild/package.json"))) {
    throw new Error("Install the checkout dependencies with npm ci from the repository folder, then launch again.");
  }
  if (installed) {
    // What is set for the whole computer is the real copy's: the test copy only takes these from its own .env.
    const outside = process.env.PORT;
    if (installed.port) for (const key of ["IVALDI_DATA", "IVALDI_BACKUP", "PORT"]) delete process.env[key];
    // This version is in v\<id>. The person's .env stays above every version, so an update or a step back keeps it, and a
    // folder it names from here ("IVALDI_DATA=my designs") is the same one for every version.
    process.chdir(path.join(ROOT, "../.."));
    try { process.loadEnvFile(".env"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    if (installed.port) {
      process.env.PORT ||= String(installed.port);
      if ((await realPorts(outside)).includes(Number(process.env.PORT))) {
        throw new Error(`Port ${process.env.PORT} is the real Ivaldi CAD's. Put another one in ${path.resolve(".env")}, for example PORT=5180.`);
      }
    }
    process.title = installed.name;
  }
  const { sayWhileStarting } = await import("./still-starting.mjs");
  done = sayWhileStarting();
  const { main } = await import("./launch.mjs"); // this also reads .env, so IVALDI_DATA is only known after it
  if (packaged && !process.env.IVALDI_DATA?.trim()) {
    // Made before the start: a folder that is not there yet cannot prove a second double-click is the same Ivaldi CAD.
    process.env.IVALDI_DATA = installed ? path.join(process.env.LOCALAPPDATA, installed.name, "data") : path.join(ROOT, "data");
    fs.mkdirSync(process.env.IVALDI_DATA, { recursive: true });
  }
  const started = await main({ rebuild: !packaged });
  done();
  if (installed?.port) console.log("This is the TEST COPY. Its designs and settings are its own: nothing here changes the real Ivaldi CAD.");
  // Setup reads this: a version that never started is not one to go back to.
  if (installed && started) try { fs.writeFileSync(path.join(ROOT, ".ivaldi-started"), ""); } catch { /* Setup then keeps the version before it. */ }
} catch (e) { done(); console.error(`Ivaldi CAD could not start: ${e.message}`); process.exitCode = 1; }
