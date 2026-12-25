// Local server for the app (HANDOFF 5.2). Serves the bundled app and the design
// files. Listens on 127.0.0.1 only: nothing here is reachable from another
// computer, and nothing is hosted anywhere (D4).
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { timeline } from "./timeline.ts";
import { solidsOf } from "./solids.ts";
import { asker, Closed, inLine, saving, shut } from "./modeller.ts";
import { SCHEMA, checkSketch, type DrawnSketch, bar, bedPlatform, checkKept, consoleCase, Refusal, safeName, tableConference, tableLeg, type Design } from "@gerarden-cad/core";
import { dataDir, hashOf, history, jobName, listenerFolders, plainOf, readJournal, type Entry, type StorageFolders } from "./journal.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const DIST = path.join(ROOT, "packages/app/dist");
const GOLDENS = path.join(ROOT, "fixtures/beds");
const CONSOLES = path.join(ROOT, "fixtures/consoles");

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };

const sample = (item: string, params: Record<string, unknown>): Design => ({
  schema: SCHEMA, customer: "House template", job: "Sample", item, version: "v1", qty: 1, template: bedPlatform.ID, params, overrides: [],
});

/** Every design the app can open: the golden bed design files, the platform bed samples, then the golden consoles (case.console@1, Dave 8 Dec 2026), then the conference table. */
export function designs(): { name: string; design: unknown; saved?: string; print?: string; cannotOpen?: true }[] {
  const out = fs.readdirSync(GOLDENS).filter((f) => f.endsWith(".design.json")).sort().map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(GOLDENS, f), "utf8")) as Design;
    return { name: `${d.customer}: ${d.item} ${d.version} (picket)`, design: d };
  });
  for (const size of ["king", "queen"]) out.push({ name: `Platform bed, ${size} (house template)`, design: sample(`Platform ${size}`, { size, finish: "black-matte" }) });
  // The console golden holds the case parameters and where each came from; the design is made from them here.
  const CLIENT_D: Design = {
    schema: SCHEMA, customer: "Client D", job: "Fixture console", item: "Console", version: "v3 r7", qty: 1, template: consoleCase.ID,
    params: (JSON.parse(fs.readFileSync(path.join(CONSOLES, "console.case.json"), "utf8")) as { params: Record<string, unknown> }).params, overrides: [],
  };
  out.push({ name: `${CLIENT_D.customer}: ${CLIENT_D.item} ${CLIENT_D.version} (console)`, design: CLIENT_D });
  // The conference table (table.conference@1, DECISIONS 2026-12-09), 10 ft in black.
  out.push({ name: "Conference table, 10 ft (house template)", design: { ...sample("Conference 10ft", { size: "10ft", finish: "black-matte" }), template: tableConference.ID } });
  // Client E's master vanity wall v2 (signed 8 Dec), as Dave picked it on 8 and 9 Dec: the vanity with the client's sinks and
  // its drawers to R37, and the wall unit behind it (mirror doors, cubbies, the plain crown as drawn).
  const sink = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 }, about: "front overflow, no faucet hole" };
  const CLIENT_E: Design = {
    schema: SCHEMA, customer: "Client E", job: "Master Vanity Wall", item: "Vanity Wall", version: "v2", qty: 1, template: consoleCase.ID, overrides: [],
    params: {
      W: 77, D: 24, H: 36, gusset_x: [5, 38.5, 72], finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5", side_panels: "wood", back: "open", dividers: true,
      bays: [{ w: 23, door: { hinge: "L" }, sink }, { w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } }, { w: 23, door: { hinge: "R" }, sink }],
      wall_unit: { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] },
    },
  };
  out.push({ name: `${CLIENT_E.customer}: ${CLIENT_E.item} ${CLIENT_E.version} (vanity and wall unit)`, design: CLIENT_E });
  // Client C's wet bar v8 (case.bar@1, switched on 12 Dec 2026), her three choices on, her fridge and freezer on the room
  // floor (core test client-c-bar.ts holds the same; the server test checks they agree).
  const CLIENT_C: Design = {
    schema: SCHEMA, customer: "Client C", job: "Wet Bar", item: "Wet Bar 82x30x36", version: "v8", qty: 1, template: bar.ID, overrides: [],
    params: {
      W: 82, D: 30, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "hrpo", back: "closed", dividers: true, top_flush_ends: true, no_toe: true,
      bays: [
        { w: 24.5, appliance: { kind: "fridge", model: "XO XOU24BCGSX", w: 24, h: 34.25, on_floor: true } },
        { w: 25, door: { hinge: "R", boxes: [{ fill: "mesh", h: 30 }], handle: "none" } },
        { w: 24.5, appliance: { kind: "freezer", model: "Summit", w: 23.625, h: 34, on_floor: true } },
      ],
    },
  };
  out.push({ name: `${CLIENT_C.customer}: ${CLIENT_C.item} ${CLIENT_C.version} (bar)`, design: CLIENT_C });
  // The house nightstand and low dresser (Dave's pick 5, provisional, 9 Dec night), at the house sizes and drawers of
  // dressers-and-nightstands.md and the showroom prints: 24 x 18 x 24 with drawers 6-1/2 over 11 (faces 14-1/2 wide), and
  // 60 x 18 x 30 with two columns of 6-1/2, 6-1/2, 10 (faces 24-1/2 wide). The back is per job; these show it closed.
  const house = (item: string, params: Record<string, unknown>): Design => ({ ...sample(item, params), template: consoleCase.ID });
  out.push({ name: "Nightstand, 24 x 18 x 24 (house design)", design: house("Nightstand", { W: 24, D: 18, H: 24, side_panels: "wood", back: "closed", bays: [{ w: 14, drawers: { faces: [6.5, 11] } }] }) });
  out.push({ name: "Low dresser, 60 x 18 x 30 (house design)", design: house("Low Dresser", {
    W: 60, D: 18, H: 30, side_panels: "wood", back: "closed", dividers: true, bays: [{ w: 24, drawers: { faces: [6.5, 6.5, 10] } }, { w: 24, drawers: { faces: [6.5, 6.5, 10] } }],
  }) });
  // The house tall dresser, 36 x 18 x 55 (earlier and showroom prints), split sides, and five drawers grown to fill the
  // opening under the house 1x1 rails, shortest on top (R37): 7, 7-1/2, 8-1/2, 10, 14. Dave picked this on 10 Dec ("Grow the
  // drawers") over an earlier model's 2" drawer rails with drawers 7, 7, 7, 8-1/2, 12-1/2.
  out.push({ name: "Tall dresser, 36 x 18 x 55 (house design)", design: house("Tall Dresser", {
    W: 36, D: 18, H: 55, side_panels: "wood", back: "closed", side_split: true, bays: [{ w: 26, drawers: { faces: [7, 7.5, 8.5, 10, 14] } }],
  }) });
  // The leg tables (table.leg@1, DECISIONS 2026-12-11, Leg tables 1 to 7) at each kind's house size and lower level.
  for (const [kind, words] of [["coffee", "Coffee table, 48 x 24 x 18"], ["end", "End table, 24 x 24 x 21-1/2"], ["sofa", "Sofa table, 120 x 16 x 35"]] as const) {
    out.push({ name: `${words} (house template)`, design: { ...sample(`${words.split(",")[0]}`, { kind }), template: tableLeg.ID } });
  }
  const { good, bad } = savedFiles();
  return [...out, ...good, ...bad];
}

