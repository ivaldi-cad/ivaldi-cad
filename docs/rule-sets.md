# Rule sets (RS2 design)

13 Dec 2026, revised the same day after a review (findings D-1 to D-26, each checked against the code at 070426e; section 14). How a shop's rules load as a set, so Ivaldi CAD checks a design against Gerarden's rules by default and against another shop's when that shop loads its own (Dave, 12 Dec 2026, DECISIONS "Shop rules load as a set": "The rules for the shop should get loaded like a set of pass fail rules... a different shop... or a dev... could load their own rules into it. Right now making everything work for the Gerarden Fabrication stuff is top priority, and we can test other rule sets for fake test user shops later."). This is the design only: no engine code changes in this step. What it moves is mapped in `docs/rules-map.md` (RS1).

## For Dave

**What a rule set is.** One file per shop holding what is the shop's own: its numbers and limits (laser sheet, stick length, kerf, toe, overhang), its stock and which stock each part is made of (floors 16 ga, gussets 11 ga), its words (finish names, who orders what, names a customer never reads), and which house rules are on, each a pass or fail with its reason in plain words. The program reads Gerarden's file unless told otherwise.

**Where the line is.** How a piece is built (which parts it has and how they join) stays in the program, as Gerarden's templates. A shop that builds a different way gets its own template, made and checked in the program, not just a file. Your question 1.

```
  design file  -->  Ivaldi CAD (geometry, checks, templates)  -->  parts, checks, drawings, laser and saw files
                        ^
                    rule set: numbers, limits, stock, member stock, words, rules on or off
                    Gerarden Fabrication (default) | Test Shop (made up, tests only)
```

**What changes for Gerarden: nothing you would see.** Every golden passes unchanged, and every drawing, cut list and laser file comes out the same. Prices never go in a set: they stay on the server, as now.

**How it gets done.** Gerarden first, as you said. RS2 builds a small first version: the loader and Gerarden's file, holding today's 141 shop-table numbers. RS3 then moves the rest over in small steps, every golden green after each one. Picking a set per computer, a Rules view in the app and keeping old versions wait until a second real shop or the web service needs them.

**Found while mapping, for Kyle.** The saw list plans 1x1 tube and 1x1x1/8 angle on 24 ft sticks. The supplier invoices on the pricing side list those two as 20 ft sticks. If 20 ft is what the shop buys, the saw list's stick count for them is wrong today. Nothing changes until Kyle says.

**Your calls** (recommendation first):

1. What can another shop change from its file? **(a) Its numbers, limits, stock, which stock each part is made of, its words, and which house rules are on. A different way of building needs its own template in the program (recommended).** (b) Also how pieces are built, from the file. That needs a building language inside the file: much bigger, and a file that builds things is close to running someone else's code.
2. A saved design after Gerarden's set changes (say the toe goes from 2 to 2-1/2): **(a) it builds under today's set, and every output says "made under version 1, built under version 2" (recommended).** (b) It is refused until someone saves it again under today's set. (c) It builds under the version it was made with (the program keeps every old version).
3. Stick lengths for 1x1 tube and 1x1x1/8 angle: **(a) ask Kyle; nothing changes until he answers (recommended).** (b) Take the invoices' 20 ft now.

---

## For developers

### 1. Aims and limits

- At the end of RS3 every shop number, limit, list, word, member stock choice and house check setting reads from the active set. How a piece is built stays template code (section 2).
- Gerarden's set is the default, and every golden and every pinned literal test passes unchanged (HANDOFF 8.2, 8.3). No golden is re-blessed.
- A set is data, never code.
- A set holds no money (section 8).
- Nothing is invented: a number moves with its source and date; where the source gives no date, the date is the day the number entered the code, marked as such (section 3); a number the house has not given is marked `waiting`, never filled in.
- Build what Gerarden needs now; what only a second shop or the web service needs is one later item (section 10).

### 2. What a set holds, and where the line is

| In the set (data, per shop) | In the templates (Gerarden's template pack, code) | In the engine (generic CAD, code) |
|---|---|---|
| Numbers: sizes, limits, counts, densities, steps, angles | Which members a piece has, where each goes, how they join, the order they are built | Geometry, B-rep, meshing, units, rounding, tolerances |
| Tables: slide blanks, gauges to wall, bed sizes, the bend table | The part library: the shop's outlines (top gusset, conference archways, pedestal, brackets, foot hex, the bar's vented back) | The check logic, the check runner, PASS, FAIL, SKIP and N/A |
| Machines: laser, saw and brake numbers, and which exporter the shop's nesting software takes | Each member role's needs: the stock kind it takes and, where its geometry is still fixed, the size | Refusals, formatters, exporters (DXF dialects, nesting CSV columns) |
| Stock: what the shop buys, with material, stick or sheet size, and who orders it | | The always-run checks (section 5) |
| Members: which stock each member role is made of (`case.floor` to `sheet 16ga`) | | The patterns of the customer filter every shop shares |
| Words: project name, finish words, roles who order, names and brands a customer never reads | | |
| Rules: which house checks are on, each with the shop's code and name | | |

A shop that builds a different way (other members, other joints) needs its own template, written and reviewed in the engine like Gerarden's; a set cannot add one. This is Dave's question 1, recommended (a). It also bounds RS3: "no shop number left in code" means no number, limit, stock choice or word; the members and joints a template builds are the template.

### 3. The format: JSON, in two files

**Decision: JSON, format `ivaldi-rules@1`.** Claude's call; the reasons:

- **Loading a set runs no code.** A TypeScript module is a program: loading another shop's set in the web service or through the connector would run their code inside ours. A JSON file can only be read, and checked before anything uses it.
- **It loads the same way everywhere.** Checked on this machine in a scratch folder (not in the repo): Node 22.23.5 runs `import set from "./gerarden.json" with { type: "json" }` from a `.ts` file; tsc 7.0.2 with the repo's `module: nodenext` type-checks it with no extra option, `keyof typeof set.numbers` gives the key union, and a misspelt key is a compile error; esbuild 0.28.2 inlines a default-imported JSON whole. Checked again on 13 Dec 2026 inside the repo, under its own `tsconfig.json` (no `resolveJsonModule`), Node and the app's esbuild: the same, so the key-list fallback is not needed (RS2 plan).
- **It matches the repo**: the design file is readable JSON (HANDOFF 4.6), `packages/pricing/rates.json` is JSON, and `loadRates()` in `packages/pricing/src/index.ts` is the validator pattern to copy.
- **A change to a set reads as a change of numbers and words**, which Dave can review in its commit.

