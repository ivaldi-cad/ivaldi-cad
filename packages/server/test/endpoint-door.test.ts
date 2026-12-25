// Step 2.12: who the three addresses for our own programs answer, how much one may ask, and who waits. The answers themselves are
// in endpoint.test.ts and endpoint-shop.test.ts. A question that takes too long, breaks or eats memory is a stand-in thread's.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { noShop } from "./leak.ts";
import { design, KEY, PICKET, send, serve } from "./endpoint-ask.ts";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-door-test-"))), data = path.join(root, "data");
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
// A library with something in it, so a write to it shows.
fs.mkdirSync(path.join(data, "files"), { recursive: true });
for (const f of ["precedents.json", "jobs.jsonl", path.join("files", `${"a".repeat(64)}.step`)]) fs.writeFileSync(path.join(data, f), "as it was");
const { LIMITS } = await import("../src/endpoint.ts");
const BEFORE = { ...LIMITS };

/** What the stand-in is told to do comes as its design's item. */
const standIn = path.join(root, "stand-in.mjs");
fs.writeFileSync(standIn, `import { parentPort, threadId } from "node:worker_threads";
const wait = new Int32Array(new SharedArrayBuffer(4));
parentPort.on("message", ({ bytes }) => {
  const { item } = JSON.parse(Buffer.from(bytes).toString()).design;
  if (item === "long") for (;;) Atomics.wait(wait, 0, 0, 1000);
  if (item === "busy") for (;;);
  if (item === "break") throw new Error("broken at /home/someone/secret.ts");
  if (item === "leave") process.exit(0);
  if (item === "memory") { const all = []; for (;;) all.push(new Array(1e5).fill(Math.random())); }
  parentPort.postMessage({ out: Buffer.from(JSON.stringify({ ok: true, item, ...(item === "who" ? { threadId } : {}) })) });
});
`);
let s: Awaited<ReturnType<typeof serve>>;
before(async () => { s = await serve(); });
after(() => { s.server.close(); fs.rmSync(root, { recursive: true, force: true }); });

const OURS = ["/api/design", "/api/commands", "/api/shop-files"];
const bodyFor = (p: string, d: object = PICKET) => JSON.stringify({ design: d, ...(p === "/api/commands" ? { commands: [["step", "list"]] } : {}) });
const tree = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).sort().map((f) => { const at = path.join(dir, f); return fs.statSync(at).isFile() ? `${f}: ${fs.readFileSync(at, "utf8")}` : f; });
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Another test file asks beside this one, so only folders that are new since here count, and they are given a moment to go. */
const noFolderLeft = async (was: Set<string>, mine: (f: string) => boolean = () => true) => {
  const now = () => fs.readdirSync(os.tmpdir()).filter((f) => /^ivaldi-endpoint-\w{6}$/.test(f) && !was.has(f) && mine(f));
  for (let i = 0; now().length && i < 100; i++) await pause(20);
  assert.deepEqual(now(), []);
};

test("nothing but this computer can reach it: it is on 127.0.0.1 and none of this computer's other addresses", async () => {
  assert.equal((s.server.address() as net.AddressInfo).address, "127.0.0.1");
  const reach = (host: string) => new Promise<boolean>((ok) => {
    const c = net.connect({ host, port: s.port, timeout: 2000 });
    c.on("connect", () => { c.destroy(); ok(true); }).on("error", () => ok(false)).on("timeout", () => { c.destroy(); ok(false); });
  });
  assert.equal(await reach("127.0.0.1"), true);
  const others = Object.values(os.networkInterfaces()).flatMap((l) => l ?? []).map((i) => i.address).filter((a) => a !== "127.0.0.1" && !a.startsWith("fe80"));
  for (const a of ["127.0.0.2", ...others]) assert.equal(await reach(a), false, a);
});

