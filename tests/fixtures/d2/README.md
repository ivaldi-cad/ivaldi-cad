# D2 baselines

Every drawn plate and member path, as the engine made it at the base of D2 before the sketcher. No golden design and no RS3 sample has a
drawn list, so nothing else pinned the drawn code byte for byte. Every D2 step must make these files again byte for byte;
`tests/d2-baselines.test.ts` compares them.

Two samples, each carrying the same drawn list of 13 parts (every plate feature, member option and a rectFrame): the zoo on blank@1 and the
zoo on the king bed (goldens/beds/codey-king-v1r2.design.json).

Each folder holds:

- `parts.json`: the drawn parts (role starts with `drawn.`) in full: ids, roles, names, places, outlines, holes and key order.
- `checks.txt`: the design's name and template, then each check: rule code, state and name, then measured, expected and, when it names any, the parts.
  A design that will not build holds only `REFUSED:` and why.
- `cut-list.csv`, `saw-list.csv`, `orders-steel.csv`: the cut list, the saw list and the steel list.
- `laser/`: one DXF per laser part and `ProNest_Part_List.csv`. If the laser pack is refused, only `REFUSED.txt` with why.

**These files are remade only at the base of a D2 step, in a commit of their own that says why; never to make a step pass.**
A difference is a fault to find, not a file to rewrite.

How: `node tools/d2-baselines.ts --write` (it removes this folder and writes it again).
