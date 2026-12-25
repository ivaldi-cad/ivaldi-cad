// The security review's laptop fixes (docs/security-review-2026-12-12.md, findings 3, 4 and 5):
// every request, GET included, must come addressed to this computer (a hostile web page that
// re-points its own name at 127.0.0.1, "DNS rebinding", must not read the design list); a failure
// shows plain words, never a raw message that can hold a folder path; every answer carries the
// security headers.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-security-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
// A Blender that fails, from a folder whose name must not reach the page.
const blender = path.join(data, "secret-folder-name", "broken-blender.mjs");
fs.mkdirSync(path.dirname(blender), { recursive: true });
fs.writeFileSync(blender, "if (process.argv.includes('--version')) { console.log('Blender 4.5.3'); process.exit(0); }\nconsole.error('crashed in ' + process.argv[1]); process.exit(3);\n");
process.env.BLENDER = blender;
process.env.IVALDI_RENDER_QUEUE = path.join(data, "render-queue");
const { start, designs } = await import("../src/server.ts");
const cli = await import("@gerarden-cad/cli");

let server: http.Server;
let port = 0;
before(async () => {
  server = await start(0);
  port = (server.address() as AddressInfo).port;
});
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

/** A GET with the Host header set by hand (fetch will not let a test change Host). */
const get = (p: string, host: string) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((ok, no) => {
  http.get({ host: "127.0.0.1", port, path: p, headers: { host } }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (c: string) => { text += c; }).on("end", () => ok({ status: r.statusCode!, headers: r.headers, text }));
  }).on("error", no);
});

test("a GET addressed to any other name is refused, so a web page elsewhere cannot read the design list", async () => {
  for (const p of ["/api/designs", "/api/templates", "/api/picture?f=renders/x.png", "/", "/app.js"]) {
    const r = await get(p, "evil.example");
    assert.equal(r.status, 403, p);
    assert.doesNotMatch(r.text, /Codey|Gerarden|customer/i, p);
    assert.equal((await get(p, "evil.example:" + port)).status, 403, p);
  }
  assert.equal((await get("/api/designs", `127.0.0.1:${port}`)).status, 200);
  assert.equal((await get("/api/designs", `localhost:${port}`)).status, 200);
});

test("every answer carries the security headers", async () => {
  for (const p of ["/api/designs", "/api/templates", "/nope.js"]) {
    const r = await get(p, `127.0.0.1:${port}`);
    assert.equal(r.headers["x-content-type-options"], "nosniff", p);
    assert.match(String(r.headers["content-security-policy"]), /default-src 'self'/, p);
    assert.match(String(r.headers["content-security-policy"]), /frame-ancestors 'none'/, p);
    assert.match(String(r.headers["content-security-policy"]), /worker-src 'self'/, p);
    assert.equal(r.headers["referrer-policy"], "no-referrer", p);
  }
});

test("a failed render says so in plain words and shows no folder or raw message", async () => {
  const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design;
  await cli.saveVersion(coffee as never, { lower: "none" }, { by: "Claude test", why: "render fails" }, { folder: cli.designFolder(coffee as never) });
  const saved = designs().find((d) => d.saved)!;
  const r = await fetch(`http://127.0.0.1:${port}/api/render`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saved: saved.saved, print: saved.print, view: "front" }) });
  const o = (await r.json()) as { ok: boolean; refusal: string };
  assert.equal(o.ok, false);
  assert.doesNotMatch(o.refusal, /secret-folder-name|broken-blender|crashed|[A-Za-z]:\\|\/tmp\//, o.refusal);
  assert.match(o.refusal, /render/i);
});