/**
 * The designs saved in the data folder (designs/<customer>/<job>/*.json: the app's Save and "ivaldi new" and "set"
 * write there), oldest job first and each job's versions in order. saved is the file's place in the data folder, and print the
 * fingerprint of what it held: a page sends both back with a question about the file (asOpened).
 * bad: the files there that cannot be opened (damaged, or from a newer Ivaldi), by name with the reason; never touched (E18).
 */
function savedFiles(): { good: { name: string; design: Design; saved: string; print: string }[]; bad: { name: string; design: object; saved: string; cannotOpen: true }[] } {
  const root = path.join(dataDir(), "designs");
  const bad: ReturnType<typeof savedFiles>["bad"] = [];
  if (!fs.existsSync(root)) return { good: [], bad };
  const out: { name: string; design: Design; saved: string; print: string; at: number }[] = [];
  const walk = (dir: string, depth: number) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory() && depth < 3) walk(f, depth + 1);
      else if (e.isFile() && e.name.toLowerCase().endsWith(".json")) {
        const saved = path.relative(dataDir(), f).split(path.sep).join("/");
        let raw: unknown;
        try {
          raw = JSON.parse(fs.readFileSync(f, "utf8"));
          const d = checkKept(raw);
          out.push({ name: `${d.customer}: ${d.item} ${d.version} (saved)`, design: d, saved, print: hashOf(raw), at: fs.statSync(f).mtimeMs });
        } catch (err) {
          const [customer] = path.relative(root, dir).split(path.sep);
          bad.push({ name: `${customer ? `${customer}: ` : ""}${e.name.slice(0, -".json".length)} (cannot be opened here: ${whyNot(raw, err)})`, design: {}, saved, cannotOpen: true });
        }
      }
    }
  };
  walk(root, 0);
  return { good: out.sort((a, b) => a.at - b.at).map(({ at: _, ...x }) => x), bad };
}
const saved = () => savedFiles().good;

