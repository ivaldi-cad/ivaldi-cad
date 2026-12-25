// The cover picture (sheet 1) of a design: a PNG of the piece seen from the
// front-left-above, shaded, on the light grey-blue gradient of the shop's
// Fusion covers, at the golden's pixel size. Drawn by three.js (the app's
// renderer) in Playwright's headless Chromium, with software WebGL, so it runs
// on any PC and in the tests without a graphics card. Making the picture is
// kept apart from placing it on the sheet (cover.ts), so sheet tests need no
// browser.
import fs from "node:fs";
import path from "node:path";
import { buildDesign, Refusal, safeName, templateKind, type Design } from "@gerarden-cad/core";
import { boughtMeshes, isSolid, look, mesh } from "@gerarden-cad/geom";
import { exportName, solidLook, solidMesh, type ShopSolid } from "@gerarden-cad/shop";
import type { Browser, Page } from "playwright";
import type { CoverPart, CoverScene } from "./cover-scene.ts";

type V3 = [number, number, number];
export interface Box { min: V3; max: V3 }

/** Pixel size of the golden's cover picture (an image 2402 x 1601). */
export const COVER_PX = { width: 2402, height: 1601 };

/** The view of the golden cover, fitted to 14 corners of the king read off its
 * picture (1.2 px rms over 2402 x 1601): the camera aims at the middle of the
 * piece's box from this direction, at this many box diagonals, with this
 * vertical field of view. Fusion's home view, in other words. */
export const COVER_VIEW = { toCamera: [0.66941, 0.65691, 0.34694] as V3, diagonals: 1.8178, fov: 22.59 };

/** The background of the golden cover, top to bottom: white to grey-blue,
 * read off its picture every 50 px (fraction of the height, CSS colour). */
export const COVER_GRADIENT: [number, string][] = [
  [0, "#ffffff"], [0.075, "#ffffff"], [0.125, "#f1f1f1"], [0.25, "rgb(204,209,213)"], [0.375, "rgb(174,184,186)"],
  [0.5, "rgb(159,168,175)"], [0.625, "rgb(145,160,165)"], [0.69, "rgb(142,157,162)"], [1, "rgb(142,157,162)"],
];

/** A cover view: the camera stands this many box diagonals from the middle of the piece's box, in this direction, with
 * this vertical field of view; shift, if given, is where the middle lands from the picture's centre (pixels, right and
 * down), for a picture cropped to the piece as Fusion's console cover is. */
export interface CoverView { toCamera: V3; diagonals: number; fov: number; shift?: [number, number] }

/** How one kind of piece's cover is drawn: the picture's pixel size, the view, the background and the ground shadow. */
export interface CoverStyle { px: { width: number; height: number }; view: CoverView; gradient: [number, string][]; shadow: number }

export const BED_COVER: CoverStyle = { px: COVER_PX, view: COVER_VIEW, gradient: COVER_GRADIENT, shadow: 0.22 };

/** Client D's console r7 cover: 1649 x 940 px cropped to the piece, white, no ground shadow, seen from the front-left
 * (30.6 degrees round from square on, 24.2 up). The view is fitted, through coverCamera itself, to his picture's
 * silhouette: the boxes of our parts cover the same pixels as his console to 0.993 (intersection over union). */
export const CONSOLE_COVER: CoverStyle = {
  px: { width: 1649, height: 940 },
  view: { toCamera: [-0.46374, -0.78567, 0.40948], diagonals: 2.0584, fov: 15.71, shift: [32.0, -50.7] },
  gradient: [[0, "#ffffff"], [1, "#ffffff"]], shadow: 0,
};

export const coverStyle = (template: string): CoverStyle => (templateKind(template) === "case" ? CONSOLE_COVER : BED_COVER);

export function coverCamera(box: Box, view: CoverView = COVER_VIEW, px = COVER_PX): CoverScene["camera"] {
  const c = [0, 1, 2].map((i) => (box.min[i]! + box.max[i]!) / 2) as V3;
  const diag = Math.hypot(...[0, 1, 2].map((i) => box.max[i]! - box.min[i]!));
  const d = view.toCamera, n = Math.hypot(...d), k = view.diagonals * diag / n;
  const position: V3 = [c[0] + d[0] * k, c[1] + d[1] * k, c[2] + d[2] * k];
  if (!view.shift) return { position, target: c, fov: view.fov };
  // Aim at the point that the picture's centre shows, so the middle of the box lands shift pixels off it.
  const z = view.diagonals * diag, f = px.height / 2 / Math.tan((view.fov * Math.PI) / 360);
  const fwd = d.map((x) => -x / n) as V3;
  const r0 = [fwd[1], -fwd[0], 0], rn = Math.hypot(...r0), right = r0.map((x) => x / rn);
  const up = [right[1]! * fwd[2] - right[2]! * fwd[1], right[2]! * fwd[0] - right[0]! * fwd[2], right[0]! * fwd[1] - right[1]! * fwd[0]];
  const [du, dv] = view.shift, a = -du * z / f, b = dv * z / f;
  return { position, target: [0, 1, 2].map((i) => c[i]! + a * right[i]! + b * up[i]!) as V3, fov: view.fov };
}

