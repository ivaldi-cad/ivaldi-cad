// The local server and the app bundle: the app is served, every design it
// lists builds with every check passing (Client D's console too, R68 included since 5e), nothing outside the app folder is
// served, and the browser bundle holds only the app, core, geom, three and preact, and no source of Gerarden's rule set.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { start, designs } from "../src/server.ts";
import { buildApp } from "../../app/build.mjs";
import { buildModel } from "../../app/src/model.ts";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, shownName } from "@gerarden-cad/core";
import { failed } from "@gerarden-cad/geom";
import { showSide } from "../../render/src/framing.ts";

let server: http.Server;
let base = "";
let inputs: string[] = [];
let bytes = 0;
let workerBytes = 0;

before(async () => {
  ({ inputs, bytes, workerBytes } = await buildApp());
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test("the app page, script, styles and icon are served", async () => {
  for (const [p, type] of [["/", "text/html"], ["/app.js", "text/javascript"], ["/style.css", "text/css"], ["/favicon.svg", "image/svg[+]xml"]] as const) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get("content-type") ?? "", new RegExp(type));
  }
});

test("the server listens on this computer only", () => {
  assert.equal((server.address() as AddressInfo).address, "127.0.0.1");
});

test("nothing outside the app folder is served, and only GET is answered", async () => {
  for (const p of ["/../package.json", "/%2e%2e/package.json", "/..%2f..%2fpackage.json", "/nope.js"]) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + "/api/designs", { method: "POST" })).status, 405);
});

// What a design in the list may still fail, and why: nothing since chunk 5e wrote R68 (door and drawer travel).
// Client E's vanity wall: every check passes since its shelf ledgers came (Dave, 2026-12-10).
const STILL_OPEN: Record<string, string[]> = {};

test("the design list has Codey's king and queen, the platform king and queen and Client D's console, and each builds with every check passing (the console too, R68 included since 5e)", async () => {
  const list = await (await fetch(base + "/api/designs")).json() as { name: string; design: { template: string; params: unknown } }[];
  assert.deepEqual(list.map((d) => d.name), designs().map((d) => d.name));
  assert.deepEqual(list.map((d) => d.design.template), ["bed.picket@1", "bed.picket@1", "bed.platform@1", "bed.platform@1", "case.console@1", "table.conference@1", "case.console@1", "case.bar@1", "case.console@1", "case.console@1", "case.console@1", "table.leg@1", "table.leg@1", "table.leg@1"]);
  assert.deepEqual(list.slice(6).map((d) => d.name), ["Client E: Vanity Wall v2 (vanity and wall unit)", "Client C: Wet Bar 82x30x36 v8 (bar)", "Nightstand, 24 x 18 x 24 (house design)", "Low dresser, 60 x 18 x 30 (house design)", "Tall dresser, 36 x 18 x 55 (house design)",
    "Coffee table, 48 x 24 x 18 (house template)", "End table, 24 x 24 x 21-1/2 (house template)", "Sofa table, 120 x 16 x 35 (house template)"]);
  // The house nightstand, low dresser and tall dresser (pick 5; the tall dresser's drawers grown, Dave 10 Dec): the drawers of dressers-and-nightstands.md, sold under their own names.
  // The leg tables (11 Dec) are shown as their kind.
  assert.deepEqual(list.slice(6).map((d) => shownName(d.design.template, d.design.params as Record<string, unknown>)), ["Vanity", "Wine Fridge Bar", "Nightstand", "Dresser", "Dresser", "Coffee Table", "End Table", "Sofa Table"]);
  for (const d of list) {
    const m = buildModel(d.design);
    assert.equal(m.shown.length, m.parts.filter((p) => p.shape !== "item").length, d.name);
    assert.deepEqual(failed(m.checks).map((c) => `${c.rule} ${c.state}`), STILL_OPEN[d.name] ?? [], d.name);
  }
  // The console is Client D's own parameters, as the golden holds them.
  const clientD = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
  assert.deepEqual(list[4]!.design.params, clientD);
  assert.equal(buildModel(list[4]!.design).parts.length, caseGoods.build(clientD).parts.length);
  // Client C's bar is her own parameters, as core's rebuild of her v8 holds them.
  const { CLIENT_C } = await import("../../core/test/client-c-bar.ts");
  assert.deepEqual(list.find((d) => d.design.template === "case.bar@1")!.design.params, CLIENT_C);
});

