import { test } from "node:test";
import assert from "node:assert/strict";
import { launch } from "../packages/desktop/launch.mjs";

test("the launcher serves the app, and a second launch opens the running one instead of starting another", async () => {
  let first;
  try {
    first = await launch({ port: 0, open: false });
    assert.match(first.url, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/, "reports the port it really got");
    const page = await fetch(first.url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Ivaldi CAD/);
    const port = Number(new URL(first.url).port);
    const second = await launch({ port, open: false });
    assert.equal(second.server, null, "did not start a second server");
    assert.equal(second.url, first.url);
  } finally { first?.server.close(); }
});
