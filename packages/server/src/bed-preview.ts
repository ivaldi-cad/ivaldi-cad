// The preview 3D model of a piece of furniture for a website (first the beds, whose names are kept here): one closed outside skin per material and nothing else. It is not the
// export's model with the names taken out: separate parts, even unnamed, would give away every cut length. Here all
// parts are filled in solid and joined, and only faces open to the air are written. A wood panel's pattern is a second
// tone on that skin, laid out on what is seen of the panel and on nothing else.
import { worldBox, type Part } from "@gerarden-cad/core";
import { isSolid, look, LOOKS, type Solid } from "@gerarden-cad/geom";
import { meshGlb, type LookMesh, type LookValues } from "@gerarden-cad/render";
import { BED_SEEN } from "./kinds.ts";

/** A solid part its kind names as seen. The rest is joinery or out of sight, and is left out. */
export const shows = (p: Part, seen: RegExp = BED_SEEN): p is Solid => isSolid(p) && seen.test(p.role);

/** Later in the list wins where two overlap, so a panel's hidden edge behind its frame is never written. No part is "pattern": it is the panels' second tone. */
const MATERIALS = ["panels", "slats", "mesh", "steel", "pattern"] as const;
const materialOf = (p: Solid) => (p.shape === "panel" ? 1 : p.shape === "board" ? 2 : /\.mesh$/.test(p.role) ? 3 : 4); // CAD: place in MATERIALS, from 1
const round = (x: number) => Math.round(x * 1e6) / 1e6; // CAD: rounding, so faces that touch share one plane

/** What is left of a flat ring of corners where `side` is not under 0. */
const cut = (ring: number[][], side: (c: number[]) => number) => ring.flatMap((a, i) => {
  const b = ring[(i + 1) % ring.length]!, p = round(side(a)), q = round(side(b));
  return [...(p >= 0 ? [a] : []), ...(p * q < 0 ? [a.map((x, k) => round(x + ((b[k]! - x) * p) / (p - q)))] : [])];
});

/** Drawn board width, inches: near the house's 5 (R48a), but not 5 nor any sixteenth, so no seam lands on a shop size. */
const BOARD = 4.9; // CAD: a drawing, not a shop size

/**
 * The boards of a panel's face as they are drawn: at 45 degrees, up to the left, or up to the right on a mirrored panel
 * (R48, R20, as the sign-off render lays them), so a left and right pair makes one V. Chevron and diagonal are both that.
 * Counted from the outer bottom corner of what is seen: a seam through the middle would fall on round numbers, and those
 * can be the shop's.
 */
function boards(face: number[][], mirrored: boolean): number[][][] {
  const [x0, x1, z0, z1] = [0, 2].flatMap((k) => [Math.min(...face.map((c) => c[k]!)), Math.max(...face.map((c) => c[k]!))]) as [number, number, number, number];
  const step = BOARD * Math.SQRT2; // along an edge of the panel
  const up = (c: number[]) => (mirrored ? x1 - c[0]! : c[0]! - x0) + c[2]! - z0; // the same all along a seam
  const n = Math.ceil((x1 - x0 + z1 - z0) / step - 0.2); // CAD: under a fifth of a board is left on the last one, not a sliver
  return Array.from({ length: n }, (_, k) => {
    const board = cut(face, (c) => up(c) - k * step);
    return k < n - 1 ? cut(board, (c) => (k + 1) * step - up(c)) : board;
  });
}

/** The second tone of a look, a step lighter on a dark one and darker on a light one: a wood's boards, and mesh beside the steel. */
function tone(of: LookValues): LookValues {
  const rgb = [of.color >> 16, (of.color >> 8) & 255, of.color & 255]; // CAD: a color
  const [by, more] = Math.max(...rgb) < 128 ? [1.25, 10] : [0.84, 0]; // CAD: a color, picked by eye
  return { ...of, color: rgb.reduce((n, c) => (n << 8) + Math.round(c * by + more), 0) }; // CAD: a color
}

