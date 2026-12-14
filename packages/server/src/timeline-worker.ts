// The timeline's kernel work (timeline.ts) on a worker thread, so OpenCascade never holds up the server's main thread
// (timeline-run.ts). One ask at a time comes in; the answer, a refusal in words, or an error goes back.
import { parentPort } from "node:worker_threads";
import { Refusal } from "@gerarden-cad/core";
import { timeline } from "./timeline.ts";

parentPort!.on("message", async (ask: Parameters<typeof timeline>[0]) => {
  try { parentPort!.postMessage({ answer: await timeline(ask) }); }
  catch (e) { parentPort!.postMessage(e instanceof Refusal ? { refusal: e.message } : { error: (e as Error)?.message ?? String(e) }); }
});
