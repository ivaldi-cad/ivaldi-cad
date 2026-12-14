// The browser half of the cover picture (sheet 1): draws the piece shaded, with
// dark visible edges and its shadow on the floor, the way the shop's Fusion
// cover does. render.ts bundles this file with esbuild and runs it in
// Playwright's Chromium; nothing here runs in Node. The page behind the
// canvas carries the background gradient, so the canvas itself is clear
// except for the piece and its shadow.
// Same three.js, house looks (packages/geom LOOKS) and lighting as the app's
// 3D view (packages/app/src/viewer.ts), so the cover shows what the app shows.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LOOKS, type HouseLook } from "@gerarden-cad/geom";

type V3 = [number, number, number];

export interface CoverPart { positions: number[]; indices: number[]; look: HouseLook }
export interface CoverScene {
  parts: CoverPart[];
  /** Picture size in pixels. */
  width: number;
  height: number;
  /** Perspective camera, inches, Z up; fov is vertical, in degrees. */
  camera: { position: V3; target: V3; fov: number };
  /** Where the sun stands, as a direction from the piece's centre. */
  sun: V3;
  /** The piece's box, inches: the floor is its bottom, the shadow camera covers it. */
  box: { min: V3; max: V3 };
  /** Visible edge width, pixels. */
  edge: number;
  /** How dark the shadow on the floor is, 0 to 1. */
  shadow: number;
  /** Strengths of the app's lights: studio room reflections, sky and ground, sun, fill from the viewer's side. */
  light: { environment: number; sky: number; sun: number; fill: number };
}

/** The canvas is the only DOM this needs; typed here so the Node type check needs no DOM library. */
interface Page { document: { body: { appendChild(n: unknown): unknown } } }

function drawCover(s: CoverScene): { parts: number } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(s.width, s.height);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  (globalThis as unknown as Page).document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = s.light.environment;
  const min = new THREE.Vector3(...s.box.min), max = new THREE.Vector3(...s.box.max);
  const centre = min.clone().add(max).multiplyScalar(0.5);
  const reach = max.clone().sub(min).length();

  const hemi = new THREE.HemisphereLight(0xe6ecf0, 0x3a3f44, s.light.sky);
  hemi.position.set(0, 0, 1);
  const sun = new THREE.DirectionalLight(0xffffff, s.light.sun);
  sun.position.copy(centre).addScaledVector(new THREE.Vector3(...s.sun).normalize(), reach * 2);
  sun.target.position.copy(centre);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach;
  sc.near = reach * 0.5; sc.far = reach * 4;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 6;
  const fill = new THREE.DirectionalLight(0xdfe8ef, s.light.fill);
  fill.position.set(2, 1.5, 1);
  scene.add(hemi, sun, sun.target, fill);

  // The floor shows only the shadow: the gradient behind the canvas is the rest.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(reach * 8, reach * 8), new THREE.ShadowMaterial({ opacity: s.shadow }));
  floor.position.set(centre.x, centre.y, min.z - 0.01);
  floor.receiveShadow = true;
  scene.add(floor);

  const edgeMat = new LineMaterial({ color: 0x111111, linewidth: s.edge });
  edgeMat.resolution.set(s.width, s.height);
  for (const p of s.parts) {
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.positions, 3));
    g.setIndex(p.indices);
    g = g.toNonIndexed(); // flat faces: steel edges stay sharp, as in the app
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...LOOKS[p.look], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    const edges = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(g, 25)), edgeMat);
    scene.add(edges);
  }

  const camera = new THREE.PerspectiveCamera(s.camera.fov, s.width / s.height, reach / 50, reach * 20);
  camera.up.set(0, 0, 1);
  camera.position.set(...s.camera.position);
  camera.lookAt(new THREE.Vector3(...s.camera.target));
  renderer.render(scene, camera);
  return { parts: s.parts.length };
}

(globalThis as unknown as { drawCover: typeof drawCover }).drawCover = drawCover;