test("the app looks at each design from the side the customer stands on, as the renders do: a bed from its foot, a console from its front", () => {
  for (const d of designs()) assert.equal(buildModel(d.design).side, showSide(d.design as { template: string }), d.name);
  assert.deepEqual(designs().map((d) => buildModel(d.design).side), ["back", "back", "back", "back", "front", "front", "front", "front", "front", "front", "front", "front", "front", "front"]);
});

test("the browser bundle holds only the app, core, geom, three and preact (no costs, no server code)", () => {
  // three and preact may sit in another tree's node_modules: a clean copy links them there (tools/clean-head.mjs).
  const bad = inputs.filter((f) => !/^packages\/(app|core|geom)\/src\/|(^|\/)node_modules\/(three|preact)\//.test(f.split(String.fromCharCode(92)).join("/")));
  assert.deepEqual(bad, []);
  // How big the page may be is tests/speed-limits.test.ts's (DECISIONS 13 Dec: what the shop waits for, compressed).
  assert.ok(bytes > 0, "no page code");
  // The worker that builds the piece off the page (UI step 5) is a file of its own: core and geom, no three or preact.
  assert.ok(workerBytes > 0, "no build worker");
});

test("no em dash in the browser bundle, in any spelling: minifying folds String.fromCharCode(0x2014) into one (RS2 merge)", () => {
  const dist = path.resolve(import.meta.dirname, "../../app/dist");
  const DASH = new RegExp([String.fromCharCode(0x2014), String.fromCharCode(92).repeat(2) + "u2014", "&" + "mdash;", "&#" + "8212;", "&#x" + "2014;"].join("|"), "i");
  for (const f of ["app.js", "worker.js"]) assert.ok(!DASH.test(fs.readFileSync(path.join(dist, f), "utf8")), `an em dash in ${f}`);
});

test("no source or note of Gerarden's set reaches the browser bundle (RS2; F-8)", () => {
  const BS = String.fromCharCode(92);
  const norm = (f: string) => f.split(BS).join("/");
  for (const f of ["packages/core/src/rules/gerarden.sources.json", "packages/core/src/rules/provenance.ts"]) assert.ok(!inputs.map(norm).includes(f), f);
  const dist = path.resolve(import.meta.dirname, "../../app/dist");
  const text = ["app.js", "worker.js"].map((f) => fs.readFileSync(path.join(dist, f), "utf8")).join("\n");
  // Every source (141), and every note over 10 characters (6), of numbers, machines.laser and machines.saw in
  // gerarden.sources.json, read from disk. A short note such as "estimate" could match by chance.
  type Src = Record<string, { source: string; note?: string }>;
  const sources = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../core/src/rules/gerarden.sources.json"), "utf8")) as { numbers: Src; machines: { laser: Src; saw: Src } };
  const strings = [sources.numbers, sources.machines.laser, sources.machines.saw].flatMap((s) => Object.values(s))
    .flatMap((e) => (e.note !== undefined && e.note.length > 10 ? [e.source, e.note] : [e.source]));
  // 141 sources, one per number; 6 notes over 10 characters (PINE, RED_OAK and MAPLE_DENSITY, CASTER_H, CORD_HOLE_UP, CABLE_SLOT_R).
  assert.equal(strings.length, 141 + 6);
  // Printable ASCII only, so the three forms below are every way esbuild can write them (it escapes other text with a backslash and u).
  for (const s of strings) assert.match(s, /^[\x20-\x7e]*$/, `a source or note with text esbuild would escape: ${s.slice(0, 60)}`);
  // A string as esbuild may write it: as it is, escaped for double quotes, or with its backslashes doubled in single
  // quotes or backticks (PAIR_FLANGE_W's source, with both a quote and a backslash, is written that way).
  const forms = (s: string) => [s, JSON.stringify(s).slice(1, -1), s.split(BS).join(BS + BS)];
  const found = strings.filter((s) => forms(s).some((f) => text.includes(f)));
  assert.deepEqual(found, []);
});