Rejected: a TypeScript module (runs code; cannot be checked before it runs); YAML (a new parser for no gain); a database (the web service may store sets in one later, holding this same JSON).

**Two files** (D-3). esbuild inlines an imported JSON whole, so anything in the file the engine imports reaches the app bundle:

- `packages/core/src/rules/gerarden.json`: what the engine reads. Values, units, rule codes, status, names, words for the shop's own app. Bundled.
- `packages/core/src/rules/gerarden.sources.json`: what stays on the server. Where each number came from (`source`, `date`, `dated` and `note`, under the same keys as the engine file), and the words a customer never reads (`never_to_customers`: people and brands; the filter runs in the drawings, on the server). Only `packages/core/src/rules/provenance.ts` imports it (Node only), and core's index never exports that module, so no page bundle holds it; the server, CLI and tests read it through provenance.ts or from disk. A test proves the number, table, machine and stock keys of the two files match, and the bundle test proves none of its text reaches the bundle.

Both sit under `packages/core/src/`, which the bundle guard allows (`packages/server/test/server.test.ts`, "the browser bundle holds only the app, core, geom, three and preact"); a file in `packages/core/rules/` would fail it (D-4).

**Versioning.** `version` is a whole number that goes up on every change, and `date` is the day of that version. Git keeps every old version and says who changed what and why; a set carries no change log and no signer (D-14). A change to Gerarden's set takes the same path as a change to the shop table today: Dave's dated decision, then a commit that says why.

**Dates** (D-16). Each number's `date` in the sources file is one of two kinds, named by `dated`:

- `sourced`: the date of its source (a decision, a file, a person's word), as today's table has for all 141 entries.
- `entered`: the source gives no date, so the date is the first commit that holds the number. The clone is shallow (its oldest commit is 0a04123, 9 Dec 2026), so an `entered` date read from it means "by this date". MIN_WEB, the channel stick and the ProNest material name are `entered` 2026-12-09; SHARPEST_POINT is `entered` 2026-12-12.

Never the day a number is moved into the set.

**Gerarden's file, abbreviated, with real values:**

```json
{
  "format": "ivaldi-rules@1",
  "id": "gerarden",
  "version": 1,
  "date": "2026-12-13",
  "name": "Gerarden Fabrication",
  "numbers": {
    "TOP_OVERHANG": { "value": 1, "unit": "in", "rule": "R31" },
    "TOE": { "value": 2, "unit": "in", "rule": "R32" },
    "ON_FLOOR_GUSSET_Y": { "value": 8, "unit": "in", "rule": "" },
    "CASTER_H": { "value": 3.955, "unit": "in", "rule": "R56", "status": "to-confirm" }
  },
  "tables": {
    "SLIDE_BLANKS": { "unit": "in", "rule": "R16", "rows": { "12": 18, "15": 20, "18": 24, "21": 26 } },
    "BENDS": { "rule": "", "status": "waiting", "rows": [] }
  },
  "machines": {
    "laser": {
      "LASER_SHEET_W": { "value": 60, "unit": "in", "rule": "" },
      "LASER_SHEET_L": { "value": 120, "unit": "in", "rule": "" },
      "MIN_WEB": { "unit": "in", "rule": "", "status": "stand-in", "by_gauge": { "16ga": 0.0625, "14ga": 0.0625, "11ga": 0.0625, "7ga": 0.0625 } },
      "SHARPEST_POINT": { "value": 20, "unit": "deg", "rule": "", "status": "stand-in" },
      "exporter": "pronest-r12",
      "material_name": { "text": "Mild steel HRPO", "status": "to-confirm" }
    },
    "saw": {
      "SAW_KERF": { "value": 0.125, "unit": "in", "rule": "R16" },
      "STICK_LENGTH": { "value": 288, "unit": "in", "rule": "R16" }
    },
    "brake": {
      "BRAKE_LENGTH": { "unit": "in", "rule": "", "status": "waiting" }
    }
  },
  "stock": [
    { "kind": "tube", "id": "tube 2x2 16ga", "label": "2x2 tube", "material": "steel", "w": 2, "h": 2, "gauge": "16ga", "stick": 288, "orderedBy": "steel" },
    { "kind": "channel", "id": "channel 2x1x1/8", "label": "2x1x1/8 channel", "material": "steel", "w": 2, "h": 1, "t": 0.125, "stick": 240, "orderedBy": "steel" },
    { "kind": "sheet", "id": "sheet 16ga", "label": "16 ga", "material": "steel", "gauge": "16ga", "bought": { "status": "waiting" }, "orderedBy": "steel" }
  ],
  "members": {
    "case.leg": "tube 2x2 16ga",
    "case.floor": "sheet 16ga",
    "case.gusset": "sheet 11ga",
    "case.caster_plate": "plate 1/4"
  },
  "words": {
    "project": "Gerarden Fabrication",
    "finishes": { "gold-satin": "Gerarden gold powder coat, satin", "black-matte": "black powder coat, matte" },
    "roles": { "steel": "Kyle or Tone", "bought": "Brandon", "electrical": "Electrician", "client": "Client" }
  },
  "rules": [
    { "check": "legs.floor", "code": "R32", "name": "Legs to the floor", "on": true },
    { "check": "carcass.toe", "code": "R32", "name": "Toe {TOE:frac}: bottom face-frame rail {TOE:frac} off the floor", "on": true },
    { "check": "top.overhang", "code": "R31", "name": "Top overhang {TOP_OVERHANG:frac} each side", "on": true },
    { "check": "door.max_width", "code": "R58", "name": "No single door wider than {DOOR_MAX_W:frac}", "on": true }
  ]
}
```

and beside it, `gerarden.sources.json`:

```json
{
  "id": "gerarden",
  "numbers": {
    "TOP_OVERHANG": { "source": "design-standards R31: top 1 past the outside face of the legs on all four sides", "date": "2026-11-04", "dated": "sourced" },
    "ON_FLOOR_GUSSET_Y": { "source": "Client C v7 job note. Over an appliance on the room floor (no front rail), ...", "date": "2026-12-10", "dated": "sourced" }
  },
  "machines": {
    "laser": {
      "MIN_WEB": { "source": "Gorilla Tables starting limit until Kyle gives his per gauge (HANDOFF 4.5d; dxf.ts:344-345)", "date": "2026-12-09", "dated": "entered" }
    }
  }
}
```

`ON_FLOOR_GUSSET_Y` shows the F-4 fix: the `rule` field holds a rule code or nothing, and a document or job name ("Client C v7 job note", "bars: enclosure", "drawn") moves into the source, which stays on the server (D-3, D-17).

**The sections:**

| Section | What it holds | Today it is | Moves in |
|---|---|---|---|
| header | `format`, `id` (lower case, digits, hyphens), `version`, `date`, `name`; `extends` only in the test shop (section 11) | nothing | RS2 |
| `numbers` | Every shop number not a machine's: `value`, `unit`, `rule` (a code or ""), optional `status`: `estimate` (wood weights), `stand-in` (used until the house gives it), `to-confirm` (given, not confirmed: CASTER_H), `waiting` (no value; allowed only where nothing reads it). A number one template uses is named `<template>.<NAME>` (`table-leg.MAX_SPAN`); a shared one is bare | `C` in `constants.ts`, and the typed numbers in `docs/rules-map.md` | RS2 (all of `C` but the machine keys), RS3 |
| `tables` | Look-ups: slide blanks, gauges to wall, bed frame sizes, locking casters, the bend table | `SLIDE_BLANKS`, `GAUGE_T`, `LOCKING_CASTERS`, template size tables | The bend table with step AI3c (section 13). The rest RS3 (slide blanks with step 3a: in RS2 the four `SLIDE_BLANK_` numbers stay under `numbers`, each with its own source and date, so every `v()` is unchanged) |
| `machines` | `laser`, `saw`, `brake`, each a map of entries shaped as `numbers`, plus the laser's `exporter` (one the engine supports: `pronest-r12` today; D-22) and `material_name`. Keys are unique across `numbers` and `machines` | `LASER_SHEET_*`, `SAW_KERF`, `STICK_LENGTH` in `C`; MIN_WEB and SHARPEST_POINT in `dxf.ts`; the material name in `laser.ts` | RS2 (the four in `C`), RS3 step 4 |
| `stock` | Each entry as `stock.ts` writes it today, plus `material` (a key of `tables.MATERIALS`, which gives each material its density key: `steel` to STEEL_DENSITY for every steel stock today, since one density serves them all, and each wood species to its own, as now), `stick` on every linear stock (required, so each shop states it per stock; D-11), `bought` on sheet stock (the sheet size the shop buys; `waiting` for Gerarden), and `orderedBy` as a role key | `LIST` in `packages/core/src/stock.ts` | RS3 step 5 |
| `members` | Member role to stock id, for every member a template makes from a choice of stock (`docs/rules-map.md` section 5.13). The loader refuses a stock id the set lacks or a kind the role does not take; where a template still builds a member to a fixed size (a leg is 2 square in its geometry), the template declares that size and the loader refuses another | about 185 stock-id strings written in the templates and `drawn.ts` (96 in `case-goods.ts` alone, 38 different ids) | RS3 steps 5 and 7 |
| `words` | Project name, finish words, steel words, roles who order (role key to words), file names. `never_to_customers` (people, brands) sits in the server-only file (section 8) | `approval.ts`, `part.ts`, `lists.ts`, `stock.ts:19`, `tools/shop-files.ts` | RS3 step 6 |
| `rules` | The house checks: `check` (the engine check id, unique), `code` (the shop's code: R32, CG 1, LT 2; may repeat), `name` (plain words with formatted places for numbers, below), `on` | rule codes and names written in `checks.ts` | RS3 step 2 |

**Rules are keyed by check id, not by code** (D-1). One Gerarden code covers several engine checks: R32 is legs to the floor and the toe, R9 doors and drawer faces, R16 stock length and slide plates, R17 case and leg-table gussets, R31 case and leg-table overhang, R34 side panels and the wall panel's angle frame, R38 door and drawer handles, R42 six checks, R43 and R68 two names each, and 4.3 overlap, floats and mesh. The loader refuses a duplicate check id, never a repeated code. The engine's check ids and today's codes are listed in `docs/rules-map.md` section 5.0.

**Places for numbers in a name** (D-8). A name writes a number as `{KEY:format}`. The formats are the engine's own, the ones today's texts already use:

| Format | Writes | Today's example |
|---|---|---|
| `frac` | inches as a fraction to 1/16 (`units.ts` `fraction`) | "1-3/4", "6-1/2", "13/32" |
| `in` | `frac` with the inch mark | "5\"" |
| `n3` | three places | "0.250", "1.750" |
| `dec` | the engine's decimal (`units.ts` `decimal`) | "2.5" |
| `ft` | whole feet from inches | "24 ft" from 288 |
| `deg` | whole degrees | "20 degrees" |
| `n` | a whole count | "3 up to a 60" |

The loader refuses a place with no format, an unknown format, or a key the set lacks. The set holds only `name`. The measured and expected texts stay in the engine, which fills their numbers from the set through the same formatters: they branch too much (casters, uppers, flush ends, sofa tables, framed backs) for one template string per rule.

**Words, not patterns.** The customer word filter takes plain words from the set (people, brands). A set never carries a regular expression, so it cannot slow the web service with a bad one. The rule-code part of the filter is built from the active set's codes (D-18): today it catches only `R` and 1 to 3 digits (`approval.ts:107-117`), so CG 1, CG 3, CG wall, LT 2 and "Leg tables 3" reach a customer. The engine adds each code of the set as a whole-word match, plus the `R` pattern. A code that is a bare number (4.3) is matched only after its source word ("HANDOFF 4.3", "rule 4.3"), so a dimension is never refused. The approval-set baselines prove no customer sheet of the sample designs changes.

### 4. How a design picks its set

One rule (D-5):

- **A design without a `rules` field is Gerarden's** (`gerarden`, at the version in force). Every golden and saved design today is such a design.
- **A design with `"rules": "<id>@<version>"`** builds under that set at the version in force on this computer. A design naming a set this computer lacks is refused in plain words: "This design was made under Acme's rules (acme@2), which this computer does not have. Load Acme's set, or build it under Gerarden's with --rules gerarden." A version difference is printed on every output: "made under gerarden@1, built under gerarden@2" (Dave's question 2, recommended (a)).
- **`--rules <id or file>`** on the commands that build overrides for one run only, and every output of that run says so. This is how one design is checked under two shops (RS4).
- **The computer's setting** (later, section 10) only decides what new designs are stamped with. It never changes how a saved design builds.

`checkDesign` (`design.ts:84-117`) ignores keys it does not know, so a design stamped `acme@2` opened by a copy from before RS2 would build under Gerarden's rules with no word. So `checkDesign` learns the field in RS3 step 3c: it reads and validates it and refuses an unknown or unloadable id. Nothing writes the field into a saved design until the later item, so no stamped design exists before every copy in use reads it.

**Where sets live.** Gerarden's: `packages/core/src/rules/`. The test shop: `tests/fixtures/rules/`. A shop's own (25 Dec 2026, step AI3): the data folder's `rules/`, plain JSON written by `packages/core/src/rules/store.ts` and nothing else. A file path is taken from the command line and the connector's check only; the server never opens a path a browser sends.

| In `<data>/rules/` | What it is |
|---|---|
| `rules.json` | Which set is on, its fingerprint, and every change: from, to, who, when, why |
| `sets/<id>@<n>.json` | Each set that has been on, written once and never changed |
| `drafts/<n>.json` | A change someone asks for. It does nothing until a person approves it |

**The commands** (`ivaldi help rules` has them all). `check` reads a file and says what is wrong and on which line, or what it would change. `load`, `built-in` and `approve` need a person at a terminal, who types the set's id or the rule's code; the history keeps who, when and why. `draft` asks for one change. The AI connector has `on`, `check`, `draft`, `drafts`, `show` and `history`, and no more. This keeps honest people and programs in step and stops an AI that has only Ivaldi's tools. It is no lock: whoever can run commands or write files as you can do what you can.

- A file that is damaged, cut short, foreign, too large, or that holds money, a key the engine does not read, a key written twice or a letter that does not print is refused in words, with the line where there is one. What was on stays on.
- If the set that is on cannot be read, or is not as it was when it was put on, every command that builds or checks stops and says so. The built-in rules never step in on their own.
- The built-in set is never changed. An approved draft of it makes the shop's own copy, `gerarden-own`, at a new version. The published bend rows do not go into the copy, because nobody at the shop gave them: the draft says so, and the history keeps each row that went. That copy loads on another computer like any shop's file.
- A draft belongs to the shop it was made for. It is refused when another shop's set is on, when its number has changed since, or when it was edited while the person read it. For `gerarden-own` the name is not enough, because anyone can write it in a file: there a draft goes on only if the set that is on is the very one it was made for, or was made here from that one by approved drafts, which the history shows.
- The next version of a shop's set is one more than the highest in its history, so a file a crash left behind never counts and never stops a draft. A write that fails takes its own half-written file away.
- Every set has a fingerprint of its name, date, numbers and rules, kept in `rules.json` when it goes on. A set changed by hand after that is found when it is read, and `history` says so too. Two things carry no such check: an older set that is no longer on, and `rules.json` itself. Whoever can write in the folder can change those and leave no mark.

### 5. How the engine reads the set

- **`loadRuleSet(json, sources?)` in core**: pure, no file access, safe in a browser. It checks the file (section 12) and returns a frozen `RuleSet` with `num(key)`, `table(name)`, `machine(kind)`, `stock(id)`, `member(role)`, `words`, `rule(check)` and `on(check)`. `num` throws on a key it does not know (D-6). Node callers read the files and hand them over; the browser gets no sources.
- **A schema per key, in the engine** (D-6). The engine declares each key it reads: required or optional, the exact unit, a kind (size, limit, count, density, step, angle) and a range. The loader refuses a missing required key, a wrong unit (STICK_LENGTH in degrees), a value out of range and an unknown key. Ranges are sanity bounds, never a shop rule: a size of 0.0001 to 1000 in (the drawing limit, `drawn.ts:104-108`), a count a whole number 1 or more, an angle above 0 and under 180, a density above 0. The `Gerarden` key union protects compiled code only; the schema protects a set read at run time.
- **One place, one set at a time** (24 Dec 2026, step AI3; it replaces "passed in, never global"). One set is on at a time, and every shop number is read from one place (`packages/core/src/rules/active.ts`): one data folder is one shop. A web service with two shops runs one process for each. In Node a command or a request holds its set from start to end (`withRules`, `rules/scope.ts`), so a change of set never reaches a build under way.
  - **Who may build by a shop's own set** (25 Dec 2026, step AI3): the `ivaldi` command, which ends after one answer. `main()` alone tells `run()` so (`oneAnswer`). Any other program that calls `run()`, the connector first, is refused in words while a shop's own set is on. The app's server, the page and its worker never ask which set is on, so they go on with the built-in rules. `packages/cli/test/rules-held.test.ts` names every file that may put a set on. Step AI3b opens these, each holding the set it began with.
  - **Whose rules made an answer**: under a shop's own set every answer of a command that builds ends with `Rules on: <name> (<id>@<version>).`, refusals too, and its JSON has `rules`. An answer that says nothing was made by the built-in rules.
  - A value worked out from the rules is worked out when asked for, or once for each set (`perRules`, `live`), never while its file loads. `tests/rules-at-load.test.ts` finds any other.
  - What is remembered from a build is kept under the set's `key`: its id, version and a fingerprint of its values.
  - Work on another thread or in another process has its own copy of the program, so it must be told the set. The solid modeller's thread is told with each question, and a tool the command starts (`tools/shop-files.ts`) loads the same set before its first line (`rules/told.ts`). Still to be told, in step AI3b: the page and its build worker (`packages/app/src/worker.ts`), the app's server, the bed preview server (`packages/server/src/beds.ts`), the connector's worker thread (`packages/mcp/src/worker.ts`, through the command's own `run()`), and the tools when a person runs them by hand (`tools/shop-files.ts`, `tools/render.ts`, `tools/price.ts`, `tools/record.ts`). These do not read them: the STEP reader's thread (2.4a), the sketch solver, Blender and its watchdog.
- **Values worked out at import become functions of the set** (D-13). Today they are computed once from Gerarden's numbers when a module loads: `case-goods.ts` MAX_W, MAX_D, MAX_H, MAX_D_STRAPPED_SIDES, MAX_DRAWER_BAY, MIN_DRAWER_D, MAX_DRAWER_D and the LIMITS help (1059-1079); `wall-panel.ts` MIN_W, MAX_W, MIN_H, MAX_H and LIMITS (41-52); `stock.ts` GAUGE_T and the stock LIST; `table-leg.ts` TOP_TS (41); `constants.ts` SLIDE_BLANKS. Left as they are, an app given another set would show Gerarden's limits and help while building under the other.
- **`C` is derived from Gerarden's set in RS2.** `constants.ts` keeps its exports (`C`, `v`, `SLIDE_BLANKS`), built from `gerarden.json` instead of written out, so every `v("KEY")` returns the same value. In the bundle `C` carries `value`, `unit` and `rule` only. Provenance comes from `packages/core/src/rules/provenance.ts`, which imports the server-only file and is not exported from core's index, so the app cannot reach it; Node code and tests read `source`, `date` and `note` there. RS3 then moves each read to the set it is given, and `constants.ts` goes when nothing reads it.
- **Check results keep their shape.** `Check` (`checks.ts:25`) stays `{ rule, name, state, measured, expected, parts? }`, with one optional field added, `check` (the engine check id). `rule` is the shop's code from the set's entry for that check.
- **Checks the engine always runs**, by check id: `base.z0` (Z up, base at Z = 0; Gerarden's R83), `parts.overlap` and `parts.float` (HANDOFF 4.3), `parts.finish` (R82), `stock.length` (R16). A set may give them its own code and name, never `on: false`; a set that leaves one out gets it under the engine's default code and name (D-24).
- **A house check a set leaves out or switches off** reads N/A, "not one of Test Shop's rules", never SKIP, so a release still refuses only on a real FAIL or SKIP (D-24).
- **A number that is waiting** (`"status": "waiting"`, no value) loads, except the ones the stock list needs. A piece built from it is refused by the number's name. A check that needs it reads SKIP, "not covered: Test Shop has not given SHEET_OFF_FLOOR yet", and so does the rest of its group of rows: a check left out is safer than a pass nobody can stand behind.
- **A number that is the size of a stock** (25 Dec 2026, step AI3). The legs, stiles, door frames and some rails are cut from one tube, and no set changes that tube yet. Such a number (`cutSize()` in `stock.ts` lists them) must be the tube's own size, and the caster plate must be a thickness the stock has. Any other is refused by the number's name when a piece needs that part.
- **Numbers that must agree.** A stile less the door overlap is the reveal beside a leg; the face frame stands back as far as a front is thick, 1 in; the back frame of a case that hangs ends where its hanging rail does. A set whose numbers do not agree there loads, and a piece that needs them is refused and says which numbers.
- **Numbers that only crowd each other** (a thicker angle behind the same 1 in door) build, and the overlap, floating part and travel rows fail and name the parts.
- **Bends** (26 Dec 2026, step AI3c). The built-in rules bend by the published table (`packages/core/src/bends.json`), as before. Any other set, `gerarden-own` too, bends by its own rows (`tables.BENDS`, section 13) and never by ours. A sheet less than 0.001 in from one of its rows takes that row; exactly 0.001 apart is two sheets. A sheet it has no row for is refused by its thickness, in the words of a number that is waiting, and the refusal says what to type. Two rows that both fit one sheet are refused, never picked between. The flat, the DXF and the answer say which row was used, who gave it and when.
- **Pass, fail or not covered.** Under a shop's own set `ivaldi check` says one of the three for every row, with the reason and the parts (`verdict()` in `checks.ts`). A piece with a SKIP row is not all checked, and never a pass. Under the built-in rules the words stay PASS, FAIL, SKIP and N/A.
- **`SCRATCH_NA`** (`checks.ts:62-63`) is keyed by check id (`legs.floor`, `carcass.face_recess`, `carcass.back_recess`, `carcass.toe`, `top.overhang`, `top.gussets`), not by "code name" strings that hold numbers and collide (the leg table's R31 and R17 checks have the same names as the case's).
- **The laser limits stay refusals, not checks** (D-7). The laser sheet is a refusal when a drawn part loads (`drawn.ts:170-172`); the thinnest web and the sharpest point are refusals when laser files are written (`laser.ts:58`), never run by `ivaldi check`. They stay that way, so the check-name baselines do not move: a set changes their numbers and cannot switch them off. `thinnestWeb` takes `sharpestPoint` and `minWeb(gauge)` as arguments, because SHARPEST_POINT also sets FACING (`dxf.ts:294`), which decides what counts as a web; and the refusal texts that say 1/16 (`dxf.ts:418`, `449`) are built from the values. Checking a template's sheet parts against the laser sheet is new behaviour, so it is its own WORKLIST item with its own test, and Dave's OK if a golden design fails it.

### 6. What stays generic CAD

In the engine, in no set: the geometry, B-rep and meshing; units and rounding (`units.ts`); check and interference tolerances (`checks.ts:93`, `460`; `interference.ts:18-20`); the check runner and the meaning of PASS, FAIL, SKIP and N/A; refusals; the exporters (the DXF dialects and nesting CSV column lists; a set names one, D-22); the formatters; the drawing sanity limits (`drawn.ts:104-108`) until a shop minimum exists (WORKLIST B8); the product's own text rules (no em dash, no control characters in names); the patterns of the customer filter that every shop shares; and, for now, the drawing frame and layout (sheet size, title block, line weights, scales, plates per sheet: product look, D-21). Only words that name the shop (the project name, the saw list's brand) move from the drawings into the set. `docs/rules-map.md` marks each item G, S or CAD; everything G or S moves, CAD stays.

### 7. Gerarden's set is the default, and the goldens prove it

- RS2 writes `gerarden.json` and `gerarden.sources.json` version 1 once, by script, from `C` at 070426e: the 141 entries, with values, units, sources, dates (all `sourced`) and notes unchanged, and the 17 rule fields that name a document or job instead of a code moved into the source (D-17). The four machine keys (LASER_SHEET_W, LASER_SHEET_L, SAW_KERF, STICK_LENGTH) go under `machines`. It also writes the `rules` list from section 5.0 of the map: the 51 check ids with today's codes and today's names as written (no places yet), all on; nothing reads it until RS3 step 2, but the loader's rule checks are tested from the start. MIN_WEB, SHARPEST_POINT and the stock arrive in RS3 steps 4 and 5, not in RS2 (D-26). From then on the files are the record and `constants.ts` reads them.
- **Proof it changed nothing:**
  1. Every golden test passes untouched.
  2. The pinned literal tests (`packages/core/test/stock.test.ts`, `case-goods.test.ts`; HANDOFF 8.3) pass untouched. Three provenance tests read `C[k].source` and `.date` today (`stock.test.ts:26-31`, every constant has a source and a date; `woods.test.ts:38-40`, the four wood weights' source; `woods.test.ts:48-51`, the walnut weight's source and date): they read the same fields from `provenance.ts` instead, their assertions unchanged. No other test changes.
  3. A new test pins the 141 values from 070426e as literals and compares the set key by key. **This test is the guard on the values** (D-24): after RS3 step 1 the checks read the same value as the templates, so a wrong value in the set no longer fails any check. Every set that ships needs its own pinned-literal test.
  4. Before RS3 starts, readable baselines under `tests/fixtures/rs3/` (D-23): every check's code, check id and name text for the sample designs, and the shop files of the sample designs as text (laser DXFs, the ProNest CSV, the saw list, the order lists). Each RS3 step reproduces them byte for byte.
  5. **Baselines are remade only from `main`, at the start of a step, in a commit of their own that says why; never to make a step pass.** Another branch that changes shop-file output (App QA round B is in progress) merges to `main` first; the baselines are then remade from `main` before the next step.
- A design file without `rules` means Gerarden's, so the golden designs stay as they are.

### 8. Prices stay server-only, and what reaches a browser

- **No money in a set.** The loader refuses a unit outside `in`, `deg`, `each`, `lb/in3`, `lb/sq ft`, `lb/ft`, and any key, unit or word that reads as money (the money words of today's customer filter: $, cost, margin, price, rate, markup, profit, plus labour and hours). A test runs the loader over every shipped set.
- **Rates stay where they are**: `packages/pricing/rates.json`, read only by `loadRates()` on the server. The tests that guard this stay as they are.
- **The bundle carries `gerarden.json`**: numbers, units, codes, status, names, words and roles (the shop's own app shows "Ordered by"). Not the server-only file, so neither the sources nor `never_to_customers` (the filter runs in the drawings, on the server; the app never imports them). From RS2 a bundle test fails if any text of `gerarden.sources.json` is in the app bundle. Today the table's sources reach the bundle and name customers (F-8); in RS2 they leave it.
- **Customer names in engine strings** (F-8, widened). Outside comments, job references in names, notes and where texts name customers: `bar.ts` 30 times, `case-goods.ts` 27, `checks.ts` 5, `outlines.ts` 4, `table-conference.ts` 1, all in the app bundle (counted with comments stripped by esbuild). Also `server.ts` 5 (the sample designs) and the CLI's `templates.ts` 29, which are not bundled. Moving them out of the engine's strings is its own WORKLIST item, before any public build (the bed configurator); its test checks the public bundle against a list of customer names. **Until a public build exists, the shop's own app carries them, as it does now; that guarantee waits for the public build.**

### 9. RS3: moving the rules over, a step at a time

Each step: its test first, goldens and baselines green, its own commit with the why. Helpers run only the test files they touch; the full suite runs once in the main folder before each commit.

| Step | What moves | The test that comes first |
|---|---|---|
| 0 (RS2) | Loader and schema; `gerarden.json` and `gerarden.sources.json` from `C`, with the `rules` list as today's codes and names; `C` derived from them. The RS2 loader reads the header, `numbers`, `machines.laser`, `machines.saw` and `rules`, and refuses any other section (`extends`, `tables`, `stock`, `members`, `words`, `machines.brake`) until the step that adds it | Loader tests (Gerarden's set loads with R32 on two checks); the 141 values; sources keys match; no source text in the bundle; the readable baselines |
| 1 | The typed copies of table numbers (rules-map F-1) read the table. Each replacement says in its commit why it is the same quantity; a threshold that only looks the same gets a name of its own in the engine (`checks.ts:1253`'s 1/2 is slack for "this column sits under the drawer row", not BOX_UP). `checks.ts:361`'s 1/4 is the caster plate's thickness, which has no table entry: CASTER_PLATE_T joins the table (1/4, R56, from the R56 and R57 note at `case-goods.ts:413-414`, dated as entered) (D-10) | The scanner (section 12) pins today's counts; they go down |
| 2 | Rule names from the set with formatted places (F-2); measured and expected texts from the engine's formatters; `SCRATCH_NA` by check id; numbers written in help, refusals and headings (rules-map 5.12: "24 ft" in 21 places, R17's formula text, "30" and "2-1/2" in refusals, "3/16" screw holes, "Straps (58 blanks)") built from the set through the formatters (D-9) | Names byte for byte against the baseline; the scanner's text count |
| 3a | Values worked out at import become functions of the set (section 5) | Baselines unchanged |
| 3b | The set threaded through `buildDesign`, the templates, `checkDesign`, `checkDrawn`, `runChecks` and the shop files, defaulting to Gerarden's | Baselines unchanged |
| 3c | The CLI's `--rules` flag, printed on every output; `checkDesign` reads and validates the `rules` field (nothing writes it yet) | TOP_OVERHANG at 1-1/2 in a test copy of the set changes the build through the CLI; an unknown set id is refused in plain words |
| 4 | Laser and saw: `machines.laser` (sheet, MIN_WEB by gauge with one value for all until Kyle, SHARPEST_POINT into `thinnestWeb` and FACING, the exporter, the material name, the file names), `machines.saw` (kerf, sticks); refusal texts from the values | The refusal texts with a test copy's numbers; the shop-file baselines |
| 5 | The stock catalogue (material, stick, bought size, role who orders); the `members` map; `Orderer` becomes role keys (D-20) | A design naming stock the set lacks is refused in plain words; a member set to a stock of the wrong kind is refused |
| 6 | Words: customer filter names and brands, rule codes from the set (D-18), finish and steel words, project name, roles, file names. `Finish` (`part.ts:21`) becomes set-keyed strings, not a type union holding shop words (D-20). The Drive backup folder and the precedents folder (`packages/cli/src/precedents.ts:16`) move to the install's settings, not the set (D-19) | The approval-set and shop-file baselines |
| 7 | Template construction numbers and member stock, one template a step: wall panel and keyhole, leg table, picket bed, platform bed (their shared bed plate hole pattern, plus or minus 1/2 and 1-3/4, typed in both, becomes one table entry), console, bar, conference, then case goods by area: carcass, fronts, drawers, interior, wall unit, lights (D-13). Before case goods, the local `C` that holds the carcass settings (`case-goods.ts:143`, `586`, `793`, `856`, `943`) is renamed `carcass`, so a search for the table's `C` finds only the table; case goods has 219 `v()` and 17 `stock()` reads (D-26) | The baselines, per template and per area |
| 8 | The scanner's counts at their floor; the full mutation run | The scanner; the mutation test over the whole set, its runtime measured |

### 10. Later: one WORKLIST item, with the web service or a second real shop

Not built in RS2 to RS4 (D-14), because only a second shop or the web service needs them: the computer's and account's settings (`IVALDI_RULES`); stamping new designs with their set; `GET /api/rules` and the app worker taking a set; the connector's `rules` argument; a Rules view in the app; `extends` for real shops, and whether Gerarden's set goes to another shop; a per-rule list of what changed for an old design (git has the old versions); the job record noting the set of each build; customer names out of engine strings before a public build (section 8); the template sheet-fit check (section 5); the render package's shop items (rules-map section 6a).

### 11. RS4: the made-up test shop

`tests/fixtures/rules/test-shop.json`, for tests only, never shipped. Every number in it is made up for the test and says so in its source ("made up for the RS4 test shop"); none is a Gerarden number or a construction claim. It extends `gerarden@1`, one level only, and lists only what differs. `extends` is for the test shop alone: a test proves no shipped set uses it; real shops wait for the later item.

| | Gerarden | Test shop | What the tests expect |
|---|---|---|---|
| Laser sheet | 60 x 120 | 48 x 96 | A drawn plate over 48 x 96 loads for Gerarden and is refused for the test shop: "it will not fit the largest sheet the laser takes, 48 x 96 either way round" (a refusal, D-7) |
| Sharpest point | 20 degrees (stand-in) | 30 degrees | A drawn plate with a 25 degree point is cut for Gerarden and refused for the test shop, naming 30 degrees |
| Thinnest web | 0.0625 (stand-in) | 0.09 | A drawn plate with a 0.075 web: Gerarden yes, test shop refused, the text naming 0.09 |
| Steel sticks | 24 ft | 20 ft | The saw list counts sticks of 240; R16's expected text says 20 ft; one template refusal (`case-goods.ts:226`) and one help line (the case LIMITS) say 20 ft (D-9) |
| Bend table | published rows (F1) | its own made-up rows | The flat is the size its own row gives, and a sheet it has no row for is refused (`packages/core/test/rules-bends.test.ts`, step AI3c) |
| People and words | Kyle or Tone, Brandon | "Steel buyer", "Parts buyer"; project "Test Shop" | Order lists and file names say the test shop's words; its customer filter refuses its own names and its own rule codes |
| A house rule off | R67 on | `sheet.off_floor` off | R67 reads N/A, "not one of Test Shop's rules" |

Each failure says the shop's rule code, the rule's name with the test shop's number, and what was measured.

### 12. The tests that prove it

1. **Loader.** Accepts Gerarden's set, with R32 on two checks (`legs.floor`, `carcass.toe`). Refuses, each with a plain message naming the entry: an unknown `format`; a missing or bad date, or a `dated` that is not `sourced` or `entered`; a source of ten characters or less; an unknown unit, or a unit the engine's schema does not give that key; a missing required key; a value out of range; an unknown key; money (section 8); an em dash (found by code point, `String.fromCharCode(0x2014)`, as `tests/repo-rules.test.mjs` does); a check id the engine does not have; a duplicate check id; a name place with no format, an unknown format or a key the set lacks; an always-run check switched off; a member naming stock the set lacks or of the wrong kind; a version that is not a whole number; a server-only file whose number, table, machine or stock keys do not match the engine file's; `extends` in a shipped set or deeper than one level. `num()` throws on an unknown key.
2. **Gerarden unchanged.** The goldens, the pinned literal tests, the 141 values, and the readable baselines (section 7).
3. **A shop number left in the code: the scanner** (`tests/rules-hardcoded.test.mjs`), a ratchet (D-15). It reads every engine source file (`packages/*/src`, not tests, not rule files), leaves out comments, and counts per file: (a) number literals other than an allow list (0, 1, 2, -1, the right angles), (b) shop words in strings (stock ids, people, brands, "Gerarden", "ProNest", "HRPO"), and (c) numbers with units inside strings, the patterns `\d+ ft`, `\d+(-\d+/\d+)?"`, `\d+ ?ga` and fractions (D-9). A number that stays carries a marker on its line, `// CAD: <reason>` (a tolerance, rounding, 25.4 mm to the inch, four legs, L, C and R labels, a midpoint), and is not counted. The counts are pinned per file; a count that rises fails, and one that falls is lowered in the same commit. Counts only go down; zero is not promised: case goods alone has about 190 code lines with a literal other than 0, 1 and 2.
4. **Every number is read, and read everywhere: the mutation test** (D-15). For each key a step of a set size by its kind, and an expected outcome by kind:

   | Kind | Step | Expected |
   |---|---|---|
   | size (TOE, PANEL_UNDER) | + 1/16 | a part, cut length or file changes, and the checks the key's row names still PASS (a larger LEG can make a real overlap, so not "every check") |
   | limit (DOOR_MAX_W, LASER_SHEET_W) | tightened past a sample design | a refusal or FAIL naming the new number; loosened, nothing changes |
   | count (GUSSET_PER_RAIL, VENT_ROWS) | + 1 | the part count changes |
   | density (STEEL_DENSITY, the woods) | x 1.1 | weights change, nothing else |
   | step (SWING_STEP, TRAVEL_STEP) | halved | check states unchanged (the step changes how finely a check looks, not what it finds when every door clears) |
   | angle (DOOR_SWING, SHARPEST_POINT) | + 5 | as its row in the test says |

   A table in the test maps each key to its sample designs and the checks it watches; a key with no row fails the test. Each RS3 step runs it for the keys that step moved. Step 8 runs it for the whole set once, inside `npm test`, never skipped, with its runtime measured (the slowest sample design builds in 258 ms, `tests/speed-limits.test.ts:3`); no budget is promised before that.
5. **Entry points.** The CLI builds one design under the test shop's set and gets the test shop's verdict (step 3c). Server, connector and app worker come with the later item.
6. **No money, nothing private in a browser** (section 8).
7. **No em dash**: `tests/repo-rules.test.mjs` already scans every file, the JSON sets included.

### 13. Open questions

For Dave (they change the program; recommendation first):

1. What a set can change: **its numbers, limits, stock, member stock, words and which rules are on; a different way of building needs its own template (recommended)**; or also construction, from the file.
2. A saved design after Gerarden's set changes: **built under today's set, every output naming both versions (recommended)**; refused until saved again; built under its old version.

From the shop (numbers; asking is Dave's call):

3. Stick lengths: are 1x1 16 ga tube and 1x1x1/8 angle bought on 20 ft sticks (the supplier invoices cited in `packages/pricing/rates.json`) or 24 ft (`stock.ts:250-255`, HANDOFF 4.1)? Recorded as a conflict in `docs/rules-map.md`; no value changes until Kyle answers.
4. Kyle: the thinnest web for each gauge (today 0.0625 for all, from Gorilla Tables); the sharpest point the laser cuts (today 20 degrees, Claude's stand-in); the smallest hole and hole to edge for each gauge; the ProNest material name (today "Mild steel HRPO", unconfirmed); the bend table (WORKLIST F1); the press brake's length and the thickest plate the laser cuts for each material; the sheet sizes the shop buys.
5. Dave: R68, is 90 degrees enough, or must some doors open further (DOOR_SWING, waiting since 8 Dec)?
6. Brandon: the WEIBIDA caster's height (today 3.955 from one job's model) and a slab supplier for the non-walnut tops.

**The bend row** (D-12), read since step AI3c (26 Dec 2026) and empty for Gerarden until Kyle gives the table. Nothing is filled in. It goes in the rule file as `"tables": { "BENDS": { "rule": "", "rows": [ ... ] } }`; a shop with no rows yet leaves `tables` out, or writes `"status": "waiting"` and no rows. `rule` is the shop's code for the table, or `""`; spaces round it are refused, since the code is typed to approve a row. A row, with made-up numbers:

```json
{ "material": "steel", "t": 0.1196, "inside_r": 0.25, "k": 0.45, "tool": "V 1", "min_flange": 0.75, "by": "Pat", "date": "2026-12-20" }
```

| Field | What it is | Refused, by the row's place and in words, when it is |
|---|---|---|
| `material` | steel, stainless or aluminum | anything else |
| `t` | the sheet's thickness, inches | not 0.001 to 2; less than 0.001 from another row of the material |
| `inside_r` | the inside radius, inches | not 0.001 to 2; more than 10 times the thickness (most often millimetres) |
| `k` or `deduction` | the K factor, or the 90 degree bend deduction in inches, from which K is worked out | both or neither; a K that is not 0.1 to 0.5 |
| `min_flange`, if wanted | the shortest flange, inches, measured outside. A shorter one is refused | not 0.001 to 12 |
| `tool`, if wanted | the shop's name for the tool, up to 40 letters, no comma | empty or longer |
| `by`, `date` | who gave the row, up to 40 letters, and the day | missing; not a real day |

These limits are sanity bounds, never a shop rule. One sheet has one row: a design cannot say which tool, so two would be a guess. In a draft and the history a row is called `BENDS.steel.0.1196` and is typed as it is shown, in quotes: `ivaldi rules draft "BENDS.steel.0.1196=inside radius 0.25, K 0.45, given 2026-12-20 by Pat" --by --why`. `=waiting` takes it out. The person approving types the table's rule code, or the row's name where it has none.

Claude's calls recorded here (for DECISIONS, not written there in this step): JSON over a TypeScript module; two files, sources server-only; the line between a set and a template (pending Dave's question 1); rules keyed by check id; places for numbers with formats; the set passed as an argument, never global; words, not patterns, from a set, with rule codes from the set; the always-run checks; the laser limits stay refusals; how a design picks its set; dates `sourced` or `entered`; v1 scope and the later item; readable baselines remade only from `main`; the scanner as a ratchet; `extends` for the test shop only; the made-up test shop numbers.

### 14. Review of 13 Dec (D-1 to D-26)

A critic reviewed the first draft; each finding was checked against the code, and all were taken. Where a count differed, the corrected count is used above.

| Finding | What changed |
|---|---|
| D-1 | Rules keyed by check id, codes may repeat; check ids in rules-map 5.0; always-run list and `SCRATCH_NA` by check id; loader test for R32 on two checks |
| D-2 | `members` section; the line between set and template (section 2, Dave's question 1); rules-map 5.13 lists member stock by role and Gerarden's part library; RS3's aim narrowed to match |
| D-3 | Two files; the F-4 fix; `never_to_customers` kept out of the bundle; F-8 widened with counts (checks.ts 5 and outlines.ts 4, not 6 and 3; plus `table-conference.ts` 1); the public-bundle guarantee waits for a public build |
| D-4 | Sets under `packages/core/src/rules/` |
| D-5 | One rule for picking a set (section 4); `checkDesign` learns the field |
| D-6 | Engine-side schema per key; `num()` throws on an unknown key |
| D-7 | Laser limits stay refusals; `thinnestWeb` takes its limits; refusal texts from values; template sheet fit is its own item |
| D-8 | `{KEY:format}`; `expected` dropped from the set |
| D-9 | rules-map 5.12; the scanner's third count; RS4 asserts a refusal and a help line |
| D-10 | F-1 corrected; CASTER_PLATE_T; each replacement says why |
| D-11 | Conflict recorded for Kyle; `stick` required on linear stock |
| D-12 | `material` on stock; the bend row; `machines`; `bought` sheet size; all waiting |
| D-13 | Step 3 split in three; import-time values; case goods by area |
| D-14 | v1 trimmed; the later item (section 10); no change log or signer, git keeps versions |
| D-15 | Scanner as a ratchet with markers; mutation test by kind, scoped per step, measured at step 8 |
| D-16 | `dated`: `sourced` or `entered`; the example's invented dates removed |
| D-17 | 105 codes, 17 documents or jobs, 19 none |
| D-18 | Rule codes in the customer filter from the set |
| D-19 | Render section in the map; precedents path an install setting |
| D-20 | Defaults, `Finish` and `Orderer`, `orderedBy` literals, standing-hutch bolt and pin, 24 V driver, R50's LP and miter, leg-table sizes, shelf screws, TOP_TS, R4 in the map |
| D-21 | Drawing frame and layout are product look (CAD) for now |
| D-22 | The set names an exporter; the engine holds dialects and columns |
| D-23 | Readable baselines under `tests/fixtures/rs3/`, remade only from `main` |
| D-24 | The pinned-literal test is the guard; a missing house check reads N/A; always-run checks keep default names |
| D-25 | The tsc fallback paragraph dropped; checked |
| D-26 | 219 `v()` and 17 `stock()` reads; rename the local `C`; MIN_WEB and stock arrive in steps 4 and 5 |

### 15. What this step changed

Two documents: this one and `docs/rules-map.md`. No engine code, no tests, no golden, and no change to DECISIONS, STATUS or WORKLIST.
