// Runs Blender headless to render a design (HANDOFF 4.5e, D3). Blender is a
// separate GPL program on this PC, never linked: we write the GLB and a small
// scene file, and blender/render.py builds the studio, lights and camera.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bedPicket, buildDesign, checkDesign, requireFoldedGeometry, shortened, templateKind, type Design, type PanelPart, type Part } from "@gerarden-cad/core";
import { LOOKS, isSolid, mesh } from "@gerarden-cad/geom";
import { INCH } from "@gerarden-cad/shop";
import { checkFits, FRAME_SIZE, frameSizeFor, framingBox, SENSOR_MM, showSide, viewCamera, type Box, type Side, type Vec3, type View } from "./framing.ts";
import { glbBounds, glbExtras, glbLooks, meshGlb } from "./meshglb.ts";
import { panelBoard, panelJoint, partsBounds, renderMeshes } from "./model.ts";
import { blenderRunning, takeTurn, type TicketBlender } from "./queue.ts";
import { WATCHDOG } from "./watchdog.ts";

/** Where winget put the pinned Blender (docs/phase0/plan-detail.md). */
export const PINNED_BLENDER = "C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe";
export const RENDER_PY = path.resolve(import.meta.dirname, "../blender/render.py");

/**
 * The three presets of HANDOFF 4.5e: approval (transparent, R79), lit (LED and
 * lighting details, R77) and staged (marketing and showpiece shots, R27 to R29).
 */
export type Preset = "approval" | "lit" | "staged";
export const PRESETS: readonly Preset[] = ["approval", "lit", "staged"];

/**
 * Lit (R77): a solid background of RGB 38/43/50 ("dark, but just not black")
 * and an environment of about 600 lx (1000 lx washes LEDs out). The lux are
 * Blender's: radiance times pi times 683 lm/W on a level face.
 */
export const LIT = { background: [38, 43, 50] as [number, number, number], lux: 600 };

/**
 * Staged (R27 to R29): a clean room built by the script, walls Sherwin-Williams
 * Iron Ore (SW 7069, #434341) and ceiling Tricorn Black (SW 6258, #2F2F30), the
 * hex values Sherwin-Williams publishes. High-contrast architectural light with
 * warm accents; no props (so no books, no text, no logos, no windows).
 */
export const STAGED = { wall: 0x434341, ceiling: 0x2f2f30, props: [] as string[] };

/**
 * A render-time look swap, "walnut=oak" or "walnut=oak,pine=walnut": every part
 * of the first look renders in the second. For render tests only (one
 * bed in oak from the walnut template); the design is untouched.
 */
export function parseLookSwap(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const items = text.split(",").map((x) => x.trim()).filter(Boolean);
  if (!items.length) throw new Error(`a look swap is look=look, for example walnut=oak, not "${text}"`);
  for (const it of items) {
    const m = /^([\w-]+)\s*=\s*([\w-]+)$/.exec(it);
    if (!m) throw new Error(`a look swap is look=look, for example walnut=oak, not "${it}"`);
    checkLookSwap({ [m[1]!]: m[2]! });
    if (Object.hasOwn(out, m[1]!)) throw new Error(`the look "${m[1]}" is swapped twice`);
    out[m[1]!] = m[2]!;
  }
  return out;
}

/** Refuses a swap from or to a look that is not a house look. */
export function checkLookSwap(swap: Record<string, string>): Record<string, string> {
  for (const [a, b] of Object.entries(swap)) for (const l of [a, b]) {
    if (!Object.hasOwn(LOOKS, l)) throw new Error(`"${shortened(l)}" is not a house look (${Object.keys(LOOKS).join(", ")})`);
  }
  return swap;
}
export type Device = "auto" | "gpu" | "cpu";

/** Width over height of every render (2400 x 1600 by default). */
export const ASPECT = 1.5;
export const DEFAULT_WIDTH = 2400;
export const DEFAULT_SAMPLES = 128;

