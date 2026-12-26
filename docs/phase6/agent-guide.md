# Ivaldi CAD: the short guide for an agent (Phase 6)

_Written from `packages/cli/src/guide.ts` by `node packages/cli/src/write-guide.ts`. A test fails when the two differ, so change guide.ts, never this file. The same words are what `ivaldi help` prints and what the Claude connector (`packages/mcp`) gives as its tool descriptions; how to add the connector to the Claude app is in `docs/phase6/connector.md`._

For an AI agent: everything below can be done with no screen. For Dave: this is the whole of what the agent can do, in the words it reads.

```text
Ivaldi CAD: parametric furniture CAD for Gerarden Fabrication, driven by commands with no screen.

How it works
  A design is a small JSON file: a template, its settings, the customer, job, item and version.
  The parts, cut list and checks are built from it every time, never stored in it.
  Inches everywhere (decimal; fractions to 1/16 on cut lists). Z is up, floor at Z = 0.
  Every version is a new file; no file is ever written over.

Answers
  Plain words by default; add --json to any command for one JSON object on stdout ({ ok, command, ... }).
  Exit code 0: done. Exit code 1: done, but a check failed (or a step is not built, a tool failed, or precedents found nothing).
  Exit code 2: refused, with the reason in plain words (in JSON: ok false and refusal). Fix what it names and run again.
  A design with a step that is not built (broken, or waiting on another one): check, cutlist, parts and set name each such step and why, and exit 1. shop, price, render and record approval refuse it, name the same steps, and write nothing.
  No command shows money except price, which is INTERNAL and never goes to a customer.

Commands
  help        Lists the keys and the mouse on screen, or the commands on the command line. Type ivaldi help followed by a command to read about that command.
  templates   List the templates and their settings. See the kind, default and allowed values for each setting.
  rules       Whose rules are on, and a shop's own: check a rule file, load it, draft a change, approve it, see its history.
  precedents  What Gerarden has already built of a type: name, type, size, date, status and where its files are. Run it before designing anything new.
  new         Starts a new design. By command, choose a template. Ivaldi saves the first version as v1 unless you name it. On screen, the design starts empty.
  set         Change settings of a design and write the result as the next version, beside the old one.
  override    Move one part from where the template puts it, as a named edit with a reason; take one back out; or list them. Each edit is a new version and goes through every check.
  plate       Draws a flat steel plate or wood panel, with its holes. Add holes, slots, notches and cut-outs. You can change the plate or take it out.
  member      Places tube or angle between two points. You can also use channel or strap. Change a member, take one out or make a mitred tube frame round a rectangle.
  flange      Folds an edge of the sheet up or down. The bend line marks where the fold starts.
  step        List the drawn steps, move one earlier or later, turn one off or on, or take one out.
  size        List the named sizes and what uses each, add or change one, or take one out.
  sketch      Draws rectangles, circles, slots and polygons on a plane, for a solid to be made from. Each size typed is kept, so nothing in the sketch is loose.
  extrude     Pulls a closed shape into a solid, or pushes it in to cut. Pick a sketch and set the distance. Make a new part, add to a part or cut into it.
  revolve     Spins a shape around a line to make a round part. Pick a closed sketch, its up or across axis, and how far to turn.
  hole        Drills a round hole in a flat face. Pick a face and place the centre. Set the size across and how deep to drill. It drills solids. A plate gets its holes where the plate is drawn.
  fillet      Rounds all the edges of a box that run one way. One edge by itself comes with a later step. Click an edge, or choose X, Y or Z, then pull or type the radius.
  chamfer     Cuts off all the edges of a box that run one way, at an angle. One edge by itself comes with a later step. Click an edge, or choose X, Y or Z, then pull or type the distance.
  shell       Hollows a box and leaves a wall. Click the side to leave open, then pull or type how thick the wall is.
  combine     Joins two solids, cuts one with the other, or keeps what they share. Click the solid that is kept, then the one that is used up. Swap turns them round.
  open        Open a supplier's STEP file into a design as a bought part with its real shape, or a DXF as a sketch that can be edited.
  bought      Move or turn a bought part, name it, or say what it weighs or is made of.
  check       Shows the checks on the design as it is now. Each one says pass, fail, does not apply or not checked, and what was measured. Not checked never means pass. On screen, shop rules have their own list. By command, Ivaldi builds the design and runs every check. N/A means does not apply. SKIP means not checked.
  cutlist     Lists every part with its size, material and count. Covers steel by member and cut, laser parts, straps, wood, hardware and the weight.
  parts       Lists the parts with their stock and weight. By command, also the part count, total weight and overall size.
  save        Save one part of a design as a STEP or an STL, one flat face of it as a DXF, or one sketch as a DXF. The design is not changed.
  shop        Makes the laser files, saw list and drawings. Includes laser DXFs and zip, saw cut list (PDF, page, CSV), cut lists, steel and buy lists, STEP, GLB, shop drawing set and customer approval set (picket and platform beds, consoles, bars, tables and designs drawn from scratch so far). Solids made with Extrude or Revolve are not in these files yet.
  render      Makes finished pictures of the piece. Four pictures for the customer to approve, all to the same scale. They take minutes.
  price       INTERNAL: cost, price and margin of a design from the dated rates file. Never send it to a customer.
  record      Record a design version, a shop correction, a customer change or a customer approval in the job record, with who and why.
  compare     Shows what changed between two versions. Compare settings, named sizes, moved parts, quantity and drawings. See how the changes affect the part count, weight, overall size and checks. See cut list lines added, removed or changed.
  history     Everything recorded for a job: each version, check, file set, correction and approval, with who, why and what changed.

A design, start to finish
  ivaldi precedents bed --size 80                    what we have already built of the type: read it first
  ivaldi templates                                   what can be made, and its settings
  ivaldi new bed.picket@1 --param size=king --param finish=gold-satin --customer "Test" --job "King bed" --item "Bed King" --by Claude --why "From the sketch" --out "Bed King v1.json"
  ivaldi set "Bed King v1.json" foot_h=26 --by Dave --why "Taller footboard"     writes Bed King v2.json
  ivaldi check "Bed King v2.json"                    every house-rule check with its numbers
  ivaldi cutlist "Bed King v2.json"
  ivaldi override "Bed King v2.json" add slat.2 --move 0,1,0 --by Dave --why "Clear the bolt"     writes Bed King v3.json
  ivaldi compare "Bed King v1.json" "Bed King v3.json"   what changed, and what it did to the bed
  ivaldi history "Test King bed"                     every version, who and why

Plates and tubes by typing them
  ivaldi new blank@1 --customer "Test" --job "Stand" --item "Stand" --by Claude --why "From scratch" --out "Stand v1.json"   nothing built yet
  ivaldi member "Stand v1.json" frame "Side" stock="tube 1x1 16ga" at=0,0,0 w=18 h=30 --by Claude --why "A side"   a mitred frame; writes Stand v2.json
  ivaldi plate "Stand v2.json" add "Top" stock="sheet 11ga" plane=top at=0,0,30 w=18 h=12 --hole 2,2,3/8 --by Claude --why "The top"
  ivaldi flange "Stand v3.json" add "Lip" plate="Top" edge=bottom height=2 --by Claude --why "A lip at the front"   an edge bent up; the answer gives the flat, the fold lines and the weight
  ivaldi step "Stand v3.json" list                   the drawn steps; ivaldi step moves, turns off or takes out one
  ivaldi open "Stand v3.json" "caster.step" at=0,0,0 --by Claude --why "The caster we buy"   a supplier's STEP as a bought part, or a DXF as a sketch

Solids by typing them
  ivaldi sketch "Foot v1.json" add "Outline" plane=top at=0,0,0 --rect 0,0,6,4 --by Claude --why "The block"   a sketch to stand a solid on; writes Foot v2.json
  ivaldi extrude "Foot v2.json" add "Block" sketch="Outline" distance=1 --by Claude --why "The block"   steel, unless material= says another
  ivaldi sketch "Foot v3.json" add "Bolt" plane=top at=0,0,1 --circle 3,2,1/2 --by Claude --why "The bolt hole"
  ivaldi hole "Foot v4.json" add "Bolt hole" sketch="Bolt" into="Block" --by Claude --why "The bolt hole"   each answer gives the volume, the weight, the count and the checks

Run "ivaldi help <command>" for one command in full.
```

