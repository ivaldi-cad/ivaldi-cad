// Case goods in a render. Dave asked on 8 Dec 2026 whether we can make a media
// console; the first render of one (a 60 x 18 x 26 case.console@1) showed three
// faults: the butcher block's boards ran at an angle, not the length of the top
// (R48, case-goods-common: "Grain runs the length of the top"); none of its four
// stainless handles was in the picture; and it sat small, framed by the bed box.
// Dave also said the standard top is a solid slab (DECISIONS 2026-12-08): the
// console's top of "walnut slab 1.5" renders as one board, grain along the
// length, with no board seams; butcher block stays a per-job option.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, type Design, type ItemPart, type PanelPart, type Part } from "@gerarden-cad/core";
import {
  ASPECT, FRAME_SIZE, VIEWS, boughtLeftOut, designBounds, framingBox, frameSizeFor, partsGlb, project, readGlbJson, readPng,
  renderDesign, viewCamera, type Box, type Image, type Vec3, type View,
} from "@gerarden-cad/render";
import { consoleDesign, lumAt, toPx } from "./case-goods-helpers.ts";

const handlesOf = (parts: readonly Part[]) => parts.filter((p): p is ItemPart => p.shape === "item" && p.role.endsWith(".handle"));
const corners = (b: Box): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);

test("every handle reaches the render model: each handle's bar and posts are in the GLB, in stainless, and inside the framing", () => {
  const d = consoleDesign();
  const { parts } = buildDesign(d);
  const handles = handlesOf(parts);
  assert.deepEqual(handles.map((h) => h.role).sort(), ["door.L.handle", "door.R.handle", "drawer.2-1.handle", "drawer.2-2.handle"]);
  const j = readGlbJson(partsGlb(parts, "test"));
  for (const h of handles) {
    assert.equal(h.bodies?.length, 3, `${h.role}: a bar and two posts`);
    for (const b of h.bodies!) {
      const n = (j.nodes ?? []).find((q) => q.name === `${h.assembly} / ${b.name}` && q.extras?.id === h.id);
      assert.ok(n, `${h.role}: "${b.name}" is in the render model`);
      const mat = j.materials![j.meshes![n.mesh!]!.primitives[0]!.material!]!.name;
      assert.equal(mat, "stainless", `${h.role}: "${b.name}" is stainless (R38)`);
    }
  }
  // The handles stand proud of the fronts: the framing counts them.
  assert.ok(designBounds(d).min[1] <= -0.5, `the front of the bounds is at Y = ${designBounds(d).min[1]}, in front of the handles`);
  // Nothing bought that the render has no look for is drawn as something else: it is left out, by name.
  assert.deepEqual(boughtLeftOut(parts), []);
  const glass: ItemPart = { ...handles[0]!, id: "px", name: "Door Glass", role: "door.L.glass", stock: "glass 3/16 plate", bodies: [{ name: "Door Glass - Door L", what: "glass", box: [2, 18, 1.5, 1.6875, 4, 22] }] };
  assert.deepEqual(boughtLeftOut([...parts, glass]), ["Door Glass (door.L.glass, glass 3/16 plate): the render has no house look for it, so it is left out of the picture"]);
  assert.ok(!(readGlbJson(partsGlb([...parts, glass], "test")).nodes ?? []).some((q) => q.extras?.id === "px"), "the glass is not drawn as steel");
});