/**
 * The parts of a design as meshes with their house look, and the box of its steel and wood. The bought parts that
 * show (handles, hinges, catches, drawer boxes) are drawn as the render draws them (geom boughtMeshes; Dave, 9 Dec
 * 2026: the cover had no handles); the box, which the view is fitted to, is the steel and wood alone. modelled: the solids and
 * the parts bought with a shape, in the look of their material and counted in the box, as the overall size counts them.
 */
export function coverParts(design: unknown, modelled: readonly ShopSolid[] = []): { parts: CoverPart[]; box: Box } {
  const all = buildDesign(design).parts;
  const solids = all.filter(isSolid);
  const box: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const take = (m: { positions: number[]; indices: number[] }, l: CoverPart["look"]): CoverPart => {
    for (let i = 0; i < m.positions.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        const v = m.positions[i + a]!;
        if (v < box.min[a]!) box.min[a] = v;
        if (v > box.max[a]!) box.max[a] = v;
      }
    }
    return { positions: m.positions, indices: m.indices, look: l };
  };
  const parts = [...solids.map((p) => take(mesh(p), look(p))), ...modelled.map((s) => take(solidMesh(s), solidLook(s)))];
  for (const m of boughtMeshes(all).meshes) parts.push({ positions: m.positions, indices: m.indices, look: m.look });
  return { parts, box };
}

/** The room round Client D's console in his 1649 px picture, our parts seen in his view (CONSOLE_COVER), pixels: a case cover keeps it. */
export const CASE_COVER_ROOM = { left: 20.5, right: 18.8, top: 18.1, bottom: 19.4 };
export type Room = typeof CASE_COVER_ROOM;

/** Where the points land in the picture (pixels from its top left): the leftmost, rightmost, highest and lowest. */
export function coverBounds(points: readonly number[][], camera: CoverScene["camera"], px: { width: number; height: number }): { left: number; right: number; top: number; bottom: number } {
  const fwd0 = [0, 1, 2].map((i) => camera.target[i]! - camera.position[i]!), n = Math.hypot(...fwd0), fwd = fwd0.map((x) => x / n);
  const r0 = [fwd[1]!, -fwd[0]!, 0], rn = Math.hypot(...r0), right = r0.map((x) => x / rn);
  const up = [right[1]! * fwd[2]! - right[2]! * fwd[1]!, right[2]! * fwd[0]! - right[0]! * fwd[2]!, right[0]! * fwd[1]! - right[1]! * fwd[0]!];
  const f = px.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
  let left = Infinity, rightmost = -Infinity, top = Infinity, bottom = -Infinity;
  for (const p of points) {
    const q = [0, 1, 2].map((i) => p[i]! - camera.position[i]!);
    const z = q[0]! * fwd[0]! + q[1]! * fwd[1]! + q[2]! * fwd[2]!;
    const u = px.width / 2 + f * (q[0]! * right[0]! + q[1]! * right[1]! + q[2]! * right[2]!) / z;
    const v = px.height / 2 - f * (q[0]! * up[0]! + q[1]! * up[1]! + q[2]! * up[2]!) / z;
    left = Math.min(left, u); rightmost = Math.max(rightmost, u); top = Math.min(top, v); bottom = Math.max(bottom, v);
  }
  return { left, right: rightmost, top, bottom };
}

/**
 * A cover view fitted to the piece (Dave, 9 Dec 2026: a dresser ran off the console's crop): from the same direction
 * and field of view, the camera stands back or comes in and aims off centre until every point is inside the picture
 * with this room round it on the tighter sides, and the spare room on the others shared evenly between them.
 * Client D's own console comes out in his picture's view (to a tenth of a pixel).
 */
export function fitView(points: readonly number[][], box: Box, view: CoverView, px: { width: number; height: number }, room: Room): CoverView {
  let v: CoverView = { ...view, shift: view.shift ?? [0, 0] };
  for (let i = 0; i < 50; i++) {
    const b = coverBounds(points, coverCamera(box, v, px), px);
    const s = Math.max((b.right - b.left) / (px.width - room.left - room.right), (b.bottom - b.top) / (px.height - room.top - room.bottom));
    const du = (b.left + b.right) / 2 - (room.left + px.width - room.right) / 2, dv = (b.top + b.bottom) / 2 - (room.top + px.height - room.bottom) / 2;
    if (Math.abs(s - 1) < 1e-5 && Math.abs(du) < 0.01 && Math.abs(dv) < 0.01) break;
    v = { ...v, diagonals: v.diagonals * s, shift: [v.shift![0] - du, v.shift![1] - dv] };
  }
  return v;
}

