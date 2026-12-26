
/* ---------- 19. Help: one list feeds the small cards and the help pages ---------- */
S.tips = true; S.help = null;
const iso = (x, y, z = 0) => [120 + (x - y) * 9.5, 74 + (x + y) * 4.6 - z * 10], ip = (...p) => p.map((q) => pt(iso(...q))).join("L");
const ibox = (x, y, z, w, d, h, c = "") => `<path class="t ${c}" d="M${ip([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])}Z"/><path class="s ${c}" d="M${ip([x, y + d, z], [x, y + d, z + h], [x + w, y + d, z + h], [x + w, y + d, z])}Z"/><path class="s2 ${c}" d="M${ip([x + w, y, z], [x + w, y, z + h], [x + w, y + d, z + h], [x + w, y + d, z])}Z"/>`;
const flat = (x, y, w, d, z = 0, c = "k") => `<path class="${c}" d="M${ip([x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z])}Z"/>`, oval = (x, y, z, r = 1, c = "k") => { const p = iso(x, y, z); return `<ellipse class="${c}" cx="${p[0]}" cy="${p[1]}" rx="${r * 13}" ry="${r * 6.4}"/>`; };
const arr = (a, b) => { const p = iso(...a), q = iso(...b), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; return `<path class="a" d="M${pt(p)}L${pt(q)}M${pt([q[0] - u[0] * 8 - u[1] * 5, q[1] - u[1] * 8 + u[0] * 5])}L${pt(q)}L${pt([q[0] - u[0] * 8 + u[1] * 5, q[1] - u[1] * 8 - u[0] * 5])}"/>`; };
const txt = (x, y, s) => `<text x="${x}" y="${y}">${s}</text>`, lines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(""), sheetPic = (b) => `<path class="t" d="M60 12h120v96H60z"/>${b}`, G0 = flat(-6, -5, 12, 10, 0, "g");
const SOON = {}; // what a quiet thing's card says when it is more than "not in this mock-up"
// id: [one plain sentence, the picture, how to do it, one more thing worth knowing]
const HELP = {
  plane: ["Starts a drawing on Ground, Front, Right or any flat face.", ibox(-4, -3, 0, 8, 6, 1.5) + flat(-3, -2, 6, 4, 1.5), ["Choose Sketch, then pick one of the three planes or a flat face.", "The view turns to face it.", "Draw, type the sizes, then finish."], "X and Y are measured from the lower left corner of the face, or from zero on a plane."],
  rect: ["Draws a rectangle from one corner to the other.", G0 + flat(-4, -3, 8, 6) + arr([-4, -3], [4, 3]), ["Press R.", "Click the first corner, or press and drag to the far one.", "Type the width, Tab, the other size, Enter."], "A size you type is locked. A size you only drag stays loose until you type it."],
  circle: ["Draws a circle from its middle.", G0 + oval(0, 0, 0, 3), ["Press C.", "Click the middle, or press there and drag out.", "Type the diameter, Enter."], "A circle inside another shape becomes an opening when you extrude."],
  line: ["Draws straight lines, one after the other.", G0 + `<path class="k" d="M${ip([-4, 3], [-2, -3], [4, -2], [2, 3])}"/>`, ["Press L.", "Click the start, then type a length, Tab, an angle, Enter.", "Click the first point again to close the shape."], "Only a closed shape can be extruded. Esc stops and keeps the lines. Ctrl+Z takes back the last one."],
  size: ["Changes a size by pointing at the thing.", G0 + flat(-4, -3, 8, 6) + arr([4, 4.4], [-4, 4.4]) + arr([-4, 4.4], [4, 4.4]), ["Press D.", "Pick an edge, a face, a hole or a drawn shape.", "Type the new size, Enter."], "It opens the step that made the thing, so everything after it follows."],
  finish: ["Closes the sketch and goes back to the solid view.", ibox(-4, -3, 0, 8, 6, 1) + flat(-2, -2, 4, 4, 1), ["Choose Finish sketch, or right click and choose it. Esc never does it.", "Extrude also finishes the sketch for you."], "An empty sketch is not kept."],
  lock: ["Turns every loose size into a fixed one, as it stands.", G0 + flat(-4, -3, 8, 6) + txt(120, 80, "4 x 4"), ["Finish drawing by eye.", "Choose Fix sizes."], "Nothing is left loose, and it is tied where it is. Undo makes them loose again."],
  extrude: ["Pulls a closed shape into a solid, or pushes it in to cut.", ibox(-3, -2, 0, 6, 4, 2.6) + arr([0, 0, 2.6], [0, 0, 6]), ["Press E with a closed shape drawn, or with a flat face picked.", "Type the thickness, or drag the arrow.", "Choose New part, Join or Cut, then Enter."], "11 ga and other sheet gauges can be typed. A size below 0 goes the other way."],
  hole: ["Drills a round hole in a flat face.", ibox(-4, -3, 0, 8, 6, 2) + oval(0, 0, 2, 1.1, "d"), ["Press H.", "Type the size, then click the spot.", "Type X, Tab, Y, Enter."], "It says which parts it cuts. A part underneath is cut only if you ask."],
  revolve: ["Spins a shape around a line to make a round part.", oval(0, 0, 0, 3, "t") + oval(0, 0, 3, 2, "t") + arr([0, 0, -1], [0, 0, 6]), ["Pick a closed shape.", "Pick the line to spin around.", "Type the angle, Enter."], ""],
  pull: ["Changes the size of what you pick, the way it was made.", ibox(-3, -2, 0, 6, 4, 2.6, "h") + arr([0, 0, 2.6], [0, 0, 6]), ["Pick a face, a hole or a closed sketch.", "Press Q and type the size, Enter."], "Extrude makes a new step. Push pull changes the one that is there."],
  move: ["Moves or turns a part.", ibox(-5, -2, 0, 4, 4, 1.5) + ibox(1, -2, 0, 4, 4, 1.5, "h") + arr([-3, 3, 0], [3, 3, 0]), ["Pick the part.", "Type how far, or how much to turn."], ""],
  offset: ["Copies lines a set distance to one side.", G0 + flat(-4, -3, 8, 6) + flat(-3, -2, 6, 4), ["Pick the lines.", "Type the distance."], ""],
  guide: ["A line to draw against that is never cut.", G0 + `<path class="g2" d="M70 74h100"/>`, ["Pick a line.", "Press X."], ""],
  appearance: ["Shows a part in its finish.", ibox(-4, -3, 0, 8, 6, 2, "h"), ["Pick a part.", "Pick a finish."], "It changes the look and never the part."],
  new2: ["Starts a new design and sets this one aside.", sheetPic(`<path class="a" d="M120 40v40M100 60h40"/>`), ["Press Ctrl+N.", "The library keeps the one you had open."], "A web browser may keep Ctrl+N for its own new window. The button always works."],
  fillet: ["Rounds an edge.", ibox(-4, -3, 0, 8, 6, 2) + `<path class="a" d="M${ip([4, 1, 2], [4, 3, 2], [2, 3, 2])}"/>`, ["Pick the edges.", "Type the radius, Enter."], ""],
  chamfer: ["Cuts an edge off at an angle.", ibox(-4, -3, 0, 8, 6, 2) + `<path class="a" d="M${ip([4, 1, 2], [2, 3, 2])}"/>`, ["Pick the edges.", "Type the size, Enter."], ""],
  shell: ["Hollows a solid and leaves a wall.", ibox(-4, -3, 0, 8, 6, 3) + flat(-3, -2, 6, 4, 3, "d"), ["Pick the face to leave open.", "Type the wall thickness, Enter."], ""],
  combine: ["Joins two parts, or cuts one with the other.", ibox(-5, -3, 0, 5, 5, 2) + ibox(-1, -1, 0, 5, 5, 2, "h"), ["Pick the part to keep, then the other.", "Choose join, cut or keep what they share."], ""],
  pattern: ["Repeats a step in a row, a grid or a circle.", ibox(-5, -3, 0, 10, 6, 1) + lines(3, (i) => oval(-3 + i * 3, 0, 1, 0.7, "d")), ["Pick a step, such as a hole.", "Type how many and how far apart."], ""],
  mirror: ["Makes the same step on the other side of a plane.", ibox(-5, -2, 0, 3.4, 4, 1.4) + ibox(1.6, -2, 0, 3.4, 4, 1.4, "h"), ["Pick a step.", "Pick the plane to flip across."], ""],
  arc: ["Draws part of a circle through three points.", G0 + `<path class="k" d="M${pt(iso(-4, 2))}Q${pt(iso(0, -6))} ${pt(iso(4, 2))}"/>`, ["Click both ends.", "Click a point on the curve, or type the radius."], ""],
  slot: ["Draws a long hole with round ends.", G0 + `<path class="k" d="M88 62h64a12 12 0 010 24H88a12 12 0 010-24z"/>`, ["Click both ends.", "Type the length and the width."], ""],
  polygon: ["Draws a shape with even sides.", G0 + `<path class="k" d="M92 74l14-17h28l14 17-14 17h-28z"/>`, ["Click the middle.", "Type how many sides and the size across the flats."], ""],
  trim: ["Takes away, stretches or copies drawn lines.", G0 + `<path class="k" d="M70 74h100"/><path class="a" d="M120 50v48"/>`, ["Pick the piece of line.", "Choose trim, extend or offset."], ""],
  locks: ["Holds lines level, plumb, equal or centred.", G0 + flat(-4, -3, 8, 6) + txt(120, 80, "="), ["Pick one or two lines.", "Pick the lock."], ""],
  project: ["Brings model edges or a DXF or SVG file into the sketch.", G0 + flat(-4, -3, 8, 6, 0, "g2") + flat(-2, -1, 4, 3), ["Pick the edges, or the file.", "Draw against them."], ""],
  member: ["Places tube or angle between two points.", ibox(-6, -0.6, 0, 12, 1.2, 1.4), ["Pick the two ends.", "Pick the stock and the end cuts."], ""],
  loft: ["Runs a shape along a path, or blends one shape into another.", oval(-4, 2, 0, 1.6, "t") + oval(4, -2, 3, 0.9, "t") + arr([-4, 2, 0], [4, -2, 3]), ["Pick the shapes in order.", "Pick the path if there is one."], ""],
  measure: ["Shows the distance between two things.", ibox(-4, -3, 0, 8, 6, 1.5) + arr([-4, 4.4], [4, 4.4]), ["Pick an edge to see its length.", "Pick two things to see the gap."], "Edge length works here. Two-pick measuring is not in this mock-up."],
  section: ["Slices the view to look inside.", ibox(-4, -3, 0, 4, 6, 3) + flat(0, -4, 0.2, 8, 0, "k"), ["Pick a plane.", "Drag it through the part."], "It changes the view, never the part."],
  dark: ["Light, dark, or whatever the computer is set to.", `<path class="d" d="M60 20h120v80H60z"/>`, ["Pick the half moon at the top.", "Choose Light, Dark or Follow the computer."], "Your choice is kept for next time."],
  fit: ["Moves the view so every part shows.", ibox(-3, -2, 0, 6, 4, 2) + `<path class="a" d="M58 30V16h16M166 16h16v14M182 94v14h-16M74 108H58V94"/>`, ["Press F6."], "The Home key goes back to the corner view."],
  cutlist: ["Lists every part with its size, material, count and weight.", sheetPic(lines(4, (i) => `<path class="l" d="M72 ${32 + i * 18}h60M144 ${32 + i * 18}h24"/>`)), ["Open it any time.", "Fix anything it says is broken before you cut."], "It is worked out from the parts each time, so it cannot go stale."],
  checks: ["Shows what was checked, and what was not.", sheetPic(`<path class="a" d="M74 36l6 6 12-14M74 66l6 6 12-14"/><circle class="k" cx="83" cy="92" r="6"/><path class="l" d="M104 36h60M104 66h60M104 92h60"/>`), ["Open the list.", "Read any line that does not say Pass."], "Not checked never means pass."],
  rules: ["Measures the design against your shop's own rules.", ibox(-4, -3, 0, 8, 6, 1.6) + oval(-2.6, 1.8, 1.6, 0.8, "d") + arr([-2.6, 1.8, 1.6], [-4, 1.8, 1.6]), ["Open or load a rule file.", "Pick a rule to light up the part.", "Change the part, or change the rule."], "A draft rule has no effect until a person approves it."],
  shopfiles: ["Makes the files the shop works from.", sheetPic(`<path class="k" d="M84 34h72v52H84z"/>`), ["Get every step built.", "Save the cut list. The rest are not in this mock-up."], "Nothing is made from a broken design."],
  sheet: ["Bends flat sheet, and shows it flat for the laser.", `<path class="t" d="M50 78l90-22 40 20-90 22z"/><path class="s" d="M180 76V40l-40-20v36z"/>`, ["Pick an edge.", "Type the height and the angle."], "Bends wait for the shop's own test numbers."],
  renders: ["Makes a finished picture of the piece.", sheetPic(ibox(-3, -2, 0, 6, 4, 2)), ["Pick a finish and a view."], ""],
  templates: ["Starts from a piece the shop already builds.", ibox(-6, -3, 3, 12, 6, 0.6) + lines(2, (i) => ibox(-5.5 + i * 10, 2, 0, 1, 0.8, 3)), ["Pick a piece.", "Change its sizes."], ""],
  library: ["Shows every design in the folders you choose.", lines(6, (i) => `<path class="t" d="M${50 + (i % 3) * 50} ${14 + (i > 2) * 50}h40v32h-40z"/>`), ["Add the folders your designs live in.", "Search, sort or filter.", "Pick one to open it."], "The files stay on your computer. A synced folder works like any other."],
  parts: ["Lists the parts, to name, hide or change material.", ibox(-5, -2, 0, 4, 4, 1.5) + ibox(1, -2, 0, 4, 4, 3, "h"), ["Type over a name to change it.", "Pick the eye to hide a part."], "A hidden part still counts in the weight and the cut list."],
  sizes: ["Lists every size by name.", sheetPic(txt(120, 40, "Block width") + txt(120, 66, "6") + `<path class="a" d="M100 78h40"/>`), ["Pick a number.", "Type the new one, Enter."], "It changes the same size you see in the steps."],
  files: ["Opens and saves designs.", sheetPic(`<path class="a" d="M120 30v44M106 60l14 14 14-14M90 90h60"/>`), ["Press Ctrl+S.", "Save, or save a copy as a file."], "Opening another design never throws away the one you have."],
  versions: ["Keeps a named copy, with the reason for it.", lines(3, (i) => `<path class="t" d="M${70 + i * 18} ${40 - i * 12}h70v50h-70z"/>`), ["Type why this version matters.", "Save it. Open it again from the list."], "Only versions you name are listed."],
  ai: ["A place kept for asking an AI, after version 1.", sheetPic(`<path class="l" d="M76 40h70M76 60h50"/>`), ["Nothing to do yet."], "Everything works without it."],
  settings: ["Turns these cards on or off.", sheetPic(`<path class="l" d="M76 40h88M76 72h88"/><circle class="k" cx="140" cy="40" r="7"/><circle class="k" cx="100" cy="72" r="7"/>`), ["Open Settings.", "Change what you like."], "F1 opens Help either way."],
  undo: ["Takes back the last change, whatever it was.", ibox(-3, -2, 0, 6, 4, 2, "h") + `<path class="a" d="M150 22h-50a20 20 0 00-20 20v8M70 40l10 11 10-11"/>`, ["Press Ctrl+Z."], "With a tool running it stops the tool first."],
  redo: ["Puts back what undo took away.", ibox(-3, -2, 0, 6, 4, 2) + `<path class="a" d="M90 22h50a20 20 0 0120 20v8M150 40l10 11 10-11"/>`, ["Press Ctrl+Y."], "A new change clears what could be put back."],
  help: ["Every tool explained in a few lines.", sheetPic(txt(120, 72, "?")), ["Press F1."], "The design stays open while you read."],
  "op:new": ["The pulled shape becomes its own part.", ibox(-5, -3, 0, 10, 6, 0.8) + ibox(-2.5, -1.6, 0.8, 5, 3.2, 2, "h"), ["Choose New part, then Enter."], "It gets its own line in the cut list."],
  "op:join": ["The pulled shape becomes one with the part it sits on.", ibox(-5, -3, 0, 10, 6, 0.8) + ibox(-2.5, -1.6, 0.8, 5, 3.2, 2), ["Choose Join, then Enter."], "The part stays one line in the cut list and weighs more."],
  "op:cut": ["The shape is pushed in and taken away.", ibox(-5, -3, 0, 10, 6, 2.2) + flat(-2.5, -1.6, 5, 3.2, 2.2, "d"), ["Choose Cut, or type a depth below 0.", "Type through to go all the way."], "The whole shape has to sit on the face."],
  "size:w": ["How wide it is, left to right.", G0 + flat(-4, -3, 8, 6) + arr([4, 4.4], [-4, 4.4]) + arr([-4, 4.4], [4, 4.4]), ["Type 6, 6.5 or 6 1/2.", "Tab goes to the next size."], "Grey means it still follows the mouse. Dark means you typed it."],
  "size:h": ["The other way across the shape.", G0 + flat(-4, -3, 8, 6) + arr([5.4, 3], [5.4, -3]) + arr([5.4, -3], [5.4, 3]), ["Type 4, 4.25 or 4 1/4.", "Enter keeps both sizes."], "On the ground this is the depth, front to back."],
  "size:d": ["The size straight across the circle.", G0 + oval(0, 0, 0, 3) + arr([-2.6, 2.6], [2.6, -2.6]), ["Type 3/8, 0.375 or 1/2."], "This is the full diameter, not the radius."],
  "size:x": ["How far in from the left edge.", ibox(-4, -3, 0, 8, 6, 1) + oval(1, 0, 1, 0.8, "d") + arr([-4, 0, 1], [1, 0, 1]), ["Type the distance.", "Tab goes to Y."], "Measured to the middle of a hole, or to a shape's lower left corner."],
  "size:y": ["How far up from the bottom edge.", ibox(-4, -3, 0, 8, 6, 1) + oval(0, -1, 1, 0.8, "d") + arr([0, 3, 1], [0, -1, 1]), ["Type the distance.", "Enter keeps it."], "Seen facing the face, up is up."],
  "size:depth": ["How thick, or how deep.", ibox(-3, -2, 0, 6, 4, 3) + arr([4.4, 2, 0], [4.4, 2, 3]), ["Type a size, or a gauge such as 11 ga.", "For a hole or a cut, type through to go all the way."], "For Extrude you can drag the arrow as well."],
  "size:len": ["How long this line is.", G0 + arr([-4, 2], [4, -2]), ["Type the length.", "Tab goes to the angle."], "Enter places the line and starts the next one."],
  "size:ang": ["Which way the line runs.", G0 + arr([-4, 2], [4, 2]) + arr([-4, 2], [1, -4]), ["Type degrees. 0 is to the right and 90 is up."], "Lines catch on level and plumb as you draw."],
};
Object.assign(HELP, {
  now: ["New steps go here.", `<path class="l" d="M20 66h200"/>` + lines(4, (i) => `<path class="t" d="M${26 + i * 34} 34h20v20h-20z"/>`) + `<path class="a" d="M166 62V34M158 42l8-8 8 8" transform="rotate(180 166 48)"/>`, ["Drag it back to see the design at an earlier step.", "Drag it to the end to bring the rest back."], "Steps after the marker wait. They are not deleted."],
  edit: ["Opens the step that made this, with its sizes ready to type.", ibox(-3, -2, 0, 6, 4, 2, "h") + arr([4.4, 2, 0], [4.4, 2, 2]), ["Pick a part, a hole or a step.", "Choose Edit, or double-click the step."], "Everything after it follows the change."],
  whole: ["Picks the whole part, not just one face.", ibox(-3, -2, 0, 6, 4, 2.4, "h"), ["Double-click the part, or pick its name in the list."], "Then hide it, change its material or edit it. Ctrl+click picks more than one."],
  hide: ["Takes a part out of sight.", ibox(-5, -2, 0, 4, 4, 1.5) + flat(1, -2, 4, 4, 0, "g2"), ["Pick the part or the sketch.", "Press V. Press V again to show it."], "A hidden part still counts in the weight and the cut list."],
  off: ["Skips a step without deleting it.", ibox(-4, -3, 0, 8, 6, 2) + oval(0, 0, 2, 1.1, "g2"), ["Pick the step.", "Choose Turn off. Choose it again to turn it on."], "Its sizes are kept."],
  del: ["Takes a step out of the design.", ibox(-4, -3, 0, 8, 6, 2) + `<path class="a" d="M108 50l24 24M132 50l-24 24"/>`, ["Pick the step.", "Press Delete."], "Undo brings it back."],
});
HELP["size:v"] = HELP.size;
const tieWords = (s) => `Not tied to ${tieTo(s, S.doc)}. Tie it, or leave it.`;
const helpKey = (id) => id === "size:v" ? "Enter" : (toolBy(id) || {}).key || (id.startsWith("size:") ? "Tab" : id.startsWith("op:") ? "E" : "");
let helpName = (id) => (toolBy(id) || {}).name || { "op:new": "New part", "op:join": "Join", "op:cut": "Cut", "size:w": "Width", "size:h": "Depth or height", "size:d": "Diameter", "size:x": "X", "size:y": "Y", "size:depth": "Thickness or depth", "size:len": "Length", "size:ang": "Angle", "size:v": "Size", now: "Roll back marker" }[id];
const helpPic = (id) => `<svg class="hp" viewBox="0 0 240 118" aria-hidden="true">${HELP[id][1]}</svg>`;
/** How to put a failing rule right, in the design's own numbers. */
function ruleFix(r) {
  const q = readRule(r.text), h = r.hits[0]; if (!h) return ""; const s = stepOf(h.step);
  if (q.key === "hole to edge") { if (s.type !== "hole") return `Move ${h.who} ${fmt(q.v - h.v)} further from that edge.`; const need = q.v + s.d / 2, f = M.pageOf(s.on).face, ok = f.w >= 2 * need && f.h >= 2 * need; return ok ? `Keep the middle of ${h.who} at least ${fmt(need)} from every edge: X ${fmt(need)} to ${fmt(f.w - need)}, Y ${fmt(need)} to ${fmt(f.h - need)}. It is at ${fmt(s.x)}, ${fmt(s.y)}.` : `${h.of} is too small for this hole and this rule. Make the part bigger or the hole smaller.`; }
  if (q.key === "hole to hole") return `Move ${h.who} or ${h.of} ${fmt(q.v - h.v)} further apart.`;
  if (q.key === "hole size") return `Make ${h.who} ${q.least ? "at least" : "no more than"} ${fmt(q.v)}. It is ${fmt(h.v)}.`;
  if (q.key === "part weight") return `Take ${lb(h.v - q.v)} lb out of ${h.who}.`;
  return `Make ${h.who} ${q.least ? "at least" : "no more than"} ${fmtT(q.v)}. It is ${fmtT(h.v)}.`;
}
/** What a card says. Tools and sizes come from the list above; checks, rules and steps come from the live design. */
function tipFor(id) {
  if (HELP[id]) return { name: helpName(id), key: helpKey(id), line: HELP[id][0], pic: helpPic(id), page: id, soon: SOON[id] || (toolBy(id) && !toolBy(id).live && "Not in this mock-up. The real one goes here.") };
  const [kind, n] = id.split(":");
  const at = (p, bad) => { const doc = p && { ...S.doc }; return doc ? picture(doc, 240, 118).replace("<svg", `<svg class="hp own ${bad ? "bad" : ""}"`) : helpPic("checks"); };
  if (kind === "rule") { const r = ruleRows()[+n]; if (!r) return null; return { name: r.text, line: r.says, bad: r.state === "fail", fix: r.state === "fail" ? ruleFix(r) : r.state === "draft" ? "Approve it to use it, or throw it away." : "", pic: at(M.parts.length, r.state === "fail"), page: "rules" }; }
  if (kind === "check") { const c = checks(M)[+n]; if (!c) return null; return { name: c.name, line: c.says, bad: c.state === "fail", fix: c.state === "fail" ? (M.broken[0] && +n < 2 ? M.broken[0].fix : "Open the sketch and type the loose sizes, or choose Fix sizes to keep them as drawn.") : "", pic: at(M.parts.length, c.state === "fail"), page: "checks" }; }
  if (kind === "step") { const s = stepOf(n); if (!s) return null; const st = M.states[n]; return { name: s.name, line: st.state === "broken" ? st.why : `${describe(s)}. ${st.says || (s.type === "sketch" ? `Drawn on ${s.onName}. ${looseIn(s)[0] ? looseWords(looseIn(s)) + "." : "Fully sized."}` : "")}${looseIn(s)[1] ? ` ${tieWords(s)}` : ""}`, bad: st.state === "broken", fix: st.state === "broken" ? st.fix : "", pic: helpPic(s.type === "sketch" ? (s.shapes[0] && s.shapes[0].kind === "circle" ? "circle" : "rect") : s.type), page: s.type === "sketch" ? "plane" : s.type, note: "Double-click to change it. Right click for more." }; }
  if (kind === "grp") { const g = stepGroups(Mv.doc.steps).find((q) => q.id === n); if (!g) return null; const w = g.steps.map((s) => s.name); return { name: g.name, line: `${plural(w.length, "step")}: ${w.slice(0, 6).join(", ")}${w.length > 6 ? ` and ${w.length - 6} more` : ""}.`, pic: helpPic("whole"), page: "edit", note: "Click to open or close it." }; }
  return null;
}
const tipOf = (el) => { const b = el && el.closest && el.closest("[data-tip],[data-act^='use:'],[data-act^='tool:'],[data-act='library'],[data-act='undo'],[data-act='redo'],[data-act='cutlist'],[data-act^='panel:']"); if (!b || b.closest("#card7,#help,#notes")) return null; const id = b.dataset.tip || b.dataset.act.replace(/^(use|tool|panel):/, ""); return HELP[id] || /^(rule|check|step|grp):/.test(id) ? { b, id } : null; };
let tip = null, tipWait = 0, tipGone = 0, lastType = 0, lastTab = false, pressed = 0, skipClick = false, used = null; // used: the control just pressed, whose card stays away until the mouse has been elsewhere
/** While a shape is being drawn, a drag is on or sizes are being typed, cards stay away. */
const busy = () => { const T = S.tool; return !!drag || !!S.pop || !!S.menu || !!S.search || performance.now() - lastType < 700 || (T && !T.edit && (["rect", "circle", "line"].includes(T.type) || (T.type === "hole" && !T.placed))); };
function tipLater(t, ms) { clearTimeout(tipWait); if (!S.tips || (tip && tip.id === t.id && tip.b === t.b)) return; tipWait = setTimeout(() => { if (!busy() && document.contains(t.b)) showTip(t); }, ms); }
function hideTip() { clearTimeout(tipWait); clearTimeout(tipGone); if (tip) { tip = null; $("#card7").hidden = true; } }
function keepClear() { // the work itself: open size boxes, the picked face, and the thing being drawn
  const out = [...document.querySelectorAll("input.sz,#bar,#pickbar,#word")].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top, r.right, r.bottom]), T = S.tool, faces = [S.sel && S.sel.kind === "face" && S.sel, T && T.type === "hole" && T.on].filter(Boolean);
  for (const s of faces) { const f = findFace(Mv, s); if (f) out.push(bbox(f.pts.map((p) => toScreen(at3(f.F, ...p))))); }
  const h = handleAt(); if (h) { const p = shapePts(h.s); out.push(bbox([...p.map((q) => toScreen(at3(h.F, ...q))), ...p.map((q) => toScreen(at3(h.F, ...q, h.z)))]), [...toScreen(h.p).slice(0, 2).map((v) => v - 14), ...toScreen(h.p).slice(0, 2).map((v) => v + 14)]); if (spots.depth) out.push([spots.depth[0] - 50, spots.depth[1] - 20, spots.depth[0] + 50, spots.depth[1] + 20]); }
  if (S.sk) { const pg = sketchPage(); curSketch().shapes.forEach((q) => out.push(bbox(shapePts(q).map((p) => toScreen(at3(pg.F, ...p)))))); }
  return out;
}
function showTip(t) {
  const c = tipFor(t.id); if (!c) return; const el = $("#card7"), bar = t.b.closest("#bar") && $("#bar").getBoundingClientRect(); tip = t;
  el.innerHTML = `${c.pic}<div class="tx"><h3>${esc(c.name)}${c.key ? `<kbd>${c.key}</kbd>` : ""}</h3><p class="${c.bad ? "warn" : ""}">${c.bad ? "\u2717 " : ""}${esc(c.line)}</p>${c.fix ? `<p><b>To fix it.</b> ${esc(c.fix)}</p>` : ""}${c.soon ? `<p class="soon7">${c.soon}</p>` : ""}${c.note ? `<p class="fine">${c.note}</p>` : ""}<button class="link" data-act="help:${c.page}">More help</button></div>`;
  el.classList.toggle("bad", !!c.bad); el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight, a = t.b.getBoundingClientRect(), block = [...keepClear(), [a.left - 2, a.top - 2, a.right + 2, a.bottom + 2]], want = bar ? [a.left, bar.bottom + 8] : t.b.closest("#rule") ? [a.left, a.top - h - 10] : t.b.closest("#panel") ? [a.left - w - 34, a.top] : [a.right + 10, a.top - 10]; let best = null;
  const hit = (x, y, b) => Math.max(0, Math.min(x + w + 4, b[2]) - Math.max(x - 4, b[0])) * Math.max(0, Math.min(y + h + 4, b[3]) - Math.max(y - 4, b[1])), gapTo = (x, y) => Math.hypot(Math.max(a.left - x - w, 0, x - a.right), Math.max(a.top - y - h, 0, y - a.bottom));
  const trial = (x, y) => { x = Math.max(8, Math.min(W - w - 8, x)); y = Math.max(8, Math.min(H - h - 8, y)); const over = block.reduce((n, b) => n + hit(x, y, b), 0), cost = over * 50 + gapTo(x, y) * 3 + Math.hypot(x - want[0], y - want[1]); if (!best || cost < best.cost) best = { x, y, cost }; };
  trial(...want); for (let x = 8; x < W - w; x += 24) for (let y = 8; y < H - h; y += 24) trial(x, y);
  el.style.left = best.x + "px"; el.style.top = best.y + "px";
}
function openHelp(id) {
  if (!S.help) { const a = tip ? tip.b : document.activeElement; S.helpBack = a && a !== document.body ? { el: a, act: a.dataset && a.dataset.act, k: a.dataset && a.dataset.k } : null; }
  hideTip(); S.help = id; document.body.classList.add("helping"); refresh(); $("#help .x").focus(); dirty = true;
}
function closeHelp() {
  S.help = null; document.body.classList.remove("helping"); refresh(); const b = S.helpBack, el = b && (document.contains(b.el) ? b.el : b.k ? $(`input.sz[data-k="${b.k}"]`) : b.act ? $(`[data-act="${CSS.escape(b.act)}"]`) : null); (el || (P.keepFocus && $(".cmd")) || stage).focus(); dirty = true;
}
function helpHTML() {
  const id = S.help, head = (t) => `<div class="head">${P.grip("help", t)}<button class="x" data-act="closehelp" aria-label="Close help">${icon("close")}</button></div>`;
  if (id === "contents" || !HELP[id]) return head("Help") + ["Design", "Sketch", "Solid", "Look", "Shop", "Surface", "Mesh", "Sheet metal", "Plastic", "Assembly", "Inspect"].map((g) => `<h4>${g}</h4><div class="topics">${TOOLS.filter((t) => t.group === g && HELP[t.id]).map((t) => `<button class="link" data-act="help:${t.id}">${t.name}</button>`).join("")}</div>`).join("");
  const h = HELP[id], t = toolBy(id); return `${head(helpName(id))}${helpPic(id)}<p>${h[0]}</p><h4>How</h4><ol>${h[2].map((s) => `<li>${s}</li>`).join("")}</ol><p>${h[3]}</p>${SOON[id] ? `<p class="mock">${SOON[id]}</p>` : ""}${helpKey(id) ? `<p class="fine">Key: <kbd>${helpKey(id)}</kbd></p>` : ""}${t && t.live && !["help"].includes(id) ? `<button data-act="use:${id}">Use ${t.name}</button>` : ""}<p><button class="link" data-act="help:contents">All help</button></p>`;
}
Object.assign(ACTS, { help: openHelp, closehelp: closeHelp, tips: (v) => { S.tips = v; if (!v) hideTip(); refresh(); } });
function bindTips() {
  document.body.insertAdjacentHTML("beforeend", '<div id="card7" role="tooltip" hidden></div>');
  const card = $("#card7");
  document.addEventListener("pointerover", (e) => { if (e.pointerType === "touch") return; if (card.contains(e.target)) { clearTimeout(tipGone); clearTimeout(tipWait); return; } const t = tipOf(e.target); if (used && (Math.hypot(e.clientX - used.x, e.clientY - used.y) < 4 || (t && t.id === used.id))) return; used = null; if (t) { clearTimeout(tipGone); if (!tip || tip.b !== t.b) { if (tip) hideTip(); tipLater(t, 500); } } else { clearTimeout(tipWait); if (tip) { clearTimeout(tipGone); tipGone = setTimeout(hideTip, 350); } } });
  document.addEventListener("pointerdown", (e) => { document.body.classList.remove("tabbing"); pressed = 0; skipClick = false; if (card.contains(e.target)) return; hideTip(); const t = tipOf(e.target); used = t && e.pointerType !== "touch" ? { id: t.id, x: e.clientX, y: e.clientY } : null; if (e.pointerType === "touch" && t && S.tips) { const me = pressed = setTimeout(() => { if (pressed === me) { skipClick = true; showTip(t); } }, 500); } }, true);
  for (const n of ["pointerup", "pointercancel"]) document.addEventListener(n, () => { clearTimeout(pressed); pressed = 0; setTimeout(() => { skipClick = false; }, 60); }, true);
  document.addEventListener("click", (e) => { if (skipClick) { e.preventDefault(); e.stopPropagation(); skipClick = false; } }, true);
  document.addEventListener("focusin", (e) => { if (!lastTab || card.contains(e.target)) return; const t = tipOf(e.target); if (t) tipLater(t, 500); else if (tip && !card.contains(e.target)) hideTip(); });
  document.addEventListener("input", () => { lastType = performance.now(); hideTip(); }, true); document.addEventListener("wheel", hideTip, { passive: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && tip) { e.preventDefault(); e.stopImmediatePropagation(); hideTip(); return; } lastTab = e.key === "Tab"; document.body.classList.toggle("tabbing", lastTab || (e.key.startsWith("Arrow") && document.body.classList.contains("tabbing"))); if (!["Tab", "Shift", "Control"].includes(e.key) && !card.contains(e.target)) hideTip(); }, true);
}
function helpPanel() { const h = $("#help"); h.hidden = !S.help; if (S.help) put(h, helpHTML()); if (tip && !document.contains(tip.b)) { const again = [...document.querySelectorAll("[data-tip],[data-act]")].map(tipOf).find((t) => t && t.id === tip.id); if (again) tip.b = again.b; else hideTip(); } }
