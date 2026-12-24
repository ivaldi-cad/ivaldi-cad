// P2 of the bed pilot: the local endpoint a website's own server asks for a bed. The answers a customer may see hold
// nothing of the shop's, a refusal names a value that really works, and a bed is the same bed the commands give.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { bedPicket, bedPlatform, buildDesign, STOCK, worldBox, type Part } from "@gerarden-cad/core";
import { isSolid, runChecks } from "@gerarden-cad/geom";
import { glbBounds, readGlbJson } from "@gerarden-cad/render";
import { run } from "@gerarden-cad/cli";
import { start } from "../src/beds.ts";
import { bedPreview, shows } from "../src/bed-preview.ts";

const KEY = "a key for this test only";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-beds-"));
let server: http.Server;
let port = 0;
before(async () => { server = await start(0, { key: KEY }); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

interface Reply { status: number; text: string; json: any }
const ask = (method: string, p: string, o: { body?: string; headers?: http.OutgoingHttpHeaders; port?: number } = {}) => new Promise<Reply>((ok, no) => {
  const headers = { ...(o.body === undefined ? {} : { "content-type": "application/json" }), ...o.headers };
  http.request({ host: "127.0.0.1", port: o.port ?? port, path: p, method, headers, agent: false }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (c: string) => { text += c; }).on("end", () => ok({ status: r.statusCode!, text, json: /json/.test(String(r.headers["content-type"])) ? JSON.parse(text) : undefined }));
  }).on("error", no).end(o.body);
});
const bed = (name: string, settings: object) => ask("POST", "/api/bed", { body: JSON.stringify({ bed: name, settings }) });
const shop = (name: string, settings: object, key: string | undefined = KEY, at = port) =>
  ask("POST", "/api/bed/shop", { body: JSON.stringify({ bed: name, settings }), port: at, headers: key === undefined ? {} : { authorization: `Bearer ${key}` } });
const model = (r: Reply) => new Uint8Array(Buffer.from(r.json.model, "base64"));

const BEDS = ["picket", "platform"];
const SIZES = ["queen", "king", "cal-king"] as const;
const ALL = BEDS.flatMap((b) => SIZES.map((size) => [b, size] as const));
const TEMPLATE: Record<string, string> = { picket: bedPicket.ID, platform: bedPlatform.ID };
const partsOf = (b: string, params: object): Part[] => buildDesign({ schema: "gerarden-cad/design@1", customer: "a", job: "b", item: "c", version: "v1", qty: 1, template: TEMPLATE[b], params, overrides: [] }).parts;

test("it listens on 127.0.0.1 and on no other address of this computer", async () => {
  assert.equal((server.address() as AddressInfo).address, "127.0.0.1");
  const reach = (host: string) => new Promise<boolean>((ok) => {
    const s = net.connect({ host, port, timeout: 2000 });
    s.on("connect", () => { s.destroy(); ok(true); }).on("error", () => ok(false)).on("timeout", () => { s.destroy(); ok(false); });
  });
  assert.equal(await reach("127.0.0.1"), true);
  const others = Object.values(os.networkInterfaces()).flatMap((l) => l ?? []).map((i) => (i.scopeid ? `${i.address}%${i.scopeid}` : i.address)).filter((a) => a !== "127.0.0.1" && !a.includes("%"));
  for (const a of ["127.0.0.2", ...others]) assert.equal(await reach(a), false, a);
});

test("a request whose Host or Origin is not this computer is refused, on every address", async () => {
  const good = JSON.stringify({ bed: "picket", settings: { size: "king", finish: "black" } });
  for (const [m, p] of [["GET", "/api/beds"], ["POST", "/api/bed"], ["POST", "/api/bed/shop"]] as const) {
    for (const bad of [{ host: "evil.example" }, { host: `evil.example:${port}` }, { host: "127.0.0.1.evil.example" }, { origin: "https://evil.example" }, { origin: "null" }, { origin: "http://localhost.evil.example" }]) {
      const r = await ask(m, p, { ...(m === "POST" ? { body: good } : {}), headers: { authorization: `Bearer ${KEY}`, ...bad } });
      assert.equal(r.status, 403, `${p} ${JSON.stringify(bad)}`);
      assert.deepEqual(Object.keys(r.json), ["ok", "refusal"]);
    }
  }
  assert.equal((await ask("GET", "/api/beds", { headers: { host: `localhost:${port}`, origin: "http://localhost:3000" } })).status, 200);
});