## ivaldi help

Lists the keys and the mouse on screen, or the commands on the command line. Type ivaldi help followed by a command to read about that command.

```text
ivaldi help [command]
```

Examples:

```text
ivaldi help
ivaldi help set
```

## ivaldi templates

List the templates and their settings. See the kind, default and allowed values for each setting.

```text
ivaldi templates [template]
```

- Kinds: inches (24, 24-1/2 or 24.5), count (a whole number), choice (one of the allowed values), list (JSON text, as bays=[{"w":12.5},{"w":18}]), yes/no (yes or no), yes/no/list (yes, no or a list as JSON, as dividers=[3,4]) and text.
- A bed needs size and finish; a console needs W, D, H, bays and back. Every other setting falls back to its default.
- Some bed defaults depend on the size (shown per size). What a template does not build yet is listed and refused in plain words.

Examples:

```text
ivaldi templates
ivaldi templates bed.platform@1 --json
```

## ivaldi rules

Whose rules are on, and a shop's own: check a rule file, load it, draft a change, approve it, see its history.

```text
ivaldi rules [check <file> | load <file> | built-in | draft TOE=3 | drafts | show <draft, number or rule> | approve <draft> | history [number or rule]] [--by "Name"] [--why "..."]
```

- ivaldi rules                                       whose rules are on
- ivaldi rules check <file>                          what is wrong with a rule file and on which line, or what it would change
- ivaldi rules load <file> --by --why                put a shop's file on (asks you to type its id)
- ivaldi rules built-in --by --why                   go back to the built-in rules (asks you to type built-in)
- ivaldi rules draft <NUMBER>=<value> --by --why     ask for a change of one number; =waiting when it is not known yet
- ivaldi rules draft <rule>=on|off --by --why        ask for a rule to be turned on or off
- ivaldi rules drafts                                the changes asked for and not approved
- ivaldi rules show <draft number, NUMBER or rule>   a draft beside what is on now, or what a rule is now
- ivaldi rules approve <draft number> --by           put a draft on (asks you to type the rule's code)
- ivaldi rules history [NUMBER or rule]              every change: from, to, who, when, why
- A draft does nothing until a person approves it. Only a person puts rules on: load, built-in and approve need someone typing at a terminal, and the AI connector has none of the three.
- This does not stop an AI that can run commands on this computer as you. It can open a terminal or change the files itself, so give such an AI its own login if that matters.
- While a shop's own rules are on, every answer of the ivaldi command ends with whose they are; with the built-in ones it says nothing more. The screen builds by the built-in rules until step AI3b, and the connector builds nothing until then.
- Money never goes in a rule file.

Examples:

```text
ivaldi rules
ivaldi rules draft TOE=3 --by Dave --why "The floor is not level"
ivaldi rules approve 1 --by Dave
```

## ivaldi precedents

What Gerarden has already built of a type: name, type, size, date, status and where its files are. Run it before designing anything new.

```text
ivaldi precedents [type words] [--type "type"] [--text "words"] [--size 82 | --near design.json] [--all]
```

- Reads the design agent's precedent index, shop drawing library and geometry digest where they live (the folder in IVALDI_PRECEDENTS, else Documents/codeBase/gfd-design-agent in the user's own folder, else the private copy kept in the repo). Nothing is copied into Ivaldi.
- Search by furniture type, not by customer name: the customer is rarely what you know. Words in the piece name or its type count most, then the features and size, then the customer.
- --text keeps only the pieces with every one of those words somewhere in their entry (a customer, a wood, a feature).
- --size 82 lists the builds nearest 82 inches overall first. --near design.json takes the type from the design's template and lists the builds nearest its overall size first. Type always comes before size.
- Shows the best 12; --all shows every match. The status says whether a piece is a house standard, a client piece or a document.
- Exit code 1 when nothing is found. That is an answer, not a dead end: say you checked and found none, then use the house design for the type.
- The index is a pointer, not the spec: open the full entry before drawing.