/** The file is not the one the page has open: another program changed it, or the page did not say which one it has. */
class Changed extends Refusal {
  constructor(then: string) { super(`This file has changed since you opened it. Open it again, then ${then}.`); }
}
/** What a page says of a saved version it asks about: its place in the data folder, and the fingerprint the list gave with it. */
interface Asked { saved?: unknown; print?: unknown }
/** The saved version a page has open, and the file as it reads now; refused when that is not what the page has. */
function asOpened(o: Asked, first: string, then: string): { design: Design; text: string; name: string; print: string } {
  const entry = saved().find((d) => d.saved === o.saved);
  if (!entry) throw typeof o.print === "string" ? new Changed(then) : new Refusal(first);
  let text: string, print: string;
  try { text = fs.readFileSync(path.join(dataDir(), ...entry.saved.split("/")), "utf8"); print = hashOf(JSON.parse(text)); } catch { throw new Changed(then); }
  if (print !== o.print || print !== entry.print) throw new Changed(then);
  return { design: entry.design, text, name: path.basename(entry.saved), print };
}
/** Works from a copy of the file that was looked at, so what comes out is of that one whatever happens to the file meanwhile. */
async function fromCopy<T>(f: { text: string; name: string }, work: (file: string) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-open-")), file = path.join(dir, f.name);
  try { fs.writeFileSync(file, f.text); return await work(file); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/** A refusal, with a word for the page when the file has changed: it reads the list again. */
const refusal = (e: Refusal) => ({ ok: false, refusal: e.message, ...(e instanceof Changed ? { changed: true } : {}) });

/** Why a saved file cannot be opened, in words. */
function whyNot(raw: unknown, err: unknown): string {
  if (err instanceof SyntaxError) return "the file is damaged";
  if (!(err instanceof Refusal)) return `the file could not be read, ${(err as NodeJS.ErrnoException).code ?? "no reason given"}`;
  const at = (s: unknown) => Number(/^gerarden-cad\/design@(\d+)$/.exec(String(s))?.[1]);
  return at((raw as { schema?: unknown } | null)?.schema) > at(SCHEMA) ? "it was saved by a newer Ivaldi CAD" : err.message.replace(/\.$/, "");
}

const HOUSE = "House template";

type DesignRecord = { design?: Design; sha256?: string; from?: { version?: string; sha256?: string } };

/** This evidence is optional. An unreadable, incomplete or legacy record cannot change the Save outcome. */
function linkedJobRecord(design: Design): Entry[] {
  try {
    const { entries, bad, chain } = readJournal(jobName(design));
    return chain.ok && !bad.length ? entries : [];
  } catch {
    return [];
  }
}

/** Prove the latest recorded revision descends from the exact source, without trusting version labels or file dates. */
function interveningRevision(source: Design): { latest: string; cursor: number; tail: string } | undefined {
  const entries = linkedJobRecord(source);
  const tail = entries.at(-1);
  if (!tail?.prev) return;
  const sourceHash = hashOf(source);
  const lineage = new Map<string, string>();
  const recorded = new Set<string>();
  let latest: { version: string; sha256: string } | undefined;
  for (const entry of entries) {
    if (entry.kind !== "design" || entry.item !== source.item) continue;
    const record = entry.data as DesignRecord | null;
    const d = record?.design;
    if (d?.customer !== source.customer || d?.job !== source.job || d?.item !== source.item) continue;
    if (!entry.prev || !record?.sha256 || entry.version !== d.version || record.sha256 !== hashOf(d)) return;
    const { sha256, from } = record;
    recorded.add(sha256);
    const hasParent = from?.version && from.sha256 && lineage.get(from.sha256) === from.version;
    latest = hasParent ? { version: entry.version, sha256 } : undefined;
    if (hasParent || (sha256 === sourceHash && entry.version === source.version)) lineage.set(sha256, entry.version);
  }
  if (!latest || latest.version === source.version) return;
  try {
    const available = saved().filter(({ design: d }) =>
      same(d.customer, source.customer) && same(d.job, source.job) && same(d.item, source.item))
      .map(({ design }) => hashOf(design));
    // A hand-copied file or a missing latest file makes the catalogue's order uncertain.
    if (available.includes(latest.sha256) && available.every((hash) => recorded.has(hash))) {
      return { latest: latest.version, cursor: entries.length, tail: hashOf(tail) };
    }
  } catch {
    // The notice is optional even if the catalogue cannot be read.
  }
}

/** The new design must immediately follow the snapshot, with the same source and actual saved contents. */
function confirmedSave(source: Design, saved: unknown, prior: { cursor: number; tail: string }): boolean {
  const entries = linkedJobRecord(source);
  const entry = entries[prior.cursor];
  const record = entry?.data as DesignRecord | null | undefined;
  return entry?.kind === "design" && entry.item === source.item && hashOf(entries[prior.cursor - 1]) === prior.tail
    && record?.from?.version === source.version && record.from.sha256 === hashOf(source) && record.sha256 === hashOf(saved);
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Every version one customer, job and item already has (QA 12 Dec 2026, BUG-10): in the design list (the house templates
 * and the designs saved in the data folder) and in the job's own record, oldest first. A new design from scratch,
 * or a house template saved for a customer, starts at v1, so it may not take a customer, job and item that has one.
 */
export function versionsOf(customer: string, job: string, item: string): string[] {
  if (!customer.trim() || !job.trim() || !item.trim()) return [];
  const name = jobName({ customer: customer.trim(), job: job.trim() });
  const found = new Set<string>();
  for (const e of designs()) {
    const d = e.design as Partial<Design>;
    if (d.customer && d.job && d.item && d.version && same(d.customer, customer) && same(d.job, job) && same(d.item, item)) found.add(d.version);
  }
  try {
    for (const e of history(name)) if (e.kind === "design" && same(e.item, item)) found.add(e.version);
  } catch (err) { if (!(err instanceof Refusal)) throw err; } // no job record can have that name
  return [...found].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

/** "Coffee table already has v1 to v3 for this job; open the latest, or give the new one its own item name." */
export function alreadyHas(item: string, list: string[]): string {
  const said = list.length === 1 ? list[0] : list.length === 2 ? `${list[0]} and ${list[1]}` : `${list[0]} to ${list[list.length - 1]}`;
  return `${item.trim()} already has ${said} for this job; ${list.length === 1 ? "open it" : "open the latest"}, or give the new one its own item name.`;
}

/** Answers in plain words, unless an answer has already started. */
function fail(res: http.ServerResponse, status: number, words: string): void {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }).end(words);
}

const ON_THIS_COMPUTER = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const SECURITY_HEADERS: [string, string][] = [
  ["content-security-policy", "default-src 'self'; img-src 'self' data: blob:; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"],
  ["x-content-type-options", "nosniff"],
  ["referrer-policy", "no-referrer"],
  ["x-frame-options", "DENY"],
];

/**
 * Answers one request. A fault in one request is answered (400 for an address
 * that cannot be read, 500 otherwise) and never stops the server (QA 2026-12-09, M1).
 */
export function handler(req: http.IncomingMessage, res: http.ServerResponse): void {
  // Every answer carries the security headers (security review 2026-12-12, finding 5): the page may load only its own
  // files, may not be shown inside another site's page, and sends no address to other sites.
  for (const [k, v] of SECURITY_HEADERS) res.setHeader(k, v);
  // Every request, GET included, must be addressed to this computer (finding 3): a web page elsewhere that re-points its
  // own name at 127.0.0.1 ("DNS rebinding") is refused before it can read the design list or a picture.
  if (!ON_THIS_COMPUTER.test(req.headers.host ?? "")) { fail(res, 403, "Ivaldi CAD answers only the app on this computer."); return; }
  try {
    answer(req, res);
  } catch (err) {
    if (err instanceof URIError) fail(res, 400, "That web address cannot be read (it has a broken % code in it). Check the address and try again.");
    else {
      console.error(`Ivaldi CAD server: a request for ${req.url} failed: ${(err as Error)?.message ?? String(err)}`);
      const told = plainOf(err);
      fail(res, 500, told ? `${told.todo}. ${told.why} If it keeps happening, tell Dave.` : "Something went wrong answering that request. Try again; if it keeps happening, tell Dave.");
    }
  }
}

function answer(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "POST" && url.pathname === "/api/save") { saving.run(true, save, req, res); return; }
  if (req.method === "POST" && url.pathname === "/api/save/v2") { saving.run(true, save, req, res, true); return; }
  if (req.method === "POST" && url.pathname === "/api/compare") { compare(req, res); return; }
  if (req.method === "POST" && url.pathname === "/api/solve") { solveReq(req, res); return; }
  if (req.method === "POST" && url.pathname === "/api/timeline") { timelineReq(req, res); return; }
  if (req.method === "POST" && url.pathname === "/api/solids") { solidsReq(req, res); return; }
  if (req.method === "POST" && url.pathname === "/api/shop") { shop(req, res); return; }
  if (req.method === "POST" && url.pathname === "/api/render") { render(req, res); return; }
  if (req.method !== "GET") { res.writeHead(405).end(); return; }
  if (url.pathname === "/api/versions") {
    // The versions a customer, job and item already has, and the refusal in words if it has any (BUG-10).
    const q = (k: string) => url.searchParams.get(k) ?? "";
    const list = versionsOf(q("customer"), q("job"), q("item"));
    json(res, 200, { versions: list, said: list.length ? alreadyHas(q("item"), list) : "" });
    return;
  }
  if (url.pathname === "/api/templates") {
    // Every template's settings, with their kinds, defaults, choices and words, for the Parameters panel (UI step 2).
    void import("@gerarden-cad/cli").then((cli) => json(res, 200, cli.describeTemplates()), (e) => { console.error(`Ivaldi CAD server: the template list could not be read: ${(e as Error)?.message ?? String(e)}`); fail(res, 500, "The template list could not be read. Try again; if it keeps happening, tell Dave."); });
    return;
  }
  if (url.pathname === "/api/picture") {
    // A rendered picture (UI step 4): a .png in the data folder's renders folder, and nothing else. A folder that does not say
    // which design its pictures are of (render) is from before that, and is nobody's: two jobs may have used it.
    const renders = path.join(dataDir(), "renders");
    const f = path.resolve(dataDir(), url.searchParams.get("f") ?? "");
    if (!f.startsWith(renders + path.sep) || path.extname(f).toLowerCase() !== ".png") { res.writeHead(404).end("not found"); return; }
    if (!/ [0-9a-f]{16}$/.test(path.dirname(f)) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("That picture is not there any more. Open its version in Ivaldi and make the pictures again."); return; } // CAD: HTTP status and PRINT_LETTERS
    res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    fs.createReadStream(f).on("error", () => fail(res, 500, "That picture could not be read. Try again.")).pipe(res);
    return;
  }
  if (url.pathname === "/api/shop-run") {
    // What became of a shop run whose answer the page never got. up: how long this server has been here, in seconds, so the page
    // can tell a question that never came from one asked of a server that was started again since.
    const run = runs.get(url.searchParams.get("ask") ?? "");
    json(res, 200, { ok: true, up: process.uptime(), state: run === undefined ? "none" : run ? "done" : "going", ...(run ? { answer: run } : {}) }); // CAD: HTTP status
    return;
  }
  if (url.pathname === "/api/designs") {
    res.writeHead(200, { "content-type": TYPES[".json"]!, "cache-control": "no-store" }).end(JSON.stringify(designs()));
    return;
  }
  const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(DIST, rel);
  if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end("not found"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  const stream = fs.createReadStream(file);
  stream.on("error", (err) => { console.error(`Ivaldi CAD server: could not read ${rel}: ${err.message}`); fail(res, 500, "That file could not be read. Try again."); });
  stream.pipe(res);
}

/** One request body, up to max bytes; more is refused in words, and the rest of it is read and thrown away so the answer can reach the page (audit 2026-12-14, finding 3). */
function body(req: http.IncomingMessage, max: number): Promise<string> {
  return new Promise((ok, no) => {
    let n = 0;
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => { n += c.length; if (n > max) { parts.length = 0; no(new Refusal(`That is too big to send to Ivaldi CAD (over ${max >> 20} MB).`)); } else parts.push(c); }); // a promise settles once, so later chunks are read and dropped
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8")));
    req.on("error", no);
  });
}

const json = (res: http.ServerResponse, status: number, o: unknown) => {
  if (res.headersSent) { res.destroy(); return; }
  if (asker.getStore()?.aborted) res.setHeader("connection", "close"); // a closed server is not left waiting for this connection to idle out
  res.writeHead(status, { "content-type": TYPES[".json"]!, "cache-control": "no-store" }).end(JSON.stringify(o));
};

/**
 * The app's Save (UI step 2, 11 Dec 2026): the design it came from, its changed settings, who and why, written as the
 * next version in the data folder and recorded in the job record, by the very code "ivaldi set" runs. Only this app on
 * this computer may save: the request must come from the page this server served (its Origin and Host), as JSON, so a
 * web page elsewhere cannot write here (no form or link can send it). The answer is JSON: ok, or the refusal in words.
 */
/** True for a request from the page this server served, on this computer, as JSON (Save and Compare): else answered 403. */
function fromThisApp(req: http.IncomingMessage, res: http.ServerResponse, what: string): boolean {
  const host = req.headers.host ?? "";
  if (!ON_THIS_COMPUTER.test(host) || (req.headers.origin && req.headers.origin !== `http://${host}`) || !/^application\/json\b/.test(req.headers["content-type"] ?? "")) {
    json(res, 403, { ok: false, refusal: `${what} is only for the Ivaldi CAD app on this computer.` });
    return false;
  }
  return true;
}

/** The last save of each job that is not answered yet, by its data folder and the name of its record. */
const saves = new Map<string, Promise<void>>();
/** Saves of one job take turns, from their check to their record, in the order they came: a quick check would else put a newer save under an older one. Gives what ends the turn. */
async function turnToSave(job: string): Promise<() => void> {
  const before = saves.get(job);
  let end!: () => void;
  const mine = new Promise<void>((ok) => { end = ok; });
  saves.set(job, mine);
  await before;
  return () => { end(); if (saves.get(job) === mine) saves.delete(job); };
}

async function save(req: http.IncomingMessage, res: http.ServerResponse, removing = false): Promise<void> {
  let writeStarted = false, endTurn = () => {};
  try {
    if (!fromThisApp(req, res, "Saving")) return;
    let raw: string;
    let o: { from?: unknown; params?: unknown; drawn?: unknown; sizes?: unknown; by?: unknown; why?: unknown; first?: unknown; as?: unknown; removeParams?: unknown };
    try {
      raw = await body(req, 1 << 20);
      o = JSON.parse(raw) as typeof o;
    } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not a design to save (it is not JSON)."); }
    if (!o || typeof o !== "object" || Array.isArray(o)) throw new Refusal("That was not a design to save.");
    if (Object.hasOwn(o, "clearedParams") || (!removing && Object.hasOwn(o, "removeParams"))) {
      throw new Refusal("This Save request has override removals in the wrong format.");
    }
    if (removing && (Object.hasOwn(o, "first") || Object.hasOwn(o, "as"))) {
      throw new Refusal("An override can only be removed when saving a new version of an existing design.");
    }
    const by = typeof o.by === "string" ? o.by.trim() : "", why = typeof o.why === "string" ? o.why.trim() : "";
    if (!by || !why) throw new Refusal("Say who is saving and why, in a few words: every version goes in the job record with both.");
    if (!o.params || typeof o.params !== "object" || Array.isArray(o.params)) throw new Refusal("There are no changed settings to save.");
    let old = checkKept(o.from);
    // A design started from scratch is first saved as its own v1; a house template is never changed by a save: it is
    // saved for the customer, job and item it is for, as that job's v1 (QA 12 Dec 2026, BUG-10, Dave the same day).
    let first = o.first === true;
    if (o.as !== undefined) {
      if (old.customer !== HOUSE) throw new Refusal("Only a house template is saved for a customer: this design already has its own customer and job.");
      const as = (o.as && typeof o.as === "object" ? o.as : {}) as Record<string, unknown>;
      const text = (k: string) => (typeof as[k] === "string" ? (as[k] as string).trim() : "");
      const customer = text("customer"), job = text("job"), item = text("item");
      if (!customer || !job || !item) throw new Refusal("Say who the house template is for: the customer, the job and the item. Nothing was written.");
      if (same(customer, HOUSE)) throw new Refusal(`Give the customer's own name: "${HOUSE}" is where the house designs are kept. Nothing was written.`);
      const { drawn: _drawn, ...rest } = old;
      old = checkKept({ ...rest, ...(old.drawn ? { drawn: old.drawn } : {}), customer, job, item, version: "v1" });
      first = true;
    } else if (old.customer === HOUSE && !first) {
      throw new Refusal("This is a house template, and a save never changes one: say who it is for (the customer, the job and the item) and it is saved as their v1. Nothing was written.");
    }
    endTurn = await turnToSave(`${dataDir()}|${jobName(old).toLowerCase()}`);
    // The same first save again, after its answer was lost, is the v1 that is there: saveVersion compares the two (E22).
    const had = first ? versionsOf(old.customer, old.job, old.item) : [];
    const taken = had.length ? `${alreadyHas(old.item, had)} Nothing was written.` : undefined;
    if (taken && (had.length > 1 || had[0] !== old.version)) throw new Refusal(taken);
    // Loaded here, not at the top: the command line pulls in more than serving the app needs.
    const cli = await import("@gerarden-cad/cli");
    const t = cli.describeTemplate(old.template);
    for (const k of Object.keys(o.params)) if (!t.params.some((p) => p.name === k)) throw new Refusal(`The ${t.title.toLowerCase()} has no setting called "${k}".`);
    // A plate made from a sketch is saved only when the sketch is fully sized, sent with this Save or carried from the
    // version before (the WASM loads only if there is such a plate).
    o.drawn = await cli.solvedDrawing(old, o.drawn);
    let prior: ReturnType<typeof interveningRevision>;
    const a = await cli.saveVersion(old, o.params as Record<string, unknown>, { by, why }, {
      folder: cli.designFolder(old), ...(first ? { first, taken } : {}),
      // Asked as it is written, not before: the save waits for the kernel, and another can land meanwhile.
      onWrite: () => { if (!first) prior = interveningRevision(old); writeStarted = removing; },
    }, o.drawn, o.sizes as never, removing ? { removeParams: o.removeParams } : undefined);
    const { file, ...rest } = a.json;
    const intervening = prior && a.json.from === old.version && confirmedSave(old, a.json.design, prior)
      ? prior.latest : undefined;
    const receipt = removing ? { requestSha256: createHash("sha256").update(raw).digest("hex"), sourceSha256: hashOf(old) } : undefined;
    json(res, 200, { ok: true, ...rest, ...(intervening ? { intervening } : {}), saved: path.relative(dataDir(), String(file)).split(path.sep).join("/"), text: a.text, ...(receipt ? { receipt } : {}) });
  } catch (e) {
    if (e instanceof Refusal && !writeStarted) json(res, 400, { ok: false, refusal: e.message });
    else {
      console.error(`Ivaldi CAD server: a save failed: ${(e as Error)?.message ?? String(e)}`);
      const told = plainOf(e), written = (e as { notRecorded?: string } | undefined)?.notRecorded; // the design is on the disk, its job record is not
      json(res, 500, { ok: false, refusal: written
        ? `${written} was written, but the job record ${told?.unsure ? "may not be" : "was not"}. ${told && !told.unsure ? told.todo : "Save again"}: that finishes the record and makes no second copy.${told ? ` ${told.why}` : ""} If it keeps happening, tell Dave.`
        : removing
        ? "The server could not confirm that the design and job record were saved."
        : `The save failed on this computer; nothing was written. ${told ? `${told.todo}. ${told.why} If` : "Try again; if"} it keeps happening, tell Dave.`, ...(written ? { notRecorded: written } : {}) });
    }
  } finally { endTurn(); }
}

/**
 * The timeline's "what changed" (UI step 3, 12 Dec 2026): two versions in, the answer "ivaldi compare" gives out, by the
 * same code (compareDesigns). Both designs come in the request, and nothing is written. files says which saved version each is
 * of, or null for one that is not a file: a file that has changed since is refused, as for the shop files.
 */
async function compare(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  try {
    if (!fromThisApp(req, res, "Comparing")) return;
    let o: { a?: unknown; b?: unknown; names?: unknown; files?: unknown };
    try { o = JSON.parse(await body(req, 2 << 20)) as typeof o; } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not two versions to compare (it is not JSON)."); }
    if (!o.a || !o.b) throw new Refusal("Give two versions to compare.");
    for (const f of Array.isArray(o.files) && o.files.length === 2 ? o.files as (Asked | null)[] : [{}]) {
      if (f) asOpened(f, "Say which saved version each of the two is, or that it is not saved.", "compare them");
    }
    const a = checkKept(o.a), b = checkKept(o.b);
    const names = Array.isArray(o.names) && o.names.length === 2 && o.names.every((n) => typeof n === "string") ? o.names as [string, string] : undefined;
    const cli = await import("@gerarden-cad/cli");
    const r = await cli.compareDesigns(a, b, names);
    json(res, 200, { ok: true, ...r.json, text: r.text });
  } catch (e) {
    if (e instanceof Refusal) json(res, 400, refusal(e));
    else { console.error(`Ivaldi CAD server: a compare failed: ${(e as Error)?.message ?? String(e)}`); json(res, 500, { ok: false, refusal: "The compare failed on this computer. Try again; if it keeps happening, tell Dave." }); }
  }
}

/**
 * The sketcher screen's question (V1 item 3): solve this sketch, optionally with a point dragged. The solver is the
 * planegcs WASM behind packages/solver; it loads on the first solve, so a server that is never asked never pays for it.
 */
async function solveReq(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  try {
    if (!fromThisApp(req, res, "Solving a sketch")) return;
    let o: { sketch?: unknown; drag?: { point?: unknown; to?: unknown } };
    try { o = JSON.parse(await body(req, 256 << 10)) as typeof o; } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not a sketch (it is not JSON)."); }
    if (!o || typeof o.sketch !== "object" || o.sketch === null) throw new Refusal("Give a sketch to solve.");
    checkSketch("The sketch", o.sketch as Record<string, unknown>);
    const sk = o.sketch as DrawnSketch;
    let drag: { point: string; to: [number, number] } | undefined;
    if (o.drag !== undefined) {
      const { point, to } = o.drag ?? {};
      if (typeof point !== "string" || !Object.hasOwn(sk.points, point)) throw new Refusal(`There is no point ${String(point)} to drag.`);
      if (!Array.isArray(to) || to.length !== 2 || !to.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e4)) throw new Refusal("Drag a point to [across, up] in inches.");
      drag = { point, to: [to[0], to[1]] };
    }
    const { solveSketch } = await import("@gerarden-cad/solver");
    json(res, 200, { ok: true, ...(await solveSketch(sk, drag ? { drag } : {})) });
  } catch (e) {
    if (e instanceof Refusal) json(res, 400, { ok: false, refusal: e.message });
    else { console.error(`Ivaldi CAD server: a solve failed: ${(e as Error)?.message ?? String(e)}`); json(res, 500, { ok: false, refusal: "The sketch could not be solved on this computer. Try again; if it keeps happening, tell Dave." }); }
  }
}

