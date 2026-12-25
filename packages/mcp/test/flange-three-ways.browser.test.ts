// Step 3.1a, the proof: a flange turned over by command, through the connector and on screen is the same saved step, flat and
// weight. The screen of today can only draw a flange and turn it over (Reverse); picking an edge and bending it there is step 3.1.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-flange-three-ways-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
const { buildApp } = await import("../../app/build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const WHO = { by: "Claude test", why: "the same flange three ways" }, ARGS = ["--by", WHO.by, "--why", WHO.why];
/** A tray with a lip bent up, by command, as each way starts from it. */
async function tray(item: string): Promise<{ file: string; design: Design }> {
  let last = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Three ways", "--item", item, ...ARGS]);
  for (const [command, ...rest] of [["plate", "add", "Base", "stock=sheet 11ga", "plane=top", "at=0,0,3", "w=12", "h=6"], ["flange", "add", "Lip", "plate=Base", "edge=bottom", "height=1-1/2", "angle=60"]]) {
    last = await run([command!, last.json.file as string, ...rest, ...ARGS]);
    assert.equal(last.json.ok, true, last.text);
  }
  return { file: last.json.file as string, design: last.json.design as Design };
}

async function byCommand(): Promise<Design> {
  const r = await run(["flange", (await tray("By command")).file, "change", "Lip", "way=down", ...ARGS]);
  assert.equal(r.json.ok, true, r.text);
  return r.json.design as Design;
}

async function byConnector(): Promise<Design> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ internal: false }).connect(a);
  const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
  await client.connect(b);
  const r = (await client.callTool({ name: "ivaldi_flange", arguments: { design: (await tray("By connector")).file, action: "change", name: "Lip", params: { way: "down" }, ...WHO } })) as unknown as { content: { text: string }[]; structuredContent: { ok: boolean; design: Design } };
  assert.equal(r.structuredContent.ok, true, r.content[0]!.text);
  await client.close();
  return r.structuredContent.design;
}

async function onScreen(): Promise<Design> {
  const errors: string[] = [], { design } = await tray("On screen");
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  const label = await p.locator('select[aria-label="Design"] option', { hasText: `${design.item} ${design.version}` }).textContent();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: label! });
  await p.locator('.timeline [data-step="Lip"][data-state="built"]').filter({ hasText: "up 60" }).waitFor();
  await p.getByRole("button", { name: "Reverse Lip", exact: true }).press("Enter");
  await p.locator('.timeline [data-step="Lip"][data-state="built"]').filter({ hasText: "down 60" }).waitFor();
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await p.getByLabel("Your name").fill(WHO.by);
  await p.getByLabel("Why").fill(WHO.why);
  const [response] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/save")), p.getByRole("button", { name: /^Save as/ }).click()]);
  const answer = await response.json() as { ok: boolean; refusal?: string; saved: string };
  assert.ok(answer.ok, answer.refusal);
  assert.deepEqual(errors, []);
  await p.close();
  return JSON.parse(fs.readFileSync(path.join(data, answer.saved), "utf8")) as Design;
}

/** The weight and the cut list of a design, as the commands give them. */
async function made(d: Design) {
  const file = path.join(data, `${d.item}.json`);
  fs.writeFileSync(file, JSON.stringify(d));
  const parts = await run(["parts", file]), cuts = await run(["cutlist", file]);
  assert.equal(parts.json.ok, true, parts.text);
  return { weightLb: parts.json.weightLb as number, cutList: cuts.json.cutList as { laser: { h: number }[] } };
}

test("a flange turned over by command, by connector and on screen: the same saved step, flat and weight", { timeout: 300000 }, async () => {
  const command = await byCommand(), connector = await byConnector(), screen = await onScreen();
  assert.equal(JSON.stringify(command.drawn![1]), '{"kind":"flange","name":"Lip","plate":"Base","edge":"bottom","height":1.5,"angle":60,"way":"down"}');
  assert.equal(JSON.stringify(connector.drawn), JSON.stringify(command.drawn), "the connector's steps");
  assert.equal(JSON.stringify(screen.drawn), JSON.stringify(command.drawn), "the screen's steps");
  // By hand: the setback is 2t tan(30), the steel round the bend 60 degrees of 1.4t.
  const one = await made(command), t = 0.1196, h = 7.5 - 4 * t * Math.tan(Math.PI / 6) + Math.PI / 3 * 1.4 * t;
  assert.ok(Math.abs(one.cutList.laser[0]!.h - h) < 1e-6, String(one.cutList.laser[0]!.h));
  assert.ok(Math.abs(one.weightLb - 12 * h * t * 0.2836) < 1e-4, String(one.weightLb));
  assert.deepEqual(await made(connector), one);
  assert.deepEqual(await made(screen), one);
});
