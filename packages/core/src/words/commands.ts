// Command help is kept out of the screen bundle. Shared tools use the screen's entry directly.
// Longer notes, usage and examples stay with the command. The CLI owns all argument handling.
import { toolWords, type Words } from "./tools.ts";

export const answerWords = [
  "Plain words by default; add --json to any command for one JSON object on stdout ({ ok, command, ... }).",
  "Exit code 0: done. Exit code 1: done, but a check failed (or a step is not built, a tool failed, or precedents found nothing).",
  "Exit code 2: refused, with the reason in plain words (in JSON: ok false and refusal). Fix what it names and run again.",
];

export interface CommandWords {
  tool: Words;
  usage: string;
  details: string[];
  examples: string[];
}

const WHO = 'It records the new version in the job record with --by (who) and --why (the reason, in a few words); both are required.';

// What every command that makes a solid says too.
const SOLID = [
  "Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). How far, how deep, a radius, an angle or a wall also takes a formula with the design's named sizes, which is kept as typed so the part follows the size. A sketch's shapes and places take plain numbers.", // CAD: how a size is typed
  "The solid modeller tries the change before it is saved. What it cannot build, or a change that stops another step from building, is refused: the answer names the step and why, and nothing is written.",
  "The answer gives each solid's volume, weight and size, before and after, with the count of parts and the checks.",
  "change takes only what you give it, and name= renames it. remove is refused while another step is made from it. ivaldi step turns it off, moves it or lists the steps.",
  WHO,
];
const SOLID_MATERIAL = "material= is what a new part is made of, from the list on screen: steel (unless given), aluminum, pine, black walnut, red oak, white oak, sugar maple, stainless steel or brass. Brass has no known weight yet, and the answer says so."; // CAD: the names of core SOLID_MATERIALS
const BOX_FIRST = "It works on a plain box that nothing has rounded, beveled, cut or drilled yet. For more than one of these on one part, make the box twice, round one and bevel the other, keep what the two share with ivaldi combine op=intersect, and drill it last.";

