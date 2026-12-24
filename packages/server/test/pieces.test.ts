// Step P7: one endpoint for any template. A kind is a template and a short list (src/kinds.ts); these tests walk whatever
// the menu offers, so a kind added to the list is held to them without a word here.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { buildDesign, fraction, intentOf, STOCK, type Design } from "@gerarden-cad/core";
import { runChecks } from "@gerarden-cad/geom";
import { glbBounds, readGlbJson } from "@gerarden-cad/render";
import { run } from "@gerarden-cad/cli";
import { inWords, start } from "../src/beds.ts";
import { bedPreview } from "../src/bed-preview.ts";
import { KINDS } from "../src/kinds.ts";
import { BENCH } from "./bench-kind.ts";
import { noShop } from "./leak.ts";

const KEY = "a key for this test only";
const ALL = [...KINDS, BENCH];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-pieces-"));
let server: http.Server;
let menu: any;
before(async () => {
  server = await start(0, { key: KEY, kinds: ALL });
  menu = (await ask("GET", "/api/pieces")).json;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

interface Reply { status: number; text: string; json: any }
const ask = (method: string, p: string, o: { body?: string; headers?: http.OutgoingHttpHeaders; at?: http.Server } = {}) => new Promise<Reply>((ok, no) => {
  const headers = { ...(o.body === undefined ? {} : { "content-type": "application/json" }), ...o.headers };
  http.request({ host: "127.0.0.1", port: ((o.at ?? server).address() as AddressInfo).port, path: p, method, headers, agent: false }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (c: string) => { text += c; }).on("end", () => ok({ status: r.statusCode!, text, json: /json/.test(String(r.headers["content-type"])) ? JSON.parse(text) : undefined }));
  }).on("error", no).end(o.body);
});
const piece = (name: string, settings: object, at?: http.Server) => ask("POST", "/api/piece", { body: JSON.stringify({ piece: name, settings }), ...(at ? { at } : {}) });
const shop = (name: string, settings: object, at?: http.Server) => ask("POST", "/api/piece/shop", { body: JSON.stringify({ piece: name, settings }), headers: { authorization: `Bearer ${KEY}` }, ...(at ? { at } : {}) });
const model = (r: Reply) => new Uint8Array(Buffer.from(r.json.model, "base64"));

const offered = (name: string) => menu.pieces.find((p: any) => p.piece === name);
const picks = (p: any) => p.settings.filter((s: any) => s.choices);
const amounts = (p: any) => p.settings.filter((s: any) => s.unit);
/** A kind with each pick at its first choice: what a customer must send at least. */
const first = (p: any) => Object.fromEntries(picks(p).map((s: any) => [s.setting, s.default ?? s.choices[0].value]));
/** Each set of ranges the menu gives: a bed's by size, others' one. */
const ranged = (p: any): { settings: Record<string, unknown>; of: (s: any) => any }[] => {
  const by = amounts(p)[0].by_size;
  return by ? Object.keys(by).map((size) => ({ settings: { ...first(p), size }, of: (s) => s.by_size[size] })) : [{ settings: first(p), of: (s) => s.range }];
};
/** Every way of picking. */
const combos = (p: any): Record<string, unknown>[] => picks(p).reduce((all: Record<string, unknown>[], s: any) => all.flatMap((a) => s.choices.map((c: any) => ({ ...a, [s.setting]: c.value }))), [{}]);

test("the menu at /api/pieces offers every kind in one shape, the beds as they are at /api/beds", async () => {
  assert.deepEqual(Object.keys(menu), ["ok", "units", "note", "pieces"]);
  assert.deepEqual(menu.pieces.map((p: any) => p.piece), ["picket", "platform", "console", "bench"]);
  const beds = (await ask("GET", "/api/beds")).json.beds;
  assert.deepEqual(menu.pieces.slice(0, 2), beds.map(({ bed, ...rest }: any) => ({ piece: bed, ...rest })));
  const console_ = offered("console");
  assert.deepEqual(console_.settings.map((s: any) => s.setting), ["finish", "top_wood", "side_panels", "width", "depth", "height"]);
  assert.equal(console_.settings[0].must_choose, true);
  assert.equal(picks(console_)[1].choices.length, 7, "every top the case takes");
  for (const s of amounts(console_)) {
    const { default: d, least, most } = s.range;
    assert.ok(least < d && d < most, s.setting);
    assert.deepEqual([s.unit, s.step], ["inches", 1 / 16]);
  }
});

