// Step 2.12: a whole design, or instructions, sent by a program of ours on this computer (docs/local-endpoint.md). beds.ts has
// the door: this computer only, our key, no web page. Here is who is answered when. The work is done on threads
// (endpoint-worker.ts), so a customer asking for a bed never waits for it, and one that must be stopped is ended with its thread.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { BUSY, Said, STOPPED, TOO_BIG } from "./asked.ts";
import { dataDir } from "./journal.ts";

/** What can be asked, the word for it, and the most bytes one may be: as the app's own server takes a design (server.ts). */
export const WHAT = {
  design: { noun: "design", bytes: 2 << 20 }, // CAD: request size
  commands: { noun: "list of commands", bytes: 2 << 20 }, // CAD: request size
  "shop-files": { noun: "design", bytes: 2 << 20 }, // CAD: request size
} as const;
export type What = keyof typeof WHAT;

/** The limits, for the tests to turn down; thread is for them too. */
export const LIMITS = {
  thread: new URL("./endpoint-worker.ts", import.meta.url),
  /** The longest one question may take, as the modeller's (modeller.ts). A picket bed's shop files take 14 s, the vanity wall's 28 s. */
  seconds: 120, // CAD: seconds
  /** Questions worked on at once. Only one of them may be shop files, so two are always for the quick ones. */
  threads: 3, // CAD: threads
  /** The most that wait their turn. */
  waiting: 20, // CAD: questions
  /** How long a thread past the first is kept with nothing to do. */
  idle: 60, // CAD: seconds
  /** A thread is replaced after so many: the modeller does not give all its memory back (row E41, step 2.40), 0.7 MB a question for a part of ten joins. */
  questions: 50, // CAD: questions
  /** The most memory one question's own data may take. */
  megabytes: 1024, // CAD: megabytes
};

/** folder: this question's own, new and empty. files: where the kept copies of files from outside are, only read here. */
export interface Sent { what: What; bytes: Uint8Array; folder: string; files: string }
export type Reply = { out: Uint8Array } | { status: number; refusal: string; more: object } | { failed: string };
interface Question { sent: Sent; done: (out: Uint8Array) => void; fail: (e: unknown) => void }
interface Seat { thread: Worker; asked: number; going?: Question | undefined; limit?: NodeJS.Timeout; idle?: NodeJS.Timeout }

export const MEMORY = "ERR_WORKER_OUT_OF_MEMORY";
export const tooMuch = () => new Said(TOO_BIG, "That takes more memory to work out than one question may have, so it was stopped. Nothing was kept.");

const closing = () => new Said(STOPPED, "Ivaldi CAD is closing, so that was not worked out.");

/** The threads of one server, and the line in front of them. The first is started by the first question and stays, so the next answers are quick. */
export function workshop() {
  const seats = new Set<Seat>(), line: Question[] = [];
  let shop = false, closed = false;

  const next = () => {
    while (line.length) {
      const seat = [...seats].find((s) => !s.going) ?? (seats.size < LIMITS.threads ? open() : undefined);
      if (!seat) return;
      const q = line.shift()!;
      clearTimeout(seat.idle);
      seat.going = q;
      seat.limit = setTimeout(() => end(seat, new Said(STOPPED, `That took more than ${LIMITS.seconds} s to work out, so it was stopped. Nothing was kept.`)), LIMITS.seconds * 1000); // CAD: milliseconds
      seat.thread.postMessage(q.sent);
    }
  };
  /** The thread goes, whatever it is on, and what it was on fails once nothing of it runs any more. */
  const end = (seat: Seat, why: unknown) => {
    if (!seats.delete(seat)) return;
    clearTimeout(seat.limit);
    clearTimeout(seat.idle);
    void seat.thread.terminate().finally(() => seat.going?.fail(why));
    next();
  };
  const open = (): Seat => {
    const thread = new Worker(LIMITS.thread, { resourceLimits: { maxOldGenerationSizeMb: LIMITS.megabytes } }), seat: Seat = { thread, asked: 0 };
    thread.unref(); // the line to the asker keeps the program up, not this
    thread.on("message", (r: Reply) => {
      const q = seat.going;
      if (!q || !seats.has(seat)) return;
      if ("failed" in r) return end(seat, new Error(r.failed)); // what was thrown may have ended the modeller in that thread for good
      clearTimeout(seat.limit);
      seat.going = undefined;
      if ("out" in r) q.done(r.out); else q.fail(new Said(r.status, r.refusal, r.more));
      if (++seat.asked >= LIMITS.questions) { end(seat, undefined); if (!seats.size) open(); return; } // the new one is ready before it is asked
      seat.idle = setTimeout(() => { if (seats.size > 1) end(seat, undefined); }, LIMITS.idle * 1000).unref(); // CAD: milliseconds
      next();
    }).on("error", (e: NodeJS.ErrnoException) => end(seat, e.code === MEMORY ? tooMuch() : e)).on("exit", () => end(seat, new Error("the thread stopped before it answered")));
    seats.add(seat);
    return seat;
  };

  return {
    /** The answer as JSON bytes. gone: the asker has left, so its question is dropped, or stopped. */
    async ask(what: What, bytes: Uint8Array, gone: AbortSignal): Promise<Uint8Array> {
      if (closed) throw closing();
      if (what === "shop-files" && shop) throw new Said(BUSY, "Shop files are already being made on this computer: wait for them to finish, then try again.");
      if (line.length >= LIMITS.waiting) throw new Said(BUSY, "Too much is being asked at once: wait a moment, then try again.");
      const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-endpoint-"))); // before the turn is taken: with a full disk it cannot be made
      if (what === "shop-files") shop = true;
      try {
        return await new Promise((done, fail) => {
          const q: Question = { sent: { what, bytes, folder, files: path.join(dataDir(), "files") }, done, fail };
          const leave = () => {
            const at = line.indexOf(q), seat = [...seats].find((s) => s.going === q), why = new Error("the asker left");
            if (at >= 0) { line.splice(at, 1); fail(why); } else if (seat) end(seat, why);
          };
          if (gone.aborted) return fail(new Error("the asker left"));
          gone.addEventListener("abort", leave, { once: true });
          line.push(q);
          next();
        });
      } finally {
        if (what === "shop-files") shop = false;
        fs.rmSync(folder, { recursive: true, force: true }); // a link in it to the kept copies goes, not what it leads to
      }
    },
    close() {
      closed = true;
      const why = closing();
      for (const q of line.splice(0)) q.fail(why);
      for (const seat of [...seats]) end(seat, why);
    },
  };
}
