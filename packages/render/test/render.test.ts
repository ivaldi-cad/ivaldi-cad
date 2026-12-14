// Approval renders (HANDOFF 4.5e, D3). The camera is framed from a fixed
// model-space box (R79): a box, a direction and a lens, never fit-to-view, so
// two designs of different sizes come out at the same scale. That math is
// tested here without Blender. Then one real Blender render of Codey's king,
// small and quick, is read back pixel by pixel. No Blender is a failure, not a
// skip (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import type { Design } from "@gerarden-cad/core";
import {
  FILL, FRAME_SIZE, VIEWS, cameraFor, checkBlenderVersion, designBounds, deviceFallback, findBlender, framingBox, project,
  readPng, renderDesign, showSide, viewCamera, type Box, type Vec3,
} from "@gerarden-cad/render";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const design = (k: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `fixtures/beds/codey-${k}-v1r2.design.json`), "utf8")) as Design;
const corners = (b: Box): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
  i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const close = (a: number[], b: number[], eps = 1e-9) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < eps);

test("the framing box is one fixed size, holds a king bed (80 x 85 x 44) with room to spare, and sits on the floor", () => {
  const king = designBounds(design("king"));
  assert.ok(close(sub(king.max, king.min), [80, 85, 44], 1e-6), `king is ${sub(king.max, king.min)}`);
  const b = framingBox(king);
  assert.ok(close(sub(b.max, b.min), FRAME_SIZE), "the box is always FRAME_SIZE");
  assert.equal(b.min[2], 0, "the box stands on the floor (Z up, base at 0)");
  for (let k = 0; k < 3; k++) {
    assert.ok(b.min[k]! <= king.min[k]! && b.max[k]! >= king.max[k]! + 2, `axis ${k}: king inside with at least 2 in over the top and sides`);
    if (k < 2) assert.ok(king.min[k]! - b.min[k]! >= 2, `axis ${k}: at least 2 in each side`);
  }
});

test("a queen and a king get the same camera relative to their box: the same scale on the page", () => {
  const kb = framingBox(designBounds(design("king"))), qb = framingBox(designBounds(design("queen")));
  assert.ok(close(sub(kb.max, kb.min), sub(qb.max, qb.min)), "same box size");
  for (const v of VIEWS) {
    const k = viewCamera(kb, v, "back", 1.5), q = viewCamera(qb, v, "back", 1.5);
    assert.ok(close(sub(k.eye, k.target), sub(q.eye, q.target), 1e-9), `${v}: same eye offset`);
    assert.equal(k.lens, q.lens, `${v}: same lens`);
    assert.equal(k.orthoScale, q.orthoScale, `${v}: same parallel width`);
    assert.ok(close([k.shiftX, k.shiftY], [q.shiftX, q.shiftY]), `${v}: same shift`);
  }
  // The same box gives the very same camera, whatever is inside it.
  const box: Box = { min: [0, 0, 0], max: [10, 20, 30] };
  for (const lens of [50, "ortho"] as const) {
    assert.deepEqual(cameraFor(box, [1, -1, 0.5], lens, 1.5), cameraFor({ min: [0, 0, 0], max: [10, 20, 30] }, [1, -1, 0.5], lens, 1.5));
  }
  // Front and back are parallel views, like the elevations on the drawings.
  assert.ok(viewCamera(kb, "front", "back", 1.5).orthoScale > 0 && viewCamera(kb, "iso-left", "back", 1.5).lens > 0);
});

