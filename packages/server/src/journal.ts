// The job journal ("capture data now", Dave 2026-12-08). A permanent record of
// every design version, check result, set of files made, shop correction,
// customer change and approval, each with who and why, so the golden jobs can
// later become the exam and the training data for our own model.
//
// Kept in <data>/journal/, where <data> is IVALDI_DATA if set, else data/ in
// the repo (git ignores it: customer designs never go in the repo). Each
// writer (this computer, for this data folder) adds to a file of its own,
// <job>~<writer>.jsonl, so a sync program that keeps one file of each name
// loses nothing (step L2a). After a restore it goes on in a new one,
// <job>~<writer>.2.jsonl and so on. <job>.jsonl, from before that, is only read. A
// job's history is all its files. One JSON object per line, append only: a line is
// never rewritten or deleted. Each entry carries the sha256 of the line
// before it (prev), so a line changed or taken out after the fact is found
// (verify). Money is never kept here (it lives on the
// pricing side, server-only), so a cost, rate, margin, price, markup or labour
// key anywhere in an entry is refused. Node only: the app never imports this.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { buildDesign, carried, checkDesign, checkKept, countSolids, FINISH_WORDS, fractionWithDecimal, intentOf, Refusal, renamedSizes, safeName, solidsNotChecked, solidsWith, STOCK, withNames, type Design, type DrawnStep } from "@gerarden-cad/core";
import { fails, runChecks } from "@gerarden-cad/geom";
import { backUpKept, keptIn } from "./kept.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");

export interface StorageFolders { data: string; backup: string | undefined }

// The desktop listener supplies its own folders for the whole request, including async Save and Shop work.
export const listenerFolders = new AsyncLocalStorage<StorageFolders>();

export const KINDS = ["design", "check", "output", "correction", "customer-change", "approval"] as const;
export type Kind = (typeof KINDS)[number];

export interface Entry {
  /** When, ISO 8601 in UTC. */
  at: string;
  kind: Kind;
  job: string;
  item: string;
  version: string;
  /** Who did it or asked for it. */
  by: string;
  /** Why, in a few plain words. */
  why: string;
  data: unknown;
  /**
   * The sha256 of the line before this one in the job's journal file (of the
   * empty text for the first line), so an edit after the fact breaks the chain.
   * Entries written before 9 Dec 2026 have none; the chain starts at the first that does.
   */
  prev?: string;
  /** Its place in the job's history, when this computer's clock said an earlier time than an entry already there. */
  after?: string;
}

/** Whether a journal was copied to its backup folder, in plain words. */
export interface Backup { ok: boolean; message: string }

export interface Who { by: string; why: string }

/** One difference between two design versions. "from" is missing when the value was added, "to" when it was taken out. */
export interface Change { path: string; from?: unknown; to?: unknown }

/** The data folder: IVALDI_DATA when set, else data/ in the repo. */
export function dataDir(): string {
  const folders = listenerFolders.getStore();
  if (folders) return folders.data;
  const env = process.env.IVALDI_DATA;
  return env && env.trim() ? path.resolve(env) : path.join(ROOT, "data");
}

/** The company Google Drive copy of the journal (Dave 2026-12-08, "PC, backed up to Drive"). */
// shortcut: the company Drive is G: on the shop PC, so this default is Windows only; other computers set IVALDI_BACKUP.
export const DRIVE_BACKUP = path.win32.join("G:\\", "My Drive", "Gerarden Fabrication", "Metadata", "Ivaldi CAD", "Job record");

/**
 * Where a journal folder is backed up: IVALDI_BACKUP when set ("off" turns it
 * off), else the company Drive, but only for the real data folder (data/ in the
 * repo, IVALDI_DATA unset). Test and temp folders are never backed up to the Drive.
 */
export function backupDir(dir: string, platform: string = process.platform): string | undefined {
  const folders = listenerFolders.getStore();
  if (folders) return folders.backup;
  const env = process.env.IVALDI_BACKUP?.trim();
  if (env) return env.toLowerCase() === "off" ? undefined : path.resolve(env);
  if (process.env.IVALDI_DATA?.trim()) return undefined;
  return platform === "win32" && path.resolve(dir) === path.join(ROOT, "data") ? DRIVE_BACKUP : undefined;
}

/**
 * Copies one job's journal to the backup folder. The journal only ever grows,
 * so the backup is only ever written over when its copy is an exact start of
 * this PC's file: a backup that is longer, or differs, may hold entries this
 * PC lost or show an edit made here after the fact, and is never overwritten.
 */
export function backupJob(job: string, dir = dataDir(), backup = backupDir(dir)): Backup {
  if (!backup) return { ok: true, message: NO_BACKUP };
  return oneWait(() => {
    let files: string[];
    try { ({ files } = journalFiles(job, dir)); } catch (err) { return { ok: false, message: (err as Error).message }; } // the entry is in by now, so this is no failed save
    return backupHeld(new Map(files.map((file) => [file, backup])));
  });
}

/** Why a file or a folder could not be read, or written, in words. */
export function readWords(err: unknown, doing = "read"): string {
  const { code } = err as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR" ? "it is not there"
    : code === "EACCES" || code === "EPERM" || code === "EROFS" ? `this computer does not let you ${doing} it${doing === "read" ? "" : ", or another program holds it"}`
    : code === "EBUSY" ? "another program has it open"
    : code === "ENOSPC" ? "the disk is full"
    : `it could not be ${doing === "read" ? doing : "written"} (${code ?? "no reason given"})`;
}

