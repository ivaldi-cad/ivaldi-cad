// Camera framing for renders, per R79: frame from a FIXED model-space box, a
// direction and a lens, never fit-to-view, so two designs of different sizes
// come out at the same scale on the page. All in the model's frame: inches,
// Z up, X length, Y depth (0 at the front). Blender gets the result as is
// (metres, Z up: the glTF importer turns the GLB's Y-up back to Z-up).
import type { Design } from "@gerarden-cad/core";
import { buildDesign, templateKind } from "@gerarden-cad/core";
import { partsBounds } from "./model.ts";

export type Vec3 = [number, number, number];
export interface Box { min: Vec3; max: Vec3 }
export type View = "front" | "back" | "iso-left" | "iso-right";
export const VIEWS: readonly View[] = ["iso-left", "front", "iso-right", "back"];
/** The side of a piece the customer stands on: Y = 0 ("front") or the far side ("back"). */
export type Side = "front" | "back";

/**
 * The framing box, inches (X, Y, Z). It holds a king bed (80 x 85 x 44) with
 * 3 in each side and 4 in over the headboard, and a California king (76 x 89)
 * lengthwise, and every design is framed by a box this size, centred on its
 * footprint and standing on the floor.
 */
export const FRAME_SIZE: Vec3 = [86, 91, 48];

/**
 * How much of the picture the box fills, across or up, whichever is tighter.
 * R79 asks only that the box's corners are in the picture, so the margin is
 * kept small: 2.5% of the picture each side, enough that nothing in the box
 * touches an edge. It was 0.88 (6% each side) until Dave's render check of
 * 8 Dec 2026 found the beds small next to Fusion's hand framing.
 */
export const FILL = 0.95;

/** Camera sensor width in mm (Blender's default, horizontal fit). */
export const SENSOR_MM = 36;

/**
 * Each view: where the eye is, as degrees round from the customer's side and
 * up from level, and the lens in mm, or "ortho" for a parallel view.
 */
export const VIEW_SETUP: Record<View, { azimuth: number; elevation: number; lens: number | "ortho" }> = {
  // Straight on and parallel, so it reads like the elevations on the drawings
  // (and Fusion's Headboard and Footboard pictures), raised 6 degrees so the
  // piece stands on its shadow.
  front: { azimuth: 0, elevation: 6, lens: "ortho" },
  back: { azimuth: 0, elevation: 6, lens: "ortho" },
  // Three-quarter views from above, like Fusion's "Angle" picture.
  "iso-left": { azimuth: 38, elevation: 27, lens: 50 },
  "iso-right": { azimuth: 38, elevation: 27, lens: 50 },
};

export interface Camera {
  eye: Vec3; target: Vec3; up: Vec3;
  /** Focal length, mm, on a SENSOR_MM wide sensor; 0 for a parallel (orthographic) view. */
  lens: number;
  /** Width the picture holds in a parallel view, inches; 0 in perspective. */
  orthoScale: number;
  /** Lens shift as Blender takes it: a fraction of the image width. */
  shiftX: number; shiftY: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const corners = (b: Box): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
  i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);

/** The bounds of what a render draws of a design (its solids and the bought parts it shows), inches, from the same meshes the GLB holds. */
export function designBounds(design: unknown): Box {
  return partsBounds(buildDesign(design).parts);
}

/**
 * The fixed-size framing box, centred on the design's footprint, standing on
 * the floor. `size` is FRAME_SIZE unless a job states its own (a piece taller
 * than 48 in, such as a 51 in headboard): still one fixed box for the whole
 * job, never fit to the piece.
 */
export function framingBox(bounds: Box, size: Vec3 = FRAME_SIZE): Box {
  checkFrameSize(size);
  const cx = (bounds.min[0] + bounds.max[0]) / 2, cy = (bounds.min[1] + bounds.max[1]) / 2;
  const [w, d, h] = size;
  return { min: [cx - w / 2, cy - d / 2, 0], max: [cx + w / 2, cy + d / 2, h] };
}

