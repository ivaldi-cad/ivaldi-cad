// Shared by the case goods render tests (kept apart from *.test.ts so it is not run as a test).
import type { Design, PanelPart, Part } from "@gerarden-cad/core";
import { ASPECT, project, type Image, type Vec3, type viewCamera as ViewCameraFn } from "@gerarden-cad/render";

type Cam = ReturnType<typeof ViewCameraFn>;

/** The console Dave asked about (out/demo/Console 60 v2.json, 8 Dec 2026), for a test customer; its top the standard slab unless stated. */
export const consoleDesign = (top?: string): Design => ({
  schema: "gerarden-cad/design@1", customer: "Test", job: "Render test", item: "Console 60", version: "v2", qty: 1,
  template: "case.console@1",
  params: {
    W: 60, D: 18, H: 26, back: "closed", dividers: true, ...(top ? { top_wood: top } : {}),
    bays: [
      { w: 14, door: { hinge: "L", handle: "stainless" } },
      { w: 18, drawers: { faces: [7, 12.5] } },
      { w: 14, door: { hinge: "R", handle: "stainless" }, cord_hole: true },
    ],
  },
  overrides: [],
} as unknown as Design);


export const topOf = (parts: readonly Part[]) => parts.find((p): p is PanelPart => p.shape === "panel" && p.role === "top.slab")!;
export const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Where a model point lands in the picture, pixels (x right, y down). */
export const toPx = (img: Image, cam: Cam, p: Vec3): [number, number] => {
  const [u, v] = project(cam, p, ASPECT);
  return [(u + 1) / 2 * img.width, (1 - v) / 2 * img.height];
};
export const lumAt = (img: Image, x: number, y: number) => {
  const i = (Math.floor(y) * img.width + Math.floor(x)) * img.channels;
  return 0.2126 * img.data[i]! + 0.7152 * img.data[i + 1]! + 0.0722 * img.data[i + 2]!;
};


/**
 * The top's wood, as the picture shows it (iso-left): how much darker the lines
 * every 1-1/2 in across the top (where butcher block staves meet, R79a) are
 * than the middle of each stave, and which way the figure runs, against the
 * top's length (X) as drawn.
 */
export function topWood(img: Image, cam: Cam, top: PanelPart) {
  const z = top.place.o[2] + 1.5, [ox, oy] = [top.place.o[0], top.place.o[1]];
  const stave = 1.5, staves = Math.round(top.h / stave);
  let seam = 0, beside = 0, n = 0;
  for (let k = 1; k < staves; k++) {
    for (let x = ox + 3; x <= ox + top.w - 3; x += 0.25) {
      const q: Vec3 = [x, oy + k * stave, z];
      // The darkest pixel within 0.1 in of the line, and the same at the middle of each stave beside it.
      const darkest = (r: Vec3) => Math.min(...[-0.1, -0.05, 0, 0.05, 0.1].map((e) => { const [px, py] = toPx(img, cam, add(r, [0, 1, 0], e)); return lumAt(img, px, py); }));
      seam += darkest(q);
      beside += (darkest(add(q, [0, 1, 0], stave / 2)) + darkest(add(q, [0, 1, 0], -stave / 2))) / 2;
      n++;
    }
  }
  // Which way the figure runs: the structure tensor of the luminance over the
  // top (inset 10%), its strongest edges taken as lines.
  const quad = ([[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]] as const).map(([a, b]) => toPx(img, cam, [ox + a * top.w, oy + b * top.h, z]));
  const inside = (x: number, y: number) => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = quad[i]!, [bx, by] = quad[(i + 1) % 4]!;
      const c = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
      if (c && sign && c !== sign) return false;
      if (c) sign = c;
    }
    return true;
  };
  let jxx = 0, jyy = 0, jxy = 0;
  const xs = quad.map((p) => p[0]), ys = quad.map((p) => p[1]);
  for (let y = Math.ceil(Math.min(...ys)) + 1; y < Math.max(...ys) - 1; y++) for (let x = Math.ceil(Math.min(...xs)) + 1; x < Math.max(...xs) - 1; x++) {
    if (!inside(x, y)) continue;
    const gx = lumAt(img, x + 1, y) - lumAt(img, x - 1, y), gy = lumAt(img, x, y + 1) - lumAt(img, x, y - 1);
    jxx += gx * gx; jyy += gy * gy; jxy += gx * gy;
  }
  const lines = (0.5 * Math.atan2(2 * jxy, jxx - jyy) * 180) / Math.PI + 90;
  const c = toPx(img, cam, [ox + top.w / 2, oy + top.h / 2, z]), e = toPx(img, cam, [ox + top.w / 2 + 10, oy + top.h / 2, z]);
  const length = (Math.atan2(e[1] - c[1], e[0] - c[0]) * 180) / Math.PI;
  const off = Math.abs((((lines - length) % 180) + 270) % 180 - 90);
  return { ratio: seam / beside, off, lines, length };
}
