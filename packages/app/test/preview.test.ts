// The public preview (GitHub Pages): the app with no server behind it. Its page answers the app's own requests itself,
// opens only the house templates (no customer's design), and says in plain words what only the desktop version does.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { buildPreview } from "../preview/build.mjs";

const out = path.join(import.meta.dirname, "..", "dist-preview");

test("the preview builds as plain files a static host can serve", { timeout: 300000 }, async () => {
  await buildPreview();
  for (const f of ["index.html", "app.js", "worker.js", "style.css", "preview.js", "preview-data.json", ".nojekyll"]) assert.ok(fs.existsSync(path.join(out, f)), `${f} is there`);
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.ok(html.indexOf("preview.js") < html.indexOf("app.js"), "the shim loads before the app");
  assert.ok(!/<script[^>]*src="\//.test(html), "no address starts at the host's root (a project page lives in a folder)");
});

test("the preview's data holds house templates only, never a customer's design", async () => {
  await buildPreview();
  const data = JSON.parse(fs.readFileSync(path.join(out, "preview-data.json"), "utf8")) as { designs: { name: string; design: { customer: string } }[]; templates: unknown[] };
  assert.ok(data.designs.length >= 3, "a few samples to open");
  assert.ok(data.templates.length >= 5, "the templates' settings");
  for (const d of data.designs) assert.equal(d.design.customer, "House template", d.name);
  const text = JSON.stringify(data);
  for (const word of ["Client E", "Client D", "Milligan", "Jubert"]) assert.ok(!text.includes(word), `no ${word}`);
});

test("the page answers the app's server requests itself and says what is desktop only", async () => {
  await buildPreview();
  const data = fs.readFileSync(path.join(out, "preview-data.json"), "utf8");
  const asked: string[] = [];
  const g: Record<string, unknown> = {
    Response,
    document: { addEventListener() {}, body: null, readyState: "loading" },
    fetch: async (u: string) => { asked.push(u); return new Response(data, { headers: { "content-type": "application/json" } }); },
  };
  g.window = g; g.globalThis = g;
  vm.runInNewContext(fs.readFileSync(path.join(out, "preview.js"), "utf8"), g);
  const f = g.fetch as (u: string, o?: object) => Promise<Response>;
  const designs = (await (await f("/api/designs")).json()) as unknown[];
  assert.ok(designs.length >= 3);
  assert.ok(((await (await f("/api/templates")).json()) as unknown[]).length >= 5);
  assert.deepEqual(await (await f("/api/versions?customer=a")).json(), { versions: [], said: "" });
  for (const u of ["/api/save", "/api/solve", "/api/compare", "/api/timeline", "/api/shop", "/api/render"]) {
    const a = (await (await f(u, { method: "POST", body: "{}" })).json()) as { ok: boolean; refusal: string };
    assert.equal(a.ok, false, u);
    assert.match(a.refusal, /desktop version/, u);
    assert.ok(!a.refusal.includes(String.fromCharCode(0x2014)), "no em dash");
  }
  assert.deepEqual(asked.filter((u) => u.startsWith("/api")), [], "no request went out to a server");
});
