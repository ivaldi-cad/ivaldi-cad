// One Blender at a time on this PC. Two renders on one graphics card at once
// can leave the card unable to take a scene (8 Dec 2026: a full npm test,
// "illegal address", then nothing on the card would finish), so every render
// through this package (tools/render.ts, the CLI, the MCP server, the app
// server, the tests) takes a turn: first come, first served, across programs.
//
// The queue is a folder of ticket files, one per render waiting or rendering,
// named so they sort in the order they were asked for. The first ticket takes
// the card once it is still first when it looks again (a render that asked a
// moment earlier may not have written its ticket yet), and only while no other
// ticket in the folder holds the card, wherever that ticket sorts (a clock set
// back, or a program slow to write its ticket, can put a holder behind). After
// it writes that it holds the card it looks once more, and if another render
// has done the same at the same moment it gives the card back and waits again:
// of two renders taking the card at once, at least one always sees the other.
//
// A live render touches its ticket every few seconds, and a holder writes in
// its ticket the Blender it started (its program number and name). A ticket
// whose owner has gone (its program has ended, nobody has touched the ticket
// for a minute, as Windows soon reuses a dead program's number, or it has held
// the card past its time and a grace after it) is cleared by whoever finds it,
// so a crash never blocks the queue for good: but never while the Blender it
// started still runs (QA M27, 9 Dec 2026). A holder that finds its own ticket
// cleared has lost its turn and does not take the card back.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The queue folder: IVALDI_RENDER_QUEUE if set, else one in the temp folder. */
export function queueDir(env: Record<string, string | undefined> = process.env): string {
  return env.IVALDI_RENDER_QUEUE || path.join(os.tmpdir(), "ivaldi-render-queue");
}

/** After a holder's time is up, how long before others clear its ticket, seconds. */
export const STALE_GRACE = 120;

/** A ticket nobody has touched for this long is left over, seconds. */
export const TICKET_QUIET = 60;

/** How often a live render touches its ticket, seconds. */
export const HEARTBEAT = 5;

/** How long a render giving back its turn waits for its Blender to end before it leaves the card held for it, seconds. */
export const ENDING_WAIT = 10;

/** The Blender a holder started: its program number, and the name of its program file (blender.exe). */
export interface TicketBlender { pid: number; image: string }

export interface Ticket {
  pid?: number;
  /** What is being rendered, for the waiting note. */
  what: string;
  /** When it asked, ms. */
  since: number;
  /** When it got the card, ms (holders only). */
  held?: number;
  /** When its time is up, ms (holders only). */
  until?: number;
  /** The Blender it started, while that Blender may still run (holders only). */
  blender?: TicketBlender;
  /** Given back while its Blender was still ending: it holds the card until that Blender has gone. */
  released?: boolean;
}

export interface Turn {
  /** Gives up the card (or the place in the queue). Safe to call twice. While the Blender it started still runs, the card stays held until that Blender has gone. */
  release(): void;
  /** Writes in the ticket the Blender this render has started, so the card is held while it runs, whatever happens to this program. */
  running(pid: number, image: string): void;
  /** Whether this render still holds the card: false once its ticket was cleared (it stalled and was taken for gone). */
  stillHeld(): boolean;
  /** Seconds spent waiting for other renders. */
  waitedSeconds: number;
  /** The last waiting note, when it waited. */
  note?: string;
}

export interface TurnOptions {
  what: string;
  /** How long this render may hold the card, seconds (its time limit). */
  holdSeconds: number;
  dir?: string;
  signal?: AbortSignal;
  /** Called with a plain-words note when it has to wait, and when the queue ahead changes. */
  onWait?: (note: string) => void;
  /** How often to look at the queue, ms. */
  poll?: number;
  /** How often this render touches its ticket to show it is still there, ms. */
  beat?: number;
}

const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);

