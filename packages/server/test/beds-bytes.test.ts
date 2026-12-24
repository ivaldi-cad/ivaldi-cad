// Step P7: what the bed website gets is frozen. Each group below is a fingerprint of every answer to it, byte for byte,
// saved from main before the endpoint learned other furniture. A change that moves one byte of a bed fails here. When a
// bed is meant to change, the failure prints the new fingerprints: put them here in the pull request that says why.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { bedPicket, bedPlatform } from "@gerarden-cad/core";
import { start } from "../src/beds.ts";

const SAVED: Record<string, string> = {
  menu: "3a32ad131a6b3b59",
  picket: "f1fd03159b56883c",
  platform: "3c8cc7cd73fe0473",
  "picket, shop": "e59c9d49be46ad06",
  "platform, shop": "2a68aea0a935bf41",
  "picket, random": "d82ec5b9226600e4",
  "platform, random": "1b680c3d9c968ad5",
  "picket, random, shop": "c8f95efc1500ce4b",
  "platform, random, shop": "6eb7488e48bfca72",
  "bad asks": "6cef78939ed3fcb1",
};

const KEY = "a key for this test only";
let server: http.Server;
before(async () => { server = await start(0, { key: KEY }); });
after(() => { server.close(); });

const ask = (method: string, path: string, body?: string, headers: http.OutgoingHttpHeaders = {}) => new Promise<string>((ok, no) => {
  const port = (server.address() as AddressInfo).port;
  http.request({ host: "127.0.0.1", port, path, method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, agent: false }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (c: string) => { text += c; }).on("end", () => ok(`${r.statusCode} ${r.headers["content-type"]} ${r.headers["cache-control"]} ${text}\n`));
  }).on("error", no).end(body);
});
const bed = (o: object) => ask("POST", "/api/bed", JSON.stringify(o));
const shop = (o: object) => ask("POST", "/api/bed/shop", JSON.stringify(o), { authorization: `Bearer ${KEY}` });

const SIZES = ["queen", "king", "cal-king"];
const FINISHES = ["gold", "black", "clear"];
const PATTERNS = ["chevron", "diagonal"];
const WOODS = ["walnut", "ebony-oak", "jacobean-oak", "white-oak", "red-oak", "maple"];
const PLAIN = SIZES.flatMap((size) => FINISHES.map((finish) => ({ bed: "picket", settings: { size, finish } })));
const PANELLED = SIZES.flatMap((size) => FINISHES.flatMap((finish) => PATTERNS.flatMap((pattern) => WOODS.map((wood) => ({ bed: "platform", settings: { size, finish, pattern, wood } })))));

/** The same numbers on every run (mulberry32). */
function dice(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Settings from well inside to far outside what the bed takes, so many are refused. */
function random(name: "picket" | "platform", n: number, seed: number): object[] {
  const roll = dice(seed);
  const one = <T>(list: T[]) => list[Math.floor(roll() * list.length)]!;
  const size = (least: number, most: number) => {
    const x = least + roll() * (most - least);
    return roll() < 0.1 ? Math.round(x * 1000) / 1000 : Math.round(x * 16) / 16;
  };
  return Array.from({ length: n }, () => {
    const s: Record<string, unknown> = { size: one([...SIZES, ...SIZES, ...SIZES, "twin"]), finish: one(FINISHES) };
    const maybe = (k: string, v: () => unknown, often = 0.4) => { if (roll() < often) s[k] = v(); };
    maybe("headboard_height", () => (roll() < 0.1 ? one([-5, 0, 400, 1e300]) : size(10, 90)));
    maybe("footboard_height", () => size(8, 50));
    maybe("space_under_bed", () => size(-1, 24));
    maybe("slats", () => Math.floor(roll() * 45) - 2);
    if (name === "picket") maybe("bars", () => Math.floor(roll() * 90) - 2);
    else {
      maybe("panel_start", () => size(0, 40));
      maybe("pattern", () => one(PATTERNS));
      maybe("wood", () => one(WOODS));
    }
    return { bed: name, settings: s };
  });
}

const GOOD = { bed: "picket", settings: { size: "king", finish: "black" } };
const GROUPS: Record<string, () => Promise<string>[]> = {
  menu: () => [ask("GET", "/api/beds")],
  picket: () => PLAIN.map(bed),
  platform: () => PANELLED.map(bed),
  "picket, shop": () => PLAIN.map(shop),
  "platform, shop": () => PANELLED.filter((_o, i) => i % 5 === 0).map(shop),
  "picket, random": () => random("picket", 200, 7).map(bed),
  "platform, random": () => random("platform", 200, 11).map(bed),
  "picket, random, shop": () => random("picket", 200, 7).filter((_o, i) => i % 4 === 0).map(shop),
  "platform, random, shop": () => random("platform", 200, 11).filter((_o, i) => i % 4 === 0).map(shop),
  "bad asks": () => [
    ...[{}, [], null, { bed: "bunk" }, { bed: "console" }, { bed: "constructor" }, { ...GOOD, settings: [] }, { ...GOOD, settings: { colour: "red" } }, { bed: "platform", settings: { width: 60 } },
      { bed: "picket", settings: { size: "king" } }, { bed: "picket", settings: { size: "toString", finish: "black" } }, { ...GOOD, settings: { ...GOOD.settings, bars: 7.5 } },
      { ...GOOD, settings: { ...GOOD.settings, headboard_height: "44" } }, { ...GOOD, pad: "x".repeat(100_000) }].flatMap((o) => [ask("POST", "/api/bed", JSON.stringify(o)), shop(o as object)]),
    ask("POST", "/api/bed", "{size:"), ask("POST", "/api/bed", JSON.stringify(GOOD), { "content-type": "text/plain" }), ask("POST", "/api/bed/shop", JSON.stringify(GOOD)),
    ask("GET", "/api/bed"), ask("DELETE", "/api/beds"), ask("GET", "/"), ask("GET", "/api/beds", undefined, { host: "evil.example" }),
  ],
};

test("both beds offer what these groups ask for, so a new choice cannot slip past them", async () => {
  const menu = JSON.parse((await ask("GET", "/api/beds")).replace(/^.*? no-store /, ""));
  const of = (b: string, s: string) => menu.beds.find((x: any) => x.bed === b).settings.find((x: any) => x.setting === s).choices.map((c: any) => c.value);
  assert.deepEqual([of("picket", "size"), of("picket", "finish"), of("platform", "pattern"), of("platform", "wood")], [SIZES, FINISHES, PATTERNS, WOODS]);
  assert.equal(Object.keys(bedPicket.SIZES).length, SIZES.length);
  assert.equal(bedPlatform.PANEL_WOODS.length, WOODS.length);
});

test("every bed answer is the same bytes as before", async () => {
  const now: Record<string, string> = {};
  let refused = 0;
  for (const [name, asks] of Object.entries(GROUPS)) {
    const hash = createHash("sha256");
    // Eight at a time: enough to be quick, few enough that none waits past the server's limits.
    const list = asks();
    for (const text of await Promise.all(list)) { hash.update(text); if (name.includes("random") && text.startsWith("422 ")) refused++; }
    now[name] = hash.digest("hex").slice(0, 16);
  }
  assert.ok(refused > 100, `${refused} of the random asks were refused`);
  assert.deepEqual(now, SAVED);
});
