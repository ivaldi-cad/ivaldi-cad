# Named sizes and the feature timeline (WORKLIST D5, D6)

> **24 Dec 2026:** what this says about the engine stands. Where it places tools in the ribbon, tabs or panels (look A), it is replaced: the new screen is steps S1 to S5 in `PLAN.md`.

13 Dec 2026. Claude's design, approved as Claude's call under Dave's 13 Dec direction ("harder, faster, stronger, and without my input"; DECISIONS). It covers WORKLIST D5 (named sizes and a table of them, usable in any size box) and D6 (every step listed, roll back, edit an early step, reorder). It builds on the sketcher (`2026-12-13-sketcher-design.md`, D2 to D4) and extrude (`2026-12-13-extrude-design.md`, E1), and lands after their core plans.

## 1. Why, and what good looks like

A furniture design is a handful of sizes that drive everything else: the leg stock, the overall width, the reveal at the top. Today a template's settings do that for template parts, but a drawn plate or a sketch holds plain numbers, so changing the width means finding every number that depended on it. Fusion's user parameters and its timeline are how a designer keeps a model editable; END-RESULT asks for both ("Change parameters (named, linked sizes)"; "Compute all, edit any feature from the timeline, roll back"; `docs/fusion-parity.md` lines 44 and 45).