export interface RenderOptions {
  preset?: Preset;
  view: View;
  /** The PNG to write. */
  out: string;
  width?: number;
  samples?: number;
  device?: Device;
  /** Keep the GLB and scene file (written next to the PNG) for a look in Blender. */
  keep?: boolean;
  /**
   * The framing box size for this job, inches (width, depth, height), when the
   * piece does not fit FRAME_SIZE. Fixed for the job and stated, never fitted
   * to the piece (R79); a piece outside its box is refused.
   */
  frame?: Vec3;
  /** A render-time look swap (parseLookSwap), for render tests only. */
  looks?: Record<string, string>;
  /**
   * Off by default. A plain soft white block the size of the bed's mattress,
   * sitting on the slats, so Dave can see a bed made up (one Fusion
   * render had one). Approval and Lit only: Staged renders have no
   * props (R27 to R29), so a mattress there is refused.
   */
  mattress?: boolean;
  /**
   * The most each Blender run may take, seconds (RENDER_TIME_LIMIT if not
   * given): past it the watchdog ends Blender and the render fails, saying so.
   */
  timeoutSeconds?: number;
  /** Stops the render (waiting or rendering): Blender is ended, never left running. */
  signal?: AbortSignal;
  /** Told, in plain words, when this render has to wait for another to finish (one Blender at a time on this PC). */
  onWait?: (note: string) => void;
  /** Told when this render has its turn and Blender starts, so a caller that said it was waiting can say it is rendering now. */
  onStart?: () => void;
}

/**
 * The default time limit for one Blender run, seconds: a 2400 px approval view
 * takes about 2 minutes on the graphics card, far longer on the CPU.
 */
export const RENDER_TIME_LIMIT = 1800;

/** How a house look was rendered: the kind of material, and on how many parts. */
export interface LookUse { shader: "wood" | "metal" | "stainless"; parts: number }

export interface RenderResult {
  out: string; width: number; height: number; samples: number;
  /** OPTIX, CUDA or CPU, as Blender reported it. */
  device: string;
  /** Seconds Blender spent rendering the picture (not starting up). */
  renderSeconds: number;
  /** Seconds for the whole job, start to PNG. */
  seconds: number;
  /** Each house look in the picture (after any swap): its material and part count. */
  materials: Record<string, LookUse>;
  /** The environment on a level face, lux (Blender's 683 lm/W), as render.py set it. */
  worldLux?: number;
  /** Staged only: the room as built. */
  room?: { walls: string; ceiling: string; floor: string; props: string[] };
  /** The mattress as rendered (width, length, thickness, inches), when the option was on. */
  mattress?: Vec3;
  /** How many parts got the live-edge treatment (parts the model marks, LookMesh extras). */
  liveEdges?: number;
  /**
   * Set when the graphics card could not render the picture and it was
   * rendered on the CPU instead: what happened, in plain words (deviceFallback).
   */
  fallback?: string;
  /** Seconds spent waiting for other renders to finish first (one Blender at a time on this PC). */
  waitedSeconds?: number;
  /** The last waiting note, when it waited. */
  waitNote?: string;
  /** The framing box this picture was framed by, inches (R79): the job's stated box, else its kind's (frameSizeFor). */
  frame: Vec3;
  /** Bought parts left out of the picture, as the render has no look for them (boughtLeftOut), in plain words. */
  leftOut?: string[];
  /**
   * How each wood panel's boards were laid, by part id, as render.py laid them:
   * the way the grain runs (a unit vector, model frame), how many full boards
   * and how wide, inches (0 boards of 0 in: one slab, no seams).
   */
  panels?: Record<string, { along: Vec3; boards: number; board: number }>;
}

const NO_DEVICE = "no device could render this scene";

/**
 * When Blender did not write the picture: whether that was the graphics card
 * (a device fault, worth a fresh Blender on the CPU) and, if so, what to tell
 * the person, in plain words. A refusal render.py states itself (a file it
 * cannot read or write) is not a device fault: null. Two renders on one card
 * at once (parallel test files, a second render while one runs) can leave
 * the card unable to take a scene: Blender reports an illegal address and
 * every device in that Blender goes with it (8 Dec 2026).
 */
export function deviceFallback(log: string): string | null {
  const said = /^IVALDI FAILED (.+)$/m.exec(log)?.[1]?.trim();
  if (said && said !== NO_DEVICE) return null;
  const faults: string[] = [];
  for (const [, kind, why] of log.matchAll(/^IVALDI DEVICE FAILED (\S+) (.+)$/gm)) {
    if (kind === "CPU") continue;
    // Blender repeats each error; say it once, without its "Error: ".
    const first = why!.split(/\s*Error:\s*/).map((x) => x.trim()).filter(Boolean)[0] ?? why!.trim();
    faults.push(`${kind}: ${first}`);
  }
  const what = faults.length ? faults.join("; ") : "Blender stopped without saying why";
  return `The graphics card could not render this picture (${what}); this happens when another render was using the card at the same time. It was rendered on the CPU instead: the same picture, only slower.`;
}