/** The note for a render waiting behind these tickets (the holder first). */
export function waitingNote(ahead: readonly Ticket[]): string {
  const first = ahead[0]!;
  const now = `${first.what} (${first.held ? `rendering since ${hhmm(first.held)}` : `waiting since ${hhmm(first.since)}`})`;
  const lead = ahead.length > 1 ? `Waiting for ${ahead.length} renders ahead of this one, now: ${now}.` : `Waiting for another render to finish: ${now}.`;
  return `${lead} One Blender at a time on this PC, so renders never fight over the graphics card.`;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * The name of the program file running as this program number ("blender.exe"),
 * null when nothing runs as it, undefined when that cannot be told. On Linux
 * and macOS a program that has ended but whose parent has not collected it (a
 * zombie, "Z") still answers to its number; it runs nothing, so it counts as
 * null. A zombie first thread whose other threads still run ("Zl" on Linux, a
 * Blender killed mid-render still letting go of the graphics card) runs on.
 */
function imageOf(pid: number): string | null | undefined {
  try {
    if (process.platform === "win32") {
      const r = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", timeout: 10000, windowsHide: true });
      if (r.status !== 0 || typeof r.stdout !== "string") return undefined;
      for (const m of r.stdout.matchAll(/^"([^"]+)","(\d+)"/gm)) if (Number(m[2]) === pid) return m[1]!;
      return null;
    }
    const r = spawnSync("ps", ["-p", String(pid), "-o", "stat=,comm="], { encoding: "utf8", timeout: 10000 });
    // ps also fails for a number nothing runs as, but this one was in use a
    // moment ago: a ps that refuses (busybox has no -p) tells nothing.
    if (r.error || r.status !== 0 || typeof r.stdout !== "string") return undefined;
    const m = /^\s*(\S+)\s+(.+?)\s*$/.exec(r.stdout);
    if (!m) return null;
    return /^Z[^l]*$/.test(m[1]!) ? null : path.basename(m[2]!);
  } catch {
    return undefined;
  }
}

// What imageOf said, for a moment: a waiting render looks often.
const seen = new Map<number, { at: number; image: string | null | undefined }>();

/**
 * Whether a holder's Blender still runs: its program number is in use, by a
 * program of the same name (Windows soon gives a dead program's number to the
 * next program). When the name cannot be read, a number in use counts as
 * running: never clear the card while a Blender might hold it.
 */
export function blenderRunning(b: TicketBlender): boolean {
  if (!(b.pid > 0) || !alive(b.pid)) return false;
  const now = Date.now();
  let s = seen.get(b.pid);
  if (!s || now - s.at > 2000) { s = { at: now, image: imageOf(b.pid) }; seen.set(b.pid, s); }
  if (s.image === undefined) return true;
  if (s.image === null) return false;
  // ps gives at most 15 letters of the name.
  const a = s.image.toLowerCase(), want = b.image.toLowerCase();
  return a === want || (a.length >= 15 && want.startsWith(a));
}

function read(file: string): Ticket | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Ticket;
  } catch {
    return null;
  }
}

/**
 * A ticket nobody will release: its owner has gone (its program has ended,
 * nobody keeps it up, its time is long up, or it was given back) and the
 * Blender it started, if any, has gone too.
 */
function stale(t: Ticket | null, file: string, now: number): boolean {
  // Untouched for a minute (a half-written one is fresh): its program is not looking after it.
  let quiet: boolean;
  try { quiet = now - fs.statSync(file).mtimeMs > TICKET_QUIET * 1000; } catch { return false; }
  if (!t) return quiet;
  const ownerGone = t.released === true || quiet
    || (typeof t.pid === "number" && !alive(t.pid))
    || (typeof t.until === "number" && now > t.until + STALE_GRACE * 1000);
  if (!ownerGone) return false;
  // Never while the Blender it started still runs: that Blender has the card.
  return !(t.blender && blenderRunning(t.blender));
}

const unlink = (f: string) => { try { fs.unlinkSync(f); } catch { /* already gone */ } };

// This program's tickets, each with how to leave it, left if it exits while holding or waiting.
const mine = new Map<string, () => void>();
let hooked = false;
function hookExit() {
  if (hooked) return;
  hooked = true;
  process.on("exit", () => { for (const leave of [...mine.values()]) leave(); });
}

let seq = 0;

