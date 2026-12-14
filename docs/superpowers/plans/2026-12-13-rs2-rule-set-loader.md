# RS2 Rule Set Loader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gerarden's shop table becomes Gerarden's rule set (two JSON files read by a checked loader in core), the default for every build, with every golden, every pinned literal test and every check and shop file of the sample designs unchanged (WORKLIST RS2; the design's RS3 step 0).

**Architecture:** A one-off script writes `packages/core/src/rules/gerarden.json` (bundled: values, units, codes, status, the rules list) and `gerarden.sources.json` (server-only: source, date, dated, note) from the shop table `C` as it stands at commit 070426e. Readable baselines of the sample designs' checks and shop files are made next, before any engine code changes. `loadRuleSet(json, sources?)` in core checks a set against an engine-side schema per key and returns a frozen `RuleSet`; `GERARDEN` is Gerarden's loaded set; `constants.ts` then derives `C` and `v()` from it, so `C` carries value, unit and rule only and the sources leave the app bundle. `provenance.ts` (Node only, not in core's index) serves source, date and note to Node code and tests.

**Tech Stack:** TypeScript 7.0.2 (`module: nodenext`), Node 22.23.5 with type stripping, `node --test`, esbuild (the app bundle), JSON modules imported `with { type: "json" }`.

**Spec:** `docs/rule-sets.md` (sections 3, 5, 7, 8, 9 step 0, 12), with `docs/rules-map.md` section 5.0 for the check ids and codes. The spec is a vision for RS2 to RS4; this plan builds only RS2 (step 0). Spec corrections made with this plan: section 3 (tsc checked again in the repo; the slide-blank table moves in RS3, not RS2), section 7 (three provenance reads, not two), section 9 step 0 (which sections the RS2 loader reads).

## Global Constraints

- No em dash anywhere (the character, its HTML entity or its escape): code, comments, JSON, fixtures, commit messages. A test that must look for one builds it as `String.fromCharCode(0x2014)`.
- Gerarden's set is the default, and every golden and every pinned literal test passes unchanged (HANDOFF 8.2, 8.3). No golden is re-blessed; a golden that changes is a fault to report, never a file to rewrite.
- Skips are failures: every test run reports passed, failed and skipped counts, and any skip fails the task.
- A fault gets a test before it gets a fix: each task starts with a test that fails.
- A set is data, never code: JSON, format `ivaldi-rules@1`; loading a set runs no code.
- A set holds no money: units only `in`, `deg`, `each`, `lb/in3`, `lb/sq ft`, `lb/ft`; no key, unit or word that reads as money ($, cost, margin, price, rate, markup, profit, plus labour and hours).
- Nothing is invented: every value, unit, source, date and note moves from the shop table `C` at commit 070426e unchanged. The only changes are the ones the spec names: the 17 `rule` fields that name a document or job move into the source; `status` is `estimate` on the five wood weights and `to-confirm` on CASTER_H; every date is `dated: "sourced"`.
- `gerarden.sources.json` never reaches the app bundle: only `packages/core/src/rules/provenance.ts` imports it, and core's index does not export `provenance.ts`.
- Bundle inputs stay under `packages/(app|core|geom)/src` (the existing guard in `packages/server/test/server.test.ts`).
- Refusals are plain words naming the entry, thrown as core's `Refusal`.
- JSON is imported as `import x from "./file.json" with { type: "json" }` (settled 13 Dec 2026 by trying it in this repo: tsc 7.0.2 under `module: nodenext` takes it with no extra option and gives the key union, Node 22.23.5 runs it, the app's esbuild inlines it; the key-list fallback is not needed).
- Run only the test files your task names: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 <files>`. Never `npm test` or the full suite (the controller runs it once at the end, and that run proves the goldens). One browser test file at a time.
- The four type checks, all clean: `npx tsc -p tsconfig.json --noEmit`, `npx tsc -p tsconfig.app.json --noEmit`, `npx tsc -p tsconfig.server.json --noEmit`, `npx tsc -p tsconfig.tests.json --noEmit`.
- Baselines under `tests/fixtures/rs3/` are remade only from `main`, at the start of a step, in a commit of their own that says why; never to make a step pass.
- RS2 only: no RS3 step 1 to 8 work (no name places in use, no `check` field on `Check`, no set threaded through `buildDesign`, no MIN_WEB, SHARPEST_POINT, stock, members, tables or words in the set).
- Work only in `/home/user/gerarden-cad/.claude/worktrees/rs2-loader` on branch `rs2-loader`: never the main folder, never push, merge or switch branches.
- Every commit message ends with exactly these two lines:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6`

## Review Focus

- A number written as text (`"2"`), `null` or missing its value: refused by name, never turned into a number. (Task 3, "values out of range or not numbers".)
- A key every object already has (`constructor`, `toString`, `__proto__`): `num()` refuses it as unknown, and a set holding one is refused, never read through to Object's own properties. (Task 3, "num() refuses ...".)
- A caller who changes the object a set was loaded from, or tries to change the loaded set or `C`: the set keeps its values and the change is refused (frozen). (Task 3 "frozen"; Task 5 for `C`.)
- A date with the right shape that is not a day (`2026-02-30`, `2026-13-01`), in the header or in a source: refused. (Task 3.)
- Money at word edges: `STEEL_PRICE`, the unit `$/in` and the name `Labour 2 hours` are refused; `Separate the accurate parts` loads (rate inside a word is not money). (Task 3.)

## File Structure

| File | Task | What it is for |
|---|---|---|
| `tools/rules-gerarden-v1.ts` | 1 | Writes version 1 of Gerarden's two files from `C` at 070426e (read from git, so it stays re-runnable) |
| `packages/core/src/rules/gerarden.json` | 1 | Gerarden's set: header, 137 numbers, machines laser and saw, 51 rules. Bundled |
| `packages/core/src/rules/gerarden.sources.json` | 1 | Source, date, dated, note per key. Server-only |
| `packages/core/test/rules-gerarden.test.ts` | 1, 4, 5 | The 141 pinned literals, compared with the file, the loaded set and `C` |
| `tools/rs3-baselines.ts` | 2 | The 22 sample designs, the check-id rule, the baseline files, `--write` |
| `tests/rs3-baselines.test.ts`, `tests/fixtures/rs3/**`, `.gitattributes` | 2 | The readable baselines and their byte-for-byte test |
| `packages/core/src/refusal.ts` | 3 | `Refusal`, moved out of `design.ts` so the loader imports no design code |
| `packages/core/src/rules/schema.ts` | 3 | The engine's schema: units, formats, statuses, the 141 keys, the 51 check ids, the 5 always-run checks, the money words |
| `packages/core/src/rules/load.ts` | 3 | `loadRuleSet` and the `RuleSet` it returns |
| `packages/core/test/rules-load.test.ts` | 3 | The loader's acceptances and refusals |
| `packages/core/src/rules/gerarden.ts` | 4 | `GERARDEN` (the default set) and `GerardenKey` |
| `packages/core/src/rules/provenance.ts` | 4 | `PROVENANCE`, Node only |
| `packages/core/src/constants.ts` | 5 | `C`, `v`, `SLIDE_BLANKS`, derived from `GERARDEN` |
| `packages/server/test/server.test.ts` | 5 | No source text in the bundle |

---

### Task 1: Gerarden's two files, made by script from the shop table at 070426e

**Tier:** standard

**Files:**
- Create: `tools/rules-gerarden-v1.ts`
- Create (by running the script): `packages/core/src/rules/gerarden.json`, `packages/core/src/rules/gerarden.sources.json`
- Test: `packages/core/test/rules-gerarden.test.ts`

**Interfaces:**
- Consumes: `C` in `packages/core/src/constants.ts` at commit 070426e (each entry `{ value, unit, rule, source, date, note? }`; the file has no imports).
- Produces, for Tasks 2 to 5: `gerarden.json` with top-level keys exactly `format`, `id`, `version`, `date`, `name`, `numbers`, `machines`, `rules`; `numbers` holds 137 entries `{ value, unit, rule, status? }` in `C`'s order without the four machine keys; `machines` is `{ laser: { LASER_SHEET_W, LASER_SHEET_L }, saw: { SAW_KERF, STICK_LENGTH } }`; `rules` is the 51 entries `{ check, code, name, on: true }` below, in that order. `gerarden.sources.json` with top-level keys exactly `id`, `numbers`, `machines`, the same keys under each, each entry `{ source, date, dated: "sourced", note? }`.

**The 51 rules** (rules-map 5.0 with its editorial notes taken off: the names `checks.ts` writes on a PASS or FAIL). The script writes them; the test pins them (`RULES` below):

```json
[
  ["base.z0", "R83", "Z up, base at Z = 0"],
  ["legs.floor", "R32", "Legs to the floor"],
  ["parts.named", "R50", "Every part named with its size and length"],
  ["parts.finish", "R82", "Every part has a material and finish"],
  ["stock.length", "R16", "No part longer than its stock"],
  ["cutlist.sixteenths", "R64", "Cut list lengths to 1/16 (rounding from the model)"],
  ["sheet.off_floor", "R67", "Sheet parts 1/2 off the floor"],
  ["panel.grain", "R48", "Grain on every wood panel"],
  ["panel.fit", "R43", "Panel = angle OD - 5/8; straps = OD - 3/8, two per panel (R36)"],
  ["panel.straps_flush", "R36", "Straps flush with the panel's top and bottom edges"],
  ["panel.boards", "R48a", "Panel boards: full 5\" boards centred, equal fillers"],
  ["parts.overlap", "4.3", "No two parts overlap"],
  ["parts.float", "4.3", "Nothing floats"],
  ["wall.angle_frame", "R34", "Wall panel: one angle frame fills the opening, its flange 1 behind the face (R34)"],
  ["wall.keyholes", "CG wall", "Wall panel: Keyhole plates on studs 16 o.c. on the top tube, a pad under each"],
  ["carcass.face_recess", "R6", "Face frame recessed 1 behind the legs"],
  ["carcass.back_recess", "CG 1", "Back frame recessed 1 in from the back legs"],
  ["carcass.toe", "R32", "Toe 2: bottom face-frame rail 2 off the floor"],
  ["top.overhang", "R31", "Top overhang 1 each side"],
  ["top.gussets", "R17", "Top gussets"],
  ["legtable.overhang", "R31", "Top overhang 1 each side"],
  ["legtable.span", "LT 2", "Open spans along the frame 60 or under"],
  ["legtable.gussets", "R17", "Top gussets"],
  ["legtable.shelf_fit", "R42", "Lower shelf fits between the legs, never notched"],
  ["legtable.ledgers", "R42", "Lower shelf ledgers"],
  ["interior.floor", "R42", "Floor and dividers fit the case"],
  ["interior.shelves", "R42", "Shelves fit the case"],
  ["interior.ledgers", "R42", "Shelf ledgers"],
  ["wallunit.ledgers", "R42", "Wall unit shelf ledgers"],
  ["back.backer", "R57", "Backer laps 3/4"],
  ["travel.clear", "R68", "Doors and drawers clear their travel"],
  ["drawer.overlap", "R9", "Drawer faces overlap their opening 1/4 on every side"],
  ["drawer.slide_plates", "R16", "Slide plates: 1/8 x 1-5/8, the face-frame depth - 1/2, on the rails"],
  ["drawer.boxes", "R53", "Drawer boxes: plate opening - 13/32 by the opening - 1; box and slide inside the carcass"],
  ["drawer.graduated", "R37", "Drawer faces graduated, the top 6-1/2 to 7-1/2"],
  ["drawer.handles", "R38", "Drawer handles centred on the face at mid-height, horizontal"],
  ["drawer.strap", "CG 3", "A 1-1/2 strap under every drawer box"],
  ["door.full_overlay", "R8", "Doors flush with the legs (full overlay)"],
  ["door.overlap", "R9", "Doors overlap their opening 1/4 on every side"],
  ["door.reveal", "R10", "Reveal 1-3/4 from the leg to the door edge"],
  ["door.max_width", "R58", "No single door wider than 30"],
  ["door.hinges", "R52", "Hinges: 2 a door (3 over 60), 2-1/2 from the ends"],
  ["door.hinge_stile", "R3", "Hinges only on a 2x1 stile"],
  ["door.catch", "R59", "A catch on every door"],
  ["door.mesh_no_handle", "R13", "No handle on a mesh door"],
  ["door.handle", "R38", "Handle on the latch tube at mid-height, vertical"],
  ["side.angle_frame", "R34", "Side panels: one angle frame, 1 in from the legs"],
  ["mesh.where", "R12", "No mesh on drawer faces or shelves"],
  ["mesh.diamonds", "4.3", "Mesh diamonds tall"],
  ["casters.locking", "R56", "Casters: locking on all four, on 1/4 mount plates"],
  ["lights.runs", "R63", "Lights: a strip in a channel on every run, a driver and a switch, a 1/2 hole for every grommet"]
]
```

- [ ] **Step 1: Write the failing test `packages/core/test/rules-gerarden.test.ts`**

Header comment: shop numbers pinned as literals here, never read from `constants.ts` or the set (HANDOFF 8.3); made once from `C` at 070426e. Import both files with `with { type: "json" }`. Literals:

- `PINNED: readonly (readonly [string, number, string, string])[]`: the 141 rows `[key, value, unit, rule]` in `C`'s order, the 17 document rules written as `""`. Generate the rows once with this command and paste its output as literals (it reads 070426e, never the new files):

```bash
cd /home/user/gerarden-cad/.claude/worktrees/rs2-loader && T=$(mktemp -d) && git show 070426e:packages/core/src/constants.ts > "$T/constants.ts" && node --input-type=module -e "
const { C } = await import(process.argv[1]);
const DOCS = new Set(['bars: enclosure', 'drawn', 'bars.md', 'hanging', 'dressers-and-nightstands.md', 'Client C v7 job note']);
console.log(Object.entries(C).map(([k, c]) => '  [' + [k, c.value, c.unit, DOCS.has(c.rule) ? '' : c.rule].map((x) => JSON.stringify(x)).join(', ') + '],').join('\n'));
" "$T/constants.ts"; rm -rf "$T"
```

- `MOVED: Readonly<Record<string, string>>`, the 17 keys and the document or job their `rule` named: `SIDE_MID_RAIL: "dressers-and-nightstands.md"`, `HANG_RAIL: "hanging"`, `WALL_SIDE_RAIL_UP`, `CROWN_H`, `CROWN_FASCIA_IN`, `CROWN_CAP_OVER`: `"drawn"`, `APPLIANCE_HOLD_W`, `APPLIANCE_HOLD_H`: `"bars.md"`, `ENCLOSURE_INSET`, `ENCLOSURE_HEADER`, `VENT_SLOT_W`, `VENT_SLOT_H`, `VENT_COL_GAP`, `VENT_ROWS`, `VENT_ROW_PITCH`, `VENT_EDGE`: `"bars: enclosure"`, `ON_FLOOR_GUSSET_Y: "Client C v7 job note"`.
- `RULES`: the 51 triples above.

Tests (names and assertions):

```ts
const flat = { ...gerarden.numbers, ...gerarden.machines.laser, ...gerarden.machines.saw } as Record<string, { value: number; unit: string; rule: string; status?: string }>;
const src = { ...sources.numbers, ...sources.machines.laser, ...sources.machines.saw } as Record<string, { source: string; date: string; dated: string; note?: string }>;

test("Gerarden's set holds the 141 numbers of the shop table at 070426e: value, unit and rule, key by key", () => {
  assert.equal(PINNED.length, 141);
  assert.deepEqual(Object.keys(flat).sort(), PINNED.map(([k]) => k).sort());
  for (const [k, value, unit, rule] of PINNED) assert.deepEqual([flat[k]!.value, flat[k]!.unit, flat[k]!.rule], [value, unit, rule], k);
});
test("the four machine numbers sit under machines.laser and machines.saw; the other 137 under numbers", () => {
  assert.deepEqual(Object.keys(gerarden.machines), ["laser", "saw"]);
  assert.deepEqual(Object.keys(gerarden.machines.laser), ["LASER_SHEET_W", "LASER_SHEET_L"]);
  assert.deepEqual(Object.keys(gerarden.machines.saw), ["SAW_KERF", "STICK_LENGTH"]);
  assert.equal(Object.keys(gerarden.numbers).length, 137);
});
test("the 17 rule fields that named a document or job moved into the source (D-17); 36 numbers now name no code", () => {
  for (const [k, doc] of Object.entries(MOVED)) { assert.equal(flat[k]!.rule, "", k); assert.ok(src[k]!.source.startsWith(`${doc}. `), k); }
  assert.equal(Object.values(flat).filter((e) => e.rule === "").length, 36);
});
test("status: estimate on the five wood weights, to-confirm on the caster height, none elsewhere", () => {
  const want: Record<string, string> = { PINE_DENSITY: "estimate", WALNUT_DENSITY: "estimate", RED_OAK_DENSITY: "estimate", WHITE_OAK_DENSITY: "estimate", MAPLE_DENSITY: "estimate", CASTER_H: "to-confirm" };
  assert.deepEqual(Object.fromEntries(Object.entries(flat).filter(([, e]) => e.status !== undefined).map(([k, e]) => [k, e.status])), want);
});
test("every number keeps its source and date from the shop table, dated sourced, the notes with them", () => {
  assert.deepEqual(Object.keys(src).sort(), Object.keys(flat).sort());
  for (const [k, s] of Object.entries(src)) { assert.ok(s.source.length > 10, k); assert.match(s.date, /^2026-1[12]-\d{2}$/, k); assert.equal(s.dated, "sourced", k); }
  assert.deepEqual(Object.keys(src).filter((k) => src[k]!.note !== undefined).sort(),
    ["CABLE_SLOT_R", "CASTER_H", "CORD_HOLE_UP", "MAPLE_DENSITY", "PINE_DENSITY", "RED_OAK_DENSITY", "WALNUT_DENSITY", "WHITE_OAK_DENSITY"]);
  assert.equal(sources.id, "gerarden");
});
test("the header: ivaldi-rules@1, gerarden, version 1 of 2026-12-13, Gerarden Fabrication", () => {
  assert.deepEqual([gerarden.format, gerarden.id, gerarden.version, gerarden.date, gerarden.name], ["ivaldi-rules@1", "gerarden", 1, "2026-12-13", "Gerarden Fabrication"]);
});
test("the rules: the 51 engine checks with today's codes and names, all on; R32 on two checks (D-1)", () => {
  assert.deepEqual(gerarden.rules.map((r) => [r.check, r.code, r.name]), RULES);
  assert.ok(gerarden.rules.every((r) => r.on === true));
  assert.deepEqual(gerarden.rules.filter((r) => r.code === "R32").map((r) => r.check), ["legs.floor", "carcass.toe"]);
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-gerarden.test.ts`
Expected: FAIL, cannot find `../src/rules/gerarden.json`.

- [ ] **Step 3: Write `tools/rules-gerarden-v1.ts`**

Run as `node tools/rules-gerarden-v1.ts`; no arguments. It:
1. Reads `packages/core/src/constants.ts` at commit `070426e` with `execFileSync("git", ["-C", ROOT, "show", "070426e:packages/core/src/constants.ts"])`, writes it to a fresh `fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rules-v1-"))`, imports it with `pathToFileURL`, and removes the folder. A missing commit stops with a plain message.
2. Writes the engine file: header `format "ivaldi-rules@1"`, `id "gerarden"`, `version 1`, `date "2026-12-13"`, `name "Gerarden Fabrication"`; `numbers` and `machines` as in Interfaces; each entry `value`, `unit`, `rule` (a rule that is one of the six document or job names, `bars: enclosure`, `drawn`, `bars.md`, `hanging`, `dressers-and-nightstands.md`, `Client C v7 job note`, becomes `""`), then `status` (`"estimate"` where the note starts with `estimate`, `"to-confirm"` on `CASTER_H`); then `rules` from the 51 triples, `on: true`.
3. Writes the sources file: `id`, then `numbers` and `machines` under the same keys, each `source` (for a moved key: `` `${oldRule}. ${oldSource}` ``), `date`, `dated: "sourced"`, then `note` where `C` has one.
4. Layout, so a re-run is byte for byte and each entry reads as one line: two-space indent; every entry on one line as `{ "value": 1, "unit": "in", "rule": "R31" }` (pairs joined `", "`, each pair `JSON.stringify(key) + ": " + JSON.stringify(value)`); `\n` line ends and a final `\n`.

Header comment: what it makes, from what, that it was run once for version 1 and is kept so anyone can see and re-run how v1 was made; after v1 the files are the record and a change to the set is an edit with Dave's dated decision, never a re-run.

- [ ] **Step 4: Run the script, then the test**

Run: `node tools/rules-gerarden-v1.ts && IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-gerarden.test.ts`
Expected: the two files written; 7 tests pass, 0 fail, 0 skipped.

- [ ] **Step 5: Prove the script is deterministic, and type-check**

Run: `S=$(mktemp -d) && cp packages/core/src/rules/gerarden.json packages/core/src/rules/gerarden.sources.json "$S"/ && node tools/rules-gerarden-v1.ts && cmp "$S/gerarden.json" packages/core/src/rules/gerarden.json && cmp "$S/gerarden.sources.json" packages/core/src/rules/gerarden.sources.json && echo same; rm -rf "$S"`
Expected: `same`. Then the four type checks (all clean).

- [ ] **Step 6: Commit**

```bash
git add tools/rules-gerarden-v1.ts packages/core/src/rules/gerarden.json packages/core/src/rules/gerarden.sources.json packages/core/test/rules-gerarden.test.ts
git commit -m "RS2: Gerarden's rule set files, made by script from the shop table at 070426e" -m "Why: the shop's numbers become a set the engine can load (docs/rule-sets.md section 7). Values, units, codes, sources and dates move unchanged; the 17 document or job names in rule fields move into the source (D-17). A literal test pins the 141 values." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

---

### Task 2: Readable RS3 baselines of the sample designs' checks and shop files

**Tier:** capable

Made now, before any engine code changes, from code that is `main`'s (D-23). RS3 steps must reproduce them byte for byte.

**Files:**
- Create: `tools/rs3-baselines.ts`
- Create: `tests/rs3-baselines.test.ts`
- Create (by running the tool): `tests/fixtures/rs3/**`
- Modify: `.gitattributes` (add the line `tests/fixtures/rs3/** -text`, beside `goldens/** -text`)

**Interfaces:**
- Consumes: `packages/core/src/rules/gerarden.json` `rules` (Task 1); `designs()` from `packages/server/src/server.ts`; `CLIENT_A` from `packages/core/test/client-a-cabinets.ts`; `CLIENT_B_BASE`, `CLIENT_B_UPPER`, `CLIENT_B_ISLAND` from `packages/core/test/client-b-kitchen.ts`; from core `buildDesign`, `cutList`, `intentOf`, `Refusal`, `SCHEMA`, `bar`, `cabinet`, `consoleCase`, `type Design`; from geom `runChecks`, `type Check`; from shop `laserPack`, `sawList`, `sawListCSV`, `orderLists`, `orderCSV`, `cutListCSV`.
- Produces (in `tools/rs3-baselines.ts`):
  - `export const BASELINE_DIR: string` (absolute `tests/fixtures/rs3`)
  - `export interface Sample { readonly label: string; readonly slug: string; readonly design: Design }`
  - `export function samples(): Sample[]`
  - `export function checkIdOf(c: Check, template: string): string`
  - `export function baselineFiles(): Map<string, string>` (path relative to `BASELINE_DIR`, `/` separated, to file text)

**The samples** (22, in this order). First every entry of `designs()` whose `saved` is undefined (14 today: the two picket golden designs, platform king and queen, Client D's console, the conference table, Client E's vanity wall, Client C's bar, nightstand, low dresser, tall dresser, coffee, end and sofa tables), labelled by its `name`. Then eight built as `{ schema: SCHEMA, customer: "Baseline", job: label, item: label, version: "v1", qty: 1, template, params: structuredClone(params), overrides: [] }`:

| label | template | params |
|---|---|---|
| Client A base | `cabinet.ID` | `CLIENT_A.base` |
| Client A hutch | `cabinet.ID` | `CLIENT_A.hutch` |
| Client A hutch lit | `cabinet.ID` | `{ ...CLIENT_A.hutch, lights: { driver: { x: 84, y: 18, z: 2.5 }, switch: { x: 86, y: 6, z: 46 } } }` (as `golden-client-a-hutch.test.ts:63`) |
| Client A tower | `cabinet.ID` | `CLIENT_A.tower` |
| Client A display | `cabinet.ID` | `CLIENT_A.display` |
| Client B base | `bar.ID` | `CLIENT_B_BASE` |
| Client B upper | `consoleCase.ID` | `CLIENT_B_UPPER` |
| Client B island | `consoleCase.ID` | `CLIENT_B_ISLAND` |

`slug` = label lower-cased, each run of characters outside `a-z0-9` replaced by `-`, leading and trailing `-` removed.

**The check-id rule** (`checkIdOf`; the engine has no check ids until RS3 step 2, which replaces this with its own `check` field and must reproduce `checks.txt` byte for byte):
1. The `gerarden.json` rules whose `code === c.rule` and `name === c.name`: if one, its `check`.
2. If two, they are `top.<x>` and `legtable.<x>`: `legtable.<x>` when `template` starts with `table.leg@`, else `top.<x>`.
3. If none, and `c.rule === "R43"` and `c.name === "Panel = angle OD - 5/8"`: `panel.fit` (its N/A name, `checks.ts:253`).
4. Otherwise throw an `Error` whose message holds `` `${c.rule} "${c.name}"` `` and the template.

**The files, per sample** (under `<slug>/`), with `pieces = [{ design: b.design, parts: b.parts }]` after `b = buildDesign(sample.design)`:
- `checks.txt`: first line `` `${label} (${template})` ``; then for each check of `runChecks(b.parts, intentOf(b.design))`, in the engine's order, the line `` `${id} | ${c.rule} | ${c.state} | ${c.name}` ``, the line `` `  measured: ${c.measured}` ``, the line `` `  expected: ${c.expected}` ``, and, only when `c.parts` is non-empty, `` `  parts: ${c.parts.join("; ")}` ``. Lines joined by `\n`, a final `\n`.
- `cut-list.csv`: `cutListCSV(cutList(b.parts))`.
- `saw-list.csv`: `sawListCSV(sawList(pieces))`.
- `orders-steel.csv`, `orders-bought.csv`, `orders-electrical.csv`: `orderCSV` of `orderLists(pieces).kyleTone`, `.brandon`, `.electrician` (named by role, so RS3 step 6's role keys do not rename them).
- `laser/<f.name>` with `f.text` for each file of `laserPack(pieces)`, and `laser/ProNest_Part_List.csv` with its `csv`. If `laserPack` throws a `Refusal`: only `laser/REFUSED.txt`, the message and `\n`.
- If `buildDesign` throws a `Refusal`: only `checks.txt`, `` `REFUSED: ${message}\n` ``.

Plus `README.md` at the top: what the folder is (docs/rule-sets.md section 7, D-23), what each file is, the rule "remade only from `main`, at the start of a step, in a commit of its own that says why; never to make a step pass", and how: `node tools/rs3-baselines.ts --write`.

`node tools/rs3-baselines.ts --write` removes `BASELINE_DIR`, writes every file of `baselineFiles()` and prints the count; without `--write` it prints the usage and exits 2.

- [ ] **Step 1: Write the failing test `tests/rs3-baselines.test.ts`**

`baselineFiles()` once, in `before`. Tests:

```ts
const ROOT = path.resolve(import.meta.dirname, "..");
let files: Map<string, string>;
before(() => { files = baselineFiles(); });
const ck = (rule: string, name: string): Check => ({ rule, name, state: "PASS", measured: "", expected: "" });
test("the check-id rule: a leg table's R31 and R17 are its own, a case's are the top's; R43's N/A name is panel.fit; an unknown check is refused by name", () => {
  assert.equal(checkIdOf(ck("R31", "Top overhang 1 each side"), "table.leg@1"), "legtable.overhang");
  assert.equal(checkIdOf(ck("R31", "Top overhang 1 each side"), "case.console@1"), "top.overhang");
  assert.equal(checkIdOf(ck("R17", "Top gussets"), "table.leg@1"), "legtable.gussets");
  assert.equal(checkIdOf(ck("R43", "Panel = angle OD - 5/8"), "bed.picket@1"), "panel.fit");
  assert.equal(checkIdOf(ck("R32", "Toe 2: bottom face-frame rail 2 off the floor"), "case.console@1"), "carcass.toe");
  assert.throws(() => checkIdOf(ck("R99", "Made up"), "case.console@1"), /R99 "Made up"/);
});
test("22 sample designs with their own folders; each check id once per design; 49 of the engine's 51 checks between them (the wall panel's two have no design template)", () => {
  const s = samples();
  assert.equal(s.length, 22);
  assert.equal(new Set(s.map((x) => x.slug)).size, 22);
  const seen = new Set<string>();
  for (const x of s) {
    const ids = files.get(`${x.slug}/checks.txt`)!.split("\n").map((l) => /^(\S+) \| /.exec(l)?.[1]).filter((id): id is string => !!id);
    assert.equal(new Set(ids).size, ids.length, x.label);
    ids.forEach((id) => seen.add(id));
  }
  assert.equal(seen.size, 49);
  assert.ok(!seen.has("wall.angle_frame") && !seen.has("wall.keyholes"));
});
// The next two compare each made file with the one on disk: assert.equal(fs.readFileSync(path.join(BASELINE_DIR, rel), "utf8"), text, rel).
test("every sample design's checks are as the RS3 baseline, byte for byte", ...);   // every <slug>/checks.txt
test("every sample design's shop files (laser DXFs, ProNest CSV, cut list, saw list, order lists) are as the RS3 baseline, byte for byte", ...);   // every other file but README.md
test("the baseline folder holds exactly the files the samples make, and git keeps their bytes", () => {
  // the sorted relative paths of every file under BASELINE_DIR deepEqual the sorted keys of files; README.md compared byte for byte
  assert.match(fs.readFileSync(path.join(ROOT, ".gitattributes"), "utf8"), /^tests\/fixtures\/rs3\/\*\* -text$/m);
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 tests/rs3-baselines.test.ts`
Expected: FAIL, cannot find `../tools/rs3-baselines.ts`.

- [ ] **Step 3: Write `tools/rs3-baselines.ts`** to the Interfaces and rules above; add the `.gitattributes` line.

- [ ] **Step 4: Write the baselines and run the test**

Run: `node tools/rs3-baselines.ts --write && IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 tests/rs3-baselines.test.ts`
Expected: about 250 KB written; 5 tests pass, 0 fail, 0 skipped. Every sample's `checks.txt` shows 0 FAIL and 0 SKIP today; if one does not, stop and report it (a baseline records the engine as it is, it does not hide a fault).

- [ ] **Step 5: Run it twice more and type-check**

Run the test file once more (the output must not depend on the run), then the four type checks (clean).

- [ ] **Step 6: Commit**

```bash
git add .gitattributes tools/rs3-baselines.ts tests/rs3-baselines.test.ts tests/fixtures/rs3
git commit -m "RS2: readable RS3 baselines of the sample designs' checks and shop files" -m "Why: every RS3 step must reproduce today's check codes, ids, names and texts and the shop files byte for byte (docs/rule-sets.md section 7, D-23). Made before any engine code changes. Check ids come from the set's rules list until RS3 step 2 gives the engine its own." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

---

### Task 3: The engine's schema and `loadRuleSet`

**Tier:** capable

**Files:**
- Create: `packages/core/src/refusal.ts`; Modify: `packages/core/src/design.ts` (import `Refusal` from `./refusal.ts` and re-export it, `export { Refusal } from "./refusal.ts"`, so every importer of `Refusal` is unchanged)
- Create: `packages/core/src/rules/schema.ts`, `packages/core/src/rules/load.ts`
- Modify: `packages/core/src/index.ts` (add `export * from "./rules/schema.ts";` and `export * from "./rules/load.ts";`)
- Test: `packages/core/test/rules-load.test.ts`

Why `refusal.ts`: `design.ts` imports `drawn.ts`, which imports `constants.ts`; once `constants.ts` loads the set (Task 5), a loader importing `design.ts` would close an import cycle. `load.ts` imports only `../refusal.ts` and `./schema.ts`.

**Interfaces:**
- Consumes: `gerarden.json` and `gerarden.sources.json` (Task 1) as the valid set in the tests.
- Produces, `packages/core/src/rules/schema.ts`:

```ts
export const RULE_FORMAT = "ivaldi-rules@1";
export const RULE_UNITS = ["in", "deg", "each", "lb/in3", "lb/sq ft", "lb/ft"] as const;
export type RuleUnit = (typeof RULE_UNITS)[number];
export const RULE_STATUSES = ["estimate", "stand-in", "to-confirm", "waiting"] as const;
export type RuleStatus = (typeof RULE_STATUSES)[number];
export const PLACE_FORMATS = ["frac", "in", "n3", "dec", "ft", "deg", "n"] as const;
export type RuleKind = "size" | "limit" | "count" | "density" | "step" | "angle";
export interface KeySpec { readonly section: "numbers" | "laser" | "saw"; readonly unit: RuleUnit; readonly kind: RuleKind; readonly required: boolean }
export const NUMBER_SCHEMA: Readonly<Record<string, KeySpec>>;   // the 141 keys
export const CHECK_IDS: readonly string[];                        // the 51 ids of Task 1's rules, in that order
export const ALWAYS_RUN: Readonly<Record<string, { readonly code: string; readonly name: string }>>;  // base.z0, parts.overlap, parts.float, parts.finish, stock.length, each with Task 1's code and name
export const MONEY: RegExp;   // /\$|\bcost|\bmargin|\bprice|\brates?\b|\bmarkup|\bprofit|\blabou?r|\bhours?\b/i
```

`NUMBER_SCHEMA` entries: `section` as in `gerarden.json` (`laser`: LASER_SHEET_W, LASER_SHEET_L; `saw`: SAW_KERF, STICK_LENGTH; all others `numbers`); `unit` the key's unit in Task 1's `PINNED`; `required: true` for all 141 (each is read through `C` and `v()`); `kind`: `count` for unit `each` (3), `density` for `lb/in3` and `lb/sq ft` (7), `step` for SWING_STEP and TRAVEL_STEP, `angle` for DOOR_SWING, `limit` for LASER_SHEET_W, LASER_SHEET_L, DOOR_MAX_W, DRAWER_TOP_MIN, DRAWER_TOP_MAX, `size` for the other 123. Ranges follow the unit: `in` above 0 and at most 1000 (the drawing limit); `deg` above 0 and under 180; `each` a whole number 1 or more; `lb/in3`, `lb/sq ft`, `lb/ft` above 0.

- Produces, `packages/core/src/rules/load.ts`:

```ts
export interface NumberEntry { readonly value: number; readonly unit: RuleUnit; readonly rule: string; readonly status?: RuleStatus }
export interface RuleEntry { readonly check: string; readonly code: string; readonly name: string; readonly on: boolean }
export interface SourceEntry { readonly source: string; readonly date: string; readonly dated: "sourced" | "entered"; readonly note?: string }
export interface RuleSet {
  readonly format: typeof RULE_FORMAT; readonly id: string; readonly version: number; readonly date: string; readonly name: string;
  keys(): readonly string[];                  // every number and machine key, in file order (numbers, laser, saw)
  entry(key: string): NumberEntry;            // Refusal on a key the set lacks
  num(key: string): number;                   // entry(key).value
  machine(kind: "laser" | "saw"): Readonly<Record<string, NumberEntry>>;
  rule(check: string): RuleEntry | undefined; // Refusal on an id not in CHECK_IDS; an always-run check the set leaves out: { check, ...ALWAYS_RUN[check], on: true }
  on(check: string): boolean;                 // rule(check)?.on ?? false
}
export function loadRuleSet(json: unknown, sources?: unknown): RuleSet;
```

No file access, safe in a browser. The result and everything it returns is frozen and shares nothing with `json` (later changes to `json` do not reach it). Lookups use `Object.hasOwn`, never `in` or a bare index, so `constructor` and `toString` are unknown keys.

**Order of the checks**, so the right message wins: (1) not an object; (2) an em dash (code point 0x2014) in any key or string at any depth of the engine file, then of the sources; (3) money: `MONEY` against every key and string value of the engine file, with `_` and `.` read as spaces (the sources are not scanned: they stay on the server and may quote invoices); (4) structure: format, sections, id, version, date, name, numbers, machines, missing required keys, rules; (5) the sources.

**Messages.** Every refusal is a `Refusal` whose message starts `Rule set <id>: ` (or `Rule set: ` while the id is missing or bad), names the entry, and says what is wrong in the words of the table in Step 1. `entry()` and `num()` on a key the set lacks: `Rule set <id>: there is no number called <key>.`; `rule()` and `on()` on an id outside `CHECK_IDS`: `Rule set <id>: "<id>" is not a check the engine has.`

- [ ] **Step 1: Write the failing tests `packages/core/test/rules-load.test.ts`**

```ts
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import sources from "../src/rules/gerarden.sources.json" with { type: "json" };
const EM = String.fromCharCode(0x2014);
type J = Record<string, any>;
const set = (): J => structuredClone(gerarden), src = (): J => structuredClone(sources);
const refused = (fn: () => unknown, where: string, words: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof Refusal && e.message.includes(where) && words.test(e.message), `${where} ${words}`);
const bad = (change: (s: J) => void, where: string, words: RegExp) => { const s = set(); change(s); refused(() => loadRuleSet(s, src()), where, words); };
const badSrc = (change: (s: J) => void, where: string, words: RegExp) => { const s = src(); change(s); refused(() => loadRuleSet(set(), s), where, words); };

test("Gerarden's set loads, with R32 on two checks (legs.floor and carcass.toe)", () => {
  const g = loadRuleSet(gerarden, sources);
  assert.deepEqual([g.id, g.version, g.date, g.name, g.keys().length], ["gerarden", 1, "2026-12-13", "Gerarden Fabrication", 141]);
  assert.deepEqual(g.rule("legs.floor"), { check: "legs.floor", code: "R32", name: "Legs to the floor", on: true });
  assert.equal(g.rule("carcass.toe")!.code, "R32");
  assert.deepEqual([g.num("TOE"), g.num("SAW_KERF"), g.machine("saw").STICK_LENGTH!.value, g.entry("CASTER_H").status], [2, 0.125, 288, "to-confirm"]);
  assert.equal(loadRuleSet(gerarden).num("TOE"), 2);   // the browser loads it with no sources
});
test("num() refuses a number the set does not have, by name, including names every object has", () => {
  const g = loadRuleSet(gerarden);
  for (const k of ["TOEE", "constructor", "toString", "__proto__"]) refused(() => g.num(k), k, /there is no number called/);
  refused(() => g.entry("TOEE"), "TOEE", /there is no number called/);
  refused(() => g.rule("nope"), "nope", /is not a check the engine has/);
});
```

Then one `test` per group below, each case a `bad(...)` or `badSrc(...)` call with exactly this change, entry and words (`s` is a clone of the engine file or of the sources):

| Test (group) | Change | Entry named | Words (regex) |
|---|---|---|---|
| "not a set, or an unknown format" | `loadRuleSet("text")` and `loadRuleSet(null)` | `Rule set` | `/parsed JSON object/` |
| | `s.format = "ivaldi-rules@2"` | `format` | `/Ivaldi CAD reads ivaldi-rules@1/` |
| "a section this version does not read yet" | `s.extends = "gerarden@1"`; `s.tables = {}`; `s.stock = []` | `"extends"`, `"tables"`, `"stock"` | `/does not read/` |
| | `s.machines.brake = {}` | `machines.brake` | `/does not read/` |
| "header: id, version, date, name" | `s.id = "Gerarden"` | `id` | `/lower case letters, digits and hyphens/` |
| | `s.version = 1.5`; `"1"`; `0` | `version` | `/whole number 1 or more/` |
| | `delete s.date`; `"2026-13-01"`; `"2026-02-30"`; `"12/13/2026"` | `date` | `/a real day written YYYY-MM-DD/` |
| | `s.name = ""` | `name` | `/say whose rules these are/` |
| "unknown keys, misplaced machine keys, unknown fields" | `s.numbers.TOEE = { value: 2, unit: "in", rule: "" }`; `s.numbers.constructor = {...same}` | `numbers.TOEE`, `numbers.constructor` | `/not a number the engine reads/` |
| | move `SAW_KERF` from `machines.saw` to `numbers` | `numbers.SAW_KERF` | `/belongs under machines\.saw/` |
| | move `TOE` into `machines.saw` | `machines.saw.TOE` | `/belongs under numbers/` |
| | `s.numbers.TOE.expected = "2"` | `numbers.TOE` | `/field "expected" the engine does not read/` |
| "a missing number the engine reads" | `delete s.numbers.TOE`; `delete s.machines.saw.STICK_LENGTH` | `numbers.TOE`, `machines.saw.STICK_LENGTH` | `/is missing; the engine reads it/` |
| "units" | `s.numbers.TOE.unit = "mm"` | `numbers.TOE` | `/unit "mm", which the engine does not know/` |
| | `s.machines.saw.STICK_LENGTH.unit = "deg"` | `machines.saw.STICK_LENGTH` | `/is in deg; the engine reads it in in/` |
| "values out of range or not numbers" | `TOE` 0, 1001, `"2"`, `null`, deleted `value` | `numbers.TOE` | 0 and 1001: `/above 0 and at most 1000/`; the others `/must be a number/` |
| | `DOOR_SWING` 180 | `numbers.DOOR_SWING` | `/above 0 and under 180/` |
| | `GUSSET_PER_RAIL` 2.5 and 0 | `numbers.GUSSET_PER_RAIL` | `/a whole number 1 or more/` |
| | `STEEL_DENSITY` 0 | `numbers.STEEL_DENSITY` | `/above 0/` |
| | (loads) `TOE` 1000 and `DOOR_SWING` 179.9 | | `loadRuleSet` returns, `num` gives the value |
| "status" | `s.numbers.TOE.status = "maybe"` | `numbers.TOE` | `/estimate, stand-in, to-confirm or waiting/` |
| | `s.numbers.TOE.status = "waiting"` | `numbers.TOE` | `/the engine reads it, so it needs a value/` |
| | `s.numbers.TOE.rule = 3` | `numbers.TOE` | `/rule code or ""/` |
| "money in a key, a unit, a name or a code; not inside a word" | `s.numbers.STEEL_PRICE = { value: 1, unit: "in", rule: "" }` | `STEEL_PRICE` | `/reads as money/` |
| | `s.numbers.TOE.unit = "$/in"` | `numbers.TOE` | `/reads as money/` |
| | `carcass.toe` name `"Labour 2 hours"`; `s.name = "Gerarden rates"` | `carcass.toe`, `name` | `/reads as money/` |
| | (loads) `carcass.toe` name `"Separate the accurate parts"` | | `loadRuleSet` returns |
| "an em dash anywhere, found by its code point" | `carcass.toe` name with `EM`; `s.numbers["TOE" + EM] = s.numbers.TOE`; sources `numbers.TOE.source` and `numbers.CASTER_H.note` with `EM` | the entry | `/em dash/` |
| "rules: unknown check, duplicate, fields, always-run off" | an entry `check: "legs.flor"` | `legs.flor` | `/is not a check the engine has/` |
| | a second `carcass.toe` entry | `carcass.toe` | `/is listed twice/` |
| | `on: "yes"`; `code: ""`; `name: ""`; an extra field `expected` | `carcass.toe` | `/on \(true\) or off \(false\)/`, `/needs its code/`, `/needs its name/`, `/field "expected"/` |
| | `base.z0` `on: false` | `base.z0` | `/runs on every set; it cannot be switched off/` |
| | `s.rules = {}` | `rules` | `/must be a list/` |
| "name places" | `carcass.toe` name `"Toe {TOE}"` | `{TOE}` | `/no format/` |
| | `"Toe {TOE:mm}"` | `{TOE:mm}` | `/format the engine does not know/` |
| | `"Toe {TOES:frac}"` | `{TOES:frac}` | `/a number the set does not have/` |
| | `"Toe {TOE:frac"` | `carcass.toe` | `/brace that is not a place/` |
| | (loads) `"Toe {TOE:frac}: bottom face-frame rail {TOE:frac} off the floor"` | | `loadRuleSet` returns |
| "the sources: keys, source, date, dated, id" | `delete numbers.TOE`; `numbers.FOO = {...}`; `delete machines.saw.SAW_KERF` | `numbers.TOE`, `numbers.FOO`, `machines.saw.SAW_KERF` | `/no entry for/`, `/which the set does not have/`, `/no entry for/` |
| | `numbers.TOE.source = "HANDOFF 4."` (10 characters) | `numbers.TOE` | `/more than 10 characters/` |
| | `numbers.TOE.date = "2026-02-30"` | `numbers.TOE` | `/a real day written YYYY-MM-DD/` |
| | `numbers.TOE.dated = "guessed"` | `numbers.TOE` | `/sourced or entered/` |
| | `numbers.TOE.by = "Dave"`; `id = "acme"` | `numbers.TOE`, `acme` | `/field "by"/`, `/are for "acme"/` |
| | (loads) `numbers.TOE.source = "HANDOFF 4.3"` (11 characters) | | `loadRuleSet` returns |

And:

```ts
test("a house check a set leaves out is off; an always-run check left out keeps the engine's code and name", () => {
  const s = set(); s.rules = s.rules.filter((r: J) => r.check !== "sheet.off_floor" && r.check !== "base.z0");
  const g = loadRuleSet(s);
  assert.equal(g.on("sheet.off_floor"), false); assert.equal(g.rule("sheet.off_floor"), undefined);
  assert.deepEqual(g.rule("base.z0"), { check: "base.z0", code: "R83", name: "Z up, base at Z = 0", on: true });
});
test("the loaded set is frozen and does not follow later changes to what it was read from", () => {
  const s = set(), g = loadRuleSet(s);
  s.numbers.TOE.value = 9;
  assert.equal(g.num("TOE"), 2);
  assert.ok(Object.isFrozen(g) && Object.isFrozen(g.entry("TOE")) && Object.isFrozen(g.machine("saw")));
  assert.throws(() => { (g.entry("TOE") as { value: number }).value = 9; }, TypeError);
});
test("the engine's schema: 141 numbers, all required; 123 sizes, 5 limits, 3 counts, 7 densities, 2 steps, 1 angle; 51 checks, 5 always run", () => {
  // counts of NUMBER_SCHEMA by kind; every required; CHECK_IDS.length 51 and deepEqual gerarden.rules' checks; Object.keys(ALWAYS_RUN).sort() deepEqual ["base.z0", "parts.finish", "parts.float", "parts.overlap", "stock.length"]
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-load.test.ts`
Expected: FAIL, `loadRuleSet` is not exported from `../src/index.ts`.

- [ ] **Step 3: Move `Refusal` to `packages/core/src/refusal.ts`** (`export class Refusal extends Error { override name = "Refusal"; }`), `design.ts` importing and re-exporting it.

- [ ] **Step 4: Write `schema.ts` and `load.ts`** to the Interfaces, the order of checks and the message words above. A day is `/^\d{4}-\d{2}-\d{2}$/` that survives a `Date.UTC` round trip. A place is a `{...}` pair whose inside is `KEY:format`; any `{` or `}` left over is a stray brace. Export both from core's index.

- [ ] **Step 5: Run the tests**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-load.test.ts packages/core/test/drawn.test.ts`
Expected: all pass, 0 fail, 0 skipped (`drawn.test.ts` proves `Refusal` still works through `design.ts`).

- [ ] **Step 6: Type-check** (the four configs, clean).

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/refusal.ts packages/core/src/design.ts packages/core/src/rules/schema.ts packages/core/src/rules/load.ts packages/core/src/index.ts packages/core/test/rules-load.test.ts
git commit -m "RS2: loadRuleSet checks a shop's rule set against the engine's schema" -m "Why: a set is read at run time, so the engine declares each number it reads (unit, kind, range, required) and refuses, in plain words naming the entry, an unknown key, a wrong unit, a value out of range, money, an em dash, an unknown or duplicate check, a bad name place and sources that do not match (docs/rule-sets.md sections 5, 8, 12). Refusal moves to its own module so the loader imports no design code." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

---

### Task 4: `GERARDEN` the default set, and `PROVENANCE` for Node only

**Tier:** standard

**Files:**
- Create: `packages/core/src/rules/gerarden.ts`, `packages/core/src/rules/provenance.ts`
- Modify: `packages/core/src/index.ts` (add `export * from "./rules/gerarden.ts";`; never `provenance.ts`)
- Modify: `packages/core/test/stock.test.ts:26-31`, `packages/core/test/woods.test.ts:38-40` and `:48-51` (read `PROVENANCE` instead of `C`; assertions unchanged)
- Test: `packages/core/test/rules-gerarden.test.ts` (add tests)

**Interfaces:**
- Consumes: `loadRuleSet`, `RuleSet`, `SourceEntry` (Task 3); the two JSON files (Task 1).
- Produces:

```ts
// packages/core/src/rules/gerarden.ts
export type GerardenKey = keyof typeof json.numbers | keyof typeof json.machines.laser | keyof typeof json.machines.saw;   // json: gerarden.json
export const GERARDEN: RuleSet;            // loadRuleSet(json): Gerarden's set, the default

// packages/core/src/rules/provenance.ts (Node only; core's index does not export it)
export const PROVENANCE: { readonly [K in GerardenKey]: SourceEntry };   // numbers, laser and saw flattened, frozen
```

`provenance.ts` runs `loadRuleSet(gerarden, sources)` when it loads, so a sources file that does not match the set stops every Node caller at once.

- [ ] **Step 1: Write the failing tests** (add to `rules-gerarden.test.ts`)

```ts
test("Gerarden's loaded set reads every pinned number, key by key", () => {
  assert.deepEqual([...GERARDEN.keys()].sort(), PINNED.map(([k]) => k).sort());
  for (const [k, value, unit, rule] of PINNED) assert.deepEqual([GERARDEN.num(k), GERARDEN.entry(k).unit, GERARDEN.entry(k).rule], [value, unit, rule], k);
  assert.deepEqual([GERARDEN.rule("legs.floor")!.code, GERARDEN.rule("carcass.toe")!.code], ["R32", "R32"]);
});
test("PROVENANCE gives each of the 141 numbers its source and date, the moved document names and the notes with them", () => {
  assert.deepEqual(Object.keys(PROVENANCE).sort(), PINNED.map(([k]) => k).sort());
  assert.ok(PROVENANCE.ON_FLOOR_GUSSET_Y.source.startsWith("Client C v7 job note. Over an appliance on the room floor"));
  assert.ok(PROVENANCE.CASTER_H.note!.startsWith("the WEIBIDA's own mounted height"));
  assert.ok(Object.isFrozen(PROVENANCE) && Object.isFrozen(PROVENANCE.TOE));
});
test("every shipped set loads with its own sources file, and is named by its id", () => {
  // for each f in packages/core/src/rules ending .json but not .sources.json: JSON.parse it and <id>.sources.json; loadRuleSet(set, sources) returns; set.id === basename without .json
});
test("core's index does not export the provenance, so no app bundle can hold it", async () => {
  const core = await import("../src/index.ts");
  assert.equal("PROVENANCE" in core, false);
  assert.equal("GERARDEN" in core, true);
});
```

In `stock.test.ts` the test "every constant says where it came from and when" loops `Object.entries(PROVENANCE)` instead of `Object.entries(C)`; in `woods.test.ts` `C[k].source` and `C.WALNUT_DENSITY.source` / `.date` become `PROVENANCE[k].source` and `PROVENANCE.WALNUT_DENSITY.source` / `.date` (`C[k].unit` on line 37 stays on `C`). Import: `import { PROVENANCE } from "../src/rules/provenance.ts";`.

- [ ] **Step 2: Run them to make sure they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-gerarden.test.ts packages/core/test/stock.test.ts packages/core/test/woods.test.ts`
Expected: FAIL, cannot find `../src/rules/provenance.ts`; `GERARDEN` not exported.

- [ ] **Step 3: Write `gerarden.ts` and `provenance.ts`** to the Interfaces; export `gerarden.ts` from the index. Header comments: `gerarden.ts`, Gerarden's set is the default every build reads until RS3 threads a set through; `provenance.ts`, Node only, never exported from the index, the bundle test in `server.test.ts` (Task 5) proves no source reaches the app.

- [ ] **Step 4: Run the tests**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-gerarden.test.ts packages/core/test/stock.test.ts packages/core/test/woods.test.ts packages/core/test/rules-load.test.ts`
Expected: all pass, 0 fail, 0 skipped.

- [ ] **Step 5: Type-check** (the four configs, clean).

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/rules/gerarden.ts packages/core/src/rules/provenance.ts packages/core/src/index.ts packages/core/test/rules-gerarden.test.ts packages/core/test/stock.test.ts packages/core/test/woods.test.ts
git commit -m "RS2: GERARDEN is the default set; sources and dates read from provenance.ts" -m "Why: the engine reads Gerarden's set through the loader, and the sources (which name customers, F-8) move to a Node-only module the app cannot import. The three test reads of a constant's source and date read it there, their assertions unchanged (docs/rule-sets.md section 7)." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```

---

### Task 5: `C` derived from Gerarden's set; the sources leave the app bundle

**Tier:** capable

**Files:**
- Modify: `packages/core/src/constants.ts` (whole file)
- Modify: `packages/server/test/server.test.ts` (add one test beside "the browser bundle holds only the app, core, geom, three and preact")
- Test: `packages/core/test/rules-gerarden.test.ts` (add one test)

**Interfaces:**
- Consumes: `GERARDEN`, `GerardenKey` (Task 4).
- Produces (the same exports as today, so no importer changes):

```ts
export interface Constant { readonly value: number; readonly unit: string; readonly rule: string }
export const C: { readonly [K in GerardenKey]: Constant };   // from GERARDEN.keys() and GERARDEN.entry(k): value, unit, rule only; every entry and C frozen
export const v: (k: GerardenKey) => number;                   // C[k].value
export const SLIDE_BLANKS: Readonly<Record<number, number>>;  // unchanged line
```

`constants.ts` loses its 141 written entries and the `c()` helper. Its header says the numbers now come from Gerarden's rule set (`rules/gerarden.json`), and where each came from and when is in `gerarden.sources.json`, read by Node code through `rules/provenance.ts`.

- [ ] **Step 1: Write the failing tests**

In `rules-gerarden.test.ts`:

```ts
test("C and v() give every pinned number, and C carries value, unit and rule only, frozen", () => {
  assert.equal(Object.keys(C).length, 141);
  for (const [k, value, unit, rule] of PINNED) { assert.deepEqual(C[k as keyof typeof C], { value, unit, rule }, k); assert.equal(v(k as keyof typeof C), value, k); }
  assert.ok(Object.isFrozen(C) && Object.isFrozen(C.TOE));
});
```

In `server.test.ts` (after `before` has built the app):

```ts
test("no source or note of Gerarden's set reaches the browser bundle (RS2; F-8)", () => {
  const norm = (f: string) => f.split(String.fromCharCode(92)).join("/");
  for (const f of ["packages/core/src/rules/gerarden.sources.json", "packages/core/src/rules/provenance.ts"]) assert.ok(!inputs.map(norm).includes(f), f);
  const dist = path.resolve(import.meta.dirname, "../../app/dist");
  const text = ["app.js", "worker.js"].map((f) => fs.readFileSync(path.join(dist, f), "utf8")).join("\n");
  // every source, and every note over 10 characters, of numbers, machines.laser and machines.saw in gerarden.sources.json
  const found = strings.filter((s) => text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1)));
  assert.deepEqual(found, []);
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-gerarden.test.ts packages/server/test/server.test.ts`
Expected: FAIL. `C.TOE` holds `source` and `date`, and `C.ON_FLOOR_GUSSET_Y.rule` is `"Client C v7 job note"`; the bundle holds the shop table's sources.

- [ ] **Step 3: Rewrite `constants.ts`** to the Interfaces.

- [ ] **Step 4: Run the tests that prove nothing changed**

Run, one file at a time or together at concurrency 1:
`IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/core/test/rules-gerarden.test.ts packages/core/test/rules-load.test.ts packages/core/test/stock.test.ts packages/core/test/woods.test.ts packages/core/test/case-goods.test.ts packages/core/test/case-interior.test.ts tests/rs3-baselines.test.ts`
then `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 packages/server/test/server.test.ts`
then `IVALDI_BACKUP=off node --test --test-reporter=spec --test-concurrency=1 tests/speed-limits.test.ts`
Expected: all pass, 0 fail, 0 skipped. `tests/rs3-baselines.test.ts` passing is the proof that every check text and shop file of the 22 sample designs is unchanged; a difference there is a fault to report, never a baseline to remake. The goldens are proven by the controller's full run.

- [ ] **Step 5: Type-check** (the four configs, clean: `keyof typeof C` in `case-goods.test.ts` and `case-interior.test.ts` must still be the 141-key union).

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/constants.ts packages/core/test/rules-gerarden.test.ts packages/server/test/server.test.ts
git commit -m "RS2: the shop table is read from Gerarden's rule set; its sources leave the app bundle" -m "Why: Gerarden's set is now the record of the shop's numbers (WORKLIST RS2: the default, every golden unchanged). C keeps its exports and every v() its value, but carries value, unit and rule only, so the sources, which name customers, no longer reach the browser (docs/rule-sets.md sections 5, 7, 8; F-8). The RS3 baselines prove no check text or shop file changed." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XWN4JETDPaZ3DCLWx1hMD6"
```
