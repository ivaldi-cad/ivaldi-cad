// Step 2.10, the proof: the same plate (holes, a slot, a notch) and the same mitred frame made by command, through the
// connector and on screen give the same design steps, the same weight and the same cut list. In a real browser, with no
// window, against a data folder of its own.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type Page } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-three-ways-"));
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

const WHO = { by: "Claude test", why: "the same piece three ways" }, ARGS = ["--by", WHO.by, "--why", WHO.why];
const PIECE = { customer: "Shop Stock", job: "Three ways" };

async function byCommand(): Promise<Design> {
  const ok = async (argv: string[]) => { const r = await run([...argv, ...ARGS]); assert.equal(r.json.ok, true, r.text); return r.json; };
  const v1 = await ok(["new", "blank@1", "--customer", PIECE.customer, "--job", PIECE.job, "--item", "By command"]);
  const v2 = await ok(["plate", v1.file as string, "add", "Top", "stock=plate 1/4", "at=0,0,0", "w=24", "h=18", "r=1/4",
    "--hole", "2,2,3/8", "--hole", "22,16,1/2", "--slot", "12,9,4,1/2", "--notch", "top,6,2,1"]);
  const v3 = await ok(["member", v2.file as string, "frame", "Side", "stock=tube 1x1 16ga", "at=24,0,0", "w=18", "h=30"]);
  return v3.design as Design;
}

async function byConnector(): Promise<Design> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ internal: false }).connect(a);
  const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
  await client.connect(b);
  const ok = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: { ...args, ...WHO } })) as unknown as { content: { text: string }[]; structuredContent: { ok: boolean; file: string; design: Design } };
    assert.equal(r.structuredContent.ok, true, r.content[0]!.text);
    return r.structuredContent;
  };
  const v1 = await ok("ivaldi_new", { template: "blank@1", params: {}, ...PIECE, item: "By connector" });
  const v2 = await ok("ivaldi_plate", {
    design: v1.file, action: "add", name: "Top", params: { stock: "plate 1/4", at: [0, 0, 0], w: 24, h: 18, r: "1/4" },
    holes: [{ x: 2, y: 2, d: "3/8" }, { x: 22, y: 16, d: 0.5 }], slots: [{ x: 12, y: 9, w: 4, h: 0.5 }], notches: [{ edge: "top", at: 6, w: 2, depth: 1 }],
  });
  const v3 = await ok("ivaldi_member", { design: v2.file, action: "frame", name: "Side", params: { stock: "tube 1x1 16ga", at: [24, 0, 0], w: 18, h: 30 } });
  await client.close();
  return v3.design;
}

const type = async (p: Page, label: string, text: string) => { const i = p.getByLabel(label, { exact: true }); await i.fill(text); await i.press("Enter"); };

async function onScreen(): Promise<Design> {
  const errors: string[] = [];
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill(PIECE.customer);
  await form.getByLabel("Job").fill(PIECE.job);
  await form.getByLabel("Item").fill("On screen");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  await type(p, "Name", "Top");
  await p.getByLabel("Material").selectOption("plate 1/4");
  await type(p, "Width", "24");
  await type(p, "Height", "18");
  await type(p, "Corner radius", "1/4");
  for (const axis of ["X", "Y", "Z"]) await type(p, `Corner ${axis}`, "0");
  for (const [n, x, y, d] of [["1", "2", "2", "3/8"], ["2", "22", "16", "1/2"]]) {
    await p.getByRole("button", { name: "Add a hole" }).click();
    await type(p, `Hole ${n} x`, x!);
    await type(p, `Hole ${n} y`, y!);
    await type(p, `Hole ${n} size`, d!);
  }
  await p.getByRole("button", { name: "Add a slot" }).click();
  for (const [box, v] of [["x", "12"], ["y", "9"], ["length", "4"], ["width", "1/2"]]) await type(p, `Slot 1 ${box}`, v!);
  await p.getByRole("button", { name: "Add a notch" }).click();
  for (const [box, v] of [["at", "6"], ["width", "2"], ["depth", "1"]]) await type(p, `Notch 1 ${box}`, v!);
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("1 parts"));

  await p.getByRole("tab", { name: /^Members/ }).click();
  await p.locator("[data-draw-frame]").click();
  const frame = p.getByRole("group", { name: "Frame from a rectangle" });
  await frame.getByLabel("Frame name").fill("Side");
  await type(p, "Frame width", "18");
  await type(p, "Frame height", "30");
  await type(p, "Frame corner X", "24");
  await type(p, "Frame corner Y", "0");
  await type(p, "Frame corner Z", "0");
  await frame.getByRole("button", { name: "Make the frame" }).click();
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("5 parts"));
  const panel = p.locator(".sketch.members");
  await panel.getByLabel("Your name").fill(WHO.by);
  await panel.getByLabel("Why").fill(WHO.why);
  await panel.getByRole("button", { name: "Save as v1" }).click();
  await panel.locator(".saved").waitFor();
  assert.deepEqual(errors, []);
  await p.close();
  const saved = (server_.designs() as { design: Design; saved?: string }[]).find((d) => d.saved && d.design.item === "On screen");
  assert.ok(saved, "saved from the screen");
  return saved.design;
}

/** The weight and the cut list of a design, as the commands give them. */
async function made(d: Design) {
  const file = path.join(data, `${d.item}.json`);
  fs.writeFileSync(file, JSON.stringify(d));
  const parts = await run(["parts", file]), cuts = await run(["cutlist", file]);
  assert.equal(parts.json.ok, true, parts.text);
  const { steel, laser } = cuts.json.cutList as { steel: unknown[]; laser: unknown[] };
  return { count: parts.json.count, weightLb: parts.json.weightLb, steel, laser };
}

test("a plate with holes and a mitred frame: by command, by connector and on screen, the same steps, weight and cut list", async () => {
  const command = await byCommand();
  const connector = await byConnector();
  const screen = await onScreen();
  assert.equal(command.drawn!.length, 5);
  assert.deepEqual(connector.drawn, command.drawn, "the connector's steps");
  assert.deepEqual(screen.drawn, command.drawn, "the screen's steps");
  const one = await made(command);
  assert.equal(one.count, 5);
  assert.ok((one.weightLb as number) > 0);
  assert.equal(one.steel.length, 2, "two lengths of mitred tube");
  assert.equal(one.laser.length, 1, "one laser plate");
  assert.deepEqual(await made(connector), one, "the connector's weight and cut list");
  assert.deepEqual(await made(screen), one, "the screen's weight and cut list");
});