test("a console answers in the beds' shape: model, finished size and weight, and the shop's answer is the commands' console", async () => {
  const settings = { finish: "black", width: 72, depth: 16, height: 26.5, side_panels: "mesh", top_wood: "white-oak-butcher-block" };
  const r = await piece("console", settings), ours = await shop("console", settings);
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.deepEqual(Object.keys(r.json), ["ok", "piece", "finish", "units", "width", "length", "height", "size_text", "weight_lb", "weight_covers", "model_type", "model", "template", "template_version", "design_fingerprint"]);
  assert.deepEqual([r.json.piece, r.json.finish, r.json.width, r.json.length, r.json.height, r.json.size_text], ["console", "black", 72, 16, 26.5, `72" wide, 16" deep, 26-1/2" tall`]);
  assert.ok(r.json.weight_lb > 40 && r.json.weight_lb < 400, String(r.json.weight_lb));
  assert.equal(ours.status, 200, ours.text.slice(0, 200));
  assert.deepEqual(Object.keys(ours.json), ["ok", "design", "cut_list", "checks", "template", "template_version", "design_fingerprint"]);
  const { bays, W, side_panels, top_wood, panel_wood } = ours.json.design.params;
  assert.deepEqual([W, side_panels, top_wood, panel_wood], [72, "mesh", "white oak butcher block 1.5", "white oak 3/4"]);
  assert.equal(bays.length, 3);
  assert.ok(bays.every((b: any) => b.w === bays[0].w && Object.keys(b).length === 1), "open bays, all one width");
  const file = path.join(dir, "console.json");
  fs.writeFileSync(file, JSON.stringify(ours.json.design));
  const [parts, check, cut] = [await run(["parts", file]), await run(["check", file]), await run(["cutlist", file])];
  assert.equal(check.json.result, "pass");
  assert.equal(r.json.weight_lb, Math.round((parts.json.weightLb as number) * 1e4) / 1e4);
  assert.deepEqual(ours.json.checks, JSON.parse(JSON.stringify(check.json.checks)));
  assert.deepEqual(ours.json.cut_list, JSON.parse(JSON.stringify(cut.json.cutList)));
  for (const headers of [{}, { authorization: "Bearer wrong" }]) {
    const no = await ask("POST", "/api/piece/shop", { body: JSON.stringify({ piece: "console", settings }), headers });
    assert.equal(no.status, 401);
    assert.deepEqual(Object.keys(no.json), ["ok", "refusal"]);
  }
});

test("the picture shows which console sides were picked: mesh is not drawn as solid steel", async () => {
  for (const finish of ["gold", "black", "clear"]) {
    const [mesh, steel] = await Promise.all(["mesh", "steel"].map((side_panels) => piece("console", { finish, side_panels })));
    assert.notEqual(mesh!.json.model, steel!.json.model, finish);
    const colour = Object.fromEntries((readGlbJson(model(mesh!)) as any).materials.map((m: any) => [m.name, m.pbrMetallicRoughness.baseColorFactor]));
    assert.ok(colour.mesh && colour.steel, `${finish}: the picture has mesh and steel apart`);
    assert.notDeepEqual(colour.mesh, colour.steel, finish);
    assert.ok(!("mesh" in Object.fromEntries((readGlbJson(model(steel!)) as any).materials.map((m: any) => [m.name, 1]))), "solid sides have none");
  }
});

test("every way of picking builds, passes and weighs something, for every kind", async () => {
  for (const p of menu.pieces) for (const settings of combos(p)) {
    const r = await piece(p.piece, settings);
    assert.equal(r.status, 200, `${p.piece} ${JSON.stringify(settings)}: ${r.json.refusal}`);
    assert.ok(Number.isFinite(r.json.weight_lb) && r.json.weight_lb > 0);
  }
});