/** The mattress option's thickness, inches: Fusion's reference mattress (REF Mattress 76x80x10, Client Z v4). */
export const MATTRESS_THICK = 10;

/**
 * Where the mattress option puts the mattress on a bed design, inches: the
 * bed's own mattress size (its template's size table, "King 76 x 80"),
 * MATTRESS_THICK thick, centred on the slats and sitting on them (beds: the
 * bottom of the mattress is flush with the top of the rail), as Fusion's
 * reference mattress sits on Client Z's slats.
 */
export function mattressBox(input: unknown): Box {
  const checked = checkDesign(input);
  if (templateKind(checked.template) !== "bed") throw new Error(`a mattress goes on a bed; ${checked.template} is not one`);
  const { design, parts } = buildDesign(checked);
  const size = (design.params as Record<string, unknown>).size;
  const sizes = bedPicket.SIZES as Record<string, { mattress: string }>;
  const m = typeof size === "string" ? /(\d+(?:\.\d+)?) x (\d+(?:\.\d+)?)$/.exec(sizes[size]?.mattress ?? "") : null;
  if (!m) throw new Error(`no mattress size for a ${String(size)} bed (sizes: ${Object.keys(sizes).join(", ")})`);
  const w = Number(m[1]), l = Number(m[2]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, top = -Infinity;
  for (const p of parts) {
    if (!p.role.startsWith("slat.") || !isSolid(p)) continue;
    const g = mesh(p);
    for (let i = 0; i < g.positions.length; i += 3) {
      x0 = Math.min(x0, g.positions[i]!); x1 = Math.max(x1, g.positions[i]!);
      y0 = Math.min(y0, g.positions[i + 1]!); y1 = Math.max(y1, g.positions[i + 1]!);
      top = Math.max(top, g.positions[i + 2]!);
    }
  }
  if (!Number.isFinite(top)) throw new Error("the bed has no slats to put a mattress on");
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { min: [cx - w / 2, cy - l / 2, top], max: [cx + w / 2, cy + l / 2, top + MATTRESS_THICK] };
}

/** The mattress a GLB states (tools/fusion-to-glb.ts: the model's reference mattress), or undefined. */
function glbMattress(x: Record<string, unknown>): Box | undefined {
  const m = x.mattress as { min?: unknown; max?: unknown } | undefined;
  const ok = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));
  return m && ok(m.min) && ok(m.max) ? { min: m.min, max: m.max } : undefined;
}

const STAGED_MATTRESS = "Staged renders have no props (R27 to R29), so no mattress: use the approval or lit preset";

/** The Blender to use: BLENDER if set, else the pinned install. */
export function findBlender(env: Record<string, string | undefined> = process.env): string {
  const exe = env.BLENDER || PINNED_BLENDER;
  if (!fs.existsSync(exe)) {
    throw new Error(`Blender is not at ${exe}. Renders need Blender 4.5 LTS: install it there, or set BLENDER to where blender.exe is.`);
  }
  return exe;
}

/** The version from `blender --version`, refused unless it is 4.5.x. */
export function checkBlenderVersion(text: string): string {
  const m = /Blender (\d+)\.(\d+)\.(\d+)/.exec(text);
  if (!m) throw new Error(`could not read a Blender version from: ${text.trim().split("\n")[0]}`);
  const v = `${m[1]}.${m[2]}.${m[3]}`;
  if (m[1] !== "4" || m[2] !== "5") throw new Error(`Rendering needs Blender 4.5 (the pinned LTS) but found ${v}. The scripts are written and checked against 4.5 only.`);
  return v;
}

/**
 * How to start this Blender: the program and the words before Blender's own.
 * A BLENDER that is a node script (.mjs, .js, .ts) runs with node: the tests'
 * stand-in Blender (packages/render/test/stub-blender.mjs), so tests that only
 * need a render to start and stop never start the real one.
 */
export function blenderCommand(exe: string): { program: string; pre: string[] } {
  return /\.(m?js|ts)$/i.test(exe) ? { program: process.execPath, pre: [exe] } : { program: exe, pre: [] };
}

