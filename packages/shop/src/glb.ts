// GLB (binary glTF 2.0) of a design, for the web (HANDOFF 4.5f). The meshes are
// the same ones the 3D view draws, straight from the part model; one node per
// part named "assembly / name", one material per house look. glTF is metres
// with Y up and +Z toward the viewer, so inches become metres and the model's
// Z-up frame turns: (x, y, z) -> (x, z, -y), the front (y = 0) facing +Z.
// No normals are written: glTF viewers then shade flat, which is right for
// flat-faced steel and wood.
import { isSolid, look, LOOKS, mesh, type Look } from "@gerarden-cad/geom";
import { requireFoldedGeometry, type Part } from "@gerarden-cad/core";

export const INCH = 0.0254;

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function glb(parts: Part[], name: string): Uint8Array {
  requireFoldedGeometry(parts);
  const solids = parts.filter(isSolid);
  const looks = [...new Set(solids.map(look))] as Look[];
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  const bufferViews: object[] = [], accessors: object[] = [], meshes: object[] = [], nodes: object[] = [];
  const view = (bytes: Uint8Array, target: number) => {
    const pad = (4 - (byteLength % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, target });
    chunks.push(bytes); byteLength += bytes.length;
    return bufferViews.length - 1;
  };
  for (const p of solids) {
    const m = mesh(p);
    // Each mesh is stored from its own corner and placed by the node, so float32
    // keeps a 16 ga wall exact to a micron anywhere in a 7 ft bed.
    const g = (i: number) => [m.positions[i]! * INCH, m.positions[i + 2]! * INCH, -m.positions[i + 1]! * INCH];
    const at = [Infinity, Infinity, Infinity];
    for (let i = 0; i < m.positions.length; i += 3) g(i).forEach((v, k) => { if (v < at[k]!) at[k] = v; });
    const pos = new Float32Array(m.positions.length);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.positions.length; i += 3) {
      const w = g(i);
      for (let k = 0; k < 3; k++) {
        const f = (pos[i + k] = w[k]! - at[k]!);
        if (f < min[k]!) min[k] = f;
        if (f > max[k]!) max[k] = f;
      }
    }
    const idx = Uint32Array.from(m.indices);
    const pv = view(new Uint8Array(pos.buffer), 34962), iv = view(new Uint8Array(idx.buffer), 34963);
    accessors.push({ bufferView: pv, componentType: 5126, count: pos.length / 3, type: "VEC3", min, max });
    accessors.push({ bufferView: iv, componentType: 5125, count: idx.length, type: "SCALAR" });
    meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, material: looks.indexOf(look(p)), mode: 4 }] });
    nodes.push({ name: `${p.assembly} / ${p.name}`, mesh: meshes.length - 1, translation: at, extras: { id: p.id, role: p.role, stock: p.stock } });
  }
  const materials = looks.map((l) => {
    const { color, metalness, roughness } = LOOKS[l];
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255].map((c) => Math.round(srgbToLinear(c / 255) * 1e6) / 1e6);
    return { name: l, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: metalness, roughnessFactor: roughness } };
  });
  nodes.push({ name, children: solids.map((_, i) => i) });
  const json = {
    asset: { version: "2.0", generator: "Ivaldi CAD" },
    scene: 0, scenes: [{ name, nodes: [nodes.length - 1] }],
    nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength }],
    extras: { units: "metres in the file; the model is in inches", up: "Y (the model's Z)" },
  };
  const enc = new TextEncoder();
  let js = enc.encode(JSON.stringify(json));
  const jsPad = (4 - (js.length % 4)) % 4;
  if (jsPad) { const t = new Uint8Array(js.length + jsPad).fill(0x20); t.set(js); js = t; }
  const binPad = (4 - (byteLength % 4)) % 4;
  const total = 12 + 8 + js.length + 8 + byteLength + binPad;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20);
  let o = 20 + js.length;
  dv.setUint32(o, byteLength + binPad, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
