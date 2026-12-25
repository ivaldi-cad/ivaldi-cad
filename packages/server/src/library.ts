// The design library (step L1): the folders a person keeps designs in, and one list of every design in them. Node only.
// The files are the truth. A save adds a new version. Two files are kept, in <data>/library/: folders.json, the
// person's own list, and cache.json, what was last read out of each design, which can be thrown away. Nothing here
// goes to another computer. A weight or a check result is never kept here (PLAN.md, Milestone L).
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { buildDesign, checkKept, Refusal, safeName, SCHEMA, type Design } from "@gerarden-cad/core";
import { dataDir, hashOf, jobName, oneAtATime, preflightVersionRecords, record, recordDesign, recording, versions, type Who } from "./journal.ts";

const WINDOWS = process.platform === "win32";
/** Larger than any design by far (they are thousands of bytes), and small enough to read without a wait. */
const LARGEST = 16 * 2 ** 20; // CAD: 16 MB in bytes
const home = (dir: string) => path.join(dir, "library");
const listFile = (dir: string) => path.join(home(dir), "folders.json");
const cacheFile = (dir: string) => path.join(home(dir), "cache.json");
const own = (dir: string) => path.join(dir, "designs");

// ---- the list of folders

export interface Folder {
  /** As the person typed it. */
  path: string;
  /** Its real place when it was last seen, past any shortcut or short name. */
  real: string;
  on: boolean;
  /** New designs go here. At most one folder has it, and that one is on. */
  forNew: boolean;
}

const key = (p: string) => { const r = path.resolve(p); return WINDOWS ? r.toLowerCase() : r; };
/** The real place of a folder that may not be there: the nearest one above it that is, then the rest. */
function realOf(p: string): string {
  let at = path.resolve(p);
  const rest: string[] = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(at), ...rest); } catch { /* look one up */ }
    const up = path.dirname(at);
    if (up === at) return path.resolve(p);
    rest.unshift(path.basename(at));
    at = up;
  }
}
const within = (p: string, root: string) => p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/** Why a file or a folder could not be read, in words. */
function readWords(err: unknown): string {
  const { code } = err as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR" ? "it is not there"
    : code === "EACCES" || code === "EPERM" ? "this computer does not let you read it"
    : code === "EBUSY" ? "another program has it open"
    : `it could not be read (${code ?? "no reason given"})`;
}

/** In each file kept here, so another file put in its place is known, and never written over. */
const LIST_MARK = "library folders", CACHE_MARK = '{"ivaldi":"library cache",';

/** The folders, in the person's order. Before the first change it is Ivaldi's own designs folder. A list that cannot be read is refused in words, and left as it is. */
export function folders(dir = dataDir()): Folder[] {
  const file = listFile(dir);
  const refuse = (why: string) => new Refusal(`The list of library folders cannot be read: ${why}. It is ${file}. Nothing was changed, and your folders and designs are as they were. Put that file right, or move it away to start a new list.`);
  let text: string;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [{ path: own(dir), real: realOf(own(dir)), on: true, forNew: true }];
    throw refuse(readWords(e));
  }
  let all: { ivaldi?: unknown; folders?: unknown } | null;
  try { all = JSON.parse(text); } catch { throw refuse(text.trim() ? "the file is damaged" : "the file is empty"); }
  if (all?.ivaldi !== LIST_MARK) throw refuse("it is not a list Ivaldi made");
  const list = all.folders;
  const good = Array.isArray(list) && list.every((f: Partial<Folder> | null) => typeof f?.path === "string" && path.isAbsolute(f.path) && typeof f.real === "string" && typeof f.on === "boolean" && typeof f.forNew === "boolean");
  if (!good) throw refuse("the file is damaged");
  return list as Folder[];
}

