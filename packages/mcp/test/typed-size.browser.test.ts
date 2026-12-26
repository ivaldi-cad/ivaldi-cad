import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import { buildDesign, cutList, parseInches, type Design } from "@gerarden-cad/core";
import { laserPack } from "../../shop/src/laser.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "typed-size-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_PRECEDENTS = data;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(data, { recursive: true, force: true }));
const { run } = await import("@gerarden-cad/cli");
const { callTool } = await import("../src/index.ts");
const { start, designs } = await import("../../server/src/server.ts");
const { buildApp } = await import("../../app/build.mjs");
const who = ["--by", "Test", "--why", "Precision"];
const blank = async (item: string) => (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Precision", "--item", item, ...who])).json.file as string;

test("Part of E16: identical refusal, recovery, design, cut list and laser coordinates three ways", async t => {
  await buildApp();
  const server = await start(0);
  t.after(() => { server.close(); });
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto("http://127.0.0.1:" + (server.address() as AddressInfo).port);
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  for (const [key, value] of Object.entries({ Customer: "Shop Stock", Job: "Precision", Item: "Screen" })) await form.getByLabel(key).fill(value);
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  const type = async (label: string, text: string) => {
    const box = p.getByLabel(label, { exact: true });
    await box.fill(text);
    await box.press("Enter");
    return box.inputValue();
  };
  await type("Name", "Top");
  await p.getByLabel("Material").selectOption("plate 1/4");
  await type("Corner radius", "0");
  const cli = await blank("Command"), mcp = await blank("Connector");
  const at = ["12-1/8", "3/8", "4-1/2 + 1/16"], h = "10 / 3", stock = "plate 1/4";
  const command = (w: string) => run(["plate", cli, "add", "Top", "stock=" + stock, "at=" + at, "h=" + h, "w=" + w, ...who]);
  const connector = (w: string) => callTool("ivaldi_plate", { design: mcp, action: "add", name: "Top", params: { stock, at, h, w }, by: "Test", why: "Precision" });
  const snapshot = () => fs.readdirSync(data, { recursive: true, withFileTypes: true }).filter(e => e.isFile())
    .map(e => path.join(e.parentPath, e.name)).sort().map(f => [f, fs.readFileSync(f, "utf8")]);
  const before = snapshot();
  const bad = "12.12345";
  const refused = await command(bad), denied = await connector(bad);
  assert.equal(refused.exit, 2);
  assert.equal(denied.isError, true);
  assert.equal(denied.structuredContent?.refusal, refused.text);
  assert.equal(await type("Width", bad), bad);
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  assert.equal(await p.locator(".sketch .refusal").first().textContent(), refused.text);
  assert.deepEqual(snapshot(), before);

  const w = "12.1235";
  for (const [key, value] of Object.entries({ Width: w, Height: h, "Corner X": at[0]!, "Corner Y": at[1]!, "Corner Z": at[2]! })) {
    assert.equal(parseInches(await type(key, value)), ({ [w]: 12.1235, [h]: 3.3333, "12-1/8": 12.125, "3/8": 0.375, "4-1/2 + 1/16": 4.5625 })[value]);
  }
  await p.getByRole("button", { name: "Make it a part" }).click();
  const panel = p.locator(".sketch").filter({ has: p.getByLabel("Your name") }).first();
  await panel.getByLabel("Your name").fill("Test");
  await panel.getByLabel("Why").fill("Precision");
  await panel.getByRole("button", { name: "Save as v1" }).click();
  await panel.locator(".saved").waitFor();
  const screen = (designs() as { saved?: string; design: Design }[]).find(d => d.saved && d.design.item === "Screen")!.design;
  const written = await command(w), connected = await connector(w);
  assert.equal(written.json.ok, true, written.text);
  assert.equal(connected.structuredContent?.ok, true, JSON.stringify(connected.content));
  for (const file of [written.json.file, connected.structuredContent?.file]) {
    assert.deepEqual(JSON.parse(fs.readFileSync(file as string, "utf8")).drawn, screen.drawn);
  }
  const { parts } = buildDesign(screen);
  const line = cutList(parts).laser[0]!;
  assert.deepEqual([line.w, line.h], [12.1235, 3.3333]);
  assert.equal(line.sizeText, "12-1/8 [12.1235] x 3-5/16 [3.3333]");
  const dxf = laserPack([{ design: screen, parts }]).files[0]!.text;
  // DXF lines run between opposite half-widths and half-heights about the origin.
  const coords = dxf.split("ENTITIES")[1]!.split(/\r?\n/);
  for (const n of [line.w, line.h]) {
    assert.ok(coords.includes((n / 2).toFixed(6)));
    assert.ok(coords.includes((-n / 2).toFixed(6)));
  }
});

test("Part of E16: a wrong size in a template list gets the same words by command and by the connector", async () => {
  const bays = [{ w: 12.5 }, { w: 12.12345 }], to = { customer: "Shop Stock", job: "Precision", item: "Bays", by: "Test", why: "Precision" };
  const command = await run(["new", "case.console@1", "--param", "bays=" + JSON.stringify(bays), "--customer", to.customer, "--job", to.job, "--item", to.item, ...who]);
  const connector = await callTool("ivaldi_new", { template: "case.console@1", params: { bays }, ...to });
  assert.match(command.text, /^bays 2 w=12\.12345 has too many decimal places/);
  assert.equal(connector.structuredContent?.refusal, command.text);
});

test("Named formulas survive plate and template saves by command and connector", async () => {
  const formula = "Span - 1", by = "Test", why = "Precision";
  for (const via of ["command", "connector"]) {
    const item = "Formula " + via;
    const made = await run(["new", "bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--customer", "Shop Stock", "--job", "Precision", "--item", item, ...who]);
    assert.equal(made.json.ok, true, made.text);
    const design = path.join(path.dirname(made.json.file as string), item + " copy v1.json");
    const source = JSON.parse(fs.readFileSync(made.json.file as string, "utf8"));
    fs.writeFileSync(design, JSON.stringify({ ...source, item: item + " copy", sizes: [{ name: "Span", value: 24.123456 }] }));
    const stock = "plate 1/4", name = "Top";
    const plate = via === "command"
      ? (await run(["plate", design, "add", name, "stock=" + stock, "w=" + formula, "h=8", "at=0,0,0", ...who])).json
      : (await callTool("ivaldi_plate", { design, action: "add", name, params: { stock, w: formula, h: 8, at: [0,0,0] }, by, why })).structuredContent!;
    assert.equal(plate.ok, true, String(plate.refusal));
    const saved = via === "command"
      ? (await run(["set", plate.file as string, "--param", "foot_h=" + formula, ...who])).json
      : (await callTool("ivaldi_set", { design: plate.file, params: { foot_h: formula }, by, why })).structuredContent!;
    assert.equal(saved.ok, true, String(saved.refusal));
    const read = JSON.parse(fs.readFileSync(saved.file as string, "utf8"));
    assert.equal(read.params.foot_h, formula);
    assert.equal(read.drawn[0].w, formula);
  }
});
