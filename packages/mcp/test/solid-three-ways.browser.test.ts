// Step 2.8e, the proof: every solid tool by command, through the connector and on screen gives the same steps, volumes,
// weight and cut list. In a real browser, with no window, against a data folder of its own.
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

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solids-three-ways-"));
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

const WHO = { by: "Claude test", why: "the same solids three ways" }, ARGS = ["--by", WHO.by, "--why", WHO.why];
type Way = (file: string, steps: Step[]) => Promise<Design>;
type Step = [tool: string, name: string, params: Record<string, string | number>];

/** The sketches all three start from, by command. */
const SKETCHES: [string, string, string, string, string][] = [
  ["Slab", "top", "0,0,0", "--rect", "0,-1,6,5"], ["Wedge", "top", "0,0,0", "--rect", "0,0,6,5"], ["Bolt", "top", "0,0,1", "--circle", "3,2,1"],
  ["Tray", "top", "10,0,0", "--rect", "0,0,4,3"], ["Foot", "top", "20,0,0", "--rect", "0,0,4,3"], ["Pocket", "top", "20,0,1", "--rect", "1,1,1,1"], ["Half", "front", "40,0,0", "--rect", "1,0,2,3"],
  ["Head", "top", "20,0,1", "--circle", "3,2,1/2"], ["Screw", "top", "20,0,1", "--circle", "3,1,1/2"],
];
const STEPS: Step[] = [
  ["extrude", "Extrude 1", { sketch: "Slab", distance: 1, way: "toward" }], ["fillet", "Fillet 1", { into: "Extrude 1", edges: "X", r: 0.25 }],
  ["extrude", "Extrude 2", { sketch: "Wedge", distance: 1, way: "toward" }], ["chamfer", "Chamfer 1", { into: "Extrude 2", edges: "X", d: 0.25 }],
  ["combine", "Combine 1", { op: "intersect", into: "Extrude 1", tool: "Extrude 2" }], ["hole", "Hole 1", { sketch: "Bolt", into: "Extrude 1", depth: "through" }],
  ["extrude", "Extrude 3", { sketch: "Tray", distance: 2, way: "toward" }], ["shell", "Shell 1", { into: "Extrude 3", open: "top", thickness: 0.25 }],
  ["extrude", "Extrude 4", { sketch: "Foot", distance: 1, way: "toward" }], ["extrude", "Extrude 5", { sketch: "Pocket", distance: 0.5, way: "toward", op: "join", into: "Extrude 4" }],
  ["revolve", "Revolve 1", { sketch: "Half", axis: "y", angle: 180 }],
  ["hole", "Hole 2", { sketch: "Head", into: "Extrude 4", depth: "through", counterbore: "3/4,1/4" }], ["hole", "Hole 3", { sketch: "Screw", into: "Extrude 4", depth: "through", countersink: 0.75 }],
];
/** Worked out by hand. An edge 6 long loses (1 - pi/4)/16 x 6 to the round and 1/32 x 6 to the bevel, at 1/4, two of each. */
const VOLUMES = {
  "Extrude 1": 24 - 12 * (1 - Math.PI / 4) / 16 - 12 / 32 - Math.PI / 4,
  "Extrude 3": 24 - 3.5 * 2.5 * 1.75,
  // Less a hole of 1/2 with a ring 1/4 deep round it, and one with a cone of 82 degrees, both 3/4 across (step 2.8g).
  "Extrude 4": 12 + 0.5 - Math.PI / 4 * (0.25 + (0.75 ** 2 - 0.25) / 4) - Math.PI / 4 * 0.25 - (Math.PI / 12 * (0.75 ** 2 + 0.75 / 2 + 0.25) - Math.PI / 16) * 0.125 / Math.tan(41 * Math.PI / 180),
  "Revolve 1": Math.PI * (9 - 1) * 3 / 2,
};

/** The same steps with every size box held by one named size (steps 2.8h and 2.8g): the shapes above, but for a hole that stops half way. */
const NAMED: Step[] = STEPS.map(([tool, name, params]): Step => [tool, name, { ...params, ...(name === "Extrude 5" ? { distance: "quarter * 2" } : "r" in params ? { r: "quarter" } : "d" in params ? { d: "quarter" }
  : "counterbore" in params ? { counterbore: "quarter * 3,quarter" } : "countersink" in params ? { countersink: "quarter * 3,quarter * 328" }
  : "thickness" in params ? { thickness: "quarter" } : "depth" in params ? { depth: "quarter * 2" } : "angle" in params ? { angle: "quarter * 720" } : {}) }]);

async function sketched(item: string): Promise<string> {
  const start = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Three ways", "--item", item, ...ARGS]);
  let file = start.json.file as string;
  for (const [name, plane, at, flag, shape] of SKETCHES) {
    const r = await run(["sketch", file, "add", name, `plane=${plane}`, `at=${at}`, flag, shape, ...ARGS]);
    assert.equal(r.json.ok, true, r.text);
    file = r.json.file as string;
  }
  const r = await run(["size", file, "add", "quarter", "value=1/4", ...ARGS]);
  assert.equal(r.json.ok, true, r.text);
  return r.json.file as string;
}

const byCommand: Way = async (file, steps) => {
  let design!: Design;
  const go = async (argv: string[]) => { const r = await run([...argv, ...ARGS]); assert.equal(r.json.ok, true, r.text); file = r.json.file as string; design = r.json.design as Design; };
  for (const [tool, name, params] of steps) await go([tool, file, "add", name, ...Object.entries(params).map(([k, v]) => `${k}=${v}`)]);
  await go(["revolve", file, "change", "Revolve 1", "material=aluminum"]);
  return design;
};

