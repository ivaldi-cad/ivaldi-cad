# Core Sketch Model (WORKLIST D2 core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A sketch becomes a step of the design file's drawn list (points, lines, arcs, circles, construction and locks, checked but not solved), the shape tools write sketches as pure core functions, and a plate made from a closed sketch builds, weighs, lists and goes to the laser like any outline plate, with every existing design building byte for byte the same.

**Architecture:** A new step kind `sketch` lives in `packages/core/src/sketch.ts` (types, checks, ids). Pure shape tools in `sketch-tools.ts` write only lines, arcs, circles and locks. `profileOf` in `profile.ts` turns a closed sketch into the existing `Outline` (outlines.ts) plus round holes and the shift that keeps the steel where it was drawn. A plate whose `sketch` key names a sketch goes down the road every outline plate takes today. The key-checking helpers drawn.ts and sketch.ts share move to `drawn-common.ts` so the two never import each other. A D2 baseline, written first, pins every form-plate and member path byte for byte.

**Tech Stack:** TypeScript run directly by Node 22 (type stripping), `node:test` and `node:assert/strict`, the workspace packages `@gerarden-cad/core`, `shop`, `geom`, `drawings`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-13-sketcher-design.md` (section 8, plan 1; the calls this plan builds on are its section 10, "Settled for the build").

## Global Constraints

- Inches; Z up; X length, Y depth (0 at the front), Z height. A sketch's (0, 0) is its `at`; across and up are as `planeFrame` says (front: X and Z; top: X and Y; side: Y and Z).
- Never an em dash, anywhere: code, comments, tests, docs, commit messages. A test that must look for one builds it with `String.fromCharCode(0x2014)`.
- Refusals are `Refusal`s in plain words naming the step and the thing: a step is quoted by its name (`"Sketch 1": ...`), a sketch's pieces by id (p, l, a, o or k and a whole number).
- Nothing old changes: every golden, every RS3 baseline (`tests/fixtures/rs3`) and the D2 baseline (`tests/fixtures/d2`, Task 1) builds byte for byte the same. Never re-bless a golden or a baseline; a difference is a fault to report, not a file to rewrite.
- No solver and no fully-sized rule (plan 2): a sketch in a file is taken as drawn. No screen work and no browser tests (plan 3).
- Shop numbers come from a rule set passed as an argument, Gerarden's (`GERARDEN`) by default, never a global.
- Size lock values are plain numbers (named sizes, D5, come later); every kind's size fields are listed once, in `SIZE_FIELDS` (drawn.ts).
- A plate names its sketch by the sketch's name (the timeline names steps by name).
- Tolerances: two places are the same within 1e-9; an arc's ends sit on one circle within 1e-6 (`checkOutline`'s); 1/16 is the smallest cut; nothing past 1000 in from the origin; the laser sheet is the rule set's `LASER_SHEET_W` x `LASER_SHEET_L` (60 x 120 in Gerarden's), either way round, not for hand-cut stock.
- Costs, rates and margins never reach core or a browser bundle (nothing here touches them).
- Test runs: only the files a task touches, `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 <files>`; never `npm test`. Report passed, failed and skipped; a skip is a failure. The four type checks: `npx tsc -p tsconfig.json --noEmit`, and the same with `tsconfig.app.json`, `tsconfig.server.json` and `tsconfig.tests.json`.
- A fault gets a test before its fix. Do not invent construction: where the house docs do not decide, keep what the code does today.
- Work only in the d2-core worktree; never push, merge or switch branches.
- Every commit message ends with these two lines:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6`

## Review Focus

