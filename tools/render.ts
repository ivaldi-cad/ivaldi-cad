// Renders a design in Blender, headless (HANDOFF 4.5e, D3): approval pictures
// on a transparent background, lit (R77) on the solid dark backdrop, or staged
// (R27 to R29) in a room, framed from the fixed box so every design comes out
// at the same scale (R79). It also renders a GLB that is not one of
// our designs (a Fusion model from tools/fusion-to-glb.ts, for render tests):
// its customer, item, side and framing box come from the file. --frame states
// a bigger box for a job whose piece does not fit the house box (W x D x H in).
// --look walnut=oak swaps a house look for the render only (render tests, such
// as Client G's bed in oak from the walnut template); the design is untouched.
// --mattress (off by default) lays a plain soft white mattress on a bed, the
// bed's own mattress size, for approval and lit only (Staged has no props, R27
// to R29); its pictures go to their own folder and say "with mattress".
// Usage: node tools/render.ts <design.json | model.glb> [--preset approval|lit|staged] [--view iso-left|front|iso-right|back|all] [--out dir] [--width 2400] [--samples N] [--device auto|gpu|cpu] [--frame WxDxH] [--look walnut=oak] [--mattress] [--keep]
import fs from "node:fs";
import path from "node:path";
import { checkDesign, Refusal } from "@gerarden-cad/core";
import {
  DEFAULT_SAMPLES, DEFAULT_WIDTH, FRAME_SIZE, PRESETS, frameSizeFor, VIEWS, glbExtras, parseFrameSize, parseLookSwap, renderDesign, renderGlb,
  type Device, type Preset, type RenderOptions, type RenderResult, type Vec3, type View,
} from "@gerarden-cad/render";
import { onlyIfBuilt } from "../packages/server/src/solids.ts";

const USAGE = "Usage: node tools/render.ts <design.json | model.glb> [--preset approval|lit|staged] [--view iso-left|front|iso-right|back|all] [--out dir] [--width 2400] [--samples N] [--device auto|gpu|cpu] [--frame WxDxH] [--look walnut=oak] [--mattress] [--keep]";
const args = process.argv.slice(2);
const flags: Record<string, string> = Object.create(null); // so "--__proto__" is an option typed, and refused
const files: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (a === "--keep") flags.keep = "yes";
  else if (a === "--mattress") flags.mattress = "yes";
  else if (a.startsWith("--")) {
    const v = args[++i];
    if (v === undefined) { console.error(`${a} needs a value.\n${USAGE}`); process.exit(2); }
    flags[a.slice(2)] = v;
  } else files.push(a);
}
const unknown = Object.keys(flags).filter((k) => !["preset", "view", "out", "width", "samples", "device", "keep", "frame", "look", "mattress"].includes(k));
if (files.length !== 1 || unknown.length) { console.error((unknown.length ? `Unknown option --${unknown[0]}.\n` : "") + USAGE); process.exit(2); }

const preset = (flags.preset ?? "approval") as Preset;
if (!PRESETS.includes(preset)) { console.error(`No preset "${preset}"; there is: ${PRESETS.join(", ")}.`); process.exit(2); }
const viewArg = flags.view ?? "all";
const views: View[] = viewArg === "all" ? [...VIEWS] : [viewArg as View];
if (!views.every((v) => VIEWS.includes(v))) { console.error(`No view "${viewArg}"; use ${VIEWS.join(", ")} or all.`); process.exit(2); }
const width = Number(flags.width ?? DEFAULT_WIDTH), samples = Number(flags.samples ?? DEFAULT_SAMPLES);
if (!(width >= 64 && width <= 8000) || !(samples >= 1 && samples <= 4096)) { console.error(`Width must be 64 to 8000 px and samples 1 to 4096.\n${USAGE}`); process.exit(2); }
const mattress = flags.mattress === "yes";
if (mattress && preset === "staged") { console.error(`Staged renders have no props (R27 to R29), so no mattress: use --preset approval or lit.
${USAGE}`); process.exit(2); }
const device = (flags.device ?? "auto") as Device;
if (!["auto", "gpu", "cpu"].includes(device)) { console.error(`Device must be auto, gpu or cpu.\n${USAGE}`); process.exit(2); }

let frame: Vec3 | undefined;
try { frame = flags.frame ? parseFrameSize(flags.frame) : undefined; } catch (e) { console.error(`${(e as Error).message}.\n${USAGE}`); process.exit(2); }
let looks: Record<string, string> | undefined;
try { looks = flags.look ? parseLookSwap(flags.look) : undefined; } catch (e) { console.error(`${(e as Error).message}.\n${USAGE}`); process.exit(2); }
const file = files[0]!;
let name: string, box: readonly number[];
let render: (o: RenderOptions) => Promise<RenderResult>;
if (/\.glb$/i.test(file)) {
  const bytes = new Uint8Array(fs.readFileSync(file));
  const x = glbExtras(bytes);
  name = [x.customer, [x.item, x.version].filter(Boolean).join(" ")].filter(Boolean).join(" - ") || path.basename(file, ".glb");
  box = frame ?? (Array.isArray(x.frame) ? (x.frame as number[]) : FRAME_SIZE);
  render = (o) => renderGlb(bytes, { ...o, item: name, ...(frame ? { frame } : {}) });
} else {
  const design = checkDesign(JSON.parse(fs.readFileSync(file, "utf8")));
  try { await onlyIfBuilt(design); } catch (e) { if (!(e instanceof Refusal)) throw e; console.error(e.message); process.exit(2); }
  name = `${design.customer} - ${design.item} ${design.version}`;
  box = frame ?? frameSizeFor(design);
  render = (o) => renderDesign(design, { ...o, ...(frame ? { frame } : {}) });
}
const outDir = path.resolve(flags.out ?? path.join("out", "renders", path.basename(file).replace(/\.design\.json$|\.json$|\.glb$/i, "") + (mattress ? "-mattress" : "")));
const swapped = looks ? `, ${Object.entries(looks).map(([a, b]) => `${a} rendered as ${b}`).join(", ")} (render only)` : "";
console.log(`${name}: ${preset}${mattress ? " with mattress (option)" : ""}, ${views.join(", ")}, ${width} px, ${samples} samples, framing box ${box.join(" x ")} in${swapped} -> ${outDir}`);
let total = 0;
for (const view of views) {
  const out = path.join(outDir, `${name} - ${preset}${mattress ? " with mattress" : ""} - ${view}.png`);
  try {
    const r = await render({ preset, view, out, width, samples, device, keep: flags.keep === "yes", ...(looks ? { looks } : {}), ...(mattress ? { mattress } : {}),
      onWait: (note) => console.log(`  ${view.padEnd(9)} ${note}`) });
    total += r.seconds;
    console.log(`  ${view.padEnd(9)} ${r.width} x ${r.height}  ${r.seconds.toFixed(1)} s (rendering ${r.renderSeconds.toFixed(1)} s on ${r.device})  ${r.out}`);
    if (r.fallback) console.log(`            ${r.fallback}`);
    for (const l of r.leftOut ?? []) console.log(`            Left out: ${l}`);
  } catch (e) {
    console.error(`  ${view}: ${(e as Error).message}`);
    process.exit(1);
  }
}
console.log(`Done: ${views.length} picture${views.length > 1 ? "s" : ""} in ${total.toFixed(1)} s.`);