test("ask 1 offers every setting and choice the engine has, and each limit is the last value that passes", async () => {
  const { json } = await ask("GET", "/api/beds");
  assert.deepEqual(json.beds.map((b: any) => b.bed), BEDS);
  for (const b of json.beds) {
    const engine = b.bed === "picket" ? bedPicket : bedPlatform;
    assert.equal(b.settings.length, Object.keys(engine.defaults("king")).length + 1, "every engine setting, and the finish");
    const get = (n: string) => b.settings.find((s: any) => s.setting === n);
    assert.equal(get("finish").choices.length, bedPicket.FINISHES.length);
    assert.deepEqual(get("size").choices.map((c: any) => c.value), SIZES);
    if (b.bed === "platform") { assert.equal(get("wood").choices.length, bedPlatform.PANEL_WOODS.length); assert.equal(get("pattern").choices.length, bedPlatform.GRAINS.length); }
    for (const s of b.settings.filter((x: any) => x.by_size)) for (const size of SIZES) {
      const { least, most, default: d } = s.by_size[size];
      assert.ok(least < d && d < most, `${b.bed} ${s.setting} ${size}`);
      for (const [v, ok] of [[least, true], [most, true], [least - s.step, false], [most + s.step, false]] as const) {
        const r = await bed(b.bed, { size, finish: "black", [s.setting]: v });
        assert.equal(r.json.ok, ok, `${b.bed} ${size} ${s.setting} ${v}: ${r.json.refusal}`);
      }
    }
  }
});

test("both beds, all three sizes, and one with every setting changed: the commands give the same size, weight, checks and cut list", async () => {
  const changed: Record<string, object> = {
    picket: { size: "king", finish: "gold", headboard_height: 50.5, footboard_height: 24, space_under_bed: 10, bars: 12, slats: 14 },
    platform: { size: "queen", finish: "clear", headboard_height: 48, footboard_height: 24.25, space_under_bed: 7, panel_start: 18, slats: 14, pattern: "diagonal", wood: "white-oak" },
  };
  for (const [b, settings] of [...ALL.map(([n, size]) => [n, { size, finish: "black" }] as const), ...BEDS.map((n) => [n, changed[n]!] as const)]) {
    const r = await bed(b, settings), ours = await shop(b, settings);
    assert.equal(r.status, 200, r.text.slice(0, 200));
    assert.equal(ours.status, 200, ours.text.slice(0, 200));
    const file = path.join(dir, `${b}.json`);
    fs.writeFileSync(file, JSON.stringify(ours.json.design));
    const [parts, check, cut] = [await run(["parts", file]), await run(["check", file]), await run(["cutlist", file])];
    const o = parts.json.overall as { x: number; y: number; z: number };
    assert.deepEqual([r.json.width, r.json.length, r.json.height], [o.x, o.y, o.z]);
    assert.equal(r.json.weight_lb, Math.round((parts.json.weightLb as number) * 1e4) / 1e4);
    assert.equal(check.json.result, "pass");
    assert.deepEqual(ours.json.checks, JSON.parse(JSON.stringify(check.json.checks)));
    assert.deepEqual(ours.json.cut_list, JSON.parse(JSON.stringify(cut.json.cutList)));
    const g = glbBounds(model(r));
    [o.x, o.y, o.z].forEach((v, k) => assert.ok(Math.abs(g.max[k]! - g.min[k]! - v) < 1e-4, `the preview is ${v} on axis ${k}`));
  }
  assert.deepEqual((await shop("platform", changed.platform!)).json.design.params,
    { size: "queen", head_h: 48, foot_h: 24.25, rail_z: 7, head_mid_z: 18, slats: 14, grain: "diagonal", panel_wood: "white oak 3/4", finish: "raw-permalac" });
});

test("the preview is one outside skin: no part, joint, hole or hidden piece can be read from it", async () => {
  for (const [b, size] of ALL) {
    const parts = partsOf(b, { size, finish: "black-matte" }).filter(isSolid);
    const hidden = new Set(parts.filter((p: Part) => !shows(p)).map((p: Part) => p.role.replace(/\.(L|R|head|foot|top|bottom)\b/g, "")));
    assert.deepEqual([...hidden].sort(), (b === "picket" ? ["ledger", "side-plate", "spine-plate"] : ["footboard.strap", "headboard.strap", "ledger", "side-plate", "spine-plate"]));
    const bytes = model(await bed(b, { size, finish: "black" }));
    const j = readGlbJson(bytes) as any;
    assert.deepEqual(j.nodes.map((n: any) => n.name), b === "picket" ? ["slats", "steel", "bed"] : ["panels", "slats", "steel", "pattern", "bed"]);
    // Every corner of the steel, in inches: none may stand where a joint or a tube wall does.
    const dv = new DataView(bytes.buffer, bytes.byteOffset), bin = 20 + dv.getUint32(12, true) + 8;
    const i = j.nodes.findIndex((n: any) => n.name === "steel"), a = j.accessors[j.meshes[i].primitives[0].attributes.POSITION], from = bin + j.bufferViews[a.bufferView].byteOffset;
    const ys = new Set<number>(), xs = new Set<number>();
    for (let k = 0; k < a.count; k++) {
      xs.add(Math.round((dv.getFloat32(from + 12 * k, true) + j.nodes[i].translation[0]) / 0.0254 * 1e3) / 1e3);
      ys.add(Math.round(-(dv.getFloat32(from + 12 * k + 8, true) + j.nodes[i].translation[2]) / 0.0254 * 1e3) / 1e3);
    }
    const L = bedPicket.SIZES[size].L, W = bedPicket.SIZES[size].W;
    // The slats lie on the center rail, so its top shows between them: their edges are seen, not a joint.
    const slats = parts.filter((p) => p.shape === "board").flatMap((p) => worldBox(p).slice(2, 4));
    const allowed = b === "picket" ? [0, 0.5, 1.5, 2, L - 2, L - 1.5, L - 0.5, L] : [0, 1, 2, L - 2, L - 1, L];
    assert.deepEqual([...ys].filter((y) => ![...allowed, ...slats].some((v) => Math.abs(v - y) < 0.002)), [], `${b} ${size}: corners along the bed`);
    for (const wall of [0.0598, 0.125, W - 0.125]) assert.ok(![...xs].some((x) => Math.abs(x - wall) < 0.002), `${b} ${size}: nothing at ${wall} across`);
  }
});