test("every handle shows in the picture: its pixels change when only the handles' material does", { timeout: 540000 }, async (t) => {
  const d = consoleDesign();
  const { parts } = buildDesign(d);
  const handles = handlesOf(parts);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-handles-test-"));
  try {
    // The three-quarter view Dave saw (two renders: the queue may make each wait for others).
    for (const view of ["iso-left"] as View[]) {
      // The same scene twice, the handles stainless and then black: a handle that is
      // missing, or hidden behind a door, leaves its pixels as they were.
      const a = await renderDesign(d, { signal: t.signal, view, out: path.join(dir, `${view}.png`), width: 800, samples: 8 });
      await renderDesign(d, { signal: t.signal, view, out: path.join(dir, `${view}-black.png`), width: 800, samples: 8, looks: { stainless: "black-matte" } });
      assert.equal(a.materials.stainless?.parts, 12, "four handles, a bar and two posts each, in stainless");
      assert.deepEqual(a.frame, frameSizeFor(d), "framed by the case-goods box");
      const img = readPng(fs.readFileSync(a.out)), blk = readPng(fs.readFileSync(path.join(dir, `${view}-black.png`)));
      const cam = viewCamera(framingBox(designBounds(d), frameSizeFor(d)), view, "front", ASPECT);
      const change = (box: readonly number[]) => {
        const pts = corners({ min: [box[0]!, box[2]!, box[4]!], max: [box[1]!, box[3]!, box[5]!] }).map((p) => toPx(img, cam, p));
        const [x0, x1] = [Math.floor(Math.min(...pts.map((p) => p[0]))), Math.ceil(Math.max(...pts.map((p) => p[0])))];
        const [y0, y1] = [Math.floor(Math.min(...pts.map((p) => p[1]))), Math.ceil(Math.max(...pts.map((p) => p[1])))];
        let s = 0, n = 0;
        for (let y = Math.max(y0, 0); y < Math.min(y1, img.height); y++) for (let x = Math.max(x0, 0); x < Math.min(x1, img.width); x++) {
          s += Math.abs(lumAt(img, x, y) - lumAt(blk, x, y)); n++;
        }
        return n ? s / n : 0;
      };
      for (const h of handles) {
        const bar = h.bodies!.find((b) => b.what === "bar")!;
        const c = change(bar.box);
        assert.ok(c > 15, `${view}: ${h.role} changes its pixels by ${c.toFixed(1)} on average (needs over 15): it is not in the picture`);
      }
      // A patch of the left door's panel, away from every handle, stays as it was.
      const calm = change([8, 10, 1, 1, 15, 17]);
      assert.ok(calm < 4, `${view}: the door panel away from the handles changed by ${calm.toFixed(1)}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a case piece is framed by its own fixed box, not the bed box: the 60 in console fills a picture as a queen bed does (R79)", () => {
  assert.deepEqual(frameSizeFor({ template: "bed.picket@1" }), FRAME_SIZE);
  assert.deepEqual(frameSizeFor({ template: "bed.platform@1" }), FRAME_SIZE);
  assert.deepEqual(frameSizeFor({ template: "case.console@1" }), [72, 30, 36]);
  assert.deepEqual(frameSizeFor({ template: "case.bar@1" }), [90, 36, 42]);
  assert.deepEqual(frameSizeFor({ template: "case.carcass@1" }), [90, 36, 42]);
  const d = consoleDesign(), b = designBounds(d);
  for (const view of VIEWS) {
    const cam = viewCamera(framingBox(b, frameSizeFor(d)), view, "front", ASPECT);
    const us = corners(b).map((p) => project(cam, p, ASPECT)[0]);
    const across = (Math.max(...us) - Math.min(...us)) / 2;
    const need = view === "front" || view === "back" ? 0.75 : 0.55;
    assert.ok(across >= need, `${view}: the console is ${(across * 100).toFixed(0)}% of the picture across (needs ${need * 100}%)`);
  }
});

test("a case piece's wood panels keep their board seams (R48a): each plank of a door, a drawer face and a side panel is laid as a board with seams at its edges", { timeout: 540000 }, async (t) => {
  const d = consoleDesign();
  const { parts } = buildDesign(d);
  const planks = parts.filter((p): p is PanelPart => p.shape === "panel" && p.stock === "walnut 3/4");
  assert.ok(planks.length >= 20, `${planks.length} planks`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-planks-test-"));
  try {
    const r = await renderDesign(d, { signal: t.signal, view: "front", out: path.join(dir, "front.png"), width: 2400, samples: 24 });
    for (const p of planks) {
      const laid = r.panels?.[p.id];
      assert.ok(laid, `${p.role}: laid out as a wood panel`);
      // One board per plank part, as wide as the plank: its seams fall on its edges, none down its middle.
      assert.deepEqual([laid.boards, laid.board], [1, p.w], `${p.role} (${p.w} in): laid as ${laid.boards} boards of ${laid.board} in`);
    }
    // As seen: where two 5 in planks of the left door meet, a line darker than the wood beside it.
    const img = readPng(fs.readFileSync(r.out));
    const cam = viewCamera(framingBox(designBounds(d), frameSizeFor(d)), "front", "front", ASPECT);
    const a = parts.find((p) => p.role === "door.L.box1.plank.2") as PanelPart;
    const x = a.place.o[0] + a.w * a.place.x[0], y0 = Math.min(a.place.o[1], a.place.o[1] + 0.75);
    let seam = 0, beside = 0;
    for (let z = a.place.o[2] + 2; z < a.place.o[2] + a.h - 2; z += 0.25) {
      const dark = (xx: number) => Math.min(...[-0.1, -0.05, 0, 0.05, 0.1].map((e) => { const [px, py] = toPx(img, cam, [xx + e, y0, z]); return lumAt(img, px, py); }));
      seam += dark(x); beside += (dark(x - 2.5) + dark(x + 2.5)) / 2;
    }
    assert.ok(seam < beside * 0.85, `the seam between the door's planks is ${((seam / beside) * 100).toFixed(0)}% of the wood beside it (needs under 85%)`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a smaller framing box lights the piece the same (R79): the console framed by its own box is as bright as framed by the bed box", { timeout: 540000 }, async (t) => {
  const d = consoleDesign();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-exposure-test-"));
  try {
    // The median brightness of the piece itself (fully covered pixels): it does
    // not depend on how big the piece is drawn, only on how it is lit.
    const piece = async (frame: Vec3, name: string) => {
      const r = await renderDesign(d, { signal: t.signal, view: "front", out: path.join(dir, `${name}.png`), width: 600, samples: 8, frame });
      const img = readPng(fs.readFileSync(r.out));
      const lum: number[] = [];
      for (let i = 0; i < img.width * img.height; i++) if (img.channels === 4 && img.data[i * 4 + 3] === 255) lum.push(lumAt(img, i % img.width, Math.floor(i / img.width)));
      lum.sort((a, b) => a - b);
      assert.ok(lum.length > 1000, `${name}: ${lum.length} pixels of the piece`);
      return lum[lum.length >> 1]!;
    };
    const bed = await piece(FRAME_SIZE, "bed-box"), own = await piece(frameSizeFor(d), "console-box");
    assert.ok(Math.abs(own / bed - 1) < 0.1, `framed by its own box the console is ${((own / bed) * 100).toFixed(0)}% as bright as framed by the bed box (needs 90% to 110%): the lights do not follow the box`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