let checked: string | undefined;
function blender(): { program: string; pre: string[] } {
  const exe = findBlender();
  const c = blenderCommand(exe);
  if (checked !== exe) {
    const r = spawnSync(c.program, [...c.pre, "--factory-startup", "--version"], { encoding: "utf8", timeout: 60000 });
    if (r.error) throw new Error(`Blender did not say its version: ${r.error.message}`);
    checkBlenderVersion(`${r.stdout ?? ""}${r.stderr ?? ""}`);
    checked = exe;
  }
  return c;
}

const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");

/** How long a watchdog has to end its Blender, after the time limit or a stop, before it is taken to stand still, seconds. Twice this fits in the turn's hold time. */
const WATCHDOG_LATE = 15; // CAD: a waiting time, seconds

/** The longest time limit a timer can hold (2^31 - 1 ms), seconds. */
const LONGEST_LIMIT = Math.floor((2 ** 31 - 1) / 1000) - WATCHDOG_LATE; // CAD: a timer's own limit

/** Once the watchdog has gone, a program Blender left behind can hold its output open: read until it is silent this long, ms, and at most this many times as long. */
const OUTPUT_SILENT = 2000, OUTPUT_LOOKS = 5; // CAD: a waiting time, ms

/**
 * Runs Blender under the watchdog (watchdog.ts): it ends Blender when the time
 * limit is up, or when this program ends or gives up (signal), so no Blender is
 * ever left holding the graphics card with nobody waiting for it. Told the
 * Blender it started (started), for the queue ticket. It always ends (step
 * 2.52), also when the watchdog stands still or its output is held open.
 */
function run(exe: { program: string; pre: string[] }, args: string[], seconds: number, signal: AbortSignal | undefined, started: (b: TicketBlender) => void): Promise<{ code: number | null; log: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [WATCHDOG, String(seconds), exe.program, ...exe.pre, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let log = "", child: TicketBlender | undefined, finished = false, looking: NodeJS.Timeout | undefined;
    p.stdout.on("data", (d) => {
      log += d;
      const pid = child ? undefined : /^IVALDI WATCHDOG STARTED (\d+)\r?\n/m.exec(log)?.[1];
      if (pid) started(child = { pid: Number(pid), image: path.basename(exe.program) });
    });
    p.stderr.on("data", (d) => (log += d));
    // The watchdog stands still: do its work. First hear what has happened already, if this program was the one that stood still.
    const late = () => setImmediate(() => {
      if (p.exitCode !== null || p.signalCode !== null) return;
      const runs = !!child && blenderRunning(child);
      finished = !!child && !runs;
      if (!finished) log += `\nIVALDI WATCHDOG ${signal?.aborted ? "STOPPED" : "TIME UP"}\n`;
      if (runs) try { process.kill(child!.pid, "SIGKILL"); } catch { /* it has just gone */ }
      p.kill("SIGKILL");
    });
    let timer = setTimeout(late, (seconds + WATCHDOG_LATE) * 1000); // CAD: seconds to ms
    // Closing the watchdog's pipe is how to stop the render.
    const stop = () => {
      p.stdin.end();
      clearTimeout(timer);
      timer = setTimeout(late, WATCHDOG_LATE * 1000); // CAD: seconds to ms
    };
    signal?.addEventListener("abort", stop, { once: true });
    const over = () => { clearTimeout(timer); signal?.removeEventListener("abort", stop); };
    p.stdin.on("error", () => { /* the watchdog has gone already */ });
    p.on("error", (e) => { over(); reject(e); });
    p.on("exit", () => {
      over();
      let heard = log.length, looks = 0;
      // Each look comes after the pipes were read once more, so words already said are never cut off.
      looking = setInterval(() => setImmediate(() => {
        if (log.length === heard || ++looks >= OUTPUT_LOOKS) { p.stdout.destroy(); p.stderr.destroy(); }
        heard = log.length;
      }), OUTPUT_SILENT);
    });
    p.on("close", (code) => {
      clearInterval(looking);
      // Blender had ended by itself before its watchdog was ended: its own last word tells how.
      resolve({ code: finished && /^IVALDI WROTE /m.test(log) ? 0 : code, log });
    });
  });
}

function stoppedWords(signal?: AbortSignal): string {
  const why = signal?.reason instanceof Error ? signal.reason.message : signal?.reason ? String(signal.reason) : "its caller gave up";
  return `The render was stopped: ${why}.`;
}