type P3 = [number, number, number];
/** The triangles of each material of a preview, in inches, the model's way round: x across, y along, z up. */
function skin(bytes: Uint8Array): Record<string, P3[][]> {
  const j = readGlbJson(bytes) as any, dv = new DataView(bytes.buffer, bytes.byteOffset), bin = 20 + dv.getUint32(12, true) + 8;
  return Object.fromEntries(j.nodes.filter((n: any) => n.mesh !== undefined).map((n: any) => {
    const p = j.meshes[n.mesh].primitives[0], [at, order] = [p.attributes.POSITION, p.indices].map((i: number) => bin + j.bufferViews[j.accessors[i].bufferView].byteOffset) as [number, number];
    const corner = (i: number): P3 => {
      const k = dv.getUint32(order + 4 * i, true), [x, y, z] = [0, 1, 2].map((q) => (dv.getFloat32(at + 12 * k + 4 * q, true) + n.translation[q]) / 0.0254) as P3;
      return [x, -z, y];
    };
    return [n.name, Array.from({ length: j.accessors[p.indices].count / 3 }, (_, t) => [corner(3 * t), corner(3 * t + 1), corner(3 * t + 2)])];
  }));
}
const edges = (tris: P3[][]) => tris.flatMap((t) => t.map((a, i) => [a, t[(i + 1) % 3]!] as const));
const area = (tris: P3[][]) => tris.reduce((n, [a, b, c]) => {
  const [p, q] = [b!, c!].map((e) => e.map((x, k) => x - a![k]!)) as [P3, P3];
  return n + Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / 2;
}, 0);
/** The slanted lines between boards: a line inside one board is in two of its triangles, a seam in one. */
function seams(tris: P3[][]): { x: number; y: number; z: number; slant: number; dx: number; dz: number }[] {
  const all = edges(tris), key = (a: P3, b: P3) => `${a} ${b}`, seen = new Set(all.map(([a, b]) => key(a, b)));
  return all.filter(([a, b]) => Math.abs(a[0] - b[0]) > 1e-3 && Math.abs(a[2] - b[2]) > 1e-3 && !seen.has(key(b, a)))
    .map(([a, b]) => ({ x: (a[0] + b[0]) / 2, y: a[1], z: (a[2] + b[2]) / 2, slant: Math.sign((b[0] - a[0]) * (b[2] - a[2])), dx: Math.abs(a[0] - b[0]), dz: Math.abs(a[2] - b[2]) }));
}
const PATTERNS = ["chevron", "diagonal"] as const;
const platform = (size: string, grain: string, more: object = {}) => partsOf("platform", { size, finish: "black-matte", grain, ...more });
const panelsOf = (parts: Part[]) => parts.filter((p) => p.shape === "panel");
/** The same bed with its panels drawn plain, as the preview drew every panel before it had patterns. No bed has this grain. */
const plain = (parts: Part[]): Part[] => parts.map((p) => (p.shape === "panel" ? { ...p, grain: "vertical" } : p));

