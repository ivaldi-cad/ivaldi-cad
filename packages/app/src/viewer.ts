// The 3D view (HANDOFF 4.4): orbit, pan, zoom, standard views, click a part.
// Meshes come straight from the part model (packages/geom). Inches, Z up.
// Two looks: the working view (flat lighting and edge lines, tuned for reading
// parts) and the quick view (HANDOFF 4.5e: the house finishes as physically
// based materials in a studio light, filmic tone mapping and a soft shadow on
// the floor, to judge proportion and finish while designing).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { flatFace, flatFaces, LOOKS, type Look, type Mesh } from "@gerarden-cad/geom";
import type { Box, Vec3 } from "@gerarden-cad/core";
import { boxOf, explodeAt, planExplode, type Box3, type Plan } from "./explode.ts";

export type { Look };

export type Axis = "x" | "y" | "z";
export interface Measured { d: number; dx: number; dy: number; dz: number }
export type View = "front" | "back" | "left" | "right" | "top" | "bottom" | "iso";
export interface Shown { mesh: Mesh; look: Look; assembly: string; /** For the explode (explode.ts Item). */ walls?: Box3[] }
/**
 * A face of a part met by the pointer (WORKLIST D1), in the model's own inches (where the part is drawn, even while the
 * piece is pulled apart), Z up: the part, where the pointer met it, the face's outward normal, and the face's own extent.
 */
/** box: the whole face, which a sketch or a plate on it is placed by. seen: what a slice leaves of it, when one is on. */
export interface FaceHit { id: string; point: Vec3; normal: Vec3; box: Box; seen?: Box }
/** Two clicks this close in time (ms) are a double-click: about the usual system setting (Windows' default is 500). */
const DOUBLE_CLICK_MS = 500;
const PICKED = { hex: 0x0ba0cc, of: 0.5 }; // CAD: the approved page's own tint of what is picked, so the steel still shows through
const LEAST_CLEAR = 1 / 3; // CAD: the share of the view a piece is framed in when windows cover the rest
const NOTCH = 120; // CAD: one notch of a mouse wheel, as every browser counts it
const dots = () => Math.min(2, window.devicePixelRatio || 1); // CAD: dots drawn for each pixel of the page, as the screen the window is on has them
const SLIDE_MS = 300; // CAD: a touch pad's slide sends its next step sooner than this, in milliseconds

/** What the quick view adds to each house look (LOOKS stays the colour, metalness and roughness): powder coat is a pigment in a cured resin skin, so it carries a thin satin coat. */
const QUICK: Record<Look, Partial<THREE.MeshPhysicalMaterialParameters>> = {
  "gold-satin": { clearcoat: 0.35, clearcoatRoughness: 0.4 },
  "black-matte": { clearcoat: 0.15, clearcoatRoughness: 0.7 },
  red: { clearcoat: 0.3, clearcoatRoughness: 0.5 },
  "powder-coat": { clearcoat: 0.3, clearcoatRoughness: 0.5 },
  raw: { clearcoat: 0.25, clearcoatRoughness: 0.45 },
  walnut: { clearcoat: 0.2, clearcoatRoughness: 0.55 },
  pine: { clearcoat: 0.15, clearcoatRoughness: 0.6 },
  oak: { clearcoat: 0.2, clearcoatRoughness: 0.55 },
  "ebony-oak": { clearcoat: 0.2, clearcoatRoughness: 0.55 },
  "white-oak": { clearcoat: 0.2, clearcoatRoughness: 0.55 },
  "red-oak": { clearcoat: 0.2, clearcoatRoughness: 0.55 },
  maple: { clearcoat: 0.2, clearcoatRoughness: 0.55 },
};

/**
 * Where the camera stands, as a direction from the model's centre. Views are named by where the viewer stands, so
 * front, back, left, right and top are literal. Iso stands on the customer's side, as the renders do: this is a bed's,
 * at its foot (+Y); a piece seen from its front gets it turned half way round, so both look at the near left corner.
 */
const DIRS: Record<View, [number, number, number]> = {
  front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 0, 1], bottom: [0, 0, -1], iso: [0.9, 1.5, 0.95],
};
/** The customer's side: a bed is seen from its foot ("back"), everything else from its front. */
export type Side = "front" | "back";
/** Turned half way round about Z for a piece seen from its front (the lights and studio turn with the iso camera). */
const turn = (v: [number, number, number], side: Side): [number, number, number] => (side === "front" ? [-v[0], -v[1], v[2]] : v);

/**
 * A room as the steel reflects it, 128 pixels a side. three.js makes it 256 or more, which froze the page for about 4.5 s
 * at opening on a computer with no graphics card (PR 108's CI, 23 Dec 2026). Its size option goes no lower, so its
 * private size is set here (three 0.187.0); app.browser.test.ts fails if a later three undoes this.
 */
function reflected(renderer: THREE.WebGLRenderer, room: THREE.Scene, blur: number): THREE.Texture {
  const maker = new THREE.PMREMGenerator(renderer);
  Object.assign(maker, { _setSize(this: { _cubeSize: number }) { this._cubeSize = 128; } }); // CAD: pixels, not inches
  return maker.fromScene(room, blur).texture;
}

/**
 * The quick view's light: a photo studio built in a few lines (no image files),
 * blurred into an environment map. A grey room with a light floor and one side
 * brighter than the other, a dim soft box overhead, a warm key box on the iso
 * camera's side, a cool strip and a rim. Metal needs light and dark to
 * reflect: in a plain white room gold reads as cream.
 */
function studio(): THREE.Scene {
  const s = new THREE.Scene();
  const box = (w: number, h: number, at: [number, number, number], glow: number, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(glow), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  const room = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  const pos = room.geometry.getAttribute("position");
  const col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    // The sphere is made Y up and turned below so Z is up: local Y becomes Z and local Z becomes -Y.
    const up = pos.getY(i) / 40, x = pos.getX(i) / 40, y = -pos.getZ(i) / 40;
    const v = Math.max(0.06, (up > 0 ? 0.26 + 0.06 * up : 0.26 + 0.24 * -up) + 0.12 * (0.7 * x - 0.7 * y));
    col.push(v, v, v * 1.02);
  }
  room.geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  room.rotation.x = Math.PI / 2;
  s.add(room);
  box(26, 26, [0, 0, 24], 1.1);
  box(16, 22, [22, 12, 12], 4, 0xfff4e6);
  box(5, 24, [-10, 26, 6], 1.6, 0xeef4ff);
  box(22, 6, [-20, -20, 14], 1.8);
  return s;
}

