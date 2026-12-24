// The preview 3D model of a bed for a website: one closed outside skin per material and nothing else. It is not the
// export's model with the names taken out: separate parts, even unnamed, would give away every cut length. Here all
// parts are filled in solid and joined, and only faces open to the air are written.
import { worldBox, type Part } from "@gerarden-cad/core";
import { isSolid, look, LOOKS, type Solid } from "@gerarden-cad/geom";
import { meshGlb, type LookMesh } from "@gerarden-cad/render";

/** What is seen of a bed. A part not named here is joinery or out of sight, and is left out. */
const SEEN = /^((headboard|footboard)\.(post|leg|top-rail|bottom-rail|rail|cap|end-cap|center-post|picket|panel|frame)|side-rail|spine|slat)(\.|$)/;
export const shows = (p: Part): p is Solid => isSolid(p) && SEEN.test(p.role);

/** Later in the list wins where two overlap, so a panel's hidden edge behind its frame is never written. */
const MATERIALS = ["panels", "slats", "steel"] as const;
const materialOf = (p: Solid) => (p.shape === "panel" ? 1 : p.shape === "board" ? 2 : 3); // CAD: place in MATERIALS, from 1

export function bedPreview(parts: Part[]): Uint8Array {
  // The rails run on to the boards, over the plates that join them, so no gap shows where a plate was left out.
  const joints = parts.filter((p): p is Solid => isSolid(p) && /-plate\./.test(p.role)).map((p) => worldBox(p));
  const y0 = Math.min(...joints.map((b) => b[2])), y1 = Math.max(...joints.map((b) => b[3])); // CAD: box index
  const seen = parts.filter(shows).map((p) => {
    const b = worldBox(p).map((x) => Math.round(x * 1e6) / 1e6); // CAD: rounding, so faces that touch share one plane
    if (/^(side-rail|spine)(\.|$)/.test(p.role)) b.splice(2, 2, y0, y1);
    if (p.shape === "panel") {
      // Level with its frame, front and back: the real step between them is the thickness of the steel.
      const frame = parts.filter(isSolid).find((f) => f.role.startsWith(`${p.role.replace(".panel.", ".frame.")}.`));
      if (frame) b.splice(2, 2, worldBox(frame)[2], worldBox(frame)[3]); // CAD: box index
    }
    return { b, m: materialOf(p) };
  }).sort((a, b) => a.m - b.m);

  // Every part here is square to the bed, so the planes of their faces cut space into cells that are full or empty.
  const at = [0, 1, 2].map((k) => [...new Set(seen.flatMap(({ b }) => [b[2 * k]!, b[2 * k + 1]!]))].sort((a, b) => a - b));
  const n = at.map((a) => a.length - 1), stride = [1, n[0]!, n[0]! * n[1]!];
  const cells = new Uint8Array(n[0]! * n[1]! * n[2]!);
  for (const { b, m } of seen) {
    const [i0, i1, j0, j1, k0, k1] = b.map((x, i) => at[i >> 1]!.indexOf(x)) as [number, number, number, number, number, number];
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) cells.fill(m, i0 + j * stride[1]! + k * stride[2]!, i1 + j * stride[1]! + k * stride[2]!);
  }

  const out = MATERIALS.map(() => ({ positions: [] as number[], indices: [] as number[] }));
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
        const { positions, indices } = out[Math.abs(f) - 1]!, first = positions.length / 3; // CAD: x, y, z to a corner
        const corners = [[p, q], [p1, q], [p1, q1], [p, q1]];
        for (const [a, b] of f > 0 ? corners : corners.reverse()) {
          const c = [0, 0, 0];
          c[d] = at[d]![i]!; c[u] = at[u]![a!]!; c[v] = at[v]![b!]!;
          positions.push(...c);
        }
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3); // CAD: two triangles
      }
    }
  }
  const looks = Object.fromEntries(parts.filter(shows).map((p) => [MATERIALS[materialOf(p) - 1]!, LOOKS[look(p)]]));
  const meshes: LookMesh[] = MATERIALS.map((name, i) => ({ name, look: name, ...out[i]! })).filter((m) => m.indices.length > 0);
  return meshGlb(meshes, "bed", looks);
}
