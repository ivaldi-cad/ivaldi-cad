// Step 4.8, row E47 of the error list: the cover picture is drawn by a browser. Where there is none, or it does not start,
// the shop files say in words which file could not be made and why, and nothing half made stays.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SCHEMA } from "@gerarden-cad/core";

const ROOT = path.resolve(import.meta.dirname, "../../..");
/** Runs `file` with `first` loaded before it. */
async function node(file: string, args: string[], first: string, env: object): Promise<{ code: number | null; out: string; err: string }> {
  const p = spawn(process.execPath, [file, ...args], { env: { ...process.env, ...env, NODE_OPTIONS: `--import=${pathToFileURL(first).href}` } });
  let out = "", err = "";
  p.stdout.on("data", (x: Buffer) => { out += x; });
  p.stderr.on("data", (x: Buffer) => { err += x; });
  return { code: await new Promise((ok) => p.on("close", ok)), out, err };
}
function folder(t: { after: (f: () => void) => void }): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-browser-")), file = path.join(dir, "design.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Browser", item: "Plate", version: "v1", qty: 2, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 24, h: 18 }] }));
  return { dir, file };
}
/** Every start of a browser goes through `how`, with Playwright's own start as `launch`. */
const instead = (how: string) => `import { chromium } from ${JSON.stringify(import.meta.resolve("playwright"))}; const launch = chromium.launch.bind(chromium); chromium.launch = (o) => ${how};`;
const NAMED = '"Shop Stock - Plate v1 - Shop Drawing (QTY 2).pdf" could not be made: ';

for (const [what, how, words] of [
  ["no browser", "launch(o)", "its cover picture is drawn by a browser, and Playwright's is not on this computer. Install it with: npx playwright install chromium-headless-shell"],
  // Node in the browser's place: a program that ends at once.
  ["a browser that does not start", "launch({ ...o, executablePath: process.execPath })", "its cover picture is drawn by a browser, and Playwright's does not start on this computer. Install it again with: npx playwright install chromium-headless-shell"],
] as const) test(`E47: ${what}: the shop files name the drawing and why, and nothing is left`, { timeout: 120000 }, async (t) => {
  const { dir, file } = folder(t), first = path.join(dir, "first.mjs"), out = path.join(dir, "shop");
  fs.writeFileSync(first, instead(how));
  const r = await node(path.join(ROOT, "tools/shop-files.ts"), [file, "--drawn", "Test", "--out", out], first, { IVALDI_DATA: dir, IVALDI_BACKUP: "off", PLAYWRIGHT_BROWSERS_PATH: path.join(dir, "none") });
  assert.equal(r.code, 2, r.err);
  assert.equal(r.err.trim(), `${NAMED}${words}. The shop files were stopped there. Nothing was kept.`);
  assert.deepEqual(fs.readdirSync(out), []);
  const records = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl")).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("");
  assert.ok(records.includes('"kind":"check"') && !records.includes('"kind":"output"'), records);
});

test("E47: the installed program draws with the Edge Windows has, a checkout does not, and without Edge it says so in words", { timeout: 120000 }, async (t) => {
  // This render.ts in a folder that is no checkout; everything it uses is this repo's.
  const { dir, file } = folder(t), root = path.join(dir, "Shop & 50% (1)"), src = path.join(root, "packages/drawings/src"), first = path.join(root, "first.mjs"), ask = path.join(root, "ask.mjs");
  fs.mkdirSync(src, { recursive: true });
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(root, "node_modules"), "junction");
  for (const f of ["render.ts", "cover-scene.ts"]) fs.copyFileSync(path.join(import.meta.dirname, "../src", f), path.join(src, f));
  fs.writeFileSync(ask, `import fs from "node:fs"; import { renderCover } from "./packages/drawings/src/render.ts";
await renderCover(JSON.parse(fs.readFileSync(process.argv[2], "utf8"))).catch((e) => console.log(e.name + ": " + e.message));`);
  const lines = async (error: string) => {
    fs.writeFileSync(first, instead(`{ console.log(JSON.stringify(o)); return Promise.reject(new Error(${JSON.stringify(error)})); }`));
    const r = await node(ask, [file], first, {});
    assert.equal(r.code, 0, r.err);
    return r.out.trim().split("\n");
  };
  const args = ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"], gone = "browserType.launch: Chromium distribution 'msedge' is not found at C:\\Edge\\msedge.exe";
  assert.deepEqual(JSON.parse((await lines(gone))[0]!), { args });
  // The ZIP and the installer both carry this one; only Setup's own copy has the other.
  fs.writeFileSync(path.join(root, ".ivaldi-offline"), "");
  assert.deepEqual(JSON.parse((await lines(gone))[0]!), { args });
  fs.writeFileSync(path.join(root, ".ivaldi-installed"), "");
  const [asked, said] = await lines(gone);
  assert.deepEqual(JSON.parse(asked!), { args, channel: "msedge" });
  assert.equal(said, `Refusal: ${NAMED}its cover picture is drawn by Microsoft Edge, and Edge is not on this computer. Install it from Microsoft, then make the shop files again. The shop files were stopped there.`);
  assert.equal((await lines("browserType.launch: Target page, context or browser has been closed\nBrowser logs:\n[err] ERROR: no display"))[1],
    `Refusal: ${NAMED}its cover picture is drawn by Microsoft Edge, and Edge does not start on this computer. Open Edge once by hand to see what is wrong, then make the shop files again. The shop files were stopped there.`);
  // A full disk is not Edge's fault: the shop files have their own words for it.
  assert.equal((await lines("browserType.launch: ENOSPC: no space left on device, mkdtemp 'a'"))[1], "Error: browserType.launch: ENOSPC: no space left on device, mkdtemp 'a'");
});