export const commandEntries = {
  help: {
    tool: toolWords.help,
    usage: "ivaldi help [command]",
    details: [],
    examples: ["ivaldi help", "ivaldi help set"],
  },
  templates: {
    tool: { name: "Templates", line: "List the templates and their settings. See the kind, default and allowed values for each setting." },
    usage: "ivaldi templates [template]",
    details: [
      "Kinds: inches (24, 24-1/2 or 24.5), count (a whole number), choice (one of the allowed values), list (JSON text, as bays=[{\"w\":12.5},{\"w\":18}]), yes/no (yes or no), yes/no/list (yes, no or a list as JSON, as dividers=[3,4]) and text.", // CAD: examples of how to write a size
      "A bed needs size and finish; a console needs W, D, H, bays and back. Every other setting falls back to its default.",
      "Some bed defaults depend on the size (shown per size). What a template does not build yet is listed and refused in plain words.",
    ],
    examples: ["ivaldi templates", "ivaldi templates bed.platform@1 --json"],
  },
  rules: {
    tool: { name: "Shop rules", line: "Whose rules are on, and a shop's own: check a rule file, load it, draft a change, approve it, see its history." },
    usage: 'ivaldi rules [check <file> | load <file> | built-in | draft TOE=3 | drafts | show <draft, number or rule> | approve <draft> | history [number or rule]] [--by "Name"] [--why "..."]',
    details: [
      "ivaldi rules                                       whose rules are on",
      "ivaldi rules check <file>                          what is wrong with a rule file and on which line, or what it would change",
      "ivaldi rules load <file> --by --why                put a shop's file on (asks you to type its id)",
      "ivaldi rules built-in --by --why                   go back to the built-in rules (asks you to type built-in)",
      "ivaldi rules draft <NUMBER>=<value> --by --why     ask for a change of one number; =waiting when it is not known yet",
      "ivaldi rules draft <rule>=on|off --by --why        ask for a rule to be turned on or off",
      "ivaldi rules drafts                                the changes asked for and not approved",
      "ivaldi rules show <draft number, NUMBER or rule>   a draft beside what is on now, or what a rule is now",
      "ivaldi rules approve <draft number> --by           put a draft on (asks you to type the rule's code)",
      "ivaldi rules history [NUMBER or rule]              every change: from, to, who, when, why",
      "A draft does nothing until a person approves it. Only a person puts rules on: load, built-in and approve need someone typing at a terminal, and the AI connector has none of the three.",
      "This does not stop an AI that can run commands on this computer as you. It can open a terminal or change the files itself, so give such an AI its own login if that matters.",
      "While a shop's own rules are on, every answer of the ivaldi command ends with whose they are; with the built-in ones it says nothing more. The screen builds by the built-in rules until step AI3b, and the connector builds nothing until then.",
      "Money never goes in a rule file.",
    ],
    examples: ["ivaldi rules", 'ivaldi rules draft TOE=3 --by Dave --why "The floor is not level"', "ivaldi rules approve 1 --by Dave"], // CAD: example commands
  },
  precedents: {
    tool: { name: "Past work", line: "What Gerarden has already built of a type: name, type, size, date, status and where its files are.", more: "Run it before designing anything new." }, // CAD: the name of the precedent library's shop
    usage: 'ivaldi precedents [type words] [--type "type"] [--text "words"] [--size 82 | --near design.json] [--all]',
    details: [
      "Reads the design agent's precedent index, shop drawing library and geometry digest where they live (the folder in IVALDI_PRECEDENTS, else Documents/codeBase/gfd-design-agent in the user's own folder, else the private copy kept in the repo). Nothing is copied into Ivaldi.",
      "Search by furniture type, not by customer name: the customer is rarely what you know. Words in the piece name or its type count most, then the features and size, then the customer.",
      "--text keeps only the pieces with every one of those words somewhere in their entry (a customer, a wood, a feature).",
      "--size 82 lists the builds nearest 82 inches overall first. --near design.json takes the type from the design's template and lists the builds nearest its overall size first. Type always comes before size.",
      "Shows the best 12; --all shows every match. The status says whether a piece is a house standard, a client piece or a document.",
      "Exit code 1 when nothing is found. That is an answer, not a dead end: say you checked and found none, then use the house design for the type.",
      "The index is a pointer, not the spec: open the full entry before drawing.",
    ],
    examples: ["ivaldi precedents console --size 82", 'ivaldi precedents --near "Bed King 80x85 v1.json" --json', 'ivaldi precedents --type bed --text "Client H"'],
  },
  new: {
    tool: toolWords.new,
    usage: 'ivaldi new <template> --param name=value ... --customer "..." --job "..." --item "..." --by "Name" --why "..." [--version v1] [--qty 1] [--source "where the sizes came from"] [--out file.json]',
    details: [
      "Only the settings given are stored; the template fills in the rest from its defaults.",
      "The design is built and checked before anything is written; a design the template refuses is never written.",
      "Without --out the file goes to <data>/designs/<customer>/<job>/<item> <version>.json (data is IVALDI_DATA, else data/ in the repo).",
      "A file that already exists is never written over. --out must be a .json file inside the data folder or the folder the command runs in.",
      "Customer, job, item and version become file names: no / \ : * ? \" < > |, no line break, no em dash, and no space or dot at either end.",
      WHO.replace("the new version", "the first version"),
    ],
    examples: ['ivaldi new bed.picket@1 --param size=king --param finish=gold-satin --customer "Codey Gerarden" --job "Airbnb beds" --item "Bed King 80x85" --by Claude --why "From Codey\'s sketch"'], // CAD: example command
  },
  set: {
    tool: { name: "Change settings", line: "Change settings of a design and write the result as the next version, beside the old one." },
    usage: 'ivaldi set <design.json> name=value ... [--material "Solid=aluminum"] --by "Name" --why "..." [--version v2] [--out file.json]',
    details: [
      '--material "Block=aluminum" says what a modelled solid is made of (once for each solid; steel when none is given). It weighs by that material; one with no known density shows no weight and says so, and in the data weightLb is null, for it and for the whole, with notWeighed saying which and why.',
      "The next version keeps the job's own style: v1 becomes v2, v1 r2 becomes v1 r3, Rev5 becomes Rev6, and goes on past any version already in the job record, so two changes from v1 make v2 and v3. --version names it yourself; a name already recorded as a different design is refused.",
      "The old file is never changed. Without --out the new one is written beside it as <item> <version>.json.",
      "The new version is built first; a change the template refuses writes nothing. Changing nothing is refused.",
      WHO,
    ],
    examples: ['ivaldi set "Bed King 80x85 v1.json" foot_h=26 --by Dave --why "Customer wants a taller footboard"'],
  },
  override: {
    tool: { name: "Move a template part", line: "Move one part from where the template puts it, as a named edit with a reason; take one back out; or list them.", more: "Each edit is a new version and goes through every check." },
    usage: 'ivaldi override <design.json> add <part> --move x,y,z --why "..." --by "Name" [--force] [--version v2] [--out file.json]   or   ivaldi override <design.json> remove <part> --why "..." --by "Name"   or   ivaldi override <design.json> list',
    details: [
      "<part> is the part's role (slat.2, footboard.post.L) or its full name: see ivaldi parts --json.",
      "--move is how far to move it, in inches along X (length), Y (depth: 0 at the front, which is the headboard on a bed) and Z (up), as 0,1,0 or 0,0,-1/8.", // CAD: example of a move in inches
      "One override per part. To change one, remove it, then add the new one.",
      "The overrides are stored in the design file, each with its why. The parts are still built from the template first, then moved.",
      "The new version is built and checked before anything is written. An edit that makes a check fail that passed before is refused and nothing is written. --force writes it anyway (exit code 1), and the failed check goes in the job record with it.",
      "The old file is never changed. The next version is named as set names it.",
      WHO,
    ],
    examples: ['ivaldi override "Bed King 80x85 v2.json" add slat.2 --move 0,1,0 --why "Clear the headboard bolt" --by Brandon', 'ivaldi override "Bed King 80x85 v3.json" list'], // CAD: example commands
  },
  plate: {
    tool: toolWords.plate,
    usage: 'ivaldi plate <design.json> add|change|remove <name> [stock="..."] [plane=front|top|side] [at=x,y,z] [w=size] [h=size] [r=size] [--hole x,y,size]... [--slot x,y,long,wide[,r]]... [--notch edge,at,wide,deep]... [--corner x,y[,r]]... --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "<name> is the plate's name: it goes on the cut list and the laser file, and no two steps may share it.",
      "add needs stock, at, w and h. plane is front (unless given), top or side; at is the plate's lower left corner as X,Y,Z; w is across and h is up.",
      "Sizes are inches (12, 12-1/2 or 12.5, at most four decimals) or a formula with the design's named sizes, which is kept as typed so the plate follows the size.", // CAD: how a size is typed
      "Holes, slots and notches are placed from the plate's own lower left corner. --hole is its middle and size across. --slot is its middle, length and width: round ends unless r is given, and r=0 is a square cut-out. --notch is an edge (bottom, right, top or left), how far along it, how wide and how deep. --corner draws the outline corner by corner.",
      "Also: r= corner radius (0 unless given), chamfer=, toward=yes (the thickness toward you), grain= (a wood panel), finish=, color=, assembly=.",
      "change takes only what you give it, and name= renames it. A --hole list given with change is the plate's whole list of holes afterwards (the same for --slot, --notch and --corner). holes=none, slots=none, notches=none and corners=none take them all off.",
      "remove is refused while another step is made from the plate.",
      "Something that cannot be built, such as a hole off the plate or a name used twice, is refused in plain words and nothing is written.",
      WHO,
    ],
    examples: [
      'ivaldi plate "Stand v1.json" add "Top" stock="plate 1/4" plane=top at=0,0,30 w=24 h=18 --hole 2,2,3/8 --hole 22,16,3/8 --by Dave --why "The top plate"', // CAD: an example line
      'ivaldi plate "Stand v2.json" change "Top" --slot 12,9,4,1/2 --by Dave --why "A cable slot"', // CAD: an example line
    ],
  },
  member: {
    tool: toolWords.member,
    usage: 'ivaldi member <design.json> add|change|remove <name> [stock="..."] [from=x,y,z] [to=x,y,z] [ends="from,to"] [turn=0|90|180|270] --by "Name" --why "..." [--version v3] [--out file.json]   or   ivaldi member <design.json> frame <name> stock="..." [plane=front|top|side] at=x,y,z w=size h=size --by "Name" --why "..."',
    details: [
      "<name> goes on the cut list, and no two steps may share it. add needs stock, from and to: the two ends of its centre line as X,Y,Z.",
      'ends= is how the from end and then the to end are cut, each "square" or "45 long top", "45 long bottom", "45 long left" or "45 long right" (the side with the long point): ends="45 long top,square".', // CAD: the mitre's own name
      "turn= turns it about its own line a quarter at a time. Also finish=, color=, assembly= (none takes one off), and name= with change renames it.",
      "frame makes four tubes named <name> Bottom, Top, Left and Right, mitred at the corners with the long points outside, as the Frame form on screen does. Change them one at a time.",
      "Something that cannot be built, such as a name used twice or a tube too short for its mitres, is refused in plain words and nothing is written.",
      WHO,
    ],
    examples: [
      'ivaldi member "Stand v1.json" add "Rail" stock="tube 1x1 16ga" from=0,0,0 to=24,0,0 ends="45 long top,square" --by Dave --why "A rail"', // CAD: an example line
      'ivaldi member "Stand v2.json" frame "Side" stock="tube 1x1 16ga" at=0,0,0 w=18 h=30 --by Dave --why "A side frame"', // CAD: an example line
    ],
  },
  flange: {
    tool: toolWords.flange,
    usage: 'ivaldi flange <design.json> add|change|remove <name> [plate="..."] [edge=bottom|right|top|left] [height=size] [angle=degrees] [way=up|down] [from=size] [to=size] [--hole x,y,size]... [--slot x,y,long,wide[,r]]... --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "add needs plate= (a rectangular steel plate drawn earlier, with square corners and any notches on free edges), edge= and height=. An edge holds one flange.",
      "edge= is as you look at the plate on its plane, with its lower left corner at at=. up bends toward you as you look at that plane (up on top, to the front on front, to the right on side) and down away from you.",
      "On a flange --hole and --slot use x along the edge from its original start (the direction of from=), y up the outside leg from the virtual sharp. Slot length runs along the edge. Each list replaces that kind of cut. Before removing the flange, clear its cuts. Use holes=none or slots=none on the command line. In the connector send an empty list for holes or slots.",
      "height= is the outside size of the leg, from the plate's face on the outside of the bend to the leg's end. The plate's own w= and h= are its outside size with the edges bent square.",
      "angle= is degrees from flat: 90 is square (unless given), less is short of it, more leans back over the plate, from 1 to 135.", // CAD: degrees
      "from= and to= stop the flange short of the start and the end of its edge, going round the plate the way a clock does not: left to right along the bottom, up the right, right to left along the top, down the left. Left out or 0, it runs to the corner.",
      "height=, angle=, from= and to= take inches (degrees for the angle) or a formula with the design's named sizes, which is kept as typed so the flange follows the size.",
      "The inside radius and the K factor come from the bend table, by the plate's steel and thickness, and cannot be typed. Reliefs are cut one thickness wide, and a round one where two flanges meet at a corner.",
      "The answer gives the flat the plate is cut from, before and after: its size, its weight, and each fold line with its way and angle from the flat's lower left corner. The cut list and the laser file have the same numbers.",
      "change takes only what you give it, and name= renames it. remove makes the edge flat again. ivaldi step turns a flange off, moves it or lists the steps.",
      "A flange that cannot be bent or cut is refused in plain words with the change that would build, when there is one, and nothing is written.",
      WHO,
    ],
    examples: [
      'ivaldi flange "Tray v2.json" add "Front lip" plate="Base" edge=bottom height=2 --by Dave --why "A lip at the front"', // CAD: an example line
      'ivaldi flange "Tray v3.json" change "Front lip" angle=75 --by Dave --why "Lean it out"', // CAD: an example line
    ],
  },
  step: {
    tool: { name: "Drawn steps", line: "List the drawn steps, move one earlier or later, turn one off or on, or take one out." },
    usage: 'ivaldi step <design.json> list   or   ivaldi step <design.json> earlier|later|off|on|remove <name> --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "Drawn steps are plates, members and frames' tubes, sketches, solids, holes, flanges and the rest, in the order they are built. list shows each with whether it builds; --json gives what each one holds.",
      "A step does not move above one it is made from, or below one made from it.",
      "remove is refused while another step is made from it.",
      "earlier, later, on and remove are refused when a step that built before would no longer build: the answer names it and why, and nothing is written. on is refused too when the step itself does not build; one that waits on a step still off may be turned on.",
      WHO,
    ],
    examples: ['ivaldi step "Stand v3.json" list', 'ivaldi step "Stand v3.json" off "Rail" --by Dave --why "Try it without the rail"'],
  },
  size: {
    tool: { name: "Change a named size", line: "List the named sizes and what uses each, add or change one, or take one out." },
    usage: 'ivaldi size <design.json> list   or   ivaldi size <design.json> add|change|remove <name> [value=size] [note="..."] [name=new] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "A named size can stand in any size of a plate or a member, any solid step (how far, how deep, a radius, an angle, a wall), a flange and a template's settings. Change it and everything that uses it follows, in one new version. A sketch's own sizes take plain numbers.",
      "<name> is letters, digits and underscores, starting with a letter. Capitals do not count, and no two named sizes may share one, nor may one have the name of a template setting.",
      'value= is inches (12, 12-1/2 or 12.5, at most four decimals) or a formula with other named sizes and settings, such as value="deck / 2 - 1", which is kept as typed. add needs it. note= is a few words about it.', // CAD: how a size is typed
      "change takes only what you give it. name= renames it, and every formula that uses it follows.",
      "remove is refused while anything uses it, also a step that is turned off, and the answer names what does.",
      "A value that a part, a solid or the template cannot be built with is refused: the answer names the part and why, and nothing is written.",
      "When the solid modeller does not start, no solid can be tried, so the change is saved and the answer names every solid that is not checked.",
      WHO,
    ],
    examples: [
      'ivaldi size "Stand v3.json" list',
      'ivaldi size "Stand v3.json" add deck value=24 --by Dave --why "The top and the rails share it"', // CAD: an example line
      'ivaldi size "Stand v4.json" change deck value=30 --by Dave --why "A wider stand"', // CAD: an example line
    ],
  },
  sketch: {
    tool: { name: "Sketch shapes", line: "Draws rectangles, circles, slots and polygons on a plane, for a solid to be made from.", more: "Each size typed is kept, so nothing in the sketch is loose." },
    usage: 'ivaldi sketch <design.json> add|change|remove <name> [plane=top|front|side] [at=x,y,z] [--rect x,y,wide,high]... [--circle x,y,size]... [--slot x,y,long,wide]... [--polygon x,y,sides,size]... --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "add needs plane= and one shape or more. at= is the sketch's zero point as X,Y,Z (0,0,0 unless given): plane=top at=0,0,30 is a sketch 30 inches up.", // CAD: an example of a place
      "In the sketch x is across and y is up: X and Y on top, X and Z on front, Y and Z on side. Every shape is placed from the zero point.",
      "--rect is its lower left corner, how wide and how high. --circle is its middle and size across. --slot is its middle, its whole length and its width, with round ends (a width more than the length stands it up). --polygon is its middle, 3 to 12 sides, and the size across the circle its corners stand on, with one side level at the bottom.",
      "A shape inside another one is a hole in it. The circles of a sketch are also what ivaldi hole drills.",
      "Sizes are inches (12, 12-1/2 or 12.5, at most four decimals). A named size does not work inside a sketch yet.", // CAD: how a size is typed
      "change takes only what you give it, and name= renames it. Shapes given with change are all the sketch's shapes afterwards. Everything made from the sketch follows; one that would no longer build is refused.",
      "remove is refused while a step is made from the sketch.",
      WHO,
    ],
    examples: [
      'ivaldi sketch "Foot v1.json" add "Outline" plane=top --rect 0,0,6,4 --circle 3,2,1/2 --by Dave --why "The foot"', // CAD: an example line
      'ivaldi sketch "Foot v2.json" change "Outline" --rect 0,0,8,4 --circle 4,2,1/2 --by Dave --why "A longer foot"', // CAD: an example line
    ],
  },
  extrude: {
    tool: toolWords.extrude,
    usage: 'ivaldi extrude <design.json> add|change|remove <name> [sketch="..."] [distance=size] [way=away|toward|both] [op=new|join|cut|intersect] [into="..."] [material=...] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "add needs sketch= and distance=. op=new (unless given) makes a new part; join adds to the part into= names, cut takes out of it.",
      "op=intersect, with add only, keeps what the new shape and the part into= names share. It makes two steps: the new shape, and the Combine that crosses them.",
      "way= is seen from the side the plane is named for: toward you (up on top, to the front on front, to the right on side), away from you, or half each way (both). Left out, a new part, a join or an intersect goes out of what the sketch is drawn on and a cut goes into it, as on screen: toward you and away from you for a sketch made with ivaldi sketch or ivaldi open. A sketch opened from a DXF before December 25 2026 keeps its old way: a new part goes away from you and a cut toward you.",
      "change keeps the way it goes, and half each way stays half each way. Only turning a part or a join into a cut, or a cut into one of those, makes the way as for a new one, and the answer says so when it changed.",
      SOLID_MATERIAL,
      ...SOLID,
    ],
    examples: [
      'ivaldi extrude "Foot v2.json" add "Block" sketch="Outline" distance=1 material=aluminum --by Dave --why "The foot"', // CAD: an example line
      'ivaldi extrude "Foot v4.json" add "Pocket" sketch="Pocket outline" distance=1/4 op=cut into="Block" --by Dave --why "Room for the pad"', // CAD: an example line
    ],
  },
  revolve: {
    tool: toolWords.revolve,
    usage: 'ivaldi revolve <design.json> add|change|remove <name> [sketch="..."] [axis=x|y] [angle=degrees] [op=new|join|cut|intersect] [into="..."] [material=...] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "add needs sketch= and axis=: x is the line across through the sketch's zero point, y the line up through it. The outline may touch the line and may not cross it.",
      "angle= is how far it turns in degrees, more than 0 and at most 360 (all the way round unless given).", // CAD: degrees
      "op= and into= are as for ivaldi extrude: a new part, or joined to, cut from or crossed with one that is there.",
      SOLID_MATERIAL,
      ...SOLID,
    ],
    examples: ['ivaldi revolve "Knob v2.json" add "Knob" sketch="Half outline" axis=y --by Dave --why "The knob"'],
  },
  hole: {
    tool: toolWords.hole,
    usage: 'ivaldi hole <design.json> add|change|remove <name> [sketch="..."] [into="..."] [depth=through|size] [counterbore=across,deep|none] [countersink=across[,degrees]|none] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "add needs sketch=, whose circles give the middle and size of each hole, and into=, the part to drill.",
      "depth= is through (unless given) or inches from the sketch's plane, going away from you as the plane is seen: down on top, to the back on front, to the left on side. So put the sketch on the face to drill, such as at=0,0,1 for a block 1 inch high.", // CAD: an example of a place
      "counterbore=1,1/4 gives every hole of the step a wider top with a flat bottom, 1 in across and 1/4 deep, for a bolt head. countersink=1 gives it one with sloped sides, 1 in across at the face, for a flat head screw: 82 degrees unless you give another from 60 to 120, as countersink=1,90. A hole takes one of the two, and none takes it off.", // CAD: examples, and the range core COUNTERSINK has
      "Draw the sketch on the face the screw goes in at: the wider top starts there. A top is refused when the sketch is off that face, which a new thickness can do, when the top runs over an edge, and when it runs into the one beside it.",
      "A row or a mirror of holes made on screen is kept when the hole is changed; neither can be typed yet.",
      ...SOLID,
    ],
    examples: ['ivaldi hole "Foot v4.json" add "Bolt hole" sketch="Bolt" into="Block" --by Dave --why "The bolt"'],
  },
  fillet: {
    tool: toolWords.fillet,
    usage: 'ivaldi fillet <design.json> add|change|remove <name> [into="..."] [edges=X|Y|Z] [r=size] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: ["add needs into= (the part), edges= (the four edges that run along X, Y or Z) and r= (the radius).", BOX_FIRST, ...SOLID],
    examples: ['ivaldi fillet "Foot v3.json" add "Round corners" into="Block" edges=Z r=1/2 --by Dave --why "No sharp corners"'], // CAD: an example line
  },
  chamfer: {
    tool: toolWords.chamfer,
    usage: 'ivaldi chamfer <design.json> add|change|remove <name> [into="..."] [edges=X|Y|Z] [d=size] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: ["add needs into= (the part), edges= (the four edges that run along X, Y or Z) and d= (how far along each face the corner is cut off, at 45 degrees).", BOX_FIRST, ...SOLID], // CAD: the angle of a chamfer
    examples: ['ivaldi chamfer "Foot v3.json" add "Bevel" into="Block" edges=X d=1/8 --by Dave --why "Room for the weld"'], // CAD: an example line
  },
  shell: {
    tool: toolWords.shell,
    usage: 'ivaldi shell <design.json> add|change|remove <name> [into="..."] [open=top|bottom|front|back|left|right] [thickness=size] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: ["add needs into= (the part), open= (the face that is left open) and thickness= (the wall). The outside keeps its size.", "It works on a plain box made with Extrude that no other step has changed: hollow it first, then drill it or cut it.", ...SOLID],
    examples: ['ivaldi shell "Tray v3.json" add "Hollow" into="Block" open=top thickness=1/8 --by Dave --why "A tray"'], // CAD: an example line
  },
  combine: {
    tool: toolWords.combine,
    usage: 'ivaldi combine <design.json> add|change|remove <name> [op=join|cut|intersect] [into="..."] [tool="..."] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "add needs op=, into= (the part that is kept, under its own name) and tool= (the part that is used up). join makes the two one, cut takes the tool's shape out, intersect keeps only what they share.",
      "Two parts that are joined must be the same material.",
      ...SOLID,
    ],
    examples: ['ivaldi combine "Foot v5.json" add "One piece" op=join into="Block" tool="Post" --by Dave --why "Welded and ground"'],
  },
  open: {
    tool: { name: "Open a STEP or DXF", line: "Open a supplier's STEP file into a design as a bought part with its real shape, or a DXF as a sketch that can be edited." },
    usage: 'ivaldi open <design.json> <file.step|file.dxf> [name="..."] [unit=in|ft|mm|cm|m] [at=x,y,z] [turn=x,y,z] [weight=pounds | material="..."] [plane=front|top|side] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "It says the outside size in inches, the unit the file is drawn in, and what was left out, each kind counted. A file that names no unit, or whose unit's name and length do not agree (it says metres and makes each 25.4 mm), is refused until you type unit=; one that names two is refused. A unit whose name is not known here goes by the length the file gives it, and the answer says that length.", // CAD: an example
      "A STEP comes in as a bought part: one line with its count among the bought items, never cut and never in the laser files. at= is where the front left bottom corner of its outside box goes, after the turn; without it, the part is where the file has it. turn= is degrees about X, then Y, then Z: many suppliers draw with Y up, and turn=90,0,0 stands those up.",
      "weight= is pounds each. material= works the weight out from the part's real volume (steel, aluminum, stainless steel, pine and the other woods). With neither, its weight is not known, and the total says it is of the parts that are weighed, and how many are not.",
      "A DXF comes in as a sketch on plane= (front unless given) with its corner at at=. Lines, arcs, circles and polylines come in; text, hatches, splines and the rest are left out and counted.",
      "A copy of the file is kept in the data folder under its fingerprint, and the design names it, so the first file may be deleted. Moving a design to another computer, take that copy along: without it the part is named as missing and nothing else changes.",
      "The checks try a bought part's real shape against the parts and solids around it. A body of over 1000 faces is not tried, nor is anything left when the tries pass 15 seconds, nor a part with a bad surface: it reads as not checked, with the reason, never as a pass.", // CAD: the limits of server solid-checks.ts
      "A link may be given, as long as it ends at an ordinary file. A folder, a pipe or a device is refused.",
      "At most 10 MB; a STEP of 3000 faces and 200 solids, a DXF of about 300 joined lines or 200 circles; and 10 seconds. A file that is over, broken, cut off or not what its name says is refused in plain words and nothing is written.", // CAD: the limits of brep step-in.ts and dxf-in.ts
      WHO,
    ],
    examples: [
      'ivaldi open "Stand v1.json" "caster.step" name="Caster" turn=90,0,0 at=0,0,0 weight=2.5 --by Dave --why "The caster we buy"', // CAD: an example line
      'ivaldi open "Stand v2.json" "bracket.dxf" unit=mm plane=top --by Dave --why "The supplier\'s outline"',
    ],
  },
  bought: {
    tool: { name: "Bought part", line: "Move or turn a bought part, name it, or say what it weighs or is made of." },
    usage: 'ivaldi bought <design.json> change <name> [name="..."] [at=x,y,z] [turn=x,y,z] [weight=pounds | material="..."] --by "Name" --why "..." [--version v3] [--out file.json]',
    details: [
      "It takes only what you give it. A weight takes the place of a material, and the other way round; none takes one off, such as weight=none.",
      "A bought part comes in with ivaldi open. Turn it off or take it out with ivaldi step.",
      WHO,
    ],
    examples: ['ivaldi bought "Stand v2.json" change "Caster" weight=2.5 --by Dave --why "Weighed one"'], // CAD: an example line
  },
  check: {
    tool: toolWords.checks,
    usage: "ivaldi check <design.json>",
    details: [
      "Exit code 0 when every check passes, 1 when any check fails or skips (SKIP fails a release) or a modelled solid or bought part could not be checked (it is named with the reason, and the answer is INCOMPLETE, never a pass) or a step is not built (it is named with the reason), 2 when the design cannot be opened (a refusal).",
      "It reads only: nothing is recorded.",
    ],
    examples: ['ivaldi check "Bed King 80x85 v2.json" --json'],
  },
  cutlist: {
    tool: toolWords.cutlist,
    usage: "ivaldi cutlist <design.json>",
    details: ["Lengths are to the long point, in fractions to 1/16 with the exact decimal in brackets when it is not a sixteenth.", "Every line lists the ids of the parts it counts (see ivaldi parts)."], // CAD: cut list precision
    examples: ['ivaldi cutlist "Bed King 80x85 v2.json"'],
  },
  parts: {
    tool: toolWords.parts,
    usage: "ivaldi parts <design.json>",
    details: ["X is the length across, Y the depth (0 at the headboard on a bed), Z the height, floor at 0."],
    examples: ['ivaldi parts "Bed King 80x85 v2.json" --json'],
  },
  save: {
    tool: { name: "Save one part", line: "Save one part of a design as a STEP or an STL, one flat face of it as a DXF, or one sketch as a DXF.", more: "The design is not changed." },
    usage: 'ivaldi save <design.json> part|face|sketch "Name" [--as step|stl] [--face "near"] [--out file]',
    details: [
      "part saves its exact shape, where it is in the design: a STEP in inches unless --as says stl, which is in millimetres as every STL of ours. face saves a flat outline, true size in inches, with its holes and cut-outs. sketch saves its lines, arcs and circles in inches, without the guide lines.",
      "face with no --face gives the outline the laser cuts: the same file the shop files have, and the flat pattern of a bent plate. --face takes a face by its name, or top, bottom, front, back, left or right when one flat face looks that way. The answer says from which side it is seen; it is never mirrored. A round or bent face has no flat outline, so it is refused, and the answer lists the flat ones.",
      "Name is the name of a part, or its number or role from ivaldi parts. When two parts have the name, the answer lists their numbers and saves neither. A word that is the name of one thing and the number of another saves neither too.",
      "What the shop files refuse is refused here too: a design with a step that is not built, or with a check that is FAIL or SKIP. A sketch needs no checks. A part that is turned off or used up in another is named, with why. A bent plate has no STEP or STL yet.",
      "It goes beside the design unless --out names another file inside the data folder or the folder this runs in. A file that is there already is never written over. It makes no new version and nothing goes in the job record.",
    ],
    examples: [
      'ivaldi save "Stand v3.json" part "Side left" --as stl',
      'ivaldi save "Stand v3.json" face "Top"',
      'ivaldi save "Foot v5.json" face "Block" --face front --out "Block front.dxf"',
    ],
  },
  shop: {
    tool: toolWords.shopfiles,
    usage: 'ivaldi shop <design.json>[:qty[:tag]] ... --drawn "Name" [--name "Job"] [--subtitle "..."] [--date 12/8/2026] [--saw Name] [--out dir] [--why "..."]', // CAD: example date
    details: [
      "Runs tools/shop-files.ts. Each design is built and checked first: a design with any FAIL or SKIP makes nothing, and the answer names the rules (a skip is a failure). Every option is checked first too.",
      "Each run goes to a new folder, <out>/<job> - Run <n>/ (out/ in the repo by default), named only once every file is in it: a run never changes an earlier one, and a run that stops part way leaves nothing. Each design, its check and its files are recorded in the job record.",
      "It takes about a minute or more per job (exact solids, drawings).",
    ],
    examples: ['ivaldi shop "Bed Queen v1.json:2:Queens" "Bed King v1.json:1:King" --drawn Claude --name "Codey Gerarden Beds r2"'], // CAD: example command
  },
  render: {
    tool: toolWords.renders,
    usage: "ivaldi render <design.json> [--view iso-left|front|iso-right|back|all] [--width 2400] [--samples N] [--device auto|gpu|cpu] [--out dir]",
    details: [
      "Use --view to make just one picture.",
      "Takes tools/render.ts's options, also --preset approval|lit|staged, --frame WxDxH, --look walnut=oak, --mattress and --keep. About 20 seconds a picture at a small size, longer at full size.",
      "One Blender at a time on this PC: a render that has to wait says what it is waiting for, as it waits, and each picture's line says how long it waited and when the CPU rendered it because the graphics card could not. Ctrl+C stops it and ends Blender.",
    ],
    examples: ['ivaldi render "Bed King 80x85 v2.json" --view iso-right'],
  },
  record: {
    tool: { name: "Job record", line: "Record a design version, a shop correction, a customer change or a customer approval in the job record, with who and why." },
    usage: 'ivaldi record <design|correction|customer-change|approval> <design.json> --by "Name" --why "..." [--set "approval PDF name"]   or   ivaldi record backup',
    details: [
      "The design version is recorded first (once); a new version also gets its check result recorded.",
      "An approval is refused while a step of the design is not built. The other kinds are kept all the same, with the check that says it is not whole.",
      "backup copies every job record, and every kept copy of a file opened from outside, to the company Drive (each is also copied as it is made).",
    ],
    examples: ['ivaldi record correction "Bed King 80x85 v1 r2.json" --by Brandon --why "Footboard posts 1/8 short"'], // CAD: example command
  },
  compare: {
    tool: toolWords.changed,
    usage: "ivaldi compare <a.json> <b.json>",
    details: [
      "a is before, b is after. Both are built and checked. It reads only: nothing is written or recorded.",
      "Cut-list lines are matched by what they are, how they are cut and where they go: a line whose length or quantity moved is changed; the others are added or removed.",
      "A named size is told as added, changed, renamed or taken out. One that may be a new size instead of a new name is told as taken out and added.",
    ],
    examples: ['ivaldi compare "Bed King 80x85 v1.json" "Bed King 80x85 v2.json" --json'],
  },
  history: {
    tool: { name: "Job history", line: "Everything recorded for a job: each version, check, file set, correction and approval, with who, why and what changed." },
    usage: 'ivaldi history <job name | design.json>',
    details: ['The job name is the customer and the job together, as "Codey Gerarden Airbnb beds".'], // CAD: example job name
    examples: ['ivaldi history "Codey Gerarden Airbnb beds"'], // CAD: example command
  },
} satisfies Record<string, CommandWords>;