Good looks like:
- A Sizes table lists every named size: its name, what was typed (a number or a formula), what it comes to as a fraction to 1/16, a note, and what uses it.
- Any size box takes a number, a fraction, a named size or a formula (`width - 2 * leg`). Change a named size and every feature that uses it rebuilds (WORKLIST D5's test).
- The timeline lists every step in order. Click one to edit it; the steps after it rebuild (WORKLIST D6's test). Drag the end marker back to see the piece as it was at any step. Drag a step to reorder it, where nothing it needs would come after it.
- A step that can no longer build (its sketch was opened up, the part it cuts was deleted, a named size it uses is gone) turns red and says why in plain words; the steps that do not need it still build; shop files refuse until it is fixed.

Not in this step: functions in formulas (`min`, `max`, `round`), configurations (one file, several sizes of the piece: a later item), sizes shared between designs, and turning a template's whole parts list into editable steps.

## 2. Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | **One Sizes table for the design** (Fusion's user parameters); template settings readable in it by name | One place to look; a formula anywhere can use any size; no order to think about | **Chosen** |
| B | Sizes as steps in the timeline (Onshape's variable feature) | A size only reaches steps after it, so moving a step can break a formula; more to explain | Not chosen |
| C | Sizes only inside a sketch | Cannot drive an extrude, a plate or a template setting, which is the point | Not chosen |

For the timeline, the only sensible way is the one the file already has: the `drawn` list's order is the order steps build in, so the timeline is that list drawn on screen. A rolled-back marker is screen state, not part of the file (section 5).

## 3. Named sizes in the design file

A new optional list in the design file, in the order the table shows it:

```json
"sizes": [
  { "name": "leg", "value": 2, "note": "leg stock" },
  { "name": "reveal", "value": "1/8" },
  { "name": "top_w", "value": "width - 2 * leg - 2 * reveal" }
]
```

- **Names**: letters, digits and underscores, starting with a letter, at most 32 characters, compared without regard to case, unique. A name may not be a setting of the design's template (those are already names, section 4) and the refusal says so.
- **`value`** is a number (inches, or degrees in an angle box) or a formula (section 4). A typed plain number or fraction is stored as its number, so files without formulas look as they do today; a formula is stored as typed.
- **Size boxes in the file.** A field that the screen shows as a size box holds a number or a formula: a template's number settings; a drawn plate's `w`, `h`, `r`, `at` and each hole's and slot's sizes and position; a member's `from` and `to` coordinates; a sketch's size locks (`size`, `distance`, `across`, `up`, `angle`); an extrude's `distance`. Each kind lists its own size fields in one place in core, and a later kind adds its fields there. Every other field stays as it is: a formula in a field that is not a size field is refused by name.
- **Resolved first.** `resolveSizes(design)` in `packages/core/src/sizes.ts` runs before every check and every build. It returns the design with every size field a number, the value of every named size, and for each named size the places that use it. Templates, `checkDrawn`, the solver, the server's kernel and every output see numbers only; the file keeps what was typed.

## 4. Formulas

What a formula may hold, and nothing else:
- Numbers: `2`, `0.75`, `3/4`, `1 1/2` (a whole number, a space, a fraction), each optionally with an inch mark `"`; feet with a foot mark, `6'` or `6' 8"` (80 inches). Everything comes out in inches.
- Named sizes and the template's settings by name (`width`, `leg`).
- `+`, `-`, `*`, `/`, parentheses, and a leading minus.

**`1-1/2` is refused**, because a shop writes it for one and a half while arithmetic reads it as one half: "Did you mean 1 1/2 (one and a half) or 1 - 1/2 (one half)? Write it with a space." A size that comes out wrong without a word is the worst kind of fault here.

The formula reader is our own small one in `sizes.ts` (no `eval`, no library): it reads the text into a tree and works the tree out. Refusals are plain and say where:
- an unknown name: `Sketch 1's size k3 uses "legg", which is not a named size or a setting. The named sizes are leg, reveal, top_w.`
- a loop: `top_w uses side, and side uses top_w, so neither has a value.`
- a division by zero, naming the formula;
- text that is not a formula, saying where it stopped: `after "leg *", a number or a name was expected.`

A named size whose value breaks a field's own rule (a plate width that comes out negative) is refused by that field's own check, with a line added: `This size comes from "top_w - 40", which is -2 with width 38.`

**Deleting** a named size in use is refused, listing what uses it. **Renaming** one rewrites every formula that uses it in the same change, so nothing breaks.

## 5. The timeline (D6)

**What it lists, in build order**: the template (if any), its moves (overrides), then each step of the `drawn` list in file order (plates, members, sketches, extrudes, and later features), then the saved versions and What changed, which are there today. Each step is a chip with its kind's icon (H0's icons) and its name.

**Edit an early step.** Click a step, or press Enter on it: its own editor opens (a plate's and a member's editors exist; a sketch opens the sketcher; an extrude its panel; the template its settings). While it is open, the model shows the steps before it and the one being edited, as Fusion does when a sketch is edited. On OK every later step rebuilds from the file; on Cancel nothing changed.

**Roll back.** An end marker stands after the last step. Drag it, or focus it and use the arrow keys, or choose "Roll back to here" on a step's menu. Steps after the marker grey out and their parts leave the view, the parts tree, the cut list and the checks. A new step goes in at the marker. The marker is not saved: a saved version and every shop file are made from every step, so a rolled-back screen can never release a piece with parts missing. Saving while rolled back saves every step and says so in its note.

**Reorder.** Drag a step along the timeline, or use "Move earlier" and "Move later" on its menu (the keyboard way). Only steps of the `drawn` list move, and only among themselves; the template and its moves stay first. A step never goes above a step it names: a plate above its sketch, an extrude above its sketch, a join or cut above the part in its `into`, and any later kind above what it names (a sketch placed on a face holds only numbers, so it names nothing). The refusal names both: `Foot slot cuts Foot, so it stays after Foot.` A dropped step that breaks nothing rebuilds the rest.

**Turn a step off.** A step's menu has "Turn off", which writes `"off": true` on the step. Its parts leave the model and every list. The timeline shows it struck through, and the checks list gets an INFO row naming every step that is off, which the release notes print too, so nobody wonders where the shelf went.

**Broken steps.** Each step builds on its own. A step whose build refuses is marked broken with that refusal's words; a step that names a broken or turned-off step is broken with `waits on Foot, which is broken` (or `turned off`); every other step builds as usual. Broken chips are red with the reason on hover and in the checks list as a FAIL row (`Step "Foot" is broken: its sketch, Sketch 2, has a loose end at 3 1/4, 2`). A design with a broken step can be saved, so no work is lost, and the version list marks it. Shop files and release refuse a version with a broken or waiting step, naming the steps: a new gate with its own test, not left to the check row alone. A template that refuses stays as today: its settings box says why, and nothing builds.

**What core returns.** The build gives, beside the parts, one line per step: its name, kind, and state (`built`, `broken` with the reason, `off`, or `waits` with the step it waits on). The app draws the timeline from that list, so the timeline and the build cannot disagree.

## 6. On screen

- **Sizes** is a tool on the Design tab of the ribbon and in Ctrl+K search. It opens a table in the right panel: name, value or formula, what it comes to (fraction to 1/16, decimal on hover), note, and a "used by" count whose hover lists the places. The template's settings show at the top as read-only rows, labelled "From the template", so a formula's names are all in one list. Add, rename and delete are on each row; a refusal shows in the row, never as a dialog.
- **Any size box** takes a formula. When it holds one, the box shows the formula and the value beside it in grey with a small fx mark; a box with a name in it says which named size on hover. An unknown name in a box shows the refusal under the box with an "Add it as a named size" button.
- **The timeline** gains the end marker, drag to reorder, a menu on each chip (Edit, Roll back to here, Move earlier, Move later, Turn off or on, Delete), red broken chips and struck-through off chips. Every action has a keyboard way and a visible focus (app QA Round B's A11Y rules).

## 7. Tests (each written before its code)

1. The formula reader: numbers, fractions, `1 1/2`, inch and foot marks, `6' 8"` = 80, precedence and parentheses, a leading minus; `1-1/2` refused with both readings named; an unknown name, a loop, a division by zero and broken text each refused with the words above.
2. `resolveSizes`: a design with no `sizes` and no formulas comes back unchanged; a plate whose `w` is `top_w` builds the same parts as one whose `w` is that number; changing `leg` changes every field that uses it and nothing else (D5's test); a formula in a field that is not a size field is refused by name; a template setting given as a formula builds.
3. Rename rewrites every formula; delete of a size in use is refused listing the users; a name that is a template setting is refused.
4. The step list: every step's state is right for a design with a broken sketch, a step that waits on it, a turned-off step and a step that needs neither (it builds); editing the early sketch so it closes rebuilds the later extrude (D6's test).
5. Reorder: `canMove(list, from, to)` allows a free move and refuses a plate above its sketch, an extrude above its sketch and a cut above its `into`, each naming both steps.
6. The rolled-back marker never reaches the file: a save with the marker up writes every step; shop files from that version hold every part.
7. A broken step makes a FAIL check row, and shop files and release refuse that version naming the step; a turned-off step makes an INFO row and the release notes name it.
8. The app (browser tests, one at a time): the Sizes table adds, renames and deletes; a size box with a formula shows its value; changing a named size moves the part in the view; dragging the marker hides later parts; a step dragged above what it needs is refused in words; all of it by keyboard.

## 8. How it gets built (plans, in order)

1. **Core sizes**: `sizes.ts` (reader, `resolveSizes`, rename, delete), the design file's `sizes`, the size fields of template settings, plates, holes, slots and members; sketch locks and extrude distance join when those kinds land. Server save and CLI pass it through. Can follow the sketcher's core plan in the core slot.
2. **Core steps**: the per-step build and its state list, `off`, broken and waits, `canMove`, the FAIL and INFO check rows.
3. **App sizes**: the Sizes table and formula size boxes.
4. **App timeline**: the marker, drag to reorder, the chip menu, edit at a step, broken and off chips.

Plans 1 and 2 go in the core slot after the sketcher's core and solver; 3 and 4 go in the app slot after the sketcher's screen.

## 9. Calls made here (for DECISIONS)

- One Sizes table for the design, template settings readable in it by name (Fusion's way), not sizes as timeline steps.
- Our own small formula reader: numbers, fractions, inch and foot marks, names, four operations and parentheses; no functions yet.
- `1-1/2` is refused rather than read either way.
- A plain number stays a number in the file; only formulas are stored as text.
- The rolled-back marker is never saved; saved versions and shop files always build every step.
- A design with a broken step may be saved, but shop files refuse it; a turned-off step is named in the checks and the release notes.
- The timeline is drawn from the build's own step list, so the two cannot disagree.