export class Viewer {
  readonly ok: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 10000);
  private controls!: OrbitControls;
  private group = new THREE.Group();
  private meshes = new Map<string, THREE.Mesh>();
  /** The parts being drawn (QA UX-01): see-through, in the accent blue, never picked or measured. */
  private ghosts = new THREE.Group();
  /** Their box (empty when nothing is being drawn): Fit and Home frame it with the piece (QA review R1). */
  private ghostBox = new THREE.Box3();
  /** Bumped whenever what is shown changes, so the view says again how many parts are out of sight. */
  private shownStamp = 0;
  private selected: string | null = null;
  private hovered = new Set<string>();
  private box = new THREE.Box3();
  /** What the camera frames: the piece, or a 24 in space at the origin while nothing is drawn (0 / 0 made the camera NaN). */
  private frame = new THREE.Box3();
  private framedNothing = true;
  onPick: (id: string | null) => void = () => {};
  /** While picking a face (pickFace), the face a click lands on, instead of a part pick; a click on nothing does nothing. */
  onFace: (f: FaceHit) => void = () => {};
  private facing = false;
  /** While picking a face, the part a pick goes through: the saved copy of the plate being edited (D1 review R1). */
  private faceSkip: string | null = null;
  /** Called with each finished measurement, or null when a first point is waiting for its second. */
  onMeasure: (m: Measured | null) => void = () => {};
  /** Called when a slice, one group alone, a hidden part or the explode may have taken something out of sight, or a new piece is shown. */
  onSight: () => void = () => {};
  private measuring = false;
  private first: THREE.Vector3 | null = null;
  private ruler = new THREE.Group();
  private cut = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  private quickOn = false;
  private apart = 0;
  private working: THREE.Light[] = [];
  private side: Side = "back";
  private sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private fill = new THREE.DirectionalLight(0xdfe8ef, 0.7);
  private key = new THREE.DirectionalLight(0xfff6ea, 1.6);
  private workRoom: THREE.Texture | null = null;
  private studioRoom: THREE.Texture | null = null;
  private floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ color: 0x1d2125, opacity: 0.32 }));
  /** The explode, planned once per design (explode.ts); r0 the piece's size together, for the camera. */
  plan: Plan | null = null;
  private r0 = 1;
  private c0 = new THREE.Vector3();
  /** Pointed at in the view (not a list line): lit softly, nothing ghosted. */
  private pre: string | null = null;
  /** Show-only: the assembly shown, and whether the rest are ghosted (X-ray) rather than hidden. */
  private only: string | null = null;
  private xray = false;
  /** Parts hidden from the browser tree (its eye buttons), by id: they go whatever show-only says (UI step 1, 11 Dec). */
  private hidden = new Set<string>();
  /** Called whenever the camera turns, with its rotation (world to camera, 3x3 row by row): the view cube turns with it. */
  onCamera: (r: number[]) => void = () => {};
  /** The new screen draws its sizes over the view (step S3): told the whole camera, model inches to the view, 4 by 4 and column by column, at once and at each change. */
  private onLens: ((m: number[]) => void) | null = null;
  private lensSaid = "";
  watch(tell: ((m: number[]) => void) | null): void { this.onLens = tell; this.lensSaid = ""; this.sayLens(); }
  /** The same for whatever else stands over the view beside it (the handle of the slice); gives back how to stop. */
  private followers = new Set<(m: number[]) => void>();
  follow(tell: (m: number[]) => void): () => void { this.followers.add(tell); this.lensSaid = ""; this.sayLens(); return () => { this.followers.delete(tell); }; }
  /** Says it now, not at the next picture: what is drawn over the view stands right before the next key or click can come (step S13). */
  private sayLens(): void {
    if (!this.onLens && !this.followers.size) return;
    this.camera.updateMatrixWorld();
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements.slice(), says = m.map((x) => x.toFixed(5)).join(","); // CAD: decimals enough to tell one picture from the next
    if (says !== this.lensSaid) { this.lensSaid = says; this.onLens?.(m); for (const tell of this.followers) tell(m); }
  }
  /** Called as the pointer moves over the view: the part under it (or null) and where the pointer is in the view. */
  onHover: (id: string | null, x: number, y: number) => void = () => {};
  /** Right-click on a part (not a right-drag, which pans): the part and where, on the page. */
  onMenu: (id: string, x: number, y: number) => void = () => {};
  /** Overall sizes on the model: three dimension lines and their labels. */
  private dimsOn = false;
  private dimLines = new THREE.Group();
  private dimLabels: { el: HTMLElement; at: THREE.Vector3 }[] = [];
  /** How a dimension reads ("72-1/2""); set by the app. */
  format: (inches: number) => string = (x) => `${x.toFixed(2)}"`;

  private el: HTMLElement;
  /**
   * Drawn only when something changes (found on Dave's PC, 13 Dec 2026: drawn every frame, three pages with software GL
   * starved the PC, and on the laptop it is battery and heat for nothing). Any call on the view from outside its own frame
   * marks it to be drawn (see the constructor), and so does the camera while it moves or glides.
   */
  private dirty = true;
  private inFrame = false;

  constructor(el: HTMLElement) {
    this.el = el;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      this.ok = false;
      el.classList.add("no-webgl");
      return;
    }
    this.ok = true;
    this.renderer.setPixelRatio(dots());
    this.renderer.setClearColor(0x000000, 0);
    el.appendChild(this.renderer.domElement);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // Every method of the view, called from outside its own frame (a click, a key, the app, a resize, a pointer over a part),
    // marks the view to be drawn on the next frame. Wrapped here, so a method added later is covered without a word.
    for (let o = Object.getPrototypeOf(this); o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
      for (const k of Object.getOwnPropertyNames(o)) {
        const f = (this as unknown as Record<string, unknown>)[k];
        if (k === "constructor" || typeof f !== "function" || Object.prototype.hasOwnProperty.call(this, k)) continue;
        (this as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => { if (!this.inFrame) this.dirty = true; return (f as (...x: unknown[]) => unknown).apply(this, a); };
      }
    }
    // A wheel notch moves the camera in the controls' own event, before the frame asks: without this it showed only at the next move of the pointer.
    this.controls.addEventListener("change", () => { this.dirty = true; });
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    // A soft studio room for the steel to reflect; without it metal reads dark.
    this.workRoom = this.scene.environment = reflected(this.renderer, new RoomEnvironment(), 0.04);
    this.scene.environmentIntensity = 0.8;
    const hemi = new THREE.HemisphereLight(0xe6ecf0, 0x3a3f44, 0.8);
    hemi.position.set(0, 0, 1);
    const { sun, fill } = this;
    this.face("back");
    this.working = [hemi, sun, fill];
    // The quick view: one warm key light, high on the iso camera's side, casts a soft shadow on the floor; the studio room does the rest.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // drawn again only when the piece moves
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.radius = 6;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.04;
    this.floor.receiveShadow = true;
    this.key.visible = this.floor.visible = false;
    this.scene.add(hemi, sun, fill, this.key, this.key.target, this.floor, this.group, this.ghosts, this.ruler, this.dimLines);
    // A new size empties the canvas, and the browser says so after this frame's turn: without a picture at once an empty view is painted (step S13).
    new ResizeObserver(() => { this.resize(); turn(); }).observe(el);
    // A click (not a drag) picks the part under the pointer.
    let down: [number, number] | null = null;
    // The last face picked, when and where: a second click there soon after is the rest of a double-click on the face, not
    // a part pick that would leave the sketch for the Part tab (D1 review R4).
    let faced: { t: number; x: number; y: number } | null = null;
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const again = faced && e.timeStamp - faced.t < DOUBLE_CLICK_MS && Math.hypot(e.clientX - faced.x, e.clientY - faced.y) <= 4;
      faced = null;
      if (this.measuring) this.measureAt(e.clientX, e.clientY);
      else if (this.facing) { const f = this.faceAt(e.clientX, e.clientY); if (f) { faced = { t: e.timeStamp, x: e.clientX, y: e.clientY }; this.onFace(f); } }
      else if (!again) this.onPick(this.pickAt(e.clientX, e.clientY));
    });
    // Pointing (no button down, not measuring): the part under the pointer, once a frame at most.
    let wanted: [number, number] | null = null;
    canvas.addEventListener("pointermove", (e) => {
      this.here = e.buttons || this.measuring ? null : [e.clientX, e.clientY];
      if (e.buttons || this.measuring) { if (this.pre) this.preselect(null); return; }
      const first = !wanted;
      wanted = [e.clientX, e.clientY];
      if (first) requestAnimationFrame(() => {
        if (!wanted) return;
        const [x, y] = wanted; wanted = null;
        this.pointAt(x, y);
      });
    });
    canvas.addEventListener("pointerleave", () => { wanted = this.here = null; this.preselect(null); this.onHover(null, 0, 0); });
    // Right-click on a part opens its menu (UI step 4); a right-drag pans, as before, and opens nothing.
    let rightDown: [number, number] | null = null;
    canvas.addEventListener("pointerdown", (e) => { if (e.button === 2) rightDown = [e.clientX, e.clientY]; });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (rightDown && Math.hypot(e.clientX - rightDown[0], e.clientY - rightDown[1]) > 4) { rightDown = null; return; }
      rightDown = null;
      const id = this.pickAt(e.clientX, e.clientY);
      if (id) this.onMenu(id, e.clientX, e.clientY);
    });
    // The keyboard (QA 2026-12-09, H10): the view is reached by Tab, has a name, turns with the arrow keys and zooms with + and -.
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "3D view of the piece. Drag or use the arrow keys to turn it, + and - to zoom.");
    canvas.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = THREE.MathUtils.degToRad(e.shiftKey ? 3 : 15);
      const keys: Record<string, () => void> = {
        ArrowLeft: () => this.orbit(-step, 0), ArrowRight: () => this.orbit(step, 0),
        ArrowUp: () => this.orbit(0, -step), ArrowDown: () => this.orbit(0, step),
        "+": () => this.zoom(1 / 1.2), "=": () => this.zoom(1 / 1.2), "-": () => this.zoom(1.2), _: () => this.zoom(1.2),
      };
      const k = keys[e.key];
      if (!k) return;
      e.preventDefault();
      e.stopPropagation();
      k();
    });
    // The number of shader programs built so far, on the view for the tests (a switch that builds none is a quick switch); written only when it changes.
    let programs = -1;
    let turned = "", told = this.onCamera;
    let sight = "", shown = this.shownStamp;
    const tick = () => { requestAnimationFrame(tick); turn(); };
    const turn = () => {
      this.inFrame = true;
      try {
        // The camera moving or gliding (OrbitControls says so) is a change too.
        if (this.controls.update()) this.dirty = true;
        // Moved to a screen with other dots, or zoomed: the view can keep its size, and then nothing else tells of it (E54).
        if (this.renderer.getPixelRatio() !== dots()) { this.renderer.setPixelRatio(dots()); this.dirty = true; }
        // The view cube can come to listen after the first picture: it is told at once, or it would not show before the first turn.
        if (this.onCamera !== told) { told = this.onCamera; turned = ""; this.dirty = true; }
        if (!this.dirty) return;
        this.dirty = false;
        draw();
      } finally { this.inFrame = false; }
    };
    const draw = () => {
      this.renderer.render(this.scene, this.camera);
      const e = this.camera.matrixWorldInverse.elements, rot = [e[0]!, e[4]!, e[8]!, e[1]!, e[5]!, e[9]!, e[2]!, e[6]!, e[10]!];
      const key = rot.map((x) => x.toFixed(3)).join(",");
      if (key !== turned) { turned = key; this.onCamera(rot); }
      if (this.dimsOn) this.placeLabels();
      this.sayLens();
      // For the tests: how many parts shown are not wholly in sight, written when the camera or the parts change.
      const seen = `${this.camera.matrixWorld.elements.map((x) => x.toFixed(3)).join(",")} ${this.camera.aspect.toFixed(3)} ${this.shownStamp}`;
      if (seen !== sight) {
        sight = seen;
        if (shown !== this.shownStamp) { shown = this.shownStamp; this.onSight(); }
        // What stands still under the pointer can go, or another part come there: a slice, a hidden part, a turn by the keys.
        if (this.page && this.here && this.pickAt(...this.here, this.facing ? this.faceSkip : null) !== this.pre) { this.pointAt(...this.here); this.dirty = true; }
        el.dataset.outside = String([...this.meshes.values()].filter((m) => m.visible && !this.inSight(m)).length);
        el.dataset.ghostsOutside = String((this.ghosts.children as THREE.Mesh[]).filter((m) => !this.inSight(m)).length);
      }
      const n = this.renderer.info.programs?.length ?? 0;
      if (n !== programs) el.dataset.programs = String(programs = n);
    };
    requestAnimationFrame(tick);
  }

  /** Where the pointer rests over the view, on the page, with no button down. */
  private here: [number, number] | null = null;
  /** Lights the part there, and says which it is. */
  private pointAt(x: number, y: number): void {
    const id = this.pickAt(x, y, this.facing ? this.faceSkip : null);
    if (id !== this.pre) this.preselect(id);
    const r = this.el.getBoundingClientRect();
    this.onHover(id, x - r.left, y - r.top);
  }

  /** cameraKey() as view() or fit() left it (null before the first framing). */
  private framedAt: string | null = null;
  private straight = false;

  private resize(): void {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.lens();
    // Still where view() or fit() last put it: frame the piece again for the new shape. A user's own orbit or zoom stays.
    if (this.framedAt && this.framedAt === this.cameraKey()) this.fit();
  }

  /** Windows over the edges of the view, in pixels (the new screen, step S3), or null for none, as in the old screen. */
  private cover: { left: number; top: number; right: number; bottom: number } | null = null;
  /** How far the middle of the picture stands off the middle of the view, set when the piece is framed. */
  private middle = [0, 0] as [number, number];
  /** With along, a view the user turned or zoomed goes along to the new clear part too, at the same angle: the whole job opens or closes. */
  setCover(cover: Viewer["cover"], along = false): void {
    const own = along && this.ok && this.framedAt !== this.cameraKey(), was = own ? this.distance(1) : 1; // CAD: the ratio of two distances, so any size will do
    this.cover = cover;
    if (!cover) this.middle = [0, 0];
    if (own) {
      const { across, up } = this.clear(), { target } = this.controls;
      this.middle = [across.off, up.off];
      this.camera.position.sub(target).multiplyScalar(this.distance(1) / was).add(target); // CAD: the same ratio
      this.controls.update();
    }
    if (this.ok) this.resize();
  }

  /** What the windows leave clear, each way: its share of the view, and how far its middle is off. Never under a third, so the piece is still framed when they cover the rest. */
  private clear(): { across: { share: number; off: number }; up: { share: number; off: number } } {
    const { left, top, right, bottom } = this.cover ?? { left: 0, top: 0, right: 0, bottom: 0 };
    const one = (size: number, a: number, b: number) => {
      const free = Math.max(size * LEAST_CLEAR, size - a - b), most = (size - free) / 2;
      return { share: size ? free / size : 1, off: Math.max(-most, Math.min(most, (b - a) / 2)) };
    };
    return { across: one(this.el.clientWidth, left, right), up: one(this.el.clientHeight, top, bottom) };
  }

  /** The picture as it is framed: with its middle in the clear part, or as it always was with nothing over the view. */
  private lens(): void {
    const w = this.el.clientWidth, h = this.el.clientHeight, [x, y] = this.middle;
    if (x || y) this.camera.setViewOffset(w, h, x, y, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /**
   * The mouse of the approved page (step S3): the middle button slides the view, with Shift it turns it, the wheel zooms at the
   * pointer, two fingers on a touch pad slide it, and the left button only picks. Off, it is as it always was.
   */
  private page = false;
  pageMouse(on: boolean): void {
    if (!this.ok) return;
    const { ROTATE, DOLLY, PAN } = THREE.MOUSE;
    this.page = on;
    this.controls.mouseButtons = on ? { LEFT: null, MIDDLE: PAN, RIGHT: null } : { LEFT: ROTATE, MIDDLE: DOLLY, RIGHT: PAN };
    this.controls.zoomToCursor = on;
    this.renderer.domElement[on ? "addEventListener" : "removeEventListener"]("wheel", this.slide as EventListener, { capture: true, passive: false });
    this.label(this.words);
  }
  /**
   * Two fingers on a touch pad. A pinch comes with ctrlKey and zooms; a mouse wheel moves in whole notches of 120 and never sideways.
   * shortcut: a wheel that spins without notches slides the view, a setting for it when someone here has one.
   */
  private pad = { on: false, at: 0 };
  private slide = (e: WheelEvent): void => {
    const notch = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
    const on = !e.ctrlKey && (!!e.deltaX || notch % NOTCH !== 0 || (this.pad.on && e.timeStamp - this.pad.at < SLIDE_MS));
    this.pad = { on, at: e.timeStamp };
    if (!on) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.controls.pan(-e.deltaX, -e.deltaY);
  };

  /** Where the camera stands and looks, for telling whether anyone has moved it since view() or fit() framed the piece. */
  private cameraKey(): string {
    return [...this.camera.position.toArray(), ...this.controls.target.toArray()].map((x) => x.toFixed(4)).join(",");
  }

  /** Turn the iso camera's side, its lights and the studio to the customer's side. */
  private face(side: Side): void {
    this.side = side;
    this.sun.position.set(...turn([-1, -2, 3], side));
    this.fill.position.set(...turn([2, 1.5, 1], side));
    this.scene.environmentRotation.set(0, 0, side === "front" ? Math.PI : 0);
  }

  /**
   * On while the solid modeller works (the new screen, step S3): the view keeps what it shows until the answer is there, where
   * it was empty for a moment and then set the camera anew. Another design is never held back.
   */
  waiting = false;
  show(items: Shown[], keepView = false, side: Side = "back"): void {
    if (!this.ok || (this.waiting && keepView)) return;
    this.face(side);
    for (const m of this.meshes.values()) { m.geometry.dispose(); m.userData.work.dispose(); m.userData.quick?.dispose(); }
    this.group.clear();
    this.meshes.clear();
    for (const { mesh, look, assembly } of items) {
      let g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
      g.setIndex(mesh.indices);
      g = g.toNonIndexed(); // flat faces: steel edges stay sharp
      g.computeVertexNormals();
      const work = new THREE.MeshStandardMaterial({ ...LOOKS[look], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const m = new THREE.Mesh(g, work);
      g.computeBoundingBox();
      m.castShadow = m.receiveShadow = true;
      m.userData = { id: mesh.id, assembly, look, work, centre: g.boundingBox!.getCenter(new THREE.Vector3()), mesh };
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.35 }));
      m.add(edges);
      this.group.add(m);
      this.meshes.set(mesh.id, m);
    }
    this.shownStamp++;
    this.el.dataset.shown = String(this.meshes.size); // how many parts are in the view (tests, C1)
    this.box.setFromObject(this.group);
    const wasEmpty = this.framedNothing;
    this.framedNothing = this.box.isEmpty();
    this.frame = this.framedNothing ? new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(24, 24, 24)) : this.box.clone();
    // The explode (explode.ts): each assembly straight out in its stage, the way Gorilla Tables comes apart.
    const mid = this.frame.getCenter(new THREE.Vector3());
    this.plan = planExplode(items.map(({ mesh, assembly, walls }) => ({ id: mesh.id, assembly, box: boxOf(mesh.positions), walls })), side);
    this.r0 = this.frame.getSize(new THREE.Vector3()).length() / 2;
    this.c0.copy(mid);
    this.apart = 0;
    this.pre = null;
    this.only = null;
    this.hidden = new Set();
    this.el.dataset.hidden = "0";
    // The floor and the key light's shadow box follow the piece.
    const size = this.frame.getSize(new THREE.Vector3());
    const r = size.length() / 2;
    this.floor.scale.set(r * 8, r * 8, 1);
    this.floor.position.set(mid.x, mid.y, this.frame.min.z - 0.02);
    this.key.target.position.copy(mid);
    this.key.position.copy(mid).addScaledVector(new THREE.Vector3(...turn([0.8, 0.45, 1.4], this.side)).normalize(), r * 2.5);
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -r * 1.6; sc.right = sc.top = r * 1.6;
    sc.near = r * 0.5; sc.far = r * 4.5;
    sc.updateProjectionMatrix();
    this.clearMeasure();
    this.drawDims();
    this.section(...this.sliced); // the box it is a share of may be another now
    if (this.selected && !this.meshes.has(this.selected)) this.selected = null;
    this.quick(this.quickOn); // also paints
    // A view framed on nothing (a design from scratch) frames the first parts drawn.
    // A page looked straight at (the new screen's sketch, step S3) stays as it is.
    if (!keepView || (wasEmpty && !this.straight)) this.view("iso");
    // Make the quick view's light and materials while nothing else is going on, so the switch itself is quick.
    delete this.el.dataset.quickReady;
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => this.prepare(), { timeout: 1000 });
  }

  /**
   * After a part is made (QA UX-01): when any of these parts is not wholly in sight, frame the whole piece again from where
   * the camera looks now; when they are all in sight, the user's view stays as it is.
   */
  keepInSight(ids: string[]): void {
    if (!this.ok) return;
    if (ids.some((id) => { const m = this.meshes.get(id); return !!m && !this.inSight(m); })) this.fit();
  }

  /** A part wholly inside what the camera sees (its box's eight corners). */
  private inSight(m: THREE.Mesh): boolean {
    this.camera.updateMatrixWorld();
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const b = m.geometry.boundingBox!, p = new THREE.Vector3();
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) if (!f.containsPoint(p.set(x, y, z).add(m.position))) return false;
    return true;
  }

  /**
   * The parts being drawn (QA UX-01), as ghosts: see-through in the accent blue with their edges drawn, so they read as not
   * made yet. They are not parts of the piece: never picked, hidden, exploded or measured. They are kept in sight while
   * they are drawn (QA review R1): when one first shows, or moves, out of what the camera sees, the view frames the piece
   * and the ghosts again from where it looks; Fit and Home frame them with the piece.
   */
  ghost(items: Shown[]): void {
    if (!this.ok) return;
    for (const c of [...this.ghosts.children] as THREE.Mesh[]) {
      c.geometry.dispose(); (c.material as THREE.Material).dispose();
      for (const e of c.children as THREE.LineSegments[]) { e.geometry.dispose(); (e.material as THREE.Material).dispose(); }
    }
    this.ghosts.clear();
    for (const { mesh } of items) {
      let g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
      g.setIndex(mesh.indices);
      g = g.toNonIndexed();
      g.computeVertexNormals();
      g.computeBoundingBox();
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x15b0de, transparent: true, opacity: 0.3, depthWrite: false }));
      m.renderOrder = 5;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: 0x15b0de, transparent: true, opacity: 0.95 }));
      edges.renderOrder = 6;
      m.add(edges);
      this.ghosts.add(m);
    }
    this.el.dataset.ghosts = String(items.length); // for the tests
    this.shownStamp++;
    this.ghostBox.setFromObject(this.ghosts);
    if ((this.ghosts.children as THREE.Mesh[]).some((m) => !this.inSight(m))) this.fit();
  }

  /**
   * How far off the camera stands to see the whole of a ball of radius r: by the view's height, or by its width when the view
   * is the narrower way (QA review R1: in a window under about 1100 wide the view is taller than wide, and Home cut the
   * piece off at both sides).
   */
  private distance(r: number): number {
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), clear = this.clear();
    const up = Math.atan(half * clear.up.share), across = Math.atan(half * this.camera.aspect * clear.across.share);
    return r / Math.sin(Math.min(up, across)) * 1.05;
  }

  /** What Home and Fit frame: the piece, and the parts being drawn with it. */
  private framed(): THREE.Box3 {
    if (this.cover) { const { across, up } = this.clear(); this.middle = [across.off, up.off]; this.lens(); }
    return this.ghostBox.isEmpty() ? this.frame : this.frame.clone().union(this.ghostBox);
  }

  /**
   * The quick view's studio light and materials, made once per design, and
   * drawn once into a single corner pixel (under the tool bar) so the graphics
   * driver has built its shaders before anyone asks: the first switch is then
   * as quick as the rest.
   */
  private prepare(): void {
    if (!this.studioRoom) this.studioRoom = reflected(this.renderer, studio(), 0.03);
    let fresh = false;
    for (const m of this.meshes.values()) {
      if (m.userData.quick) continue;
      const look = m.userData.look as Look;
      m.userData.quick = new THREE.MeshPhysicalMaterial({ ...LOOKS[look], ...QUICK[look] });
      fresh = true;
    }
    if (fresh && !this.quickOn) {
      const r = this.renderer;
      this.stage(true);
      r.shadowMap.needsUpdate = true;
      r.setScissorTest(true);
      r.setScissor(0, 0, 1, 1);
      r.render(this.scene, this.camera);
      r.setScissorTest(false);
      this.stage(false);
    }
    this.el.dataset.quickReady = "yes"; // for the tests: the quick view is ready to switch to
  }

  /** The quick view (true) or the working view (false). */
  quick(on: boolean): void {
    if (!this.ok) return;
    this.quickOn = on;
    if (on) this.prepare();
    this.stage(on);
    this.renderer.shadowMap.needsUpdate = true;
    this.el.classList.toggle("quick", on);
    this.paint();
  }

  /** Materials, lights and renderer set for one view or the other. */
  private stage(on: boolean): void {
    for (const m of this.meshes.values()) {
      m.material = on ? m.userData.quick : m.userData.work;
      (m.children[0] as THREE.LineSegments).visible = !on;
    }
    for (const l of this.working) l.visible = !on;
    this.key.visible = on;
    this.floor.visible = on && this.apart === 0;
    this.renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = on ? 1.2 : 1;
    this.renderer.shadowMap.enabled = on;
    this.scene.environment = on ? this.studioRoom : this.workRoom;
    this.scene.environmentIntensity = on ? 1 : 0.8;
  }

  /**
   * Stop what is left of a mouse turn, pan or zoom: the controls glide it out a little each frame, and a jump to a set view
   * let the rest carry on, so Home landed beside the iso view (found on Dave's PC, 13 Dec 2026, where frames are late).
   */
  private still(): void {
    // OrbitControls keeps the glide in private fields (three 0.187.0); if a later three renames them, Home and Fit still work.
    const c = this.controls as unknown as { _sphericalDelta?: THREE.Spherical; _panOffset?: THREE.Vector3; _scale?: number };
    c._sphericalDelta?.set(0, 0, 0); c._panOffset?.set(0, 0, 0); if (c._scale !== undefined) c._scale = 1;
  }

  /** Put the camera at a standard view, framing the whole model and any part being drawn. */
  view(v: View, only?: Box): void {
    if (!this.ok) return;
    this.still();
    const all = this.framed(), box = only ? new THREE.Box3(new THREE.Vector3(only[0], only[2], only[4]), new THREE.Vector3(only[1], only[3], only[5])) : all; // CAD: a box is x0 x1 y0 y1 z0 z1
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2;
    const d = new THREE.Vector3(...(v === "iso" ? turn(DIRS.iso, this.side) : DIRS[v])).normalize();
    this.el.dataset.eye = d.toArray().map((x) => x.toFixed(3)).join(","); // for the tests: where the camera stands
    this.camera.position.copy(c).addScaledVector(d, this.distance(r));
    const flat = v === "top" || v === "bottom";
    this.camera.up.set(0, flat ? 1 : 0, flat ? 0 : 1);
    this.controls.target.copy(c);
    this.camera.lookAt(c);
    this.controls.update();
    this.el.dataset.far = this.camera.position.distanceTo(c).toFixed(3);
    this.straight = !!only && v !== "iso";
    this.framedAt = only ? null : this.cameraKey(); // a page looked at stays as it is when a panel or the window changes
    this.sayLens();
  }

  /** The box round a part, or round the whole piece as it is shown; null for nothing. */
  bounds(id?: string): Box | null {
    const m = id === undefined ? null : this.meshes.get(id), b = id === undefined ? this.box : m ? m.geometry.boundingBox!.clone().translate(m.position) : null;
    return !b || b.isEmpty() ? null : [b.min.x, b.max.x, b.min.y, b.max.y, b.min.z, b.max.z];
  }

  /** The clicked part, in strong blue (or none). */
  select(id: string | null): void {
    this.selected = id;
    this.paint();
  }

  /** Parts under the pointer in a list, in light blue (Dave's ask on Gorilla Tables). */
  hover(ids: string[]): void {
    this.hovered = new Set(ids);
    this.paint();
  }

  /** Show only the parts of one assembly, or everything (null); with xray the rest stay as glass instead of going. */
  isolate(assembly: string | null, xray = false): void {
    this.only = assembly;
    this.xray = xray;
    this.applyVisible();
  }

  /** Hide these parts (the browser tree's eyes), or none; show-only still applies to the rest. */
  hide(ids: Iterable<string>): void {
    this.hidden = new Set(ids);
    this.el.dataset.hidden = String([...this.meshes.keys()].filter((id) => this.hidden.has(id)).length); // for the tests
    this.applyVisible();
  }

  private applyVisible(): void {
    this.shownStamp++;
    const a = this.only;
    for (const m of this.meshes.values()) m.visible = !this.hidden.has(m.userData.id) && (!a || this.xray || m.userData.assembly === a);
    if (this.ok) this.renderer.shadowMap.needsUpdate = true;
    this.paint();
  }

  /** The view's name for a screen reader: what is shown and how to turn it. */
  private words = "the piece";
  label(words: string): void {
    this.words = words;
    if (this.ok) this.renderer.domElement.setAttribute("aria-label", `3D view of ${words}. ${this.page ? "Drag the view cube" : "Drag"} or use the arrow keys to turn it, + and - to zoom.`);
  }

  /** Turn the camera around the point it looks at: around Z (left and right), and up and down, never past straight above or below. */
  orbit(around: number, tilt: number): void {
    if (!this.ok) return;
    const off = this.camera.position.clone().sub(this.controls.target);
    const r = off.length();
    const theta = Math.atan2(off.y, off.x) + around;
    const phi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(off.z / r, -1, 1)) + tilt, 0.02, Math.PI - 0.02);
    off.set(r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi));
    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(this.controls.target).add(off);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.noteCamera();
  }

  /** Move the camera toward (factor below 1) or away from (above 1) the point it looks at. */
  zoom(factor: number): void {
    if (!this.ok) return;
    const off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(factor);
    this.camera.position.copy(this.controls.target).add(off);
    this.controls.update();
    this.noteCamera();
  }

  /** For the tests: where the camera stands (a unit direction from the point it looks at) and how far off. */
  private noteCamera(): void {
    const off = this.camera.position.clone().sub(this.controls.target);
    this.el.dataset.far = off.length().toFixed(3);
    this.el.dataset.eye = off.normalize().toArray().map((x) => x.toFixed(3)).join(",");
  }

  /** Frame the whole piece, and any part being drawn, again from where the camera looks now (the navigation bar's Fit). */
  fit(): void {
    if (!this.ok) return;
    this.still();
    const box = this.framed(), c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2;
    const d = this.camera.position.clone().sub(this.controls.target).normalize();
    this.el.dataset.eye = d.toArray().map((x) => x.toFixed(3)).join(","); // for the tests: where the camera stands
    this.camera.position.copy(c).addScaledVector(d, this.distance(r));
    this.controls.target.copy(c);
    this.camera.lookAt(c);
    this.controls.update();
    this.el.dataset.far = this.camera.position.distanceTo(c).toFixed(3);
    this.framedAt = this.cameraKey();
  }

  /** The part pointed at in the view, lit softly. */
  private preselect(id: string | null): void {
    this.pre = id;
    this.el.dataset.pointed = id ?? "";
    this.paint();
  }

  /**
   * Pull the piece apart: 0 together, 1 every assembly out, in stages (explode.ts). The camera keeps its angle and
   * pulls back as the piece grows, so the whole of it stays in view; together again, it is exactly where it was.
   */
  explode(f: number): void {
    if (!this.plan) return;
    const before = this.spread(this.apart);
    for (const m of this.meshes.values()) m.position.set(...explodeAt(this.plan.moves.get(m.userData.id), f));
    this.apart = f;
    this.shownStamp++;
    // Pulled apart, parts drop below the floor: the floor steps aside.
    this.floor.visible = this.quickOn && f === 0;
    this.dimLines.visible = f === 0;
    for (const l of this.dimLabels) l.el.hidden = f !== 0 || !this.dimsOn;
    if (!this.ok) return;
    this.renderer.shadowMap.needsUpdate = true;
    const after = this.spread(f);
    // Same angle, the distance and target scaled with the piece: back together, the camera is back where it stood.
    const off = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.sub(before.c).add(after.c);
    this.camera.position.copy(this.controls.target).addScaledVector(off, after.r / before.r);
    this.controls.update();
    this.el.dataset.explode = f.toFixed(3); // for the tests
  }

  /** The middle and size of the piece at an explode value (its parts' boxes, moved). */
  private spread(f: number): { c: THREE.Vector3; r: number } {
    if (f === 0 || !this.plan) return { c: this.c0.clone(), r: this.r0 };
    const b = new THREE.Box3(), t = new THREE.Box3();
    for (const m of this.meshes.values()) {
      const g = m.geometry.boundingBox!;
      b.union(t.copy(g).translate(new THREE.Vector3(...explodeAt(this.plan.moves.get(m.userData.id), f))));
    }
    return { c: b.getCenter(new THREE.Vector3()), r: Math.max(this.r0, b.getSize(new THREE.Vector3()).length() / 2) };
  }

  /** Overall sizes on the model: width along the front bottom, depth along the right side, height up the front right corner. */
  dims(on: boolean): void {
    this.dimsOn = on;
    this.drawDims();
  }

  private drawDims(): void {
    for (const c of [...this.dimLines.children]) { this.dimLines.remove(c); (c as THREE.Line).geometry?.dispose(); }
    for (const l of this.dimLabels) l.el.remove();
    this.dimLabels = [];
    if (!this.dimsOn || this.box.isEmpty() || !this.ok) return;
    const b = this.box, s = b.getSize(new THREE.Vector3());
    const g = Math.max(2, 0.06 * Math.max(s.x, s.y, s.z));
    // The customer's front: Y = 0 for a case or table, the bed's foot (Y beyond) for a bed.
    const fy = this.side === "front" ? b.min.y - g : b.max.y + g;
    const rx = b.max.x + g;
    const mat = new THREE.LineBasicMaterial({ color: 0x15b0de, depthTest: false });
    const line = (pts: THREE.Vector3[]) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); l.renderOrder = 9; this.dimLines.add(l); };
    const tick = g * 0.35;
    const runs: [THREE.Vector3, THREE.Vector3, THREE.Vector3, number][] = [
      [new THREE.Vector3(b.min.x, fy, b.min.z), new THREE.Vector3(b.max.x, fy, b.min.z), new THREE.Vector3(0, 0, tick), s.x],
      [new THREE.Vector3(rx, b.min.y, b.min.z), new THREE.Vector3(rx, b.max.y, b.min.z), new THREE.Vector3(0, 0, tick), s.y],
      [new THREE.Vector3(rx, fy, b.min.z), new THREE.Vector3(rx, fy, b.max.z), new THREE.Vector3(tick, 0, 0), s.z],
    ];
    for (const [a, z, t, len] of runs) {
      line([a, z]);
      line([a.clone().sub(t), a.clone().add(t)]);
      line([z.clone().sub(t), z.clone().add(t)]);
      const el = document.createElement("div");
      el.className = "dim";
      el.textContent = this.format(len);
      this.el.appendChild(el);
      this.dimLabels.push({ el, at: a.clone().add(z).multiplyScalar(0.5) });
    }
    this.dimLines.visible = this.apart === 0;
    for (const l of this.dimLabels) l.el.hidden = this.apart !== 0;
    this.placeLabels();
  }

  private placeLabels(): void {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    for (const { el, at } of this.dimLabels) {
      const p = at.clone().project(this.camera);
      el.style.left = `${((p.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - p.y) / 2) * h}px`;
    }
  }

  /** A section plane square to an axis, at a fraction (0 to 1) across the piece; null for none. Cut away: the side above the plane. */
  private sliced: [Axis | null, number] = [null, 0];
  section(axis: Axis | null, at: number): void {
    this.sliced = [axis, at];
    if (!this.ok) return;
    this.shownStamp++;
    this.renderer.shadowMap.needsUpdate = true;
    if (!axis || this.box.isEmpty()) { this.renderer.clippingPlanes = []; return; }
    const i = { x: 0, y: 1, z: 2 }[axis];
    const lo = this.box.min.getComponent(i), hi = this.box.max.getComponent(i);
    const n = new THREE.Vector3(); n.setComponent(i, -1);
    this.cut.set(n, lo + at * (hi - lo));
    this.renderer.clippingPlanes = [this.cut];
  }

  /**
   * Face mode (WORKLIST D1): the next click on a part gives its face (onFace) instead of picking the part. skip is a part
   * the click goes through, to the face under it: the saved copy of the plate being edited, which sits where the plate is
   * being drawn (D1 review R1: a click on it put the plate on itself, one thickness up).
   */
  pickFace(on: boolean, skip: string | null = null): void {
    this.facing = on;
    this.faceSkip = on ? skip : null;
  }

  /**
   * The face of a part under the pointer, or null over nothing: the face the ray meets, its normal from the hit triangle
   * turned to the world and out toward the eye (the ray met it from outside), and the whole flat face's extent from the
   * part's own mesh (geom flatFace), in the model's inches: the screen's rounded copy and the explode's move left out.
   */
  faceAt(x: number, y: number): FaceHit | null {
    const hit = this.hitAt(x, y, this.faceSkip);
    if (!hit || !hit.face || hit.faceIndex == null) return null;
    const m = hit.object as THREE.Mesh, src = m.userData.mesh as Mesh;
    const n = hit.face.normal.clone().transformDirection(m.matrixWorld);
    if (n.dot(hit.point.clone().sub(this.camera.position)) > 0) n.negate();
    // The meshes are drawn in the model's inches and only ever moved (the explode), so their own place is the model's.
    const p = m.worldToLocal(hit.point.clone());
    // toNonIndexed keeps the triangles in order: the hit's triangle is the mesh's triangle of the same number.
    const { box } = flatFace(src, hit.faceIndex);
    const left = this.renderer.clippingPlanes.length ? this.left(m, box as Box, [n.x, n.y, n.z]) : null;
    return { id: m.userData.id as string, point: [p.x, p.y, p.z], normal: [n.x, n.y, n.z], box, ...(left ? { seen: left.box } : {}) };
  }

  /** Every flat face of a shown part that is square to the room, as faceAt gives one, for picking it by keys (step S3). Kept until what is shown changes: a turn of the view asks at every drawing. */
  facesOf(id: string): FaceHit[] {
    const m = this.meshes.get(id);
    if (!m?.visible || this.glass(m)) return [];
    if (this.faces.id === id && this.faces.stamp === this.shownStamp) return this.faces.all;
    this.el.dataset.faces = String(Number(this.el.dataset.faces ?? 0) + 1); // for the tests: how often they were worked out
    const all = flatFaces(m.userData.mesh as Mesh).flatMap(({ normal, box }) => { const left = this.left(m, box as Box, normal as unknown as Vec3); return left ? [{ id, normal: [...normal] as Vec3, box: box as Box, point: left.point, ...(this.renderer.clippingPlanes.length ? { seen: left.box } : {}) }] : []; });
    this.faces = { id, stamp: this.shownStamp, all };
    return all;
  }
  private faces: { id: string; stamp: number; all: FaceHit[] } = { id: "", stamp: 0, all: [] };

  /** Whether a part can be seen, or that place of it: not hidden, not glass and not sliced away. One that is not in the view at all, as while it is built anew, is not called hidden. */
  sees(id: string, place?: Vec3): boolean {
    const m = this.meshes.get(id);
    if (!m || !this.ok) return true;
    // A slice takes off its high side, so a part's low corner goes last.
    return m.visible && !this.glass(m) && this.kept((place ? new THREE.Vector3(...place) : m.geometry.boundingBox!.min.clone()).add(m.position));
  }
  private kept(p: THREE.Vector3): boolean { return this.renderer.clippingPlanes.every((pl) => pl.distanceToPoint(p) >= -1e-6); } // CAD: float noise

  /** What the slice leaves of a flat face, and a place on it that can be seen: its middle, or the middle of its largest piece where the middle is a hole or a notch. Null when none of it is left. */
  private left(m: THREE.Mesh, face: Box, n: Vec3): { box: Box; point: Vec3 } | null {
    const pos = m.geometry.getAttribute("position"), planes = this.renderer.clippingPlanes, normal = new THREE.Vector3(...n), near = 1e-4; // CAD: inches; the drawn copy of a mesh is rounded
    const mid = (b: THREE.Box3) => b.getCenter(new THREE.Vector3()), whole = new THREE.Box3(new THREE.Vector3(face[0], face[2], face[4]), new THREE.Vector3(face[1], face[3], face[5])).expandByScalar(near); // CAD: a box is x0 x1 y0 y1 z0 z1
    const pieces: THREE.Vector3[][] = [], xyz = pos.array, lo = whole.min.toArray(), hi = whole.max.toArray();
    // Told by the bare numbers first: most triangles of a part with many holes are not on this face.
    const onIt = (from: number) => { for (let k = 0; k < 9; k++) if (xyz[from + k]! < lo[k % 3]! || xyz[from + k]! > hi[k % 3]!) return false; return true; }; // CAD: three corners of three numbers to a triangle
    let level: number | undefined;
    for (let t = 0; t < pos.count; t += 3) { // CAD: three corners to a triangle
      if (!onIt(3 * t)) continue; // CAD: three numbers to a corner
      let ring = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(pos, t + i));
      const out = new THREE.Triangle(ring[0]!, ring[1]!, ring[2]!).getNormal(new THREE.Vector3());
      if (Math.abs(out.dot(normal)) < 1 - near) continue;
      level ??= ring[0]!.dot(normal);
      if (Math.abs(ring[0]!.dot(normal) - level) > near) continue;
      for (const pl of planes) {
        const far = ring.map((p) => pl.distanceToPoint(p.clone().add(m.position)));
        ring = ring.flatMap((p, i) => { const j = (i + 1) % ring.length, a = far[i]!, b = far[j]!; return [...(a >= 0 ? [p] : []), ...(a * b < 0 ? [p.clone().lerp(ring[j]!, a / (a - b))] : [])]; });
      }
      if (ring.length > 2) pieces.push(ring);
    }
    const box = new THREE.Box3().setFromPoints(pieces.flat()), parts = pieces.flatMap((r) => r.slice(2).map((p, i) => new THREE.Triangle(r[0]!, r[i + 1]!, p))).filter((t) => t.getArea() > 0);
    if (!parts.length) return null;
    const c = mid(box), on = parts.some((t) => t.closestPointToPoint(c, new THREE.Vector3()).distanceTo(c) < near) ? c : parts.reduce((a, b) => (b.getArea() > a.getArea() ? b : a)).getMidpoint(new THREE.Vector3());
    const sized = [box.min.x, box.max.x, box.min.y, box.max.y, box.min.z, box.max.z].map((x, i) => (Math.abs(x - face[i]!) < near ? face[i]! : x)) as unknown as Box; // the face's own size where the slice left it
    return { box: sized, point: on === c ? [(sized[0] + sized[1]) / 2, (sized[2] + sized[3]) / 2, (sized[4] + sized[5]) / 2] : [on.x, on.y, on.z] }; // CAD: the middle of a box
  }

  /** Measure mode: each click on a surface places a point; two points give the distance. */
  measure(on: boolean): void {
    this.measuring = on;
    this.clearMeasure();
  }

  clearMeasure(): void {
    this.first = null;
    for (const c of [...this.ruler.children]) { this.ruler.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
  }

  /** The first point of a measure that is out of sight now is let go of; says whether it was. */
  dropPoint(): boolean {
    const m = this.meshes.get(this.firstOn);
    if (!this.first || this.ruler.children.length >= 3 || (m?.visible && !this.glass(m) && this.kept(this.first))) return false; // CAD: two points and their line are a finished measure
    this.clearMeasure();
    return true;
  }
  private firstOn = "";

  private measureAt(x: number, y: number): void {
    const hit = this.hitAt(x, y);
    if (!hit) return;
    const p = hit.point.clone();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(this.box.getSize(new THREE.Vector3()).length() / 400), new THREE.MeshBasicMaterial({ color: 0xd0461f, depthTest: false }));
    dot.position.copy(p);
    dot.renderOrder = 10;
    if (!this.first || this.ruler.children.length >= 3) {
      this.clearMeasure();
      this.first = p;
      this.firstOn = hit.object.userData.id as string;
      this.ruler.add(dot);
      this.onMeasure(null);
      return;
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([this.first, p]), new THREE.LineBasicMaterial({ color: 0xd0461f, depthTest: false }));
    line.renderOrder = 10;
    this.ruler.add(dot, line);
    const d = p.clone().sub(this.first);
    this.onMeasure({ d: d.length(), dx: Math.abs(d.x), dy: Math.abs(d.y), dz: Math.abs(d.z) });
  }

  private paint(): void {
    for (const [id, m] of this.meshes) for (const mat of [m.userData.work, m.userData.quick] as (THREE.MeshStandardMaterial | undefined)[]) {
      if (!mat) continue;
      const on = id === this.selected ? 0.9 : this.hovered.has(id) ? 0.6 : id === this.pre ? 0.35 : 0;
      mat.emissive.setHex(!on ? 0x000000 : this.page ? PICKED.hex : 0x1f7fd0);
      mat.emissiveIntensity = this.page ? on * PICKED.of : on;
      // While a list line is pointed at, every other part turns to glass; so does everything outside show-only in X-ray.
      const ghost = (this.hovered.size > 0 && !this.hovered.has(id)) || this.glass(m);
      mat.transparent = ghost;
      mat.opacity = ghost ? 0.12 : 1;
      mat.depthWrite = !ghost;
      mat.needsUpdate = true;
      const edges = m.children[0] as THREE.LineSegments | undefined;
      if (edges) (edges.material as THREE.LineBasicMaterial).opacity = ghost ? 0.06 : 0.35;
    }
  }

  /** Outside the group that shows, in X-ray: seen through, and never picked, pointed at or offered. */
  private glass(m: THREE.Mesh): boolean { return this.xray && !!this.only && m.userData.assembly !== this.only; }

  private hitAt(x: number, y: number, skip: string | null = null): THREE.Intersection | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    const planes = this.renderer.clippingPlanes;
    // A part cut away by the section plane cannot be clicked.
    return ray.intersectObjects([...this.meshes.values()].filter((m) => m.visible && !this.glass(m) && m.userData.id !== skip), false)
      .find((h) => planes.every((pl) => pl.distanceToPoint(h.point) >= -1e-6)) ?? null;
  }

  private pickAt(x: number, y: number, skip: string | null = null): string | null {
    const hit = this.hitAt(x, y, skip);
    return hit ? (hit.object.userData.id as string) : null;
  }
}