/** Why a Blender run the watchdog ended was ended, in plain words, or null if it was not. */
function watchdogEnded(log: string, seconds: number, signal?: AbortSignal): string | null {
  if (/^IVALDI WATCHDOG TIME UP/m.test(log)) {
    return `Blender ran past its time limit (${seconds} s) and was stopped, so nothing was written. The graphics card may be stuck: see whether another Blender is running.`;
  }
  if (/^IVALDI WATCHDOG STOPPED/m.test(log)) return stoppedWords(signal);
  const cannot = /^IVALDI WATCHDOG CANNOT START (.+)$/m.exec(log)?.[1];
  return cannot ? `Blender could not be started: ${cannot.trim()}` : null;
}

/** Renders one view of a design to a PNG, with Blender's Cycles. */
export async function renderDesign(input: unknown, o: RenderOptions): Promise<RenderResult> {
  if (o.mattress && o.preset === "staged") throw new Error(STAGED_MATTRESS);
  const { parts, design } = buildDesign(input);
  return renderParts(parts, design, o);
}

/** Bought parts the render cannot show (no house look for them), in plain words. */
export function boughtLeftOut(parts: readonly Part[]): string[] {
  return renderMeshes(parts).leftOut;
}

/** The render model of a design's parts, the GLB Blender reads: the solids and the bought parts that show (model.ts). */
export function partsGlb(parts: readonly Part[], name: string): Uint8Array {
  requireFoldedGeometry(parts);
  return meshGlb(renderMeshes(parts).meshes, name, LOOKS);
}

/**
 * Renders the parts of a design, as renderDesign does with buildDesign's: for a
 * part the templates do not make yet (a solid slab top, say), changed in a copy.
 */
export async function renderParts(parts: readonly Part[], design: Design, o: RenderOptions): Promise<RenderResult> {
  if (o.mattress && o.preset === "staged") throw new Error(STAGED_MATTRESS);
  const leftOut = boughtLeftOut(parts);
  const r = await renderModel(partsGlb(parts, `${design.item} ${design.version}`), {
    item: `${design.customer} - ${design.item} ${design.version}`,
    bounds: partsBounds(parts), side: showSide(design), panels: panelLayout(parts),
    ...(o.mattress ? { mattress: mattressBox(design) } : {}),
  }, { ...o, frame: o.frame ?? frameSizeFor(design) });
  return leftOut.length ? { ...r, leftOut } : r;
}

/**
 * What the renderer needs to lay planks on a panel part, which the GLB holds
 * as one box: its plane (place x and y, unit vectors in the model frame), size
 * and grain (R48, R48a, R20), keyed by part id (the GLB node's extras id).
 */
export interface PanelLayout { w: number; h: number; x: Vec3; y: Vec3; grain: string; mirrored: boolean; plank: number; joint: "glued" | "eased" }
export function panelLayout(parts: readonly Part[]): Record<string, PanelLayout> {
  const out: Record<string, PanelLayout> = {};
  for (const p of parts) if (p.shape === "panel") {
    const q = p as PanelPart;
    out[q.id] = { w: q.w, h: q.h, x: [...q.place.x] as Vec3, y: [...q.place.y] as Vec3, grain: q.grain, mirrored: q.mirrored, plank: panelBoard(q.stock), joint: panelJoint(q.stock) };
  }
  return out;
}

/** What a render of an existing GLB needs besides the file, when the file does not say. */
export interface GlbJob {
  /** "<customer> - <item> <version>", for the scene file. */
  item?: string;
  /** The side the customer stands on (a bed: "back", the foot). */
  side?: Side;
}

/**
 * Renders one view of an existing GLB (one we wrote: metres, Y up, flat mesh
 * nodes, materials named after the house looks), for geometry that is not one
 * of our designs, such as a Fusion model in a render test. The item, side and
 * framing box come from the options, else from the file's extras (written by
 * tools/fusion-to-glb.ts), else the defaults (the front, FRAME_SIZE).
 */
