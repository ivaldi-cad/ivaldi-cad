// Step S4, piece A6, row E55 on the new screen: a corner of a sketch with 200 locks follows the mouse, with under 50 ms of the
// page's own work a frame. Measured the way errors.e55-drag.browser.test.ts measures the old screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T } from "@gerarden-cad/core";
import { fixedWork, LIMIT, middle } from "../../solver/test/fixed-work.ts";
import { at, edit, opened, place, rest } from "./next.sketched.ts";
import { working } from "./working.ts";

test("E55: on the new screen a corner of a sketch with 200 locks follows the mouse with under 50 ms of the page's own work a frame", async (t) => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < 50; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  assert.equal(Object.keys(s.locks!).length, 200);
  const p = await opened(t, "200 locks", [s]);
  await edit(p, "Big");
  await rest(p);
  await p.evaluate(`window.fixedWork = ${fixedWork}`);
  await p.waitForTimeout(3000); // the page's own start is not what is timed
  const [x, y] = await at(p, "p3"), was = await place(p, "p3");
  await p.mouse.move(x, y);
  await p.mouse.down();
  /** Moves the pointer, and waits for the page to show the corner where the solver put it. */
  const frame = async (n: number) => {
    const [answer] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().drag?.point === "p3"), p.mouse.move(x + 4 * n, y - 4 * n)]);
    const { status, message, sketch: solved } = await answer.json();
    assert.equal(status, "solved", message);
    await p.locator(`.over [data-point="p3"][data-x="${Math.round(solved.points.p3[0] * 1e4) / 1e4}"]`).waitFor();
  };
  await frame(2);
  const sum = (xs: number[]) => xs.reduce((a, v) => a + v, 0), fixed = () => p.evaluate("fixedWork()");
  for (let n = 0; n < 3; n++) await fixed(); // its own start is not what is timed
  const FRAMES = 20, each: number[] = [], ms: number[] = [];
  for (let n = 3; n < FRAMES + 3; n++) {
    const work = sum((await working(p, fixed)).screen), { screen, worker } = await working(p, () => frame(n));
    assert.ok(work > 0.1, `the trace saw the fixed work: ${work.toFixed(1)} ms`);
    ms.push(sum(screen) + sum(worker));
    each.push(ms.at(-1)! / work);
  }
  await p.mouse.up();
  await rest(p);
  const now = await place(p, "p3"), said = `a frame of the drag took ${middle(ms).toFixed(1)} ms of the page's work, ${middle(each).toFixed(2)} fixed works`;
  t.diagnostic(said);
  assert.ok(now[0] > was[0] && now[1] > was[1], `the corner went along: ${was} to ${now}`);
  assert.ok(middle(ms) > 0.1, `the trace saw the page at work: ${said}`);
  assert.ok(middle(each) < LIMIT, said);
});
