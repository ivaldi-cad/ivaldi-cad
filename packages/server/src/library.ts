// The design library (step L1): the folders a person keeps designs in, and one list of every design in them. Node only.
// The files are the truth and are only ever read here. Two files are kept, in <data>/library/: folders.json, the
// person's own list, and cache.json, what was last read out of each design, which can be thrown away. Nothing here
// goes to another computer. A weight or a check result is never kept here (PLAN.md, Milestone L).
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { checkKept, Refusal, SCHEMA } from "@gerarden-cad/core";
import { dataDir, hashOf, oneAtATime } from "./journal.ts";

const WINDOWS = process.platform === "win32";
/** Larger than any design by far (they are thousands of bytes), and small enough to read without a wait. */
const LARGEST = 16 * 2 ** 20; // CAD: 16 MB in bytes
const home = (dir: string) => path.join(dir, "library");
const listFile = (dir: string) => path.join(home(dir), "folders.json");
const cacheFile = (dir: string) => path.join(home(dir), "cache.json");
const own = (dir: string) => path.join(dir, "designs");

// ---- the list of folders

export interface Folder {
  path: string;
  on: boolean;
  /** New designs go here. At most one folder has it, and that one is on. */
  forNew: boolean;
}

const key = (p: string) => { const r = path.resolve(p); return WINDOWS ? r.toLowerCase() : r; };
const within = (p: string, root: string) => p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/** Why a file or a folder could not be read, in words. */
function readWords(err: unknown): string {
  const { code } = err as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR" ? "it is not there"
    : code === "EACCES" || code === "EPERM" ? "this computer does not let you read it"
    : code === "EBUSY" ? "another program has it open"
    : `it could not be read (${code ?? "no reason given"})`;
}

/** The folders, in the person's order. Before the first change it is Ivaldi's own designs folder. A list that cannot be read is refused in words, and left as it is. */
export function folders(dir = dataDir()): Folder[] {
  const file = listFile(dir);
  const refuse = (why: string) => new Refusal(`The list of library folders cannot be read: ${why}. It is ${file}. Nothing was changed, and your folders and designs are as they were. Put that file right, or move it away to start a new list.`);
  let text: string;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [{ path: own(dir), on: true, forNew: true }];
    throw refuse(readWords(e));
  }
  let list: unknown;
  try { list = (JSON.parse(text) as { folders?: unknown } | null)?.folders; } catch { throw refuse(text.trim() ? "the file is damaged" : "the file is empty"); }
  const good = Array.isArray(list) && list.every((f: Partial<Folder> | null) => typeof f?.path === "string" && path.isAbsolute(f.path) && typeof f.on === "boolean" && typeof f.forNew === "boolean");
  if (!good) throw refuse("the file is damaged");
  return list as Folder[];
}