test("a web page open on this computer gets nothing, even one that has our key: another origin, this computer's own, a rebound name, a form", async () => {
  const no = async (p: string, headers: http.OutgoingHttpHeaders, status: number, body = bodyFor(p), method = "POST") => {
    const got = await new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((ok, fail) => {
      http.request({ host: "127.0.0.1", port: s.port, path: p, method, agent: false, headers }, (r) => { let text = ""; r.on("data", (c) => { text += c; }).on("end", () => ok({ status: r.statusCode!, headers: r.headers, text })); }).on("error", fail).end(body);
    });
    assert.equal(got.status, status, `${method} ${p} ${JSON.stringify(headers)}: ${got.text.slice(0, 200)}`);
    assert.deepEqual(Object.keys(got.headers).filter((h) => h.startsWith("access-control-")), [], "a browser is never told that a page may read it");
    assert.deepEqual(Object.keys(JSON.parse(got.text)), ["ok", "refusal"]);
  };
  const key = { authorization: `Bearer ${KEY}` }, json = { "content-type": "application/json" };
  for (const p of OURS) {
    for (const origin of ["https://evil.example", "null", "", "http://localhost", `http://127.0.0.1:${s.port}`, "https://localhost"]) await no(p, { ...key, ...json, origin }, 403);
    for (const host of ["evil.example", `evil.example:${s.port}`, "127.0.0.1.evil.example", "localhost.evil.example", `0.0.0.0:${s.port}`, "127.0.0.1@evil.example"]) await no(p, { ...key, ...json, host }, 403);
    // A form is the one thing a page can send without asking first. It has no key, and no form is JSON.
    for (const type of ["application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "text/plain"]) {
      await no(p, { "content-type": type, origin: "https://evil.example" }, 403);
      await no(p, { "content-type": type }, 401);
      await no(p, { ...key, "content-type": type }, 415);
    }
    await no(p, { origin: "https://evil.example", "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type" }, 403, "", "OPTIONS");
    await no(p, { ...key }, 405, "", "GET");
    for (const authorization of [undefined, "", KEY, "Bearer ", `Bearer ${KEY}x`, `Basic ${KEY}`]) await no(p, { ...json, ...(authorization === undefined ? {} : { authorization }) }, 401);
  }
  const shut = await serve({ key: "" });
  try { for (const p of OURS) for (const authorization of ["Bearer ", "Bearer undefined", `Bearer ${KEY}`]) assert.equal((await send(shut.port, p, bodyFor(p), { authorization })).status, 401, "with no key set, it is off"); }
  finally { shut.server.close(); }
});

test("what a customer's page may ask is as it was: no address of theirs takes a design or an instruction, and no answer says what is the shop's", async () => {
  const settings = { size: "king", finish: "black" };
  const theirs = (p: string, body: object | undefined, method = "POST") => send(s.port, p, body && JSON.stringify(body), { authorization: "", origin: "http://localhost:3000" }, method);
  for (const [p, name] of [["/api/bed", "bed"], ["/api/piece", "piece"]] as const) {
    const good = await theirs(p, { [name]: "picket", settings });
    assert.equal(good.status, 200, good.text.slice(0, 200));
    const { model, model_type: _t, template: _n, template_version: _v, design_fingerprint: _f, ...said } = good.json; // the last three say which piece it was, for our own site
    assert.equal(typeof model, "string");
    noShop(p, JSON.stringify(said));
    for (const more of [{ design: PICKET }, { commands: [["price"]] }, { settings: { ...settings, cutlist: true } }]) {
      const r = await theirs(p, { [name]: "picket", settings, ...more });
      assert.ok(r.status >= 400 && r.status < 500, `${p} ${JSON.stringify(more).slice(0, 40)}: ${r.status}`);
      noShop(p, r.text);
      assert.doesNotMatch(r.text, /cut_?list|files|check"/);
    }
    assert.equal((await theirs(`${p}/shop`, { [name]: "picket", settings })).status, 401);
  }
  for (const p of OURS) assert.equal((await theirs(p, JSON.parse(bodyFor(p)))).status, 403);
});

test("E38, E40: too much, too deep, twice or no number at all is refused in words, before anything is built", async () => {
  const deep = (n: number): unknown => (n ? [deep(n - 1)] : 1);
  const cases: [string, string, number, RegExp][] = [
    ["over 2 MB", JSON.stringify({ design: { ...PICKET, note: "x".repeat((2 << 20) + 1) } }), 413, /too big to be a design/],
    ["a number 400 digits long", JSON.stringify({ design: PICKET }).replace('"qty":1', `"qty":${"9".repeat(400)}`), 400, /design\.qty is Infinity: a number may be 10000 at most/],
    ["1e999", JSON.stringify({ design: PICKET }).replace('"qty":1', '"qty":1e999'), 400, /a number may be 10000 at most/],
    ["minus 100,000", JSON.stringify({ design: { ...PICKET, params: { ...PICKET.params, foot_h: -100000 } } }), 400, /design\.params\.foot_h is -100000/],
    ["5,001 steps", JSON.stringify({ design: design("Many", { drawn: Array(5001).fill({}) }) }), 400, /design\.drawn has 5001 entries: a list may have 5000/],
    ["a long name", JSON.stringify({ design: { ...PICKET, item: "x".repeat(2001) } }), 400, /design\.item is 2001 letters long/],
    ["too deep", JSON.stringify({ design: { ...PICKET, drawn: deep(20) } }), 400, /nested too deep/],
    ["a name twice", JSON.stringify({ design: PICKET }).replace('"qty":1', '"qty":1,"qty":2'), 400, /"qty" was given twice/],
    ["an odd name", JSON.stringify({ design: PICKET, folder: "/etc" }), 400, /^Send only design/],
    ["nothing", "", 400, /not JSON/], ["cut short", JSON.stringify({ design: PICKET }).slice(0, -9), 400, /not JSON/],
    ["a list", "[]", 400, /^Send only/], ["null", "null", 400, /^Send only/], ["no design", "{}", 400, /^Send the design itself/], ["a name for a design", '{"design":"../../x.json"}', 400, /^Send the design itself/],
  ];
  for (const [what, body, status, why] of cases) for (const p of ["/api/design", "/api/shop-files"]) {
    const r = await send(s.port, p, body);
    assert.equal(r.status, status, `${what}: ${r.text.slice(0, 200)}`);
    assert.match(r.json.refusal, why, what);
  }
  const BY = ["--by", "Test", "--why", "Too much"], plate = (w: string) => ["plate", "add", "Top", "stock=sheet 11ga", "plane=top", "at=0,0,0.1196", `w=${w}`, "h=1", ...BY];
  for (const [commands, status, why] of [
    [Array(101).fill(["step", "list"]), 400, /1 to 100/], [[], 400, /1 to 100/], ["set", 400, /1 to 100/], [[["set", 26]], 400, /1 to 100/], [undefined, 400, /1 to 100/], [[["set", "x".repeat(2001)]], 400, /2001 letters/],
    // A size in a command's words is a number only once the command has read it: refused by the command, or by the same limit.
    ...["99999", "1e999", "Infinity", "NaN", "abc", "-1", "0", ""].map((w) => [[plate(w)], undefined, /./] as const),
  ] as [unknown, number | undefined, RegExp][]) {
    const r = await s.ask("commands", { design: design("Blank", {}), commands });
    assert.ok(status ? r.status === status : r.status === 400 || r.status === 422, `${JSON.stringify(commands)?.slice(0, 120)}: ${r.status} ${r.text.slice(0, 200)}`);
    assert.match(r.json.refusal, why);
    assert.ok(!("design" in r.json));
  }
  // A good one after all of that.
  assert.equal((await s.ask("design", { design: PICKET })).status, 200);
});

test("E37: no name in a request leads out of its folder: nothing is read there, and the library and the job record are not touched", async () => {
  const was = tree(data), beside = tree(root), tmp = new Set(fs.readdirSync(os.tmpdir()));
  const secret = path.join(root, "secret.step");
  fs.writeFileSync(secret, "a secret of this computer");
  for (const name of ["../../../out", "/tmp/out", "..\\..\\out", "C:\\out", "a\u0000b", "CON", "x ".repeat(60), "Tisch für Zoë & <Söhne> \"1\"", "机", "--out", "."]) {
    const d = { ...design("Name", { drawn: [{ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 4, h: 4 }] }), customer: name, job: name, item: name, version: "v1" };
    for (const [what, more] of [["design", {}], ["commands", { commands: [["size", "add", "Width", "value=18", "--by", name, "--why", name]] }]] as const) {
      const r = await s.ask(what, { design: d, ...more });
      assert.ok([200, 422].includes(r.status), `${what} ${JSON.stringify(name)}: ${r.status} ${r.text.slice(0, 200)}`);
      if (r.status === 200) assert.equal((what === "design" ? r.json.check.design : r.json.design).item, name, "letter for letter");
    }
    const v = await s.ask("commands", { commands: [["new", "blank@1", "--customer", name, "--job", name, "--item", name, "--version", name, "--by", "Test", "--why", "Odd"]] });
    assert.ok([200, 422].includes(v.status), `new ${JSON.stringify(name)}: ${v.status} ${v.text.slice(0, 200)}`);
  }
  for (const file of [{ name: "secret.step", sha256: "../../secret" }, { name: secret, sha256: "a".repeat(64) }, { name: "../secret.step", sha256: "a".repeat(64) }]) {
    const r = await s.ask("design", { design: design("Bought", { drawn: [{ kind: "bought", name: "Part", file, at: [0, 0, 0], weight: 1 }] }) });
    assert.ok([200, 422].includes(r.status), r.text.slice(0, 200));
    assert.ok(!r.text.includes("a secret of this computer"));
  }
  for (const words of [["bought", "change", "Part", `file=${secret}`], ["set", secret], ["plate", "add", secret], ["step", "list", secret], ["sketch", "add", "S", `file=${secret}`]]) {
    const r = await s.ask("commands", { design: PICKET, commands: [[...words, "--by", "Test", "--why", "Odd"]] });
    assert.ok(!r.text.includes("a secret of this computer"), words.join(" "));
  }
  fs.rmSync(secret);
  assert.deepEqual(tree(data), was);
  assert.deepEqual(tree(root), beside);
  await noFolderLeft(tmp);
});

/** A server whose threads are the stand-in, with limits turned down. */
async function withStandIn(limits: Partial<typeof LIMITS>, go: (x: Awaited<ReturnType<typeof serve>>) => Promise<void>) {
  const x = await serve();
  Object.assign(LIMITS, { thread: standIn }, limits);
  const said = console.error, logged: string[] = [];
  console.error = (...a) => { logged.push(a.join(" ")); };
  try { await go(x); } finally { console.error = said; Object.assign(LIMITS, BEFORE); x.server.close(); }
}
const item = (what: string) => ({ design: { item: what } });

test("E35: a long question holds up nobody else, and is stopped at its limit, which it says", async () => {
  const tmp = new Set(fs.readdirSync(os.tmpdir()));
  await withStandIn({ seconds: 3 }, async (x) => {
    const t0 = performance.now(), took = async (p: Promise<{ status: number; json: any }>) => { const r = await p; return { ...r, ms: performance.now() - t0 }; };
    const long = [took(x.ask("shop-files", item("busy"))), took(x.ask("design", item("long")))];
    await pause(200);
    // A customer, and a quick question of ours, are answered while both of those go on.
    const [bed, quick] = await Promise.all([took(send(x.port, "/api/bed", JSON.stringify({ bed: "picket", settings: { size: "king", finish: "black" } }), { authorization: "" })), took(x.ask("design", item("quick")))]);
    assert.equal(bed.status, 200);
    assert.deepEqual(quick.json, { ok: true, item: "quick" });
    for (const r of await Promise.all(long)) {
      assert.equal(r.status, 503);
      assert.match(r.json.refusal, /^That took more than 3 s to work out, so it was stopped\. Nothing was kept\.$/);
      assert.ok(bed.ms < r.ms && quick.ms < r.ms, "both came back first");
    }
    assert.equal((await x.ask("design", item("after"))).status, 200);
  });
  await noFolderLeft(tmp);
});

test("only so many wait, one set of shop files is made at a time, and one whose asker has left gives its place back", async () => {
  const tmp = new Set(fs.readdirSync(os.tmpdir()));
  await withStandIn({ threads: 2, waiting: 1, seconds: 30 }, async (x) => {
    const leavers = [new AbortController(), new AbortController(), new AbortController()];
    const ask = (what: string, i: number, k: string) => x.ask(what, item(k), leavers[i]!.signal).then((r) => r.status, () => "left");
    const first = ask("shop-files", 0, "busy");
    await pause(100);
    const again = await x.ask("shop-files", item("quick"));
    assert.equal(again.status, 429);
    assert.match(again.json.refusal, /^Shop files are already being made/);
    const second = ask("design", 1, "busy");
    await pause(100);
    const waits = ask("design", 2, "quick");
    await pause(100);
    const full = await x.ask("design", item("quick"));
    assert.equal(full.status, 429);
    assert.match(full.json.refusal, /^Too much is being asked at once/);
    leavers[2]!.abort(); // one that only waited
    assert.equal(await waits, "left");
    await pause(100);
    const next = x.ask("design", item("next")); // takes that place in the line
    await pause(100);
    leavers[0]!.abort(); // one that was being worked on
    assert.equal(await first, "left");
    assert.equal((await next).status, 200);
    for (let i = 0, r = 429; r === 429; i++) { assert.ok(i < 100); await pause(20); r = (await x.ask("shop-files", item("quick"))).status; if (r !== 429) assert.equal(r, 200); }
    leavers[1]!.abort();
    assert.equal(await second, "left");
  });
  await noFolderLeft(tmp);
});

test("one that breaks, stops or eats all its memory is answered in words, with nothing of the program's own, and the next one works", async () => {
  await withStandIn({ megabytes: 64 }, async (x) => {
    for (const [what, status, words] of [["break", 500, /^Something went wrong working out that design\. Try again\.$/], ["leave", 500, /^Something went wrong/], ["memory", 413, /^That takes more memory to work out than one question may have/]] as const) {
      const r = await x.ask("design", item(what));
      assert.equal(r.status, status, what);
      assert.match(r.json.refusal, words);
      assert.doesNotMatch(r.text, /secret|\.ts|at \//);
      assert.deepEqual((await x.ask("design", item("next"))).json, { ok: true, item: "next" });
    }
  });
});

test("Part of E41: a thread is replaced after so many questions, so what the modeller does not give back never adds up, and nobody notices", async () => {
  await withStandIn({ questions: 3 }, async (x) => {
    const who: number[] = [];
    for (let i = 0; i < 7; i++) { const r = await x.ask("design", item("who")); assert.equal(r.status, 200); who.push(r.json.threadId); }
    assert.deepEqual(who.map((n) => who.indexOf(n)), [0, 0, 0, 3, 3, 3, 6]);
    // Many at once, more than the threads and past the count of each: every one is answered.
    assert.deepEqual((await Promise.all(Array.from({ length: 20 }, () => x.ask("design", item("quick"))))).map((r) => r.status), Array(20).fill(200));
  });
});

test("closing the server ends what is under way and what waits, and says so", async () => {
  await withStandIn({ threads: 1 }, async (x) => {
    const both = [x.ask("design", item("busy")), x.ask("design", item("quick"))];
    await pause(300);
    const shut = new Promise((ok) => x.server.close(ok));
    for (const r of await Promise.all(both)) { assert.equal(r.status, 503); assert.match(r.json.refusal, /^Ivaldi CAD is closing/); }
    await shut;
  });
});
