// A long job (shop, render) on a worker thread, so the connector can send
// progress beats while it runs (index.ts runInWorker). It calls the command's
// own run(). To the connector it posts { wait, view } when a render has to wait
// for another render to finish (one Blender at a time on this PC), { start }
// when its turn comes and Blender starts, and { result } at the end. From the
// connector, { stop } stops the job: the client cancelled the call, or has gone.
import { parentPort, workerData } from "node:worker_threads";
import { run } from "@gerarden-cad/cli";

const port = parentPort!;
const stop = new AbortController();
port.on("message", (m: { stop?: string }) => { if (typeof m.stop === "string") stop.abort(new Error(m.stop)); });
// Listening for a stop must not keep this thread running once the job is done.
port.unref();
const result = await run((workerData as { argv: string[] }).argv, {
  signal: stop.signal,
  onWait: (note, view) => port.postMessage({ wait: note, view }),
  onStart: (view) => port.postMessage({ start: view }),
});
port.postMessage({ result });