/**
 * A design's cover picture before it is drawn: its parts, its box, its pixel size and the camera. The whole piece is in the
 * picture with the room round it that Client D's console has in his (step 2.30). A bed, table or drawn piece keeps the
 * golden's view where that holds it; where it does not (Fusion's home view runs a bed's near feet off the bottom), and for
 * a case, always (cropped to the piece, as Client D's), the view is fitted to the piece (fitView). A piece the usual angle
 * would show end on is seen from another and fitted.
 */
export function coverShot(design: unknown, size?: { width: number; height: number }, modelled?: readonly ShopSolid[]): { parts: CoverPart[]; box: Box; px: { width: number; height: number }; camera: CoverScene["camera"] } {
  const style = coverStyle(String((design as { template?: unknown }).template ?? ""));
  const px = size ?? style.px;
  const { parts, box } = coverParts(design, modelled);
  const points: number[][] = [];
  for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) points.push([p.positions[i]!, p.positions[i + 1]!, p.positions[i + 2]!]);
  const k = px.width / CONSOLE_COVER.px.width;
  const room = { left: CASE_COVER_ROOM.left * k, right: CASE_COVER_ROOM.right * k, top: CASE_COVER_ROOM.top * k, bottom: CASE_COVER_ROOM.bottom * k };
  // A piece lying along the line of sight comes out as a dot. An angle reads well when the outline it shows is at least half
  // the piece's length (its box's diagonal); where the usual one does not, the first of its two mirror images that does.
  const reads = (v: CoverView) => {
    const b = coverBounds(points, coverCamera(box, v, px), px);
    return Math.hypot(b.right - b.left, b.bottom - b.top) * v.diagonals * 2 * Math.tan((v.fov * Math.PI) / 360) >= px.height / 2;
  };
  const [x, y, z] = style.view.toCamera;
  const view = [style.view, { ...style.view, toCamera: [-x, y, z] as V3 }, { ...style.view, toCamera: [x, -y, z] as V3 }].find(reads) ?? style.view;
  if (view === style.view && !view.shift) { // only the golden's view has no shift of its own
    const camera = coverCamera(box, view, px), b = coverBounds(points, camera, px);
    if (b.left >= room.left && b.top >= room.top && b.right <= px.width - room.right && b.bottom <= px.height - room.bottom) return { parts, box, px, camera };
  }
  return { parts, box, px, camera: coverCamera(box, fitView(points, box, view, px, room), px) };
}

/** The browser half (cover-scene.ts) as one script, three.js included. */
async function sceneScript(): Promise<string> {
  const esbuild = await import("esbuild");
  const r = await esbuild.build({
    entryPoints: [path.join(import.meta.dirname, "cover-scene.ts")], bundle: true, format: "iife", target: "es2022",
    platform: "browser", write: false, minify: true, logLevel: "silent",
  });
  return r.outputFiles[0]!.text;
}

/** The set's file name as the shop names them: "<customer> - <item> <version> - Shop Drawing (QTY n).pdf". */
export const setName = (d: Design) => safeName(exportName(d), ` - Shop Drawing (QTY ${d.qty}).pdf`);

/** What a disk or a folder did not let be done, by its code: the faults the shop files have words of their own for (tools/shop-files.ts). */
export const DISK: Record<string, string> = {
  ENOSPC: "the disk is full", EDQUOT: "the disk is full", EACCES: "this computer does not let it be written there, or another program has it open", EPERM: "this computer does not let it be written there, or another program has it open",
  EROFS: "the disk can only be read", EBUSY: "another program has it open", ENOTDIR: "a file stands where its folder should be", EEXIST: "a file of that name is there already",
};

/** How long the browser has for one cover, from its start to the finished picture. The slowest whole shop set seen, a bed on GitHub's Windows machine, took 45 s. */
const COVER_MINUTES = 3; // CAD: a program's time limit

/**
 * What `draw` makes in a browser, for `file`. The installed program carries none, so it takes the Edge that Windows has; everything
 * else takes Playwright's own, whatever the computer. Only the maker of the installer writes .ivaldi-installed, into its payload.
 */