1. An arc the loop runs backwards (a scallop bulging into the plate; a slot's round ends in a cut-out) is written with `ccw: false` and the area comes out right. Pinned in Task 6.
2. Two points left at one place where a person meant one corner: the loose-end refusal names the twin and says to make them one point. Pinned in Task 6.
3. Top and side planes, `toward`, and an outline that does not start at the sketch's (0, 0): the steel sits exactly where it was drawn. Pinned in Task 7.
4. Arc bulge past the points, and a round plate made of one circle: the box, the plate's size, the laser sheet and the 1000 in limit take the bulge. Pinned in Tasks 6 and 7.
5. A deleted id never comes back below the highest, and no tool changes the sketch it is given. Pinned in Tasks 3, 4 and 5.

## File map

- Create `packages/core/src/drawn-common.ts`: helpers drawn.ts and sketch.ts share, moved from drawn.ts unchanged.
- Create `packages/core/src/sketch.ts`: the sketch step's types, `checkSketch`, `LOCK_KINDS`, `nextId`.
- Create `packages/core/src/sketch-tools.ts`: the shape tools, exported as the namespace `sketchTools`.
- Create `packages/core/src/profile.ts`: `profileOf`, `SketchProfile`.
- Modify `packages/core/src/drawn.ts` (the drawn list, plates from sketches, `SIZE_FIELDS`), `design.ts` (type), `index.ts` (exports), `outlines.ts` (`pointInPolygon`).
- Modify `packages/server/src/journal.ts`, `packages/cli/src/index.ts`: type names only.
- Modify `packages/drawings/src/shopset.ts`: refuse a plate made from a sketch.
- Create `tools/d2-baselines.ts`, `tests/d2-baselines.test.ts`, `tests/fixtures/d2/**`; modify `.gitattributes`.
- Tests: `packages/core/test/sketch.test.ts`, `sketch-tools.test.ts`, `profile.test.ts`, `sketch-plate.test.ts`; `packages/shop/test/sketch-laser.test.ts`, `dxf-read.ts`; `packages/drawings/test/shopset.test.ts`; wording in `packages/core/test/drawn.test.ts`.
- Docs: `DECISIONS.md`, `docs/WORKLIST.md`.

---

### Task 1: The D2 before-baseline

Tier: standard

No golden design and no RS3 sample has a drawn list, so nothing yet pins the drawn code byte for byte. This task writes a readable baseline of every form-plate and member path from the base commit, before any code changes, in a commit of its own.

**Files:**
- Create: `tools/d2-baselines.ts`
- Create: `tests/d2-baselines.test.ts`
- Create: `tests/fixtures/d2/**` (written by the tool)
- Modify: `.gitattributes` (add `tests/fixtures/d2/** -text`)

**Interfaces:**
- Consumes: `buildDesign`, `cutList`, `intentOf`, `rectFrame`, `Refusal`, `SCHEMA`, `type Design` (`@gerarden-cad/core`); `runChecks` (`@gerarden-cad/geom`); `cutListCSV`, `laserPack`, `orderCSV`, `orderLists`, `sawList`, `sawListCSV` (`@gerarden-cad/shop`). Mirror `tools/rs3-baselines.ts` but do not import it or change it (RS3 work runs on another branch).
- Produces: `export const D2_DIR: string` (`tests/fixtures/d2`), `export const ZOO: readonly unknown[]`, `export function drawnSamples(): { label: string; slug: string; design: Design }[]`, `export function d2Files(): Map<string, string>`; `node tools/d2-baselines.ts --write`.

- [ ] **Step 1: Write the failing test** `tests/d2-baselines.test.ts`

```ts
// The D2 baselines: every drawn plate and member path as the engine makes it before the sketcher, under
// tests/fixtures/d2. Every D2 step must make them again byte for byte. Remade only at the base of a D2 step,
// in a commit of its own that says why; never to make a step pass (node tools/d2-baselines.ts --write).
import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { D2_DIR, d2Files, drawnSamples } from "../tools/d2-baselines.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
let files: Map<string, string>;
before(() => { files = d2Files(); });
const onDisk = (dir: string, pre = ""): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? onDisk(path.join(dir, e.name), `${pre}${e.name}/`) : [`${pre}${e.name}`]);

test("two drawn samples, the zoo on blank@1 and on the king bed, each with its 13 drawn parts", () => {
  const s = drawnSamples();
  assert.deepEqual(s.map((x) => x.slug), ["drawn-zoo-blank", "drawn-zoo-king-bed"]);
  for (const x of s) assert.equal(JSON.parse(files.get(`${x.slug}/parts.json`)!).length, 13, x.label);
});

test("every drawn sample's parts, checks and shop files are as the D2 baseline, byte for byte", () => {
  const all = [...files.keys()].filter((rel) => rel !== "README.md");
  assert.ok(all.length >= 12);
  for (const rel of all) assert.equal(fs.readFileSync(path.join(D2_DIR, rel), "utf8"), files.get(rel), rel);
});

test("the D2 baseline folder holds exactly the files the samples make, and git keeps their bytes", () => {
  assert.deepEqual(onDisk(D2_DIR).sort(), [...files.keys()].sort());
  assert.equal(fs.readFileSync(path.join(D2_DIR, "README.md"), "utf8"), files.get("README.md"));
  assert.match(fs.readFileSync(path.join(ROOT, ".gitattributes"), "utf8"), /^tests\/fixtures\/d2\/\*\* -text$/m);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 tests/d2-baselines.test.ts`
Expected: FAIL, cannot find module `../tools/d2-baselines.ts`.

- [ ] **Step 3: Write `tools/d2-baselines.ts`**

`ZOO` is exactly this list (checked against the base commit: it passes `checkDrawn`, builds and laser-packs on both templates):

```ts
export const ZOO: readonly unknown[] = [
  { kind: "plate", name: "Front Plate", stock: "sheet 11ga", plane: "front", at: [10, 2, 6], w: 4, h: 4, r: 0.25,
    holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 0.5, d: 0.375 }, { x: 0.5, y: 3.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }],
    slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }] },
  { kind: "plate", name: "Top Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 20], w: 6, h: 4, chamfer: 0.5, holes: [{ x: 3, y: 2, d: 0.5 }] },
  { kind: "member", name: "Leg", stock: "tube 1x1 16ga", from: [0, 30, 0], to: [0, 30, 24] },
  { kind: "plate", name: "Side Plate", stock: "sheet 11ga", plane: "side", at: [30, 0, 0], w: 5, h: 3, toward: true, notches: [{ edge: "bottom", at: 2.5, w: 1, depth: 0.5 }] },
  { kind: "plate", name: "Tab", stock: "sheet 11ga", plane: "front", at: [40, 0, 0], w: 2, h: 3, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1 }, { x: 0, y: 3, r: 1 }], holes: [{ x: 1, y: 2, d: 0.5 }] },
  { kind: "plate", name: "Shelf", stock: "walnut 3/4", plane: "top", at: [0, 10, 30], w: 24, h: 12, grain: "lengthwise" },
  { kind: "plate", name: "Screen", stock: "mesh #9 1/8", plane: "front", at: [50, 0, 0], w: 20, h: 30 },
  { kind: "plate", name: "Red Plate", stock: "plate 1/4", plane: "front", at: [80, 0, 0], w: 3, h: 3, finish: "powder-coat", color: "red", assembly: "Brackets" },
  { kind: "member", name: "Rail", stock: "angle 1x1x1/8", from: [40, 30, 0], to: [64, 30, 0], turn: 90, ends: ["45 long top", "45 long top"] },
  ...rectFrame({ name: "Frame", stock: "tube 1x1 16ga", plane: "front", at: [100, 0, 0], w: 20, h: 16 }),
];
```

The samples, in order: label "Drawn zoo blank", the design `{ schema: SCHEMA, customer: "Baseline", job: "Drawn zoo", item: "Drawn zoo", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: ZOO }`; label "Drawn zoo king bed", `goldens/beds/codey-king-v1r2.design.json` with `drawn: ZOO`. Slugs as rs3's `slugOf`. Files per sample, as `tools/rs3-baselines.ts` writes them except where said:
- `parts.json`: `JSON.stringify(parts whose role starts with "drawn.", null, 2) + "\n"` (pins ids, roles, names, places, outlines, holes and key order).
- `checks.txt`: `${label} (${template})`, then for each of `runChecks(b.parts, intentOf(b.design))`: `${c.rule} | ${c.state} | ${c.name}`, `  measured: ...`, `  expected: ...`, and `  parts: ...` when it names any (no check ids: rs3's `checkIdOf` is not used).
- `cut-list.csv`, `saw-list.csv`, `orders-steel.csv`, and `laser/` (each DXF and `ProNest_Part_List.csv`, or `laser/REFUSED.txt`), exactly as rs3.
- `README.md` at the top: what the folder is, that every D2 step must make it again byte for byte, that it is remade only at the base of a D2 step in a commit of its own that says why and never to make a step pass, and the command.

The `--write` CLI as rs3's: everything made before the old folder is removed.

- [ ] **Step 4: Write the baseline and keep its bytes**

Run: `node tools/d2-baselines.ts --write`, then add the line `tests/fixtures/d2/** -text` to `.gitattributes` after the rs3 line.
Expected: `Wrote N files ...`; `git status` shows only the new tool, test, fixtures and `.gitattributes`.

- [ ] **Step 5: Run the test to verify it passes**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 tests/d2-baselines.test.ts tests/rs3-baselines.test.ts`
Expected: all pass, 0 skipped. Then `npx tsc -p tsconfig.tests.json --noEmit` clean.

- [ ] **Step 6: Commit**

```bash
git add tools/d2-baselines.ts tests/d2-baselines.test.ts tests/fixtures/d2 .gitattributes
git commit -m "test: D2 baseline of every drawn plate and member path, before the sketcher

No golden and no RS3 sample draws a part, so nothing pinned the drawn code byte for byte.
Written at the base of D2, before any code change; every D2 step must make it again.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 2: The sketch as a step of the drawn list

Tier: capable

**Files:**
- Create: `packages/core/src/drawn-common.ts`
- Create: `packages/core/src/sketch.ts`
- Modify: `packages/core/src/drawn.ts` (types, `platesOf`, `checkDrawn` lines 125-264, `drawnParts` lines 290-310, the helpers at lines 45-122)
- Modify: `packages/core/src/design.ts:4,25`, `packages/core/src/index.ts`
- Modify: `packages/server/src/journal.ts:17,393,406`, `packages/cli/src/index.ts:11,429` (type names only)
- Test: `packages/core/test/sketch.test.ts` (new), `packages/core/test/drawn.test.ts` (wording at lines 105, 473, 477, 481, 483, 484)

**Interfaces:**
- Consumes: `Refusal`, `nameText` (design.ts); `decimal` (units.ts); `placement`, `Placement`, `Vec3` (part.ts).
- Produces:
  - `drawn-common.ts` (internal, not exported from index): moved from drawn.ts with no change in behaviour: `num`, `EPS`, `type Said`, `editDistance`, `listed`, `either`, `knownKeys`, `isObject`, `SMALLEST`, `FARTHEST`, `readable`, `nearOrigin`, `type SketchPlane`, `planeFrame`. drawn.ts re-exports `planeFrame` and `SketchPlane` so the public API is unchanged.
  - `sketch.ts`:
    ```ts
    export type SketchItem = ({ line: [string, string] } | { arc: [string, string, string] } | { circle: string; d: number }) & { construction?: boolean };
    export type LockKind = "horizontal" | "vertical" | "fixed" | "coincident" | "on" | "parallel" | "square" | "equal" | "tangent" | "symmetric" | "midpoint" | "size" | "distance" | "across" | "up" | "angle";
    export type SketchLock = { [K in LockKind]?: string | string[] } & { value?: number };
    /** A sketch on a plane (spec section 3): its (0, 0) is at, across and up as planeFrame says. */
    export interface DrawnSketch {
      kind: "sketch"; name: string; plane: SketchPlane; at: [number, number, number]; toward?: boolean;
      points: Record<string, [number, number]>; items: Record<string, SketchItem>; locks?: Record<string, SketchLock>;
    }
    /** Checks a sketch step's own keys and insides; what is "Sketch 1" quoted. Throws a Refusal. */
    export function checkSketch(what: string, d: Record<string, unknown>): void;
    ```
  - `drawn.ts`: `export type DrawnStep = Drawn | DrawnSketch;` (Task 7 adds `PlateFromSketch`); `export const sketchesOf = (list: readonly DrawnStep[] | undefined): DrawnSketch[]`; `platesOf(list: readonly DrawnStep[] | undefined): DrawnPlate[]`; `checkDrawn(list: unknown): DrawnStep[]`; `drawnParts(list: readonly DrawnStep[], firstId: number): (SheetPart | PanelPart | LinearPart)[]`.
  - `design.ts`: `drawn?: DrawnStep[]`. `index.ts`: `export * from "./sketch.ts";`.

- [ ] **Step 1: Write the failing test** `packages/core/test/sketch.test.ts`

```ts
// WORKLIST D2 (docs/superpowers/specs/2026-12-13-sketcher-design.md): a sketch is a step of the drawn list,
// checked like plates and members and refused by name, that makes no part of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, checkDrawn, drawnParts, platesOf, Refusal, SCHEMA, sketchesOf, type Design, type DrawnSketch } from "../src/index.ts";

/** The spec's section 3 example; l5, a centre line, gets its two points (spec section 10, call 16). */
const SK1: DrawnSketch = {
  kind: "sketch", name: "Sketch 1", plane: "front", at: [0, 0, 0],
  points: { p1: [0, 0], p2: [6, 0], p3: [6, 4], p4: [0, 4], p5: [3, 2], p6: [3, 0], p7: [3, 4] },
  items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] }, o1: { circle: "p5", d: 0.5 }, l5: { line: ["p6", "p7"], construction: true } },
  locks: { k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { size: "l1", value: 6 }, k4: { fixed: "p1" } },
};
const FORM = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, holes: [{ x: 3, y: 2, d: 0.5 }] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
const blank = (...drawn: unknown[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"] });
const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json"), "utf8"));
const refused = (list: unknown, why: RegExp) => assert.throws(() => checkDrawn(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
const without = (o: object, k: string) => { const c: Record<string, unknown> = { ...o }; delete c[k]; return c; };

test("a sketch is a step of the drawn list: checked, and it makes no part", () => {
  assert.deepEqual(checkDrawn([SK1]), [SK1]);
  assert.deepEqual(drawnParts(checkDrawn([SK1]), 1), []);
  assert.deepEqual(sketchesOf([FORM, SK1, RAIL] as never), [SK1]);
  assert.deepEqual(platesOf([FORM, SK1, RAIL] as never), [FORM]);
});

test("ids and roles follow list place; a sketch's place makes no part (QA NEW-06)", () => {
  assert.deepEqual(buildDesign(blank(FORM, SK1, RAIL)).parts.map((p) => [p.id, p.role]), [["d1", "drawn.1"], ["d3", "drawn.3"]]);
});

test("a design with a sketch builds byte for byte as it does without one", () => {
  assert.equal(JSON.stringify(buildDesign(blank(FORM, SK1)).parts), JSON.stringify(buildDesign(blank(FORM)).parts));
  assert.equal(JSON.stringify(buildDesign({ ...structuredClone(king), drawn: [SK1] }).parts), JSON.stringify(buildDesign(king).parts));
});

test("the drawn list's words take in sketches", () => {
  refused({ a: 1 }, /^"drawn" must be a list of drawn plates, members and sketches\.$/);
  refused([{ ...FORM, kind: "box" }], /^Drawn part 1: plates, members and sketches can be drawn so far, not "box"\.$/);
  refused([without(FORM, "kind")], /^Drawn part 1 has no kind; it is a "plate", a "member" or a "sketch"\.$/);
  refused([FORM, { ...SK1, name: " " }], /^Drawn sketch 1 needs a name \(a plate made from it names it\)\.$/);
});

test("plates, members and sketches share one name space, without regard to case", () => {
  refused([SK1, { ...FORM, name: "Sketch 1" }], /^Two steps of the drawn list are called "Sketch 1"; give each its own name\.$/);
  refused([{ ...RAIL, name: "sketch 1" }, SK1], /^Two steps of the drawn list are called "sketch 1" and "Sketch 1"; a plate names its sketch by its name, and these read alike, so give each its own name\.$/);
  refused([FORM, { ...FORM, name: "base" }], /^Two drawn parts are called "Base" and "base"; the laser and the cut list name them alike/);
});

test("a sketch's own keys: unknown ones refused by name; plane, at and toward as a plate's; points and items required", () => {
  refused([{ ...SK1, colour: "red" }], /^"Sketch 1": a sketch has no "colour"; it takes kind, name, plane, at, toward, points, items and locks\.$/);
  refused([{ ...SK1, constraints: {} }], /^"Sketch 1": a sketch has no "constraints"; did you mean "locks"\?$/);
  refused([{ ...SK1, plane: "back" }], /^"Sketch 1": draw it on the front, top or side, not "back"\.$/);
  refused([{ ...SK1, at: [0, 0] }], /^"Sketch 1": "at" must be the sketch's origin as \[x, y, z\] inches\.$/);
  refused([{ ...SK1, at: [0, 0, 2000] }], /^"Sketch 1": its origin is at Z 2000, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/);
  refused([{ ...SK1, toward: "yes" }], /^"Sketch 1": "toward" is yes or no \(true or false\)\.$/);
  refused([without(SK1, "points")], /^"Sketch 1": "points" must be an object of points by id, such as \{ "p1": \[0, 0\] \}\.$/);
  refused([{ ...SK1, items: [] }], /^"Sketch 1": "items" must be an object of lines, arcs and circles by id, such as \{ "l1": \{ "line": \["p1", "p2"\] \} \}\.$/);
  refused([{ ...SK1, locks: [] }], /^"Sketch 1": "locks" must be an object of locks by id, such as \{ "k1": \{ "horizontal": "l1" \} \}\.$/);
  assert.doesNotThrow(() => checkDrawn([without(SK1, "locks")]));
});
```

In `packages/core/test/drawn.test.ts` change only the words these steps change: line 105's regex to `/plates, members and sketches can be drawn so far, not "box"/`; line 477 to `/"drawn" must be a list of drawn plates, members and sketches\./`; line 481 to `/Drawn part 2: plates, members and sketches can be drawn so far, not "box"\./`; lines 483 and 484 to `/^Drawn part 1 has no kind; it is a "plate", a "member" or a "sketch"\.$/`; line 473's title to end "drawn holds plates, members and sketches".

- [ ] **Step 2: Run them to verify they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch.test.ts packages/core/test/drawn.test.ts`
Expected: FAIL; sketch.test.ts cannot import `sketchesOf`, and the five changed drawn.test.ts assertions fail on the old words.

- [ ] **Step 3: Move the shared helpers to `packages/core/src/drawn-common.ts`**

Cut and paste with no change in behaviour or wording; drawn.ts imports them back and re-exports `planeFrame` and `type SketchPlane`. `either` moves from its place beside `checkFinish`. Run `packages/core/test/drawn.test.ts` before going on: only the five changed assertions may fail.

- [ ] **Step 4: Write `packages/core/src/sketch.ts` with the types above and `checkSketch` for the sketch's own keys**

Keys: `SKETCH_KEYS = ["kind", "name", "plane", "at", "toward", "points", "items", "locks"]`, checked with `knownKeys(what, "a sketch", d, SKETCH_KEYS, SKETCH_SAID)` where `SKETCH_SAID = { constraints: ["locks"], dimensions: ["locks", "a size is a lock"], origin: ["at"], entities: ["items"], curves: ["items"] }`. Then, in this order: `plane` (the plate's words), `at` (`"at" must be the sketch's origin as [x, y, z] inches.`), `nearOrigin(what, "its origin", at)`, `toward` (the plate's words), `points` and `items` each a plain object and `locks` a plain object when present (the three messages the test pins). Task 3 adds the insides; sketch.ts imports nothing from drawn.ts.

- [ ] **Step 5: Take the sketch into `checkDrawn` and `drawnParts` (drawn.ts), and widen the types**

- `checkDrawn`: the list message, the kind message and the no-kind message as the test pins; `PART_KEYS` also takes `SKETCH_KEYS` (export it from sketch.ts); `count` gains `sketch`; an unnamed sketch: `Drawn sketch ${n} needs a name (a plate made from it names it).`; `nameText(\`Drawn sketch ${n} name\`, d.name)`. The name map keeps each name's kind: when neither step is a sketch the two old messages stand word for word; when either is, `Two steps of the drawn list are called "${d.name}"; give each its own name.` and `Two steps of the drawn list are called "${was}" and "${d.name}"; a plate names its sketch by its name, and these read alike, so give each its own name.` A sketch then goes to `checkSketch(what, d)` and on to the next step.
- `drawnParts`: a sketch makes no part (`flatMap`), and every other step keeps `d${firstId + i}` and `drawn.${i + 1}` by its list place (spec section 10, call 5).
- `platesOf` keeps form plates only; `sketchesOf` beside it.
- `design.ts`: `drawn?: DrawnStep[]`. `journal.ts` (`drawnChanges` and its `kept`) and `cli/src/index.ts:429` (`key`): `Drawn` becomes `DrawnStep`, nothing else. If a type check finds another place that only needs the wider name, change the name only; anything more is a stop-and-report.

- [ ] **Step 6: Run the tests and the type checks**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch.test.ts packages/core/test/drawn.test.ts tests/d2-baselines.test.ts tests/rs3-baselines.test.ts`
Expected: all pass, 0 skipped (the two baselines unchanged byte for byte).
Run the four type checks. Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/drawn-common.ts packages/core/src/sketch.ts packages/core/src/drawn.ts packages/core/src/design.ts packages/core/src/index.ts packages/server/src/journal.ts packages/cli/src/index.ts packages/core/test/sketch.test.ts packages/core/test/drawn.test.ts
git commit -m "feat(core): a sketch is a step of the drawn list (WORKLIST D2)

A sketch is checked like plates and members, refused by name, shares their name space and
makes no part; ids and roles still follow list place, as the app and the CLI read them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 3: A sketch's insides: points, items, locks and ids

Tier: standard

**Files:**
- Modify: `packages/core/src/sketch.ts` (`checkSketch`, new exports)
- Modify: `packages/core/src/drawn.ts` (`SIZE_FIELDS`)
- Test: `packages/core/test/sketch.test.ts` (append)

**Interfaces:**
- Consumes: Task 2's `DrawnSketch`, `LockKind`, `checkSketch`; `knownKeys`, `either`, `listed`, `nearOrigin`, `planeFrame`, `isObject`, `num`, `EPS` (drawn-common.ts).
- Produces:
  - `export const LOCK_KINDS: readonly LockKind[]` in the order of the table below.
  - `export type IdLetter = "p" | "l" | "a" | "o" | "k";`
  - `export function nextId(s: Pick<DrawnSketch, "points" | "items" | "locks">, letter: IdLetter): string` (one above the highest number of that letter in use: points for p, items for l, a and o, locks for k).
  - drawn.ts: `export const SIZE_FIELDS: Readonly<Record<"plate" | "member" | "sketch", readonly string[]>>` (a doc comment says: `[]` is every entry of a list, `{}` every value of an object).

What each lock takes and its value (the words are the refusal's, `lock k9 (tangent) takes ...`):

| Lock | Takes | Value |
|---|---|---|
| horizontal, vertical | a line | none |
| fixed | a point | none |
| coincident | two points | none |
| on | a point, then a line, an arc or a circle | none |
| parallel, square | two lines | none |
| equal | two lines, or two arcs or circles | none |
| tangent | a line and an arc, or two arcs, that share an end point | none |
| symmetric | two points, then a line | none |
| midpoint | a point, then a line | none |
| size | a line, an arc or a circle | above 0 |
| distance | two points, or a point then a line | above 0 |
| across, up | two points | any number (second minus first) |
| angle | two lines | degrees, above 0 and under 180 |

A lock of one thing names a bare id; a lock of two or more, a list. `LOCK_KINDS` order: horizontal, vertical, fixed, coincident, on, parallel, square, equal, tangent, symmetric, midpoint, size, distance, across, up, angle.

- [ ] **Step 1: Write the failing tests** (append to `packages/core/test/sketch.test.ts`; add `LOCK_KINDS`, `nextId`, `SIZE_FIELDS` to its import)

```ts
/** SK1 with two arcs that share an end and a line that leaves one: every lock kind has something to hold. */
const SK2: DrawnSketch = { ...SK1,
  points: { ...SK1.points, p8: [10, 0], p9: [11, 0], p10: [10, 1], p11: [11, -2], p12: [10, 2], p13: [10, 3] },
  items: { ...SK1.items, a1: { arc: ["p8", "p9", "p10"] }, l6: { line: ["p9", "p11"] }, a2: { arc: ["p12", "p10", "p13"] } } };
const withLock = (k: unknown) => [{ ...SK2, locks: { k9: k } }];
const withItem = (id: string, o: unknown, pts: object = {}) => [{ ...SK1, points: { ...SK1.points, ...pts }, items: { ...SK1.items, [id]: o } }];

test("every lock kind is taken with what it locks; locks are checked for shape, not solved (plan 2 solves)", () => {
  assert.deepEqual(LOCK_KINDS, ["horizontal", "vertical", "fixed", "coincident", "on", "parallel", "square", "equal", "tangent", "symmetric", "midpoint", "size", "distance", "across", "up", "angle"]);
  for (const k of [
    { horizontal: "l1" }, { vertical: "l2" }, { fixed: "p1" }, { coincident: ["p1", "p6"] }, { on: ["p6", "l1"] }, { on: ["p5", "o1"] },
    { parallel: ["l1", "l3"] }, { square: ["l1", "l2"] }, { equal: ["l1", "l3"] }, { equal: ["a1", "o1"] },
    { tangent: ["l6", "a1"] }, { tangent: ["a1", "l6"] }, { tangent: ["a1", "a2"] }, { symmetric: ["p1", "p2", "l5"] }, { midpoint: ["p6", "l1"] },
    { size: "l1", value: 6 }, { size: "o1", value: 0.5 }, { size: "a1", value: 1 }, { distance: ["p1", "p3"], value: 7.2 }, { distance: ["p5", "l1"], value: 2 },
    { across: ["p1", "p2"], value: 6 }, { up: ["p3", "p2"], value: -4 }, { angle: ["l1", "l2"], value: 90 },
  ]) assert.doesNotThrow(() => checkDrawn(withLock(k)), JSON.stringify(k));
});

test("a lock that names nothing, the wrong things, one thing twice or a wrong value is refused by name", () => {
  refused(withLock("l1"), /^"Sketch 1": lock k9 must be an object, such as \{ "horizontal": "l1" \}\.$/);
  refused(withLock({ vertical: "l9" }), /^"Sketch 1": lock k9 names l9, and there is no l9\.$/);
  refused(withLock({ vertical: "p1" }), /^"Sketch 1": lock k9 \(vertical\) takes a line\.$/);
  refused(withLock({ vertical: ["l2"] }), /^"Sketch 1": lock k9 \(vertical\) takes a line\.$/);
  refused(withLock({ tangent: ["l1", "a1"] }), /^"Sketch 1": lock k9 \(tangent\) takes a line and an arc, or two arcs, that share an end point\.$/);
  refused(withLock({ tangent: ["l6", "o1"] }), /\(tangent\) takes a line and an arc/);
  refused(withLock({ parallel: ["l1", "l1"] }), /^"Sketch 1": lock k9 names l1 twice\.$/);
  refused(withLock({ horizontal: "l1", vertical: "l2" }), /^"Sketch 1": lock k9 holds one thing: give it one of "horizontal", "vertical", /);
  refused(withLock({ level: "l1" }), /^"Sketch 1": lock k9 has no "level"; did you mean "horizontal"\?$/);
  refused(withLock({ horizontal: "l1", value: 3 }), /^"Sketch 1": lock k9 \(horizontal\) takes no value\.$/);
  for (const v of [{}, { value: -2 }, { value: 0 }, { value: "6" }]) refused(withLock({ size: "l1", ...v }), /^"Sketch 1": lock k9 \(size\) needs a value above 0\.$/);
  refused(withLock({ across: ["p1", "p2"] }), /^"Sketch 1": lock k9 \(across\) needs a value, a number of inches\.$/);
  refused(withLock({ angle: ["l1", "l2"], value: 180 }), /^"Sketch 1": lock k9 \(angle\) needs a value in degrees, above 0 and under 180\.$/);
});

test("ids are a letter and a number; an id whose letter does not fit its kind is refused, so no id serves two things", () => {
  refused([{ ...SK1, points: { ...SK1.points, q1: [1, 1] } }], /^"Sketch 1": "q1" is not a point id; points are p1, p2 and on\.$/);
  refused([{ ...SK1, points: { ...SK1.points, p01: [1, 1] } }], /^"Sketch 1": "p01" is not a point id/);
  refused(withItem("p1", { line: ["p1", "p2"] }), /^"Sketch 1": "p1" is not an item id; lines are l1, l2 and on, arcs a1, a2 and on, circles o1, o2 and on\.$/);
  refused(withItem("l9", { circle: "p5", d: 1 }), /^"Sketch 1": item l9 is a circle, so its id starts with "o" \(o1, o2 and on\), not "l"\.$/);
  refused([{ ...SK1, locks: { l1: { horizontal: "l1" } } }], /^"Sketch 1": "l1" is not a lock id; locks are k1, k2 and on\.$/);
});

test("points and items: each names points that are there, a line has length, an arc's ends sit on one circle within a millionth", () => {
  refused([{ ...SK1, points: { ...SK1.points, p8: [1] } }], /^"Sketch 1": point p8 must be \[across, up\] in inches\.$/);
  refused(withItem("l6", { line: ["p1", "p9"] }), /^"Sketch 1": line l6 names p9, and there is no point p9\.$/);
  refused(withItem("l6", { line: ["p1", "p1"] }), /^"Sketch 1": line l6 runs from p1 to p1; give it two different points\.$/);
  refused(withItem("l6", { line: ["p1", "p8"] }, { p8: [0, 0] }), /^"Sketch 1": line l6 has no length: p1 and p8 are in the same place\.$/);
  refused(withItem("l6", { line: "p1" }), /^"Sketch 1": line l6 must name its two end points, such as \["p1", "p2"\]\.$/);
  refused(withItem("l6", { line: ["p1", "p2"], d: 1 }), /^"Sketch 1": line l6 takes no "d"; only a circle has a diameter\.$/);
  refused(withItem("l6", { line: ["p1", "p2"], width: 1 }), /^"Sketch 1": item l6 has no "width"; it takes line, arc, circle, d and construction\.$/);
  refused(withItem("l6", {}), /^"Sketch 1": item l6 is a line, an arc or a circle: give it one of "line", "arc" or "circle"\.$/);
  refused(withItem("l6", { line: ["p1", "p2"], construction: "yes" }), /^"Sketch 1": item l6's "construction" is yes or no \(true or false\)\.$/);
  const ends = { p8: [0, 0], p9: [2, 0], p10: [0, 2.00001] };
  refused(withItem("a1", { arc: ["p8", "p9", "p10"] }, ends), /^"Sketch 1": arc a1's start p9 and end p10 are not the same distance from its centre p8; move one onto the arc's circle\.$/);
  assert.doesNotThrow(() => checkDrawn(withItem("a1", { arc: ["p8", "p9", "p10"] }, { ...ends, p10: [0, 2.0000005] })));
  refused(withItem("a1", { arc: ["p8", "p9"] }, ends), /^"Sketch 1": arc a1 must name its centre, start and end points, such as \["p8", "p9", "p10"\]\.$/);
  refused(withItem("a1", { arc: ["p8", "p9", "p8"] }, ends), /^"Sketch 1": arc a1 names p8 twice; its centre, start and end are three points\.$/);
  refused(withItem("a1", { arc: ["p8", "p11", "p9"] }, { ...ends, p11: [0, 0] }), /^"Sketch 1": arc a1 has no radius: its start p11 is at its centre p8\.$/);
  refused(withItem("a1", { arc: ["p8", "p9", "p11"] }, { ...ends, p11: [2, 0] }), /^"Sketch 1": arc a1 starts and ends in the same place; draw a circle instead\.$/);
  refused(withItem("o2", { circle: "p5" }), /^"Sketch 1": circle o2 needs a diameter d above 0\.$/);
  refused(withItem("o2", { circle: ["p5"], d: 1 }), /^"Sketch 1": circle o2 must name its centre point, such as "p5"\.$/);
});

test("every point's place in the world is within 1000 in of the origin", () => {
  refused([{ ...SK1, at: [990, 0, 0], points: { ...SK1.points, p2: [20, 0] } }], /^"Sketch 1": point p2 is at X 1010, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/);
  refused([{ ...SK1, plane: "side", points: { ...SK1.points, p3: [6, 1500] } }], /^"Sketch 1": point p3 is at Z 1500, /);
});

test("nextId: one above the highest of its letter in use, so a deleted id never comes back below the highest", () => {
  assert.deepEqual((["p", "l", "a", "o", "k"] as const).map((x) => nextId(SK1, x)), ["p8", "l6", "a1", "o2", "k5"]);
  assert.equal(nextId({ ...SK1, points: without(SK1.points, "p3") as DrawnSketch["points"] }, "p"), "p8");
  assert.equal(nextId({ ...SK1, points: without(SK1.points, "p7") as DrawnSketch["points"] }, "p"), "p7");
  assert.equal(nextId({ ...SK1, locks: undefined }, "k"), "k1");
});

test("SIZE_FIELDS lists every kind's size fields in one place, for named sizes (D5)", () => {
  assert.deepEqual(SIZE_FIELDS, {
    plate: ["at[]", "w", "h", "r", "chamfer", "holes[].x", "holes[].y", "holes[].d", "slots[].x", "slots[].y", "slots[].w", "slots[].h", "slots[].r", "notches[].at", "notches[].w", "notches[].depth", "shape[].x", "shape[].y", "shape[].r"],
    member: ["from[]", "to[]"],
    sketch: ["at[]", "locks{}.value"],
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch.test.ts`
Expected: FAIL; `LOCK_KINDS`, `nextId` and `SIZE_FIELDS` are not exported, and the refusals are not made.

- [ ] **Step 3: Extend `checkSketch` in `packages/core/src/sketch.ts`, add `LOCK_KINDS`, `nextId`; add `SIZE_FIELDS` to drawn.ts**

Checks after Task 2's, in this order: each point (id `/^p[1-9]\d*$/`, value two finite numbers); each item (id `/^[lao][1-9]\d*$/`, a plain object, `knownKeys(what, \`item ${id}\`, o, ["line", "arc", "circle", "d", "construction"], { diameter: ["d", "the circle's diameter"], dia: ["d", "the circle's diameter"], guide: ["construction"], reference: ["construction"] })`, exactly one of line, arc or circle, the letter fits the kind, the kind's own shape as the tests pin, `d` on a circle only, `construction` a boolean); each lock (id `/^k[1-9]\d*$/`, a plain object, `knownKeys` over `[...LOCK_KINDS, "value"]` with `{ level: ["horizontal"], plumb: ["vertical"], perpendicular: ["square"], length: ["size"], diameter: ["size"], radius: ["size"], dimension: ["size"] }`, exactly one kind (the message lists `either(LOCK_KINDS)`), every id it names is there (`names l9, and there is no l9`), no id twice, what it takes as the table says, its value as the table says); then each point's world place, `at + across * P.x + up * P.y` with `P = planeFrame(plane, at, 0)`, through `nearOrigin(what, \`point ${id}\`, place)`. A line's ends and an arc's start and end are "the same place" within 1e-9; an arc's radius must be above 1e-9; its ends' distances from the centre may differ by up to 1e-6.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch.test.ts packages/core/test/drawn.test.ts`
Expected: all pass, 0 skipped. Then `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p tsconfig.tests.json --noEmit` clean.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/sketch.ts packages/core/src/drawn.ts packages/core/test/sketch.test.ts
git commit -m "feat(core): a sketch's points, items and locks checked by name; stable ids (WORKLIST D2)

Every lock kind is written and checked for what it holds, not solved (plan 2 solves). Ids never
come back below the highest of their letter, so a later feature that names l3 still finds it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 4: The shape tools: line, circle, arc, rectangle, polygon, slot

Tier: standard

**Files:**
- Create: `packages/core/src/sketch-tools.ts`
- Modify: `packages/core/src/index.ts` (`export * as sketchTools from "./sketch-tools.ts";`)
- Test: `packages/core/test/sketch-tools.test.ts` (new)

**Interfaces:**
- Consumes: `DrawnSketch`, `nextId` (sketch.ts); `P2` (outlines.ts); `SketchPlane` (drawn-common.ts); `Refusal`.
- Produces (all in `sketch-tools.ts`, reached as `sketchTools.<name>`):
  ```ts
  /** A place for a tool: an id shares that existing point; a pair of numbers makes a new one (snapping is the screen's, plan 3). */
  export type At = P2 | string;
  /** What a tool made: the new sketch (the one given is never changed) and the ids it added, in order. */
  export interface Made { sketch: DrawnSketch; points: string[]; items: string[]; locks: string[] }
  export function newSketch(name: string, plane: SketchPlane, at: [number, number, number], toward?: boolean): DrawnSketch;
  export function line(s: DrawnSketch, a: At, b: At): Made;
  export function circle(s: DrawnSketch, centre: At, through: P2): Made;
  export function arc(s: DrawnSketch, centre: At, start: At, end: At): Made;
  export function arcThrough(s: DrawnSketch, start: At, mid: P2, end: At): Made;
  export function rectangle(s: DrawnSketch, a: P2, b: P2): Made;
  export function rectangleFromCentre(s: DrawnSketch, centre: P2, corner: P2): Made;
  export function polygon(s: DrawnSketch, centre: P2, corner: P2, sides: number): Made;
  export function slot(s: DrawnSketch, c1: P2, c2: P2, width: number): Made;
  ```

- [ ] **Step 1: Write the failing tests** `packages/core/test/sketch-tools.test.ts`

```ts
// WORKLIST D2: the shape tools write lines, arcs, circles and locks and nothing else (spec section 3), as pure functions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, Refusal, sketchTools as T, type DrawnSketch } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const refused = (fn: () => unknown, why: RegExp) => assert.throws(fn, (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
const near = (a: readonly number[], b: readonly number[], tol = 1e-12) => assert.ok(a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) <= tol), `${a} vs ${b}`);
const nearPoints = (got: Record<string, readonly number[]>, want: Record<string, readonly number[]>, tol = 1e-12) => {
  assert.deepEqual(Object.keys(got), Object.keys(want));
  for (const k of Object.keys(want)) near(got[k]!, want[k]!, tol);
};
/** Runs a tool and proves the sketch it was given is as it was (Review Focus 5). */
const kept = <R>(s: DrawnSketch, f: (s: DrawnSketch) => R): R => { const was = structuredClone(s); const out = f(s); assert.deepEqual(s, was); return out; };

test("a new sketch is empty, on its plane, toward only when asked", () => {
  assert.deepEqual(S0, { kind: "sketch", name: "Sketch 1", plane: "front", at: [0, 0, 0], points: {}, items: {}, locks: {} });
  assert.equal(T.newSketch("Sketch 2", "top", [1, 2, 3], true).toward, true);
  assert.equal("toward" in T.newSketch("Sketch 2", "top", [1, 2, 3], false), false);
});

test("rectangle: four lines on four shared points, two horizontal and two vertical locks; from the centre the same", () => {
  const r = kept(S0, (s) => T.rectangle(s, [6, 4], [0, 0]));
  assert.deepEqual(r.sketch.points, { p1: [0, 0], p2: [6, 0], p3: [6, 4], p4: [0, 4] });
  assert.deepEqual(r.sketch.items, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } });
  assert.deepEqual(r.sketch.locks, { k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { horizontal: "l3" }, k4: { vertical: "l4" } });
  assert.deepEqual([r.points, r.items, r.locks], [["p1", "p2", "p3", "p4"], ["l1", "l2", "l3", "l4"], ["k1", "k2", "k3", "k4"]]);
  assert.deepEqual(T.rectangleFromCentre(S0, [3, 2], [0, 4]), r);
  const two = T.rectangle(r.sketch, [10, 0], [12, 2]);
  assert.deepEqual([two.points, two.items, two.locks], [["p5", "p6", "p7", "p8"], ["l5", "l6", "l7", "l8"], ["k5", "k6", "k7", "k8"]]);
  assert.doesNotThrow(() => checkDrawn([two.sketch]));
  refused(() => T.rectangle(S0, [0, 0], [6, 0]), /^"Sketch 1": a rectangle needs two corners apart both ways\.$/);
});

test("polygon: a construction circle, its sides on it, all equal; 3 to 12 sides", () => {
  const h = kept(S0, (s) => T.polygon(s, [0, 0], [2, 0], 6));
  assert.deepEqual(h.points, ["p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
  assert.deepEqual(h.sketch.points.p1, [0, 0]);
  near(h.sketch.points.p3!, [1, Math.sqrt(3)]);
  for (const k of h.points.slice(1)) near([Math.hypot(...h.sketch.points[k]!)], [2]);
  assert.deepEqual(h.items, ["o1", "l1", "l2", "l3", "l4", "l5", "l6"]);
  assert.deepEqual(h.sketch.items.o1, { circle: "p1", d: 4, construction: true });
  assert.deepEqual(h.sketch.items.l6, { line: ["p7", "p2"] });
  assert.equal(h.locks.length, 11);
  assert.deepEqual([h.sketch.locks!.k1, h.sketch.locks!.k6, h.sketch.locks!.k7, h.sketch.locks!.k11], [{ on: ["p2", "o1"] }, { on: ["p7", "o1"] }, { equal: ["l1", "l2"] }, { equal: ["l1", "l6"] }]);
  assert.doesNotThrow(() => checkDrawn([h.sketch]));
  for (const n of [2, 13, 4.5]) refused(() => T.polygon(S0, [0, 0], [2, 0], n), new RegExp(`^"Sketch 1": a polygon has 3 to 12 sides, not ${n}\\.$`));
  refused(() => T.polygon(S0, [0, 0], [0, 0], 6), /^"Sketch 1": a polygon needs a size: its corner is at its centre\.$/);
});

test("slot: two arcs and two lines, tangent at the four joins, the arcs equal", () => {
  const sl = kept(S0, (s) => T.slot(s, [0, 0], [4, 0], 1));
  nearPoints(sl.sketch.points, { p1: [0, 0], p2: [4, 0], p3: [0, -0.5], p4: [4, -0.5], p5: [4, 0.5], p6: [0, 0.5] });
  assert.deepEqual(sl.sketch.items, { l1: { line: ["p3", "p4"] }, a1: { arc: ["p2", "p4", "p5"] }, l2: { line: ["p5", "p6"] }, a2: { arc: ["p1", "p6", "p3"] } });
  assert.deepEqual(sl.sketch.locks, { k1: { tangent: ["l1", "a1"] }, k2: { tangent: ["l2", "a1"] }, k3: { tangent: ["l2", "a2"] }, k4: { tangent: ["l1", "a2"] }, k5: { equal: ["a1", "a2"] } });
  const slant = T.slot(S0, [0, 0], [3, 4], 2);
  near(slant.sketch.points.p3!, [0.8, -0.6]);
  near(slant.sketch.points.p6!, [-0.8, 0.6]);
  assert.doesNotThrow(() => checkDrawn([sl.sketch, { ...slant.sketch, name: "Sketch 2" }]));
  refused(() => T.slot(S0, [0, 0], [4, 0], 0), /^"Sketch 1": a slot needs a width above 0\.$/);
  refused(() => T.slot(S0, [1, 1], [1, 1], 1), /^"Sketch 1": a slot needs its two centres in different places\.$/);
});

test("line, circle and arc: a pair of numbers makes a point, an id shares one", () => {
  const l = kept(S0, (s) => T.line(s, [0, 0], [4, 0]));
  assert.deepEqual(l.sketch.items, { l1: { line: ["p1", "p2"] } });
  const l2 = T.line(l.sketch, "p2", [4, 3]);
  assert.deepEqual([l2.points, l2.sketch.items.l2], [["p3"], { line: ["p2", "p3"] }]);
  assert.deepEqual(T.line(l.sketch, [4, 0], [4, 3]).points, ["p3", "p4"]);
  refused(() => T.line(S0, [1, 1], [1, 1]), /^"Sketch 1": a line needs two different places\.$/);
  refused(() => T.line(l.sketch, "p9", [1, 1]), /^"Sketch 1": there is no point p9\.$/);
  const c = kept(S0, (s) => T.circle(s, [3, 2], [3.25, 2]));
  assert.deepEqual(c.sketch, { ...S0, points: { p1: [3, 2] }, items: { o1: { circle: "p1", d: 0.5 } } });
  const shared = T.circle(c.sketch, "p1", [4, 2]);
  assert.deepEqual([shared.points, shared.sketch.items.o2], [[], { circle: "p1", d: 2 }]);
  refused(() => T.circle(S0, [3, 2], [3, 2]), /^"Sketch 1": a circle needs a size: its point is at its centre\.$/);
  const a = kept(S0, (s) => T.arc(s, [0, 0], [2, 0], [0, 3]));
  nearPoints(a.sketch.points, { p1: [0, 0], p2: [2, 0], p3: [0, 2] });
  assert.deepEqual(a.sketch.items, { a1: { arc: ["p1", "p2", "p3"] } });
  const off = { ...a.sketch, points: { ...a.sketch.points, p4: [0, 3] } } as DrawnSketch;
  refused(() => T.arc(off, "p1", "p2", "p4"), /^"Sketch 1": p2 and p4 are not the same distance from p1, so no arc about p1 runs between them\.$/);
  refused(() => T.arc(S0, [0, 0], [0, 0], [1, 0]), /^"Sketch 1": an arc needs a radius: its start is at its centre\.$/);
  refused(() => T.arc(S0, [0, 0], [2, 0], [3, 0]), /^"Sketch 1": an arc needs its start and end in different places; draw a circle instead\.$/);
});

test("arcThrough: start, end, then the centre; the arc kept counter-clockwise whichever way it was drawn", () => {
  const ccw = kept(S0, (s) => T.arcThrough(s, [2, 0], [0, 2], [-2, 0]));
  assert.deepEqual(ccw.points, ["p1", "p2", "p3"]);
  near(ccw.sketch.points.p3!, [0, 0]);
  assert.deepEqual(ccw.sketch.items, { a1: { arc: ["p3", "p1", "p2"] } });
  assert.deepEqual(T.arcThrough(S0, [-2, 0], [0, 2], [2, 0]).sketch.items, { a1: { arc: ["p3", "p2", "p1"] } });
  refused(() => T.arcThrough(S0, [0, 0], [1, 1], [2, 2]), /^"Sketch 1": the three points are in a line, so no arc runs through them\.$/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch-tools.test.ts`
Expected: FAIL; `sketchTools` is not exported.

- [ ] **Step 3: Write `packages/core/src/sketch-tools.ts`**

Every tool copies the sketch (`structuredClone`) and adds to the copy; ids come from `nextId`. Points are written at full precision (no rounding: a rounded fillet arc would fail the 1e-6 equal-radius check). A rectangle's p1 is the lower-left corner, then counter-clockwise. A polygon's corners run counter-clockwise from the given one at `2 * PI * k / sides`. A slot's points are c1, c2, c1 - n w/2, c2 - n w/2, c2 + n w/2, c1 + n w/2 with n the unit left normal of c1 to c2. `arc` puts a fresh end (a pair of numbers) on the start's circle, along the centre-to-end direction (an end at the centre is refused: `an arc needs a radius: its end is at its centre.`); an end given by id must already be on it within 1e-6. Two places are the same within 1e-9; "in a line" for `arcThrough` is a cross product within 1e-9 of 0. Every refusal starts with the sketch's quoted name. Add the namespace export to `index.ts`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch-tools.test.ts packages/core/test/sketch.test.ts`
Expected: all pass, 0 skipped. Then `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p tsconfig.tests.json --noEmit` clean.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/sketch-tools.ts packages/core/src/index.ts packages/core/test/sketch-tools.test.ts
git commit -m "feat(core): the sketch shape tools, as pure functions (WORKLIST D2)

Rectangle, polygon, slot, circle and arc write only lines, arcs, circles and locks, so the
solver and the file know four item kinds. A tool never changes the sketch it is given.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 5: The fillet tool

Tier: standard

**Files:**
- Modify: `packages/core/src/sketch-tools.ts`
- Test: `packages/core/test/sketch-tools.test.ts` (append; reuse its `S0`, `refused`, `near`, `nearPoints`, `kept`; add `nextId` to its import)

**Interfaces:**
- Consumes: Task 4's `Made`, `rectangle`, `line`; `nextId` (sketch.ts).
- Produces: `export function fillet(s: DrawnSketch, corner: string, r: number): Made` (in sketch-tools.ts).

The fillet: the corner must be a point that exactly two lines name and nothing else does (no arc, circle or lock), neither construction, not running straight on. With u1 and u2 the unit directions from the corner along the lower-numbered line and the other, half the angle between them phi, the tangent length is `r / tan(phi)`, the tangent points `P + u * t`, the centre `P + bisector * r / sin(phi)`. New ids are taken from the sketch as given, before the corner goes: points tangent on the lower-numbered line, tangent on the other, centre; one arc, run counter-clockwise the short way; locks tangent [lower line, arc], tangent [other line, arc], size arc with value r. Each line keeps its id and the order of its ends, the corner end replaced by its tangent point; the corner point is removed.

- [ ] **Step 1: Write the failing tests** (append)

```ts
test("fillet rounds a corner: both lines shortened, an arc tangent to each, its size lock the radius", () => {
  const r = T.rectangle(S0, [0, 0], [6, 4]).sketch;
  const f = kept(r, (s) => T.fillet(s, "p3", 1));
  nearPoints(f.sketch.points, { p1: [0, 0], p2: [6, 0], p4: [0, 4], p5: [6, 3], p6: [5, 4], p7: [5, 3] });
  assert.deepEqual(f.sketch.items, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p5"] }, l3: { line: ["p6", "p4"] }, l4: { line: ["p4", "p1"] }, a1: { arc: ["p7", "p5", "p6"] } });
  assert.deepEqual([f.sketch.locks!.k5, f.sketch.locks!.k6, f.sketch.locks!.k7], [{ tangent: ["l2", "a1"] }, { tangent: ["l3", "a1"] }, { size: "a1", value: 1 }]);
  assert.deepEqual([f.points, f.items, f.locks], [["p5", "p6", "p7"], ["a1"], ["k5", "k6", "k7"]]);
  assert.doesNotThrow(() => checkDrawn([f.sketch]));
  const at4 = T.fillet(r, "p4", 1);
  assert.deepEqual(at4.points, ["p5", "p6", "p7"]);
  assert.equal("p4" in at4.sketch.points, false);
  assert.equal(nextId(at4.sketch, "p"), "p8");
});

test("a fillet's arc meets both lines tangentially to 1e-9 at a 60 degree corner", () => {
  const a = T.line(S0, [0, 0], [4, 0]);
  const f = T.fillet(T.line(a.sketch, "p1", [2, 2 * Math.sqrt(3)]).sketch, "p1", 0.5);
  const P = f.sketch.points;
  assert.deepEqual(f.sketch.items, { l1: { line: ["p4", "p2"] }, l2: { line: ["p5", "p3"] }, a1: { arc: ["p6", "p5", "p4"] } });
  near(P.p4!, [0.5 * Math.sqrt(3), 0], 1e-9);
  near(P.p6!, [0.5 * Math.sqrt(3), 0.5], 1e-9);
  for (const [t, end] of [["p4", "p2"], ["p5", "p3"]] as const) {
    const [c, q, e] = [P.p6!, P[t]!, P[end]!];
    const u = [e[0] - q[0], e[1] - q[1]], len = Math.hypot(u[0]!, u[1]!);
    assert.ok(Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - 0.5) <= 1e-9, `${t} at the radius`);
    assert.ok(Math.abs(((q[0] - c[0]) * u[0]! + (q[1] - c[1]) * u[1]!) / len) <= 1e-9, `the radius to ${t} is square to its line`);
  }
});

test("a fillet is refused where it cannot round a corner of the outline", () => {
  const r = T.rectangle(S0, [0, 0], [6, 4]).sketch;
  refused(() => T.fillet(r, "p9", 1), /^"Sketch 1": there is no point p9\.$/);
  refused(() => T.fillet({ ...r, locks: { ...r.locks, k5: { fixed: "p3" } } }, "p3", 1), /^"Sketch 1": p3 is held by lock k5; take the lock off before rounding the corner\.$/);
  for (const bad of [0, -1, Number.NaN]) refused(() => T.fillet(r, "p3", bad), /^"Sketch 1": a fillet needs a radius above 0\.$/);
  refused(() => T.fillet(r, "p3", 5), /^"Sketch 1": a fillet of radius 5 at p3 needs 5 of each line, and line l2 is only 4 long\.$/);
  refused(() => T.fillet(T.line(r, "p1", "p3").sketch, "p1", 1), /^"Sketch 1": p1 is not a corner of two lines; a fillet rounds the corner where exactly two lines meet\.$/);
  const guide = { ...r, items: { ...r.items, l4: { line: ["p4", "p1"], construction: true } } } as DrawnSketch;
  refused(() => T.fillet(guide, "p1", 1), /^"Sketch 1": line l4 is construction; a fillet rounds a corner of the outline\.$/);
  const straight = T.line(T.line(S0, [0, 0], [2, 0]).sketch, "p2", [5, 0]).sketch;
  refused(() => T.fillet(straight, "p2", 1), /^"Sketch 1": lines l1 and l2 run straight on at p2, so there is no corner to round\.$/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch-tools.test.ts`
Expected: FAIL; `T.fillet` is not a function.

- [ ] **Step 3: Write `fillet` in `packages/core/src/sketch-tools.ts`**

As described above. Check order: the point is there; no lock names it (the first lock in key order is named); a radius above 0 (finite); exactly two items name it and both are lines; neither is construction; not straight on (the cross product of u1 and u2 within 1e-9 of 0); the tangent length is under each line's length by more than 1e-9 (the lower-numbered line named first when both are short).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch-tools.test.ts packages/core/test/sketch.test.ts`
Expected: all pass, 0 skipped. Then `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p tsconfig.tests.json --noEmit` clean.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/sketch-tools.ts packages/core/test/sketch-tools.test.ts
git commit -m "feat(core): the fillet tool rounds a sketch corner with a true arc (WORKLIST D2)

Both lines keep their ids and are shortened to the tangent points; the arc is tangent to each
to 1e-9 and carries its radius as a size lock.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 6: profileOf: from a closed sketch to an outline and its holes

Tier: capable

**Files:**
- Create: `packages/core/src/profile.ts`
- Modify: `packages/core/src/outlines.ts` (add `pointInPolygon`), `packages/core/src/drawn.ts:577-584` (its private `inside` becomes an import of `pointInPolygon`), `packages/core/src/index.ts` (`export * from "./profile.ts";`)
- Test: `packages/core/test/profile.test.ts` (new)

**Interfaces:**
- Consumes: `DrawnSketch` (sketch.ts); `Outline`, `Seg`, `P2`, `loopArea`, `segPoints`, `checkOutline` (outlines.ts); `Refusal`; `listed` (drawn-common.ts); Task 4's tools and Task 5's `fillet` in the tests.
- Produces:
  ```ts
  // outlines.ts, moved from drawn.ts's private inside(), same even-odd rule
  export function pointInPolygon(poly: readonly P2[], x: number, y: number): boolean;
  // profile.ts
  export interface SketchProfile {
    /** Lines and true arcs, outer counter-clockwise, cut-outs clockwise, shifted so its box starts at (0, 0). */
    outline: Outline;
    /** Each circle inside the outline, a round hole, in the shifted frame, in the order of the circles' ids. */
    holes: { id: string; x: number; y: number; d: number }[];
    /** The box's lower-left corner in the sketch: where the plate's corner goes. */
    shift: [number, number];
  }
  export function profileOf(s: DrawnSketch): SketchProfile;
  ```

How it works (the part the tests do not decide):
1. Edges are the non-construction lines, arcs (between their start and end) and circles (closed on their own). Item order is the order of the keys in `items`.
2. **Loose ends**: the first line or arc in item order with an end that no other edge shares: `line l5 ends at p9 and goes nowhere; join it to another line or make it construction.` If another point of the sketch is within 1e-9 of it, the second clause is instead `p12 is in the same place: make them one point.`
3. **Branches**: the first point in key order shared by three or more edges: `l1, l4 and l5 all meet at p1; a plate's edge passes each point once, so make one of them construction or take it out.` (the edges in item order, joined with `listed`).
4. **Crossings**: every pair of edges in item order may meet only at a point they share, and there only end to end (not running back along each other). Any other contact within 1e-9, crossing or touching, is refused: `line l2 and line l4 meet away from their ends; a plate's edges meet only end to end, at a point they share.` (each edge named by its kind and id, the earlier first). Line-line by segment distance; line-arc and arc-arc by the circle intersections that fall on the arc's sweep, tangency counting as contact; a circle meets anything it touches. A contact within 1e-9 of a point both edges end at is allowed (a fillet's tangent join, a D's two corners), but two lines that share an end and run back along each other (parallel and pointing the same way from that point), or two arcs on one circle whose sweeps overlap, are refused with the same words. Write these in profile.ts; do not import drawn.ts.
5. **Loops**: every point is now shared by exactly two edges, so the edges fall into closed loops; a circle is a loop of its own. Each loop's signed area by `loopArea`; one under 1e-9 in size: `the loop through l1, l2 and l3 encloses nothing.` (all its items, item order). No loop at all: `"Sketch 1" has no closed outline to make a plate from.`
6. **The outline** is the loop of largest area (the first found on a tie). Every other loop must lie inside it (`pointInPolygon` on its `segPoints(seg, 360)`, tested at the loop's first point, or a circle's lowest point); one outside: `"Sketch 1" has two outlines side by side, through l1 and through l5; a plate is one outline, so draw them as two sketches.` (each loop named by its first item in item order, the outline's first). A loop inside another cut-out: `the loop through o1 sits inside the cut-out through l5, so it would fall out; a plate is one piece of steel.`
7. **Writing it**: each loop starts at its lowest point, then leftmost (within 1e-9); the outline runs counter-clockwise and each cut-out clockwise. An arc stored start to end and run that way keeps `ccw: true`; run end to start it is written `{ a: end, b: start, c, ccw: false }`. An outline that is one circle becomes two half arcs, `ccw: true`, from its lowest point. A circle inside the outline becomes a round hole, not an outline hole. The box is the outline's `segPoints` (so arc bulge counts); the shift is its lower-left; every point is moved by it. `id: \`sketch ${name}\``, `source: "drawn in Ivaldi CAD as a sketch (WORKLIST D2)"`, `w` and `h` from the box; `checkOutline` last.
Every refusal except the two whole-sketch ones starts `"Sketch 1": `.

- [ ] **Step 1: Write the failing tests** `packages/core/test/profile.test.ts`

```ts
// WORKLIST D2 (spec section 4): a closed sketch becomes the outline every outline plate takes, plus its round holes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOutline, loopArea, outlineArea, profileOf, Refusal, sketchTools as T, type DrawnSketch, type Seg } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const RECT = T.rectangle(S0, [0, 0], [6, 4]).sketch;
const refused = (s: DrawnSketch, why: RegExp) => assert.throws(() => profileOf(s), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const near = (a: readonly number[], b: readonly number[], tol = 1e-12) => a.forEach((x, i) => close(x, b[i]!, tol));

test("a rectangle with a circle inside: four lines from the lowest left corner and one round hole (spec test 4)", () => {
  const p = profileOf(T.circle(RECT, [3, 2], [3.25, 2]).sketch);
  assert.deepEqual(p.shift, [0, 0]);
  assert.deepEqual([p.outline.id, p.outline.source, p.outline.w, p.outline.h], ["sketch Sketch 1", "drawn in Ivaldi CAD as a sketch (WORKLIST D2)", 6, 4]);
  assert.deepEqual(p.outline.outer, [
    { kind: "line", a: [0, 0], b: [6, 0] }, { kind: "line", a: [6, 0], b: [6, 4] }, { kind: "line", a: [6, 4], b: [0, 4] }, { kind: "line", a: [0, 4], b: [0, 0] }]);
  assert.deepEqual([p.outline.holes, p.holes], [[], [{ id: "o1", x: 3, y: 2, d: 0.5 }]]);
  assert.equal(loopArea(p.outline.outer), 24);
  assert.doesNotThrow(() => checkOutline(p.outline));
  const moved = profileOf(T.rectangle(S0, [2, 1], [8, 5]).sketch);
  assert.deepEqual([moved.shift, moved.outline.outer[0]], [[2, 1], { kind: "line", a: [0, 0], b: [6, 0] }]);
});

test("a slot inside is a clockwise cut-out whose round ends run backwards, its area the formula's", () => {
  const p = profileOf(T.slot(T.rectangle(S0, [0, 0], [10, 4]).sketch, [3, 2], [7, 2], 1).sketch);
  assert.equal(p.outline.holes.length, 1);
  const hole = p.outline.holes[0]!;
  assert.ok(loopArea(hole) < 0);
  close(Math.abs(loopArea(hole)), 4 + Math.PI / 4);
  close(outlineArea(p.outline), 40 - 4 - Math.PI / 4);
  const first = hole[0]!;
  assert.equal(first.kind, "arc");
  near(first.a, [3, 1.5]); near(first.b, [3, 2.5]);
  assert.equal(first.kind === "arc" && first.ccw, false);
});

test("an arc the outline runs backwards, a scallop into the plate, is written clockwise and its area is right (Review Focus 1)", () => {
  const scallop: DrawnSketch = { ...S0, points: { p1: [0, 0], p2: [4, 0], p3: [4, 3], p4: [0, 3], p5: [2, 4.5] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, a1: { arc: ["p5", "p4", "p3"] }, l3: { line: ["p4", "p1"] } } };
  const q = profileOf(scallop);
  assert.deepEqual(q.outline.outer[2], { kind: "arc", a: [4, 3], b: [0, 3], c: [2, 4.5], ccw: false });
  const th = 2 * Math.asin(0.8);
  close(loopArea(q.outline.outer), 12 - 3.125 * (th - Math.sin(th)));
  assert.deepEqual([q.outline.w, q.outline.h], [4, 3]);
});

test("arc bulge sets the box; one circle alone is a round plate of two half arcs (Review Focus 4)", () => {
  const D: DrawnSketch = { ...S0, points: { p1: [-2, 0], p2: [2, 0], p3: [0, 0] }, items: { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p1"] } } };
  const d = profileOf(D);
  near(d.shift, [-2, 0]); near([d.outline.w, d.outline.h], [4, 2]);
  close(loopArea(d.outline.outer), 2 * Math.PI);
  const o = profileOf(T.circle(S0, [5, 5], [7, 5]).sketch);
  assert.deepEqual(o.holes, []);
  near(o.shift, [3, 3]);
  assert.equal(o.outline.outer.length, 2);
  const [h1, h2] = o.outline.outer as readonly Extract<Seg, { kind: "arc" }>[];
  near([...h1!.a, ...h1!.b, ...h1!.c, ...h2!.a, ...h2!.b, ...h2!.c], [2, 0, 2, 4, 2, 2, 2, 4, 2, 0, 2, 2]);
  assert.deepEqual([h1!.ccw, h2!.ccw], [true, true]);
  close(loopArea(o.outline.outer), 4 * Math.PI);
});

test("construction is no edge; a loop starts at its lowest point, leftmost of a tie within 1e-9", () => {
  const hex = profileOf(T.polygon(S0, [0, 0], [2, 0], 6).sketch);
  assert.deepEqual([hex.outline.outer.length, hex.outline.holes, hex.holes], [6, [], []]);
  near(hex.outline.outer[0]!.a, [1, 0], 1e-9);
  near(hex.shift, [-2, -Math.sqrt(3)]);
  close(loopArea(hex.outline.outer), 6 * Math.sqrt(3));
});

test("a fillet's arc reaches the outline as a true arc", () => {
  const f = profileOf(T.fillet(RECT, "p3", 1).sketch);
  const arc = f.outline.outer[2]!;
  assert.equal(arc.kind, "arc");
  if (arc.kind === "arc") { near(arc.a, [6, 3]); near(arc.b, [5, 4]); near(arc.c, [5, 3]); assert.equal(arc.ccw, true); }
  close(loopArea(f.outline.outer), 24 - (1 - Math.PI / 4));
});

test("loose ends, twins, branches, crossings and touches are each refused by name (spec test 4)", () => {
  const open = T.line(T.line(S0, [0, 0], [4, 0]).sketch, "p2", [4, 3]).sketch;
  refused(open, /^"Sketch 1": line l1 ends at p1 and goes nowhere; join it to another line or make it construction\.$/);
  refused({ ...S0, points: { p1: [0, 0], p2: [2, 0], p3: [1, 0] }, items: { a1: { arc: ["p3", "p2", "p1"] } } }, /^"Sketch 1": arc a1 ends at p2 and goes nowhere; join it to another line or make it construction\.$/);
  const twin = { ...RECT, points: { ...RECT.points, p9: [0, 0] }, items: { ...RECT.items, l4: { line: ["p4", "p9"] } } } as DrawnSketch;
  refused(twin, /^"Sketch 1": line l1 ends at p1 and goes nowhere; p9 is in the same place: make them one point\.$/);
  refused(T.line(RECT, "p1", "p3").sketch, /^"Sketch 1": l1, l4 and l5 all meet at p1; a plate's edge passes each point once, so make one of them construction or take it out\.$/);
  refused(T.rectangle(T.rectangle(S0, [0, 0], [4, 4]).sketch, [2, 2], [6, 6]).sketch, /^"Sketch 1": line l2 and line l5 meet away from their ends; a plate's edges meet only end to end, at a point they share\.$/);
  refused(T.circle(RECT, [3, 1], [3, 0]).sketch, /^"Sketch 1": line l1 and circle o1 meet away from their ends; /);
});

test("no loop, an empty loop, two outlines and an island are each refused by name", () => {
  refused(S0, /^"Sketch 1" has no closed outline to make a plate from\.$/);
  refused({ ...S0, points: { p1: [0, 0] }, items: { o1: { circle: "p1", d: 2, construction: true } } }, /^"Sketch 1" has no closed outline to make a plate from\.$/);
  refused({ ...S0, points: { p1: [0, 0], p2: [1e-4, 0], p3: [0, 1e-6] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p1"] } } },
    /^"Sketch 1": the loop through l1, l2 and l3 encloses nothing\.$/);
  refused(T.rectangle(T.rectangle(S0, [0, 0], [2, 2]).sketch, [5, 0], [7, 2]).sketch, /^"Sketch 1" has two outlines side by side, through l1 and through l5; a plate is one outline, so draw them as two sketches\.$/);
  const island = T.circle(T.rectangle(T.rectangle(S0, [0, 0], [10, 10]).sketch, [2, 2], [8, 8]).sketch, [5, 5], [6, 5]).sketch;
  refused(island, /^"Sketch 1": the loop through o1 sits inside the cut-out through l5, so it would fall out; a plate is one piece of steel\.$/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/profile.test.ts`
Expected: FAIL; `profileOf` is not exported.

- [ ] **Step 3: Move `inside` to `outlines.ts` as `pointInPolygon`**

Same body, exported; drawn.ts imports it where it used `inside`. Run `packages/core/test/drawn.test.ts`: still all pass.

- [ ] **Step 4: Write `packages/core/src/profile.ts`** as "How it works" says, and export it from index.ts.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/profile.test.ts packages/core/test/drawn.test.ts packages/core/test/sketch-tools.test.ts`
Expected: all pass, 0 skipped. Then `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p tsconfig.tests.json --noEmit` clean.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/profile.ts packages/core/src/outlines.ts packages/core/src/drawn.ts packages/core/src/index.ts packages/core/test/profile.test.ts
git commit -m "feat(core): profileOf turns a closed sketch into an outline and its round holes (WORKLIST D2)

One outline, cut-outs inside it, true arcs kept and their bulge in the box. Loose ends,
branches, crossings, side-by-side outlines and islands are each refused by name, so a sketch
that is not one piece of steel never becomes a plate.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 7: A plate made from a sketch

Tier: capable

**Files:**
- Modify: `packages/core/src/drawn.ts` (types, `PLATE_KEYS`, `checkDrawn`, `drawnParts`; the member helpers' private `profileOf` and `Profile` at lines 859-865 become `memberProfile` and `MemberProfile`, as the name now means a sketch's profile)
- Test: `packages/core/test/sketch-plate.test.ts` (new); `packages/core/test/drawn.test.ts:456` (the plate's key list ends "shape, grain and sketch\.")

**Interfaces:**
- Consumes: `profileOf`, `SketchProfile` (Task 6); `DrawnSketch`, `sketchesOf` (Task 2); `planeFrame`, `nearOrigin` (drawn-common.ts); `GERARDEN` (rules/gerarden.ts); `type RuleSet` (rules/load.ts).
- Produces:
  ```ts
  /** A plate made from a sketch (spec section 4): its outline, holes and place are the sketch's. */
  export interface PlateFromSketch { kind: "plate"; name: string; stock: string; sketch: string; finish?: Finish; color?: string; assembly?: string }
  export type DrawnStep = Drawn | PlateFromSketch | DrawnSketch;
  export const isFromSketch = (d: DrawnStep): d is PlateFromSketch => d.kind === "plate" && Object.hasOwn(d, "sketch");
  export function checkDrawn(list: unknown, rules: RuleSet = GERARDEN): DrawnStep[];
  ```
  `platesOf` keeps form plates only (`kind === "plate" && !isFromSketch(d)`).

The plate's checks, in this order (`what` is its quoted name, `sk` its sketch's quoted name; a key counts as given unless it is absent or an empty list): `knownKeys` with `"sketch"` added at the end of `PLATE_KEYS`; `sketch` a non-empty string, else `"sketch" must be the name of a sketch in the drawn list.`; the sketch's own keys, w, h, r, chamfer, notches and shape in that order, worded width, height, corner radius, chamfer, notches and corners, joined "a, b or c": `${what} is made from ${sk}, so it takes no width or height of its own; change the sketch.`; plane, at, toward: `${what} sits where ${sk} is drawn, so it takes no plane or at of its own; take them out.` ("take it out" for one); `holes`: `${what} is made from ${sk}: draw its holes there as circles, and take out "holes".`; `slots`: `... draw its slots there with the slot tool, and take out "slots".`; the stock is known (the form plate's words) and a sheet: wood `${what}: a plate made from a sketch is cut from a sheet or plate for now, and ${label} is wood; draw a wood panel with the plate form.`, anything else `${what}: ${label} is not a sheet or plate; a plate made from a sketch is cut from one of those.`; grain (the form plate's words); finish, colour and assembly (the form plate's checks); the sketch, looked up exactly by name among the steps before it, else in this order: `${what} is made from ${sk}, which is a member, not a sketch.` (or "a plate"), `${what} is made from ${sk}, which comes after it in the drawn list; put the sketch first.`, `${what} is made from ${sk}, but there is no sketch called that; the only sketch is "Sketch 1".` (or `the sketches are "Sketch 1" and "Sketch 2".`, the sketches before it in the list), `${what} is made from ${sk}, but no sketch comes before it in the drawn list.`; `profileOf(sketch)` (its refusals name the sketch); the 1/16 and laser sheet checks on the profile's box; the plate's corner and far corner through `nearOrigin(what, "its corner" | "its far corner", ...)`; each hole at least 1/16: `${what}: circle o2 in ${sk} is 0.03 across, too small to cut; a hole must be at least 1/16.`

Share one private `plateFits(what, s, w, h, rules)` (the 1/16 smallest side and the laser sheet, `rules.num("LASER_SHEET_W")` and `rules.num("LASER_SHEET_L")`, not for wood or hand-cut sheet, the form plate's words) and one private `plateLooks(what, s, d)` (finish, colour, `checkFinish`, assembly) between the form plate and the plate from a sketch. The form plate keeps its own order except that its `toward` check now comes just before `plateLooks`.

The part, from `drawnParts`: at' = `sketch.at + shift[0] * P.x + shift[1] * P.y` with `P = planeFrame(sketch.plane, sketch.at, 0)`; `place = planeFrame(sketch.plane, at', t, sketch.toward === true)`; `w` and `h` the outline's; `name: drawnName({ name, w, h })`; `r: 0`; `holes` the profile's holes without their ids; `slots: []`; `notches: []`; `outline` the profile's; every other key as a form sheet plate's, in the same key order (share the form branch's code rather than copy it; the D2 baseline's `parts.json` pins its key order). A plate whose sketch is not in the list given to `drawnParts`: `${what} is made from ${sk}, which is not in the drawn list.`

- [ ] **Step 1: Write the failing tests** `packages/core/test/sketch-plate.test.ts`

```ts
// WORKLIST D2 (spec sections 4 and 10): a plate made from a sketch builds, weighs and lists like the form plate of the
// same shape, sits where the sketch is drawn, and takes nothing its sketch decides.
import { test } from "node:test";
import assert from "node:assert/strict";
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import { buildDesign, checkDrawn, cutList, drawnParts, loadRuleSet, platesOf, Refusal, SCHEMA, sketchTools as T, STOCK, weight, worldBox, type Design, type RuleSet, type SheetPart } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const SK1 = T.circle(T.rectangle(S0, [0, 0], [6, 4]).sketch, [3, 2], [3.25, 2]).sketch;
const BASE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };
const FORM = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, holes: [{ x: 3, y: 2, d: 0.5 }] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
const blank = (...drawn: unknown[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"] });
const sheetOf = (d: Design) => buildDesign(d).parts.find((p) => p.where === "Base") as SheetPart;
const refused = (list: unknown[], why: RegExp, rules?: RuleSet) => assert.throws(() => checkDrawn(list, rules), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));

test("a plate made from a sketch weighs and lists as the same plate drawn by the form (spec test 6)", () => {
  const a = buildDesign(blank(SK1, BASE)), b = buildDesign(blank(SK1, FORM));
  assert.deepEqual(cutList(a.parts), cutList(b.parts));
  assert.ok(Math.abs(weight(a.parts[0]!) - weight(b.parts[0]!)) <= 1e-12);
  const p = a.parts[0] as SheetPart;
  assert.deepEqual([p.id, p.role, p.name, p.w, p.h, p.r, p.holes, p.slots, p.notches], ["d2", "drawn.2", "Base 6 x 4", 6, 4, 0, [{ x: 3, y: 2, d: 0.5 }], [], []]);
  assert.equal(p.outline!.id, "sketch Sketch 1");
  assert.deepEqual(platesOf([SK1, BASE, FORM] as never), [FORM]);
});

test("the plate sits exactly where its sketch is drawn, on every plane and with toward (Review Focus 3)", () => {
  const t = (STOCK.get("sheet 11ga") as { t: number }).t;
  const box = (plane: "front" | "top" | "side", toward = false) => worldBox(sheetOf(blank(T.rectangle(T.newSketch("Sketch 1", plane, [10, 2, 6], toward), [2, 1], [8, 5]).sketch, BASE)));
  const near = (a: number[], b: number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) <= 1e-9, `${a} vs ${b}`));
  near(box("front"), [12, 18, 2, 2 + t, 7, 11]);
  near(box("top"), [12, 18, 3, 7, 6 - t, 6]);
  near(box("side"), [10 - t, 10, 4, 10, 7, 11]);
  near(box("front", true), [12, 18, 2 - t, 2, 7, 11]);
  const holed = T.circle(T.rectangle(T.newSketch("Sketch 1", "front", [10, 2, 6]), [2, 1], [8, 5]).sketch, [5, 3], [5.25, 3]).sketch;
  assert.deepEqual(sheetOf(blank(holed, BASE)).holes, [{ x: 3, y: 2, d: 0.5 }]);
});

test("a plate made from a sketch takes nothing its sketch decides, each refused in plain words", () => {
  refused([SK1, { ...BASE, w: 6, h: 4 }], /^"Base" is made from "Sketch 1", so it takes no width or height of its own; change the sketch\.$/);
  refused([SK1, { ...BASE, r: 0.25, shape: [] }], /^"Base" is made from "Sketch 1", so it takes no corner radius of its own; change the sketch\.$/);
  refused([SK1, { ...BASE, chamfer: 1, notches: [{ edge: "top", at: 3, w: 1, depth: 0.5 }], shape: [{ x: 0, y: 0 }] }], /so it takes no chamfer, notches or corners of its own; change the sketch\.$/);
  refused([SK1, { ...BASE, plane: "front", at: [0, 0, 0] }], /^"Base" sits where "Sketch 1" is drawn, so it takes no plane or at of its own; take them out\.$/);
  refused([SK1, { ...BASE, toward: true }], /^"Base" sits where "Sketch 1" is drawn, so it takes no toward of its own; take it out\.$/);
  refused([SK1, { ...BASE, holes: [{ x: 1, y: 1, d: 0.5 }] }], /^"Base" is made from "Sketch 1": draw its holes there as circles, and take out "holes"\.$/);
  refused([SK1, { ...BASE, slots: [{ x: 3, y: 2, w: 2, h: 0.5, r: 0.25 }] }], /^"Base" is made from "Sketch 1": draw its slots there with the slot tool, and take out "slots"\.$/);
  assert.doesNotThrow(() => checkDrawn([SK1, { ...BASE, holes: [], slots: [] }]));
  refused([SK1, { ...BASE, stock: "walnut 3/4", grain: "lengthwise" }], /^"Base": a plate made from a sketch is cut from a sheet or plate for now, and Black walnut 3\/4 is wood; draw a wood panel with the plate form\.$/);
  refused([SK1, { ...BASE, stock: "tube 1x1 16ga" }], /^"Base": 1x1 tube is not a sheet or plate; a plate made from a sketch is cut from one of those\.$/);
  refused([SK1, { ...BASE, grain: "lengthwise" }], /^"Base": grain is for wood; 11 ga has none\.$/);
  refused([SK1, { ...BASE, sketch: 3 }], /^"Base": "sketch" must be the name of a sketch in the drawn list\.$/);
  refused([SK1, { ...BASE, finish: "stain per job" }], /^"Base": .* is a finish for wood/);
  const coated = sheetOf(blank(SK1, { ...BASE, finish: "powder-coat", color: "red", assembly: "Brackets" }));
  assert.deepEqual([coated.finish, coated.color, coated.assembly], ["powder-coat", "red", "Brackets"]);
});

test("a plate names a sketch that comes before it in the drawn list, by its exact name; two plates may share one", () => {
  refused([BASE, SK1], /^"Base" is made from "Sketch 1", which comes after it in the drawn list; put the sketch first\.$/);
  refused([{ ...RAIL, name: "Leg" }, { ...BASE, sketch: "Leg" }], /^"Base" is made from "Leg", which is a member, not a sketch\.$/);
  refused([SK1, { ...SK1, name: "Sketch 2" }, { ...BASE, sketch: "Sketch 9" }], /^"Base" is made from "Sketch 9", but there is no sketch called that; the sketches are "Sketch 1" and "Sketch 2"\.$/);
  refused([SK1, { ...BASE, sketch: "sketch 1" }], /^"Base" is made from "sketch 1", but there is no sketch called that; the only sketch is "Sketch 1"\.$/);
  refused([{ ...BASE, sketch: "Sketch 9" }, SK1], /^"Base" is made from "Sketch 9", but no sketch comes before it in the drawn list\.$/);
  assert.deepEqual(buildDesign(blank(SK1, BASE, { ...BASE, name: "Base 2" })).parts.map((p) => [p.role, p.w, p.h]), [["drawn.2", 6, 4], ["drawn.3", 6, 4]]);
  assert.throws(() => drawnParts([BASE] as never, 1), (e: unknown) => e instanceof Refusal && /^"Base" is made from "Sketch 1", which is not in the drawn list\.$/.test((e as Error).message));
});

test("the sketch must close for a plate; a sketch no plate is made from may be saved half drawn", () => {
  const open = T.line(T.line(S0, [0, 0], [4, 0]).sketch, "p2", [4, 3]).sketch;
  assert.doesNotThrow(() => checkDrawn([open]));
  refused([open, BASE], /^"Sketch 1": line l1 ends at p1 and goes nowhere; join it to another line or make it construction\.$/);
});

test("the 1/16 smallest, the laser sheet and the 1000 in limit take the profile's box, arc bulge included (Review Focus 4)", () => {
  const rect = (w: number, h: number) => T.rectangle(S0, [0, 0], [w, h]).sketch;
  refused([rect(0.05, 4), BASE], /^"Base": at 0\.05 x 4 it is too small to cut; each side must be at least 1\/16\.$/);
  refused([rect(70, 65), BASE], /^"Base": at 70 x 65 it will not fit the largest sheet the laser takes, 60 x 120 either way round; draw it in pieces that fit\.$/);
  assert.doesNotThrow(() => checkDrawn([rect(70, 65), { ...BASE, stock: "mesh #9 1/8" }]));
  assert.doesNotThrow(() => checkDrawn([rect(120, 60), BASE]));
  const big = T.circle(T.newSketch("Sketch 1", "front", [998, 0, 0]), [0, 0], [3, 0]).sketch;
  assert.doesNotThrow(() => checkDrawn([big]));
  refused([big, BASE], /^"Base": its far corner is at X 1001, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/);
  refused([T.circle(SK1, [1, 1], [1.015, 1]).sketch, BASE], /^"Base": circle o2 in "Sketch 1" is 0\.03 across, too small to cut; a hole must be at least 1\/16\.$/);
});

test("checkDrawn reads the laser sheet from the rule set it is given, Gerarden's by default", () => {
  const set = structuredClone(gerarden) as { machines: { laser: Record<string, { value: number }> } };
  set.machines.laser.LASER_SHEET_W!.value = 24;
  set.machines.laser.LASER_SHEET_L!.value = 48;
  const small = loadRuleSet(set);
  const r30 = T.rectangle(S0, [0, 0], [30, 30]).sketch;
  assert.doesNotThrow(() => checkDrawn([r30, BASE]));
  refused([r30, BASE], /^"Base": at 30 x 30 it will not fit the largest sheet the laser takes, 24 x 48 either way round;/, small);
  refused([{ ...FORM, w: 30, h: 30, holes: [] }], /^"Base": at 30 x 30 it will not fit the largest sheet the laser takes, 24 x 48 either way round;/, small);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch-plate.test.ts`
Expected: FAIL; a drawn plate has no "sketch".

- [ ] **Step 3: Rename the member helpers' private `profileOf` and `Profile`** to `memberProfile` and `MemberProfile`; run `packages/core/test/drawn.test.ts`: still all pass.

- [ ] **Step 4: Take the plate from a sketch into drawn.ts** as described above; change `drawn.test.ts:456` to end `shape, grain and sketch\./`.

- [ ] **Step 5: Run the tests to verify they pass, and nothing old moved**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/sketch-plate.test.ts packages/core/test/drawn.test.ts packages/core/test/sketch.test.ts tests/d2-baselines.test.ts tests/rs3-baselines.test.ts`
Expected: all pass, 0 skipped; both baselines byte for byte. Then the four type checks, clean.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/drawn.ts packages/core/test/sketch-plate.test.ts packages/core/test/drawn.test.ts
git commit -m "feat(core): a plate made from a sketch (WORKLIST D2)

It goes down the road every outline plate takes: weight by true area, the cut list, the laser
sheet read from the rule set passed in. It sits exactly where the sketch is drawn and takes
nothing its sketch decides; its holes are the sketch's circles.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

### Task 8: The laser file, the shop drawing set, and the record

Tier: standard

**Files:**
- Create: `packages/shop/test/dxf-read.ts` (the DXF reading helpers tests share), `packages/shop/test/sketch-laser.test.ts`
- Modify: `packages/shop/test/drawn-laser.test.ts:50-70` (its `looseEnds` moves to dxf-read.ts and is imported back, unchanged)
- Modify: `packages/drawings/src/shopset.ts:95-98`; Test: `packages/drawings/test/shopset.test.ts` (append)
- Modify: `DECISIONS.md` (one row), `docs/WORKLIST.md:78` (D2's status)

**Interfaces:**
- Consumes: `isFromSketch`, `sketchTools`, `buildDesign`, `Refusal`, `SCHEMA` (`@gerarden-cad/core`); `laserPack` (`@gerarden-cad/shop`); `shopDrawingSet` (`@gerarden-cad/drawings`).
- Produces: `dxf-read.ts`: `export function looseEnds(dxf: string): string[]` (moved) and `export function arcsOf(dxf: string): { c: [number, number]; r: number }[]` (each ARC's group 10, 20 and 40). No product interface.

- [ ] **Step 1: Write the failing tests**

`packages/shop/test/sketch-laser.test.ts`:

```ts
// WORKLIST D2 (spec section 7, tests 4 and 6): a plate made from a sketch goes to the laser as the form plate does,
// a fillet's arc a true ARC, and the thin-web check still stands guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, Refusal, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { laserPack } from "@gerarden-cad/shop";
import { arcsOf, looseEnds } from "./dxf-read.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const RECT = T.rectangle(S0, [0, 0], [6, 4]).sketch;
const SK1 = T.circle(RECT, [3, 2], [3.25, 2]).sketch;
const BASE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };
const FORM = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, holes: [{ x: 3, y: 2, d: 0.5 }] };
const blank = (...drawn: unknown[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"] });
const pack = (d: Design) => { const b = buildDesign(d); return laserPack([{ design: b.design, parts: b.parts }]); };

test("a plate made from a sketch writes the same laser file and ProNest line as the form plate (spec test 6)", () => {
  const a = pack(blank(SK1, BASE)), b = pack(blank(SK1, FORM));
  assert.deepEqual(a.files.map((f) => [f.name, f.text]), b.files.map((f) => [f.name, f.text]));
  assert.equal(a.csv, b.csv);
});

test("a fillet's arc reaches the laser file as a true arc (spec test 4)", () => {
  const [file] = pack(blank(T.fillet(RECT, "p3", 1).sketch, BASE)).files;
  assert.equal(file!.text.match(/^ARC$/gm)?.length, 1);
  assert.equal(file!.text.match(/^LINE$/gm)?.length, 4);
  assert.deepEqual(arcsOf(file!.text).map((a) => a.r), [1]);
  assert.deepEqual(looseEnds(file!.text), []);
});

test("the thin-web check still applies to a plate made from a sketch", () => {
  const near = T.circle(RECT, [0.3, 2], [0.55, 2]).sketch;
  assert.throws(() => pack(blank(near, { ...BASE, name: "Web Plate" })), (e: unknown) => e instanceof Refusal
    && /^Web Plate 6 x 4: the steel between hole 1 and the edge is 0\.05", under the 0\.0625" the laser can cut\. No laser files were written\./.test((e as Error).message));
});
```

Append to `packages/drawings/test/shopset.test.ts` (it already has `png()`; add `Refusal` and `sketchTools` to its core import):

```ts
test("the shop drawing set refuses a plate made from a sketch until its plate sheet can draw one", async () => {
  const sk = sketchTools.rectangle(sketchTools.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
  const d: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Base", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [sk, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" }] as Design["drawn"] };
  await assert.rejects(shopDrawingSet(d, { drawn: "x", date: "1/1/2027", cover: png() }), (e: unknown) => e instanceof Refusal && (e as Error).message
    === `"Base" is made from "Sketch 1", and the shop drawing set cannot draw a plate made from a sketch yet; draw it with the plate form for now. The cut list and laser files take it as it is.`);
});
```

- [ ] **Step 2: Run them to see what fails**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/shop/test/sketch-laser.test.ts`, then `... packages/drawings/test/shopset.test.ts`
Expected: sketch-laser.test.ts fails to load (no `./dxf-read.ts`); the shopset test FAILS (the set does not refuse it).

- [ ] **Step 3: Move `looseEnds` to `packages/shop/test/dxf-read.ts`, add `arcsOf`; import both back into `drawn-laser.test.ts` and the new test.**

- [ ] **Step 4: Refuse a plate made from a sketch in `shopDrawingSet`**, right after its template check and before `initKernel()`: the first step with `isFromSketch`, with the message the test pins, as a `Refusal`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/shop/test/sketch-laser.test.ts packages/shop/test/drawn-laser.test.ts`
Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/drawings/test/shopset.test.ts`
Expected: all pass, 0 skipped. Then the four type checks, clean.

- [ ] **Step 6: Record it**

`DECISIONS.md`, a row after the 13 Dec rows: `| 2026-12-13 | The sketcher's core, settled for the build (WORKLIST D2, plan 1) | Claude's calls under Dave's 13 Dec direction, listed in the sketcher design, section 10: a plate made from a sketch takes no holes, slots or wood; limits on the profile's box; one name space; ids and roles by list place; stable ids; locks checked, not solved; the shop drawing set refuses such a plate for now. Plan docs/superpowers/plans/2026-12-13-sketch-core.md. |` (match the table's columns as the rows above it do). `docs/WORKLIST.md:78`, D2's status `open` becomes `core in (plan 1, 13 Dec 2026); on screen in plan 3`. STATUS.md is the controller's, at merge.

- [ ] **Step 7: Commit**

```bash
git add packages/shop/test/dxf-read.ts packages/shop/test/sketch-laser.test.ts packages/shop/test/drawn-laser.test.ts packages/drawings/src/shopset.ts packages/drawings/test/shopset.test.ts DECISIONS.md docs/WORKLIST.md
git commit -m "feat: a plate made from a sketch reaches the laser with its true arcs (WORKLIST D2)

Its laser file is byte for byte the form plate's for the same shape, and the thin-web check
still guards it. The shop drawing set refuses it in plain words until its plate sheet can
draw one. Records the calls of plan 1 in DECISIONS and WORKLIST.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```
