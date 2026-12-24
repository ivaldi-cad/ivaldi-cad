# The new Ivaldi CAD screen (S1)

A clickable design for PLAN.md step S1. Nothing here is app code. Open `index.html` from disk: no server, no network.

**The page is `ivaldi.html`.** Dave picked the look: the floating windows of B, the tools along the top of A, and C's "Whole job" as its own view.

| What | How it works |
|---|---|
| Model view | The part fills the window. Tools stay on top, parts on the left, timeline along the bottom, all floating. |
| Mouse | As in Fusion. With a drawing tool, press, drag and let go to draw, or click and click. The middle button pans, Shift and middle turns. With no tool, a left drag is a selection box: left to right takes what is fully inside, right to left takes what it touches. Ctrl and click adds or takes away. |
| Sketch on | Ground, Front or Right, shown in the 3D view, or any flat face. |
| Timeline | Right click: Edit, Rename, Turn off, Delete, Roll to here. Drag a step to move it. A move that cannot work is refused, with the reason. Past eleven steps they are grouped by part. |
| Small bar | Sits beside what you pick, joined by a short line, clear of the part when there is room. Tools that fit, and the main size, typed in place. |
| Whole job | Model, shop rules, cut list, drawings, laser and strength side by side, all read from the one model. |
| Light or dark | Light, Dark, or Follow the computer. Follow is the first setting and changes at once. |
| Windows | Each one moves, closes and comes back where it was, also next time. "Put panels back" returns them all. |
| Sizes | Boxes take `5 1/2`, `5.5in`, `2*3` and, for a thickness, a gauge such as `11 ga`. |
| Typed line | `/` opens it. Plain words: `hole 3/8 through at 1, 1`, `block width 5`. |

**What is real.** One small modeller builds the parts from the steps every time. Sizes, weights, the cut list, drawings, laser outlines, broken step messages and rule checks come from it. Steel is 0.2836 lb per cubic inch.

**Keys** follow Autodesk's help page "Keyboard shortcuts". Its other page, autodesk.com/shortcuts, refuses automated visits, so it was not read. A key whose tool is not built shows the same card as its button. Ctrl+N makes a new design, but in an ordinary browser tab the browser may keep that key for itself. The New design button always works.

**What is mock-up.** Rectangles, circles, lines, extrude and drilled holes only. Every other tool says "Not in this mock-up" or "Comes later" on its card. The library's designs, folders and people are made up, and so is the entry bench. The shop rules are examples, not Gerarden's. The laser tile uses one example sheet, 48 x 96, with parts laid in plain rows. Strength and sending to a machine show no numbers and no verdict. Nothing is saved to disk except a file you ask for, and your look and window places, which stay in the browser.

## Check

`heavy node docs/screens/check-ivaldi.mjs [light|dark] [1366|1600] [part ...] [--shots]` drives the page with a real mouse and keyboard. Leave a word out to run all of it. Each part opens its own page and can run alone: `job edit pull keys rules panels library whole draw habits steps planes tie contrast1 contrast2 contrast3`. `--shots` retakes `shots/pick-*.png`. It does not judge looks.

**How contrast is measured.** The script takes a picture with the words, icons and lines hidden, so what is left is the true background, the 3D view included. Every colour is then compared with the pixels behind it. Words need 4.5 to 1. Icons, large words, control edges, focus rings and drawn lines need 3 to 1. Quiet tools are held to the same numbers.

- A word or icon is judged on the lowest tenth of its spots, a drawn line on the lowest quarter.
- A mark or box of two colours passes on whichever colour stands out.
- Not measured: the thin helper lines beside a size, the shaded edges of the part itself, and the browser's own tick boxes.

**Last full run, 24 Dec 2026.** All sixteen parts pass in all four combinations, with nothing skipped.

| | 1366 x 768 light | 1366 x 768 dark | 1600 x 1000 light | 1600 x 1000 dark |
|---|---|---|---|---|
| Parts passed | 16 of 16 | 16 of 16 | 16 of 16 | 16 of 16 |
| Contrasts measured | about 6,600 | about 6,600 | about 6,900 | about 6,900 |
| The seven steps | 7 clicks, 27 keys | 7 clicks, 27 keys | 7 clicks, 27 keys | 7 clicks, 27 keys |

The parts ran one at a time, over several runs. After the last small fixes, the parts those fixes touch were run again, not all sixteen. Not tried: a real touch screen, a real graphics card, or any browser but Chromium.

## What the redo changed in the check

One existing step changed because the behaviour was meant to change: after a wrong size, it used Esc to leave the sketch. Esc no longer leaves a sketch, so the step now checks that it stays, then presses Finish sketch. No limit was loosened. New parts: `draw`, `habits`, `steps`, `planes` and `tie`, with additions to `rules`, `whole`, `panels` and `library`.

## What was open from the first three pages

| Open failure | Which was wrong | Proof |
|---|---|---|
| Marker did not move with the arrow key | The check | It typed the letters "ArrowLeft" instead of pressing the key. Pressed for real, the marker moves back and forward on B and C as they were. |
| Hole by keyboard only | Both | The check had the same key fault. The page also jumped from hole size to depth, past X and Y. Fixed here. |
| Typing a picked edge's length (B) | The check | It expected a 6 x 4 block, but its own earlier step had left it 7 x 3. On a 6 x 4 block, B as it was takes 5 and gives 5 x 4. |
| Undo after a pull, pulling a side (C) | The check | The same 7 x 3 design. On a 6 x 4 block, C as it was pulls to 1 5/8 thick and one undo returns it to 1. The side pull was proven on this page, not on C. |
| Thirty steps in 64 ms, limit 60 | The page | It rebuilt everything on each change. Now a design is built once and kept. 33 to 46 ms, measured on the busy server. |

The new check also found faults of its own, now fixed: a gap in a face when a hole sat at certain exact places, and a typed line that kept the last command and added the next one to it.

## Earlier tries

`a.html`, `b.html` and `c.html` are the three first ideas, left as they were, with their check in `check.mjs`. No more work is done on them. They still have the gap and the 64 ms fault above. Their pages were built from the source at commit `417d4e2`: the shared files in `src/` have moved on since, so do not rebuild them from here.

## Source

`ivaldi.html` is built from `src/`: edit there, then run `node docs/screens/src/build.mjs`. Never edit it by hand. The font is Barlow from `tools/fonts`, carried inside the page.
