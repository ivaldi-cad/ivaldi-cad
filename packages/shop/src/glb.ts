// GLB (binary glTF 2.0) of a design, for the web (HANDOFF 4.5f). The meshes are
// the same ones the 3D view draws, straight from the part model; one node per
// part named "assembly / name" (alike parts numbered as the cut list counts them, "Slat 74-3/4 (2 of 13)"), one material per house look. glTF is metres
// with Y up and +Z toward the viewer, so inches become metres and the model's
// Z-up frame turns: (x, y, z) -> (x, z, -y), the front (y = 0) facing +Z.
// No normals are written: glTF viewers then shade flat, which is right for
// flat-faced steel and wood.
import { isSolid, look, LOOKS, mesh, type HouseLook, type Mesh, type Solid } from "@gerarden-cad/geom";
import { cutList, requireFoldedGeometry, type Part } from "@gerarden-cad/core";
import { forPlate, NO_3D, type Built } from "@gerarden-cad/brep";
import { solidMesh, solidName, type ShopSolid } from "./solids.ts";

export const INCH = 0.0254;

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * Each part's name in the file: "assembly / name", and where several are alike, one line of the cut list, which one it is,
 * in the design's order. Parts of one name that are not alike, each a line of its own there, are told apart as "kind 1", "kind 2".
 */
function nodeNames(parts: Part[], all: Part[]): string[] {
  const names = parts.map((p) => `${p.assembly} / ${p.name}`), taken = new Set(names);
  const line = new Map(Object.values(cutList(all)).flatMap((ls) => (Array.isArray(ls) ? (ls as { ids?: string[] }[]).flatMap((l) => (l.ids ?? []).map((id) => [id, l] as const)) : [])));
  const kinds = new Map<string, Map<unknown, string[]>>();
  parts.forEach((p, i) => {
    const of = kinds.get(names[i]!) ?? new Map<unknown, string[]>(), l = line.get(p.id);
    kinds.set(names[i]!, of.set(l, [...(of.get(l) ?? []), p.id]));
  });
  return names.map((n, i) => {
    const p = parts[i]!, of = kinds.get(n)!, l = line.get(p.id), ids = of.get(l)!;
    const said = [of.size > 1 ? `kind ${[...of.keys()].indexOf(l) + 1}` : "", ids.length > 1 ? `${ids.indexOf(p.id) + 1} of ${ids.length}` : ""].filter(Boolean).join(", ");
    if (!said) return n;
    let own = `${n} (${said})`;
    while (taken.has(own)) own += "*"; // a part typed with that very name keeps it
    taken.add(own);
    return own;
  });
}

/** A solid's look by what it is made of. Its finish is not known, so a metal with no look of its own is drawn raw. */
const SOLID_LOOKS: ReadonlyMap<string, HouseLook> = new Map([["stainless steel", "stainless"], ["pine", "pine"], ["black walnut", "walnut"], ["red oak", "red-oak"], ["white oak", "white-oak"], ["sugar maple", "maple"]]);
export const solidLook = (s: ShopSolid): HouseLook => SOLID_LOOKS.get(s.line.material) ?? "raw";

/** The meshes of a design's bent plates, by the part's id, from the exact solids its STEP has: one shape for all three files. solidMesh reads a solid's name and shapes, no more. */
export type Folds = ReadonlyMap<string, Pick<Mesh, "positions" | "indices">>;
export const foldMeshes = (built: readonly Built[]): Folds => new Map(built.flatMap(({ part, shape }) => (part.shape === "sheet" && part.sheetMetal ? [[part.id, forPlate(part.name, part.sheetMetal.geom, NO_3D, () => solidMesh({ line: { name: part.name }, shapes: [shape] } as unknown as ShopSolid))] as const] : [])));
/** A part's mesh. A bent plate's is its fold; without it the plate is refused, for its flat would be a lie. */
export function meshOf(p: Solid, folds: Folds): Pick<Mesh, "positions" | "indices"> {
  const fold = folds.get(p.id);
  if (!fold) requireFoldedGeometry([p]);
  return fold ?? mesh(p);
}

export function glb(parts: Part[], name: string, modelled: readonly ShopSolid[] = [], folds: Folds = new Map()): Uint8Array {
  const solids = parts.filter(isSolid);
  const names = nodeNames(solids, parts);
  const all = [
    ...solids.map((p, i) => ({ name: p.name, node: names[i]!, look: look(p) as HouseLook, mesh: () => meshOf(p, folds), extras: { id: p.id, role: p.role, stock: p.stock } as object })),
    ...modelled.map((s) => ({ name: s.line.name, node: solidName(s), look: solidLook(s), mesh: () => solidMesh(s), extras: { id: s.line.id, material: s.line.material } })),
  ];
  const looks = [...new Set(all.map((p) => p.look))];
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
  for (const p of all) {
    const m = p.mesh();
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
    meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, material: looks.indexOf(p.look), mode: 4 }] });
    nodes.push({ name: p.node, mesh: meshes.length - 1, translation: at, extras: p.extras });
  }
  const materials = looks.map((l) => {
    const { color, metalness, roughness } = LOOKS[l];
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255].map((c) => Math.round(srgbToLinear(c / 255) * 1e6) / 1e6);
    return { name: l, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: metalness, roughnessFactor: roughness } };
  });
  nodes.push({ name, children: all.map((_, i) => i) });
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
