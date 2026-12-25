// What the tests of the local endpoint (step 2.12) share: a server with our key, a question to it, and designs to send.
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { start } from "../src/beds.ts";

export const KEY = "a key for this test only";
export interface Reply { status: number; text: string; json: any }
export const portOf = (s: http.Server) => (s.address() as AddressInfo).port;

/** One question, as a program of ours sends it, unless headers say otherwise. */
export const send = (port: number, p: string, body: string | undefined, headers: http.OutgoingHttpHeaders = {}, method = "POST", signal?: AbortSignal) => new Promise<Reply>((ok, no) => {
  http.request({ host: "127.0.0.1", port, path: p, method, agent: false, headers: { "content-type": "application/json", authorization: `Bearer ${KEY}`, ...headers }, ...(signal ? { signal } : {}) }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (c: string) => { text += c; }).on("end", () => ok({ status: r.statusCode!, text, json: text ? JSON.parse(text) : undefined }));
  }).on("error", no).end(body);
});

/** What comes back for exactly these bytes, the line left open after them: for what no program of ours would send. ms: when the first of it came. */
export const raw = (port: number, head: string[], body = "", wait = 20_000) => new Promise<{ status: number; text: string; ms: number }>((ok, no) => {
  const t0 = performance.now(), c = net.connect(port, "127.0.0.1", () => { c.write(`${head.join("\r\n")}\r\n\r\n`); if (body) c.write(body); });
  c.setTimeout(wait, () => { c.destroy(); no(new Error("no answer")); }).on("error", no)
    .once("data", (b: Buffer) => { ok({ status: Number(/^HTTP\/1\.1 (\d+)/.exec(b.toString())?.[1]), text: b.toString(), ms: performance.now() - t0 }); c.destroy(); });
});

/** A server for one test file, and a question to it. */
export async function serve(o: Parameters<typeof start>[1] = {}) {
  const server = await start(0, { key: KEY, ...o }), port = portOf(server);
  return { server, port, ask: (what: string, o: unknown, signal?: AbortSignal) => send(port, `/api/${what}`, JSON.stringify(o), {}, "POST", signal) };
}

export const design = <M extends object>(item: string, more: M) => ({ schema: SCHEMA, customer: "Test", job: "Endpoint", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], ...more });
export const PICKET = design("Bed King", { template: "bed.picket@1", params: { size: "king", finish: "black-matte" } });
export const PLATFORM = design("Platform Queen", { template: "bed.platform@1", params: { size: "queen", finish: "black-matte" } });

/** A rectangle to push out, held at its corner and sized, as the screen draws one. */
export const rect = (name: string, at: [number, number, number], w: number, h: number) => {
  const s = structuredClone(T.rectangle(T.newSketch(name, "top", at), [0, 0], [w, h]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
};
/** One circle, held at its middle and sized. */
export const bolt = (name: string, at: [number, number, number], d: number) => {
  const s = structuredClone(T.circle(T.newSketch(name, "top", at), [0, 0], [d / 2, 0]).sketch);
  Object.assign(s.locks ??= {}, { k8: { fixed: "p1" }, k9: { size: Object.keys(s.items)[0]!, value: d } });
  return s;
};
/** A drawn plate, and a 6 x 4 x 1 block with rounded edges and a 1/2 in hole through it. */
export const SOLID = design("Foot", { drawn: [
  { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 4, h: 4 },
  rect("Outline", [0, 0, 0], 6, 4), { kind: "extrude", name: "Block", sketch: "Outline", distance: 1, way: "toward" },
  { kind: "fillet", name: "Rounded", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 },
  bolt("Bolt", [3, 2, 1], 0.5), { kind: "hole", name: "Bolt hole", sketch: "Bolt", into: "Block", depth: "through" },
] });

/** A test file's own folder for temporary files, so the check that no question leaves one behind sees only its own, whatever runs beside it. */
export function ownTmp(root: string): void {
  const tmp = path.join(root, "tmp");
  fs.mkdirSync(tmp);
  for (const k of ["TMPDIR", "TEMP", "TMP"]) process.env[k] = tmp; // Linux and Mac, then Windows
}
/** The folders questions left behind. */
export const left = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("ivaldi-endpoint-"));