/** Writes a file whole beside its place, then puts it there, so a stop halfway leaves the old one. */
function writeWhole(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const beside = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(beside, text, { flag: "wx", flush: true });
    // Windows says no for a moment while a virus scanner reads the old one. CAD: 50 tries 20 ms apart, about 1 s
    for (let left = 50; ; left--) { // CAD: see above
      try { fs.renameSync(beside, file); break; } catch (e) {
        if (!left || !["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); // CAD: a wait of 20 ms
      }
    }
  } finally { fs.rmSync(beside, { force: true }); }
}

/** One change to the list at a time, from this program or another. */
const change = (dir: string, fn: (list: Folder[]) => Folder[]): Folder[] => oneAtATime("Library folders", () => {
  const next = fn(folders(dir));
  writeWhole(listFile(dir), JSON.stringify({ folders: next }, null, 2) + "\n");
  return next;
}, dir);

function placeOf(list: Folder[], typed: string): number {
  const i = list.findIndex((f) => key(f.path) === key(typed));
  if (i < 0) throw new Refusal(`"${typed}" is not in the list of library folders. The list: ${list.map((f) => f.path).join(", ") || "none"}.`);
  return i;
}

export function addFolder(typed: string, dir = dataDir()): Folder[] {
  if (!typed.trim()) throw new Refusal("Say which folder to add.");
  const full = path.resolve(typed);
  let real: string;
  try {
    if (!fs.statSync(full).isDirectory()) throw new Refusal(`"${full}" is a file. Add the folder it is in.`);
    real = fs.realpathSync.native(full);
  } catch (e) { throw e instanceof Refusal ? e : new Refusal(`"${full}" cannot be added: ${readWords(e)}.`); }
  return change(dir, (list) => {
    for (const f of list) for (const mine of [key(full), key(real)]) {
      const theirs = key(f.path);
      if (mine === theirs) throw new Refusal(`"${f.path}" is already in the list${f.on ? "" : ", turned off. Turn it on instead"}.`);
      // Each design is listed once, so no folder of the list holds another.
      if (within(mine, theirs)) throw new Refusal(`"${full}" is inside "${f.path}", which is in the list, so its designs are listed already.`);
      if (within(theirs, mine)) throw new Refusal(`"${full}" holds "${f.path}", which is in the list. Take that one out first, and its designs are listed with this one.`);
    }
    return [...list, { path: full, on: true, forNew: false }];
  });
}

/** Takes a folder out of the list. The folder and its files are not touched. */
export const removeFolder = (typed: string, dir = dataDir()): Folder[] => change(dir, (list) => list.toSpliced(placeOf(list, typed), 1));

/** Turns a folder on or off. One that is off cannot be the one for new designs: they would not show. */
export const turnFolder = (typed: string, on: boolean, dir = dataDir()): Folder[] => change(dir, (list) => {
  const i = placeOf(list, typed), f = list[i]!;
  return list.with(i, { ...f, on, forNew: on && f.forNew });
});

export const markForNew = (typed: string, dir = dataDir()): Folder[] => change(dir, (list) => {
  const i = placeOf(list, typed);
  if (!list[i]!.on) throw new Refusal(`"${list[i]!.path}" is turned off, so new designs in it would not show. Turn it on first.`);
  return list.map((f, n) => ({ ...f, forNew: n === i }));
});

// ---- the list of designs

export interface Listed {
  /** The folder of the list it came from, and its place in there, with / between folders. */
  folder: string;
  file: string;
  /** The file's own name, without .json. */
  name: string;
  customer: string;
  job: string;
  item: string;
  version: string;
  /** When the file last changed, ISO 8601 in UTC; empty until it has been looked at. */
  changed: string;
  /** Why it cannot be opened, in words. */
  cannotOpen?: string;
  /** Which design it is, as the job record has it (hashOf): a changed design has another one. */
  sha256?: string;
  /** Its name was found and the file has not been read yet. */
  reading?: true;
  size: number;
  mtimeMs: number;
  ctimeMs: number;
}

export interface FolderState extends Folder {
  /** False when the folder is not there now, or cannot be read. */
  there: boolean;
  designs: number;
  /** It has not been looked at yet: what it held last time is listed. */
  looking?: true;
  /** What the person should know about it, in words. */
  notes: string[];
}

export interface Library {
  folders: FolderState[];
  designs: Listed[];
  /** The list of folders stopped being readable: why. The designs are from before. */
  trouble?: string;
}

interface Scanned { state: FolderState; rows: Listed[]; dirs: string[]; ino: number; network: boolean }

/** A design as it was listed last time, by folder and file. A cache that is damaged, or from another Ivaldi, is none. */
function readCache(dir: string): Map<string, Listed[]> {
  const out = new Map<string, Listed[]>();
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile(dir), "utf8")) as { reader?: unknown; designs: Listed[] };
    if (c.reader !== READER) return out;
    const texts = ["folder", "file", "name", "customer", "job", "item", "version", "changed"] as const;
    if (!c.designs.every((r) => texts.every((k) => typeof r[k] === "string") && [r.size, r.mtimeMs, r.ctimeMs].every(Number.isFinite))) return out;
    for (const r of c.designs) { const l = out.get(r.folder); if (l) l.push(r); else out.set(r.folder, [r]); }
  } catch { out.clear(); }
  return out;
}
/** Raise the number when what a row holds changes. */
const READER = `${SCHEMA} library 1`;
const cacheText = (designs: Listed[]) => JSON.stringify({ reader: READER, designs });
/** Only a cache: one that cannot be written costs time at the next start and nothing else. */
function saveCache(dir: string, text: string): void {
  try { if (fs.readFileSync(cacheFile(dir), "utf8") === text) return; } catch { /* none yet */ }
  try { writeWhole(cacheFile(dir), text); } catch { /* see above */ }
}

/** Why a file is not a design this Ivaldi opens, in words. */
function whyNot(raw: unknown, err: unknown): string {
  if (err instanceof SyntaxError) return "the file is damaged or cut short";
  if (err instanceof RangeError) return "the file is damaged: lists inside lists without end";
  if (!(err instanceof Refusal)) return readWords(err);
  const { schema } = (raw ?? {}) as { schema?: unknown };
  const at = (s: unknown) => Number(/^gerarden-cad\/design@(\d+)$/.exec(String(s))?.[1]);
  if (Number.isNaN(at(schema))) return "it is not an Ivaldi design";
  return at(schema) > at(SCHEMA) ? "it was saved by a newer Ivaldi CAD" : err.message.replace(/\.$/, "").slice(0, 300); // CAD: 300 letters of a reason
}

