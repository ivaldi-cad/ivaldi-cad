// Run by smoke-clean-profile.ps1 with the installed app's own Node, as the new Windows user:
//   node.exe smoke-installer.mjs <launcher> open|save|find <address the firewall must block> <regional settings> <processors>
// "open" is the first start there ever was: from the double-click to the largest design on screen in 30 s (step 4.17c).
// "save" clicks a design through to Save, closes the app, starts it again and finds the design. "find" only finds it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { EDGE, judge, LARGEST, nodeIsBlocked, start, watch } from "./smoke-app.mjs";

const [launcher, phase, blocked, culture, processors] = process.argv.slice(2);
assert.ok(["open", "save", "find"].includes(phase));
const app = path.resolve(path.dirname(launcher), "../..");
const data = path.join(process.env.LOCALAPPDATA, "Ivaldi CAD", "data");
const design = path.join(data, "designs", "Installer test", "Smoke", "Sample bed v1.json");

if (phase === "open") {
  const stop = await watch();
  const began = Date.now(), running = start(launcher, 0);
  let browser;
  try {
    const { url } = await running.said;
    browser = await chromium.launch(EDGE); // after the address, as the launcher does it
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 1400, height: 900 } });
    page.setDefaultTimeout(120000); // whether it took too long is for `judge` to say
    await page.goto(url);
    await page.getByLabel("Design", { exact: true }).selectOption({ label: LARGEST.name });
    await page.locator(".meta", { hasText: new RegExp(`^${LARGEST.parts} parts`) }).waitFor();
    await page.locator(".badge.good").waitFor();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const ended = Date.now(), looks = await stop(), { ok, words } = judge(began, ended, looks);
    const locale = Intl.DateTimeFormat().resolvedOptions().locale, had = Math.max(...looks.map((look) => look.processors));
    console.log(`COLD START, regional settings ${locale}, ${had} processors: from the double-click to "${LARGEST.name}" on screen took ${words}`);
    assert.deepEqual([locale, String(had)], [culture, processors], "it did not start with the regional settings and the processors it was to be tried with");
    assert.ok(ok, "Ivaldi itself took longer than 30 s to open");
  } finally { await stop().catch(() => {}); await browser?.close(); await running.stop(); }
  process.exit();
}

assert.match(path.relative(app, process.execPath), /^(v\\[0-9a-f]{8}\\)?runtime\\node\.exe$/i);

await nodeIsBlocked(blocked);

const browser = await chromium.launch(EDGE);

async function withApp(check) {
  const running = start(launcher, 0);
  try {
    const { url, reopened } = await running.said;
    assert.equal(reopened, false);
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 1400, height: 900 } });
    const external = [];
    page.on("request", (request) => { if (/^(https?|wss?):/.test(request.url()) && new URL(request.url()).origin !== url) external.push(request.url()); });
    assert.ok((await page.goto(url)).ok());
    assert.match(await page.title(), /Ivaldi CAD/);
    await page.locator(".badge").waitFor();
    await check(page, url);
    assert.deepEqual(external, [], "the page asked for something outside this computer");
    await page.close();
  } finally { await running.stop(); }
}

async function find(page) {
  const select = page.getByLabel("Design", { exact: true });
  const name = "Installer test: Sample bed v1 (saved)";
  await select.selectOption({ label: name });
  await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
  await page.waitForFunction(() => document.querySelector('select[aria-label="Size"]')?.value === "queen");
  console.log(`Found and opened "${name}" with its saved size.`);
}

try {
  const outside = await browser.newPage();
  await assert.rejects(outside.goto(`https://${blocked}`), /ERR_(NETWORK_ACCESS_DENIED|INTERNET_DISCONNECTED|ADDRESS_UNREACHABLE|CONNECTION_\w+|TIMED_OUT)|Timeout/);
  await outside.close();
  console.log(`Edge cannot reach https://${blocked} either.`);

  if (phase === "save") {
    await withApp(async (page, url) => {
      await page.getByLabel("Design", { exact: true }).selectOption({ label: "Platform bed, king (house template)" });
      await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
      await page.getByLabel("Size", { exact: true }).selectOption("queen");
      for (const [label, text] of [["Customer", "Installer test"], ["Job", "Smoke"], ["Item", "Sample bed"], ["Your name", "Installer test"], ["Why", "Check the installer keeps designs"]]) {
        await page.getByLabel(label, { exact: true }).fill(text);
      }
      await page.getByRole("button", { name: "Save as v1", exact: true }).click();
      await page.locator(".saved", { hasText: /^Saved v1 / }).waitFor();
      assert.equal(JSON.parse(fs.readFileSync(design, "utf8")).params.size, "queen");
      console.log(`Saved on screen to ${design}`);

      const second = start(launcher, new URL(url).port);
      try { assert.deepEqual(await second.said, { url, reopened: true }); await second.closed; } finally { await second.stop(); }
      console.log("A second double-click on this first run opened the running app.");
    });
  }
  await withApp(find);
} finally { await browser.close(); }
