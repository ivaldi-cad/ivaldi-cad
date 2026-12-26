
/* ---------- 21. Page B: the bar that knows what you picked ---------- */
P.inset = () => ({ l: 0, r: 0, t: 120, b: 104 });
const ofSolid = () => { const s = S.sel, p = s && M.parts.find((q) => q.id === s.part), b = p && (p.solids.find((q) => q.id === s.solid) || p.solids[0]); return b && { p, b }; };
const fact = (z, name) => `<button class="fact" data-act="size:${z.id}:${z.key}" data-tip="size:${z.key.split(".").pop()}"><span>${name}</span><b class="mono">${z.key.endsWith("depth") ? fmtT(z.v) : fmt(z.v)}</b></button>`;
const told = (name, v) => `<div class="fact told"><span>${name}</span><b class="mono">${v}</b></div>`;
/** The picked thing's own numbers. A boxed one can be changed: pick it and type. */
function facts(kind) {
  const o = ofSolid(), all = sizesOf(M.doc, M), short = (z) => z.name.split(" ").pop().replace(/^./, (c) => c.toUpperCase());
  if (kind === "face" && o) { const f = findFace(M, S.sel), end = f.id === "end" || f.id === "start"; return all.filter((z) => end ? z.id === o.b.sketch && z.key.startsWith(o.b.shapeAt + ".") && !/[xy]$/.test(z.key) : z.id === o.b.step && z.key === "depth").map((z) => fact(z, short(z))).join("") || told("Size", `${fmt(f.w)} x ${fmt(f.h)}`); }
  if (kind === "edge" && o) { const s = S.sel, L = Math.hypot(...sub(s.b, s.a)), d = norm(sub(s.b, s.a)), z = s.up ? all.find((q) => q.id === o.b.step && q.key === "depth") : o.b.shape.kind === "rect" ? all.find((q) => q.id === o.b.sketch && q.key === `${o.b.shapeAt}.${Math.abs(dot(d, o.b.F.u)) > 0.5 ? "w" : "h"}`) : null; return z ? fact(z, "Length") : told("Length", fmt(L)); }
  if (kind === "part" && o) return `<label class="fact mat"><span>Material</span><select data-change="mat" data-id="${o.p.id}" aria-label="Material of ${esc(o.p.name)}">${Object.keys(MATERIALS).map((k) => `<option value="${k}"${k === o.p.mat ? " selected" : ""}>${MATERIALS[k][0]}</option>`).join("")}</select></label>${told("Size", o.p.words)}${told("Weight", lb(o.p.lb) + " lb")}`;
  if (kind === "hole") { const id = pickedStep(), s = stepOf(id); return all.filter((z) => z.id === id).map((z) => fact(z, { d: "Size", x: "X", y: "Y", depth: "Deep" }[z.key])).join("") + (s.depth === "through" ? told("Deep", "through") : ""); }
  if (kind === "step") return all.filter((z) => z.id === pickedStep()).map((z) => fact(z, short(z))).join("");
  return "";
}
const PLAQUE = { empty: ["none", "Nothing picked", "Start with a sketch"], none: ["none", "Nothing picked", "Pick a face or edge"], ground: ["ground", "Picked", "The ground"], face: ["pickface", "Face"], edge: ["pickedge", "Edge"], part: ["pickpart", "Part"], hole: ["pickhole", "Hole"], cut: ["pickhole", "Cut-out"], step: ["extrude", "Step"], sketchstep: ["sketch", "Sketch"] };
function plaque() {
  const T = S.tool, sk = curSketch(), kind = pickKind(), at = sk ? (M.states[sk.id].page || {}).label : T && T.on && findFace(M, T.on) ? `${findFace(M, T.on).name} of ${findFace(M, T.on).part.name}` : T && T.sketch ? partName(T.sketch) : T && T.id ? partName(T.id) : "";
  if (T) return ["on", toolBy({ set: "size" }[T.type] || T.type).icon, TOOL_NAMES[T.type], at || "Pick a face"];
  if (sk) return ["on", "sketch", "Drawing on", at];
  const p = PLAQUE[kind]; return [S.sel ? "on" : "none", p[0], p[1], p[2] || (kind === "edge" ? edgeName(S.sel) : selWords())];
}
P.ui = () => {
  const T = S.tool, kind = pickKind(), q = plaque(), xy = T && (T.placed || T.edit) && T.fields.x;
  put($("#title"), `<span class="logo">${LOGO}</span><button class="doc" data-act="use:files">${esc(S.doc.name)}</button><span class="gap"></span>${titleRight()}`);
  const right = T ? `${choices(T)}${xy ? `<label class="xy">X ${sizeBox("x", "data-grow")}</label><label class="xy">Y ${sizeBox("y", "data-grow")}</label>` : ""}${T.type === "plane" || T.type === "size" ? "" : okNo}` : facts(kind);
  put($("#tools"), `<div id="pick" class="${q[0]}">${icon(q[1])}<div><span>${q[2]}</span><b>${esc(q[3])}</b></div></div><div class="grp">${(T && !S.sk ? ORDER.filter((id) => FIT.none.includes(id) || id === T.type) : fits()).map(toolBtn).join("")}</div>${right ? `<div class="picked">${right}</div>` : ""}<span class="gap"></span>${S.sk ? `${looseBtn()}<button class="go finish" data-act="finish">${icon("finish")}Finish sketch</button>` : `<button class="more7" data-act="search">${icon("find")}<span>All tools</span><kbd>S</kbd></button>`}`);
  put($("#float"), floats(false, false)); frameUI();
};
P.svg = () => { const T = S.tool; return T && T.type === "hole" && T.placed ? label("x", T.fields.x.text, T.active === "x" ? "now" : "") + label("y", T.fields.y.text, T.active === "y" ? "now" : "") : ""; };
P.seven = ["A new design is open.", "Rectangle, 4 Tab 4. Extrude 11 ga. Click the plate's top: the bar names it. Pick Rectangle.", "Type 6 Tab 4 on the lines.", "Extrude, 1. The bar offers New part, Join, Cut.", "Hole. Click the block, type X and Y. Read what it cuts.", "Double-click Block sketch, type 5.", "Cut list."];
P.notes = `<p><b>Pick a thing and the bar shows what fits it.</b> Its name is at the left, its own numbers are at the right, and the tools between keep one order.</p>
<h3>How it beats Fusion on this job</h3><ul><li>You pick from six or so tools that fit, not from a full ribbon.</li><li>A picked face, edge, part or hole shows its own sizes at once. Pick a number and type.</li><li>The hole says in words what it cuts, and what it leaves alone, before you press Enter.</li><li>A broken step says what broke, why, and what to do, with a button that opens it.</li></ul>
<h3>Pain points it answers</h3><ul><li>Row 10, hard to learn: only the tools that fit, each with its name.</li><li>Row 4, what is loose: counted in the bar. Pick the count and the loose ones light up.</li><li>Row 6, undo: every change comes back, one at a time.</li><li>Row 11, versions: a saved version asks why.</li><li>Row 1, silent breaks: see above.</li></ul>
<h3>For</h3><p>The shortest path from "I want to change that" to the number that changes it.</p><h3>Against</h3><p>The bar changes as you pick. A Fusion user who aims from memory has to look once more. The full list is one key away, S.</p>`+MOCK;
bindTips(); bindTimeline(); boot();