test("chevron and diagonal are one look today: boards at 45 degrees, one slant to a panel as its part says, and a pair makes one V", async () => {
  for (const size of SIZES) {
    const [a, b] = await Promise.all(PATTERNS.map((pattern) => bed("platform", { size, finish: "black", pattern })));
    assert.equal(a!.json.model, b!.json.model, `${size}: as the sign-off render draws them, and as in the design the shop approved`);
    const W = bedPicket.SIZES[size].W, made = platform(size, "chevron"), turned = made.map((p) => (p.shape === "panel" ? { ...p, mirrored: !p.mirrored } : p));
    assert.deepEqual(model(a!), bedPreview(made), "the endpoint sends this drawing");
    for (const [parts, v] of [[made, 1], [turned, -1]] as const) {
      const all = seams(skin(bedPreview(parts)).pattern ?? []);
      for (const p of panelsOf(parts)) {
        const [x0, x1, , , z0, z1] = worldBox(p), on = all.filter((s) => s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1);
        const near = (s: typeof on[number], x: number, y: number) => on.some((t) => t.slant === s.slant && Math.abs(t.x - x) < 1e-3 && Math.abs(t.z - s.z) < 1e-3 && Math.abs(t.y - y) < 1e-3);
        const faces = [Math.min(...on.map((s) => s.y)), Math.max(...on.map((s) => s.y))] as const;
        assert.ok(faces[1] - faces[0] > 0.1, `${p.role}: front and back`);
        for (const s of on) {
          assert.ok(Math.abs(s.dx - s.dz) < 1e-3, `${p.role}: ${s.dx} across is ${s.dz} up`);
          assert.equal(s.slant, p.mirrored ? 1 : -1, `${size} ${p.role} at ${s.x}: one slant, the part's own (R48, R20)`);
          // Up and away from the middle of the bed on both sides of it: one V, from the foot and from the head alike.
          assert.equal(s.slant, v * Math.sign(s.x - W / 2), `${size} ${p.role} at ${s.x}: a V, or upside down with the flags turned`);
          for (const y of faces) assert.ok(near(s, s.x, y), `${p.role}: the board runs through, front to back`);
          assert.ok(all.some((t) => t.slant === -s.slant && Math.abs(t.x + s.x - W) < 1e-3 && Math.abs(t.z - s.z) < 1e-3 && Math.abs(t.y - s.y) < 1e-3), `${size} ${p.role}: mirrored in the other panel`);
        }
      }
    }
  }
});

test("the pattern shows on every wood: its second tone is light or dark enough to see beside the first", () => {
  const light = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]! + 0.05;
  for (const panel_wood of bedPlatform.PANEL_WOODS) {
    const of = Object.fromEntries((readGlbJson(bedPreview(platform("king", "chevron", { panel_wood }))) as any).materials.map((m: any) => [m.name, light(m.pbrMetallicRoughness.baseColorFactor)]));
    const [a, b] = [of.panels, of.pattern].sort((x, y) => x - y);
    assert.ok(b / a > 1.25 && b / a < 2, `${panel_wood}: ${(b / a).toFixed(2)} to 1`);
  }
});

/** Every straight line through the bed goes in, out, in, out: nothing of the skin is missing, and nothing is there twice. */
function closed(what: string, tris: P3[][]): void {
  const STEP = 0.73, OFF = 0.2137; // no line on an edge
  for (const d of [0, 1, 2]) {
    const u = (d + 1) % 3, w = (d + 2) % 3, hits = new Map<string, [number, number][]>();
    const turn = (p: number[], q: number[], r: number[]) => (q[u]! - p[u]!) * (r[w]! - p[w]!) - (q[w]! - p[w]!) * (r[u]! - p[u]!);
    for (const [a, b, c] of tris as [P3, P3, P3][]) {
      const all = turn(a, b, c);
      if (Math.abs(all) < 1e-9) continue;
      const range = (k: number) => [Math.min(a[k]!, b[k]!, c[k]!), Math.max(a[k]!, b[k]!, c[k]!)].map((x) => (x - OFF) / STEP) as [number, number];
      const [u0, u1] = range(u), [w0, w1] = range(w);
      for (let i = Math.ceil(u0); i <= u1; i++) for (let j = Math.ceil(w0); j <= w1; j++) {
        const p = [0, 0, 0];
        p[u] = i * STEP + OFF; p[w] = j * STEP + OFF;
        const s = [turn(b, c, p), turn(c, a, p), turn(a, b, p)].map((x) => x / all) as P3;
        if (s.some((x) => x < 0)) continue;
        const key = `${i} ${j}`;
        if (!hits.has(key)) hits.set(key, []);
        hits.get(key)!.push([s[0] * a[d]! + s[1] * b[d]! + s[2] * c[d]!, Math.sign(all)]);
      }
    }
    assert.ok(hits.size > 300, `${what}: enough lines to tell`);
    for (const [k, h] of hits) assert.deepEqual(h.sort((a, b) => a[0] - b[0]).map((x) => x[1]), h.map((_, n) => (n % 2 ? 1 : -1)), `${what}: open at ${k}, axis ${d}`);
  }
}

test("the pattern is only a look: the skin is as closed as it was, and all but the panels is the same to the byte", () => {
  for (const size of SIZES) for (const grain of PATTERNS) {
    const parts = platform(size, grain), now = skin(bedPreview(parts)), before = skin(bedPreview(plain(parts)));
    assert.deepEqual(Object.keys(now), ["panels", "slats", "steel", "pattern"]);
    assert.deepEqual(Object.keys(before), ["panels", "slats", "steel"]);
    assert.deepEqual([now.slats, now.steel], [before.slats, before.steel]);
    closed(`${size} ${grain}`, Object.values(now).flat());
    assert.ok(Math.abs(area([...now.panels!, ...now.pattern!]) - area(before.panels!)) < 1e-2, "the boards cover the panel, no more and no less");
    assert.ok(Math.min(...Object.values(now).flat().map((t) => area([t]))) > 1e-2, "no sliver");
  }
});