/**
 * The 3D view's modelled parts (WORKLIST C1, solids.ts): the design in, each extrude part as a mesh with its weight out. A
 * question waits its turn for the modeller, and when the page that asked hangs up, its own is dropped (step 2.37).
 */
async function solidsReq(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => { if (!res.writableEnded) gone.abort(); });
  try {
    if (!fromThisApp(req, res, "The solids")) return;
    let o: Parameters<typeof solidsOf>[0];
    try { o = JSON.parse(await body(req, 2 << 20)) as typeof o; } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not a design (it is not JSON)."); } // CAD: HTTP status and request size
    if (inLine().waiting >= 20) { refuseBusy(res, "The solids are already being built on this computer: wait for them to finish, then try again."); return; } // CAD: the most questions that wait their turn
    json(res, 200, { ok: true, ...(await solidsOf(o ?? {}, gone.signal)) }); // CAD: HTTP status and request size
  } catch (e) {
    if (gone.signal.aborted) return; // the page hung up: there is nobody to answer
    if (e instanceof Closed) json(res, 503, { ok: false, refusal: e.message }); // CAD: HTTP status; closing is not the page's mistake
    else if (e instanceof Refusal) json(res, 400, { ok: false, refusal: e.message }); // CAD: HTTP status and request size
    else { console.error(`Ivaldi CAD server: the solids failed: ${(e as Error)?.message ?? String(e)}`); json(res, 500, { ok: false, refusal: "The solids could not be built on this computer. Try again; if it keeps happening, tell Dave." }); } // CAD: HTTP status and request size
  }
}

