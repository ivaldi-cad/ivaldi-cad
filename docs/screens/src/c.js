
/* ---------- 21. Page C: hands on the part, and one typed line in the command line's own words ---------- */
P.hands = true; P.keepFocus = true; P.inset = () => ({ l: 0, r: 0, t: 88, b: 104 });
S.line = { open: false, key: "", by: [], orig: null, base: "", err: "" };
const VERB = { rectangle: "rect", rect: "rect", circle: "circle", line: "line", extrude: "extrude", hole: "hole" }, SEP = (T) => T.type === "hole" || T.active === "x" ? ", " : " x ";
/** What the running tool stands at, said the way it would be typed. */
function wordsNow(T = S.tool) {
  if (!T || !T.fields) return ""; const t = (k) => T.fields[k].text;
  return { rect: () => `${t("w")} x ${t("h")} at ${t("x")}, ${t("y")}`, circle: () => `${t("d")} at ${t("x")}, ${t("y")}`, line: () => `${t("len")}, ${t("ang")}`, extrude: () => `${t("depth")}${T.op === "new" ? "" : " " + T.op}`, hole: () => `${t("d")} ${T.fields.depth.val === "through" ? "through" : "deep " + t("depth")}${T.placed || T.at ? ` at ${t("x")}, ${t("y")}` : ""}`, set: () => t("v") }[T.type]?.() || "";
}
/** Reads the sizes in a line into the running tool. Words: 6 x 4 at -1, 0. 3/8 through at 1, 1. 3/8 deep 1/2. 1 join. */
function readInto(text) {
  const T = S.tool, L = S.line; if (!T || !T.fields) return;
  for (const k of L.by) Object.assign(T.fields[k], clone(L.orig[k])); L.by = []; L.err = "";
  let t = text.trim().toLowerCase().replace(/^(rectangle|rect|circle|line|extrude|hole)\b\s*/, ""); const set = (k, v) => { v = (v || "").trim(); if (!v) return; if (!T.fields[k]) { L.err = `${TOOL_NAMES[T.type]} has no ${k.toUpperCase()}.`; return; } L.by.push(k); setField(k, v); };
  const keep = T.active, cut = (re, f) => { const m = t.match(re); if (m) { t = t.replace(re, " ").trim(); f(m); } };
  cut(/\bat\s+([^,]*)(?:,\s*(.*))?$/, (m) => { set("x", m[1]); set("y", m[2]); }); cut(/\bnew( part)?\b|\bjoin\b|\bcut\b/, (m) => { if (T.type === "extrude") { T.op = m[0].startsWith("new") ? "new" : m[0]; T.opSet = true; } }); cut(/\bdeep\s+(.+)$/, (m) => set("depth", m[1])); cut(/\bthrough\b|\bthru\b/, () => set("depth", "through"));
  const order = T.order.slice(T.order.indexOf(L.base)), list = t.split(/\s*,\s*|\s*x\s*|\s+by\s+/).filter((w, i, a) => w || i < a.length - 1);
  if (list.length > order.length) L.err = `That is ${list.length} sizes, and only ${order.length} fit here.`; else list.forEach((w, i) => set(order[i], w));
  T.active = T.fields[keep] ? keep : T.order[0]; const bad = L.by.map((k) => T.fields[k].err).find(Boolean); if (bad) L.err = bad;
  refresh();
}
/** Enter on the line. With a tool: keep it. Without: a tool's name with sizes, a size by its name, or any tool. */
function runLine(text) {
  const L = S.line, t = text.trim().toLowerCase(); if (S.tool && !(VERB[t.split(" ")[0]] && VERB[t.split(" ")[0]] !== S.tool.type)) { if (L.err) { say(L.err, true); return refresh(); } return commit(); }
  if (!t) { L.open = false; return refresh(); }
  const m = t.match(/^(\w+)\b\s*(.*)$/), v = m && VERB[m[1]];
  if (v) { start(v); if (!S.tool || S.tool.type !== v) return; follow(); L.key = lineKey(); L.by = []; L.base = S.tool.order[0]; L.orig = clone(S.tool.fields); if (m[2]) { readInto(m[2]); if (L.err) { say(L.err, true); return refresh(); } const full = v === "hole" ? S.tool.fields.x.typed && S.tool.on : v === "extrude" ? true : v !== "line" && firstTyped(S.tool); if (full) commit(); } return; }
  const z = sizesOf(S.doc, M).filter((q) => t.startsWith(q.name.toLowerCase() + " ")).sort((a, b) => b.name.length - a.name.length)[0];
  if (z) { editSize(z.id, z.key, t.slice(z.name.length).replace(/^\s*(to|=)?\s*/, "")); if (S.tool && !S.tool.fields.v.err) commit(); return; }
  const tool = TOOLS.find((q) => q.name.toLowerCase() === t); if (tool) { L.open = false; return act("use", tool.id); }
  say(`"${text.trim()}" is not a command here. Try: rectangle 6 x 4, extrude 1, hole 3/8 through at 1, 1, or block width 5.`, true); refresh();
}
const lineKey = () => { const T = S.tool; return T && T.order.length ? `${T.uid}:${T.placed}` : "none"; };
P.ui = () => {
  const T = S.tool && S.tool.order.length ? S.tool : null, L = S.line;
  put($("#title"), `<span class="logo">${LOGO}</span><button class="doc" data-act="use:files">${esc(S.doc.name)}</button><span class="gap"></span>${titleRight()}`);
  put($("#tools"), `<div class="grp">${(S.sk ? ["line", "rect", "circle", "arc", "slot", "size", "lock", "trim"] : ["plane", "extrude", "hole", "fillet", "chamfer", "shell", "combine", "pattern", "mirror", "measure", "cutlist", "rules"]).map(toolBtn).join("")}</div><span class="gap"></span>${S.sk ? `${looseBtn()}<button class="go finish" data-act="finish">${icon("finish")}Finish sketch</button>` : ""}`);
  put($("#float"), floats(false, false).replace(/<div data-at="[^"]*"><input[^>]*><\/div>|<div class="pair".*?<\/div>/g, ""));
  const el = $("#type"), big = !!T || L.open; el.hidden = S.lib.on; el.classList.toggle("small", !big);
  put(el, big ? `<span class="chip">${T ? icon(toolBy(T.type === "set" ? "size" : T.type).icon) + (T.type === "set" ? esc(T.fields.v.label) : TOOL_NAMES[T.type]) : icon("find")}</span><input class="cmd" aria-label="Type a command" autocomplete="off" spellcheck="false" placeholder="${T ? "" : "hole 3/8 through at 1, 1"}"><span class="ghost mono" aria-hidden="true"></span>${T ? choices(T, true) + okNo : "<kbd>Enter</kbd>"}` : `<button data-act="line">Type a command<kbd>/</kbd></button>`);
  const i = $(".cmd"), key = lineKey();
  if (key !== L.key) { L.key = key; L.by = []; L.err = ""; if (T) { L.base = T.active; L.orig = clone(T.fields); } if (i) { i.value = ""; if (T) i.focus({ preventScroll: true }); } if (!T && !L.open && !S.panel && !S.menu) stage.focus({ preventScroll: true }); }
  if (i && T) { const w = wordsNow(); $(".ghost").textContent = i.value.trim() === w ? "" : i.value ? "= " + w : w; }
  if (i) i.classList.toggle("long", !T);
  frameUI(); if (!T && L.err) L.err = "";
};
ACTS.line = () => { S.line.open = true; refresh(); $(".cmd").focus(); };
P.key = (k) => { if (k !== "/") return false; act("line"); return true; };
document.addEventListener("input", (e) => { if (!e.target.matches(".cmd")) return; const v = e.target.value; if (S.tool && S.tool.fields) { say(null); readInto(v); } });
document.addEventListener("keydown", (e) => {
  if (!e.target.matches || !e.target.matches(".cmd")) return; const i = e.target, T = S.tool;
  if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); hideTip(); return runLine(i.value); }
  if (e.key === "Tab" && T && T.order.length && !e.shiftKey) { // Tab goes to the next size, the same as on the boxes
    e.preventDefault(); e.stopPropagation(); const order = T.order.slice(T.order.indexOf(S.line.base)), parts = i.value.split(/\s*,\s*|\s*x\s*/), n = parts.length - 1; if (n + 1 >= order.length) return; if (!parts[n].trim()) i.value += T.fields[order[n]].text; i.value += T.type === "rect" && n === 1 ? " at " : T.type === "rect" && n === 0 ? " x " : ", "; if (T.type === "rect" && n > 1) i.value = i.value.replace(/ at (.*)$/, " at $1"); return readInto(i.value); }
  if (e.key === "Escape") { S.line.open = false; if (!T) { e.preventDefault(); e.stopPropagation(); i.blur(); refresh(); stage.focus(); } }
}, true);
P.svg = () => { const T = S.tool; if (!T || !T.fields || !(T.placed || T.edit)) return ""; return T.order.filter((k) => spots[k] && !(k === "depth" && T.type === "hole")).map((k) => label(k, T.fields[k].text, T.fields[k].typed ? "now" : "")).join("") + (["rect", "circle"].includes(T.type) && spots.corner ? (spots.at = [spots.corner[0] - 74, spots.corner[1] + 2], label("at", `${T.fields.x.text}, ${T.fields.y.text}`)) : ""); };
P.seven = ["A new design is open.", "Press R, click the ground, type 4 Tab 4. Press E, type 11 ga. Click the plate's top, press R.", "Click, type 6 Tab 4.", "Press E and pull the arrow, or type 1.", "Press H, click the block, type 1 Tab 1. Or press / and type: hole 3/8 through at 1, 1", "Double-click Block sketch, pull an edge or type 5.", "Cut list."];
P.notes = `<p><b>Work on the part itself.</b> Pull a face, an edge of a sketch or a hole, right click for the rest, and type exact sizes on one line in plain words.</p>
<h3>How it beats Fusion on this job</h3><ul><li>Pick a face and its arrow is there. Pull it and the size that made it follows, with no tool to open first.</li><li>One line takes the whole hole: <span class="mono">hole 3/8 through at 1, 1</span>. The command line and the AI connector use the same words.</li><li>The right click menu holds only what fits, and never covers the part.</li><li>A broken step says what broke, why, and what to do, with a button that opens it.</li></ul>
<h3>Pain points it answers</h3><ul><li>Row 10, hard to learn: grab it and pull. The slim bar still names every tool.</li><li>Row 5, slow: fewest trips to the bar, and the widest view.</li><li>Row 4, what is loose: counted in the bar. Pick the count and the loose ones light up.</li><li>Row 6, undo: a pull is one step, and undo takes it back whole.</li><li>Row 11, versions: a saved version asks why.</li></ul>
<h3>For</h3><p>The fastest once you know it, and the most fun to use.</p><h3>Against</h3><p>The typed line sits low, so your eyes leave the shape to read it. It is easy to pull a face you only meant to pick, though undo brings it back.</p>`+MOCK;
bindTips(); bindTimeline(); boot();
