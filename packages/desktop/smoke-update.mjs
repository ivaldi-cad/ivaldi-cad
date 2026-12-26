// Run by smoke-update.ps1 with an installed version's own Node, as the new Windows user:
//   node.exe smoke-update.mjs <phase> <address the firewall must block> <launcher> <its port> <its data folder> [<more>]
// set     saves a design and changes the settings on screen
// check   every setting is as it was left, and every saved design opens
// more    the same, then saves a second version and makes its shop files, all on screen
// shop    makes the shop files of two more designs, a drilled solid and a bent tray, put among the saved ones as files
// draw    draws a plate, saves it and makes its shop files, all on screen, with Windows in the language <more>
// missing the program in the folder <more> names each part that is taken out of it; they stay out, for Setup to put back
// broken  nothing starts
// beside  the real copy and the test copy, of which <more> is the launcher, open at once, each with its own designs and settings
// Edge keeps one profile between phases, as a person's browser does: the screen keeps its settings there.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { DRAWN, FILES, LANGUAGES, OWN, SUPPLIED } from "./shop-designs.mjs";
import { EDGE, nodeIsBlocked, start } from "./smoke-app.mjs";

const [phase, blocked, launcher, port, data, more] = process.argv.slice(2);
process.env.TZ = "UTC"; // for the program too: the day on its papers is the one shop-set.mjs works out
await nodeIsBlocked(blocked);

if (phase === "broken") {
  const running = start(launcher);
  try { await assert.rejects(running.said, (error) => { console.log(`Nothing starts, as meant: ${error.message}`); return /The launcher stopped/.test(error.message); }); } finally { await running.stop(); }
  process.exit();
}

if (phase === "missing") {
  const parts = {
    "packages/app/dist/app.js": "the page", "tools/fonts/Barlow-Regular.ttf": "a font",
    "node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm": "the sketch solver",
    "node_modules/replicad-opencascadejs/dist/replicad_single.wasm": "the 3D engine", "runtime/node.exe": "",
  };
  const beside = (file) => path.join(import.meta.dirname, path.basename(file));
  for (const [file, name] of Object.entries(parts)) {
    fs.renameSync(path.join(more, file), beside(file));
    const running = start(launcher), words = name ? `Ivaldi CAD could not start: a part of it is missing: ${name} (${file}). Run Ivaldi CAD Setup again.` : "The installed Node.js runtime is missing. Run Ivaldi CAD Setup again.";
    try { await assert.rejects(running.said, (error) => { console.log(`Without ${file}: ${error.message.trim()}`); return error.message.includes(words); }); } finally { await running.stop(); }
    fs.renameSync(beside(file), path.join(more, file));
  }
  for (const file of Object.keys(parts)) fs.renameSync(path.join(more, file), beside(file)); // moved, because Windows deletes no node.exe that runs
  process.exit();
}

if (phase === "draw") {
  // What Edge makes of Windows' settings by itself is only said: the page below is told the language, as a German Windows would.
  const asIs = await chromium.launch(EDGE), page = await asIs.newPage();
  console.log(`${more}: with these settings Edge by itself has ${await page.evaluate(() => `${navigator.languages}, and writes ${(1234.5).toLocaleString()} and ${new Date(0).toLocaleDateString()}`)}.`);
  await asIs.close();
}
const edge = await chromium.launchPersistentContext(path.join(import.meta.dirname, "edge"), { ...EDGE, ...(phase === "draw" && { locale: more }), serviceWorkers: "block", viewport: { width: 1400, height: 900 } });

/** Opens the copy on its own port, from its own .env, and gives its page to `use`. `outside` is a PORT set for the whole computer. */
async function open(copy, use, outside) {
  const running = start(copy, outside);
  try {
    const { url, reopened } = await running.said;
    assert.equal(reopened, false);
    const page = await edge.newPage(), external = [];
    page.on("request", (request) => { if (/^(https?|wss?):/.test(request.url()) && new URL(request.url()).origin !== url) external.push(request.url()); });
    assert.ok((await page.goto(url)).ok());
    await page.locator(".badge").waitFor();
    await use(page, url);
    assert.deepEqual(external, [], "the page asked for something outside this computer");
    await page.close();
  } finally { await running.stop(); }
}

const parameters = (page) => page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
// The button, not the ? key: with single-letter keys off, that key is off too.
const keysPanel = (page) => page.getByRole("button", { name: "Keys", exact: true }).click();
const letterKeys = (page) => page.getByLabel("Single-letter keys");