test("a console is refused in a customer's words with the nearest size, which then works", async () => {
  const cases: [object, Record<string, number>, RegExp][] = [
    [{ height: 3 }, { height: 10.125 }, /^Height: That is too low for its frame\. The nearest that works is 10-1\/8"\.$/],
    [{ depth: 100 }, { depth: 64.375 }, /deeper than we can make/],
    [{ width: 2 }, { width: 11 }, /too narrow/],
    [{ width: 1e300 }, { width: 294 }, /wider than we can make/],
    [{ depth: -1e300 }, { depth: 8 }, /too shallow/],
  ];
  for (const [s, want, why] of cases) {
    const settings = { finish: "gold", ...s }, r = await piece("console", settings);
    assert.equal(r.status, 422, `${JSON.stringify(s)}: ${r.text.slice(0, 200)}`);
    assert.deepEqual(Object.fromEntries(r.json.change.map((c: any) => [c.setting, c.nearest])), want);
    assert.match(r.json.refusal, why);
    assert.equal((await piece("console", { ...settings, ...want })).status, 200);
    assert.equal((await shop("console", settings)).json.refusal, r.json.refusal);
  }
  assert.equal((await piece("console", { finish: "gold", depth: 100, side_panels: "mesh" })).status, 200, "mesh sides take a deeper console");
});

test("random settings of every kind: a piece or a refusal whose values then work, never a fault", async () => {
  let seed = 5;
  const roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let refused = 0;
  for (const p of menu.pieces) for (let i = 0; i < 60; i++) {
    const settings: Record<string, unknown> = Object.fromEntries(picks(p).map((s: any) => [s.setting, s.choices[Math.floor(roll() * s.choices.length)].value]));
    for (const s of amounts(p)) if (roll() < 0.7) {
      const { least, most } = s.range ?? s.by_size[settings.size as string];
      // Mostly round about the range's low end and middle, where settings meet.
      const x = least - 6 + roll() * (roll() < 0.8 ? Math.min(100, most - least) : most - least + 40);
      settings[s.setting] = s.unit === "count" ? Math.round(x) : Math.round(x * 16) / 16;
    }
    const r = await piece(p.piece, settings), what = `${p.piece} ${JSON.stringify(settings)}: ${r.text.slice(0, 200)}`;
    assert.ok(r.status === 200 || r.status === 422, what);
    if (r.status === 200) continue;
    refused++;
    assert.ok(r.json.change.length, what);
    const again = await piece(p.piece, { ...settings, ...Object.fromEntries(r.json.change.map((c: any) => [c.setting, c.nearest])) });
    assert.equal(again.status, 200, `${what} then ${again.text.slice(0, 200)}`);
  }
  assert.ok(refused > 20, `${refused} refused`);
});

test("the size read back from the model is the size in words, and it stands on its own origin: every kind, at the ends of its ranges", async () => {
  let looked = 0;
  for (const p of menu.pieces) for (const { settings, of } of ranged(p)) {
    const ends = amounts(p).flatMap((s: any) => [{ [s.setting]: of(s).least }, { [s.setting]: of(s).most }]);
    for (const end of [{}, ...ends]) {
      const r = await piece(p.piece, { ...settings, ...end }), what = `${p.piece} ${JSON.stringify({ ...settings, ...end })}`;
      assert.equal(r.status, 200, `${what}: ${r.json.refusal}`);
      const { min, max } = glbBounds(model(r)), size = [r.json.width, r.json.length, r.json.height];
      const back = [0, 1, 2].map((k) => Math.round((max[k]! - min[k]!) * 1e4) / 1e4);
      assert.equal(r.json.size_text, `${fraction(back[0]!)}" wide, ${fraction(back[1]!)}" ${p.piece === "console" || p.piece === "bench" ? "deep" : "long"}, ${fraction(back[2]!)}" tall`, what);
      // A file holds metres in single precision: within a thousandth of an inch on the longest.
      size.forEach((v, k) => assert.ok(Math.abs(max[k]! - min[k]! - v) < 1e-3, `${what}: ${v} on axis ${k} reads ${max[k]! - min[k]!}`));
      for (const [k, at] of [[0, -size[0] / 2], [1, -size[1] / 2], [2, 0]] as const) assert.ok(Math.abs(min[k]! - at) < 1e-3, `${what}: axis ${k} starts at ${min[k]}, not ${at}`);
      assert.equal((readGlbJson(model(r)) as any).extras.units, "metres in the file; the model is in inches", what);
      looked++;
    }
  }
  assert.ok(looked > 50, String(looked));
});

test("at /api/beds' own address a bed's model stays where it was; at /api/piece it is the same model, moved", async () => {
  const settings = { size: "king", finish: "black" };
  for (const bed of ["picket", "platform"]) {
    const old = await ask("POST", "/api/bed", { body: JSON.stringify({ bed, settings }) }), now = await piece(bed, settings);
    const [a, b] = [glbBounds(model(old)), glbBounds(model(now))];
    assert.ok(Math.abs(a.min[0]!) < 1e-3, "a corner, as the bed website has it");
    [0, 1, 2].forEach((k) => assert.ok(Math.abs(a.max[k]! - a.min[k]! - (b.max[k]! - b.min[k]!)) < 1e-3));
    const { bed: _a, model: _b, ...said } = old.json, { piece: _c, model: _d, template: _e, template_version: _f, design_fingerprint: _g, ...same } = now.json;
    assert.deepEqual(same, said);
  }
});

test("every answer at the new address names the template, its version and the design it came from", async () => {
  const seen = new Set<string>();
  for (const p of menu.pieces) for (const { settings } of ranged(p)) {
    const r = (await piece(p.piece, settings)).json, ours = (await shop(p.piece, settings)).json;
    const want = createHash("sha256").update(JSON.stringify(ours.design)).digest("hex");
    for (const a of [r, ours]) assert.deepEqual([a.template, a.template_version, a.design_fingerprint], [p.piece, p.piece === "bench" ? 3 : 1, want]);
    seen.add(want);
    if (p.piece === "picket" || p.piece === "platform") {
      const old = (await ask("POST", "/api/bed/shop", { body: JSON.stringify({ bed: p.piece, settings }), headers: { authorization: `Bearer ${KEY}` } })).json;
      assert.deepEqual(old.design, ours.design, "the same design at either address");
      assert.deepEqual(Object.keys(old), ["ok", "design", "cut_list", "checks"]);
    }
  }
  assert.equal(seen.size, menu.pieces.reduce((n: number, p: any) => n + ranged(p).length, 0), "another design, another fingerprint");
});

test("no customer's answer of any kind holds a cost, rate, margin, cut list, part name, stock size or file path", async () => {
  assert.deepEqual(menu.pieces.map((p: any) => p.piece), ALL.map((k) => k.name), "every kind on the list is walked");
  for (const k of ALL) {
    const its = [k.label, k.about, k.noun, k.long, k.covers, ...k.picks.map((s) => s.label), ...k.amounts.flatMap((s) => [s.label, s.low, s.high])];
    assert.ok(its.every((w) => typeof w === "string" && w.trim()), `${k.name} is missing some of its words`);
  }
  for (const t of ["Fixture reference /srv/fixtures/bundle.dxf", "See bundle.dxf.", "Kept in /srv/fixtures", "from ./notes/a", "see ~/drawings", "parts/leg.step"]) assert.throws(() => noShop("a planted line", t), t);
  for (const t of ["model/gltf-binary, base64", "A 1/16 step, e.g. 60-1/8. Black, matte.", "Width: 60.125 in / 24 in"]) noShop("an honest line", t);
  const words = new Set<string>();
  const clean = (what: string, r: Reply) => {
    const { model: m, template, template_version, design_fingerprint, ...said } = r.json;
    // These three are the answer's own names for what it came from, and hold only a kind's name, a number and a hash.
    if (template !== undefined) assert.match(`${template} ${template_version} ${design_fingerprint}`, /^(picket|platform|console|bench) \d+ [0-9a-f]{64}$/, what);
    const texts = [JSON.stringify(said), ...(m ? [JSON.stringify(readGlbJson(model(r)))] : [])];
    for (const t of texts) { noShop(what, t.replaceAll('\\"', " in")); for (const w of words) assert.ok(!t.includes(w), `${what} holds the part or stock words "${w}"`); }
  };
  for (const p of menu.pieces) for (const { settings } of ranged(p)) {
    const { design } = (await shop(p.piece, settings)).json as { design: Design };
    for (const part of buildDesign(design).parts) for (const w of [part.name, part.role, part.stock, part.where]) if (w.length > 5) words.add(w);
  }
  words.delete("spine"); // the list of words has it, whole
  for (const s of STOCK.keys()) words.add(s);
  assert.ok(words.size > 100);
  clean("the menu", await ask("GET", "/api/pieces"));
  for (const p of menu.pieces) {
    for (const settings of combos(p).filter((_c, i) => i % 3 === 0)) clean(`${p.piece} ${JSON.stringify(settings)}`, await piece(p.piece, settings));
    for (const { settings } of ranged(p)) {
      for (const s of amounts(p)) for (const v of [-5, 0, 1e6, "wide", null, 1.5e300]) clean(`${p.piece} ${s.setting} ${v}`, await piece(p.piece, { ...settings, [s.setting]: v }));
    }
    for (const bad of [{}, { finish: 4 }, { nothing: 1 }]) clean(`${p.piece} ${JSON.stringify(bad)}`, await piece(p.piece, bad));
  }
  clean("no such kind", await piece("cabinet", {}));
});

test("the new addresses keep every promise: this computer only, size and time limits, the key, plain refusals", async () => {
  const good = JSON.stringify({ piece: "console", settings: { finish: "black" } });
  const auth = { authorization: `Bearer ${KEY}` };
  for (const [m, p] of [["GET", "/api/pieces"], ["POST", "/api/piece"], ["POST", "/api/piece/shop"]] as const) {
    for (const bad of [{ host: "evil.example" }, { origin: "https://evil.example" }]) {
      const r = await ask(m, p, { ...(m === "POST" ? { body: good } : {}), headers: { ...auth, ...bad } });
      assert.equal(r.status, 403, `${p} ${JSON.stringify(bad)}`);
    }
  }
  const cases: [string, Parameters<typeof ask>, number, RegExp][] = [
    ["not JSON", ["POST", "/api/piece", { body: "{piece:" }], 400, /not JSON/],
    ["no kind", ["POST", "/api/piece", { body: "{}" }], 400, /^Say which piece: picket or platform or console or bench\.$/],
    ["a bed's word", ["POST", "/api/piece", { body: JSON.stringify({ bed: "picket" }) }], 400, /which piece/],
    ["too big", ["POST", "/api/piece", { body: JSON.stringify({ piece: "console", pad: "x".repeat(100_000) }) }], 413, /too big to be a piece/],
    ["not as JSON", ["POST", "/api/piece", { body: good, headers: { "content-type": "text/plain" } }], 415, /Send the piece as JSON/],
    ["an engine word", ["POST", "/api/piece", { body: JSON.stringify({ piece: "console", settings: { finish: "black", bays: [] } }) }], 400, /^The console does not have one of those settings\.$/],
    ["the wrong way", ["GET", "/api/piece"], 405, /POST/],
    ["nowhere", ["GET", "/api/consoles"], 404, /nothing/],
  ];
  for (const [what, args, status, words] of cases) {
    const r = await ask(...args);
    assert.equal(r.status, status, what);
    assert.match(r.json.refusal, words, what);
  }
  const quick = await start(0, { key: KEY, readMs: 200 });
  const failing = await start(0, { key: KEY, check: (parts, about) => [...runChecks(parts, about), { rule: "R99", name: "planted", state: "FAIL", measured: "x", expected: "y" }] });
  const bare = await start(0, { key: "" });
  try {
    const said = await new Promise<string>((ok, no) => {
      let text = "";
      const s = net.connect((quick.address() as AddressInfo).port, "127.0.0.1", () => { s.write("POST /api/piece HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{"); });
      const end = setTimeout(() => { s.destroy(); no(new Error("still open")); }, 5000);
      s.on("data", (c) => { text += c; }).on("error", () => {}).on("close", () => { clearTimeout(end); ok(text); });
    });
    assert.match(said, /^HTTP\/1.1 408 /);
    const r = await piece("console", { finish: "black" }, failing);
    assert.equal(r.status, 422);
    assert.deepEqual([r.json.refusal, r.json.change], ["We cannot offer this console: it does not pass our own checks.", []]);
    assert.doesNotMatch((await shop("console", { finish: "black" }, failing)).text, /R99|planted|design|cut_list/);
    assert.equal((await shop("console", { finish: "black" }, bare)).status, 401);
  } finally { quick.close(); failing.close(); bare.close(); }
});

test("an answer takes no longer than the engine's own work on the piece, the middle of nine", async () => {
  const middle = async (work: () => unknown) => {
    const took: number[] = [];
    for (let i = 0; i < 9; i++) { const t = performance.now(); await work(); took.push(performance.now() - t); }
    return took.sort((a, b) => a - b)[4]!;
  };
  for (const name of ["picket", "platform", "console"]) {
    const settings = first(offered(name)), { design } = (await shop(name, settings)).json as { design: Design };
    const engine = await middle(() => { const { parts } = buildDesign(design); runChecks(parts, intentOf(design)); bedPreview(parts, KINDS.find((k) => k.name === name)!.seen); });
    const answer = await middle(() => (name === "console" ? piece(name, settings) : ask("POST", "/api/bed", { body: JSON.stringify({ bed: name, settings }) })));
    assert.ok(answer < engine * 1.5 + 25, `${name}: ${answer.toFixed(0)} ms an answer, ${engine.toFixed(0)} ms the engine's work`);
    assert.ok(answer < 500, `${name}: ${answer.toFixed(0)} ms`);
  }
});

// ---- what the Tester found: none of these comes from an honest page

/** A request written by hand, for what a client library would tidy up before sending it. */
const raw = (text: string) => new Promise<string>((ok, no) => {
  let got = "";
  const s = net.connect((server.address() as AddressInfo).port, "127.0.0.1", () => s.write(text));
  // A line cut after the answer came is an answer all the same: the server does not wait for the rest of a huge header.
  s.setEncoding("utf8").on("data", (c: string) => { got += c; }).on("end", () => ok(got)).on("error", (e) => (got ? ok(got) : no(e)));
});
const SHOPS = [["/api/piece/shop", '{"piece":"console","settings":{"finish":"black"}}'], ["/api/bed/shop", '{"bed":"platform","settings":{"size":"queen","finish":"black"}}']] as const;

test("the shop's key sent twice is refused like a wrong one", async () => {
  for (const [at, body] of SHOPS) {
    const send = (keys: string[]) => raw(`POST ${at} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n${keys.map((k) => `Authorization: Bearer ${k}\r\n`).join("")}\r\n${body}`);
    const wrong = await send(["not the key"]);
    assert.match(wrong, /^HTTP\/1\.1 401 /);
    assert.match(await send([KEY]), /^HTTP\/1\.1 200 /, at);
    for (const keys of [[KEY, KEY], [KEY, "not the key"]]) assert.equal((await send(keys)).split("\r\n\r\n")[1], wrong.split("\r\n\r\n")[1], at);
  }
});

test("a name given twice is refused, wherever it is, and not built at the last one", async () => {
  const post = (at: string, body: string) => ask("POST", at, { body, headers: { authorization: `Bearer ${KEY}` } });
  const console_ = '"piece":"console","settings":{"finish":"black"', bed = '"bed":"platform","settings":{"size":"queen","finish":"black"';
  for (const [at, body, name] of [
    ["/api/piece", `{${console_},"width":48,"width":60}}`, "width"],
    ["/api/piece", `{${console_},"width":48,"wid\\u0074h" : 60}}`, "width"],
    ["/api/piece/shop", `{${console_}},"piece":"console"}`, "piece"],
    ["/api/piece", `{${console_}},"settings":{}}`, "settings"],
    ["/api/piece", `{${console_},"height":{"a":1,"a":2}}}`, "a"],
    ["/api/bed", `{${bed},"size":"king"}}`, "size"],
    ["/api/bed/shop", `{${bed},"size":"king"}}`, "size"],
  ] as const) {
    const r = await post(at, body);
    assert.equal(r.status, 400, `${at} ${body}: ${r.text.slice(0, 200)}`);
    assert.deepEqual(r.json, { ok: false, refusal: `"${name}" was given twice. Send each name once.` }, body);
  }
  // The same name in two different objects, or written inside a value, is not twice.
  assert.equal((await post("/api/piece", `{${console_},"width":48,"depth":18}}`)).status, 200);
  assert.match((await post("/api/piece", `{${console_},"width":"{\\"a\\":1,\\"a\\":2}"}}`)).json.refusal, /must be a number/);
});

test("a size is built as typed or refused, and the words never round it", async () => {
  for (const ask_ of [piece, shop]) {
    const r = await ask_("console", { finish: "black", width: 60.12345 });
    assert.equal(r.status, 400, r.text.slice(0, 200));
    assert.deepEqual(r.json, { ok: false, refusal: "Width: 60.12345 has too many decimal places. Use at most four, such as 60.1235.", setting: "width" });
  }
  const words = async (settings: object) => (await piece("console", { finish: "black", ...settings })).json.size_text;
  assert.equal(await words({ width: 60.12 }), '60.12" wide, 18" deep, 24" tall');
  assert.equal(await words({ width: 48.001, depth: 14.02, height: 16.04 }), '48.001" wide, 14.02" deep, 16.04" tall');
  assert.equal(await words({ width: 60.125 }), '60-1/8" wide, 18" deep, 24" tall');
  assert.deepEqual([12.015625, 0.03125, 24.000000000000004, 1 / 3].map(inWords), ["12-1/64", "1/32", "24", "0.3333"]);
});

test("the bed's rule for its rails touches no other kind, whatever that kind calls its parts", async () => {
  const { design } = (await shop("bench", {})).json as { design: Design };
  const { parts } = buildDesign(design);
  const renamed = parts.map((p) => ({ ...p, role: p.role.replace(/^leg\./, "side-rail.") }));
  assert.deepEqual(bedPreview(renamed, BENCH.seen, BENCH.noun), bedPreview(parts, BENCH.seen, BENCH.noun));
});

test("a field nobody asked for, nesting past any honest request and a header past the limit are each refused in words", async () => {
  const post = (at: string, body: string) => ask("POST", at, { body, headers: { authorization: `Bearer ${KEY}` } });
  const deep = "[".repeat(64) + "]".repeat(64);
  for (const [at, one, asked] of [
    ["/api/piece", "piece", '"piece":"console","settings":{"finish":"black"}'], ["/api/piece/shop", "piece", '"piece":"console","settings":{"finish":"black"}'],
    ["/api/bed", "bed", '"bed":"platform","settings":{"size":"queen","finish":"black"}'], ["/api/bed/shop", "bed", '"bed":"platform","settings":{"size":"queen","finish":"black"}'],
  ] as const) {
    assert.equal((await post(at, `{${asked}}`)).status, 200, at);
    for (const [body, refusal] of [
      [`{${asked},"extra":1}`, `Send only the ${one} and its settings.`],
      [`{${asked},"extra":${deep}}`, `That is nested too deep to be a ${one}.`],
    ]) {
      const r = await post(at, body!);
      assert.equal(r.status, 400, `${at} ${body!.slice(0, 120)}`);
      assert.deepEqual(r.json, { ok: false, refusal });
    }
  }
  for (const [text, status, refusal] of [
    [`GET /api/pieces HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer ${"a".repeat(20_000)}\r\n\r\n`, 431, "That request's headers are too long."],
    ["not a request\r\n\r\n", 400, "That is not a request we can read."],
  ] as const) {
    const [head, body] = (await raw(text)).split("\r\n\r\n");
    assert.match(head!, new RegExp(`^HTTP/1\\.1 ${status} [^]*Content-Type: application/json`));
    assert.deepEqual(JSON.parse(body!), { ok: false, refusal });
  }
});
