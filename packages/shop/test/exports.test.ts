import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bedPlatform, buildDesign, SCHEMA, type Design } from "@gerarden-cad/core";
import { isSolid, mesh, meshBox, meshVolume } from "@gerarden-cad/geom";
import { exportsOf, glb, INCH } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const designs: unknown[] = [
  ...["king", "queen"].map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds", `${f}.design.json`), "utf8"))),
  ...["king", "queen"].map((size): Design => ({ schema: SCHEMA, customer: "House template", job: "Sample", item: `Platform ${size}`, version: "v1", qty: 1, template: bedPlatform.ID, params: { size, finish: "black-matte" }, overrides: [] })),
];

/** Reads a GLB with three.js's own loader, separate from our writer. */
function load(bytes: Uint8Array): Promise<GLTF> {
  return new Promise((ok, no) => new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "", ok, no));
}

function volume(g: THREE.BufferGeometry): number {
  const p = g.getAttribute("position")!, ix = g.getIndex()!;
  let v = 0;
  // Measured from the part's own first corner: the file holds float32, and
  // tetrahedra from the far origin would lose the small part in the rounding.
  const o = new THREE.Vector3().fromBufferAttribute(p, 0);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < ix.count; i += 3) {
    a.fromBufferAttribute(p, ix.getX(i)).sub(o); b.fromBufferAttribute(p, ix.getX(i + 1)).sub(o); c.fromBufferAttribute(p, ix.getX(i + 2)).sub(o);
    v += a.dot(b.clone().cross(c));
  }
  return v / 6;
}

test("Part of E57: one named mesh per part, as many as the parts: every bed's GLB opens in three.js with one named mesh per part, the same volume and the same box, turned Y up", async () => {
  for (const d of designs) {
    const { parts, design } = buildDesign(d);
    const solids = parts.filter(isSolid);
    const g = await load(glb(parts, design.item));
    const meshes: THREE.Mesh[] = [];
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    assert.equal(meshes.length, solids.length, design.item);
    const names = (g.parser.json as { nodes: { name: string }[] }).nodes.map((n) => n.name);
    // Alike parts carry which one they are after the name: "Headboard / Picket 28 (2 of 9)".
    for (const p of solids) assert.ok(names.some((n) => n.replace(/ \(\d+ of \d+\)$/, "") === `${p.assembly} / ${p.name}`), p.name);
    const byId = new Map(meshes.map((m) => [m.userData.id as string, m]));
    for (const p of solids) {
      const m = byId.get(p.id);
      assert.ok(m, `${p.name}: no mesh`);
      const want = meshVolume(mesh(p)) * INCH ** 3;
      const got = volume(m.geometry);
      assert.ok(Math.abs(got - want) <= 1e-6 * want, `${p.name}: volume ${got} vs ${want}`);
      const [x0, x1, y0, y1, z0, z1] = meshBox(mesh(p));
      const box = new THREE.Box3().setFromObject(m);
      const exp = [x0 * INCH, z0 * INCH, -y1 * INCH, x1 * INCH, z1 * INCH, -y0 * INCH];
      const gotBox = [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z];
      gotBox.forEach((v, i) => assert.ok(Math.abs(v - exp[i]!) < 1e-6, `${p.name}: box ${i}`));
    }
    const all = new THREE.Box3().setFromObject(g.scene);
    assert.ok(Math.abs(all.min.y) < 1e-6, "the bed stands on the floor at y = 0");
    assert.ok(Math.abs(all.max.z) < 1e-6, "the front (model y = 0) is at z = 0, facing +Z");
  }
});

test("Part of E57: each part wears its house look: a GLB part wears its house look: Codey's beds gold satin, the platform beds black, walnut and pine", async () => {
  const mats = async (d: unknown) => {
    const { parts, design } = buildDesign(d);
    const g = await load(glb(parts, design.item));
    const out = new Set<string>();
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.add(((o as THREE.Mesh).material as THREE.Material).name); });
    return [...out].sort();
  };
  assert.deepEqual(await mats(designs[0]), ["gold-satin", "pine"]);
  assert.deepEqual(await mats(designs[2]), ["black-matte", "pine", "walnut"]);
});

test("the exports of a design: a STEP with every part named, a GLB, and the design JSON that builds the same parts", async () => {
  const d = designs[0];
  const e = await exportsOf(d);
  assert.equal(e.base, "Client A - Bed King 80x85 v1 r2");
  const text = new TextDecoder().decode(e.step).split(String.fromCharCode(13)).join("").split(String.fromCharCode(10)).join("");
  assert.match(text, /^ISO-10303-21;/);
  const { parts } = buildDesign(d);
  for (const p of parts.filter(isSolid)) assert.ok(text.includes(`${p.assembly} / ${p.name}`.replace(/'/g, "''")), p.name);
  assert.equal(new TextDecoder().decode(e.glb.slice(0, 4)), "glTF");
  assert.ok(e.stl.length > 84 && e.stl.length === 84 + 50 * new DataView(e.stl.buffer, e.stl.byteOffset).getUint32(80, true), "an STL whose size matches its triangle count");
  assert.deepEqual(buildDesign(JSON.parse(e.json)).parts, parts);
});