const isHeld = (e: unknown) => ["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "");
/** What the save going on now may still wait: how often it asks again for held files, and how long it has stood in line for locks, in ms. */
let waits: { asks: number; line: number } | undefined;
/** Everything fn does has one wait for held files together. Once that is used up, each other file is tried once. */
function oneWait<T>(fn: () => T): T {
  if (waits) return fn();
  waits = { asks: 200, line: 0 }; // CAD: 200 tries, about 1 s, or 3 where Windows naps longer
  try { return fn(); } finally { waits = undefined; }
}
/** Whether to try once more, a moment later: Windows gives no file that a sync program or a virus scanner has open. */
function again(e: unknown): boolean {
  if (!isHeld(e) || waits!.asks-- <= 0) return false;
  nap();
  return true;
}
const patient = <T>(fn: () => T): T => oneWait(() => {
  for (;;) try { return fn(); } catch (e) { if (!again(e)) throw e; }
});
/** Reads or takes away a file: undefined when it is not there. Never for writing, where that is a failure. */
function ifThere<T>(fn: () => T): T | undefined {
  try { return patient(fn); } catch (e) { if (["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException).code ?? "")) return undefined; throw e; }
}

/** A failure for the person at the app: what to do first, then the file's name and why. No folder, and none of the system's words. */
export interface Plain { todo: string; why: string; /** Whether the entry is in could not be seen. */ unsure?: true }
export function plainOf(err: unknown): Plain | undefined {
  for (let e = err; e instanceof Error; e = e.cause) if ("plain" in e) return e.plain as Plain;
  return undefined;
}
/** A failure in words, with the system's own after them. Not a Refusal: what was asked for is right. */
function said(at: string, why: (name: string) => string, err: unknown, more: { unsure?: true; reading?: string } = {}): Error {
  const { code, message } = err as NodeJS.ErrnoException, { unsure, reading } = more;
  const todo = unsure ? "Look at the job's history before you save again" : code === "ENOSPC" ? "Make room on the disk, then save again" : "Try again in a moment";
  const plain: Plain = { todo, why: why(path.basename(at)), ...(unsure ? { unsure } : {}) };
  return Object.assign(new Error(`${why(at)} ${todo}. (${message})`, { cause: err }), { code, plain, reading });
}
function inWords(at: string, doing: "read" | "write to" | "remove", err: unknown, added = doing === "read" ? "" : ", so nothing was added"): unknown {
  const { code } = err as NodeJS.ErrnoException;
  if (!code || plainOf(err)) return err;
  const did = { read: "read", "write to": "written", remove: "removed" }[doing];
  const held = doing === "read" && (code === "EPERM" || code === "EACCES") ? ", or another program holds it" : ""; // readWords says it of the others
  return said(at, (name) => `"${name}" could not be ${did}${added}: ${readWords(err, doing)}${held}.`, err, doing === "read" ? { reading: at } : {});
}
/** The same for a save that stops before its entry goes in: what could not be read says that too. */
function notAdded(e: unknown): unknown {
  const { reading, cause } = e as { reading?: string; cause?: unknown };
  return reading ? inWords(reading, "read", cause, ", so nothing was added") : e;
}
/** One call on a file or a folder: asked again while another program holds it, and in words when it fails all the same. */
function ask<T>(at: string, doing: "read" | "write to", fn: () => T): T {
  try { return patient(fn); } catch (e) { throw inWords(at, doing, e); }
}
/** The text of a record, or undefined when it is not there. */
const textOf = (file: string) => ask(file, "read", () => ifThere(() => fs.readFileSync(file, "utf8")));
const namesIn = (folder: string) => ask(folder, "read", () => ifThere(() => fs.readdirSync(folder))) ?? [];

const NO_BACKUP = "No backup folder for this data folder (IVALDI_BACKUP is off, or IVALDI_DATA points elsewhere), so nothing was copied.";

/**
 * Copies a journal file to the backup folder (QA 2026-12-09, M3): only when
 * the backup's copy is an exact start of this PC's file; written under a new
 * name, renamed into place, then read back and compared byte for byte.
 * Another writer's file goes under a name with this one's mark, as that writer may use the same backup folder.
 */
function backupFile(file: string, backup: string): Backup {
  const own = path.basename(file), dir = path.dirname(path.dirname(file)), marks = [writer(), ...(spare ? [spare] : [])].map((w) => markOf(w, dir));
  const me = marks.find((m) => turnOf(own, m)) ?? marks[0]!;
  const name = WRITTEN.test(own) && !turnOf(own, me) ? own.replace(/\.jsonl$/, ` (${me}).jsonl`) : own;
  const copy = path.join(backup, name);
  let tmp: string | undefined;
  try {
    const local = ask(file, "read", () => ifThere(() => fs.readFileSync(file)));
    if (!local) return { ok: true, message: "Nothing recorded yet." };
    const there = ifThere(() => fs.readFileSync(copy));
    if (there) {
      if (there.length > local.length && there.subarray(0, local.length).equals(local) && othersHold(file, local, me)) {
        return { ok: true, message: `The backup at ${copy} already holds all of this PC's copy, and more. It stays as it is.` };
      }
      if (there.length > local.length) {
        return { ok: false, message: `The backup of ${name} is longer than this PC's copy, so it was not overwritten. It may hold entries this PC lost: tell Dave.` };
      }
      if (!local.subarray(0, there.length).equals(there)) {
        return { ok: false, message: `The backup of ${name} does not match the start of this PC's copy, so it was not overwritten: a line was changed on one of them after it was written. Tell Dave.` };
      }
      if (there.length === local.length) return { ok: true, message: `The backup at ${copy} is already up to date.` };
    }
    patient(() => fs.mkdirSync(backup, { recursive: true }));
    const made = tmp = path.join(backup, `${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`);
    patient(() => fs.writeFileSync(made, local));
    patient(() => fs.renameSync(made, copy));
    tmp = undefined;
    if (!patient(() => fs.readFileSync(copy)).equals(local)) {
      return { ok: false, message: `The backup of ${name} was written to ${copy}, but reading it back does not give the same bytes. Tell Dave.` };
    }
    return { ok: true, message: `Backed up to ${copy} and read back: it matches.` };
  } catch (err) {
    const later = "The next save of this job copies it.";
    if (plainOf(err)) return { ok: false, message: `${own} was not copied to the backup folder, because of a file on this computer. ${later} ${(err as Error).message}` };
    const room = (err as NodeJS.ErrnoException).code === "ENOSPC" ? "Make room there. " : "";
    return { ok: false, message: `Could not reach the backup folder ${backup} to copy ${name}: ${readWords(err, "write to")}. ${room}${later} (${(err as Error).message})` };
  } finally {
    if (tmp) try { fs.rmSync(tmp, { force: true }); } catch { /* held: a spare file, never read, and no reason to say the entry is not kept */ }
  }
}

/** Backs up every job's journal and every kept file; says how many were copied and which failed. */
export function backupAll(dir = dataDir(), backup = backupDir(dir)): { copied: number; files: number; failed: string[] } {
  const out = { copied: 0, files: 0, failed: [] as string[] };
  if (!backup) return out;
  return oneWait(() => {
    const folder = path.join(dir, "journal");
    let names: string[] = [];
    try { names = namesIn(folder); } catch (err) { out.failed.push((err as Error).message); }
    for (const f of names.filter((n) => n.endsWith(".jsonl")).sort()) {
      const r = backupFile(path.join(folder, f), backup);
      if (r.ok) out.copied++; else out.failed.push(r.message);
    }
    for (const f of keptIn(dir)) {
      const r = backUpKept(f, backup);
      if (r.ok) out.files++; else out.failed.push(r.message);
    }
    return out;
  });
}

/** The job name the journal files a design under: customer and job, as the shop files folder is named. */
export const jobName = (d: Pick<Design, "customer" | "job">): string => `${d.customer} ${d.job}`;

/** The file this writer adds a job's entries to. It may not be there yet. */
export function journalFile(job: string, dir = dataDir()): string {
  return journalFiles(job, dir).own;
}

/**
 * Whether a backup that is longer than this PC's copy is no sign of a loss that has to be said each time: the copy is the
 * sync's or another writer's, still on its way, or this writer has seen that its file is an older one and went on in a new one.
 */
function othersHold(file: string, local: Buffer, me: string): boolean {
  const own = path.basename(file), folder = path.dirname(file);
  if (/ \(.*\)\.jsonl$/.test(own) || (/~[0-9a-f]{16}/.test(own) && !turnOf(own, me))) return true; // CAD: the letters in a mark
  const start = own.replace(/(~[0-9a-f]{16}(\.\d+)?)?\.jsonl$/, ""), first = local.toString("utf8").split("\n")[0]!; // CAD: as above
  return namesIn(folder).some((n) => n !== own && n.endsWith(".jsonl") &&
    ((n.startsWith(start + "~") && turnOf(n, me) > turnOf(own, me)) || textOf(path.join(folder, n))?.startsWith(first)));
}

/** The real place of a folder that may not be there: the nearest one above it that is, then the rest. */
export function realOf(p: string): string {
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
/** The same words for a folder however it is reached. */
const placeKey = (dir: string) => { const r = realOf(dir); return process.platform === "win32" ? r.toLowerCase() : r; };

/** A file one writer adds to. */
const WRITTEN = /~[0-9a-f]{16}(\.\d+)?\.jsonl$/; // CAD: the length of a writer's mark
/** Which of this writer's files for a job it is, from 1, or 0 for a file that is not this writer's. */
function turnOf(name: string, me: string): number {
  const m = /~([0-9a-f]{16})(?:\.(\d+))?\.jsonl$/.exec(name); // CAD: as above
  return m?.[1] === me ? Number(m[2] ?? 1) : 0;
}

/**
 * Who writes: the number in the person's own folder. notes: only for a passing number, which this program makes for itself and
 * uses for the entries it cannot add as the real writer, because the number or the note is held or cannot be kept. It has
 * files of its own that nobody else adds to, so that loses nothing, and the real one goes on as soon as it can be read.
 */
interface Writer { file: string; id: string; notes?: Map<string, string> }
let known: Writer | undefined, spare: Writer | undefined;
/** IVALDI_WRITER_DIR: for a data folder that is thrown away (endpoint-worker.ts), so nothing of it stays in the person's own. */
const numberFile = () => path.join(process.env.IVALDI_WRITER_DIR || path.join(os.homedir(), ".ivaldi"), "writer");
const passing = (file = numberFile()): Writer => spare?.file === file ? spare : (spare = { file, id: crypto.randomUUID(), notes: new Map() });
/** The real writer, or the passing one while its number cannot be read or made. That is waited for once, then only looked at. */
function writer(): Writer {
  const file = numberFile();
  if (known?.file === file) return known;
  const id = oneWait(() => {
    const { asks } = waits!;
    if (spare?.file === file) waits!.asks = 0;
    try { return writerId(file); } finally { if (spare?.file === file) waits!.asks = asks; }
  });
  return id ? (known = { file, id }) : passing(file);
}
/**
 * The mark of who writes in this data folder. It comes from a number kept in the person's own folder, never in the data
 * folder, with the computer's name and the folder's place, so a copy of either folder is another writer.
 * shortcut: a whole disk copied to a computer that keeps the same name, or put back with its records, is the same writer; ask for a new number if that is ever done.
 */
const markOf = (w: Writer, dir: string) => sha256(JSON.stringify([w.id, os.hostname(), placeKey(dir)])).slice(0, 16); // CAD: as long as the mark of a job name

/** The number, made once: of two first starts at the same moment one makes it and the other reads it. */
function writerId(file: string): string | undefined {
  const read = () => /^[0-9a-f-]{36}$/.exec(ifThere(() => fs.readFileSync(file, "utf8"))?.trim() ?? "")?.[0]; // CAD: the letters in a UUID
  const make = () => patient(() => fs.writeFileSync(file, crypto.randomUUID() + "\n", { flag: "wx" }));
  try {
    patient(() => fs.mkdirSync(path.dirname(file), { recursive: true }));
    for (let n = 0; n < 50; n++) { // CAD: 50 tries, about a quarter of a second, for another one to finish writing it
      const there = read();
      if (there) return there;
      try { make(); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; nap(); }
    }
    patient(() => fs.rmSync(file)); // damaged: a new number is a new writer, which loses nothing
    make();
    return read();
  } catch { return undefined; } // it cannot be read or kept
}

// The last line this writer wrote for a job, and in which of its files, kept beside its number. A file that no longer holds
// that line is an older one, put back by a restore or a sync. To add to it would make two different files of one name.
const noteFile = (w: Writer, me: string, job: string) => path.join(path.dirname(w.file), "last", sha256(JSON.stringify([me, job.toLowerCase()])));
/** Undefined when nothing is noted. It throws when the note cannot be read. */
function noteOf(w: Writer, me: string, job: string): string | undefined {
  const file = noteFile(w, me, job);
  return w.notes ? w.notes.get(file) : ifThere(() => fs.readFileSync(file, "utf8"));
}
function setNote(w: Writer, me: string, job: string, note: string | undefined): void {
  const file = noteFile(w, me, job);
  if (w.notes) { if (note === undefined) w.notes.delete(file); else w.notes.set(file, note); return; }
  if (note === undefined) { patient(() => fs.rmSync(file, { force: true })); return; }
  // Written beside its place, then renamed, so a full disk leaves the note as it was and never an empty one.
  const beside = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    patient(() => fs.mkdirSync(path.dirname(file), { recursive: true }));
    patient(() => fs.writeFileSync(beside, note));
    patient(() => fs.renameSync(beside, file));
  } catch (e) {
    try { fs.rmSync(beside, { force: true }); } catch { /* a spare file, never read */ }
    throw e;
  }
}

function markedName(job: string, mark: string, end: string): string {
  end = ` ${mark}${end}`;
  // The temporary backup suffix is shorter than a lock set aside with its UUID.
  let room = 255 - ".new.lock.".length - 36 - 1 - end.length; // CAD: disk bytes less the lock, UUID, device prefix and ending
  let start = "";
  for (const letter of job) {
    room -= Buffer.byteLength(letter);
    if (room < 0) break;
    start += letter;
  }
  return safeName(start) + end;
}

// Cache the owners, never the entries. Watch just the active folder. A dropped watch falls back to checking every stamp.
// Each owner has the place in time of its last entry in that file.
const owners = new Map<string, { stat: fs.Stats; jobs: Map<string, number> }>();
let current = "", checked = 0, watch: fs.FSWatcher | undefined;
function watchRecords(folder: string, large: boolean) {
  if (folder !== current) {
    watch?.close();
    watch = undefined;
    current = folder;
    owners.clear();
  }
  if (large && !watch) {
    try {
      watch = fs.watch(folder, { persistent: false }, () => { checked = 0; });
      watch.on("error", () => { watch?.close(); watch = undefined; });
    } catch { /* a network drive may have no watch */ }
    checked = 0;
  }
}

/**
 * An entry's place in the history: its time, but never before the entry it was written after, in its own file or (after) in
 * another. So a clock that is behind cannot put a new version before the one it came from.
 */
const placeOf = (e: Entry, last: number) => Math.max(last, Date.parse(e.at) || 0, e.after ? Date.parse(e.after) || 0 : 0);

function ownersOf(name: string, file: string): Map<string, number> | undefined {
  const stat = ask(file, "read", () => fs.lstatSync(file, { throwIfNoEntry: false }));
  if (!stat?.isFile()) { owners.delete(name); return undefined; }
  const was = owners.get(name);
  if (was && was.stat.size === stat.size && was.stat.mtimeMs === stat.mtimeMs &&
      was.stat.ctimeMs === stat.ctimeMs && was.stat.ino === stat.ino) return was.jobs;
  const jobs = new Map<string, number>(), text = textOf(file);
  if (text === undefined) { owners.delete(name); return undefined; } // gone since
  for (const { l } of linesOf(text)) {
    try {
      const e = JSON.parse(l), job = e?.job;
      if (typeof job === "string") jobs.set(job.toLowerCase(), placeOf(e, jobs.get(job.toLowerCase()) ?? 0));
    } catch { /* readJournal reports broken lines */ }
  }
  owners.set(name, { stat, jobs });
  return jobs;
}

interface Records { own: string; files: string[]; by: Writer; me: string; note: string | undefined }
/** All records naming this job, in filename order, and the one this writer adds to. */
function journalFiles(job: string, dir: string, reading = false, by?: Writer): Records {
  const folder = path.join(dir, "journal"), key = job.toLowerCase();
  const names = namesIn(folder).filter(n => n.endsWith(".jsonl"));
  // Small folders need no watcher. Always list, recheck matches and refresh every stamp before writing.
  watchRecords(folder, names.length >= 100); // CAD: watching pays off at hundreds of files
  const warm = reading && !inside && watch && Date.now() - checked < 1000; // CAD: bound a missed event to one second
  const matches: string[] = [], cut: string[] = []; // cut: no line that reads, so it names no job yet
  for (const name of names) {
    const known = warm && owners.get(name);
    if (known && known.jobs.size && !known.jobs.has(key)) continue;
    const file = path.join(folder, name), jobs = ownersOf(name, file);
    if (jobs?.has(key)) matches.push(file);
    else if (jobs?.size === 0) cut.push(name);
  }
  if (warm && !matches.length) return journalFiles(job, dir);
  if (!warm && watch) checked = Date.now();
  matches.sort();
  if (reading && matches.length && !cut.length) return { own: "", files: matches, by: { file: "", id: "" }, me: "", note: undefined }; // a read adds nothing, so it needs no name to add to
  by ??= writer();
  let me = markOf(by, dir), note: string | undefined;
  // A note that cannot be read may name a line the newest file no longer holds. So this entry goes in the passing writer's file.
  try { note = noteOf(by, me, job); } catch { by = passing(by.file); me = markOf(by, dir); note = noteOf(by, me, job); }
  const [, noted, hash] = /^(\d+) ([0-9a-f]{64})$/.exec(note ?? "") ?? []; // CAD: the letters in a sha256
  let turn = Math.max(1, Number(noted ?? 0), ...matches.map((f) => turnOf(f, me)));
  const nameOf = (n: number) => path.join(folder, newName(job, names, `~${me}${n > 1 ? `.${n}` : ""}.jsonl`));
  // Only ever the newest one, and only when it holds the line noted last. That may be a line that was cut short.
  let own = note === undefined ? matches.find((f) => turnOf(f, me) === turn) ?? nameOf(turn)
    : [...matches, ...cut.map((n) => path.join(folder, n))].find((f) => turnOf(f, me) === turn && (lines(textOf(f) ?? "").some((l) => sha256(l) === hash)));
  while (!own) { const next = nameOf(++turn); if (!names.includes(path.basename(next))) own = next; }
  // The name of a cut file says whose it is, also of a copy the sync made, so it is read and reported.
  const start = fold(path.basename(own).replace(WRITTEN, ""));
  for (const name of cut) {
    if (fold(name).startsWith(start) && /^(\.jsonl$|~[0-9a-f]{16}| \(|-)/.test(fold(name).slice(start.length))) matches.push(path.join(folder, name)); // CAD: the letters in a mark
  }
  return { own, files: matches.length ? matches : [own], by, me, note };
}

const fold = (s: string) => s.normalize().toLowerCase();
/** The name of a new record: none that another job has. */
function newName(job: string, names: string[], end: string): string {
  if (!/[^ .]/.test(job)) throw new Refusal(`"${job}" cannot be used as a job name: give it some letters or numbers.`);
  const plain = job.length <= 120 && /^[A-Za-z0-9 ._-]+$/.test(job) && safeName(job) === job;
  const hash = crypto.hash("sha512", JSON.stringify(job));
  for (const n of [0, 16, 32, 64, 128]) { // CAD: double the number of hex digits through the full hash
    if (!n && !plain) continue;
    const name = n ? markedName(job, hash.slice(0, n), end) : job + end;
    // A cut first line has no owner yet. Preserve it and report it on retry.
    const folded = fold(name), there = names.find(other => fold(other) === folded);
    if (!there || owners.get(there)?.jobs.size === 0) return there ?? name;
  }
  throw new Refusal(`Every record name for "${job}" is already taken by another job. Nothing was written.`);
}

/** JSON with every object's keys sorted, so the same design always reads the same. */
export function stableJSON(v: unknown): string {
  if (v === undefined) return "undefined";
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : stableJSON(x))).join(",")}]`;
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableJSON(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

const sha256 = (b: string | Buffer) => crypto.createHash("sha256").update(b).digest("hex");

/** The sha256 of a design (of its sorted-key JSON). */
export const hashOf = (design: unknown): string => sha256(stableJSON(design));

const EM_DASH = String.fromCharCode(0x2014);
const MONEY_WORD = /^(cost|pric|markup|margin|labou?r)|^rates?$/i;

/** The first key, anywhere inside v, whose name is about money; or undefined. */
function moneyKey(v: unknown, at: string): string | undefined {
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) { const hit = moneyKey(v[i], `${at}[${i}]`); if (hit) return hit; }
  } else if (v !== null && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      const words = k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
      if (words.some((w) => MONEY_WORD.test(w))) return `${at}.${k}`;
      const hit = moneyKey(x, `${at}.${k}`);
      if (hit) return hit;
    }
  }
  return undefined;
}

/** While recording() runs: the journal files written, each with its backup folder (or false for none). */
let held: Map<string, string | false> | undefined;

/**
 * Runs fn, holding back the backups of what it records, then backs up each
 * journal it wrote once and says how that went (QA 2026-12-09, M4). A failed
 * backup never loses an entry: it is kept on this PC, and the miss is in the
 * answer, not a stray warning. fn must not wait (no await): the backups are
 * made as soon as it returns, or throws.
 */
export const recording = <T>(fn: () => T): { value: T; backup: Backup } => oneWait(() => {
  const outer = held;
  const mine = new Map<string, string | false>();
  held = mine;
  let value: T;
  let made: Backup = { ok: true, message: "Nothing new was written, so nothing needed backing up." };
  try {
    value = fn();
  } finally {
    // Even when fn throws, what it did record is backed up.
    held = outer;
    if (outer) { for (const [f, b] of mine) if (!outer.has(f) || b) outer.set(f, b); }
    else if (mine.size) made = backupHeld(mine);
  }
  if (outer) return { value, backup: { ok: true, message: "Backed up with the rest of this command." } };
  return { value, backup: made };
});

function backupHeld(files: Map<string, string | false>): Backup {
  const results = [...files].flatMap(([f, b]) => (b ? [backupFile(f, b)] : []));
  if (results.length === 0) return { ok: true, message: NO_BACKUP };
  const missed = results.filter((r) => !r.ok);
  return missed.length ? { ok: false, message: missed.map((r) => r.message).join(" ") } : { ok: true, message: results.map((r) => r.message).join(" ") };
}

/** The non-blank lines of a journal file's text, each with its line number (from 1). */
const linesOf = (text: string) => text.split("\n").map((l, n) => ({ l, n: n + 1 })).filter((x) => x.l.trim());
/** The same without the numbers. Of a file with nothing in it, one empty line, which is what its first entry comes after. */
const lines = (text: string) => { const all = linesOf(text).map((x) => x.l); return all.length ? all : [""]; };

interface Lock { mine: () => boolean; unlock: () => void }
/** The job lock this process holds now, if any. The work done under one never waits, so there is never more than one. */
let inside: { job: string; place: string; mine: () => boolean } | undefined;

/**
 * One piece of work on a job's record, done by one program at a time: another one waits until fn is done, and what fn
 * records goes in under the same lock (E22). fn must not wait (no await). mine() is false once another program has taken
 * the lock over, and a save then stops before it writes.
 */
export const oneAtATime = <T>(job: string, fn: (mine: () => boolean) => T, dir = dataDir()): T => oneWait(() => {
  const folder = path.join(dir, "journal");
  ask(folder, "write to", () => fs.mkdirSync(folder, { recursive: true }));
  // One lock for the job, whoever writes and however it is spelled.
  let lock: Lock;
  try { lock = lockJournal(path.join(folder, sha256(job.toLowerCase())), job); } catch (e) { throw notAdded(e); }
  const outer = inside;
  try {
    inside = { job: job.toLowerCase(), place: placeKey(dir), mine: lock.mine };
    return fn(lock.mine);
  } finally { inside = outer; lock.unlock(); }
});

/** Locks of this program that another program held as they were let go, each with its place. Nobody here waits for them, and the next save takes them away. */
const left = new Map<string, string>();

/**
 * Whether a lock was left behind. It says the computer, the process number and a mark of its own. shortcut: Windows uses
 * process numbers again, so a lock is taken over after 2 minutes even when its number is in use; upgrade if a save ever
 * takes that long. One from another computer, or an old one with no number, goes by its age. stood: how long it has been
 * seen here with no change, in ms. That is what counts for a lock with a time still to come, from another clock.
 */
function leftBehind(lock: string, text: string, stood: number): boolean {
  if (left.has(text)) return true;
  let age: number;
  try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch { return false; } // gone already
  const [host, pid] = text.split("\n");
  const here = host === os.hostname() && Number(pid);
  if (here) try { process.kill(Number(pid), 0); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ESRCH") return true; } // signal 0 only asks
  if (!here || age < 0) return Math.max(age, stood) > 10000; // CAD: a lock with no process to ask about is stale after 10 s
  return age > 120000; // CAD: 2 minutes, see above
}

/**
 * Takes the job's lock file, so a second writer (the app's Save and a command at the same moment) waits instead of
 * reading the same last line (audit 2026-12-14, finding 2).
 */
function lockJournal(file: string, job: string): Lock {
  const lock = `${file}.lock`, text = `${os.hostname()}\n${process.pid}\n${crypto.randomUUID()}`;
  for (const [was, at] of left) try { if (fs.readFileSync(at, "utf8") === was) fs.unlinkSync(at); left.delete(was); } catch (e) { if (!isHeld(e)) left.delete(was); }
  // Only a lock that is not there reads as none: one Windows will not open for a moment is asked again, or its owner would leave it behind.
  const read = textOf, remove = (f: string) => ifThere(() => fs.unlinkSync(f));
  const mine = () => read(lock) === text;
  const t0 = performance.now(); // never set back, as the computer's clock can be
  let seen = "", since = t0;
  const stamp = () => { try { return fs.statSync(lock).mtimeMs; } catch { return 0; } };
  for (;;) {
    try {
      // Windows says "not permitted" for a moment while the last one's lock is going; a folder that takes no files says it on and on.
      patient(() => {
        const fd = fs.openSync(lock, "wx");
        try { try { fs.writeSync(fd, text); } finally { fs.closeSync(fd); } } catch (e) {
          try { remove(lock); } catch { left.set(text, lock); }
          throw e;
        }
      });
      waits!.line += performance.now() - t0;
      // Held as it is let go: what was done under it is done, so that is no failure.
      return { mine, unlock: () => { try { if (mine()) remove(lock); } catch { left.set(text, lock); } } };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw inWords(path.dirname(lock), "write to", err);
    }
    const was = read(lock);
    if (seen !== `${was} ${stamp()}`) { seen = `${was} ${stamp()}`; since = performance.now(); }
    const stood = performance.now() - since;
    if (was !== undefined && leftBehind(lock, was, stood)) {
      // Two can see the same dead lock. It is moved aside and read again: a new one, moved by mistake, is put back.
      const aside = `${lock}.${crypto.randomUUID()}`;
      let moved = false;
      try { fs.renameSync(lock, aside); moved = true; } catch (e) { if (isHeld(e) && !again(e)) throw inWords(lock, "remove", e); } // else another one moved it first
      if (moved) {
        try { if (read(aside) !== was || !leftBehind(aside, was, stood)) fs.copyFileSync(aside, lock, fs.constants.COPYFILE_EXCL); } catch { /* another one has the lock by now, or the one it was sees that it lost it */ }
        try { remove(aside); } catch { /* a spare file, never read */ }
      }
    }
    // The wait for the job's lock and the wait for an older Ivaldi's are one.
    if (performance.now() - t0 + waits!.line > 15000) throw new Refusal(`Another save for "${job}" is still running. Nothing was written. Try again in a moment.`); // CAD: 15 s, half of what the app waits for an answer
    nap();
  }
}
const nap = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); // CAD: wait 5 ms between tries on a 4-byte shared cell

function validateRecord(e: Omit<Entry, "at" | "prev">): void {
  if (!KINDS.includes(e.kind)) throw new Refusal(`"${String(e.kind)}" is not something the journal keeps. Kinds: ${KINDS.join(", ")}.`);
  if (typeof e.by !== "string" || !e.by.trim()) throw new Refusal(`Say who: "by" must name the person (for example "Brandon").`);
  if (typeof e.why !== "string" || !e.why.trim()) throw new Refusal(`Say why: "why" must give the reason in a few words.`);
  for (const k of ["job", "item", "version"] as const) {
    if (typeof e[k] !== "string" || !e[k].trim()) throw new Refusal(`"${k}" must be a non-empty text.`);
  }
  const hit = moneyKey(e.data, "data");
  if (hit) throw new Refusal(`The journal never keeps money: "${hit}" looks like a cost, rate, margin, price, markup or labour figure. Money is kept on the pricing side only.`);
}

function recordLine(e: Omit<Entry, "at" | "prev">, at: string, prev: string, after?: string) {
  const entry: Entry = {
    at, kind: e.kind, job: e.job, item: e.item, version: e.version, by: e.by.trim(), why: e.why.trim(), data: e.data ?? {}, prev, ...(after ? { after } : {}),
  };
  const line = JSON.stringify(entry);
  if (line.includes(EM_DASH)) throw new Refusal(`The journal follows the house rule: no em dash. Use a plain hyphen instead.`);
  return { entry, line };
}

/**
 * Adds one entry to the job's journal on this PC, then copies the journal to
 * the backup folder (backup: a folder, false for none, default backupDir).
 * A failed backup never loses the entry: it is kept here and the miss is
 * reported (inside recording(), in its answer; else as a warning).
 * Refuses, in plain words, anything the journal must not keep.
 */
export function record(e: Omit<Entry, "at" | "prev">, dir = dataDir(), backup: string | false | undefined = backupDir(dir)): Entry {
  validateRecord(e);
  if (inside?.job !== e.job.toLowerCase() || inside.place !== placeKey(dir)) {
    return oneAtATime(e.job, () => record(e, dir, backup), dir);
  }
  let added: ReturnType<typeof addEntry>;
  try { added = addEntry(e, dir, inside.mine); } catch (err) { throw notAdded(err); }
  const { entry, file, files } = added;
  if (held) {
    for (const part of backup ? new Set([...files, file]) : [file]) {
      if (!held.has(part) || backup) held.set(part, backup || false);
    }
  } else if (backup) {
    const r = backupJob(e.job, dir, backup);
    if (!r.ok) console.warn(`The entry is kept on this PC, but the Drive backup missed: ${r.message} Run "node tools/record.ts backup" once the Drive is back.`);
  }
  return entry;
}

/**
 * Puts one entry in this writer's file, once, or throws and says truly what is in it. by: the writer to add it as. After an
 * add that failed the file is looked at before anything is said or tried again, as the line, or a part of it, may be in.
 */
function addEntry(e: Omit<Entry, "at" | "prev">, dir: string, mine: () => boolean, by?: Writer): { entry: Entry; file: string; files: string[] } {
  const stillOurs = (ours: boolean) => { if (!ours) throw new Error(`Another save for "${e.job}" took over the job record while this one was stopped, so nothing was added. Save again.`); };
  stillOurs(mine());
  const { own: file, files, by: who, me, note } = journalFiles(e.job, dir, false, by), turn = turnOf(file, me);
  // An older Ivaldi adds to the first file of the job, under that file's own lock. Always taken after the job's lock.
  const older = files[0] === file && fs.existsSync(file) ? lockJournal(file, e.job) : undefined;
  try {
    const at = new Date(), last = (list: string[]) => Math.max(0, ...list.map((f) => owners.get(path.basename(f))?.jobs.get(inside!.job) ?? 0));
    const others = last(files.filter((f) => f !== file)), after = others >= Math.max(at.getTime(), last([file])) ? new Date(others + 1).toISOString() : undefined;
    let before = textOf(file) ?? "", noted = "", part = false;
    for (;;) {
      const { entry, line } = recordLine(e, at.toISOString(), sha256(lines(before).at(-1)!), after);
      // The note goes first: stopped between the two, the next entry starts one more file, which loses nothing.
      if (noted !== line) try { setNote(who, me, e.job, `${turn} ${sha256(line)}`); noted = line; } catch { return addEntry(e, dir, mine, passing(who.file)); }
      // Close a cut line first so the new entry stands on its own.
      const guard = before && !before.endsWith("\n") ? "\n" : "";
      stillOurs(mine() && older?.mine() !== false); // right before the add. The note stays: by now it may be the other one's
      owners.delete(path.basename(file));
      try { fs.appendFileSync(file, guard + line + "\n", { encoding: "utf8", flag: "a" }); return { entry, file, files }; } catch (err) {
        let now: string | undefined;
        try { now = textOf(file); } catch { // the note stays too: right when the line is in, and one more file when it is not
          throw said(file, (name) => `"${name}" could not be written: ${readWords(err, "write to")}. It could not be read after that, so the entry may or may not be in it.`, err, { unsure: true });
        }
        if (now !== undefined && lines(now).includes(line)) return { entry, file, files };
        const same = (now ?? "").startsWith(before); // else a sync put another one in its place
        part ||= same && !!now?.slice(before.length).trim();
        if (same && again(err)) { before = now ?? ""; continue; }
        try { setNote(who, me, e.job, same && now !== undefined ? `${turn} ${sha256(lines(now).at(-1)!)}` : note); } catch { /* one more file, as above */ }
        throw part ? said(file, (name) => `"${name}" could not be written whole, so the entry is not kept: ${readWords(err, "write to")}. The part that is in it is skipped.`, err) : inWords(file, "write to", err);
      }
    }
  } finally { older?.unlock(); }
}

/** Whether a job's journal is as it was written; if not, the first line that is not. */
export interface Chain {
  ok: boolean;
  /** The line (from 1) that is not as it was written, or that has lost its link to the line before it. */
  line?: number;
  message: string;
}

function chainOf(job: string, text: string): Chain {
  let before: { l: string; n: number } | undefined;
  let started = false;
  for (const x of linesOf(text)) {
    let prev: unknown;
    let parsed = true;
    try { prev = (JSON.parse(x.l) as { prev?: unknown } | null)?.prev; } catch { parsed = false; }
    if (parsed && typeof prev === "string") {
      started = true;
      if (prev !== sha256(before?.l ?? "")) {
        const line = before?.n ?? x.n;
        return {
          ok: false, line, message: before
            ? `Line ${line} of the job record for "${job}" is not as it was written: line ${x.n} no longer matches it, so it was changed, or a line was taken out, after the fact. Do not edit the record by hand; tell Dave.`
            : `Line ${line} of the job record for "${job}" is not the start it was written after: a line before it was taken out after the fact. Tell Dave.`,
        };
      }
    } else if (parsed && started) {
      return { ok: false, line: x.n, message: `Line ${x.n} of the job record for "${job}" has lost its link to the line before it, so it was changed after the fact. Tell Dave.` };
    }
    before = x;
  }
  return started
    ? { ok: true, message: `The job record for "${job}" is as it was written.` }
    : { ok: true, message: `The job record for "${job}" has no chained entries yet (written before 9 Dec 2026, or empty), so it cannot be checked line by line.` };
}

/** Checks each file of a job's journal line by line: the first line that is not as it was written, with its line number (QA 2026-12-09, M3). */
export function verify(job: string, dir = dataDir()): Chain {
  const checks = journalFiles(job, dir).files.map(file => checkFile(job, file).chain), broken = checks.filter(check => !check.ok);
  return broken.length ? { ...broken[0]!, message: broken.map(check => check.message).join(" ") } : checks[0]!;
}

function checkFile(job: string, file: string) {
  const text = textOf(file) ?? "";
  const chain = chainOf(job, text);
  if (!chain.ok) chain.message += " File: " + path.basename(file);
  return { text, chain };
}

/** A line of the journal that does not read, skipped (QA 2026-12-09, M2). */
export interface BadLine { line: number; message: string }

/**
 * Everything in a job's journal, from all its files: every entry that reads,
 * once, in an order that is the same on every computer that has the same
 * files, whatever they are called; each line that does not (cut short, or edited by hand), named and
 * skipped, never thrown; and whether the chain holds (verify).
 */
export function readJournal(job: string, dir = dataDir()): { entries: Entry[]; bad: BadLine[]; chain: Chain } {
  const placed: { e: Entry; place: number }[] = [], bad: BadLine[] = [];
  const files = journalFiles(job, dir, true).files.map((file) => ({ file, ...checkFile(job, file) })), seen = new Set<string>(), designs = new Map<string, string>();
  const warnings = new Set<string>();
  let chain: Chain | undefined;
  if (files.length > 1) files.sort((a, b) => a.text < b.text ? -1 : a.text > b.text ? 1 : 0); // by what is in them, for entries of the same moment
  for (const { file, text, chain: checked } of files) {
    let last = 0;
    if (!checked.ok) warnings.add(checked.message);
    if (!chain || chain.ok) chain = checked;
    for (const { l, n } of linesOf(text)) {
      let e: Entry | null;
      try { e = JSON.parse(l) as Entry | null; } catch { e = null; }
      if (e === null || typeof e !== "object") {
        bad.push({ line: n, message: `Line ${n} of ${file} does not read (cut short, or edited by hand), so it was skipped. Do not edit the journal by hand; tell Dave.` });
        continue;
      }
      if (typeof e.job !== "string" || e.job.toLowerCase() !== job.toLowerCase()) continue;
      if (files.length > 1) last = placeOf(e, last);
      if (seen.has(l)) continue;
      placed.push({ e, place: last });
      if (files.length > 1) seen.add(l); // A sync copy can repeat the whole start of another record.
      if (e.kind === "design" && isObject(e.data)) {
        const key = JSON.stringify([e.item, e.version]);
        const hash = e.data.design ? hashOf(e.data.design) : e.data.sha256;
        if (typeof hash !== "string") continue;
        if (designs.has(key) && designs.get(key) !== hash) warnings.add(`${e.item} ${e.version} has different designs. Both are listed. Choose which to keep working on.`);
        designs.set(key, hash);
      }
    }
  }
  if (files.length > 1) placed.sort((a, b) => a.place - b.place);
  return { entries: placed.map((x) => x.e), bad, chain: warnings.size ? { ...chain, ok: false, message: [...warnings].join(" ") } : chain! };
}

/** Every entry for a job, in the order written. A line that does not read is skipped (readJournal names it). */
export function history(job: string, dir = dataDir()): Entry[] {
  return readJournal(job, dir).entries;
}

/** The design entries for one piece of a job, oldest first. */
export const versions = (job: string, item: string, dir = dataDir()): Entry[] =>
  history(job, dir).filter((e) => e.kind === "design" && e.item === item);

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

function diff(at: string, a: unknown, b: unknown, out: Change[]): void {
  if (stableJSON(a) === stableJSON(b)) return;
  if (isObject(a) && isObject(b)) {
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) diff(`${at}.${k}`, a[k], b[k], out);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    a.forEach((x, i) => diff(`${at}[${i}]`, x, b[i], out));
    return;
  }
  const c: Change = { path: at };
  if (a !== undefined) c.from = a;
  if (b !== undefined) c.to = b;
  out.push(c);
}

/**
 * What changed from design a to design b: params, overrides, qty, drawing, drawn parts, named sizes and version. A
 * renamed size is one change, sizes["W"].name; the boxes that only follow its new name are none.
 */
export function designChanges(before: Design, b: Design): Change[] {
  const out: Change[] = [], renamed = renamedSizes(before, b), a = renamed.length ? withNames(before, renamed) : before;
  for (const k of ["params", "overrides", "qty", "drawing"] as const) diff(k, a[k], b[k], out);
  drawnChanges(a.drawn ?? [], b.drawn ?? [], out);
  out.push(...carried(a, b));
  const at = (name: string) => `sizes[${JSON.stringify(name)}]`;
  for (const [from, to] of renamed) out.push({ path: `${at(from)}.name`, from, to });
  // Match the same name as the size resolver and compare the saved value, which may be formula text.
  const previousSizes = new Map((a.sizes ?? []).map((s) => [s.name.toLowerCase(), s]));
  for (const s of b.sizes ?? []) {
    const previous = previousSizes.get(s.name.toLowerCase());
    previousSizes.delete(s.name.toLowerCase());
    if (!previous) { out.push({ path: at(s.name), to: s }); continue; }
    diff(`${at(s.name)}.value`, previous.value, s.value, out);
    diff(`${at(s.name)}.note`, previous.note || undefined, s.note || undefined, out);
  }
  for (const s of previousSizes.values()) out.push({ path: at(s.name), from: s });
  diff("version", a.version, b.version, out);
  return out;
}

/**
 * A drawn part's places, each a whole x, y, z said as one move rather than three numbers, and a member's ends, said as
 * how both are cut (QA R-05: a member always has two ends, so a mitre is not "2 ends (had none)").
 */
const WHOLE = new Set(["at", "from", "to", "ends"]);

/**
 * A drawn part with what is not written read as what it builds as (QA R-05): no corner radius or chamfer is 0, no
 * holes, slots or notches is none, toward is no, a member is upright with square ends, and the finish is the one it
 * is made with (raw steel, or stained to match for wood). An empty list and no list, a 0 radius and none, are then the
 * same and no change. A plate drawn corner by corner (corners) has no corner radius, chamfer or notches of its own (its
 * corners carry their own), so those are left out of both versions when the new one is drawn that way.
 */
function asBuilt(d: Record<string, unknown>, corners: boolean): Record<string, unknown> {
  const n: Record<string, unknown> = { ...d };
  const fill = (k: string, v: unknown) => { if (n[k] === undefined) n[k] = v; };
  if (d.kind === "member") {
    fill("turn", 0);
    fill("ends", ["square", "square"]);
    fill("finish", "raw");
    return n;
  }
  for (const k of ["holes", "slots"]) fill(k, []);
  fill("toward", false);
  fill("finish", STOCK.get(String(d.stock))?.kind === "wood" ? "stain per job" : "raw");
  if (corners) { delete n.r; delete n.chamfer; delete n.notches; } else { fill("r", 0); fill("chamfer", 0); fill("notches", []); }
  return n;
}

/**
 * The drawn parts that changed, by name (QA NEW-03), each name unique in a design: drawn["Foot Pad"] added (to) or taken
 * out (from), drawn["Foot Pad"].at moved, drawn["Foot Pad"].holes[0].d and so on, and "drawn" with the names in their old
 * and new order when the same parts were put in a new order (their roles, drawn.1 and on, follow the order).
 */
function drawnChanges(a: readonly DrawnStep[], b: readonly DrawnStep[], out: Change[]): void {
  const at = (name: string) => `drawn[${JSON.stringify(name)}]`;
  const was = new Map(a.map((d) => [d.name, d as unknown as Record<string, unknown>]));
  const now = new Set(b.map((d) => d.name));
  for (const d of b) {
    const was1 = was.get(d.name);
    if (!was1) { out.push({ path: at(d.name), to: d }); continue; }
    const corners = (d as { shape?: unknown }).shape !== undefined;
    const o = asBuilt(was1, corners), n = asBuilt(d as unknown as Record<string, unknown>, corners);
    for (const k of [...new Set([...Object.keys(o), ...Object.keys(n)])].sort()) {
      if (!WHOLE.has(k)) { diff(`${at(d.name)}.${k}`, o[k], n[k], out); continue; }
      if (stableJSON(o[k]) === stableJSON(n[k])) continue;
      out.push({ path: `${at(d.name)}.${k}`, ...(o[k] !== undefined ? { from: o[k] } : {}), ...(n[k] !== undefined ? { to: n[k] } : {}) });
    }
  }
  for (const d of a) if (!now.has(d.name)) out.push({ path: at(d.name), from: d });
  const kept = (list: readonly DrawnStep[], other: Set<string>) => list.map((d) => d.name).filter((x) => other.has(x));
  const before = kept(a, now), after = kept(b, new Set(was.keys()));
  if (before.join("\n") !== after.join("\n")) out.push({ path: "drawn", from: before, to: after });
}

/**
 * One change in words, as "ivaldi history", compare, the app's What changed and node tools/record.ts history all say it
 * (QA R-06: one place, so the job record's own reader says the same): a drawn part's or a named size's change in plain
 * words, by its name, and any other change as its path, "params.w: 76 -> 80".
 */
export function changeText(c: Change): string {
  const [from, to] = apart(c.from, c.to, show);
  return drawnText(c) ?? sizeText(c) ?? `${c.path}: ${"from" in c ? from : "(none)"} -> ${"to" in c ? to : "(removed)"}`;
}
const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
/** Two values that differ, in words; two that would read the same are given as they are saved, every digit, a text in quotes. */
export function apart(from: unknown, to: unknown, say: (v: unknown) => string): [string, string] {
  const a = say(from), b = say(to), saved = (v: unknown) => (Array.isArray(v) ? v.map((x) => JSON.stringify(x)).join(", ") : JSON.stringify(v));
  return a !== b || from === undefined || to === undefined ? [a, b] : [saved(from), saved(to)];
}

// A drawn part's change in plain words (QA NEW-03, R-05): "drawn: Foot Pad moved from 0, 0, 1/4 to 6, 0, 1/4", by its
// name, in the sketch's own words (across and up, length and width, thickness toward you), never a code word.
const FIELD: Record<string, string> = {
  w: "width", h: "height", r: "radius", d: "size", x: "across", y: "up", plane: "sketch plane", color: "colour", depth: "depth",
};
/** A slot's w and h are its length and width, as the sketch says them. */
const SLOT_FIELD: Record<string, string> = { w: "length", h: "width", r: "end radius" };
/** One of each list, as the sketch numbers them: hole 1, slot 2, corner 3. */
const ONE: Record<string, string> = { holes: "hole", slots: "slot", notches: "notch", shape: "corner", ends: "end" };
const COUNTED = new Set(["holes", "slots", "notches", "shape"]);
const TURNS: Record<string, string> = { 0: "upright", 90: "a quarter turn", 180: "a half turn", 270: "a three quarter turn" };
const inches = (v: unknown): string => typeof v === "number" ? fractionWithDecimal(v)
  : Array.isArray(v) && v.every((x) => typeof x === "number") ? v.map((x) => fractionWithDecimal(x as number)).join(", ")
    : typeof v === "boolean" ? (v ? "yes" : "no") : v === undefined ? "not given" : show(v);
const finishWords = (v: unknown) => v === undefined ? "not given" : FINISH_WORDS[v as keyof typeof FINISH_WORDS] ?? show(v);
const endsWords = (v: unknown) => (Array.isArray(v) ? v : ["square", "square"]).join(", ");

/** A named size's change in plain words: what it is called, and from what to what. */
function sizeText(c: Change): string | undefined {
  const m = /^sizes\[("(?:[^"\\]|\\.)*")\](?:\.(value|name|note))?$/.exec(c.path);
  if (!m) return undefined;
  const name = JSON.parse(m[1]!) as string, value = (s: unknown) => inches((s as { value?: unknown }).value);
  if (m[2] === "name") return `sizes: ${name} renamed to ${show(c.to)}`;
  if (m[2] === "note") {
    const [was, now] = [c.from, c.to].map((v) => JSON.stringify(v));
    return `sizes: ${name} note ${was === undefined ? `added: ${now}` : now === undefined ? `removed (was ${was})` : `changed from ${was} to ${now}`}`;
  }
  if (m[2]) return `sizes: ${name} ${apart(c.from, c.to, inches).join(" -> ")}`;
  return "from" in c ? `sizes: ${name} taken out (was ${value(c.from)})` : `sizes: ${name} added at ${value(c.to)}`;
}

function drawnText(c: Change): string | undefined {
  if (c.path === "drawn") return `drawn: the order is now ${(c.to as string[]).join(", ")} (was ${(c.from as string[]).join(", ")})`;
  const m = /^drawn\[("(?:[^"\\]|\\.)*")\](.*)$/.exec(c.path);
  if (!m) return undefined;
  const name = JSON.parse(m[1]!) as string, rest = m[2]!;
  if (rest === "") return `drawn: ${name} ${"from" in c ? "taken out" : "added"}`;
  const place = { ".at": "", ".from": "'s start", ".to": "'s end" }[rest];
  if (place !== undefined) return `drawn: ${name}${place} moved from ${apart(c.from, c.to, inches).join(" to ")}`;
  if (rest === ".carried") return `drawn: ${name} went along with its face from ${apart(c.from, c.to, inches).join(" to ")}`;
  if (rest === ".ends") return `drawn: ${name}'s ends cut ${endsWords(c.to)} (were ${endsWords(c.from)})`;
  if (rest === ".toward") return `drawn: ${name} thickness toward you: ${c.to === true ? "yes" : "no"} (was ${c.from === true ? "yes" : "no"})`;
  if (rest === ".finish") return `drawn: ${name} finish ${finishWords(c.to)} (was ${finishWords(c.from)})`;
  if (rest === ".turn") {
    const turn = (v: unknown) => TURNS[String(v ?? 0)] ?? `${show(v)} degrees`;
    return `drawn: ${name} turned ${turn(c.to)} (was ${turn(c.from)})`;
  }
  // A plate drawn corner by corner, or a rectangle again: said as that, not as a count of corners it always had.
  if (rest === ".shape" && !Array.isArray(c.from) && Array.isArray(c.to)) return `drawn: ${name} drawn corner by corner (${c.to.length} corners)`;
  if (rest === ".shape" && Array.isArray(c.from) && !Array.isArray(c.to)) return `drawn: ${name} drawn as a rectangle again (was ${c.from.length} corners)`;
  // A list that grew or shrank: how many it has now.
  const list = /^\.(\w+)$/.exec(rest)?.[1];
  if (list && COUNTED.has(list) && (Array.isArray(c.from) || Array.isArray(c.to))) {
    const n = (v: unknown) => (Array.isArray(v) ? v.length : 0);
    const many = (k: number) => k === 0 ? "none" : `${k} ${ONE[list]}${k === 1 ? "" : list === "notches" ? "es" : "s"}`;
    return `drawn: ${name} has ${many(n(c.to))} (had ${many(n(c.from))})`;
  }
  // Each step of the path in words: .holes[0].d is "hole 1 size", .r on the plate itself its corner radius.
  const words: string[] = [];
  let last = "";
  for (const [, key, i] of rest.matchAll(/\.(\w+)|\[(\d+)\]/g)) {
    if (key !== undefined) { words.push(rest === ".r" ? "corner radius" : (last === "slots" ? SLOT_FIELD[key] : undefined) ?? FIELD[key] ?? key); last = key; }
    else { words[words.length - 1] = `${ONE[last] ?? last} ${Number(i) + 1}`; }
  }
  return `drawn: ${name} ${words.join(" ")} ${apart(c.from, c.to, inches).join(" -> ")}`;
}

/**
 * Records a design version: the whole design and its sha256, and what
 * changed since the version it came from (from), or else since the piece's
 * last recorded version. The same design as the last version is not written
 * again (recorded is false); a version already recorded as a different
 * design is refused, so one version is one design (QA 2026-12-09, H4).
 */
export function recordDesign(input: unknown, who: Who, dir = dataDir(), from?: Design): { entry: Entry; recorded: boolean } {
  const design = checkKept(input);
  const job = jobName(design), h = hashOf(design);
  const all = versions(job, design.item, dir);
  const shaOf = (e: Entry) => (e.data as { sha256?: string }).sha256;
  const last = all.at(-1);
  const lastData = last?.data as { sha256: string; design: Design } | undefined;
  if (last && lastData?.sha256 === h) return { entry: last, recorded: false };
  const clash = all.find((e) => e.version === design.version && shaOf(e) !== h);
  if (clash) throw new Refusal(`${design.item} ${design.version} is already in the job record for "${job}" (${clash.at}, by ${clash.by}) as a different design. A version is one design: give this one a new version.`);
  return { entry: record(designRecord(design, who, h, from, lastData), dir), recorded: true };
}

export function designRecord(design: Design, who: Who, sha256: string, from?: Design, last?: { design: Design }): Omit<Entry, "at" | "prev"> {
  const data: Record<string, unknown> = { sha256, design };
  if (from) {
    data.from = { version: from.version, sha256: hashOf(from) };
    data.changes = designChanges(from, design);
  } else if (last?.design) data.changes = designChanges(last.design, design); // an older record may not have kept it
  return { kind: "design", job: jobName(design), item: design.item, version: design.version, by: who.by, why: who.why, data };
}

/** Validate the deterministic journal payloads before a versioned override removal writes. */
export function preflightVersionRecords(old: Design, next: Design, who: Who, sourceWho: Who, dir = dataDir()): Omit<Entry, "at" | "prev"> {
  const validate = (entry: Omit<Entry, "at" | "prev">) => {
    validateRecord(entry);
    recordLine(entry, "", "");
  };
  const oldHash = hashOf(old);
  const recorded = versions(jobName(old), old.item, dir).map((entry) => entry.data as { sha256: string; design: Design });
  if (!recorded.some((data) => data?.sha256 === oldHash)) {
    validate(designRecord(old, sourceWho, oldHash, undefined, recorded.at(-1)));
  }
  validate(designRecord(next, who, hashOf(next), old));
  const check = checkRecord(next, who.by);
  validate(check);
  return check;
}

/**
 * Builds the design and runs every house-rule check on it (geom's
 * runChecks, about 30 ms on a bed), and records the result Check gives: fail
 * with the refusal or the failing checks, else incomplete with the solids
 * no check covers or the checks a shop's own rules cannot answer, else pass. Ask solidsLeftOut first: it waits for the
 * kernel and recording() must not wait. A solid nobody asked about is
 * recorded as not checked, never as a pass.
 */
export function recordCheck(input: unknown, by: string, dir = dataDir()): Entry {
  return record(checkRecord(input, by), dir);
}

function checkRecord(input: unknown, by: string): Omit<Entry, "at" | "prev"> {
  const o = (isObject(input) ? input : {}) as Record<string, unknown>;
  const text = (k: string) => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string) : undefined);
  const base = { kind: "check" as const, by, why: "Built it and ran the house-rule checks" };
  let data: Record<string, unknown>;
  try {
    const b = buildDesign(input);
    const checks = runChecks(b.parts, intentOf(b.design));
    const { bad, notCovered } = fails(checks), solids = solidsWith(b.parts), left = solidsNotChecked(solids);
    data = { sha256: hashOf(input), result: bad.length ? "fail" : notCovered?.length || left.names.length ? "incomplete" : "pass", parts: b.parts.length + countSolids(solids), notes: b.notes, checks, failed: bad, ...(notCovered?.length ? { notCovered } : {}), ...(left.names.length ? { notChecked: left.names, whyNotChecked: left.why } : {}) };
  } catch (err) {
    if (!(err instanceof Refusal)) throw err;
    const [customer, job, item, version] = [text("customer"), text("job"), text("item"), text("version")];
    if (!customer || !job || !item || !version) throw err;
    return { ...base, job: jobName({ customer, job }), item, version, data: { sha256: hashOf(input), result: "fail", refusal: err.message } };
  }
  const d = input as Design;
  return { ...base, job: jobName(d), item: d.item, version: d.version, data };
}