Examples:

```text
ivaldi precedents console --size 82
ivaldi precedents --near "Bed King 80x85 v1.json" --json
ivaldi precedents --type bed --text "Client H"
```

## ivaldi new

Starts a new design. By command, choose a template. Ivaldi saves the first version as v1 unless you name it. On screen, the design starts empty.

```text
ivaldi new <template> --param name=value ... --customer "..." --job "..." --item "..." --by "Name" --why "..." [--version v1] [--qty 1] [--source "where the sizes came from"] [--out file.json]
```

- Only the settings given are stored; the template fills in the rest from its defaults.
- The design is built and checked before anything is written; a design the template refuses is never written.
- Without --out the file goes to <data>/designs/<customer>/<job>/<item> <version>.json (data is IVALDI_DATA, else data/ in the repo).
- A file that already exists is never written over. --out must be a .json file inside the data folder or the folder the command runs in.
- Customer, job, item and version become file names: no /  : * ? " < > |, no line break, no em dash, and no space or dot at either end.
- It records the first version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi new bed.picket@1 --param size=king --param finish=gold-satin --customer "Codey Gerarden" --job "Airbnb beds" --item "Bed King 80x85" --by Claude --why "From Codey's sketch"
```

## ivaldi set

Change settings of a design and write the result as the next version, beside the old one.

```text
ivaldi set <design.json> name=value ... [--material "Solid=aluminum"] --by "Name" --why "..." [--version v2] [--out file.json]
```

- --material "Block=aluminum" says what a modelled solid is made of (once for each solid; steel when none is given). It weighs by that material; one with no known density shows no weight and says so, and in the data weightLb is null, for it and for the whole, with notWeighed saying which and why.
- The next version keeps the job's own style: v1 becomes v2, v1 r2 becomes v1 r3, Rev5 becomes Rev6, and goes on past any version already in the job record, so two changes from v1 make v2 and v3. --version names it yourself; a name already recorded as a different design is refused.
- The old file is never changed. Without --out the new one is written beside it as <item> <version>.json.
- The new version is built first; a change the template refuses writes nothing. Changing nothing is refused.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi set "Bed King 80x85 v1.json" foot_h=26 --by Dave --why "Customer wants a taller footboard"
```

## ivaldi override

Move one part from where the template puts it, as a named edit with a reason; take one back out; or list them. Each edit is a new version and goes through every check.

```text
ivaldi override <design.json> add <part> --move x,y,z --why "..." --by "Name" [--force] [--version v2] [--out file.json]   or   ivaldi override <design.json> remove <part> --why "..." --by "Name"   or   ivaldi override <design.json> list
```