async function inBrowser<T>(file: string, viewport: { width: number; height: number }, draw: (page: Page) => Promise<T>): Promise<T> {
  const edge = fs.existsSync(path.join(import.meta.dirname, "../../../.ivaldi-installed")), limit = COVER_MINUTES * 60000; // CAD: milliseconds
  const { chromium } = await import("playwright");
  let browser: Browser | undefined, timer: NodeJS.Timeout | undefined;
  try {
    let stop = (_: Error) => {};
    const stopped = new Promise<never>((_, no) => { stop = no; });
    stopped.catch(() => {}); // the time may be over while the browser still starts, and then the start says so
    timer = setTimeout(() => stop(new Error(`Timeout ${limit}ms exceeded.`)), limit);
    browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"], ...(edge && { channel: "msedge" }), timeout: limit });
    return await Promise.race([stopped, browser.newPage({ viewport, deviceScaleFactor: 1 }).then((page) => {
      page.setDefaultTimeout(0); // the one limit is the one above
      page.on("crash", () => stop(new Error("its page crashed"))); // Playwright waits on for the answer of a page that is gone
      return draw(page);
    })]);
  } catch (e) {
    // The browser's own lines come after the first, and Playwright's name of the call before it.
    const reason = (e as Error).message.split("\n")[0]!.replace(/^\w+\.\w+: /, "");
    if (Object.keys(DISK).some((code) => reason.includes(`${code}: `))) throw e;
    const again = "then make the shop files again";
    const why = /^Timeout \d+ms exceeded/.test(reason) ? `did not finish it in ${COVER_MINUTES} minutes. Close what else keeps this computer at work, ${again}`
      : browser ? `stopped before it was done (${reason}). Make the shop files again`
      : /is not found at|executable doesn't exist/i.test(reason) ? `is not on this computer. Install it ${edge ? `from Microsoft, ${again}` : "with: npx playwright install chromium-headless-shell"}`
      : `does not start on this computer (${reason}). ${edge ? `Open Edge once by hand to see what is wrong, ${again}` : "Install it again with: npx playwright install chromium-headless-shell"}`;
    throw new Refusal(`"${file}" could not be made: its cover picture is drawn by ${edge ? "Microsoft Edge, and Edge" : "a browser, and Playwright's"} ${why}. The shop files were stopped there.`, { cause: e });
  } finally {
    clearTimeout(timer);
    await browser?.close(); // one that does not close either is ended by Playwright after 30 s
  }
}

/** The cover picture of a design as PNG bytes, its kind's cover size (coverStyle) unless asked otherwise. `file` is what it is for. */
export async function renderCover(design: unknown, size?: { width: number; height: number }, modelled?: readonly ShopSolid[], file = setName(design as Design)): Promise<Buffer> {
  const style = coverStyle(String((design as { template?: unknown }).template ?? ""));
  const { parts, box, px, camera } = coverShot(design, size, modelled);
  const scene: CoverScene = {
    parts, box, width: px.width, height: px.height, camera,
    // Nearly overhead, as Fusion's ground shadow: on the golden the side rail's
    // shadow lies just inside the rail, with the gaps between the slats
    // showing through it as a ladder.
    sun: [0.2, 0.1, 1],
    shadow: style.shadow,
    // The app's lights, turned down: with the sun overhead the app's strengths
    // (0.8, 0.8, 1.6, 0.7) wash the tops of the slats out to white. These come
    // near the golden's mid tones: a slat top 223, 195, 148 where Fusion has
    // 195, 173, 115; the far footboard leg 107, 88, 51 against 108, 90, 44.
    light: { environment: 0.5, sky: 0.2, sun: 0.4, fill: 0.25 },
    // Fusion's visible edges are about 3 px wide on its 2402 px cover.
    edge: 2.6 * px.width / COVER_PX.width,
  };
  const script = await sceneScript();
  return inBrowser(file, px, async (page) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const stops = style.gradient.map(([f, c]) => `${c} ${(f * 100).toFixed(1)}%`).join(", ");
    await page.setContent(`<!DOCTYPE html><html><head><style>html,body{margin:0;padding:0;overflow:hidden}
body{width:${px.width}px;height:${px.height}px;background:linear-gradient(to bottom, ${stops})}canvas{display:block}</style></head><body></body></html>`);
    await page.addScriptTag({ content: script });
    const drawn = await page.evaluate((s) => (globalThis as unknown as { drawCover(s: CoverScene): { parts: number } }).drawCover(s), scene);
    if (drawn.parts !== parts.length) throw new Error(`the cover drew ${drawn.parts} of ${parts.length} parts`);
    // Two frames, so the compositor has the finished drawing before the screenshot.
    await page.evaluate("new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))");
    if (errors.length) throw new Error(`the cover picture failed in the browser: ${errors.join("; ")}`);
    return await page.screenshot({ type: "png" });
  });
}
