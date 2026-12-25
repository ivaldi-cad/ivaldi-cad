// Step 2.37: the solid modeller beside the program that answers the page, on threads of its own. One question at a time, taken
// in the order asked; only while one waits behind a long one is a second thread there for it. A third stands ready while the
// second works, and takes nothing but a save's own check, so no two long questions hold up a save (step 2.37b). A thread,
// not a second program: it goes when this one does, on Windows too, and an endless step is stopped by ending it (brep
// step-in.ts reads a STEP file the same way).
import { AsyncLocalStorage } from "node:async_hooks";
import { Worker } from "node:worker_threads";
import { Refusal } from "@gerarden-cad/core";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { ruleText } from "@gerarden-cad/core/rules/load";
import { dataDir } from "./journal.ts";

/** thread, always and here are for the tests: another thread to stand in, calls made in the program itself sent to it as a
 * request's are, and a made up fault that is in this program only. */
export const MODELLER = {
  thread: new URL("./modeller-worker.ts", import.meta.url),
  /** The longest one question may take. The slowest real design measured, the biggest STEP file allowed against a plate, takes 18 s (docs/steps/2.4a.md). */
  seconds: 120, // CAD: seconds
  /** How long the first thread is on a question before one waiting behind it is given to a second. */
  patience: 0.5, // CAD: seconds
  /** How long the second thread and the one for saves are kept once neither has anything to do. */
  idle: 60, // CAD: seconds
  always: false,
  here: (): boolean => false,
};

/** A question nobody waits for any more was not started, or was stopped. */
export class Dropped extends Refusal {
  constructor(why = "A newer change took the place of this question.") { super(why); }
}
/** The server it was asked through was closed. As of a dropped one, nothing of it is remembered. */
export class Closed extends Dropped {
  constructor() { super("Ivaldi CAD is closing, so the solids were not worked out."); }
}

/** The server a question comes through: set around each of its requests, and aborted when that server is closed. */
export const asker = new AsyncLocalStorage<AbortSignal>();
/** Set around a save: what it asks the modeller goes before what anyone else asks. */
export const saving = new AsyncLocalStorage<true>();
/** Only what comes through a server goes to a thread. In a command or the connector nobody waits behind the modeller, and a
 * thread would only make it start slower. */
export const beside = () => (asker.getStore() !== undefined || MODELLER.always) && !MODELLER.here();

export interface Sent {
  /** Which of the modeller's questions it is (modeller-worker.ts has the work of each). */
  what: "solids" | "timeline";
  ask: unknown;
  /** The data folder the asker reads, where the kept copies of files are. */
  data: string;
  /** The shop rules that were on when it was asked: the answer is made under this set and no other. */
  rules: { key: string; text: string };
  /** Set to 1 when nobody waits any more: the thread stops at the next solid. */
  drop: Int32Array;
}
export type Reply = { answer: unknown } | { refusal: string } | { failed: string };
interface Question { sent: Sent; save: boolean; from: AbortSignal | undefined; done(answer: unknown): void; fail(e: unknown): void }

/** A place for one thread. long: it has been on its question longer than the patience. */
interface Seat { thread?: Worker | undefined; going?: Question | undefined; long?: boolean; limit?: NodeJS.Timeout; patience?: NodeJS.Timeout; idle?: NodeJS.Timeout }
/** The first keeps its thread as long as the program runs; the spare's and the one for saves go once neither has had anything to do for a while. */
const first: Seat = {}, spare: Seat = {}, forSaves: Seat = {}, seats = [first, spare, forSaves];
const line: Question[] = [];
/** How many saves in a row went before a question that waits, on the first two threads, and the most that may. */
let passed = 0;
const MOST_PASS = 3; // CAD: a count of questions

/** How many questions the modeller is on, how many wait their turn behind them, and how many threads there are. */
export const inLine = () => ({ going: seats.filter((s) => s.going).length, waiting: line.length, threads: seats.filter((s) => s.thread).length });

/** From now the first thread has the patience to be done in; past it, a question that waits goes to the second. */
function allow(): void {
  clearTimeout(first.patience);
  first.long = false;
  first.patience = setTimeout(() => { first.long = true; next(); }, MODELLER.patience * 1000); // CAD: milliseconds
}

/** What a seat takes next: a save's question, then the one that has waited longest, which also goes after every third save. One timeline at a time, as the page shows
 * whichever answer comes last, and that must be the last one asked; one nobody waits for any more is not waited for. */
function pick(seat: Seat): Question | undefined {
  const building = seats.some(({ going }) => going?.sent.what === "timeline" && !Atomics.load(going.sent.drop, 0));
  const save = line.find((q) => q.save), other = seat === forSaves ? undefined : line.find((q) => !q.save && (q.sent.what !== "timeline" || !building));
  return passed < MOST_PASS ? save ?? other : other ?? save;
}