/** The timeline screen's questions (V1 item 5): open a part up into steps, or replay a list of steps (timeline.ts). It waits its turn and is dropped as the solids are (step 2.37a). */
async function timelineReq(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => { if (!res.writableEnded) gone.abort(); });
  try {
    if (!fromThisApp(req, res, "The timeline")) return;
    let o: Parameters<typeof timeline>[0];
    try { o = JSON.parse(await body(req, 2 << 20)) as typeof o; } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not a design or a list of steps (it is not JSON)."); }
    if (inLine().waiting >= 20) { refuseBusy(res, "The timeline is already being built on this computer: wait for it to finish, then try again."); return; } // CAD: the most questions that wait their turn
    json(res, 200, { ok: true, ...(await timeline(o ?? {}, gone.signal)) }); // CAD: HTTP status
  } catch (e) {
    if (gone.signal.aborted) return; // the page hung up: there is nobody to answer
    if (e instanceof Closed) json(res, 503, { ok: false, refusal: e.message }); // CAD: HTTP status, as for the solids
    else if (e instanceof Refusal) json(res, 400, { ok: false, refusal: e.message });
    else { console.error(`Ivaldi CAD server: the timeline failed: ${(e as Error)?.message ?? String(e)}`); json(res, 500, { ok: false, refusal: "The timeline could not be built on this computer. Try again; if it keeps happening, tell Dave." }); }
  }
}