/** A stated box size is three positive inch values, no bigger than a room (240 in). */
export function checkFrameSize(size: readonly number[]): Vec3 {
  if (size.length !== 3 || !size.every((v) => Number.isFinite(v) && v > 0 && v <= 240)) {
    throw new Error(`a framing box is three sizes in inches (width x depth x height), each over 0 and at most 240, not ${size.join(" x ")}`);
  }
  return [size[0]!, size[1]!, size[2]!];
}

/** "86x91x55" (inches, width x depth x height) as a box size. */
export function parseFrameSize(text: string): Vec3 {
  const parts = text.trim().split(/\s*[xX*]\s*/).map(Number);
  return checkFrameSize(parts);
}

/**
 * Refuses a piece that does not fit inside its framing box: the camera holds
 * the box, so anything outside it could fall off the picture. The answer is a
 * bigger box stated for the job, never a box fitted to the piece.
 */
export function checkFits(bounds: Box, box: Box): void {
  const axis = ["width (X)", "depth (Y)", "height (Z)"];
  // 1/64 in of slack (the golden tolerance): a mesh from another program can
  // sit a hair under the floor, which no picture would show.
  const eps = 1 / 64;
  for (let k = 0; k < 3; k++) {
    if (bounds.min[k]! < box.min[k]! - eps || bounds.max[k]! > box.max[k]! + eps) {
      const size = (b: Box) => [0, 1, 2].map((i) => +(b.max[i]! - b.min[i]!).toFixed(3)).join(" x ");
      throw new Error(`the piece (${size(bounds)} in) does not fit its framing box (${size(box)} in) in ${axis[k]}: state a bigger box for this job`);
    }
  }
}

/**
 * The fixed framing box of each kind of piece (R79), by the start of its
 * template id, the longest that matches: the bed box, and two case goods
 * boxes proposed on 8 Dec 2026 from the goldens' range, with the bed box's
 * margins (3 in each side, 4 in over the top), waiting on Dave's OK:
 * - consoles: any console to 66 x 24 x 32, so the 60 in media console fills a
 *   three-quarter view about as Codey's queen bed does (60% across, the queen 65%);
 * - other low case goods: Client C's 82 x 30 x 36 bar, Client A's 84 in
 *   display and Client B's 72 in island. Taller or longer pieces (the 96 in china
 *   base, towers, hutches, a kitchen run) state their own box for the job.
 */
export const FRAME_SIZES: Readonly<Record<string, Vec3>> = {
  "bed.": FRAME_SIZE,
  "case.console": [72, 30, 36],
  "case.": [90, 36, 42],
};