- <part> is the part's role (slat.2, footboard.post.L) or its full name: see ivaldi parts --json.
- --move is how far to move it, in inches along X (length), Y (depth: 0 at the front, which is the headboard on a bed) and Z (up), as 0,1,0 or 0,0,-1/8.
- One override per part. To change one, remove it, then add the new one.
- The overrides are stored in the design file, each with its why. The parts are still built from the template first, then moved.
- The new version is built and checked before anything is written. An edit that makes a check fail that passed before is refused and nothing is written. --force writes it anyway (exit code 1), and the failed check goes in the job record with it.
- The old file is never changed. The next version is named as set names it.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi override "Bed King 80x85 v2.json" add slat.2 --move 0,1,0 --why "Clear the headboard bolt" --by Brandon
ivaldi override "Bed King 80x85 v3.json" list
```

## ivaldi plate

Draws a flat steel plate or wood panel, with its holes. Add holes, slots, notches and cut-outs. You can change the plate or take it out.

```text
ivaldi plate <design.json> add|change|remove <name> [stock="..."] [plane=front|top|side] [at=x,y,z] [w=size] [h=size] [r=size] [--hole x,y,size]... [--slot x,y,long,wide[,r]]... [--notch edge,at,wide,deep]... [--corner x,y[,r]]... --by "Name" --why "..." [--version v3] [--out file.json]
```

- <name> is the plate's name: it goes on the cut list and the laser file, and no two steps may share it.
- add needs stock, at, w and h. plane is front (unless given), top or side; at is the plate's lower left corner as X,Y,Z; w is across and h is up.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals) or a formula with the design's named sizes, which is kept as typed so the plate follows the size.
- Holes, slots and notches are placed from the plate's own lower left corner. --hole is its middle and size across. --slot is its middle, length and width: round ends unless r is given, and r=0 is a square cut-out. --notch is an edge (bottom, right, top or left), how far along it, how wide and how deep. --corner draws the outline corner by corner.
- Also: r= corner radius (0 unless given), chamfer=, toward=yes (the thickness toward you), grain= (a wood panel), finish=, color=, assembly=.
- change takes only what you give it, and name= renames it. A --hole list given with change is the plate's whole list of holes afterwards (the same for --slot, --notch and --corner). holes=none, slots=none, notches=none and corners=none take them all off.
- remove is refused while another step is made from the plate.
- Something that cannot be built, such as a hole off the plate or a name used twice, is refused in plain words and nothing is written.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi plate "Stand v1.json" add "Top" stock="plate 1/4" plane=top at=0,0,30 w=24 h=18 --hole 2,2,3/8 --hole 22,16,3/8 --by Dave --why "The top plate"
ivaldi plate "Stand v2.json" change "Top" --slot 12,9,4,1/2 --by Dave --why "A cable slot"
```

## ivaldi member

Places tube or angle between two points. You can also use channel or strap. Change a member, take one out or make a mitred tube frame round a rectangle.

```text
ivaldi member <design.json> add|change|remove <name> [stock="..."] [from=x,y,z] [to=x,y,z] [ends="from,to"] [turn=0|90|180|270] --by "Name" --why "..." [--version v3] [--out file.json]   or   ivaldi member <design.json> frame <name> stock="..." [plane=front|top|side] at=x,y,z w=size h=size --by "Name" --why "..."
```

- <name> goes on the cut list, and no two steps may share it. add needs stock, from and to: the two ends of its centre line as X,Y,Z.
- ends= is how the from end and then the to end are cut, each "square" or "45 long top", "45 long bottom", "45 long left" or "45 long right" (the side with the long point): ends="45 long top,square".
- turn= turns it about its own line a quarter at a time. Also finish=, color=, assembly= (none takes one off), and name= with change renames it.
- frame makes four tubes named <name> Bottom, Top, Left and Right, mitred at the corners with the long points outside, as the Frame form on screen does. Change them one at a time.
- Something that cannot be built, such as a name used twice or a tube too short for its mitres, is refused in plain words and nothing is written.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi member "Stand v1.json" add "Rail" stock="tube 1x1 16ga" from=0,0,0 to=24,0,0 ends="45 long top,square" --by Dave --why "A rail"
ivaldi member "Stand v2.json" frame "Side" stock="tube 1x1 16ga" at=0,0,0 w=18 h=30 --by Dave --why "A side frame"
```

## ivaldi flange

Folds an edge of the sheet up or down. The bend line marks where the fold starts.

```text
ivaldi flange <design.json> add|change|remove <name> [plate="..."] [edge=bottom|right|top|left] [height=size] [angle=degrees] [way=up|down] [from=size] [to=size] [--hole x,y,size]... [--slot x,y,long,wide[,r]]... --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs plate= (a rectangular steel plate drawn earlier, with square corners and any notches on free edges), edge= and height=. An edge holds one flange.
- edge= is as you look at the plate on its plane, with its lower left corner at at=. up bends toward you as you look at that plane (up on top, to the front on front, to the right on side) and down away from you.
- On a flange --hole and --slot use x along the edge from its original start (the direction of from=), y up the outside leg from the virtual sharp. Slot length runs along the edge. Each list replaces that kind of cut. Before removing the flange, clear its cuts. Use holes=none or slots=none on the command line. In the connector send an empty list for holes or slots.
- height= is the outside size of the leg, from the plate's face on the outside of the bend to the leg's end. The plate's own w= and h= are its outside size with the edges bent square.
- angle= is degrees from flat: 90 is square (unless given), less is short of it, more leans back over the plate, from 1 to 135.
- from= and to= stop the flange short of the start and the end of its edge, going round the plate the way a clock does not: left to right along the bottom, up the right, right to left along the top, down the left. Left out or 0, it runs to the corner.
- height=, angle=, from= and to= take inches (degrees for the angle) or a formula with the design's named sizes, which is kept as typed so the flange follows the size.
- The inside radius and the K factor come from the bend table, by the plate's steel and thickness, and cannot be typed. Reliefs are cut one thickness wide, and a round one where two flanges meet at a corner.
- The answer gives the flat the plate is cut from, before and after: its size, its weight, and each fold line with its way and angle from the flat's lower left corner. The cut list and the laser file have the same numbers.
- change takes only what you give it, and name= renames it. remove makes the edge flat again. ivaldi step turns a flange off, moves it or lists the steps.
- A flange that cannot be bent or cut is refused in plain words with the change that would build, when there is one, and nothing is written.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi flange "Tray v2.json" add "Front lip" plate="Base" edge=bottom height=2 --by Dave --why "A lip at the front"
ivaldi flange "Tray v3.json" change "Front lip" angle=75 --by Dave --why "Lean it out"
```

## ivaldi step

List the drawn steps, move one earlier or later, turn one off or on, or take one out.

```text
ivaldi step <design.json> list   or   ivaldi step <design.json> earlier|later|off|on|remove <name> --by "Name" --why "..." [--version v3] [--out file.json]
```

- Drawn steps are plates, members and frames' tubes, sketches, solids, holes, flanges and the rest, in the order they are built. list shows each with whether it builds; --json gives what each one holds.
- A step does not move above one it is made from, or below one made from it.
- off keeps a step in the design but builds nothing for it; on puts it back. A step made from one that is off waits, and until it is turned on or taken out the design is not finished: ivaldi check, cutlist, parts and set name each step that is not built, what it waits for and why, as the screen does, and exit 1, and nothing goes out of it (ivaldi shop, price, render and record approval refuse it).
- remove is refused while another step is made from it.
- earlier, later, on and remove are refused when a step that built before would no longer build: the answer names it and why, and nothing is written. on is refused too when the step itself does not build; one that waits on a step still off may be turned on.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi step "Stand v3.json" list
ivaldi step "Stand v3.json" off "Rail" --by Dave --why "Try it without the rail"
```

