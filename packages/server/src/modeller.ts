// Step 2.37: the solid modeller beside the program that answers the page, on a thread of its own, one question at a time and
// in the order they were asked. A thread, not a second program: it goes when this one does, on Windows too, and an endless
// step is stopped by ending it (brep step-in.ts reads a STEP file the same way).
import { Worker } from "node:worker_threads";
import { Refusal } from "@gerarden-cad/core";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { ruleText } from "@gerarden-cad/core/rules/load";
import { dataDir } from "./journal.ts";

/** thread and here are for the tests: another thread to stand in, and a made up fault that is in this program only. */
export const MODELLER = {
  thread: new URL("./modeller-worker.ts", import.meta.url),
  /** The longest one question may take. The slowest real design measured, the biggest STEP file allowed against a plate, takes 18 s (docs/steps/2.4a.md). */
  seconds: 120, // CAD: seconds
  here: (): boolean => false,
};

/** A question nobody waits for any more was not started, or was stopped. */
export class Dropped extends Refusal {
  constructor() { super("A newer change took the place of this question."); }
}

export interface Sent {
  ask: unknown;
  /** The data folder the asker reads, where the kept copies of files are. */
  data: string;
  /** The shop rules that were on when it was asked: the answer is made under this set and no other. */
  rules: { key: string; text: string };
  /** Set to 1 when nobody waits any more: the thread stops at the next solid. */
  drop: Int32Array;
}
export type Reply = { answer: unknown } | { refusal: string } | { failed: string };
interface Question { sent: Sent; done(answer: unknown): void; fail(e: Error): void }

let thread: Worker | undefined, going: Question | undefined, timer: NodeJS.Timeout | undefined;
const line: Question[] = [];

/** Whether the modeller is on a question, and how many wait their turn behind it. */
export const inLine = () => ({ going: !!going, waiting: line.length });

function next(): void {
  if (going) return;
  going = line.shift();
  if (!going) { thread?.unref(); return; } // an idle thread does not keep the program up
  const t = thread ??= start();
  t.ref();
  timer = setTimeout(() => lost(t, `it took more than ${MODELLER.seconds} s, so it was stopped`), MODELLER.seconds * 1000); // CAD: milliseconds
  t.postMessage(going.sent);
}

/** The next question starts a fresh thread. */
function retire(): void {
  void thread?.terminate();
  thread = undefined;
}

function finish(reply: Reply): void {
  const q = going;
  if (!q) return;
  clearTimeout(timer);
  going = undefined;
  if ("failed" in reply) retire(); // whatever was thrown may have ended the modeller in that thread for good
  if ("answer" in reply) q.done(reply.answer);
  else q.fail("refusal" in reply ? new Refusal(reply.refusal) : new Error(reply.failed));
  next();
}

/** The thread is gone or must go: its question has failed, and the next one gets a fresh thread. */
function lost(t: Worker, why: string): void {
  if (t !== thread) return;
  retire();
  finish({ failed: why });
}

function start(): Worker {
  // A program given its code on the command line says how to read it (--input-type), and no thread starts with that flag.
  const t = new Worker(MODELLER.thread, process.execArgv.some((a) => a.startsWith("--input-type")) ? { execArgv: [] } : {});
  t.on("message", (reply: Reply) => { if (t === thread) finish(reply); })
    .on("error", (e: Error) => lost(t, `it stopped: ${e.message}`))
    .on("exit", () => lost(t, "it stopped before it answered"));
  return t;
}

/** Asks the thread, after the questions asked before this one. gone: the asker no longer waits for the answer. */
export function askBeside<T>(ask: unknown, gone?: AbortSignal): Promise<T> {
  if (gone?.aborted) return Promise.reject(new Dropped());
  const set = activeRules();
  return new Promise<T>((done, fail) => {
    const sent: Sent = { ask, data: dataDir(), rules: { key: set.key, text: ruleText(set) }, drop: new Int32Array(new SharedArrayBuffer(4)) }; // CAD: bytes of one flag
    const q: Question = { sent, done: done as (a: unknown) => void, fail };
    gone?.addEventListener("abort", () => {
      const at = line.indexOf(q);
      if (at >= 0) line.splice(at, 1);
      else if (going === q) Atomics.store(q.sent.drop, 0, 1); // the thread stops at its next solid and says so, which is not listened for
      fail(new Dropped());
    }, { once: true });
    line.push(q);
    next();
  });
}
