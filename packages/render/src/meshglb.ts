// GLB (binary glTF 2.0) from plain triangle meshes, for renders of geometry
// that does not come from one of our designs (a model exported from Fusion,
// HANDOFF 4.5e render tests). Same conventions as packages/shop glb(): inches
// become metres, the model's Z-up frame turns (x, y, z) -> (x, z, -y), each
// mesh is stored from its own corner and placed by its node, one material per
// house look named after the look, no normals. packages/shop glb() takes parts
// of a design, not meshes, so this is its twin for meshes; both are read back
// the same way by glbBounds below.
import type { Box, Vec3 } from "./framing.ts";

export const METRE_PER_INCH = 0.0254;

/** One body: a name, a house look, and its triangles in inches, in the model frame (Z up). */
export interface LookMesh {
  name: string;
  /** The assembly or component it belongs to; the node is named "group / name". */
  group?: string;
  look: string;
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  /**
   * What the renderer should know about this body, written on its node (Blender
   * reads node extras as the object's own properties): { liveEdge: "top" } marks
   * a live edge for the shader (fusion.ts liveEdgeOf).
   */
  extras?: Record<string, unknown>;
}

export interface LookValues { color: number; metalness: number; roughness: number }

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * Writes the GLB. `looks` are the house looks (LOOKS from geom): every mesh's
 * look must be one of them. `extras` rides in the file's top-level extras, for
 * what a render needs to know about the job (customer, item, framing box).
 */
export function meshGlb(meshes: LookMesh[], name: string, looks: Record<string, LookValues>, extras: Record<string, unknown> = {}): Uint8Array {
  if (!meshes.length) throw new Error("no meshes to write");
  for (const m of meshes) {
    if (!Object.hasOwn(looks, m.look)) throw new Error(`"${m.name}" has look "${m.look}", which is not a house look (${Object.keys(looks).join(", ")})`);
    if (m.positions.length % 3 || m.indices.length % 3 || !m.indices.length) throw new Error(`"${m.name}" is not a triangle mesh`);
    const n = m.positions.length / 3;
    for (let i = 0; i < m.indices.length; i++) {
      const v = m.indices[i]!;
      if (!Number.isInteger(v) || v < 0 || v >= n) throw new Error(`"${m.name}" has a triangle corner ${v} outside its ${n} points`);
    }
  }
  const used = [...new Set(meshes.map((m) => m.look))];
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  const bufferViews: object[] = [], accessors: object[] = [], gmeshes: object[] = [], nodes: object[] = [];
  const view = (bytes: Uint8Array, target: number) => {
    const pad = (4 - (byteLength % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, target });
    chunks.push(bytes); byteLength += bytes.length;
    return bufferViews.length - 1;
  };
  for (const m of meshes) {
    const p = m.positions;
    const g = (i: number) => [p[i]! * METRE_PER_INCH, p[i + 2]! * METRE_PER_INCH, -p[i + 1]! * METRE_PER_INCH];
    const at = [Infinity, Infinity, Infinity];
    for (let i = 0; i < p.length; i += 3) g(i).forEach((v, k) => { if (v < at[k]!) at[k] = v; });
    const pos = new Float32Array(p.length);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) {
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
    gmeshes.push({ name: m.name, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, material: used.indexOf(m.look), mode: 4 }] });
    nodes.push({ name: m.group ? `${m.group} / ${m.name}` : m.name, mesh: gmeshes.length - 1, translation: at, ...(m.extras ? { extras: m.extras } : {}) });
  }
  const materials = used.map((l) => {
    const { color, metalness, roughness } = looks[l]!;
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255].map((c) => Math.round(srgbToLinear(c / 255) * 1e6) / 1e6);
    return { name: l, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: metalness, roughnessFactor: roughness } };
  });
  nodes.push({ name, children: meshes.map((_, i) => i) });
  const json = {
    asset: { version: "2.0", generator: "Ivaldi CAD" },
    scene: 0, scenes: [{ name, nodes: [nodes.length - 1] }],
    nodes, meshes: gmeshes, materials, accessors, bufferViews, buffers: [{ byteLength }],
    extras: { units: "metres in the file; the model is in inches", up: "Y (the model's Z)", ...extras },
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

interface GltfJson {
  nodes?: { name?: string; mesh?: number; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[]; children?: number[]; extras?: Record<string, unknown> }[];
  meshes?: { primitives: { attributes: { POSITION?: number }; material?: number }[] }[];
  materials?: { name?: string }[];
  accessors?: { min?: number[]; max?: number[] }[];
  extras?: Record<string, unknown>;
}

/** The JSON chunk of a GLB, refused if the file is not one. */
export function readGlbJson(bytes: Uint8Array): GltfJson {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error("not a GLB (binary glTF 2.0) file");
  const len = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + len > bytes.length) throw new Error("the GLB has no JSON chunk");
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len))) as GltfJson;
}

/**
 * The bounds of the meshes in a GLB, in inches, in the model frame (Z up), from
 * each position accessor's min and max plus its node's translation. Files with
 * rotated, scaled or nested mesh nodes are refused rather than misread: the GLBs
 * we write never have them.
 */
export function glbBounds(bytes: Uint8Array): Box {
  const j = readGlbJson(bytes);
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const meshNodes = (j.nodes ?? []).filter((n) => n.mesh !== undefined);
  if (!meshNodes.length) throw new Error("the GLB holds no meshes");
  const parentOf = new Set((j.nodes ?? []).flatMap((n) => (n.mesh !== undefined ? n.children ?? [] : [])));
  if (parentOf.size) throw new Error("the GLB has meshes inside meshes; only flat files are read");
  for (const n of meshNodes) {
    if (n.rotation || n.scale || n.matrix) throw new Error(`node "${n.name}" is rotated or scaled; only translated nodes are read`);
    const t = n.translation ?? [0, 0, 0];
    for (const p of j.meshes![n.mesh!]!.primitives) {
      const a = j.accessors![p.attributes.POSITION!]!;
      if (!a.min || !a.max) throw new Error(`node "${n.name}" has no position bounds`);
      // glTF (x, y, z) metres is the model's (x, -z, y) inches.
      const lo = [a.min[0]! + t[0]!, a.min[1]! + t[1]!, a.min[2]! + t[2]!], hi = [a.max[0]! + t[0]!, a.max[1]! + t[1]!, a.max[2]! + t[2]!];
      const mlo: Vec3 = [lo[0]!, -hi[2]!, lo[1]!], mhi: Vec3 = [hi[0]!, -lo[2]!, hi[1]!];
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, mlo[k]! / METRE_PER_INCH);
        max[k] = Math.max(max[k]!, mhi[k]! / METRE_PER_INCH);
      }
    }
  }
  return { min, max };
}

/** The material names (house looks) a GLB uses. */
export function glbLooks(bytes: Uint8Array): string[] {
  return (readGlbJson(bytes).materials ?? []).map((m) => m.name ?? "");
}

/** The file's top-level extras: for our render GLBs, the job (customer, item, version, side, frame). */
export function glbExtras(bytes: Uint8Array): Record<string, unknown> {
  return readGlbJson(bytes).extras ?? {};
}