/** Waits for this render's turn on the card; the caller must release() it. */
export async function takeTurn(o: TurnOptions): Promise<Turn> {
  const dir = o.dir ?? queueDir();
  const poll = o.poll ?? 250;
  const beat = o.beat ?? HEARTBEAT * 1000;
  fs.mkdirSync(dir, { recursive: true });
  const since = Date.now();
  const name = `${String(since).padStart(15, "0")}-${String(seq++ % 1e6).padStart(6, "0")}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.json`;
  const file = path.join(dir, name);
  const ticket: Ticket = { pid: process.pid, what: o.what, since };
  fs.writeFileSync(file, JSON.stringify(ticket));
  mine.set(file, () => unlink(file));
  hookExit();
  /**
   * The other live tickets (clearing the left-over ones on the way): those
   * ahead of this one, and those behind it that hold the card. Whether this
   * ticket is there at all.
   */
  const look = (now: number) => {
    const ahead: Ticket[] = [], holding: Ticket[] = [];
    let ours = false;
    for (const n of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
      if (n === name) { ours = true; continue; }
      const f = path.join(dir, n), t = read(f);
      if (stale(t, f, now)) { unlink(f); continue; }
      if (!ours) ahead.push(t ?? { what: "another render", since: now });
      else if (t?.held) holding.push(t);
    }
    // The renders holding the card first, then the rest in the order they asked.
    const others = [...ahead.filter((t) => t.held), ...holding, ...ahead.filter((t) => !t.held)];
    return { others, ours };
  };
  let note: string | undefined;
  let touched = since, wasFirst = false;
  let holding: Ticket | undefined;
  try {
    for (;;) {
      if (o.signal?.aborted) {
        const why = o.signal.reason instanceof Error ? o.signal.reason.message : String(o.signal.reason ?? "stopped");
        throw new Error(`The render was stopped while waiting for another render to finish: ${why}`);
      }
      const now = Date.now();
      const { others, ours } = look(now);
      // Cleared by someone who took this program for gone: put it back, in its place.
      if (!ours) { fs.writeFileSync(file, JSON.stringify(ticket)); touched = now; }
      else if (now - touched >= beat) {
        const at = new Date();
        try { fs.utimesSync(file, at, at); } catch { fs.writeFileSync(file, JSON.stringify(ticket)); }
        touched = now;
      }
      // First, with nobody holding the card, twice running a look apart: a
      // ticket asked for before this one has landed by then.
      if (!others.length && ours) {
        if (wasFirst) {
          const held = Date.now();
          holding = { ...ticket, held, until: held + o.holdSeconds * 1000 };
          fs.writeFileSync(file, JSON.stringify(holding));
          // Another render taking the card at this same moment: of the two, at
          // least one sees the other here. Whoever sees gives it back and waits.
          if (!look(held).others.some((t) => t.held)) break;
          holding = undefined;
          fs.writeFileSync(file, JSON.stringify(ticket));
        }
        wasFirst = !wasFirst;
      } else wasFirst = false;
      const n = others.length ? waitingNote(others) : undefined;
      if (n && n !== note) { note = n; o.onWait?.(n); }
      await new Promise((r) => setTimeout(r, poll));
    }
  } catch (e) {
    unlink(file);
    mine.delete(file);
    throw e;
  }
  let current: Ticket = holding!;
  const held = current.held!;
  let lost = false, left = false;
  /** Whether this ticket is still there as this render wrote it. */
  const still = () => {
    if (lost) return false;
    const t = read(file);
    if (!t || t.held !== current.held || t.pid !== current.pid) lost = true;
    return !lost;
  };
  // Shows this render still holds the card; a ticket someone cleared is not put back (its turn is lost).
  const beating = setInterval(() => {
    const at = new Date();
    try { fs.utimesSync(file, at, at); } catch { lost = true; clearInterval(beating); }
  }, beat);
  beating.unref();
  const leave = () => {
    if (left) return;
    left = true;
    clearInterval(beating);
    mine.delete(file);
    if (!still()) return;
    // Its Blender still ending (the watchdog ends it as this program leaves):
    // wait a moment for it, then, if it still runs, the card stays held until it has gone.
    const b = current.blender;
    if (b) {
      const nap = new Int32Array(new SharedArrayBuffer(4)), end = Date.now() + ENDING_WAIT * 1000;
      while (blenderRunning(b) && Date.now() < end) Atomics.wait(nap, 0, 0, 50);
    }
    if (b && blenderRunning(b)) fs.writeFileSync(file, JSON.stringify({ ...current, released: true }));
    else unlink(file);
  };
  mine.set(file, leave);
  return {
    release: leave,
    running: (pid, image) => {
      current = { ...current, blender: { pid, image } };
      if (!left && still()) fs.writeFileSync(file, JSON.stringify(current));
    },
    stillHeld: () => !left && still(),
    waitedSeconds: note ? (held - since) / 1000 : 0,
    ...(note ? { note } : {}),
  };
}
