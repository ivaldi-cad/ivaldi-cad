// UI step 4: the app's Shop button makes a saved version's shop files, by the code "ivaldi shop" runs, into the data
// folder's shop folder, with who and why in the job record. Only a saved version (a file the data folder holds, named
// as the design list gives it) can be made: the request never names a path of its own. Only this app on this computer.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shop-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../src/server.ts");
const cli = await import("@gerarden-cad/cli");

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const ask = (o: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/shop`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });

test("Shop makes a saved version's shop files in the data folder, with who and why in the job record", async () => {
  const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design;
  cli.saveVersion(coffee as never, { lower: "none" }, { by: "Claude test", why: "No shelf" }, { folder: cli.designFolder(coffee as never) });
  const saved = designs().find((d) => d.saved && /Coffee table v2/.test(d.name))!;
  const r = await ask({ saved: saved.saved, by: "Claude test", why: "Shop files for the test" });
  const o = (await r.json()) as { ok: boolean; dir: string; files: string[]; refusal?: string };
  assert.equal(r.status, 200, o.refusal);
  assert.equal(o.ok, true);
  assert.match(o.dir, /^shop\//);
  assert.ok(o.files.some((f) => /\.dxf$/.test(f)), "laser files");
  assert.ok(o.files.some((f) => /Saw Cut List\.pdf$/.test(f)), "the saw list");
  assert.ok(fs.existsSync(path.join(data, o.dir)), "written in the data folder");
  const record = (fs.readdirSync(data, { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl"));
  assert.match(fs.readFileSync(path.join(data, record[0]!), "utf8"), /Shop files for the test/);
});

test("Shop is refused for anything but a saved version, without who and why, and from a web page elsewhere", async () => {
  const saved = designs().find((d) => d.saved)!;
  const away = await ask({ saved: saved.saved, by: "x", why: "y" }, { origin: "https://example.com" });
  assert.equal(away.status, 403);
  for (const wrong of ["../../package.json", "designs/nothing.json", path.join(data, saved.saved!), undefined]) {
    const r = await ask({ saved: wrong, by: "x", why: "y" });
    assert.equal(r.status, 400, String(wrong));
    assert.match(((await r.json()) as { refusal: string }).refusal, /Save it first/);
  }
  const nobody = await ask({ saved: saved.saved, by: "", why: "y" });
  assert.equal(nobody.status, 400);
  assert.match(((await nobody.json()) as { refusal: string }).refusal, /who/);
});

test("one set of shop files at a time: a second asked for meanwhile is refused in plain words, and the server answers everything else while the first is made (security review finding 6)", async () => {
  // The first test saved the coffee table's v2.
  const saved = designs().find((d) => d.saved && /Coffee table/.test(d.name));
  assert.ok(saved?.saved, "a saved coffee table to make shop files for");
  // Both are sent at once; making shop files takes seconds, so whichever starts first is still being made when the
  // other arrives. The other is refused straight away, before the first is done.
  const finished = new Set<string>();
  const go = (who: string) => ask({ saved: saved.saved, by: "Claude test", why: `Two at once, ${who}` }).then((r) => { finished.add(who); return { who, r }; });
  const both = [go("first"), go("second")];
  const early = await Promise.race(both);
  assert.equal(early.r.status, 429, "the second is refused, not made after the first");
  const said = (await early.r.json()) as { ok: boolean; refusal: string };
  assert.equal(said.ok, false);
  assert.match(said.refusal, /already being made/);
  assert.match(said.refusal, /wait for them to finish, then try again/);
  // Meanwhile the server answers: the design list comes back while the other set is still being made.
  const list = await fetch(`${base}/api/designs`);
  assert.equal(list.status, 200);
  assert.equal(finished.size, 1, "the design list answered while the shop files were still being made");
  const made = (await Promise.all(both)).find((x) => x.who !== early.who);
  assert.ok(made, "the other one came back");
  assert.equal(made.r.status, 200, ((await made.r.clone().json()) as { refusal?: string }).refusal);
  // Once it is made, the next is made too: the turn is given back.
  const again = await ask({ saved: saved.saved, by: "Claude test", why: "After the two" });
  assert.equal(again.status, 200, ((await again.clone().json()) as { refusal?: string }).refusal);
});