test("every corner of the box lands inside the picture with a margin, and the box fills FILL of it", () => {
  const b = framingBox(designBounds(design("king")));
  for (const v of VIEWS) for (const aspect of [1.5, 1, 16 / 9]) {
    const cam = viewCamera(b, v, "back", aspect);
    const pts = corners(b).map((p) => project(cam, p, aspect));
    for (const [x, y] of pts) assert.ok(Math.abs(x) <= FILL + 1e-9 && Math.abs(y) <= FILL + 1e-9, `${v} ${aspect}: corner at ${x}, ${y} is in the margin or outside`);
    const edge = Math.max(...pts.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
    assert.ok(edge > FILL - 1e-6, `${v} ${aspect}: the box should reach the margin (${edge})`);
  }
  // R79 asks only that the box is in the picture: no more empty space round it
  // than a thin margin (Dave's render check, 8 Dec 2026: beds looked small next
  // to Fusion's hand framing), and never so little that the box touches an edge.
  assert.ok(FILL >= 0.94 && FILL <= 0.96, `the box fills ${FILL} of the picture: 2 to 3% margin each side`);
});

test("a king fills the picture the way R79 allows: at least 85% of the width straight on, 70% at three-quarter", () => {
  const d = design("king"), b = designBounds(d), box = framingBox(b);
  const spread = (v: (typeof VIEWS)[number]) => {
    const cam = viewCamera(box, v, showSide(d), 1.5);
    const xs = corners(b).map((p) => project(cam, p, 1.5)[0]);
    return (Math.max(...xs) - Math.min(...xs)) / 2;
  };
  for (const v of ["front", "back"] as const) assert.ok(spread(v) >= 0.85, `${v}: the king spans ${(spread(v) * 100).toFixed(1)}% of the width`);
  for (const v of ["iso-left", "iso-right"] as const) assert.ok(spread(v) >= 0.7, `${v}: the king spans ${(spread(v) * 100).toFixed(1)}% of the width`);
});

test("views point the right way: front from Y = 0, back from behind, isos from above on the side the customer sees", () => {
  const b = framingBox(designBounds(design("king")));
  // A bed's front (Y = 0) is its head end; the customer sees it from the foot.
  assert.equal(showSide(design("king")), "back");
  assert.equal(showSide({ ...design("king"), template: "case.base@1" }), "front");
  const cam = (v: (typeof VIEWS)[number], side: "front" | "back") => viewCamera(b, v, side, 1.5);
  for (const side of ["front", "back"] as const) {
    const f = cam("front", side), bk = cam("back", side);
    assert.ok(f.eye[1] < f.target[1] && Math.abs(f.eye[0] - f.target[0]) < 1e-9, "front: straight on from Y = 0");
    assert.ok(bk.eye[1] > bk.target[1] && Math.abs(bk.eye[0] - bk.target[0]) < 1e-9, "back: straight on from behind");
    const l = cam("iso-left", side), r = cam("iso-right", side);
    for (const c of [l, r]) {
      assert.ok(c.eye[2] > c.target[2] + 1, "isos look down on the piece");
      assert.ok(side === "back" ? c.eye[1] > c.target[1] : c.eye[1] < c.target[1], "isos stand on the customer's side");
    }
    // Facing a case from its front, left is -X; facing a bed from its foot
    // (looking toward -Y), left is +X.
    if (side === "front") assert.ok(l.eye[0] < l.target[0] && r.eye[0] > r.target[0], "case: iso-left from -X");
    else assert.ok(l.eye[0] > l.target[0] && r.eye[0] < r.target[0], "bed: iso-left from +X");
  }
});

test("only Blender 4.5 is accepted, refused in plain words otherwise", () => {
  assert.equal(checkBlenderVersion("Blender 4.5.10 LTS\n\tbuild date: 2025-12-01"), "4.5.10");
  assert.throws(() => checkBlenderVersion("Blender 4.2.3 LTS"), /needs Blender 4\.5.*found 4\.2\.3/);
  assert.throws(() => checkBlenderVersion("Blender 5.0.0"), /needs Blender 4\.5/);
  assert.throws(() => checkBlenderVersion("not blender at all"), /could not read/);
  assert.throws(() => findBlender({ BLENDER: path.join(os.tmpdir(), "no-such-blender.exe") }), /Blender is not at/);
});

test("the PNG reader reads back a file it did not write itself (RGBA, every filter type)", () => {
  // A 3 x 2 RGBA image, rows filtered None and Paeth.
  const raw = Buffer.from([0, 255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 4, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t: string, d: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(d.length); h.write(t, 4, "latin1"); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([h.subarray(4), d]))); return Buffer.concat([h, d, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(3, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  const img = readPng(png);
  assert.equal(img.width, 3); assert.equal(img.height, 2); assert.equal(img.channels, 4);
  assert.deepEqual([...img.data.subarray(0, 12)], [255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0]);
  // Paeth row: each byte plus its predictor.
  assert.deepEqual([...img.data.subarray(12, 16)], [255 + 1 & 255, 2, 3, 4 + 255 & 255]);
});

test("a real Blender render of Codey's king: transparent, framed, and gold reads as gold", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-render-test-"));
  const out = path.join(dir, "king-iso.png");
  try {
    const r = await renderDesign(design("king"), { signal: t.signal, preset: "approval", view: "iso-right", out, width: 480, samples: 12 });
    assert.ok(fs.existsSync(out), "the PNG was written");
    const img = readPng(fs.readFileSync(out));
    assert.equal(img.width, 480); assert.equal(img.height, 320);
    assert.equal(img.channels, 4, "the PNG has an alpha channel");
    const px = (x: number, y: number) => img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4);
    for (const [x0, y0] of [[0, 0], [img.width - 6, 0], [0, img.height - 6], [img.width - 6, img.height - 6]]) {
      for (let y = y0!; y < y0! + 6; y++) for (let x = x0!; x < x0! + 6; x++) assert.equal(px(x, y)[3], 0, `corner pixel ${x}, ${y} is not transparent`);
    }
    // The bed itself: fully opaque pixels (the shadow on the floor is part see-through).
    let solid = 0, gold = 0, minX = img.width, maxX = 0, minY = img.height, maxY = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const [R, G, B, A] = px(x, y) as unknown as number[];
      if (A! < 250) continue;
      solid++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      const mx = Math.max(R!, G!, B!), mn = Math.min(R!, G!, B!);
      if (mx < 40 || mx === mn) continue;
      const h = mx === R ? (60 * (G! - B!)) / (mx - mn) : mx === G ? 120 + (60 * (B! - R!)) / (mx - mn) : 240 + (60 * (R! - G!)) / (mx - mn);
      const hue = (h + 360) % 360, sat = (mx - mn) / mx;
      if (hue >= 30 && hue <= 55 && sat >= 0.3) gold++;
    }
    const share = solid / (img.width * img.height);
    assert.ok(share > 0.08 && share < 0.6, `the bed covers ${(share * 100).toFixed(1)}% of the frame`);
    assert.ok((maxX - minX) / img.width > 0.5 && (maxY - minY) / img.height > 0.5, `the bed spans ${maxX - minX} x ${maxY - minY} px`);
    assert.ok(gold / solid > 0.15, `gold pixels: ${gold} of ${solid}`);
    assert.ok(r.seconds > 0 && /^(OPTIX|CUDA|CPU)/.test(r.device), `device ${r.device}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A render on the processor uses OpenImageDenoise (the PC's graphics card uses OptiX's denoiser instead), and Cycles
// lets it lay a faint alpha, up to 12 of 255, over background nothing covers (found 13 Dec 2026 in the cloud, where
// there is no graphics card). Forced to the CPU here so the PC tests that path too. The floor shadow must stay whole:
// clearing every pixel the raw render left empty punched about 700 pinholes in it; a whole one has about 14 (the gaps
// between slats seen through to the floor).
test("a render on the processor keeps the empty background exactly clear and the floor shadow whole", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-render-cpu-"));
  const out = path.join(dir, "king-iso-cpu.png");
  try {
    const r = await renderDesign(design("king"), { signal: t.signal, preset: "approval", view: "iso-right", out, width: 480, samples: 12, device: "cpu" });
    assert.equal(r.device, "CPU");
    const img = readPng(fs.readFileSync(out));
    const alpha = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]!;
    for (const [x0, y0] of [[0, 0], [img.width - 6, 0], [0, img.height - 6], [img.width - 6, img.height - 6]]) {
      for (let y = y0!; y < y0! + 6; y++) for (let x = x0!; x < x0! + 6; x++) assert.equal(alpha(x, y), 0, `corner pixel ${x}, ${y} is not clear`);
    }
    let pinholes = 0;
    for (let y = 1; y < img.height - 1; y++) for (let x = 1; x < img.width - 1; x++) {
      if (alpha(x, y) !== 0) continue;
      let around = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && alpha(x + dx, y + dy) > 0) around++;
      if (around === 8) pinholes++;
    }
    assert.ok(pinholes < 100, `${pinholes} clear pixels inside the shadow: it is full of holes`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Two renders on one graphics card at once (parallel test files, or a second
// render while one runs) can leave the card unable to take a scene: Blender
// reports an illegal address and no device in that Blender can render after
// it (8 Dec 2026, a full npm test and a render of Codey's queen from the back,
// both "no device could render this scene"). Blender's own words, that day:
const GPU_FAULT_LOG = [
  "IVALDI DEVICE OPTIX (NVIDIA GeForce GTX 1650 Ti with Max-Q Design)",
  "IVALDI DENOISER optix",
  "Error: Illegal address in CUDA queue copy_from_device (integrator_intersect_closest integrator_queued_paths_array)",
  "IVALDI DEVICE FAILED OPTIX Error: Illegal address in CUDA queue copy_from_device (integrator_intersect_closest integrator_queued_paths_array) Error: Illegal address in CUDA queue copy_from_device (integrator_intersect_closest integrator_queued_paths_array)",
  "IVALDI DEVICE CUDA (NVIDIA GeForce GTX 1650 Ti with Max-Q Design)",
  "IVALDI DENOISER oidn-cpu",
  "Error: Failed to retain CUDA context (Illegal address)",
  "IVALDI DEVICE FAILED CUDA Error: Failed to retain CUDA context (Illegal address) Error: Failed to retain CUDA context (Illegal address)",
  "IVALDI FAILED no device could render this scene",
].join("\n");

test("a graphics card that cannot take the scene is a device fault, told in plain words; a refusal render.py states is not", () => {
  const note = deviceFallback(GPU_FAULT_LOG);
  assert.ok(note, "a device fault");
  assert.match(note!, /^The graphics card could not render this picture/);
  assert.match(note!, /OPTIX: Illegal address in CUDA queue copy_from_device/);
  assert.equal(note!.match(/Illegal address in CUDA queue/g)!.length, 1, "each fault said once");
  assert.match(note!, /another render was using the card/);
  assert.match(note!, /rendered on the CPU instead: the same picture, only slower/);
  // Blender gone without a word (the driver took it down): still a device fault.
  assert.match(deviceFallback("Segmentation fault")!, /The graphics card could not render this picture \(Blender stopped without saying why\)/);
  // A refusal render.py states is about the file, not the card: no fallback.
  assert.equal(deviceFallback("IVALDI FAILED cannot write out.png: Permission denied"), null);
});

test("when the graphics card cannot take the scene, the render goes on on the CPU in a fresh Blender and says so", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-fallback-test-"));
  const out = path.join(dir, "king-front.png");
  // IVALDI_TEST_GPU_FAULT=1 makes render.py fail every GPU the way a real
  // fault does (above), on any machine, GPU or not.
  const was = process.env.IVALDI_TEST_GPU_FAULT;
  process.env.IVALDI_TEST_GPU_FAULT = "1";
  try {
    const r = await renderDesign(design("king"), { signal: t.signal, view: "front", out, width: 160, samples: 4 });
    assert.ok(fs.existsSync(out), "the PNG was written");
    assert.match(r.device, /^CPU/, `rendered on ${r.device}`);
    assert.match(r.fallback ?? "", /^The graphics card could not render this picture \(GPU: Illegal address/);
    assert.match(r.fallback ?? "", /rendered on the CPU instead/);
    const img = readPng(fs.readFileSync(out));
    assert.equal(img.width, 160);
  } finally {
    if (was === undefined) delete process.env.IVALDI_TEST_GPU_FAULT; else process.env.IVALDI_TEST_GPU_FAULT = was;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The queue and the watchdog as a render goes through them, with the tests'
// stand-in Blender (stub-blender.mjs) in a queue of its own: these need a render
// to start, wait and stop, not a picture, and a real Blender here, outside the
// shared queue, would share the graphics card with the real renders in other
// test files (QA M28, 9 Dec 2026). The real Blender goes through the shared
// queue in the tests above (the king read back pixel by pixel, the CPU fall back).
const STUB = path.join(import.meta.dirname, "stub-blender.mjs");
/** The stand-in Blender and a queue of its own for this test; puts both back after. */
const standIn = (dir: string, env: Record<string, string> = {}) => {
  const all: Record<string, string> = { BLENDER: STUB, IVALDI_RENDER_QUEUE: path.join(dir, "queue"), ...env };
  const was = Object.fromEntries(Object.keys(all).map((k) => [k, process.env[k]]));
  Object.assign(process.env, all);
  return () => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
};
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };

test("one Blender at a time on this PC: a second render waits its turn and says so in plain words", { timeout: 120000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-queue-render-test-"));
  const log = path.join(dir, "blenders.log");
  const restore = standIn(dir, { IVALDI_STUB_BLENDER_SECONDS: "1.5", IVALDI_STUB_BLENDER_LOG: log });
  try {
    const notes: string[] = [];
    let second: Promise<Awaited<ReturnType<typeof renderDesign>>> | undefined;
    // The second asks once the first has its turn (its Blender has started), not after a guessed wait.
    const a = await renderDesign(design("king"), {
      view: "front", out: path.join(dir, "a.png"), width: 160, samples: 4, signal: t.signal,
      onStart: () => {
        second = renderDesign(design("queen"), { view: "back", out: path.join(dir, "b.png"), width: 160, samples: 4, signal: t.signal, onWait: (n) => notes.push(n) });
        second.catch(() => {});
      },
    });
    const b = await second!;
    assert.ok(fs.existsSync(a.out) && fs.existsSync(b.out), "both pictures written");
    assert.equal(a.waitedSeconds, undefined, "the first did not wait for the second");
    assert.ok((b.waitedSeconds ?? 0) > 0, `the second waited ${b.waitedSeconds} s`);
    assert.match(notes[0] ?? "", /^Waiting for another render to finish: Codey Gerarden - Bed King 80x85 v1 r2, front \(rendering since \d\d:\d\d\)\. One Blender at a time on this PC/);
    assert.equal(b.waitNote, notes.at(-1));
    // The two Blenders ran one after the other, never side by side.
    const runs = fs.readFileSync(log, "utf8").trim().split(/\r?\n/).map((l) => l.split(" ")).filter((r) => r[0] !== "version");
    assert.deepEqual(runs.map((r) => r[0]), ["start", "end", "start", "end"], `one Blender at a time: ${JSON.stringify(runs)}`);
    assert.equal(runs[0]![1], runs[1]![1]); assert.equal(runs[2]![1], runs[3]![1]);
    assert.deepEqual(fs.readdirSync(path.join(dir, "queue")), [], "both turns given back");
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a render waiting for its turn starts no Blender at all, not even to ask its version", { timeout: 120000 }, async (t) => {
  // The version check is a Blender too: run before the turn, it ran beside the
  // Blender holding the card (seen 9 Dec 2026, QA M28).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-version-render-test-"));
  const log = path.join(dir, "blenders.log");
  // A stand-in at a path of its own: this program has not asked its version yet.
  const exe = path.join(dir, "blender-copy.mjs");
  fs.copyFileSync(STUB, exe);
  const restore = standIn(dir, { BLENDER: exe, IVALDI_STUB_BLENDER_LOG: log });
  const queue = path.join(dir, "queue");
  fs.mkdirSync(queue);
  const holder = path.join(queue, "000000000000000-000000-holder.json");
  const now = Date.now();
  fs.writeFileSync(holder, JSON.stringify({ pid: process.pid, what: "a test holding the card", since: now, held: now, until: now + 600e3 }));
  try {
    let whileWaiting: string | undefined;
    const r = await renderDesign(design("king"), {
      view: "front", out: path.join(dir, "a.png"), width: 160, samples: 4, signal: t.signal,
      onWait: () => {
        if (whileWaiting !== undefined) return;
        whileWaiting = fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
        fs.unlinkSync(holder);
      },
    });
    assert.equal(whileWaiting, "", "a Blender ran while this render waited for its turn");
    assert.ok(fs.existsSync(r.out));
    assert.deepEqual(fs.readFileSync(log, "utf8").trim().split(/\r?\n/).map((l) => l.split(" ")[0]), ["version", "start", "end"], "the version asked in its turn, then the render");
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a render's ticket names its Blender while it runs, so the card stays held whatever happens to the program that asked", { timeout: 120000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-ticket-render-test-"));
  const log = path.join(dir, "blenders.log");
  const restore = standIn(dir, { IVALDI_STUB_BLENDER_SECONDS: "600", IVALDI_STUB_BLENDER_LOG: log });
  const ac = new AbortController();
  t.signal.addEventListener("abort", () => ac.abort(t.signal.reason), { once: true });
  try {
    const done = renderDesign(design("king"), { view: "front", out: path.join(dir, "a.png"), width: 160, samples: 4, signal: ac.signal });
    done.catch(() => {});
    const queue = path.join(dir, "queue");
    const ticket = () => { try { const [f] = fs.readdirSync(queue); return f ? JSON.parse(fs.readFileSync(path.join(queue, f), "utf8")) as { pid: number; held?: number; blender?: { pid: number; image: string } } : undefined; } catch { return undefined; } };
    const end = Date.now() + 60000;
    // The ticket names the Blender as it starts; the stand-in notes its own start a moment later.
    const startLine = () => (fs.existsSync(log) ? /^start (\d+)/m.exec(fs.readFileSync(log, "utf8"))?.[1] : undefined);
    while (!(ticket()?.blender && startLine()) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
    const tk = ticket();
    assert.ok(tk?.held && tk.blender, `the ticket holds the card and names its Blender: ${JSON.stringify(tk)}`);
    assert.equal(tk.pid, process.pid);
    assert.equal(tk.blender.image, path.basename(process.execPath), "the stand-in runs as node");
    const started = Number(/^start (\d+)/m.exec(fs.readFileSync(log, "utf8"))?.[1]);
    assert.equal(tk.blender.pid, started, "the Blender named is the one running");
    assert.ok(alive(started));
    ac.abort(new Error("the test left"));
    await assert.rejects(done, /^Error: The render was stopped: the test left\.$/);
    assert.deepEqual(fs.readdirSync(queue), [], "the turn given back once its Blender had gone");
    assert.ok(!alive(started), "its Blender ended");
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a render past its time limit, or stopped by its caller, ends Blender and says so", { timeout: 120000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-watchdog-render-test-"));
  // A Blender that would take ten minutes.
  const restore = standIn(dir, { IVALDI_STUB_BLENDER_SECONDS: "600" });
  try {
    const t0 = Date.now();
    await assert.rejects(renderDesign(design("king"), { view: "iso-right", out: path.join(dir, "slow.png"), width: 2400, samples: 4096, timeoutSeconds: 3, device: "cpu", signal: t.signal }),
      /^Error: Blender ran past its time limit \(3 s\) and was stopped, so nothing was written\./);
    assert.ok(!fs.existsSync(path.join(dir, "slow.png")), "nothing written");
    const ac = new AbortController();
    const done = renderDesign(design("king"), { view: "iso-right", out: path.join(dir, "stopped.png"), width: 2400, samples: 4096, device: "cpu", signal: ac.signal, onStart: () => setTimeout(() => ac.abort(new Error("Dave closed the page")), 1000) });
    await assert.rejects(done, /^Error: The render was stopped: Dave closed the page\.$/);
    assert.ok(Date.now() - t0 < 90000, "both ended promptly, not after a whole render");
    assert.deepEqual(fs.readdirSync(path.join(dir, "queue")), [], "both turns given back");
  } finally {
    restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
