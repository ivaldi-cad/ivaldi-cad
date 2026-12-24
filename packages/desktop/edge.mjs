// Loaded into the programs the installed app starts (start.mjs). The installer carries no browser, so the shop tool draws
// its cover picture with the Edge that Windows already has.
// shortcut: set from outside, because step 4.8 owns packages/drawings/src/render.ts. Delete this when that asks for Edge itself.
import path from "node:path";

if (path.basename(process.argv[1] ?? "") === "shop-files.ts") {
  const { chromium } = await import("playwright");
  const launch = chromium.launch.bind(chromium);
  chromium.launch = (options) => launch({ ...options, channel: "msedge" });
}