const byConnector: Way = async (file, steps) => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ internal: false }).connect(a);
  const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
  await client.connect(b);
  let design!: Design;
  const go = async (tool: string, action: string, name: string, params: object) => {
    const r = (await client.callTool({ name: `ivaldi_${tool}`, arguments: { design: file, action, name, params, ...WHO } })) as unknown as { content: { text: string }[]; structuredContent: { ok: boolean; file: string; design: Design } };
    assert.equal(r.structuredContent.ok, true, r.content[0]!.text);
    ({ file, design } = r.structuredContent);
  };
  for (const [tool, name, params] of steps) await go(tool, "add", name, params);
  await go("revolve", "change", "Revolve 1", { material: "aluminum" });
  await client.close();
  return design;
};

const onScreen: Way = async (file, steps) => {
  const errors: string[] = [], item = (JSON.parse(fs.readFileSync(file, "utf8")) as Design).item;
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  const label = await p.locator('select[aria-label="Design"] option', { hasText: `${item} v${SKETCHES.length + 2}` }).textContent();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: label! });
  await p.locator(".timeline [data-step=Screw]").waitFor();
  for (const [tool, name, params] of steps) {
    await p.locator(`[data-${tool}]:enabled`).click();
    const dialog = p.locator("section.solid-dialog"), pick = (box: string, value: string) => dialog.getByLabel(box).selectOption(value);
    const { sketch, op, into, axis, way, edges } = params as Record<string, string>;
    if (tool === "combine") {
      await pick("Operation", op!);
      await pick("Target (keep)", into!);
      await pick("Tool (consume)", params.tool as string);
    } else {
      if (sketch) await dialog.getByLabel(tool === "hole" ? "Circle sketch" : "Profile").selectOption(sketch);
      if (axis) await pick("Axis", axis);
      if (op) await pick("Operation", op);
      if (into) await pick("Part", into);
      if (way) await pick("Direction", way);
      if (edges) await pick("Edge group", edges);
      const size = params.distance ?? params.r ?? params.d ?? params.thickness ?? params.depth ?? params.angle;
      await dialog.getByLabel({ extrude: "Distance", revolve: "Angle", hole: "Depth", fillet: "Radius", chamfer: "Distance", shell: "Wall thickness" }[tool]!, { exact: true }).fill(String(size));
      if (params.counterbore ?? params.countersink) {
        const [across, more] = String(params.counterbore ?? params.countersink).split(",");
        await pick("Top", params.counterbore ? "counterbore" : "countersink");
        await dialog.getByLabel("Across", { exact: true }).fill(across!);
        if (more) await dialog.getByLabel(params.counterbore ? "Top depth" : "Top angle", { exact: true }).fill(more);
      }
      if (tool === "shell") { await pick("Opening axis", "Z"); await pick("Opening side", "max"); }
    }
    await dialog.locator("[data-solid-ok]:enabled").click();
    await p.locator(`.timeline [data-step="${name}"][data-state="built"]`).waitFor();
  }
  await p.getByRole("tab", { name: /^Parts/ }).click();
  await p.locator("aside").getByRole("button", { name: "Revolve 1" }).click();
  await p.getByLabel("Material").selectOption("aluminum");
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await p.getByLabel("Your name").fill(WHO.by);
  await p.getByLabel("Why").fill(WHO.why);
  const [response] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/save")), p.getByRole("button", { name: /^Save as/ }).click()]);
  const answer = await response.json() as { ok: boolean; refusal?: string; saved: string };
  assert.ok(answer.ok, answer.refusal);
  assert.deepEqual(errors, []);
  await p.close();
  return JSON.parse(fs.readFileSync(path.join(data, answer.saved), "utf8")) as Design;
};

/** The volumes, the weight and the cut list of a design, as the commands give them. */
async function made(d: Design) {
  const file = path.join(data, `${d.item}.json`);
  fs.writeFileSync(file, JSON.stringify(d));
  const parts = await run(["parts", file]), cuts = await run(["cutlist", file]);
  assert.equal(parts.json.ok, true, parts.text);
  return { count: parts.json.count, weightLb: parts.json.weightLb as number, text: parts.text.split("\n").slice(1), cutList: cuts.json.cutList };
}

for (const [what, steps, volumes] of [
  ["every solid tool", STEPS, VOLUMES],
  ["every size box of them held by a named size", NAMED, { ...VOLUMES, "Extrude 1": VOLUMES["Extrude 1"] + Math.PI / 8 }],
] as const) test(`${what} by command, by connector and on screen: the same steps, weight and cut list`, { timeout: 600000 }, async () => {
  const start = (way: string) => sketched(`${way} ${steps === STEPS ? "plain" : "named"}`);
  const command = await byCommand(await start("By command"), steps), connector = await byConnector(await start("By connector"), steps), screen = await onScreen(await start("On screen"), steps);
  assert.equal(command.drawn!.length, SKETCHES.length + steps.length);
  assert.deepEqual(connector.drawn, command.drawn, "the connector's steps");
  assert.deepEqual(screen.drawn, command.drawn, "the screen's steps");
  const one = await made(command), { "Revolve 1": turned, ...steel } = volumes;
  assert.equal(one.count, 4);
  assert.ok(Math.abs(one.weightLb - Object.values(steel).reduce((a, b) => a + b) * 0.2836 - turned * 0.0975) < 1e-3, String(one.weightLb));
  assert.deepEqual(await made(connector), one);
  assert.deepEqual(await made(screen), one);
});