async function save(page, version, fields) {
  await parameters(page);
  for (const [label, text] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(text);
  await page.getByRole("button", { name: /^Save as/ }).click();
  await page.locator(".saved", { hasText: new RegExp(`^Saved ${version} `) }).waitFor();
}

async function settingsAreKept(page, url) {
  assert.equal(new URL(url).port, port, "the port in the person's .env");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await parameters(page);
  assert.equal(await page.getByLabel("Your name", { exact: true }).inputValue(), "Installer test");
  await keysPanel(page);
  assert.equal(await letterKeys(page).isChecked(), false);
  await keysPanel(page);
  console.log("Kept: the dark look, single-letter keys off, your name, and the port in .env.");
}

/** Opens every saved design by its name. One a newer version saved is named, with why it does not open, and left alone. */
async function everyDesignOpens(page) {
  const designs = path.join(data, "designs");
  const files = fs.readdirSync(designs, { recursive: true }).filter((file) => file.endsWith(".json")).map((file) => JSON.parse(fs.readFileSync(path.join(designs, file), "utf8")));
  const select = page.getByLabel("Design", { exact: true });
  for (const design of files) {
    if (design.schema.endsWith("@1")) {
      const name = `${design.customer}: ${design.item} ${design.version} (saved)`;
      await select.selectOption({ label: name });
      await page.waitForFunction((size) => document.querySelector('select[aria-label="Size"]')?.value === size, design.params.size);
      console.log(`Opened "${name}", ${design.params.size}.`);
    } else {
      const option = select.locator("option", { hasText: `${design.item} ${design.version} (cannot be opened here: it was saved by a newer Ivaldi CAD)` });
      assert.equal(await option.isDisabled(), true);
      console.log(`Refused in words: "${await option.textContent()}".`);
    }
  }
  assert.ok(files.length > 0);
}

/** Makes the shop files of the saved design on screen. shop-set.mjs compares them with the ones made on Linux. */
async function shopFiles(page, { customer, item, version }) {
  const began = Date.now();
  await page.locator("[data-shop]").click();
  const shop = page.getByLabel("Shop files", { exact: true });
  await shop.locator("header", { hasText: `Shop files for ${customer}: ${item} ${version} (saved)` }).waitFor();
  await shop.getByLabel("Why", { exact: true }).fill("Check the installed app makes them with no network");
  await shop.getByRole("button", { name: "Make them" }).click();
  await shop.locator(".made, .refusal").waitFor({ timeout: 120000 });
  assert.equal(await shop.locator(".refusal").count(), 0, await shop.innerText());
  // Each file is really there and holds something; whether it is the right one is seen on Linux.
  const root = path.join(data, "shop"), runs = fs.readdirSync(root).filter((run) => fs.existsSync(path.join(root, run, "Exports", `${customer} - ${item} ${version}.design.json`)));
  assert.equal(runs.length, 1, runs.join());
  assert.deepEqual(FILES[item].filter((file) => !fs.statSync(path.join(root, runs[0], file), { throwIfNoEntry: false })?.size), [], `${item}: files that are missing or empty`);
  console.log(`${item}: made ${(await shop.locator("pre").innerText()).trim().split("\n").length} shop files with no network in ${((Date.now() - began) / 1000).toFixed(1)} s.`);
  await shop.getByRole("button", { name: "Close" }).click();
}

try {
  if (phase === "set") {
    await open(launcher, async (page) => {
      await page.getByLabel("Design", { exact: true }).selectOption({ label: SUPPLIED.from });
      await parameters(page);
      await page.getByLabel("Size", { exact: true }).selectOption("queen");
      await save(page, "v1", { Customer: "Installer test", Job: "Smoke", Item: "Sample bed", "Your name": "Installer test", Why: "Check an update keeps designs" });
      await page.getByRole("button", { name: "Dark", exact: true }).click();
      await keysPanel(page);
      await letterKeys(page).uncheck();
    });
  }
  if (phase === "beside") {
    await open(launcher, async (page, url) => {
      await open(more, async (copy, testUrl) => {
        assert.equal(new URL(url).port, port);
        assert.equal(new URL(testUrl).port, "5179");
        assert.match(await copy.title(), /TEST COPY/);
        // Really on the screen, in red, with the whole app above it.
        assert.deepEqual(await copy.getByText("This is the TEST COPY.").evaluate((strip) => {
          const { top, bottom, width } = strip.getBoundingClientRect();
          return [bottom <= innerHeight, width === innerWidth, getComputedStyle(strip).backgroundColor, document.querySelector("#root").getBoundingClientRect().bottom <= top, document.documentElement.scrollHeight <= innerHeight];
        }), [true, true, "rgb(176, 0, 32)", true, true]);
        assert.doesNotMatch(await page.title(), /TEST/);
        assert.equal(await copy.locator("html").getAttribute("data-theme"), "light", "the test copy has its own settings");
        assert.equal(await copy.getByLabel("Design", { exact: true }).locator("option", { hasText: "(saved)" }).count(), 0, "the test copy shows none of the real designs");
        await copy.getByLabel("Design", { exact: true }).selectOption({ label: "Platform bed, king (house template)" });
        await parameters(copy);
        await copy.getByLabel("Size", { exact: true }).selectOption("queen");
        await save(copy, "v1", { Customer: "Test copy", Job: "Smoke", Item: "Test bed", "Your name": "Tester", Why: "Only in the test copy" });
        assert.ok(fs.existsSync(path.join(process.env.LOCALAPPDATA, "Ivaldi CAD Test", "data", "designs", "Test copy", "Smoke", "Test bed v1.json")));
        await page.reload();
        await page.locator(".badge").waitFor();
        assert.equal(await page.getByLabel("Design", { exact: true }).locator("option", { hasText: "Test bed" }).count(), 0);
        await settingsAreKept(page, url);
        console.log(`Both open at once: ${url} and ${testUrl}, the second named as the test copy, with PORT=5178 set for the whole computer.`);
      }, 5178);
    });
  }
  if (phase === "check" || phase === "set") await open(launcher, async (page, url) => { await settingsAreKept(page, url); await everyDesignOpens(page); });
  if (phase === "more") {
    await open(launcher, async (page, url) => {
      await settingsAreKept(page, url);
      await everyDesignOpens(page);
      await page.getByLabel("Design", { exact: true }).selectOption({ label: "Installer test: Sample bed v1 (saved)" });
      await parameters(page);
      await page.getByLabel("Size", { exact: true }).selectOption("king");
      await save(page, "v2", { Why: "Saved by the newer version" });
      await shopFiles(page, SUPPLIED.as);
    });
  }
  if (phase === "shop") {
    const folder = path.join(data, "designs", OWN[0].customer, OWN[0].job);
    fs.mkdirSync(folder, { recursive: true });
    for (const design of OWN) fs.writeFileSync(path.join(folder, `${design.item} ${design.version}.json`), JSON.stringify(design));
    await open(launcher, async (page) => {
      for (const design of OWN) {
        await page.getByLabel("Design", { exact: true }).selectOption({ label: `${design.customer}: ${design.item} ${design.version} (saved)` });
        await shopFiles(page, design);
      }
    });
  }
  if (phase === "draw") {
    const design = DRAWN[LANGUAGES.indexOf(more)], [plate] = design.drawn;
    // Asked of the programs that run Ivaldi, not of this one: Node loads this file in each before anything else.
    const ask = path.join(import.meta.dirname, "language.mjs"), answers = path.join(import.meta.dirname, "languages.txt");
    fs.writeFileSync(ask, `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(answers)}, JSON.stringify([process.argv[1], Intl.DateTimeFormat().resolvedOptions().locale, (1.5).toLocaleString()]) + "\\n");`);
    process.env.NODE_OPTIONS = `--import ${pathToFileURL(ask)}`;
    await open(launcher, async (page) => {
      assert.equal(await page.evaluate(() => navigator.language), more, "the page is not in this language");
      await page.locator("[data-new-scratch]").click();
      for (const key of ["customer", "job", "item"]) await page.locator(`#new-${key}`).fill(design[key]);
      await page.getByRole("button", { name: "Start drawing" }).click();
      await page.locator(".sketch-view").waitFor();
      const type = async (label, text, reads) => {
        const box = page.getByLabel(label, { exact: true });
        await box.fill(text);
        await box.press("Enter");
        assert.equal(await box.inputValue(), reads, `${label}, typed as ${text}`);
      };
      await type("Name", plate.name, plate.name);
      await page.getByLabel("Material", { exact: true }).selectOption(plate.stock);
      await type("Width", "6", "6");
      await type("Height", "1-1/2", "1-1/2");
      await page.getByRole("button", { name: "Add a hole" }).click();
      await type("Hole 1 x", "1.5", "1-1/2");
      await type("Hole 1 y", ".75", "3/4");
      await type("Hole 1 size", "3/8", "3/8");
      await page.getByRole("button", { name: "Make it a part" }).click();
      await page.getByLabel("Your name", { exact: true }).fill("Installer test");
      await page.getByLabel("Why", { exact: true }).fill(`Check the first job with Windows in ${more}`);
      await page.getByRole("button", { name: "Save as v1" }).click();
      await page.locator(".saved", { hasText: /^Saved v1 / }).waitFor();
      const saved = JSON.parse(fs.readFileSync(path.join(data, "designs", design.customer, design.job, `${design.item} v1.json`), "utf8"));
      console.log(JSON.stringify(saved));
      assert.deepEqual(saved, design);
      await shopFiles(page, design);
      const said = fs.readFileSync(answers, "utf8").trim().split("\n").map((line) => JSON.parse(line));
      for (const [program, file] of [["Ivaldi's server", "start.mjs"], ["the program that makes the shop files", "shop-files.ts"]]) {
        const its = said.filter(([started]) => path.basename(started ?? "") === file).map(([, ...language]) => language);
        console.log(`${program} itself runs in ${its.map((language) => language.join(" and writes ")).join("; ")}.`);
        assert.ok(its.length, `${program} did not say its language`);
        for (const language of its) assert.deepEqual(language, [more, { "de-DE": "1,5", "ja-JP": "1.5" }[more]], program);
      }
    });
  }
} finally { await edge.close(); }