/** One file as the list shows it. Undefined when it went away since its name was found. */
async function look(found: Listed, known: Listed | undefined): Promise<Listed | undefined> {
  const full = path.join(found.folder, found.file);
  const { reading: _, ...row } = found;
  let raw: unknown;
  try {
    const s = await fs.promises.stat(full);
    Object.assign(row, { size: s.size, mtimeMs: s.mtimeMs, ctimeMs: s.ctimeMs, changed: s.mtime.toISOString() });
    // shortcut: a disk that keeps times to 2 seconds (a USB stick) can hide a second change of the same length within
    // them; read such files again each time if it is ever seen. One that could not be opened is always tried again.
    if (known && !known.cannotOpen && known.size === s.size && known.mtimeMs === s.mtimeMs && known.ctimeMs === s.ctimeMs) return known;
    if (s.size === 0) return { ...row, cannotOpen: "the file is empty" };
    if (s.size > LARGEST) return { ...row, cannotOpen: `the file is far too large for a design (${Math.round(s.size / 2 ** 20)} MB)` }; // CAD: bytes in a MB
    raw = JSON.parse(await fs.promises.readFile(full, "utf8"));
    const d = checkKept(raw);
    return { ...row, customer: d.customer, job: d.job, item: d.item, version: d.version, sha256: hashOf(d) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    // What it does say of itself is still shown, so it can be found.
    const says = (k: string) => { const v = (raw as Record<string, unknown> | null | undefined)?.[k]; return typeof v === "string" ? v.slice(0, 200) : ""; }; // CAD: 200 letters of a name
    return { ...row, customer: says("customer"), job: says("job"), item: says("item"), version: says("version"), cannotOpen: whyNot(raw, e) };
  }
}

/** On Windows a drive letter that is another computer's folder reads back as \\computer\folder. */
async function onNetwork(root: string): Promise<boolean> {
  if (WINDOWS) return (await fs.promises.realpath(root)).startsWith("\\\\");
  if (process.platform !== "linux") return false;
  // CAD: the kernel's own numbers for NFS, SMB, CIFS, SMB2, a FUSE drive (Drive and Dropbox mounts) and 9P (Windows folders in WSL)
  return [0x6969, 0x517b, 0xff534d42, 0xfe534d42, 0x65735546, 0x01021997].includes((await fs.promises.statfs(root)).type >>> 0); // CAD: see above
}

/**
 * Everything in one folder. onFound gets the names first, as they are found, then each design again once it is read.
 * It asks for one thing at a time, so a folder that hangs holds up one of Node's four file threads and not the rest.
 * shortcut: four hanging at once would hold them all; raise UV_THREADPOOL_SIZE at the start if that is ever seen.
 */
async function scanFolder(folder: Folder, known: Listed[], dir: string, onFound?: (rows: Listed[]) => void): Promise<Scanned> {
  const root = folder.path, notes: string[] = [];
  const out: Scanned = { state: { ...folder, there: false, designs: 0, notes }, rows: [], dirs: [], ino: 0, network: false };
  // Ivaldi's own folder is made by the first save; until then it is empty, not missing.
  if (key(root) === key(own(dir))) await fs.promises.mkdir(root, { recursive: true }).catch(() => {});
  try {
    out.ino = (await fs.promises.stat(root)).ino;
    await fs.promises.readdir(root);
  } catch (e) { notes.push(`This folder cannot be read: ${readWords(e)}.`); return out; }
  out.state.there = true;
  out.network = await onNetwork(root).catch(() => false);
  const cacheHome = key(await fs.promises.realpath(home(dir)).catch(() => home(dir)));

  const found: Listed[] = [];
  let links = 0;
  for (const at of walkOrder(root)) {
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(at.full, { withFileTypes: true }); } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") notes.push(`The folder "${at.rel}" inside it cannot be read: ${readWords(e)}.`);
      continue;
    }
    out.dirs.push(at.full);
    const here: Listed[] = [];
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "$RECYCLE.BIN") continue; // a sync program's own copies, and what was thrown away
      const rel = at.rel ? `${at.rel}/${e.name}` : e.name, full = path.join(at.full, e.name);
      const design = e.name.toLowerCase().endsWith(".json");
      if (e.isSymbolicLink()) { if (design || await fs.promises.stat(full).then((s) => s.isDirectory(), () => false)) links++; }
      else if (e.isDirectory()) { if (e.name.toLowerCase() !== "library" || key(await fs.promises.realpath(full).catch(() => full)) !== cacheHome) at.more.push({ full, rel }); }
      else if (e.isFile() && design) here.push({ folder: root, file: rel, name: e.name.slice(0, -".json".length), customer: "", job: "", item: "", version: "", changed: "", reading: true, size: 0, mtimeMs: 0, ctimeMs: 0 });
    }
    if (here.length) { found.push(...here); onFound?.(here); }
  }
  if (links) notes.push(`${links === 1 ? "1 link inside it was" : `${links} links inside it were`} not followed: only what is really in the folder is listed.`);

  const before = new Map(known.map((r) => [r.file, r]));
  for (const f of found) {
    const row = await look(f, before.get(f.file));
    if (row) { out.rows.push(row); onFound?.([row]); }
  }
  out.rows.sort((a, b) => (a.file < b.file ? -1 : 1));
  out.state.designs = out.rows.length;
  return out;
}

