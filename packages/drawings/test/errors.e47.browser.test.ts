// Step 4.8, row E47 of the error list: the cover picture is drawn by a browser. Where there is none, or it does not start,
// the shop files say in words which file could not be made and why, and nothing half made stays. The same for one that
// stops half way, or hangs.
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
/** The one time limit of a cover, 4 s only while a hang is played: a slow computer needs longer than that to start a browser that works. */
const soon = (hangs: string) => `const later = setTimeout; globalThis.setTimeout = (f, ms, ...a) => later(f, ms === 180000 && ${hangs} ? 4000 : ms, ...a);`;
/** What a browser does once it runs: `b` is the browser, `p` its page. */
const page = (does: string) => `launch(o).then((b) => { const make = b.newPage.bind(b); b.newPage = async (x) => { const p = await make(x); ${does} return p; }; return b; })`;
const never = "() => new Promise(() => {})";
// The page's own program crashes, as when Windows runs out of memory.
const CRASH = "const shot = p.screenshot.bind(p); p.screenshot = async (x) => { await p.goto('chrome://crash').catch(() => {}); return shot(x); };";
const NAMED = '"Shop Stock - Plate v1 - Shop Drawing (QTY 2).pdf" could not be made: ';

for (const [what, how, words] of [
  ["no browser", "launch(o)", "its cover picture is drawn by a browser, and Playwright's is not on this computer. Install it with: npx playwright install chromium-headless-shell"],
  // Node in the browser's place: a program that ends at once.
  ["a browser that does not start", "launch({ ...o, executablePath: process.execPath })", "its cover picture is drawn by a browser, and Playwright's does not start on this computer (Target page, context or browser has been closed). Install it again with: npx playwright install chromium-headless-shell"],
  ["a browser that hangs", `launch(o).then((b) => { b.newPage = ${never}; return b; })`, "its cover picture is drawn by a browser, and Playwright's did not finish it in 3 minutes. Close what else keeps this computer at work, then make the shop files again"],
  ["a browser that stops half way", page(CRASH), "its cover picture is drawn by a browser, and Playwright's stopped before it was done (its page crashed). Make the shop files again"],
  ["a browser that is ended half way", page("const shot = p.screenshot.bind(p); p.screenshot = async (x) => { await b.close(); return shot(x); };"), "its cover picture is drawn by a browser, and Playwright's stopped before it was done (Target page, context or browser has been closed). Make the shop files again"],
] as const) test(`E47: ${what}: the shop files name the drawing and why, and nothing is left`, { timeout: 120000 }, async (t) => {
  const { dir, file } = folder(t), first = path.join(dir, "first.mjs"), out = path.join(dir, "shop");
  fs.writeFileSync(first, soon(String(what === "a browser that hangs")) + instead(how));
  const r = await node(path.join(ROOT, "tools/shop-files.ts"), [file, "--drawn", "Test", "--out", out], first, { IVALDI_DATA: dir, IVALDI_BACKUP: "off", ...(what === "no browser" && { PLAYWRIGHT_BROWSERS_PATH: path.join(dir, "none") }) });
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
  fs.writeFileSync(ask, `import fs from "node:fs"; import { renderCover } from ${JSON.stringify("./packages/drawings/src/render.ts")};
await renderCover(JSON.parse(fs.readFileSync(process.argv[2], "utf8"))).catch((e) => console.log(e.name + ": " + e.message));`);
  const lines = async (error: string) => {
    fs.writeFileSync(first, instead(`{ console.log(JSON.stringify(o)); return Promise.reject(new Error(${JSON.stringify(error)})); }`));
    const r = await node(ask, [file], first, {});
    assert.equal(r.code, 0, r.err);
    return r.out.trim().split("\n");
  };
  const args = ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"], timeout = 180000, gone = "browserType.launch: Chromium distribution 'msedge' is not found at C:\\Edge\\msedge.exe";
  assert.deepEqual(JSON.parse((await lines(gone))[0]!), { args, timeout });
  // The ZIP and the installer both carry this one; only Setup's own copy has the other.
  fs.writeFileSync(path.join(root, ".ivaldi-offline"), "");
  assert.deepEqual(JSON.parse((await lines(gone))[0]!), { args, timeout });
  fs.writeFileSync(path.join(root, ".ivaldi-installed"), "");
  const [asked, said] = await lines(gone);
  assert.deepEqual(JSON.parse(asked!), { args, channel: "msedge", timeout });
  assert.equal(said, `Refusal: ${NAMED}its cover picture is drawn by Microsoft Edge, and Edge is not on this computer. Install it from Microsoft, then make the shop files again. The shop files were stopped there.`);
  for (const reason of ["Target page, context or browser has been closed", "ERROR: no display", "ENOENT: no such file or directory, mkdtemp 'a'"]) {
    assert.equal((await lines(`browserType.launch: ${reason}\nBrowser logs:\n[err] ERROR: no display`))[1],
      `Refusal: ${NAMED}its cover picture is drawn by Microsoft Edge, and Edge does not start on this computer (${reason}). Open Edge once by hand to see what is wrong, then make the shop files again. The shop files were stopped there.`);
  }
  // A full disk is not Edge's fault: the shop files have their own words for it.
  assert.equal((await lines("browserType.launch: ENOSPC: no space left on device, mkdtemp 'a'"))[1], "Error: browserType.launch: ENOSPC: no space left on device, mkdtemp 'a'");
});

test("E47: wherever the browser hangs the cover stops at its one time limit, and no browser is left running, also after a good cover", { timeout: 120000 }, async (t) => {
  const { dir, file } = folder(t), first = path.join(dir, "first.mjs"), ask = path.join(dir, "ask.mjs");
  // Every browser that is started is kept in `all`; `hang` says which call of the page never answers.
  fs.writeFileSync(first, soon("hang") + `globalThis.all = []; globalThis.hang = "";` + instead(page("if (hang) p[hang] = " + never + ";").replace("return b; })", "all.push(b); return b; })")));
  fs.writeFileSync(ask, `import fs from "node:fs"; import { renderCover, approvalSet } from ${JSON.stringify(import.meta.resolve("../src/index.ts"))};
const design = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), say = (what, said) => console.log([what, said, all.length + " started", all.filter((b) => b.isConnected()).length + " running"].join(" | "));
say("good", (await renderCover(design, { width: 300, height: 200 })).subarray(1, 4).toString());
for (hang of ["setContent", "evaluate", "screenshot"]) say(hang, await renderCover(design, { width: 300, height: 200 }).catch((e) => e.name + " " + /did not finish it in 3 minutes/.test(e.message)));
say("approval", await approvalSet(design, { drawn: "Test", date: "12/25/2026" }).catch((e) => e.message.split(":")[0]));`);
  const r = await node(ask, [file], first, {});
  assert.equal(r.err, "");
  assert.deepEqual(r.out.trim().split("\n"), [
    "good | PNG | 1 started | 0 running", "setContent | Refusal true | 2 started | 0 running", "evaluate | Refusal true | 3 started | 0 running", "screenshot | Refusal true | 4 started | 0 running",
    'approval | "Shop Stock - Plate v1 - Customer Approval.pdf" could not be made | 5 started | 0 running',
  ]);
});