test("the pattern gives no size of a shop part away: every size in the model that is one was there before", () => {
  type Num = [kind: "size" | "x" | "y" | "z", inches: number]; // a length, or a place across, along or up the bed
  const each = (list: Num[]) => [...new Map(list.filter(([, x]) => x > 0.01).map((e) => [`${e[0]} ${e[1].toFixed(4)}`, e])).values()];
  const places = (at: number[]) => (["x", "y", "z"] as const).map((k, i): Num => [k, at[i]!]), lengths = (list: number[]) => list.map((x): Num => ["size", x]);
  const inModel = (tris: P3[][]) => each(edges(tris).flatMap(([a, b]) => { const by = a.map((x, k) => Math.abs(x - b[k]!)); return [...lengths([...by, Math.hypot(...by)]), ...places(a)]; }));
  const has = (list: Num[], [kind, x]: Num) => list.some(([k, y]) => k === kind && Math.abs(x - y) < 0.002);
  for (const size of SIZES) for (const grain of PATTERNS) for (const more of [{}, { head_h: 60, foot_h: 30, rail_z: 9, head_mid_z: 14 }]) {
    const parts = platform(size, grain, more), now = skin(bedPreview(parts)), before = inModel(Object.values(skin(bedPreview(plain(parts)))).flat());
    // Every part, seen or hidden: its own sizes, its stock's (a panel's is one board as it is cut), and where it stands.
    const shopNumbers = each(parts.flatMap((p) => {
      const own = [p, STOCK.get(p.stock)!].flatMap((o) => ["w", "h", "t", "length"].map((k) => (o as unknown as Record<string, number>)[k] ?? 0));
      if (!isSolid(p)) return lengths(own);
      const b = worldBox(p), from = [b[0], b[2], b[4]], to = [b[1], b[3], b[5]];
      return [...lengths([...own, ...to.map((x, k) => x - from[k]!)]), ...places(from), ...places(to)];
    }));
    const across = seams(now.pattern!).map((s) => (s.z - s.slant * s.x) * Math.SQRT1_2), boards = across.flatMap((x) => across.map((y) => Math.abs(x - y)));
    const news = [...inModel([...now.panels!, ...now.pattern!]), ...each(lengths(boards.filter((x) => x < 6)))].filter((e) => !has(before, e));
    assert.ok(news.length > 30, "the seams are there to look at");
    assert.deepEqual(news.filter((e) => has(shopNumbers, e)), [], `${size} ${grain}`);
  }
});

test("a phone gets it as fast as before: a bed with a pattern is no heavier than the picket bed of its size", async () => {
  for (const size of SIZES) {
    const picket = bedPreview(partsOf("picket", { size, finish: "black-matte" })), count = (b: Uint8Array) => Object.values(skin(b)).flat().length;
    for (const grain of PATTERNS) {
      const b = bedPreview(platform(size, grain));
      assert.ok("pattern" in skin(b), `${size} ${grain}: it has one`);
      assert.ok(b.length <= picket.length && count(b) <= count(picket), `${size} ${grain}: ${b.length} bytes, ${count(b)} triangles; the picket bed ${picket.length}, ${count(picket)}`);
    }
  }
});