/** Records the files made for a piece: each file's name (relative to root), sha256 and size. shared marks a file made for the whole job. */
export function recordOutput(input: unknown, root: string, files: { name: string; shared?: boolean }[], who: Who, dir = dataDir()): Entry {
  const design = checkDesign(input);
  const list = files.map((f) => {
    const buf = fs.readFileSync(path.join(root, f.name));
    return { name: f.name.split(path.sep).join("/"), sha256: sha256(buf), bytes: buf.length, ...(f.shared ? { shared: true } : {}) };
  });
  return record({ kind: "output", job: jobName(design), item: design.item, version: design.version, by: who.by, why: who.why, data: { sha256: hashOf(design), files: list } }, dir);
}

/**
 * Records a shop correction, a customer change or a customer approval for a
 * design version. The design is recorded first (once), and the entry lists
 * what changed since the version before it. An approval may name the
 * approval set (the PDF file) the customer confirmed.
 */
export function recordChange(kind: "correction" | "customer-change" | "approval", input: unknown, who: Who & { set?: string }, dir = dataDir()): Entry {
  if (!["correction", "customer-change", "approval"].includes(kind)) throw new Refusal(`recordChange keeps corrections, customer changes and approvals, not "${String(kind)}".`);
  const design = checkDesign(input);
  recordDesign(design, who, dir);
  const h = hashOf(design), job = jobName(design);
  const vs = versions(job, design.item, dir);
  let i = vs.length - 1;
  while (i >= 0 && (vs[i]!.data as { sha256: string }).sha256 !== h) i--;
  while (i >= 0 && (vs[i]!.data as { sha256: string }).sha256 === h) i--;
  const before = i >= 0 ? vs[i]! : undefined;
  // since: the version the changes are measured from (none on the first recorded version).
  const data: Record<string, unknown> = { sha256: h, ...(before ? { since: before.version } : {}), changes: before ? designChanges((before.data as { design: Design }).design, design) : [] };
  if (kind === "approval" && who.set) data.set = who.set;
  return record({ kind, job, item: design.item, version: design.version, by: who.by, why: who.why, data }, dir);
}
