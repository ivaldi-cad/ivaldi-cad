// Asks the timeline worker (timeline-worker.ts) and waits for its answer. One worker, made when first needed and kept, so
// the kernel is loaded once; the server lets one timeline ask run at a time. A refusal comes back as a Refusal, as
// timeline() throws it; a worker that dies is dropped and the next ask makes a new one.
import { Worker } from "node:worker_threads";
import { Refusal } from "@gerarden-cad/core";
import type { TimelineAnswer, timeline } from "./timeline.ts";

let worker: Worker | undefined;

export function runTimeline(ask: Parameters<typeof timeline>[0]): Promise<TimelineAnswer> {
  return new Promise((resolve, reject) => {
    const w = worker ??= new Worker(new URL("./timeline-worker.ts", import.meta.url));
    w.unref(); // an idle worker must not keep the server's process alive
    const end = () => { w.off("message", onMessage); w.off("error", onError); w.off("exit", onExit); };
    const onMessage = (m: { answer?: TimelineAnswer; refusal?: string; error?: string }) => {
      end();
      if (m.answer) resolve(m.answer); else if (m.refusal !== undefined) reject(new Refusal(m.refusal)); else reject(new Error(m.error ?? "the timeline worker gave no answer"));
    };
    const onError = (e: Error) => { end(); worker = undefined; reject(e); };
    const onExit = () => { end(); worker = undefined; reject(new Error("the timeline worker stopped")); };
    w.on("message", onMessage); w.once("error", onError); w.once("exit", onExit);
    w.postMessage(ask);
  });
}
