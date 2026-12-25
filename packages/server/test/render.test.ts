// UI step 4: the app's Render button renders a saved version's approval pictures in Blender, by the code "ivaldi render"
// runs, into the data folder's renders folder, and the app shows them (GET /api/picture serves a picture from there and
// nothing else). Here Blender is the tests' stand-in (packages/render/test/stub-blender.mjs), so this runs on any computer;
// the real Blender's pictures are checked by the render package's own tests on Dave's PC.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-render-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
process.env.BLENDER = path.join(ROOT, "packages/render/test/stub-blender.mjs");
process.env.IVALDI_RENDER_QUEUE = path.join(data, "render-queue");
const { start, designs } = await import("../src/server.ts");
const cli = await import("@gerarden-cad/cli");

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

/** As the page asks: with the fingerprint the list gives for the file, unless the test says another. */
const ask = (o: { saved?: string | undefined; print?: string | undefined; view?: string }, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/render`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ print: designs().find((d) => d.saved === o.saved)?.print, ...o }) });

test("Render makes a saved version's approval pictures in the data folder, and the app can show each one", async () => {
  const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design;
  await cli.saveVersion(coffee as never, { lower: "none" }, { by: "Claude test", why: "No shelf" }, { folder: cli.designFolder(coffee as never) });
  const saved = designs().find((d) => d.saved && /Coffee table v2/.test(d.name))!;
  const r = await ask({ saved: saved.saved, view: "front" });
  const o = (await r.json()) as { ok: boolean; pictures: { view: string; file: string }[]; refusal?: string };
  assert.equal(r.status, 200, o.refusal);
  assert.deepEqual(o.pictures.map((x) => x.view), ["front"]);
  assert.match(o.pictures[0]!.file, /^renders\/.+\.png$/);
  const pic = await fetch(`${base}/api/picture?f=${encodeURIComponent(o.pictures[0]!.file)}`);
  assert.equal(pic.status, 200);
  assert.equal(pic.headers.get("content-type"), "image/png");
  assert.deepEqual([...new Uint8Array(await pic.arrayBuffer()).slice(1, 4)], [0x50, 0x4e, 0x47]);
});

test("two jobs with a piece of the same name and version each keep their own pictures, also after the file has changed; a folder from before is nobody's", async () => {
  const { SCHEMA } = await import("@gerarden-cad/core");
  const put = (job: string, w: number) => {
    const file = path.join(data, "designs", "Synthetic", job, "Twin v1.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, template: "blank@1", customer: "Synthetic", job, item: "Twin", version: "v1", qty: 1, params: {}, overrides: [], drawn: [{ kind: "plate", name: "Shelf", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w, h: 8 }] }));
    return `designs/Synthetic/${job}/Twin v1.json`;
  };
  const make = async (saved: string) => { const o = (await (await ask({ saved, view: "front" })).json()) as { pictures: { file: string }[]; refusal?: string }; assert.ok(o.pictures, o.refusal); return o.pictures[0]!.file; };
  const see = async (f: string) => { const r = await fetch(`${base}/api/picture?f=${encodeURIComponent(f)}`); return [r.status, await r.text()] as const; };
  const north = put("North", 24), south = put("South", 24), opened = designs().find((d) => d.saved === north)!.print;
  const first = await make(north);
  fs.appendFileSync(path.join(data, first), "of North"); // the stand-in draws every piece alike
  const others = [await make(south)];
  put("North", 33);
  const late = await ask({ saved: north, print: opened, view: "front" });
  assert.deepEqual([late.status, await late.json()], [400, { ok: false, refusal: "This file has changed since you opened it. Open it again, then make the pictures.", changed: true }]);
  others.push(await make(north));
  assert.equal(new Set([first, ...others]).size, 3);
  assert.match((await see(first))[1], /of North$/, "the link opens the picture that was shown");
  for (const f of others) assert.doesNotMatch((await see(f))[1], /of North/);
  // The folders the pictures were kept in before, by the file name alone.
  const old = "renders/Twin v1/Synthetic - Twin v1 - approval - front.png";
  fs.mkdirSync(path.dirname(path.join(data, old)), { recursive: true });
  fs.writeFileSync(path.join(data, old), "whose?");
  fs.rmSync(path.join(data, first));
  for (const f of [old, first]) assert.deepEqual(await see(f), [404, "That picture is not there any more. Open its version in Ivaldi and make the pictures again."]);
  assert.equal(fs.readFileSync(path.join(data, old), "utf8"), "whose?", "left as it is");
});

test("a picture is served only from the renders folder, and only a .png", async () => {
  fs.writeFileSync(path.join(data, "secret.png"), "x");
  for (const f of ["../package.json", "../../package.json", "secret.png", "renders/../secret.png", "renders/x.json", path.join(data, "secret.png"), ""]) {
    const r = await fetch(`${base}/api/picture?f=${encodeURIComponent(f)}`);
    assert.equal(r.status, 404, f);
  }
});

test("Render is refused for anything but a saved version, for a view that is not one, and from a web page elsewhere", async () => {
  const saved = designs().find((d) => d.saved)!;
  assert.equal((await ask({ saved: saved.saved }, { origin: "https://example.com" })).status, 403);
  const away = await ask({ saved: "../../package.json" });
  assert.equal(away.status, 400);
  assert.match(((await away.json()) as { refusal: string }).refusal, /Save it first/);
  const view = await ask({ saved: saved.saved, view: "under" });
  assert.equal(view.status, 400);
  assert.match(((await view.json()) as { refusal: string }).refusal, /No view/);
});

test("one render at a time: a second asked for meanwhile is refused in plain words, and the turn is given back after a refusal (security review finding 6)", async () => {
  // The first test saved the coffee table's v2.
  const saved = designs().find((d) => d.saved);
  assert.ok(saved?.saved, "a saved version to render");
  // The stand-in Blender takes a few seconds, so whichever render starts first is still running when the other arrives.
  process.env.IVALDI_STUB_BLENDER_SECONDS = "3";
  try {
    const finished = new Set<string>();
    const go = (who: string) => ask({ saved: saved.saved, view: "front" }).then((r) => { finished.add(who); return { who, r }; });
    const both = [go("first"), go("second")];
    const early = await Promise.race(both);
    assert.equal(early.r.status, 429, "the second is refused, not rendered after the first");
    const said = (await early.r.json()) as { ok: boolean; refusal: string };
    assert.equal(said.ok, false);
    assert.match(said.refusal, /already running/);
    assert.match(said.refusal, /wait for it to finish, then try again/);
    const list = await fetch(`${base}/api/designs`);
    assert.equal(list.status, 200);
    assert.equal(finished.size, 1, "the design list answered while the render was still running");
    const made = (await Promise.all(both)).find((x) => x.who !== early.who);
    assert.ok(made, "the other one came back");
    assert.equal(made.r.status, 200, ((await made.r.clone().json()) as { refusal?: string }).refusal);
  } finally {
    delete process.env.IVALDI_STUB_BLENDER_SECONDS;
  }
  // A render refused while it ran (a view that is not one) gives the turn back: the next one is made.
  const view = await ask({ saved: saved.saved, view: "under" });
  assert.equal(view.status, 400);
  const next = await ask({ saved: saved.saved, view: "front" });
  assert.equal(next.status, 200, ((await next.clone().json()) as { refusal?: string }).refusal);
});