## ivaldi size

List the named sizes and what uses each, add or change one, or take one out.

```text
ivaldi size <design.json> list   or   ivaldi size <design.json> add|change|remove <name> [value=size] [note="..."] [name=new] --by "Name" --why "..." [--version v3] [--out file.json]
```

- A named size can stand in any size of a plate or a member, any solid step (how far, how deep, a radius, an angle, a wall), a flange and a template's settings. Change it and everything that uses it follows, in one new version. A sketch's own sizes take plain numbers.
- <name> is letters, digits and underscores, starting with a letter. Capitals do not count, and no two named sizes may share one, nor may one have the name of a template setting.
- value= is inches (12, 12-1/2 or 12.5, at most four decimals) or a formula with other named sizes and settings, such as value="deck / 2 - 1", which is kept as typed. add needs it. note= is a few words about it.
- change takes only what you give it. name= renames it, and every formula that uses it follows.
- remove is refused while anything uses it, also a step that is turned off, and the answer names what does.
- A value that a part, a solid or the template cannot be built with is refused: the answer names the part and why, and nothing is written.
- When the solid modeller does not start, no solid can be tried, so the change is saved and the answer names every solid that is not checked.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi size "Stand v3.json" list
ivaldi size "Stand v3.json" add deck value=24 --by Dave --why "The top and the rails share it"
ivaldi size "Stand v4.json" change deck value=30 --by Dave --why "A wider stand"
```

## ivaldi sketch

Draws rectangles, circles, slots and polygons on a plane, for a solid to be made from. Each size typed is kept, so nothing in the sketch is loose.

```text
ivaldi sketch <design.json> add|change|remove <name> [plane=top|front|side] [at=x,y,z] [--rect x,y,wide,high]... [--circle x,y,size]... [--slot x,y,long,wide]... [--polygon x,y,sides,size]... --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs plane= and one shape or more. at= is the sketch's zero point as X,Y,Z (0,0,0 unless given): plane=top at=0,0,30 is a sketch 30 inches up.
- In the sketch x is across and y is up: X and Y on top, X and Z on front, Y and Z on side. Every shape is placed from the zero point.
- --rect is its lower left corner, how wide and how high. --circle is its middle and size across. --slot is its middle, its whole length and its width, with round ends (a width more than the length stands it up). --polygon is its middle, 3 to 12 sides, and the size across the circle its corners stand on, with one side level at the bottom.
- A shape inside another one is a hole in it. The circles of a sketch are also what ivaldi hole drills.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). A named size does not work inside a sketch yet.
- change takes only what you give it, and name= renames it. Shapes given with change are all the sketch's shapes afterwards. Everything made from the sketch follows; one that would no longer build is refused.
- remove is refused while a step is made from the sketch.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi sketch "Foot v1.json" add "Outline" plane=top --rect 0,0,6,4 --circle 3,2,1/2 --by Dave --why "The foot"
ivaldi sketch "Foot v2.json" change "Outline" --rect 0,0,8,4 --circle 4,2,1/2 --by Dave --why "A longer foot"
```

## ivaldi extrude

Pulls a closed shape into a solid, or pushes it in to cut. Pick a sketch and set the distance. Make a new part, add to a part or cut into it.

```text
ivaldi extrude <design.json> add|change|remove <name> [sketch="..."] [distance=size] [way=away|toward|both] [op=new|join|cut|intersect] [into="..."] [material=...] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs sketch= and distance=. op=new (unless given) makes a new part; join adds to the part into= names, cut takes out of it.
- op=intersect, with add only, keeps what the new shape and the part into= names share. It makes two steps: the new shape, and the Combine that crosses them.
- way= is seen from the side the plane is named for: toward you (up on top, to the front on front, to the right on side), away from you, or half each way (both). Left out, a new part, a join or an intersect goes out of what the sketch is drawn on and a cut goes into it, as on screen: toward you and away from you for a sketch made with ivaldi sketch or ivaldi open. A sketch opened from a DXF before December 25 2026 keeps its old way: a new part goes away from you and a cut toward you.
- change keeps the way it goes, and half each way stays half each way. Only turning a part or a join into a cut, or a cut into one of those, makes the way as for a new one, and the answer says so when it changed.
- material= is what a new part is made of, from the list on screen: steel (unless given), aluminum, pine, black walnut, red oak, white oak, sugar maple, stainless steel or brass. Brass has no known weight yet, and the answer says so.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi extrude "Foot v2.json" add "Block" sketch="Outline" distance=1 material=aluminum --by Dave --why "The foot"
ivaldi extrude "Foot v4.json" add "Pocket" sketch="Pocket outline" distance=1/4 op=cut into="Block" --by Dave --why "Room for the pad"
```

## ivaldi revolve

Spins a shape around a line to make a round part. Pick a closed sketch, its up or across axis, and how far to turn.

```text
ivaldi revolve <design.json> add|change|remove <name> [sketch="..."] [axis=x|y] [angle=degrees] [op=new|join|cut|intersect] [into="..."] [material=...] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs sketch= and axis=: x is the line across through the sketch's zero point, y the line up through it. The outline may touch the line and may not cross it.
- angle= is how far it turns in degrees, more than 0 and at most 360 (all the way round unless given).
- op= and into= are as for ivaldi extrude: a new part, or joined to, cut from or crossed with one that is there.
- material= is what a new part is made of, from the list on screen: steel (unless given), aluminum, pine, black walnut, red oak, white oak, sugar maple, stainless steel or brass. Brass has no known weight yet, and the answer says so.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi revolve "Knob v2.json" add "Knob" sketch="Half outline" axis=y --by Dave --why "The knob"
```

## ivaldi hole

Drills a round hole in a flat face. Pick a face and place the centre. Set the size across and how deep to drill. It drills solids. A plate gets its holes where the plate is drawn.

```text
ivaldi hole <design.json> add|change|remove <name> [sketch="..."] [into="..."] [depth=through|size] [counterbore=across,deep|none] [countersink=across[,degrees]|none] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs sketch=, whose circles give the middle and size of each hole, and into=, the part to drill.
- depth= is through (unless given) or inches from the sketch's plane, going away from you as the plane is seen: down on top, to the back on front, to the left on side. So put the sketch on the face to drill, such as at=0,0,1 for a block 1 inch high.
- counterbore=1,1/4 gives every hole of the step a wider top with a flat bottom, 1 in across and 1/4 deep, for a bolt head. countersink=1 gives it one with sloped sides, 1 in across at the face, for a flat head screw: 82 degrees unless you give another from 60 to 120, as countersink=1,90. A hole takes one of the two, and none takes it off.
- Draw the sketch on the face the screw goes in at: the wider top starts there. A top is refused when the sketch is off that face, which a new thickness can do, when the top runs over an edge, and when it runs into the one beside it.
- A row or a mirror of holes made on screen is kept when the hole is changed; neither can be typed yet.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi hole "Foot v4.json" add "Bolt hole" sketch="Bolt" into="Block" --by Dave --why "The bolt"
```

## ivaldi fillet

Rounds all the edges of a box that run one way. One edge by itself comes with a later step. Click an edge, or choose X, Y or Z, then pull or type the radius.

```text
ivaldi fillet <design.json> add|change|remove <name> [into="..."] [edges=X|Y|Z] [r=size] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs into= (the part), edges= (the four edges that run along X, Y or Z) and r= (the radius).
- It works on a plain box that nothing has rounded, beveled, cut or drilled yet. For more than one of these on one part, make the box twice, round one and bevel the other, keep what the two share with ivaldi combine op=intersect, and drill it last.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi fillet "Foot v3.json" add "Round corners" into="Block" edges=Z r=1/2 --by Dave --why "No sharp corners"
```

## ivaldi chamfer

Cuts off all the edges of a box that run one way, at an angle. One edge by itself comes with a later step. Click an edge, or choose X, Y or Z, then pull or type the distance.

```text
ivaldi chamfer <design.json> add|change|remove <name> [into="..."] [edges=X|Y|Z] [d=size] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs into= (the part), edges= (the four edges that run along X, Y or Z) and d= (how far along each face the corner is cut off, at 45 degrees).
- It works on a plain box that nothing has rounded, beveled, cut or drilled yet. For more than one of these on one part, make the box twice, round one and bevel the other, keep what the two share with ivaldi combine op=intersect, and drill it last.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi chamfer "Foot v3.json" add "Bevel" into="Block" edges=X d=1/8 --by Dave --why "Room for the weld"
```

## ivaldi shell

Hollows a box and leaves a wall. Click the side to leave open, then pull or type how thick the wall is.

```text
ivaldi shell <design.json> add|change|remove <name> [into="..."] [open=top|bottom|front|back|left|right] [thickness=size] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs into= (the part), open= (the face that is left open) and thickness= (the wall). The outside keeps its size.
- It works on a plain box made with Extrude that no other step has changed: hollow it first, then drill it or cut it.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi shell "Tray v3.json" add "Hollow" into="Block" open=top thickness=1/8 --by Dave --why "A tray"
```

## ivaldi combine

Joins two solids, cuts one with the other, or keeps what they share. Click the solid that is kept, then the one that is used up. Swap turns them round.

```text
ivaldi combine <design.json> add|change|remove <name> [op=join|cut|intersect] [into="..."] [tool="..."] --by "Name" --why "..." [--version v3] [--out file.json]
```

- add needs op=, into= (the part that is kept, under its own name) and tool= (the part that is used up). join makes the two one, cut takes the tool's shape out, intersect keeps only what they share.
- Two parts that are joined must be the same material.
- Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.
- The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.
- The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.
- change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi combine "Foot v5.json" add "One piece" op=join into="Block" tool="Post" --by Dave --why "Welded and ground"
```