export async function renderGlb(file: string | Uint8Array, o: RenderOptions & GlbJob): Promise<RenderResult> {
  const bytes = typeof file === "string" ? new Uint8Array(fs.readFileSync(file)) : file;
  const x = glbExtras(bytes);
  const side = o.side ?? (x.side === "back" || x.side === "front" ? x.side : "front");
  const frame = o.frame ?? (Array.isArray(x.frame) ? (x.frame as Vec3) : undefined);
  const item = o.item ?? [x.customer, [x.item, x.version].filter(Boolean).join(" ")].filter(Boolean).join(" - ");
  const bad = glbLooks(bytes).filter((l) => !Object.hasOwn(LOOKS, l));
  if (bad.length) throw new Error(`the GLB uses ${bad.map((l) => `"${l}"`).join(", ")}, not house looks (${Object.keys(LOOKS).join(", ")})`);
  if (o.mattress && o.preset === "staged") throw new Error(STAGED_MATTRESS);
  const mattress = o.mattress ? glbMattress(x) : undefined;
  if (o.mattress && !mattress) throw new Error("this model states no mattress, so the mattress option has nothing to show (tools/fusion-to-glb.ts keeps a Fusion model's reference mattress)");
  return renderModel(bytes, { item: item || "model", bounds: glbBounds(bytes), side, ...(mattress ? { mattress } : {}) }, { ...o, ...(frame ? { frame } : {}) });
}