/** The framing box size a design gets when its job states none (R79). */
export function frameSizeFor(design: Pick<Design, "template">): Vec3 {
  const key = Object.keys(FRAME_SIZES).filter((k) => design.template.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  return [...(key ? FRAME_SIZES[key]! : FRAME_SIZE)] as Vec3;
}

/** A bed's Y = 0 side is its head end; the customer sees it from the foot. Everything else is seen from the front. */
export function showSide(design: Pick<Design, "template">): Side {
  return templateKind(design.template) === "bed" ? "back" : "front";
}

/** Unit vector from the box centre toward the eye. */
export function viewDirection(view: View, side: Side): Vec3 {
  const { azimuth, elevation } = VIEW_SETUP[view];
  // front and back are literal (where the viewer stands, as on the drawings);
  // the isos stand on the customer's side.
  const n: Vec3 = (view === "front" ? "front" : view === "back" ? "back" : side) === "front" ? [0, -1, 0] : [0, 1, 0];
  // The viewer faces -n; their right hand is (-n) x Z.
  const right = cross([-n[0], -n[1], -n[2]], [0, 0, 1]);
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180;
  const s = view === "iso-left" ? -1 : 1;
  const flat = add([n[0] * Math.cos(a), n[1] * Math.cos(a), 0], right, s * Math.sin(a));
  return unit([flat[0] * Math.cos(e), flat[1] * Math.cos(e), Math.sin(e)]);
}

/** Right, up and forward for a camera looking along -dir, Z up. */
function basis(dir: Vec3) {
  const d = unit(dir);
  const f: Vec3 = [-d[0], -d[1], -d[2]];
  const r = unit(cross(f, [0, 0, 1]));
  return { d, f, r, u: cross(r, f) };
}

/**
 * The camera that holds every corner of `box`, looking at its centre from
 * `dir`, for an image `aspect` (width / height) wide. In perspective (`lens`
 * mm) the eye moves in until the box's corners, centred by the lens shift,
 * fill FILL of the picture. In a parallel view (`lens` "ortho") the width is
 * the box's own spread across the picture. Then the lens is shifted so the
 * box sits in the middle of the frame.
 */
export function cameraFor(box: Box, dir: Vec3, lens: number | "ortho", aspect: number): Camera {
  // Pictures are landscape or square: Blender then measures lens, parallel
  // width and shift all against the image width (horizontal sensor fit).
  if (!(aspect >= 1)) throw new Error(`renders are landscape or square, not ${aspect}`);
  const { d, f, r, u } = basis(dir);
  const target: Vec3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const qs = corners(box).map((p) => sub(p, target));
  if (lens === "ortho") {
    const xs = qs.map((q) => dot(q, r)), ys = qs.map((q) => dot(q, u));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const big = Math.max(x1 - x0, (y1 - y0) * aspect) / FILL;
    // Far enough back that nothing is clipped; distance does not change the size.
    const D = Math.max(...qs.map((q) => dot(q, d))) + 100;
    return { eye: add(target, d, D), target, up: u, lens: 0, orthoScale: big, shiftX: (x0 + x1) / 2 / big, shiftY: (y0 + y1) / 2 / big };
  }
  const tanH = SENSOR_MM / 2 / lens, tanV = tanH / aspect;
  // How full the picture is at eye distance D, once the lens is shifted to
  // centre the box: 1 means the box touches an edge.
  const fill = (D: number) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of qs) {
      const z = dot(q, f) + D, x = dot(q, r) / z, y = dot(q, u) / z;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, x1, y0, y1, k: Math.max((x1 - x0) / (2 * tanH), (y1 - y0) / (2 * tanV)) };
  };
  // Centred on the box's middle the closed form fits every corner to the
  // edge; back off until the margin fits too, then halve the gap to the
  // distance where the box fills FILL (the eye stays in front of every corner).
  let hi = 0;
  for (const q of qs) hi = Math.max(hi, Math.abs(dot(q, r)) / tanH - dot(q, f), Math.abs(dot(q, u)) / tanV - dot(q, f));
  while (fill(hi).k > FILL) hi *= 1.25;
  let lo = Math.max(...qs.map((q) => -dot(q, f))) + 1e-6;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (fill(mid).k <= FILL) hi = mid; else lo = mid; }
  const eye = add(target, d, hi);
  const { x0, x1, y0, y1 } = fill(hi);
  // Blender's shift is a fraction of the image width.
  const big = 2 * tanH;
  return { eye, target, up: u, lens, orthoScale: 0, shiftX: (x0 + x1) / 2 / big, shiftY: (y0 + y1) / 2 / big };
}

/** The camera for a named view of a framing box. */
export function viewCamera(box: Box, view: View, side: Side, aspect: number): Camera {
  return cameraFor(box, viewDirection(view, side), VIEW_SETUP[view].lens, aspect);
}

/** Where a model point lands in the picture, -1..1 across and up, with the lens shift applied. */
export function project(cam: Camera, p: Vec3, aspect: number): [number, number] {
  const { f, r, u } = basis(sub(cam.eye, cam.target));
  if (cam.orthoScale > 0) {
    const q = sub(p, cam.target), w = cam.orthoScale;
    return [(dot(q, r) - cam.shiftX * w) / (w / 2), (dot(q, u) - cam.shiftY * w) / (w / aspect / 2)];
  }
  const q = sub(p, cam.eye), z = dot(q, f);
  const tanH = SENSOR_MM / 2 / cam.lens, tanV = tanH / aspect;
  const big = 2 * tanH;
  return [(dot(q, r) / z - cam.shiftX * big) / tanH, (dot(q, u) / z - cam.shiftY * big) / tanV];
}
