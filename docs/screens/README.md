# Three new screens to choose from (S1)

Clickable designs for PLAN.md step S1. Nothing here is app code. Open `index.html` from disk: no server, no network.

| Page | Idea | For | Against |
|---|---|---|---|
| `a.html` | Fusion made clear: four stages, a name under every tool, sizes on the line | A Fusion user can start at once | Closest to Fusion, so it saves the fewest moves |
| `b.html` | The bar that knows what you picked | Few tools on show, and they fit the pick | The bar's tools change with the pick |
| `c.html` | Hands on the part: pull, right click, one typed line | Least on the screen, quickest once known | Asks a new person to find the arrows and the words |

**What differs from today's screen** (`docs/showcase/draw-a-plate-sketch.png`): a sketch starts on a picked face in the 3D view, sizes are typed on the shape and not in a side form, loose sizes and places are counted and light up, every step is in a timeline that opens it, and a broken step says what broke, why and what to do.

**What is real.** One small modeller, the same in all three, builds the parts from the steps every time. Sizes, weights, the cut list, the broken step messages and the rule checks come from it. Steel is 0.2836 lb per cubic inch.

**What is mock-up.** Rectangles, circles, lines, extrude and drilled holes only. Grey tools say so. The library's designs, folders and people are made up, and the shop rules are examples, not Gerarden's. Nothing is saved to disk except a file you ask for.

**Check.** `heavy node docs/screens/check.mjs` drives all three with a real mouse and keyboard. Add a page letter for one (`a`, `bc`), and `--shots` to retake `shots/`. It does not judge looks.

**Source.** The pages are built from `src/`: edit there, then run `node docs/screens/src/build.mjs`. Never edit `a.html`, `b.html` or `c.html` by hand.

The font is Barlow from `tools/fonts`, carried inside each page.

## Where this stands (24 Dec 2026, on hold)

Work in progress, stopped so Dave can pick a design direction first. No pull request is open.

**Works in all three** (real mouse and keys, 1400 x 900): the seven steps from an empty start to the cut list, live weights, undo, a broken step with its reason and fix, shop rules, help cards, the design library with several folders, thirty steps in the timeline. A also changes stage by itself. B's bar changes with a face, edge, part or hole. C pulls a face and takes sizes on a typed line.

**Check, last run of each page: not green.**

| Page | Result | Seven steps |
|---|---|---|
| A | 96 passed, 4 failed | 8 clicks, 27 keys |
| B | 103 passed, 4 failed | 7 clicks, 27 keys |
| C | 3 failed, then the check stopped before the end | not reported |

**Failures, none settled yet**

- All three: the timeline marker did not roll back with the left arrow key in the check. It did in a separate try on A. Cause not found.
- A and B: the all-keyboard job makes the plate but not the hole.
- A: thirty steps rebuilt in 64 ms against a limit of 60, on a busy server.
- B: typing a picked edge's length. C: undo after a pull, and pulling a side. The check expects a 6 x 4 block there and the design is 7 x 3 by then, so the check itself may be wrong. Not proven.
- `index.html` points at `shots/b-8-edge.png`, which has not been taken.

**Not tested:** C after pulling a side (dragging a hole, typed line commands, keys only, the thirty steps, errors and network), other window sizes, a real touch screen, a real graphics card.

**Unfinished:** pictures. A and B have only early ones, in the old blue steel. C has its set, not reviewed one by one.

**The last four look notes** are in the code of all three pages and have been seen by eye, but not signed off:

- Steel colour: near neutral grey with a soft highlight. `c-8-finished-block.png` shows it; `a-8-finished-block.png` is older and does not.
- Inner edge lines: thinner and softer than the outline.
- Plate shadow: the plate has its own tone and a contact shadow under the block.
- "place not set": used for a place, "size" only for real sizes.