async function renderModel(model: Uint8Array, job: { item: string; bounds: Box; side: Side; panels?: Record<string, PanelLayout>; mattress?: Box }, o: RenderOptions): Promise<RenderResult> {
  const t0 = performance.now();
  const preset = o.preset ?? "approval";
  if (!PRESETS.includes(preset)) throw new Error(`no render preset "${preset}"; there is: ${PRESETS.join(", ")}`);
  // Never a prop in Staged (R27 to R29), whoever asks.
  if (job.mattress && preset === "staged") throw new Error(STAGED_MATTRESS);
  const swap = checkLookSwap({ ...(o.looks ?? {}) });
  const width = o.width ?? DEFAULT_WIDTH, height = Math.round(width / ASPECT), samples = o.samples ?? DEFAULT_SAMPLES;
  const limit = o.timeoutSeconds ?? RENDER_TIME_LIMIT;
  if (!(limit > 0 && limit <= LONGEST_LIMIT)) throw new Error(`The time limit of a render must be more than 0 and at most ${LONGEST_LIMIT} seconds, not ${limit}.`);
  const box = framingBox(job.bounds, o.frame);
  checkFits(job.bounds, box);
  // The mattress is framed by the same fixed box: it must fit it too (R79).
  if (job.mattress) checkFits(job.mattress, box);
  // Refused at once when there is no Blender; its version is asked in this render's turn (below).
  findBlender();
  const cam = viewCamera(box, o.view, job.side, width / height);
  const m = (v: Vec3) => v.map((x) => x * INCH);

  const out = path.resolve(o.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const work = o.keep ? path.dirname(out) : fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-render-"));
  const stem = o.keep ? path.basename(out, ".png") : "model";
  const glbFile = path.join(work, `${stem}.glb`), sceneFile = path.join(work, `${stem}.scene.json`);
  fs.writeFileSync(glbFile, model);
  // Everything Blender needs besides the GLB. Metres, Z up (Blender's frame,
  // which is the model's frame scaled). The looks are the house looks from
  // geom, so the 3D view, the GLB and the render share one source.
  fs.writeFileSync(sceneFile, JSON.stringify({
    item: job.item,
    width, height,
    camera: { eye: m(cam.eye), target: m(cam.target), up: cam.up, lens: cam.lens, orthoScale: cam.orthoScale * INCH, sensor: SENSOR_MM, shiftX: cam.shiftX, shiftY: cam.shiftY },
    frame: { min: m(box.min), max: m(box.max) },
    // The box the lights were set for (the bed box, R79), its diagonal in metres:
    // render.py scales the lights' watts to the box in use, so exposure never changes with it.
    light_ref: Math.hypot(...m(FRAME_SIZE)),
    bounds: { min: m(job.bounds.min), max: m(job.bounds.max) },
    side: job.side,
    preset: {
      name: preset,
      lit: { background: LIT.background, lux: LIT.lux },
      staged: { wall: hex(STAGED.wall), ceiling: hex(STAGED.ceiling), props: STAGED.props },
    },
    swap,
    // Panel parts, by GLB node id: inches and unit vectors in the model frame.
    panels: job.panels ?? {},
    // The mattress option (off unless asked; never Staged): a box, metres.
    mattress: job.mattress ? { min: m(job.mattress.min), max: m(job.mattress.max) } : null,
    looks: Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, { color: hex(v.color), metalness: v.metalness, roughness: v.roughness }])),
  }, null, 2) + "\n");

  // One Blender at a time on this PC: wait for this render's turn (queue.ts).
  // It may hold the card for a graphics card run and a CPU one after it.
  let turn: Awaited<ReturnType<typeof takeTurn>> | undefined;
  try {
    turn = await takeTurn({ what: `${job.item}, ${o.view}`, holdSeconds: 2 * limit + 60, ...(o.signal ? { signal: o.signal } : {}), ...(o.onWait ? { onWait: o.onWait } : {}) });
    // Asking Blender its version starts a Blender too: only in this render's turn.
    const exe = blender();
    o.onStart?.();
    const held = turn;
    const attempt = async (device: Device) => {
      if (o.signal?.aborted) throw new Error(stoppedWords(o.signal));
      // A render that stalled so long its turn was cleared and given to
      // another never starts a second Blender beside that one's (QA M27).
      if (!held.stillHeld()) throw new Error("This render lost its turn on the graphics card (it stalled so long that another render was let go first), so Blender was not started: run it again.");
      // The Blender's number goes in the queue ticket: the card is held while it runs, whatever happens to this program.
      const r = await run(exe, ["-b", "--factory-startup", "-noaudio", "-P", RENDER_PY, "--",
        glbFile, preset, o.view, out, "--scene", sceneFile, "--samples", String(samples), "--device", device], limit, o.signal,
        (b) => held.running(b.pid, b.image));
      const ended = watchdogEnded(r.log, limit, o.signal);
      if (ended) throw new Error(ended);
      return r;
    };
    let device = o.device ?? "auto";
    fs.rmSync(out, { force: true });
    let r = await attempt(device);
    // A GPU that dies outright (out of memory, a driver fault) takes Blender
    // down with it, and one that faults (an illegal address, when another
    // render has the card) leaves no device in that Blender able to render:
    // either way, go on in a fresh Blender on the CPU and say so. A refusal
    // render.py states itself (a bad file, a save error) is not a device
    // fault: no retry.
    let fallback: string | null = null;
    if ((r.code !== 0 || !fs.existsSync(out)) && device !== "cpu" && (fallback = deviceFallback(r.log))) {
      device = "cpu";
      r = await attempt(device);
    }
    if (r.code !== 0 || !fs.existsSync(out)) {
      const said = /^IVALDI FAILED (.+)$/m.exec(r.log)?.[1]?.trim();
      const tail = r.log.trim().split(/\r?\n/).slice(-15).join("\n");
      throw new Error(said ? `Blender could not render: ${said}` : `Blender did not write ${out} (exit ${r.code}). Its last words:\n${tail}`);
    }
    const used = [...r.log.matchAll(/^IVALDI DEVICE (?!FAILED)(.+)$/gm)].map((x) => x[1]!.trim());
    const dev = used.at(-1) ?? "unknown";
    const secs = Number(/^IVALDI SECONDS ([\d.]+)$/m.exec(r.log)?.[1] ?? NaN);
    const said = (k: string) => { const x = new RegExp(`^IVALDI ${k} (.+)$`, "m").exec(r.log)?.[1]; return x ? JSON.parse(x) : undefined; };
    const lux = /^IVALDI WORLD_LUX ([\d.]+)$/m.exec(r.log)?.[1];
    return {
      out, width, height, samples, device: dev, renderSeconds: secs, seconds: (performance.now() - t0) / 1000,
      frame: [...(o.frame ?? FRAME_SIZE)] as Vec3,
      materials: said("LOOKS") ?? {}, ...(lux ? { worldLux: Number(lux) } : {}), ...(said("ROOM") ? { room: said("ROOM") } : {}),
      ...(said("MATTRESS") ? { mattress: said("MATTRESS") } : {}), liveEdges: Number(said("LIVE_EDGES") ?? 0),
      ...(said("PANELS") ? { panels: said("PANELS") } : {}),
      ...(fallback ? { fallback } : {}),
      ...(turn.note ? { waitedSeconds: turn.waitedSeconds, waitNote: turn.note } : {}),
    };
  } finally {
    turn?.release();
    // A program Blender left behind can hold the folder: it then stays in the temp folder, and what the render came to is still told.
    if (!o.keep) try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* left there */ } // CAD: tries, and ms between them
  }
}