function next(): void {
  for (let q; !first.going && (q = pick(first));) give(first, q);
  if (!first.long) return;
  for (const seat of [spare, forSaves]) {
    const q = seat.going ? undefined : pick(seat);
    if (q) give(seat, q);
  }
  if (spare.going && !forSaves.thread) try { // before a save asks: a thread takes a second or more to start
    (forSaves.thread = start(forSaves)).unref();
  } catch (e) { noThread(e); }
}
const noThread = (e: unknown) => console.error(`Ivaldi CAD server: another modeller thread could not be started: ${(e as Error)?.message ?? String(e)}`);

/** Gives a free seat this question from the line. */
function give(seat: Seat, q: Question): void {
  try {
    const t = seat.thread ??= start(seat);
    t.postMessage(q.sent);
    t.ref();
    line.splice(line.indexOf(q), 1);
    seat.going = q;
    if (seat !== forSaves) passed = q.save && line.some((x) => !x.save) ? passed + 1 : 0;
    if (seat !== first) for (const s of [spare, forSaves]) clearTimeout(s.idle); // they are let go together
    seat.limit = setTimeout(() => lost(seat, t, `it took more than ${MODELLER.seconds} s, so it was stopped`), MODELLER.seconds * 1000); // CAD: milliseconds
    if (seat === first) allow();
  } catch (e) { // no thread could be made: the next question tries again
    retire(seat);
    if (seat === first) { line.splice(line.indexOf(q), 1); q.fail(e); }
    else noThread(e); // its question waits for the first
  }
}

/** Takes the seat's question off it. */
function clear(seat: Seat): void {
  clearTimeout(seat.limit);
  clearTimeout(seat.patience);
  seat.going = undefined;
  seat.long = false;
}

/** The next question for this seat starts a fresh thread. */
function retire(seat: Seat): void {
  clearTimeout(seat.idle);
  void seat.thread?.terminate();
  seat.thread = undefined;
}

function finish(seat: Seat, reply: Reply): void {
  const q = seat.going;
  if (!q) return;
  clear(seat);
  if ("failed" in reply) retire(seat); // whatever was thrown may have ended the modeller in that thread for good
  if ("answer" in reply) q.done(reply.answer);
  else q.fail("refusal" in reply ? new Refusal(reply.refusal) : new Error(reply.failed));
  next();
  if (seat.going) return;
  seat.thread?.unref(); // an idle thread does not keep the program up
  if (seat !== first && !spare.going && !forSaves.going) for (const s of [spare, forSaves]) {
    clearTimeout(s.idle);
    s.idle = setTimeout(() => retire(s), MODELLER.idle * 1000).unref(); // CAD: milliseconds
  }
}

/** The thread is gone or must go: its question has failed, and the next one gets a fresh thread. */
function lost(seat: Seat, t: Worker, why: string): void {
  if (t !== seat.thread) return;
  retire(seat);
  finish(seat, { failed: why });
}

function start(seat: Seat): Worker {
  // A program given its code on the command line says how to read it (--input-type), and no thread starts with that flag.
  const t = new Worker(MODELLER.thread, process.execArgv.some((a) => a.startsWith("--input-type")) ? { execArgv: [] } : {});
  t.on("message", (reply: Reply) => { if (t === seat.thread) finish(seat, reply); })
    .on("error", (e: Error) => lost(seat, t, `it stopped: ${e.message}`))
    .on("exit", () => lost(seat, t, "it stopped before it answered"));
  return t;
}

/** A server is closing: its questions fail now, and each thread that is on one of them, or on nothing, is ended. */
export function shut(server: AbortController): void {
  server.abort();
  for (const q of line.filter((q) => q.from === server.signal)) { line.splice(line.indexOf(q), 1); q.fail(new Closed()); }
  for (const seat of seats) {
    const q = seat.going;
    if (q && q.from !== server.signal) continue; // another server's, in a program with more than one
    clear(seat);
    retire(seat);
    q?.fail(new Closed());
  }
  next();
}

/** Asks a thread, after the questions asked before this one, or before them all for a save. gone: the asker no longer waits for the answer. */
export function askBeside<T>(what: Sent["what"], ask: unknown, gone?: AbortSignal): Promise<T> {
  const from = asker.getStore();
  if (from?.aborted) return Promise.reject(new Closed());
  if (gone?.aborted) return Promise.reject(new Dropped());
  const set = activeRules();
  return new Promise<T>((done, fail) => {
    const sent: Sent = { what, ask, data: dataDir(), rules: { key: set.key, text: ruleText(set) }, drop: new Int32Array(new SharedArrayBuffer(4)) }; // CAD: bytes of one flag
    const q: Question = { sent, save: !!saving.getStore(), from, done: done as (a: unknown) => void, fail };
    gone?.addEventListener("abort", () => {
      const at = line.indexOf(q);
      if (at >= 0) line.splice(at, 1);
      else Atomics.store(q.sent.drop, 0, 1); // its thread stops at the next solid and says so, which is not listened for
      if (first.going === q) allow(); // it stops in a moment: what takes its place waits for that, and starts no second thread
      fail(new Dropped());
      next(); // a timeline may have waited for this one
    }, { once: true });
    line.push(q);
    next();
  });
}
