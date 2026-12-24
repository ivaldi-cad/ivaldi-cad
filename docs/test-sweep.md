# The test furniture sweep (10 Dec 2026)

Dave asked for test furniture made on purpose, every part checked, no collisions and no errors, at the least cost and in the least time.

## How it works

- **The computer does the work, not Claude.** One script makes the designs, builds each in memory and runs every house check: collisions (4.3), door and drawer travel (R68) and the rest. No browser, no Blender, no files. Claude reads only a one-page summary.
- **Designs the template should take.** The maker sizes bays to fill the width, drawer faces to fill their opening shortest on top (R37), doors to 30 at most (R58), and puts shelves only where a shelf may go. One value in five sits right on the end of its range, where faults hide. Every feature is mixed in: doors, door boxes of each fill, drawers, sinks, shelves, dividers, backs, side fills, split sides, hutches, cord holes.
- **Three outcomes.** Passes. Refused in plain words (fine: the template guards a house rule). Problem: the template took the design and then a check failed or skipped, the build crashed, a number came out not-a-number, or the same design built twice came out different. Only problems are faults.
- **Grouped and shrunk.** Problems are grouped by template and rule, and each group keeps the design with the fewest parts that shows it, so one example per fault.
- **Fixed the house way.** Each fault gets a test first, then the fix. Where the fix is construction, Dave decides.
- **Kept.** 60 random cases run in every `npm test`; the big sweep runs on demand.

## Running it

    node tools/sweep.ts 1000 777            1000 designs per template, seed 777 (about 4 minutes)
    node tools/sweep.ts 300 4242 --refusals  also the most common refusals (a maker wasting its tries)

The same seed makes the same designs, so any problem can be run again exactly.

## 10 Dec results

| Run | Designs | Problems |
|---|---|---|
| seed 20261210, 300 each | 918 | 1 kind: a narrow door with a shelf behind it |
| seed 777, 1000 each | 3,018 | the same fault, 24 times |
| after the fix, seed 4242, 300 each | 918 | none |

**The fault.** With a steel shelf behind a door, the magnet catches on the shelf, on a bolt run back from the door's latch tube to the shelf's front edge (R59). Over an opening under 10-7/8 that bolt swings into the latch stile as the door opens (R68 measured it 0.06 deep). The template now refuses such a door in plain words (`SHELF_CATCH_MIN_BAY`, tests in `template-limits.test.ts`). Dave, 10 Dec: keep refusing it ("Keep refusing it"); the bay is widened or the shelf left out, not caught on the stile tab.

**Not covered yet.** The wall unit: Client E's vanity wall is its only design, so the maker does not make one. The conference table has only 18 combinations, all swept every run; each takes about 2 seconds to check against 0.15 for a case, from its curved laser parts.

Throwaway line to prove step GP3a.