## ivaldi open

Open a supplier's STEP file into a design as a bought part with its real shape, or a DXF as a sketch that can be edited.

```text
ivaldi open <design.json> <file.step|file.dxf> [name="..."] [unit=in|ft|mm|cm|m] [at=x,y,z] [turn=x,y,z] [weight=pounds | material="..."] [plane=front|top|side] --by "Name" --why "..." [--version v3] [--out file.json]
```

- It says the outside size in inches, the unit the file is drawn in, and what was left out, each kind counted. A file that names no unit, or whose unit's name and length do not agree (it says metres and makes each 25.4 mm), is refused until you type unit=; one that names two is refused. A unit whose name is not known here goes by the length the file gives it, and the answer says that length.
- A STEP comes in as a bought part: one line with its count among the bought items, never cut and never in the laser files. at= is where the front left bottom corner of its outside box goes, after the turn; without it, the part is where the file has it. turn= is degrees about X, then Y, then Z: many suppliers draw with Y up, and turn=90,0,0 stands those up.
- weight= is pounds each. material= works the weight out from the part's real volume (steel, aluminum, stainless steel, pine and the other woods). With neither, its weight is not known, and the total says it is of the parts that are weighed, and how many are not.
- A DXF comes in as a sketch on plane= (front unless given) with its corner at at=. Lines, arcs, circles and polylines come in; text, hatches, splines and the rest are left out and counted.
- A copy of the file is kept in the data folder under its fingerprint, and the design names it, so the first file may be deleted. Moving a design to another computer, take that copy along: without it the part is named as missing and nothing else changes.
- The checks try a bought part's real shape against the parts and solids around it. A body of over 1000 faces is not tried, nor is anything left when the tries pass 15 seconds, nor a part with a bad surface: it reads as not checked, with the reason, never as a pass.
- A link may be given, as long as it ends at an ordinary file. A folder, a pipe or a device is refused.
- At most 10 MB; a STEP of 3000 faces and 200 solids, a DXF of about 300 joined lines or 200 circles; and 10 seconds. A file that is over, broken, cut off or not what its name says is refused in plain words and nothing is written.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Examples:

```text
ivaldi open "Stand v1.json" "caster.step" name="Caster" turn=90,0,0 at=0,0,0 weight=2.5 --by Dave --why "The caster we buy"
ivaldi open "Stand v2.json" "bracket.dxf" unit=mm plane=top --by Dave --why "The supplier's outline"
```

## ivaldi bought

Move or turn a bought part, name it, or say what it weighs or is made of.

```text
ivaldi bought <design.json> change <name> [name="..."] [at=x,y,z] [turn=x,y,z] [weight=pounds | material="..."] --by "Name" --why "..." [--version v3] [--out file.json]
```

- It takes only what you give it. A weight takes the place of a material, and the other way round; none takes one off, such as weight=none.
- A bought part comes in with ivaldi open. Turn it off or take it out with ivaldi step.
- It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.

Example:

```text
ivaldi bought "Stand v2.json" change "Caster" weight=2.5 --by Dave --why "Weighed one"
```

## ivaldi check

Shows the checks on the design as it is now. Each one says pass, fail, does not apply or not checked, and what was measured. Not checked never means pass. On screen, shop rules have their own list. By command, Ivaldi builds the design and runs every check. N/A means does not apply. SKIP means not checked.

```text
ivaldi check <design.json>
```

- Exit code 0 when every check passes, 1 when any check fails or skips (SKIP fails a release) or a modelled solid or bought part could not be checked (it is named with the reason, and the answer is INCOMPLETE, never a pass) or a step is not built (it is named with the reason), 2 when the design cannot be opened (a refusal).
- It reads only: nothing is recorded.

Example:

```text
ivaldi check "Bed King 80x85 v2.json" --json
```

## ivaldi cutlist

Lists every part with its size, material and count. Covers steel by member and cut, laser parts, straps, wood, hardware and the weight.

```text
ivaldi cutlist <design.json>
```

- Lengths are to the long point, in fractions to 1/16 with the exact decimal in brackets when it is not a sixteenth.
- Every line lists the ids of the parts it counts (see ivaldi parts).

Example:

```text
ivaldi cutlist "Bed King 80x85 v2.json"
```

## ivaldi parts

Lists the parts with their stock and weight. By command, also the part count, total weight and overall size.

```text
ivaldi parts <design.json>
```

- X is the length across, Y the depth (0 at the headboard on a bed), Z the height, floor at 0.

Example:

```text
ivaldi parts "Bed King 80x85 v2.json" --json
```

## ivaldi save

Save one part of a design as a STEP or an STL, one flat face of it as a DXF, or one sketch as a DXF. The design is not changed.

```text
ivaldi save <design.json> part|face|sketch "Name" [--as step|stl] [--face "near"] [--out file]
```