/** Everything of the shop's a customer must never see, as words. */
const SHOP = /\$|\b(costs?|rates?|margins?|prices?|cut ?lists?|stock|gauge|ga|R\d+[a-z]?|weld\w*|laser|saw|strap\w*|ledger\w*|plates?|spine|bolts?|tapped|miter|permalac|sticks?|template|param\w*|gerarden|codey|kyle|brandon|dave|tone|fusion|golden)\b|\d+x\d+|(?<!\d-)\b3\/4\b|(^|[\s"'(])\/(home|usr|tmp|opt)\b|[a-z]:\\|node_modules|\.(ts|json|mjs)\b|bed\.(picket|platform)|[a-z]+_[hz]\b/i;
function noShop(what: string, text: string): void {
  const hit = SHOP.exec(text);
  assert.equal(hit, null, `${what} holds "${hit?.[0]}": ${text.slice(Math.max(0, (hit?.index ?? 0) - 60), (hit?.index ?? 0) + 60)}`);
}

test("no answer of ask 1 or 2 holds a cost, rate, margin, cut list, part name, stock size or file path, for either bed", async () => {
  const words = new Set<string>();
  for (const [b, size] of ALL) for (const p of partsOf(b, { size, finish: "black-matte" })) for (const w of [p.name, p.role, p.stock, p.where]) if (w.length > 5) words.add(w);
  words.delete("spine"); // SHOP has it, as a whole word
  for (const s of STOCK.keys()) words.add(s);
  const clean = (what: string, r: Reply) => {
    const { model: m, ...said } = r.json;
    const texts = [JSON.stringify(said), ...(m ? [JSON.stringify(readGlbJson(model(r)))] : [])];
    for (const t of texts) { noShop(what, t.replaceAll('\\"', " in")); for (const w of words) assert.ok(!t.includes(w), `${what} holds the part or stock words "${w}"`); }
  };
  const menu = await ask("GET", "/api/beds");
  clean("ask 1", menu);
  for (const b of menu.json.beds) {
    for (const s of b.settings) for (const c of s.choices ?? []) clean(`${b.bed} ${s.setting} ${c.value}`, await bed(b.bed, { size: "king", finish: "black", [s.setting]: c.value }));
    for (const size of SIZES) {
      const r = await bed(b.bed, { size, finish: "black" });
      clean(`${b.bed} ${size}`, r);
      assert.deepEqual(Object.keys(r.json), ["ok", "bed", "size", "finish", "units", "width", "length", "height", "size_text", "weight_lb", "weight_covers", "model_type", "model"]);
      for (const s of b.settings.filter((x: any) => x.by_size)) for (const v of [-5, 0, 1e6, "wide", null, 1.5e300]) clean(`${b.bed} ${size} ${s.setting} ${v}`, await bed(b.bed, { size, finish: "black", [s.setting]: v }));
    }
    for (const bad of [{}, { size: "twin", finish: "black" }, { size: "king" }, { size: "king", finish: 4 }]) clean(JSON.stringify(bad), await bed(b.bed, bad));
  }
  assert.throws(() => noShop("planted", 'a "2x2 Leg"'), /planted/);
  assert.throws(() => noShop("planted", "our margin is high"), /planted/);
});

test("a refusal says which setting, why, and the nearest value, and that value builds and passes", async () => {
  const cases: [string, object, Record<string, number>, RegExp][] = [
    ["picket", { headboard_height: 10 }, { headboard_height: 16.0625 }, /no room for its bars/],
    ["picket", { headboard_height: 400 }, { headboard_height: 288 }, /taller than we can make/],
    ["picket", { headboard_height: 1e300 }, { headboard_height: 288 }, /taller than we can make/],
    ["picket", { headboard_height: 288.02 }, { headboard_height: 288 }, /taller than we can make/],
    ["picket", { space_under_bed: 0 }, { space_under_bed: 1.75 }, /too close to the floor/],
    ["picket", { space_under_bed: 25 }, { space_under_bed: 17.9375 }, /no room/],
    ["picket", { space_under_bed: 25, footboard_height: 22 }, { space_under_bed: 17.9375 }, /no room/],
    ["picket", { space_under_bed: 27, footboard_height: 24 }, { footboard_height: 31.0625 }, /no room/],
    ["picket", { bars: 200 }, { bars: 75 }, /do not fit/],
    ["picket", { bars: 0 }, { bars: 1 }, /at least/],
    ["picket", { slats: 1 }, { slats: 2 }, /at least/],
    ["platform", { panel_start: 40 }, { panel_start: 33.375 }, /no room/],
    ["platform", { panel_start: 2 }, { panel_start: 8 }, /above the side rails/],
    ["platform", { footboard_height: 12 }, { footboard_height: 16.625 }, /no room for its panel/],
    ["platform", { slats: 90 }, { slats: 26 }, /do not fit/],
    // Two that have nothing to do with each other: both are named, and work together.
    ["platform", { slats: 90, headboard_height: 5 }, { headboard_height: 26.625, slats: 26 }, /headboard.*slats/is],
  ];
  for (const [b, s, want, why] of cases) {
    const settings = { size: "king", finish: "black", ...s };
    const r = await bed(b, settings);
    assert.equal(r.status, 422, `${b} ${JSON.stringify(s)}`);
    assert.equal(r.json.ok, false);
    assert.deepEqual(Object.fromEntries(r.json.change.map((c: any) => [c.setting, c.nearest])), want, `${b} ${JSON.stringify(s)}`);
    assert.match(r.json.refusal, why);
    const again = await bed(b, { ...settings, ...want });
    assert.equal(again.json.ok, true, `${JSON.stringify(want)} works`);
    assert.equal((await shop(b, settings)).json.refusal, r.json.refusal, "our side hears the same refusal");
  }
});

test("a refusal names no change the bed does not need, judged with the other settings as they will be", async () => {
  const cases: [string, Record<string, number>, Record<string, number>][] = [
    // The headboard is fine at 25 with the panel starting at 12; it is too short only for the usual start of 16.
    ["platform", { headboard_height: 25, panel_start: 12, footboard_height: 12, slats: 90 }, { footboard_height: 16.625, slats: 26 }],
    // Two that clash with each other need one change, not two, beside the slats.
    ["platform", { headboard_height: 25, panel_start: 30, slats: 90 }, { headboard_height: 40.625, slats: 26 }],
    ["picket", { footboard_height: 12, space_under_bed: 27, slats: 90 }, { footboard_height: 31.0625, slats: 26 }],
    // Needed, and the least for the panel start asked for, not for the usual one.
    ["platform", { headboard_height: 20, panel_start: 12, slats: 90 }, { headboard_height: 22.625, slats: 26 }],
    // Only a narrow band of panel starts leaves these headboards as they are, one of them off the sixteenths.
    ["platform", { headboard_height: 18.25, space_under_bed: 4, slats: 0, panel_start: 0 }, { panel_start: 6, slats: 2 }],
    ["platform", { headboard_height: 18.26, space_under_bed: 4, slats: 0, panel_start: 0 }, { panel_start: 6, slats: 2 }],
    ["platform", { headboard_height: 5, panel_start: 3, footboard_height: 40, space_under_bed: 20, slats: 1 }, { headboard_height: 32.625, panel_start: 22, slats: 2 }],
  ];
  for (const [b, s, want] of cases) {
    const all = { size: "king", finish: "black", ...s };
    const t = performance.now(), r = await bed(b, all), ms = performance.now() - t;
    assert.equal(r.status, 422);
    assert.deepEqual(Object.fromEntries(r.json.change.map((c: any) => [c.setting, c.nearest])), want, JSON.stringify(s));
    assert.ok(ms < 250, `${JSON.stringify(s)} took ${ms.toFixed(0)} ms`);
    assert.equal((await bed(b, { ...all, ...want })).json.ok, true, "sending the suggestion back is accepted");
    for (const k of Object.keys(want)) assert.equal((await bed(b, { ...all, ...want, [k]: s[k] })).json.ok, false, `${k} has to change`);
  }
});

test("a request that never ends is answered and let go, too big or not", async () => {
  const quick = await start(0, { key: KEY, readMs: 200 });
  try {
    const at = (quick.address() as AddressInfo).port;
    for (const [what, chunk, status, p] of [["too big", "x".repeat(20_000), 413, "/api/bed"], ["slow", " ", 408, "/api/bed"], ["no key", " ", 401, "/api/bed/shop"]] as const) {
      const said = await new Promise<string>((ok, no) => {
        let text = "";
        const s = net.connect(at, "127.0.0.1", () => { s.write(`POST ${p} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 900000000\r\n\r\n`); more = setInterval(() => s.write(chunk), 20); });
        let more: NodeJS.Timeout | undefined;
        const end = setTimeout(() => { s.destroy(); no(new Error(`${what}: still open`)); }, 5000);
        s.on("data", (c) => { text += c; }).on("error", () => {}).on("close", () => { clearInterval(more); clearTimeout(end); ok(text); });
      });
      assert.match(said, new RegExp(`^HTTP/1.1 ${status} `), what);
    }
  } finally { quick.close(); }
});

test("a check that fails or is skipped is a refusal, never a pass, and a value is offered only when its bed passes", async () => {
  for (const state of ["FAIL", "SKIP"] as const) {
    const always = await start(0, { key: KEY, check: (parts, piece) => [...runChecks(parts, piece), { rule: "R99", name: "planted", state, measured: "x", expected: "y" }] });
    const tall = await start(0, { key: KEY, check: (parts, piece) => [...runChecks(parts, piece), { rule: "R99", name: "planted", state: parts.some((p) => isSolid(p) && worldBox(p)[5] > 60) ? state : "PASS", measured: "x", expected: "y" }] });
    try {
      const at = (s: http.Server, h: number, p = "/api/bed") => ask("POST", p, { port: (s.address() as AddressInfo).port, headers: { authorization: `Bearer ${KEY}` }, body: JSON.stringify({ bed: "picket", settings: { size: "king", finish: "black", headboard_height: h } }) });
      for (const p of ["/api/bed", "/api/bed/shop"]) {
        const none = await at(always, 44, p);
        assert.equal(none.status, 422);
        assert.deepEqual(none.json.change, []);
        assert.doesNotMatch(none.text, /R99|planted|design|cut_list|model/);
      }
      const some = await at(tall, 70);
      assert.equal(some.status, 422);
      assert.deepEqual(some.json.change.map((c: any) => [c.setting, c.nearest]), [["headboard_height", 60]]);
      assert.equal((await at(tall, 60)).json.ok, true);
      // Too tall to build at all, and what can be built fails the check: no value is offered that was not proved.
      const far = await at(tall, 400);
      assert.equal(far.status, 422);
      for (const c of far.json.change) assert.equal((await at(tall, c.nearest)).json.ok, true);
    } finally { always.close(); tall.close(); }
  }
});

test("ask 3 is refused without the key, with a wrong one, and always when no key is set", async () => {
  const s = { size: "king", finish: "black" };
  for (const k of ["", "wrong", `${KEY} `.repeat(2)]) assert.equal((await shop("picket", s, k)).status, 401, k);
  const r = await ask("POST", "/api/bed/shop", { body: JSON.stringify({ bed: "picket", settings: s }) });
  assert.equal(r.status, 401);
  assert.deepEqual(Object.keys(r.json), ["ok", "refusal"]);
  const bare = await start(0, { key: "" });
  try { for (const k of ["", "undefined", KEY]) assert.equal((await shop("picket", s, k, (bare.address() as AddressInfo).port)).status, 401); } finally { bare.close(); }
});

test("bad input gets a plain answer and the server goes on", async () => {
  const good = { bed: "picket", settings: { size: "king", finish: "black" } };
  const j = (o: unknown) => JSON.stringify(o);
  const cases: [string, string, number, RegExp][] = [
    ["not JSON", "{size:", 400, /not JSON/],
    ["nothing", "", 400, /not JSON/],
    ["a list", "[]", 400, /which bed/i],
    ["null", "null", 400, /which bed/i],
    ["too big", j({ ...good, pad: "x".repeat(100_000) }), 413, /too big/],
    ["unknown bed", j({ ...good, bed: "bunk" }), 400, /which bed/i],
    ["a bed by an object's own word", j({ ...good, bed: "constructor" }), 400, /which bed/i],
    ["settings are a list", j({ ...good, settings: [] }), 400, /settings/],
    ["unknown setting", j({ ...good, settings: { ...good.settings, colour: "red" } }), 400, /^The picket bed does not have one of those settings\.$/],
    ["an engine word is unknown", j({ ...good, settings: { ...good.settings, rail_z: 9 } }), 400, /does not have one of those/],
    ["proto", '{"bed":"picket","settings":{"size":"king","finish":"black","__proto__":{"a":1}}}', 400, /does not have one of those/],
    ["words for a number", j({ ...good, settings: { ...good.settings, headboard_height: "tall" } }), 400, /must be a number/],
    ["a number as words", j({ ...good, settings: { ...good.settings, headboard_height: "44" } }), 400, /must be a number/],
    ["a number too big to hold", '{"bed":"picket","settings":{"size":"king","finish":"black","headboard_height":1e999}}', 400, /must be a number/],
    ["half a bar", j({ ...good, settings: { ...good.settings, bars: 7.5 } }), 400, /whole number/],
    ["a size that is not one", j({ ...good, settings: { ...good.settings, size: "toString" } }), 400, /Queen, King, California king/],
    ["no finish", j({ ...good, settings: { size: "king" } }), 400, /finish/i],
  ];
  for (const [what, body, status, words] of cases) {
    const r = await ask("POST", "/api/bed", { body });
    assert.equal(r.status, status, what);
    assert.equal(r.json.ok, false, what);
    assert.match(r.json.refusal, words, what);
  }
  assert.equal((await ask("POST", "/api/bed", { body: j(good), headers: { "content-type": "text/plain" } })).status, 415);
  for (const [m, p, st] of [["GET", "/", 404], ["GET", "/api/bed", 405], ["GET", "/%zz", 404], ["GET", "//", 404], ["DELETE", "/api/beds", 405]] as const) assert.equal((await ask(m, p)).status, st, `${m} ${p}`);
  // A broken connection part way through a request.
  await new Promise<void>((ok) => { const s = net.connect(port, "127.0.0.1", () => { s.write(`POST /api/bed HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{"bed"`); setTimeout(() => { s.destroy(); ok(); }, 50); }); });
  assert.equal((await ask("POST", "/api/bed", { body: j(good) })).status, 200);
});

test("many requests at once each get their own bed", async () => {
  const asks = ALL.flatMap(([b, size]) => ["black", "gold"].flatMap((finish) => [40, 41, 42].map((headboard_height) => [b, { size, finish, headboard_height }] as const)));
  const together = await Promise.all(asks.map(([b, s]) => bed(b, s)));
  for (const [i, [b, s]] of asks.entries()) {
    const j = together[i]!.json;
    assert.deepEqual([j.bed, j.size, j.finish, j.width, j.height], [b, s.size, s.finish, bedPicket.SIZES[s.size].W, s.headboard_height]);
    if (i % 5 === 0) assert.equal(together[i]!.text, (await bed(b, s)).text, "the same answer as alone");
  }
});

test("a loaded endpoint answers ask 2 in under 0.25 s, a refusal too", async () => {
  for (const [b, s] of [...ALL.map(([n, size]) => [n, { size, finish: "black" }] as const), ["picket", { size: "king", finish: "black", bars: 75, slats: 26 }], ["platform", { size: "king", finish: "black", headboard_height: 5, slats: 90 }]] as const) {
    const t = performance.now();
    await bed(b, s);
    const ms = performance.now() - t;
    assert.ok(ms < 250, `${b} ${JSON.stringify(s)} took ${ms.toFixed(0)} ms`);
  }
});
