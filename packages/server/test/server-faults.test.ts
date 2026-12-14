// QA 2026-12-09, M1: one bad web address must not stop the app server. A
// broken percent code (/%E0%A4%A) is answered 400 in plain words, and the
// server keeps answering the next request.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { start } from "../src/server.ts";

let server: http.Server;
let port = 0;

before(async () => {
  server = await start(0);
  port = (server.address() as AddressInfo).port;
});
after(() => server.close());

/** A raw GET, so the bad address reaches the server exactly as typed. */
function get(p: string): Promise<{ status: number; body: string }> {
  return new Promise((ok, fail) => {
    const req = http.request({ host: "127.0.0.1", port, path: p, method: "GET" }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { body += c; });
      res.on("end", () => ok({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", fail);
    req.end();
  });
}

test("a bad web address gets 400 in plain words, and the next request still gets 200", async () => {
  for (const p of ["/%E0%A4%A", "/%", "/app%ZZ.js"]) {
    const r = await get(p);
    assert.equal(r.status, 400, p);
    assert.match(r.body, /address/i, p);
    assert.ok(!/URIError|\n\s+at /.test(r.body), `${p}: an error name or stack trace leaked: ${r.body}`);
  }
  const next = await get("/api/designs");
  assert.equal(next.status, 200);
  assert.ok(Array.isArray(JSON.parse(next.body)));
});

test("the server has an error listener, so a fault on the socket is reported, not a crash", () => {
  assert.ok(server.listenerCount("error") > 0);
  assert.ok(server.listenerCount("clientError") > 0);
});

test("a save over the 1 MB cap is answered 400 in plain words, not a dropped connection (audit 2026-12-14, finding 3)", async () => {
  const big = JSON.stringify({ pad: "x".repeat(3 << 20) });
  const r = await new Promise<{ status: number; body: string }>((ok, fail) => {
    const req = http.request({ host: "127.0.0.1", port, path: "/api/save", method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(big) } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { body += c; });
      res.on("end", () => ok({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", fail);
    req.end(big);
  });
  assert.equal(r.status, 400);
  assert.match(r.body, /too big/i);
});