interface Place { full: string; rel: string }
/** The folder, then each one put in more as it is read. A list and not a function calling itself, so no depth is too deep. */
function* walkOrder(root: string): Generator<Place & { more: Place[] }> {
  const more: Place[] = [{ full: root, rel: "" }];
  for (let i = 0; i < more.length; i++) yield { ...more[i]!, more };
}

const off = (f: Folder): FolderState => ({ ...f, there: true, designs: 0, notes: [] });

/** Looks in every folder that is on, all at once, and gives the whole list. */
export async function scan(o: { dir?: string; onFound?: (rows: Listed[]) => void } = {}): Promise<Library> {
  const dir = o.dir ?? dataDir(), list = folders(dir), cache = readCache(dir);
  const done = await Promise.all(list.map((f) => (f.on ? scanFolder(f, cache.get(f.path) ?? [], dir, o.onFound) : undefined)));
  const designs = done.flatMap((d) => d?.rows ?? []);
  saveCache(dir, cacheText(designs));
  return { folders: list.map((f, i) => done[i]?.state ?? off(f)), designs };
}

export const SORTS = ["name", "customer", "job", "item", "version", "changed", "folder"] as const;
export type Sort = (typeof SORTS)[number];

const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const inOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The designs that hold every word typed, in the order asked for. One with nothing to sort by goes last, either way round. */
export function find(designs: Listed[], o: { search?: string; sort?: Sort; reverse?: boolean; folder?: string } = {}): Listed[] {
  const words = plain(o.search ?? "").split(/\s+/).filter(Boolean), by = o.sort ?? "name", way = o.reverse ? -1 : 1;
  return designs.filter((d) => {
    if (o.folder !== undefined && key(d.folder) !== key(o.folder)) return false;
    if (!words.length) return true;
    const text = plain([d.customer, d.job, d.item, d.file].join("\n")); // the file ends in the design's name
    return words.every((w) => text.includes(w));
  }).sort((a, b) => Number(!a[by]) - Number(!b[by]) || way * inOrder.compare(a[by], b[by]) || inOrder.compare(a.file, b.file) || inOrder.compare(a.folder, b.folder));
}

// ---- kept up to date

interface Held { folder: Folder; now: Scanned; watchers: Map<string, fs.FSWatcher>; ino: number; busy: boolean; broken: boolean; unwatched: string; timer?: NodeJS.Timeout }

/**
 * The list, kept up to date until close(). onChange gets what was listed last time at once, then the whole list each time
 * something in it changes. A folder that cannot be watched (a network drive) is looked at again every everyMs, and says so.
 * One that can be watched is looked at too, ten times less often, for a change the computer did not tell of.
 */