/**
 * Shop files and renders are made one at a time on this server (security review 2026-12-12, finding 6): each takes
 * seconds to minutes, so a second asked for while one is being made is refused in plain words, never piled up behind
 * it. Until there is a sign-in (finding 1) this server has one person, so the turn is the server's; with sign-in it
 * becomes each person's. The turn is taken after the request is read and checked, so a slow or bad request never holds it.
 */
const busy = { shop: false, render: false };
/** What was answered to the last shop runs, by the page's own number for each question; null while one is being made. */
const runs = new Map<string, object | null>();
const RUNS_KEPT = 50; // CAD: answers kept, far more than one page can still be waiting for
const PRINT_LETTERS = 16; // CAD: letters of a fingerprint in a folder's name
function refuseBusy(res: http.ServerResponse, refusal: string): void {
  json(res, 429, { ok: false, refusal });
}

/**
 * The app's Shop button (UI step 4, 12 Dec 2026): a saved version's shop files, by the code "ivaldi shop" runs, into the
 * data folder's shop folder, with who and why in the job record. The request names the version as the design list does
 * (its place in the data folder), and only a version the list holds is made: no path from the request is ever opened.
 */
async function shop(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  let ask = "";
  const answer = (status: number, said: object) => { if (ask) runs.set(ask, said); json(res, status, said); };
  try {
    if (!fromThisApp(req, res, "Making shop files")) return;
    let o: Asked & { ask?: unknown; by?: unknown; why?: unknown };
    try { o = JSON.parse(await body(req, 1 << 20)) as typeof o; } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not a version to make shop files for (it is not JSON)."); }
    if (typeof o.ask === "string" && /^[\w-]{1,64}$/.test(o.ask)) { // CAD: room for a number a page makes
      runs.set(ask = o.ask, null);
      if (runs.size > RUNS_KEPT) runs.delete(runs.keys().next().value!);
    }
    const entry = asOpened(o, "Save it first: shop files are made from a saved version, so the job record says which one they came from.", "make the files");
    const by = typeof o.by === "string" ? o.by.trim() : "", why = typeof o.why === "string" ? o.why.trim() : "";
    if (!by || !why) throw new Refusal("Say who is making the shop files (it goes in the drawings' title block as DRAWN) and why, in a few words.");
    if (busy.shop) { answer(429, { ok: false, refusal: "Shop files are already being made on this computer: wait for them to finish, then try again." }); return; } // CAD: HTTP status
    busy.shop = true;
    try {
      const cli = await import("@gerarden-cad/cli");
      const shopDir = path.join(dataDir(), "shop");
      // Made by the shop tool in its own process and waited for, so the server answers everyone else meanwhile.
      const a = await fromCopy(entry, (file) => cli.shopFilesAsync([file, "--drawn", by, "--why", why, "--out", shopDir]));
      if ("recordingFailedIn" in a.json) {
        // The CLI checked the name as a single segment. Confirm it belongs to this job and is a directory on disk.
        const folder = a.json.recordingFailedIn;
        const job = safeName(`${entry.design.customer} ${entry.design.job}`);
        if (typeof folder !== "string" || folder.slice(0, folder.lastIndexOf(" - Run ")) !== job ||
            !fs.lstatSync(shopDir, { throwIfNoEntry: false })?.isDirectory() ||
            !fs.lstatSync(path.join(shopDir, folder), { throwIfNoEntry: false })?.isDirectory()) {
          throw new Error("The shop files tool did not identify a finalized run folder for this job.");
        }
        answer(500, { ok: false, recordingFailedIn: `shop/${folder}` }); // CAD: HTTP status
        return;
      }
      const j = a.json as { dir: string; files: string[]; notes: string[]; backup: { ok: boolean; message: string } };
      answer(200, { ok: true, dir: path.relative(dataDir(), j.dir).split(path.sep).join("/"), files: j.files, notes: j.notes, backup: j.backup, text: a.text });
    } finally { busy.shop = false; }
  } catch (e) {
    if (e instanceof Refusal) answer(400, refusal(e));
    else { console.error(`Ivaldi CAD server: shop files failed: ${(e as Error)?.message ?? String(e)}`); answer(500, { ok: false, refusal: "The shop files could not be made on this computer. Try again; if it keeps happening, tell Dave." }); }
  }
}