/** name: the model's own. origin: the point of the piece the model's origin is put on; left out, the piece stays where it is built. */
export function bedPreview(parts: Part[], seenRoles: RegExp = BED_SEEN, name = "bed", origin: readonly number[] = [0, 0, 0]): Uint8Array {
  // A bed's rails run on to the boards, over the plates that join them, so no gap shows where a plate was left out.
  const joints = parts.filter((p): p is Solid => isSolid(p) && /-plate\./.test(p.role)).map((p) => worldBox(p));
  const y0 = Math.min(...joints.map((b) => b[2])), y1 = Math.max(...joints.map((b) => b[3])); // CAD: box index
  const drawn = parts.filter((p): p is Solid => shows(p, seenRoles));
  const seen = drawn.map((p) => {
    const b = worldBox(p).map(round);
    if (name === "bed" && /^(side-rail|spine)(\.|$)/.test(p.role)) b.splice(2, 2, y0, y1);
    if (p.shape === "panel") {
      // Level with its frame, front and back: the real step between them is the thickness of the steel.
      const frame = parts.filter(isSolid).find((f) => f.role.startsWith(`${p.role.replace(".panel.", ".frame.")}.`));
      if (frame) b.splice(2, 2, worldBox(frame)[2], worldBox(frame)[3]); // CAD: box index
    }
    return { b, m: materialOf(p), p };
  }).sort((a, b) => a.m - b.m);
  const patterned = seen.flatMap(({ b, p }) => (p.shape === "panel" && (p.grain === "chevron" || p.grain === "diagonal") ? [{ b, mirrored: p.mirrored }] : []));

  // Every part here is square to the bed, so the planes of their faces cut space into cells that are full or empty.
  const at = [0, 1, 2].map((k) => [...new Set(seen.flatMap(({ b }) => [b[2 * k]!, b[2 * k + 1]!]))].sort((a, b) => a - b));
  const n = at.map((a) => a.length - 1), stride = [1, n[0]!, n[0]! * n[1]!];
  const cells = new Uint8Array(n[0]! * n[1]! * n[2]!);
  for (const { b, m } of seen) {
    const [i0, i1, j0, j1, k0, k1] = b.map((x, i) => at[i >> 1]!.indexOf(x)) as [number, number, number, number, number, number];
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) cells.fill(m, i0 + j * stride[1]! + k * stride[2]!, i1 + j * stride[1]! + k * stride[2]!);
  }

  const out = MATERIALS.map(() => ({ positions: [] as number[], indices: [] as number[] }));
  const write = (m: number, ring: number[][]) => {
    const { positions, indices } = out[m - 1]!, first = positions.length / 3; // CAD: x, y, z to a corner
    positions.push(...ring.flatMap((c) => c.map((x, k) => x - origin[k]!)));
    for (let i = 2; i < ring.length; i++) indices.push(first, first + i - 1, first + i);
  };
  for (let d = 0; d < 3; d++) { // CAD: three axes
    const u = (d + 1) % 3, v = (d + 2) % 3, nu = n[u]!, nv = n[v]!; // CAD: three axes
    for (let i = 0; i <= n[d]!; i++) {
      // One plane of cell faces: the material on its low side facing up, or on its high side facing down (negative).
      const face = new Int8Array(nu * nv);
      for (let q = 0; q < nv; q++) for (let p = 0; p < nu; p++) {
        const c = p * stride[u]! + q * stride[v]!;
        const lo = i > 0 ? cells[c + (i - 1) * stride[d]!]! : 0, hi = i < n[d]! ? cells[c + i * stride[d]!]! : 0;
        face[p + q * nu] = lo && !hi ? lo : hi && !lo ? -hi : 0;
      }
      // Neighbours are written as one rectangle, so the cuts between cells do not show either.
      for (let q = 0; q < nv; q++) for (let p = 0; p < nu; p++) {
        const f = face[p + q * nu]!;
        if (!f) continue;
        let p1 = p + 1, q1 = q + 1;
        while (p1 < nu && face[p1 + q * nu] === f) p1++;
        while (q1 < nv && face.subarray(p + q1 * nu, p1 + q1 * nu).every((x) => x === f)) q1++;
        for (let r = q; r < q1; r++) face.fill(0, p + r * nu, p1 + r * nu);
        const corners = [[p, q], [p1, q], [p1, q1], [p, q1]];
        const ring = (f > 0 ? corners : corners.reverse()).map(([a, b]) => {
          const c = [0, 0, 0];
          c[d] = at[d]![i]!; c[u] = at[u]![a!]!; c[v] = at[v]![b!]!;
          return c;
        });
        const on = Math.abs(f) === 1 && d === 1 ? patterned.find(({ b }) => ring.every((c) => c.every((x, k) => x >= b[2 * k]! && x <= b[2 * k + 1]!))) : undefined;
        if (on) boards(ring, on.mirrored).forEach((board, k) => write(k % 2 ? MATERIALS.length : 1, board));
        else write(Math.abs(f), ring);
      }
    }
  }
  const looks: Record<string, LookValues> = Object.fromEntries(drawn.map((p) => [MATERIALS[materialOf(p) - 1]!, LOOKS[look(p)]]));
  if (looks.panels) looks.pattern = tone(looks.panels);
  if (looks.mesh) looks.mesh = tone(looks.mesh); // shortcut: a flat tone, not a weave you can see through; draw the weave when a customer must judge it
  const meshes: LookMesh[] = MATERIALS.map((m, i) => ({ name: m, look: m, ...out[i]! })).filter((m) => m.indices.length > 0);
  return meshGlb(meshes, name, looks);
}