export function watchLibrary(o: { onChange: (now: Library) => void; onFound?: (rows: Listed[]) => void; dir?: string; everyMs?: number }): { close: () => void } {
  const dir = o.dir ?? dataDir(), every = o.everyMs ?? 30000; // CAD: 30 seconds
  let list = folders(dir), held = new Map<string, Held>(), closed = false, told = "", trouble: string | undefined, turn = 0;

  const tell = () => {
    const states = list.map((f) => {
      const h = held.get(f.path);
      return h ? { ...h.now.state, ...f, notes: [...h.now.state.notes, ...(h.unwatched && h.now.state.there ? [h.unwatched] : [])] } : off(f);
    });
    const now: Library = { folders: states, designs: list.flatMap((f) => held.get(f.path)?.now.rows ?? []), ...(trouble ? { trouble } : {}) };
    const text = JSON.stringify(now);
    if (text === told) return;
    told = text;
    if (!states.some((s) => s.looking)) saveCache(dir, cacheText(now.designs));
    o.onChange(now);
  };
  const drop = (h: Held, gone: (at: string) => boolean = () => true) => { for (const [at, w] of h.watchers) if (gone(at)) { w.close(); h.watchers.delete(at); } };
  /** Changes come in bursts, so a folder is looked at a moment after the first one. */
  const soon = (h: Held) => { h.timer ??= setTimeout(() => { h.timer = undefined; if (h.busy) soon(h); else void lookIn(h); }, 200); }; // CAD: a fifth of a second

  /**
   * Watches the folder. True when something is watched that was not before: what changed just before is then looked for.
   * Windows watches everything under a folder at once, and one watched by itself could not be renamed. Linux watches each by itself.
   */
  const watch = (h: Held): boolean => {
    const { now } = h, linux = process.platform === "linux";
    if (!now.state.there || now.ino !== h.ino) drop(h); // another folder may have come in its place
    h.ino = now.ino;
    h.unwatched = "";
    if (!now.state.there) return false;
    const says = `it is looked at again every ${every / 1000} seconds.`; // CAD: milliseconds in a second
    if (now.network) { drop(h); h.unwatched = `This folder is on a network or a cloud drive, so ${says}`; return false; }
    if (h.broken) { h.broken = false; h.unwatched = `This folder cannot be watched, so ${says}`; return false; }
    const want = new Set(linux ? now.dirs : [h.folder.path]);
    drop(h, (at) => !want.has(at));
    let fresh = false;
    try {
      for (const at of want) {
        if (h.watchers.has(at)) continue;
        const w = fs.watch(at, { recursive: !linux }, (_, name) => {
          // A folder taken away and put back is a new one to Linux: let the old one go, and the next look finds the new.
          if (linux && name) for (const gone of [path.join(at, name), ...(name === path.basename(at) ? [at] : [])]) drop(h, (x) => x === gone || within(x, gone));
          soon(h);
        });
        w.on("error", () => { drop(h); h.broken = true; soon(h); });
        h.watchers.set(at, w);
        fresh = true;
      }
    } catch (e) {
      drop(h);
      if ((e as NodeJS.ErrnoException).code === "ENOENT") { soon(h); return false; } // it went away since it was looked at
      h.unwatched = `This folder cannot be watched, so ${says}`;
      return false;
    }
    return fresh;
  };
  const lookIn = async (h: Held) => {
    if (h.busy) return;
    h.busy = true;
    try { h.now = await scanFolder(h.folder, h.now.rows, dir, o.onFound); } finally { h.busy = false; }
    if (closed || held.get(h.folder.path) !== h) return;
    if (watch(h)) soon(h);
    tell();
  };
  const stop = (h: Held) => { clearTimeout(h.timer); h.timer = undefined; drop(h); };
  /** Starts on each folder that is on, from what the cache has, and lets the others go. */
  const take = () => {
    const cache = readCache(dir), was = held;
    held = new Map(list.filter((f) => f.on).map((f) => {
      const rows = cache.get(f.path) ?? [];
      return [f.path, was.get(f.path) ?? { folder: f, watchers: new Map(), ino: 0, busy: false, broken: false, unwatched: "",
        now: { state: { ...f, there: true, designs: rows.length, looking: true, notes: [] }, rows, dirs: [], ino: 0, network: false } }];
    }));
    for (const [at, h] of was) if (held.get(at) !== h) stop(h);
    tell();
    for (const [at, h] of held) if (was.get(at) !== h) void lookIn(h);
  };
  take();

  const again = setInterval(() => {
    turn++;
    let next = list;
    try { next = folders(dir); trouble = undefined; } catch (e) { trouble = (e as Error).message; }
    if (JSON.stringify(next) !== JSON.stringify(list)) { list = next; take(); } else tell();
    for (const h of held.values()) {
      if (h.unwatched || !h.now.state.there || turn % 10 === 0) void lookIn(h); // CAD: every tenth turn
      // The folder itself moved away, or another put in its place, is not always told of.
      else if (!h.busy) fs.promises.stat(h.folder.path).then((s) => s.ino, () => -1).then((ino) => { if (!closed && ino !== h.ino && held.get(h.folder.path) === h) void lookIn(h); });
    }
  }, every);
  return { close: () => { closed = true; clearInterval(again); for (const h of held.values()) stop(h); } };
}
