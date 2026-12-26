// A stand-in for Blender, for tests that need a render to start, wait or stop
// but not a real picture (QA M28, 9 Dec 2026: such tests started the real
// Blender in a queue of their own, beside renders in the shared queue, two
// Blenders on one graphics card). Set BLENDER to this file: the render package
// runs a BLENDER that is a node script with node (blenderCommand).
//
// It does what render.py does as the render package calls it:
//   stub-blender.mjs --factory-startup --version
//   stub-blender.mjs -b --factory-startup -noaudio -P render.py -- <glb> <preset> <view> <out.png>
//     --scene <scene.json> --samples <n> --device <auto|gpu|cpu>
// It reads the scene file for the size, writes a transparent PNG of that size
// with a block in the middle, and says what render.py says on stdout.
//
//   IVALDI_STUB_BLENDER_SECONDS  how long it "renders" before writing, seconds (default 0.2)
//   IVALDI_STUB_BLENDER_LOG      a file it adds "version", "start" and "end" lines to (each with its
//                                pid and the time, ms), so a test can see when each ran
import fs from "node:fs";
import zlib from "node:zlib";

const args = process.argv.slice(2);
const log = process.env.IVALDI_STUB_BLENDER_LOG;
const note = (what) => { if (log) fs.appendFileSync(log, `${what} ${process.pid} ${Date.now()}\n`); };
if (args.includes("--version")) {
  note("version");
  console.log("Blender 4.5.3 LTS (a stand-in for tests: packages/render/test/stub-blender.mjs)");
  process.exit(0);
}
note("start");
const say = (...a) => console.log("IVALDI", ...a);
const rest = args.slice(args.indexOf("--") + 1);
const [glb, preset, view, out] = rest;
const flag = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
if (!glb || !preset || !view || !out || !fs.existsSync(glb)) {
  console.log(`IVALDI FAILED the stand-in Blender was not given a model, preset, view and picture: ${rest.join(" ")}`);
  process.exit(1);
}
const scene = JSON.parse(fs.readFileSync(flag("--scene"), "utf8"));
const width = scene.width, height = scene.height;

/** An 8-bit RGBA PNG: transparent, with a grey block in the middle third. */
function png(w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < w / 3 || x >= (2 * w) / 3 || y < h / 3 || y >= (2 * h) / 3) continue;
    raw.set([128, 128, 128, 255], y * (w * 4 + 1) + 1 + x * 4);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
    return Buffer.concat([len, t, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const seconds = Number(process.env.IVALDI_STUB_BLENDER_SECONDS ?? 0.2);
const t0 = Date.now();
setTimeout(() => {
  say("DEVICE", "CPU");
  fs.writeFileSync(out, png(width, height));
  say("SECONDS", ((Date.now() - t0) / 1000).toFixed(2));
  say("LOOKS", JSON.stringify({}));
  say("LIVE_EDGES", "0");
  say("WROTE", out);
  note("end");
  // No process.exit here: Node on a busy Windows computer can stand still inside it (step 2.53). Nothing is left to do, so it ends by itself.
}, seconds * 1000);
