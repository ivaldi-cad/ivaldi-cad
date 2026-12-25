// Step 2.39: a design that is already saved is always found again, whatever its names. Each design here is stored under the
// name main gave it (mainName, a copy of its rule on 24 Dec 2026) and is in no job record, so only its file says it is there.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-stored-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { run } = await import("@gerarden-cad/cli");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const mainName = (s: string) => {
  const name = s.replace(/[<>:"/\\|?*]/g, "_").replace(/^[ .]+|[ .]+$/g, "") || "_";
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name;
};
/** A name of exactly this many bytes. */
const long = (n: number, c: string) => { const k = Buffer.byteLength(c); return c.repeat(Math.floor(n / k)) + "x".repeat(n % k); };
const NAMES: [string, string, string][] = [
  ...[220, 221, 250, 255].flatMap((n) => [["plain", "W"], ["Japanese", "\u68da"]].map(([kind, c]): [string, string, string] => [`${n} bytes, ${kind}`, long(n, c!), long(n - " v1.json".length, c!)])),
  ...["con .x", "CONIN$", "COM\u00b9", "COM1.x"].map((n): [string, string, string] => [n, n, n]),
];
const w = ["--by", "Test", "--why", "Found again"];

for (const [what, folder, item] of NAMES) test(`a design stored by main under a name of ${what} is opened, its next version goes beside it, and a taken number is refused, by command and through the server`, async () => {
  const of = (job: string, version: string, H = 18) => ({ schema: SCHEMA, customer: folder, job, item, version, qty: 1, template: "table.leg@1", params: { L: 48, D: 24, H }, overrides: [] });
  const put = (d: ReturnType<typeof of>) => {
    const at = path.join(data, "designs", mainName(d.customer), mainName(d.job), `${mainName(`${d.item} ${d.version}`)}.json`);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, JSON.stringify(d, null, 2) + "\n");
    return at;
  };
  const cli = async (...a: string[]) => { const r = await run(a); return { text: r.text, file: String(r.json.file) }; };
  const post = async (o: object) => { const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ by: "Test", why: "Found again", ...o }) }); return { status: r.status, o: await r.json() as { saved: string; version: string; refusal?: string } }; };
  const forget = () => fs.rmSync(path.join(data, "journal"), { recursive: true, force: true });
  const clear = () => { forget(); fs.rmSync(path.join(data, "designs"), { recursive: true, force: true }); };

  // By command.
  const v1 = of(folder, "v1"), at1 = put(v1);
  const again = await cli("new", "table.leg", "--customer", folder, "--job", folder, "--item", item, "--param", "L=50", "--param", "D=24", "--param", "H=19", ...w);
  assert.match(again.text, /already exists/, "v1 is taken by its file");
  forget();
  const next = await cli("set", at1, "H=20", ...w), at2 = path.join(path.dirname(at1), `${mainName(`${item} v2`)}.json`);
  assert.equal(next.file, at2, next.text);
  forget();
  assert.match((await cli("set", at1, "H=21", "--version", "v2", ...w)).text, /already exists/);
  forget();
  assert.match((await cli("set", at1, "H=21", ...w)).file, / v3\.json$/, "counted past the v2 that is there");
  assert.equal(fs.readdirSync(path.join(data, "designs")).length, 1, "one folder for the customer");
  clear();

  // Through the server.
  const rel = (f: string) => path.relative(data, f).split(path.sep).join("/");
  put(v1);
  const listed = await (await fetch(`${base}/designs`)).json() as { saved?: string; design: object }[];
  assert.deepEqual(listed.find((e) => e.saved === rel(at1))?.design, v1, "it opens");
  assert.equal((await post({ from: v1, params: { H: 22 }, first: true })).status, 400, "a second first version is refused");
  const saved = await post({ from: v1, params: { H: 20 } });
  assert.deepEqual([saved.status, saved.o.version, saved.o.saved], [200, "v2", rel(at2)], saved.o.refusal);
  forget();
  const past = await post({ from: v1, params: { H: 21 } });
  assert.deepEqual([past.status, past.o.version, path.posix.dirname(past.o.saved)], [200, "v3", rel(path.dirname(at1))], past.o.refusal);
  clear();
});