/**
 * The app's Render button (UI step 4, 12 Dec 2026): a saved version's approval pictures in Blender, by the code
 * "ivaldi render" runs (its turn on the graphics card included), into the data folder's renders folder. As for Shop, only
 * a version the design list holds is rendered. If the app's page goes away mid-render, Blender is stopped.
 */
async function render(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const stop = new AbortController();
  res.on("close", () => { if (!res.writableEnded) stop.abort(); });
  try {
    if (!fromThisApp(req, res, "Rendering")) return;
    let o: Asked & { view?: unknown };
    try { o = JSON.parse(await body(req, 1 << 20)) as typeof o; } catch (e) { throw e instanceof Refusal ? e : new Refusal("That was not a version to render (it is not JSON)."); }
    const entry = asOpened(o, "Save it first: renders are made from a saved version, so each picture says which one it shows.", "make the pictures");
    const view = typeof o.view === "string" && o.view ? o.view : "all";
    if (busy.render) { refuseBusy(res, "A render is already running on this computer: wait for it to finish, then try again."); return; }
    busy.render = true;
    try {
      const cli = await import("@gerarden-cad/cli");
      // One folder for one design (its customer, job, piece and version are in its fingerprint): two jobs can have a file of the same name.
      const out = path.join(dataDir(), "renders", `${entry.name.replace(/\.json$/i, "")} ${entry.print.slice(0, PRINT_LETTERS)}`);
      const a = await fromCopy(entry, (file) => cli.renderPictures([file, "--out", out, "--view", view], { signal: stop.signal }));
      const j = a.json as { pictures: { view: string; file: string; width: number; height: number; seconds: number }[] };
      const rel = (f: string) => path.relative(dataDir(), f).split(path.sep).join("/");
      json(res, 200, { ok: true, pictures: j.pictures.map((x) => ({ view: x.view, file: rel(x.file), width: x.width, height: x.height, seconds: x.seconds })), text: a.text });
    } finally { busy.render = false; }
  } catch (e) {
    if (stop.signal.aborted) return; // the page went away: nobody to answer
    if (e instanceof Refusal) json(res, 400, refusal(e));
    // Blender missing or failing is said as it is: this is the app on this computer, and the words say what to do.
    else { console.error(`Ivaldi CAD server: a render failed: ${(e as Error)?.message ?? String(e)}`); json(res, 500, { ok: false, refusal: "The render failed on this computer. Try again; if it keeps happening, tell Dave (the details are in the server window)." }); }
  }
}

export function start(port = 5178, folders?: StorageFolders,
  desktopGate?: (req: http.IncomingMessage, res: http.ServerResponse) => boolean): Promise<http.Server> {
  const closing = new AbortController();
  const s = http.createServer((req, res) => asker.run(closing.signal, () => {
    if (desktopGate?.(req, res)) return;
    if (folders) listenerFolders.run(folders, handler, req, res);
    else handler(req, res);
  }));
  // close() by itself waits for every request under way, a long solid check among them: its questions fail first (step 2.37).
  const close = s.close.bind(s);
  s.close = (done) => { shut(closing); return close(done); };
  // A fault on the server or on one connection is reported, never a crash.
  s.on("clientError", (err, socket) => { if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"); else socket.destroy(err); });
  return new Promise((ok, no) => {
    s.once("error", no);
    s.listen(port, "127.0.0.1", () => {
      s.off("error", no);
      s.on("error", (err) => console.error(`Ivaldi CAD server: ${err.message}`));
      ok(s);
    });
  });
}

if (process.argv[1] === import.meta.filename) {
  const port = Number(process.env.PORT ?? 5178);
  await start(port);
  console.log(`Ivaldi CAD: http://127.0.0.1:${port}`);
}
