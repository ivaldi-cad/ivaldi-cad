// The top wood of the media console in a render (R48, R79a): butcher block staves run the length of the top; the
// standard walnut slab is one board. Split from case-goods-render.test.ts (15 Dec 2026): each render takes minutes, so two files
// run as two jobs and the slowest CI job is shorter.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { ASPECT, FRAME_SIZE, VIEWS, designBounds, framingBox, frameSizeFor, partsGlb, readPng, renderDesign, viewCamera } from "@gerarden-cad/render";
import { consoleDesign, lumAt, toPx, topOf, topWood, add } from "./case-goods-helpers.ts";

test("a butcher block top reads as staves that run the length of the top (R48, R79a): its seams every 1-1/2 in run along X", { timeout: 540000 }, async (t) => {
  const d = consoleDesign("walnut butcher block 1.5");
  const top = topOf(buildDesign(d).parts);
  assert.equal(top.stock, "walnut butcher block 1.5");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-butcher-test-"));
  try {
    const r = await renderDesign(d, { signal: t.signal, view: "iso-left", out: path.join(dir, "top.png"), width: 2400, samples: 24 });
    // As laid: twelve 1-1/2 in staves across the 18 in depth, running along X.
    const laid = r.panels?.[top.id];
    assert.ok(laid, "the top is laid out as a wood panel");
    assert.deepEqual([laid.boards, laid.board], [12, 1.5], "twelve 1-1/2 in staves");
    assert.ok(Math.abs(Math.abs(laid.along[0]) - 1) < 1e-3, `the staves run along (${laid.along.join(", ")}), not the length of the top (X)`);
    // As seen: the wood in the picture runs the way the top's length does.
    const img = readPng(fs.readFileSync(r.out));
    const w = topWood(img, viewCamera(framingBox(designBounds(d), frameSizeFor(d)), "iso-left", "front", ASPECT), top);
    assert.ok(w.off < 12, `the wood runs ${w.off.toFixed(0)} degrees off the top's length in the picture (lines ${w.lines.toFixed(0)}, length ${w.length.toFixed(0)})`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a solid walnut slab top renders as one board: grain along the length, no board seams", { timeout: 540000 }, async (t) => {
  const d = consoleDesign();
  const top = topOf(buildDesign(d).parts);
  assert.equal(top.stock, "walnut slab 1.5", "the standard top is the slab");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-slab-test-"));
  try {
    const r = await renderDesign(d, { signal: t.signal, view: "iso-left", out: path.join(dir, "slab.png"), width: 2400, samples: 24 });
    assert.equal(r.materials.walnut?.shader, "wood");
    const laid = r.panels?.[top.id];
    assert.ok(laid, "the top is laid out as a wood panel");
    assert.deepEqual([laid.boards, laid.board], [0, 0], "one board: no seams");
    assert.ok(Math.abs(Math.abs(laid.along[0]) - 1) < 1e-3, `the grain runs along (${laid.along.join(", ")}), not the length of the top (X)`);
    const img = readPng(fs.readFileSync(r.out));
    const w = topWood(img, viewCamera(framingBox(designBounds(d), frameSizeFor(d)), "iso-left", "front", ASPECT), top);
    assert.ok(w.ratio > 0.93, `lines across the slab are ${(w.ratio * 100).toFixed(0)}% of the wood beside them (needs over 93%): it reads as boards`);
    assert.ok(w.off < 12, `the grain runs ${w.off.toFixed(0)} degrees off the top's length in the picture (lines ${w.lines.toFixed(0)}, length ${w.length.toFixed(0)})`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