- part saves its exact shape, where it is in the design: a STEP in inches unless --as says stl, which is in millimetres as every STL of ours. face saves a flat outline, true size in inches, with its holes and cut-outs. sketch saves its lines, arcs and circles in inches, without the guide lines.
- face with no --face gives the outline the laser cuts: the same file the shop files have, and the flat pattern of a bent plate. --face takes a face by its name, or top, bottom, front, back, left or right when one flat face looks that way. The answer says from which side it is seen; it is never mirrored. A round or bent face has no flat outline, so it is refused, and the answer lists the flat ones.
- Name is the name of a part, or its number or role from ivaldi parts. When two parts have the name, the answer lists their numbers and saves neither. A word that is the name of one thing and the number of another saves neither too.
- What the shop files refuse is refused here too: a design with a step that is not built, or with a check that is FAIL or SKIP. A sketch needs no checks. A part that is turned off or used up in another is named, with why. A bent plate has no STEP or STL yet.
- It goes beside the design unless --out names another file inside the data folder or the folder this runs in. A file that is there already is never written over. It makes no new version and nothing goes in the job record.

Examples:

```text
ivaldi save "Stand v3.json" part "Side left" --as stl
ivaldi save "Stand v3.json" face "Top"
ivaldi save "Foot v5.json" face "Block" --face front --out "Block front.dxf"
```

## ivaldi shop

Makes the laser files, saw list and drawings. Includes laser DXFs and zip, saw cut list (PDF, page, CSV), cut lists, steel and buy lists, STEP, GLB, shop drawing set and customer approval set (picket and platform beds, consoles, bars, tables and designs drawn from scratch so far). Solids made with Extrude or Revolve are not in these files yet.

```text
ivaldi shop <design.json>[:qty[:tag]] ... --drawn "Name" [--name "Job"] [--subtitle "..."] [--date 12/8/2026] [--saw Name] [--out dir] [--why "..."]
```

- Runs tools/shop-files.ts. Each design is built and checked first: a design with any FAIL or SKIP makes nothing, and the answer names the rules (a skip is a failure). Every option is checked first too.
- Each run goes to a new folder, <out>/<job> - Run <n>/ (out/ in the repo by default), named only once every file is in it: a run never changes an earlier one, and a run that stops part way leaves nothing. Each design, its check and its files are recorded in the job record.
- It takes about a minute or more per job (exact solids, drawings).

Example:

```text
ivaldi shop "Bed Queen v1.json:2:Queens" "Bed King v1.json:1:King" --drawn Claude --name "Codey Gerarden Beds r2"
```

## ivaldi render

Makes finished pictures of the piece. Four pictures for the customer to approve, all to the same scale. They take minutes.

```text
ivaldi render <design.json> [--view iso-left|front|iso-right|back|all] [--width 2400] [--samples N] [--device auto|gpu|cpu] [--out dir]
```

- Use --view to make just one picture.
- Takes tools/render.ts's options, also --preset approval|lit|staged, --frame WxDxH, --look walnut=oak, --mattress and --keep. About 20 seconds a picture at a small size, longer at full size.
- One Blender at a time on this PC: a render that has to wait says what it is waiting for, as it waits, and each picture's line says how long it waited and when the CPU rendered it because the graphics card could not. Ctrl+C stops it and ends Blender.

Example:

```text
ivaldi render "Bed King 80x85 v2.json" --view iso-right
```

## ivaldi price

INTERNAL: cost, price and margin of a design from the dated rates file. Never send it to a customer.

```text
ivaldi price <design.json>[:qty]
```

- The only command that shows money. It says PLACEHOLDER where a rate is not real yet. Where a rate is missing it says INCOMPLETE, names each one, gives no total, price or margin, and exits 1. A modelled solid, or a part from a supplier's file, has no price yet: it is named and the answer is INCOMPLETE the same way.
- Steel is priced on the whole sticks (and strap blanks) the saw list pulls for one piece, not on the length of the cuts.
- Anything with a price on it that leaves the company goes through the quote gate first.

Example:

```text
ivaldi price "Bed King 80x85 v2.json"
```

## ivaldi record

Record a design version, a shop correction, a customer change or a customer approval in the job record, with who and why.

```text
ivaldi record <design|correction|customer-change|approval> <design.json> --by "Name" --why "..." [--set "approval PDF name"]   or   ivaldi record backup
```

- The design version is recorded first (once); a new version also gets its check result recorded.
- An approval is refused while a step of the design is not built. The other kinds are kept all the same, with the check that says it is not whole.
- backup copies every job record, and every kept copy of a file opened from outside, to the company Drive (each is also copied as it is made).
- The job record never keeps money.

Example:

```text
ivaldi record correction "Bed King 80x85 v1 r2.json" --by Brandon --why "Footboard posts 1/8 short"
```

## ivaldi compare

Shows what changed between two versions. Compare settings, named sizes, moved parts, quantity and drawings. See how the changes affect the part count, weight, overall size and checks. See cut list lines added, removed or changed.

```text
ivaldi compare <a.json> <b.json>
```

- a is before, b is after. Both are built and checked. It reads only: nothing is written or recorded.
- Cut-list lines are matched by what they are, how they are cut and where they go: a line whose length or quantity moved is changed; the others are added or removed.
- A named size is told as added, changed, renamed or taken out. One that may be a new size instead of a new name is told as taken out and added.

Example:

```text
ivaldi compare "Bed King 80x85 v1.json" "Bed King 80x85 v2.json" --json
```

## ivaldi history

Everything recorded for a job: each version, check, file set, correction and approval, with who, why and what changed.

```text
ivaldi history <job name | design.json>
```

- The job name is the customer and the job together, as "Codey Gerarden Airbnb beds".

Example:

```text
ivaldi history "Codey Gerarden Airbnb beds"
```

Add `--json` to any command for one JSON object on stdout. Exit code 2 is a refusal in plain words.