/** Writes a file whole beside its place, then puts it there, so a stop halfway leaves the old one. */
function writeWhole(file: string, text: string, mine?: () => boolean): void {
  const folder = path.dirname(file);
  if (!mine) fs.mkdirSync(folder, { recursive: true });
  const beside = path.join(folder, `${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(beside, text, { flag: "wx", flush: true });
    if (mine) {
      // A new design is never renamed over another file, even if a sync arrives at the last instant.
      if (!mine()) throw new Refusal("Another save went ahead. Nothing was written. Try again.");
      try {
        try { fs.linkSync(beside, file); } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "EEXIST") throw e;
          fs.copyFileSync(beside, file, fs.constants.COPYFILE_EXCL);
        }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new Refusal("Another file arrived as you saved. Nothing was overwritten. Check the list and try again.");
        throw e;
      }
      if (fs.readFileSync(file, "utf8") !== text) throw new Error(`"${file}" was written but the copy differs. Check both copies before using it.`);
      return;
    }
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
  // The real places are looked up again, as a shortcut may lead elsewhere by now. One that is away keeps the last known.
  const next = fn(folders(dir).map((f) => (fs.existsSync(f.path) ? { ...f, real: realOf(f.path) } : f)));
  // folders() has just refused a file that is not ours, so what is written over here is Ivaldi's own list or nothing.
  writeWhole(listFile(dir), JSON.stringify({ ivaldi: LIST_MARK, folders: next }, null, 2) + "\n");
  return next;
}, dir);

function placeOf(list: Folder[], typed: string): number {
  const by = list.findIndex((f) => key(f.path) === key(typed)), i = by >= 0 ? by : list.findIndex((f) => key(f.real) === key(realOf(typed)));
  if (i < 0) throw new Refusal(`"${typed}" is not in the list of library folders. The list: ${list.map((f) => f.path).join(", ") || "none"}.`);
  return i;
}

export function addFolder(typed: string, dir = dataDir()): Folder[] {
  if (!typed.trim()) throw new Refusal("Say which folder to add.");
  const full = path.resolve(typed);
  try {
    if (!fs.statSync(full).isDirectory()) throw new Refusal(`"${full}" is a file. Add the folder it is in.`);
  } catch (e) { throw e instanceof Refusal ? e : new Refusal(`"${full}" cannot be added: ${readWords(e)}.`); }
  const real = realOf(full), kept = key(realOf(home(dir)));
  if (key(real) === kept || within(key(real), kept)) throw new Refusal(`"${full}" is the place Ivaldi keeps its own list in, so it cannot be a folder of designs. Move a design in there to another folder first.`);
  if (within(kept, key(real))) throw new Refusal(`"${full}" holds the place Ivaldi keeps its own list in (${home(dir)}), so it cannot be a folder of designs. Add the folders inside it that hold designs.`);
  return change(dir, (list) => {
    for (const f of list) for (const theirs of [key(f.path), key(f.real)]) for (const mine of [key(full), key(real)]) {
      if (mine === theirs) throw new Refusal(`"${f.path}" is already in the list${f.on ? "" : ", turned off. Turn it on instead"}.`);
      // Each design is listed once, so no folder of the list holds another.
      if (within(mine, theirs)) throw new Refusal(`"${full}" is inside "${f.path}", which is in the list, so its designs are listed already.`);
      if (within(theirs, mine)) throw new Refusal(`"${full}" holds "${f.path}", which is in the list. Take that one out first, and its designs are listed with this one.`);
    }
    return [...list, { path: full, real, on: true, forNew: false }];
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
  syncing?: true;
  onlineOnly?: true;
  /** Sync copies remain individually selectable beside the original. */
  copies?: Listed[];
  /** Which design it is, as the job record has it (hashOf): a changed design has another one. */
  sha256?: string;
  /** Its name was found and the file has not been read yet. */
  reading?: true;
  /** It had only just changed when it was read, so another change could look the same: it is read again next time. */
  again?: true;
  size: number;
  mtimeMs: number;
  ctimeMs: number;
}

export interface FolderState extends Folder {
  /** False when the folder is not there now, or cannot be read. */
  there: boolean;
  /** How many files are listed from it. Left out while it is being read: nobody knows yet. */
  designs?: number;
  /** It is still being read: what is known of it so far is listed, from last time too. */
  looking?: true;
  slow?: true;
  /** Previous results for a missing or slow folder, kept separate from verified files. */
  lastKnown?: Listed[];
  /** What the person should know about it, in words. */
  notes: string[];
}

export interface Library {
  folders: FolderState[];
  designs: Listed[];
  /** The list of folders stopped being readable: why. The designs are from before. */
  trouble?: string;
  /** The cache could not be kept: why. The list is right all the same, and slower the next time. */
  note?: string;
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
const READER = `${SCHEMA} library 2`;
/** Keeps the cache, or says why not. A file there that is not Ivaldi's own cache is never written over: it may be a design. */
function saveCache(dir: string, designs: Listed[]): string | undefined {
  const file = cacheFile(dir), text = `${CACHE_MARK}${JSON.stringify({ reader: READER, designs }).slice(1)}`;
  let was: string | undefined;
  try { was = fs.readFileSync(file, "utf8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") return `What was read is not kept for next time: ${file} cannot be read, ${readWords(e)}.`;
  }
  if (was === text) return undefined;
  if (was !== undefined && !was.startsWith(CACHE_MARK)) return `${file} is not a file Ivaldi made, so it was left as it is, and what was read is not kept for next time. Move that file to another folder.`;
  try { writeWhole(file, text); } catch (e) { return `What was read is not kept for next time: ${file} cannot be written (${(e as NodeJS.ErrnoException).code ?? "no reason given"}).`; }
  return undefined;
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

// Node's Stats omits Windows cloud attributes. Ask once per folder, sending paths as data, never as commands.
type Attributes = (files: string[], stop: AbortSignal) => Promise<number[]>;
const windowsAttributes: Attributes = (files, signal) => new Promise((resolve, reject) => {
  const shell = path.join(process.env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = `[Console]::InputEncoding = [Text.Encoding]::UTF8
    foreach ($file in (ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd()))) {
      try { [int][IO.File]::GetAttributes($file) } catch { -1 }
    }`;
  const child = execFile(shell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
    { signal, windowsHide: true }, (err, stdout) => {
      if (err) { reject(err); return; }
      const values = stdout.trim().split(/\s+/).map(Number);
      if (values.length !== files.length || !stdout.trim()) reject(new Error("Incomplete file attributes"));
      else resolve(values);
    });
  child.stdin!.on("error", reject).end(JSON.stringify(files));
});

const stillComing = (row: Listed, why: string): Listed => ({ ...row, syncing: true, cannotOpen: "Still coming. " + why });

/** One file as the list shows it. Undefined when it went away since its name was found. */
async function look(found: Listed, known: Listed | undefined, stop: AbortSignal, flags: number): Promise<Listed | undefined> {
  const full = path.join(found.folder, found.file);
  const { reading: _, ...row } = found;
  if (!Number.isInteger(flags) || flags < 0) return { ...row, cannotOpen: "Ivaldi could not check whether this file is online only. It was left unopened." };
  if (flags & 0x441000) return { ...row, onlineOnly: true, cannotOpen: "Online only. Make this file available on this computer to open it." }; // CAD: Windows offline, recall on open or recall on data access
  if (found.syncing) return stillComing(row, "Wait for the temporary file beside it to finish.");
  let raw: unknown, text = "";
  try {
    const at = Date.now(), s = await fs.promises.stat(full);
    if (stop.aborted) return undefined;
    // Some disks keep times to 2 seconds only, so a file that changed in the 3 before it was read may change again and look the same.
    // shortcut: a program that puts the old time back after a change of the same length is seen only where the disk also keeps
    // when a file was really last touched (Windows' and Linux's own disks do); read every file each time if that is ever not enough.
    if (at - Math.max(s.mtimeMs, s.ctimeMs) < 3000) row.again = true; // CAD: 3 seconds
    Object.assign(row, { size: s.size, mtimeMs: s.mtimeMs, ctimeMs: s.ctimeMs, changed: s.mtime.toISOString() });
    // One that could not be opened is always tried again.
    if (known && !known.cannotOpen && !known.again && !known.reading && known.size === s.size && known.mtimeMs === s.mtimeMs && known.ctimeMs === s.ctimeMs) return known;
    if (s.size === 0) return stillComing(row, "For now the file is empty.");
    if (s.size > LARGEST) return { ...row, cannotOpen: `the file is far too large for a design (${Math.round(s.size / 2 ** 20)} MB)` }; // CAD: bytes in a MB
    text = await fs.promises.readFile(full, "utf8");
    raw = JSON.parse(text);
    const d = checkKept(raw);
    return { ...row, customer: d.customer, job: d.job, item: d.item, version: d.version, sha256: hashOf(d) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    if (e instanceof SyntaxError && (!text.trim() || text.trimStart().startsWith("{") &&
        (!text.trimEnd().endsWith("}") || /unexpected end|unterminated/i.test(e.message) || e.message.includes("position " + text.length)))) {
      return stillComing(row, "Wait for the rest. It is too soon to tell whether the file is damaged or cut short.");
    }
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
 * have holds what was known of the folder, and is kept up to date on the way. After stop nothing more is read or told.
 * It asks for one thing at a time, so a folder that hangs holds up one of Node's four file threads and not the rest.
 * shortcut: four hanging at once would hold them all; raise UV_THREADPOOL_SIZE at the start if that is ever seen.
 */
async function scanFolder(folder: Folder, have: Map<string, Listed>, dir: string, stop: AbortSignal, onFound?: (rows: Listed[]) => void, attributes: Attributes | undefined = WINDOWS ? windowsAttributes : undefined): Promise<Scanned> {
  const root = folder.path, notes: string[] = [], before = new Map(have);
  const hand = (rows: Listed[]) => { if (!stop.aborted) onFound?.(rows); };
  const out: Scanned = { state: { ...folder, there: false, designs: 0, notes }, rows: [], dirs: [], ino: 0, network: false };
  // Ivaldi's own folder is made by the first save; until then it is empty, not missing.
  if (key(root) === key(own(dir))) await fs.promises.mkdir(root, { recursive: true }).catch(() => {});
  try {
    out.ino = (await fs.promises.stat(root)).ino;
    await fs.promises.readdir(root);
  } catch (e) {
    notes.push(`This folder cannot be read: ${readWords(e)}.`);
    if (before.size) out.state.lastKnown = [...before.values()];
    return out;
  }
  const real = key(await fs.promises.realpath(root).catch(() => root)), kept = key(await fs.promises.realpath(home(dir)).catch(() => home(dir)));
  if (real === kept || within(real, kept)) { notes.push("This is the place Ivaldi keeps its own list in, so nothing in it is listed. Take it out of the list."); return out; }
  out.state.there = true;
  out.network = await onNetwork(root).catch(() => false);

  const found: Listed[] = [];
  let links = 0;
  for (const at of walkOrder(root)) {
    if (stop.aborted) return out;
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(at.full, { withFileTypes: true }); } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") notes.push(`The folder "${at.rel}" inside it cannot be read: ${readWords(e)}.`);
      continue;
    }
    out.dirs.push(at.full);
    const here: Listed[] = [];
    const temporary = new Set(entries.filter(e => e.isFile() && /\.tmp$/i.test(e.name)).map(e => e.name.slice(0, -".tmp".length).replace(/^\./, "")));
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "$RECYCLE.BIN") continue; // a sync program's own copies, and what was thrown away
      const rel = at.rel ? `${at.rel}/${e.name}` : e.name, full = path.join(at.full, e.name);
      const design = e.name.toLowerCase().endsWith(".json");
      if (e.isSymbolicLink()) { if (design || await fs.promises.stat(full).then((s) => s.isDirectory(), () => false)) links++; }
      else if (e.isDirectory()) { if (e.name.toLowerCase() !== "library" || key(await fs.promises.realpath(full).catch(() => full)) !== kept) at.more.push({ full, rel }); }
      else if (e.isFile() && design) here.push({ folder: root, file: rel, name: e.name.slice(0, -".json".length), customer: "", job: "", item: "", version: "", changed: "", reading: true, size: 0, mtimeMs: 0, ctimeMs: 0 });
    }
    if (stop.aborted) return out;
    for (const f of here) {
      if (temporary.has(f.name) || temporary.has(path.basename(f.file))) f.syncing = true;
      if (!have.has(f.file)) have.set(f.file, f);
    }
    if (here.length) { found.push(...here); hand(here); }
  }
  if (links) notes.push(`${links === 1 ? "1 link inside it was" : `${links} links inside it were`} not followed: only what is really in the folder is listed.`);

  let flags: number[] | undefined;
  if (found.length && attributes) {
    try { flags = await attributes(found.map(f => path.join(root, f.file)), stop); }
    catch { flags = []; } // unknown availability must never cause a download
  }
  for (const [i, f] of found.entries()) {
    if (stop.aborted) return out;
    const row = await look(f, before.get(f.file), stop, flags ? flags[i] ?? -1 : 0);
    if (stop.aborted) return out;
    if (row) { out.rows.push(row); have.set(row.file, row); hand([row]); } else have.delete(f.file);
  }
  out.rows.sort(byFile);
  out.state.designs = withCopies(out.rows).length;
  return out;
}

/** Match the original in this directory by name and design identity. Keep the flat file list in the cache. */
function withCopies(rows: Listed[]): Listed[] {
  const names = byName(rows), grouped = new Map<Listed, Listed[]>(), parent = new Map<Listed, Listed>();
  const marked = new Map<string, Listed>();
  for (const row of rows) {
    if (!row.sha256) continue;
    const dir = path.posix.dirname(row.file);
    let original: Listed | undefined;
    // Two disconnected saves may have the same version with different content marks.
    if (row.name.endsWith(" " + mark(row.sha256))) {
      const key = JSON.stringify([dir, row.customer, row.job, row.item, row.version]);
      original = marked.get(key);
      if (!original) marked.set(key, row);
    } else {
      const plain = row.name.replace(/ (?:\(\d+\)|\(.+ conflicted copy [^)]+\))$/i, "");
      if (plain !== row.name) original = names.get(path.posix.join(dir, plain + ".json"));
      // A PC name and the design itself can each have hyphens. Prefer the longest matching design name.
      else for (let i = row.name.lastIndexOf("-"); i > 0 && !original; i = row.name.lastIndexOf("-", i - 1)) {
        if (/^[a-z0-9-]+$/i.test(row.name.slice(i + 1))) original = names.get(path.posix.join(dir, row.name.slice(0, i) + ".json"));
      }
    }
    if (!original?.sha256 || original.customer !== row.customer || original.job !== row.job ||
        original.item !== row.item || original.version !== row.version) continue;
    parent.set(row, original);
  }
  for (const [copy, first] of parent) {
    let original = first;
    while (parent.has(original)) original = parent.get(original)!;
    if (!grouped.has(original)) grouped.set(original, []);
    grouped.get(original)!.push(copy);
  }
  return rows.filter(r => !parent.has(r)).map(r => grouped.has(r) ? { ...r, copies: grouped.get(r) } : r);
}

const byFile = (a: Listed, b: Listed) => (a.file < b.file ? -1 : 1);
const byName = (rows: Listed[]) => new Map(rows.map((r) => [r.file, r]));
/** A folder that is not finished, with what is known of it so far. */
const unfinished = (f: Folder, rows: Listed[], slow = false): Scanned => ({ rows, dirs: [], ino: 0, network: false,
  state: { ...f, there: true, looking: true, ...(slow ? { slow, lastKnown: rows.filter(r => !r.reading) } : {}), notes: ["This folder is still being read, so there may be more in it. Look again in a moment."] } });

interface Place { full: string; rel: string }
/** The folder, then each one put in more as it is read. A list and not a function calling itself, so no depth is too deep. */
function* walkOrder(root: string): Generator<Place & { more: Place[] }> {
  const more: Place[] = [{ full: root, rel: "" }];
  for (let i = 0; i < more.length; i++) yield { ...more[i]!, more };
}

const off = (f: Folder): FolderState => ({ ...f, there: true, designs: 0, notes: [] });

/**
 * Looks in every folder that is on, all at once, and gives the whole list. A folder not finished after waitMs is left there
 * and says so (looking), with what is known of it; what was read is kept, so the next look gets further.
 */
export async function scan(o: { dir?: string; waitMs?: number; attributes?: Attributes; onFound?: (rows: Listed[]) => void } = {}): Promise<Library> {
  const dir = o.dir ?? dataDir(), list = folders(dir), cache = readCache(dir);
  const done = await Promise.all(list.map(async (f) => {
    if (!f.on) return undefined;
    const have = byName(cache.get(f.path) ?? []), stop = new AbortController();
    let late: NodeJS.Timeout | undefined;
    const enough = new Promise<undefined>((r) => { late = setTimeout(() => r(undefined), o.waitMs ?? 3000); }); // CAD: 3 seconds
    const whole = await Promise.race([scanFolder(f, have, dir, stop.signal, o.onFound, o.attributes), enough]);
    clearTimeout(late);
    stop.abort();
    return whole ?? unfinished(f, [...have.values()].sort(byFile), true);
  }));
  const note = remember(dir, done);
  return { folders: list.map((f, i) => done[i]?.state ?? off(f)), designs: done.flatMap(d => d ? withCopies(d.rows) : []), ...(note ? { note } : {}) };
}

function remember(dir: string, scans: (Scanned | undefined)[]) {
  return saveCache(dir, scans.flatMap(s => s?.state.there ? s.rows : s?.state.lastKnown ?? []).filter(d => !d.reading));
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
    const text = plain([d.customer, d.job, d.item, d.file, ...(d.copies?.map(c => c.file) ?? [])].join("\n")); // the file ends in the design's name
    return words.every((w) => text.includes(w));
  }).sort((a, b) => Number(!a[by]) - Number(!b[by]) || way * inOrder.compare(a[by], b[by]) || inOrder.compare(a.file, b.file) || inOrder.compare(a.folder, b.folder));
}

function checkAvailable(row: Listed) {
  if (row.syncing) throw new Refusal(`"${row.file}" is still coming. Wait for it to finish and try again.`);
  if (row.cannotOpen) throw new Refusal(row.cannotOpen);
}

/** Open only a current, local file from a folder that is still on. A cached or client-supplied path is never enough. */
async function currentFiles(row: Listed, dir: string) {
  const list = await scan({ dir });
  const state = list.folders.find(f => f.path === row.folder && f.on);
  if (!state?.there || state.looking) throw new Refusal("This folder is unavailable or still being read. Try again in a moment.");
  const files = list.designs.filter(d => d.folder === row.folder).flatMap(d => [d, ...d.copies ?? []]);
  const here = files.find(d => d.file === row.file);
  if (!here) throw new Refusal("This design has moved. Choose it again in the list.");
  checkAvailable(here);
  return { here, files };
}

async function readLocal(row: Listed) {
  const file = path.join(row.folder, row.file);
  let design: Design;
  try { design = checkKept(JSON.parse(await fs.promises.readFile(file, "utf8"))); }
  catch (e) {
    if (e instanceof SyntaxError) throw new Refusal(`"${row.file}" is still coming. Wait for it to finish and try again.`);
    throw e;
  }
  if (hashOf(design) !== row.sha256) throw new Refusal("The design changed while it was being opened. Choose it again in the list.");
  return design;
}

export async function openLibraryDesign(row: Listed, dir = dataDir()) {
  checkAvailable(row);
  const { here, files } = await currentFiles(row, dir);
  if (row.sha256 !== here.sha256) throw new Refusal("That copy has changed. Choose it again in the list.");
  const design = await readLocal(here);
  const seen = files.filter(d => samePiece(d, design)).map(d => d.sha256);
  return { row: here, design, seen };
}

function samePiece(d: Pick<Design, "customer" | "job" | "item">, old: Design) {
  return d.customer.toLowerCase() === old.customer.toLowerCase() && d.job.toLowerCase() === old.job.toLowerCase() && d.item === old.item;
}

const mark = (hash: string) => hash.slice(0, 16); // CAD: same readable mark length as a job record
type Opened = Awaited<ReturnType<typeof openLibraryDesign>>;
interface Copy { file: string; design: Design; by: string; at: string }

/** The original is never touched. Save each edit separately, including when both computers picked the same version offline. */
export async function saveLibraryDesign(opened: Opened, edited: Design, who: Who, dir = dataDir()) {
  const { nextVersion } = await import("@gerarden-cad/cli");
  const old = checkKept(opened.design), draft = checkKept(edited), job = jobName(old);
  if (!samePiece(draft, old) || draft.version !== old.version) throw new Refusal("Change the design you opened. The new version is named when it is saved.");
  if (hashOf(old) === hashOf(draft)) throw new Refusal("Nothing changed. No new version was saved.");
  buildDesign(draft);
  const { here, files } = await currentFiles(opened.row, dir);
  if (!samePiece(here, old)) throw new Refusal("Another design has taken this file's place. Choose the design again in the list.");
  const siblings = files.filter(d => samePiece(d, old) && d.sha256);
  const arrived = siblings.filter(d => !opened.seen.includes(d.sha256));
  const incoming = await Promise.all(arrived.map(readLocal));
  const place = path.dirname(path.join(here.folder, here.file));
  return oneAtATime(job, mine => {
    const past = versions(job, old.item, dir);
    const choices: Copy[] = incoming.map((design, i) => {
      const row = arrived[i]!, saved = past.find(e => (e.data as { sha256?: string })?.sha256 === row.sha256);
      // A library save carries who and when across computers even with the job record on the other PC.
      const source = row.name.includes(mark(row.sha256!)) ? design.source : undefined;
      return { file: row.file, design, by: saved?.by ?? source?.savedBy ?? "Unknown writer", at: saved?.at ?? source?.savedAt ?? row.changed };
    });
    const taken = new Set([...siblings, ...past].map(d => d.version));
    let version = nextVersion(old.version);
    while (taken.has(version)) {
      const next = nextVersion(version);
      if (next === version) throw new Refusal("The version number is too large to count up. Nothing was written.");
      version = next;
    }
    const at = new Date().toISOString(), by = who.by.trim();
    const design = checkKept({ ...draft, version, source: { ...draft.source, savedBy: by, savedAt: at } });
    const name = safeName(`${old.item} ${version}`) + " " + mark(hashOf(design)) + ".json";
    const full = path.join(place, name);
    const source = { by, why: `The version before ${version}, recorded when it was changed` };
    const check = preflightVersionRecords(old, design, who, source, dir);
    writeWhole(full, JSON.stringify(design, null, 2) + "\n", mine);
    const saved = { file: path.posix.join(path.posix.dirname(here.file), name), design, by, at };
    choices.push(saved);
    let backup;
    try {
      backup = recording(() => {
        if (!past.some(e => e.version === old.version)) recordDesign(old, source, dir);
        recordDesign(design, who, dir, old);
        record(check, dir);
      }).backup;
    } catch (e) {
      throw new Error(`Saved ${name}, but the job record could not be completed. ${(e as Error).message}`, { cause: e });
    }
    const words = choices.map(c => `${c.by} saved ${c.design.item} ${c.design.version} at ${c.at}.`);
    if (choices.length > 1) words.push("Another copy arrived while you worked. All copies are kept. Choose which one to continue.");
    if (!backup.ok) words.push(backup.message);
    return { saved, choices, message: words.join(" "), backup };
  }, dir);
}

// ---- kept up to date

interface Held { folder: Folder; now: Scanned; watchers: Map<string, fs.FSWatcher>; ino: number; busy: boolean; broken: boolean; unwatched: string; stop: AbortController; timer?: NodeJS.Timeout }

/**
 * The list, kept up to date until close(). onChange gets what was listed last time at once, then the whole list each time
 * something in it changes. A folder that cannot be watched (a network drive) is looked at again every everyMs, and says so.
 * After close() nothing more is read or told. One that can be watched is looked at too, ten times less often, for a change the computer did not tell of.
 */
export function watchLibrary(o: { onChange: (now: Library) => void; onFound?: (rows: Listed[]) => void; dir?: string; everyMs?: number; waitMs?: number; attributes?: Attributes }): { close: () => void } {
  const dir = o.dir ?? dataDir(), every = o.everyMs ?? 30000; // CAD: 30 seconds
  let list = folders(dir), held = new Map<string, Held>(), closed = false, told = "", trouble: string | undefined, note: string | undefined, turn = 0;

  const tell = () => {
    if (closed) return;
    const states = list.map((f) => {
      const h = held.get(f.path);
      return h ? { ...h.now.state, ...f, notes: [...h.now.state.notes, ...(h.unwatched && h.now.state.there ? [h.unwatched] : [])] } : off(f);
    });
    const scans = list.map(f => held.get(f.path)?.now);
    const designs = scans.flatMap(s => s ? withCopies(s.rows) : []);
    if (!states.some(s => s.looking && !s.slow)) note = remember(dir, scans);
    const now: Library = { folders: states, designs, ...(trouble ? { trouble } : {}), ...(note ? { note } : {}) };
    const text = JSON.stringify(now, (k, v: unknown) => (k === "again" ? undefined : v)); // not a change the person sees
    if (text === told) return;
    told = text;
    o.onChange(now);
  };
  const drop = (h: Held, gone: (at: string) => boolean = () => true) => { for (const [at, w] of h.watchers) if (gone(at)) { w.close(); h.watchers.delete(at); } };
  /** Changes come in bursts, so a folder is looked at a moment after the first one. */
  const soon = (h: Held) => { if (!h.stop.signal.aborted) h.timer ??= setTimeout(() => { h.timer = undefined; if (h.busy) soon(h); else void lookIn(h); }, 200); }; // CAD: a fifth of a second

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
    if (h.busy || h.stop.signal.aborted) return;
    h.busy = true;
    const have = byName(h.now.state.lastKnown ?? h.now.rows);
    // Keep one read in flight. A slow folder reports its last list without queuing more reads behind it.
    const late = setTimeout(() => {
      h.now = unfinished(h.folder, [...have.values()].sort(byFile), true);
      tell();
    }, o.waitMs ?? 3000); // CAD: 3 seconds
    late.unref();
    try { h.now = await scanFolder(h.folder, have, dir, h.stop.signal, o.onFound, o.attributes); }
    finally { clearTimeout(late); h.busy = false; }
    if (h.stop.signal.aborted) return;
    if (watch(h)) soon(h);
    tell();
  };
  const stop = (h: Held) => { h.stop.abort(); clearTimeout(h.timer); h.timer = undefined; drop(h); };
  /** Starts on each folder that is on, from what the cache has, and lets the others go. */
  const take = () => {
    const cache = readCache(dir), was = held;
    held = new Map(list.filter((f) => f.on).map((f) => {
      return [f.path, was.get(f.path) ?? { folder: f, watchers: new Map(), ino: 0, busy: false, broken: false, unwatched: "", stop: new AbortController(), now: unfinished(f, cache.get(f.path) ?? []) }];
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
      else if (!h.busy) fs.promises.stat(h.folder.path).then((s) => s.ino, () => -1).then((ino) => { if (ino !== h.ino) void lookIn(h); });
    }
  }, every);
  return { close: () => { closed = true; clearInterval(again); for (const h of held.values()) stop(h); } };
}
