
/* ---------- 12. Every tool has a home, and says honestly when it is not live here ---------- */
const I = (d, more = "") => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d.split("|").map((p) => p[0] === "." ? `<path class="acc" d="${p.slice(1)}"/>` : `<path d="${p}"/>`).join("")}${more}</svg>`;
const ICON = {
  pull: "M4 17h16v4H4z|.M12 3v11M8.5 6.500L12 3l3.5 3.5M8.5 10.500L12 14l3.500-3.5",
  sketch: "M3 17l6 3 12-6-6-3z|.M9 14l8-10 2.4 1.8-8 10-3 1.2z", rect: "M4 7h16v11H4z|.M4 4h16M4 2.8v2.4M20 2.8v2.4", circle: "M12 4a8 8 0 100 16 8 8 0 000-16z|.M4 12h16", line: "M5 19L19 5|.M3.5 17.5h3v3h-3zM17.5 3.5h3v3h-3z",
  size: "M4 6v12M20 6v12|.M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3", extrude: "M4 16l8 4 8-4-8-4z|.M12 13V3M8.5 6.5L12 3l3.5 3.5", hole: "M3 12l9-5 9 5-9 5z|.M12 9.8c2 0 3.4.9 3.4 2.2s-1.4 2.2-3.4 2.2-3.4-.9-3.4-2.2S10 9.8 12 9.8z|M3 12v3l9 5 9-5v-3",
  revolve: "M12 3v18|M12 6h5v12h-5|.M5 8c-2 2.6-2 5.4 0 8l1.8-2.6", fillet: "M5 20V12a7 7 0 017-7h8|.M5 5h3M5 5v3", chamfer: "M5 20v-8l7-7h8|.M5 5h3M5 5v3", shell: "M4 5v14h16V5h-4v10H8V5z", combine: "M4 9h10v10H4z|.M10 5h10v10H10z", pattern: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4z|.M15 15h5v5h-5z", mirror: "M9 6v12L3 18z|.M12 3v18|M15 6v12l6 0z", arc: "M4 18A14 14 0 0118 5|.M2.5 16.500h3v3h-3zM16.5 3.500h3v3h-3z", slot: "M8 7h8a5 5 0 010 10H8A5 5 0 018 7z|.M8 12h8", trim: "M4 20L20 4|.M5 5l14 14", polygon: "M8 4h8l4 8-4 8H8l-4-8z",
  finish: "M4 12.500l5.5 5.500L20 6.5", list: "M9 6h11M9 12h11M9 18h11|.M4 6h1.500M4 12h1.500M4 18h1.5", checks: "M4 4h16v16H4z|.M8 12l3 3 5-6", files: "M6 3h8l4 4v14H6z|.M9 14h6M12 11v6", templates: "M4 20V9l8-5 8 5v11|.M9 20v-6h6v6", parts: "M12 3l8 4.500v9L12 21l-8-4.500v-9z|.M4 7.500l8 4.5 8-4.500M12 12v9", sizes: "M3 9h18v6H3z|.M7 9v3M11 9v4M15 9v3M19 9v4", sheet: "M3 18h10l5-12|.M13 18l1-2.4", renders: "M4 6h16v12H4z|.M4 16l5-5 4 4 3-3 4 4", open: "M3 19V6h6l2 2h10v11z", versions: "M12 4a8 8 0 11-7.5 5.2|M4 4v5h5|.M12 8v4.500l3 1.8", rules: "M5 3h14v18H5z|.M8 8h2M8 12h2M8 16h2|M12 8h4M12 12h4M12 16h4", ai: "M4 5h16v11h-8l-5 4v-4H4z|.M8 10.500h8", undo: "M9 7L4 12l5 5|M4 12h10a5 5 0 015 5v1", redo: "M15 7l5 5-5 5|M20 12H10a5 5 0 00-5 5v1", find: "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13z|.M15.5 15.500L20.5 20.5", close: "M6 6l12 12M18 6L6 18", eye: "M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z|.M12 9.500a2.5 2.5 0 100 5 2.5 2.5 0 000-5z", lock: "M6 11h12v9H6z|M8.5 11V8a3.5 3.5 0 017 0v3|.M9 15.5h6", locks: "M5 5v14M19 5v14|.M9 10h6M9 14h6", loft: "M4 17c5 3 11 3 16 0|M8 6c2.500 1.500 5.500 1.500 8 0|.M4 17L8 6M20 17L16 6", bringin: "M20 4v16H8|.M4 12h10M10 8l4 4-4 4", settings: "M4 7h10M18 7h2M4 17h2M10 17h10|.M14 5h4v4h-4zM6 15h4v4H6z", help: "M12 4a8 8 0 100 16 8 8 0 000-16z|.M9.8 10a2.3 2.3 0 114 1.500c-1 .8-1.8 1.2-1.8 2.300M12 16.500v.2", more: "M5 12h.1M12 12h.1M19 12h.1", home: "M4 11l8-7 8 7v9H4z", measure: "M3 16L16 3l5 5L8 21z|.M8 11l2 2M11 8l3 3M14 5l2 2", section: "M4 4h16v16H4z|.M4 20L20 4", member: "M3 15l14-9 4 2.5-14 9z|.M3 15v3l4 2.500v-3", look: "M12 4a8 8 0 100 16z|M12 4a8 8 0 010 16",
};
const icon = (n) => I(ICON[n] || ICON.more);
// name, what a person calls it, key, group, live here, what it will do
const TOOLS = [
  ["plane", "New sketch", "", "Sketch", 1, "sketch"], ["rect", "Rectangle", "R", "Sketch", 1], ["circle", "Circle", "C", "Sketch", 1], ["line", "Line", "L", "Sketch", 1], ["size", "Size", "D", "Sketch", 1], ["finish", "Finish sketch", "", "Sketch", 1], ["lock", "Fix sizes", "", "Sketch", 1, "lock"],
  ["arc", "Arc", "", "Sketch", 0, "", "Click both ends, then a point on the curve. Type the radius."], ["slot", "Slot", "", "Sketch", 0, "", "Click both ends, type length and width."], ["polygon", "Polygon", "", "Sketch", 0, "", "Pick the middle, type the number of sides and the size across the flats."], ["trim", "Trim", "T", "Sketch", 0, "trim", "Pick the piece of line to take away or stretch."], ["offset", "Offset", "O", "Sketch", 0, "rect", "Pick lines, then type how far to copy them to one side."], ["guide", "Guide line", "X", "Sketch", 0, "line", "Turns a line into one to draw against. It is never cut."], ["locks", "Locks", "", "Sketch", 0, "locks", "Level, plumb, equal, middle and the rest, picked on the lines."], ["project", "Bring in", "P", "Sketch", 0, "bringin", "Pick model edges or a file to draw against."],
  ["extrude", "Extrude", "E", "Solid", 1], ["hole", "Hole", "H", "Solid", 1], ["pull", "Push pull", "Q", "Solid", 1], ["move", "Move", "M", "Solid", 0, "", "Pick a part, then type how far or how much to turn."], ["revolve", "Revolve", "", "Solid", 0, "", "Pick a shape and a line, type the angle."], ["fillet", "Fillet", "F", "Solid", 0, "", "Pick edges, type the radius."], ["chamfer", "Chamfer", "", "Solid", 0, "", "Pick edges, type the size."], ["shell", "Shell", "", "Solid", 0, "", "Pick the open face, type the wall."], ["combine", "Combine", "", "Solid", 0, "", "Pick two parts, then join, cut or keep what they share."], ["pattern", "Pattern", "", "Solid", 0, "", "Pick a step, type how many and how far apart."], ["mirror", "Mirror", "", "Solid", 0, "", "Pick a step and a plane."], ["member", "Tube and angle", "", "Solid", 0, "", "Pick two points, then the stock. Square or 45 ends."], ["loft", "Sweep, loft", "", "Solid", 0, "loft", "Pick the shapes, then the path."],
  ["measure", "Measure", "I", "Look", 0, "", "Pick two things. Picking one edge already shows its length."], ["section", "Section", "", "Look", 0, "", "Slice the view and drag the cut."], ["appearance", "Appearance", "A", "Look", 0, "look", "Pick a part, then a finish."], ["dark", "Light or dark", "", "Look", 1, "look"], ["fit", "Fit the view", "F6", "Look", 1, "find"],
  ["cutlist", "Cut list", "", "Shop", 1, "list"], ["checks", "Checks", "", "Shop", 1], ["rules", "Shop rules", "", "Shop", 1], ["shopfiles", "Shop files", "", "Shop", 1, "files"], ["sheet", "Sheet metal", "", "Shop", 1], ["renders", "Renders", "", "Shop", 1],
  ["templates", "Templates", "", "Design", 1], ["parts", "Parts", "", "Design", 1], ["sizes", "Named sizes", "", "Design", 1], ["files", "Open and save", "Ctrl+S", "Design", 1, "open"], ["versions", "Versions", "", "Design", 1], ["ai", "Ask an AI", "", "Design", 1], ["settings", "Settings", "", "Design", 1], ["help", "Help", "F1", "Design", 1], ["undo", "Undo", "Ctrl+Z", "Design", 1], ["redo", "Redo", "Ctrl+Y", "Design", 1],
].map(([id, name, key, group, live, ic, will]) => ({ id, name, key, group, live: !!live, icon: ic || id, will }));
const toolBy = (id) => TOOLS.find((t) => t.id === id);
const PANELS = ["checks", "rules", "shopfiles", "sheet", "renders", "templates", "parts", "sizes", "files", "versions", "ai", "settings"];
function useTool(id) {
  S.search = null;
  const t = toolBy(id);
  if (!t.live) { S.panel = "tool:" + id; if (S.tool) cancel(true); return refresh(); }
  if (PANELS.includes(id)) return act("panel", id);
  if (id === "cutlist") return P.cutlist();
  if (id === "finish") { finish(); return refresh(); }
  if (id === "lock") { const s = S.sk || (S.doc.steps.filter((q) => stepLoose(q)).pop() || {}).id; if (s) lockSketch(s); else { say("Nothing is loose."); refresh(); } return; }
  if (id === "help") return openHelp("contents");
  if (id === "undo") return undo(); if (id === "redo") return redo();
  if (id === "fit") return go(fitTo(modelPts()));
  start(id);
}
const close = `<button class="x" data-act="closepanel" aria-label="Close">${icon("close")}</button>`;
const notHere = (t) => `<p class="mock"><b>Not in this mock-up.</b> ${t}</p>`;
const stateWord = { pass: "Pass", fail: "Fail", not: "Not covered", none: "Nothing yet" };
const mark = (s) => `<span class="st ${s}">${s === "pass" ? "\u2713" : s === "fail" ? "\u2717" : "\u25CB"} ${s === "not" ? "Not checked" : stateWord[s]}</span>`;
const PANEL = {
  checks: () => ["Checks", `<ul class="rows">${checks(M).map((c, i) => `<li tabindex="0" data-tip="check:${i}"><div><b>${c.name}</b><span>${esc(c.says)}</span></div>${mark(c.state)}</li>`).join("")}${ruleRows().length ? `<li><div><b>Shop rules</b><span>${ruleTally()}</span></div><button data-act="panel:rules">Open</button></li>` : ""}</ul><p class="fine">A pass covers only the line it is on.</p>`],
  parts: () => ["Parts", M.parts.length ? `<ul class="rows">${M.parts.map((p) => `<li><button class="eye" aria-pressed="${!S.hidden.has(p.id)}" aria-label="Show ${esc(p.name)}" data-act="hide:${p.id}">${icon("eye")}</button><div><input class="name" aria-label="Name of ${esc(p.name)}" value="${esc(p.name)}" data-change="rename" data-id="${p.id}"><span class="mono">${p.words}, ${lb(p.lb)} lb</span></div><select aria-label="Material of ${esc(p.name)}" data-change="mat" data-id="${p.id}">${Object.keys(MATERIALS).map((k) => `<option value="${k}"${k === p.mat ? " selected" : ""}>${MATERIALS[k][0]}</option>`).join("")}</select></li>`).join("")}</ul><p class="fine">Wood weights are the shop's estimates.</p>` : `<p>No parts yet. Sketch a shape, then extrude it.</p>`],
  sizes: () => ["Named sizes", sizesOf(S.doc, M).length ? `<ul class="rows tight">${sizesOf(S.doc, M).map((z) => `<li><div>${esc(z.name)}</div><button class="num" data-tip="size:${z.key.split(".").pop()}" data-act="size:${z.id}:${z.key}">${z.key.endsWith("depth") ? fmtT(z.v) : fmt(z.v)}</button></li>`).join("")}</ul>${notHere("Tying one size to another, such as shelf = width / 2.")}` : `<p>Sizes show here by name as you make them, for example Plate width.</p>`],
  sheet: () => ["Sheet metal", `<dl class="facts"><dt>Sheet</dt><dd>${esc((M.parts.find((p) => gaugeOf(p.t)) || {}).words || "No sheet part yet")}</dd><dt>Inside bend</dt><dd>from the shop's bend table</dd><dt>Relief</dt><dd>round</dd><dt>Flat pattern</dt><dd>beside the folded part, live</dd></dl>${notHere("Pick an edge, choose Flange, type the height and angle. Bends come here after the shop's test bends.")}`],
  shopfiles: () => { const c = cutList(M); return ["Shop files", `${c.good ? "" : `<p class="warn">${c.rows.length ? "Fix the broken step first. No files are made from a design that did not build." : "No parts yet."}</p>`}<ul class="rows"><li><div><b>Cut list</b><span>CSV, works here</span></div><button data-act="csv" ${c.good ? "" : "disabled"}>Save</button></li>${["Laser DXF, one per sheet part", "Saw list", "Shop drawings, PDF", "STEP, GLB and STL"].map((n) => `<li><div><b>${n}</b><span>Not in this mock-up</span></div></li>`).join("")}</ul>`]; },
  renders: () => ["Renders", `<div class="looks"><span>Raw steel</span><span>Black powder coat</span><span>Walnut top</span></div>${notHere("Pick a look and a view, and a still picture is made while you go on working.")}`],
  templates: () => ["Templates", `<ul class="rows">${["Platform bed", "Picket bed", "Media console", "Display case", "Wine fridge bar", "Conference table", "Framed wall panel", "Coffee, end or sofa table"].map((n) => `<li><div><b>${n}</b></div></li>`).join("")}</ul>${notHere("Picking one opens it with its sizes ready to change.")}`],
  files: () => ["Open and save", `<label class="fld">Name<input id="docname" value="${esc(S.doc.name)}" data-change="docname"></label>${saveWhere()}<div class="btns"><button data-act="savefile">Save a copy as a file</button><label class="btn">Open a file<input type="file" accept=".json" data-change="openfile" aria-label="Open a design file"></label></div><button class="link" data-act="panel:versions">Save a named version</button><button class="link" data-act="new2">Start a new design</button><button class="link" data-act="library">See all your designs</button><p class="fine">The file is plain text and it is yours. This mock-up forgets everything when the page closes, so save a copy if you want it back.</p>`],
  versions: () => ["Versions", `<form data-go="version"><label class="fld">Why this version?<input id="why" placeholder="First size that fits the leg" maxlength="120" autocomplete="off"></label><button class="go">Save version ${S.versions.length + 1}</button></form>${S.versions.length ? `<ul class="rows">${S.versions.slice().reverse().map((v) => `<li><div><b>Version ${v.n}</b><span>${esc(v.why)}</span><span class="mono">${esc(sinceThen(v))}</span></div><button data-act="restore:${v.n}">Open</button></li>`).join("")}</ul>` : `<p class="fine">Only versions you name are kept here. Everyday changes are in the steps.</p>`}`],
  rules: () => ["Shop rules", rulesBody()],
  settings: () => ["Settings", `<label class="tick"><input type="checkbox" data-change="tips" ${S.tips ? "checked" : ""}> Show a help card when I rest on a tool, a size or a check</label><p class="fine">F1 opens Help either way.</p>${notHere("Key choices and how sizes are rounded.")}`],
  ai: () => ["Ask an AI", `<p>This is where asking an AI will go. It comes after version 1.</p><p class="fine">Everything on this screen works without it.</p>`],
};
function panelHTML(name) {
  if (name.startsWith("tool:")) { const t = toolBy(name.slice(5)); return { title: t.name, html: `<p>${t.will}</p>${notHere("It has a place here so nothing gets lost.")}` }; }
  const [title, html] = PANEL[name](); return { title, html };
}
function sinceThen(v) {
  const a = sizesOf(v.doc), b = sizesOf(S.doc), out = [];
  for (const z of a) { const y = b.find((q) => q.id === z.id && q.key === z.key); if (y && Math.abs(y.v - z.v) > EPS) out.push(`${y.name} ${fmt(z.v)} to ${fmt(y.v)}`); }
  const more = S.doc.steps.filter((s) => !stepOf(s.id, v.doc)), less = v.doc.steps.filter((s) => !stepOf(s.id));
  if (more.length) out.push(`added ${more.map((s) => s.name).join(", ")}`); if (less.length) out.push(`took out ${less.map((s) => s.name).join(", ")}`);
  return out.length ? "Since then: " + out.join("; ") : "Same as now";
}
function openSearch() { if (S.tool) cancel(true); S.search = { q: "", i: 0 }; S.panel = null; refresh(); const el = $("#find"); if (el) { el.value = ""; el.focus(); } }
function found() { const q = S.search.q.trim().toLowerCase(); return TOOLS.filter((t) => !q || t.name.toLowerCase().includes(q) || t.group.toLowerCase().startsWith(q) || (t.will || "").toLowerCase().includes(q)).sort((a, b) => q ? rank(b, q) - rank(a, q) : 0); }
const rank = (t, q) => { const n = " " + t.name.toLowerCase(); return n.startsWith(" " + q) ? 3 : n.includes(" " + q) ? 2 : n.includes(q) ? 1 : 0; };
const searchList = () => { const f = found(); return f.length ? f.map((t, i) => `<button role="option" aria-selected="${i === S.search.i}" class="hit${i === S.search.i ? " on" : ""}" data-act="use:${t.id}">${icon(t.icon)}<span>${t.name}</span><em>${t.live ? t.group : "not in this mock-up"}</em>${t.key ? `<kbd>${t.key}</kbd>` : ""}</button>`).join("") : `<p class="fine">No tool by that name.</p>`; };
const searchBox = () => `<div class="find"><label class="sr" for="find">Find a tool</label><input id="find" data-on="find" placeholder="Find a tool" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="hits"></div><div id="hits" class="hits scroll" role="listbox">${searchList()}</div>`;

/* ---------- 13. Shop rules: plain lines a person can read, measured on the live model ---------- */
const EXAMPLE_RULES = `Example rules, made up for this mock-up. Not real shop numbers.
Hole to edge: at least 5/8
Hole to hole: at least 1
Hole size: at least 1/4
Part thickness: at least 11 ga
Longest side: at most 96
Part weight: at most 50 lb
Bend radius: at least 1/8
Draft: Hole to edge: at least 3/4`;
const holesOf = (m) => m.parts.flatMap((p) => p.solids.flatMap((s) => s.cuts.filter((c) => c.round).map((c) => ({ p, s, c }))));
const rimOf = (c) => c.pts.map((q) => at3(c.page, ...q));
const MEASURES = {
  "hole to edge": ["No holes yet.", "from the edge of", (m) => holesOf(m).map(({ p, s, c }) => { const f = solidFaces(s).find((g) => dot(g.n, c.page.n) > 0.999 && Math.abs(dot(sub(c.page.o, g.F.o), g.n)) < 1e-5); if (!f) return null; const q = to2(f.F, at3(c.page, c.round[0], c.round[1])).slice(0, 2); let b = null; f.pts.forEach((a, i) => { const e = f.pts[(i + 1) % f.pts.length], d = segDist(a, e, q); if (!b || d < b.d) { const t = ((q[0] - a[0]) * (e[0] - a[0]) + (q[1] - a[1]) * (e[1] - a[1])) / ((e[0] - a[0]) ** 2 + (e[1] - a[1]) ** 2); b = { d, at: [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t], line: [a, e] }; } }); const k = b.d > EPS ? c.round[2] / b.d : 0; return { v: b.d - c.round[2], who: c.name, of: p.name, part: p.id, step: c.step, p: at3(f.F, ...q), from: at3(f.F, ...q.map((x, i) => x + (b.at[i] - x) * k)), to: at3(f.F, ...b.at), side: b.line.map((x) => at3(f.F, ...x)), ring: rimOf(c) }; }).filter(Boolean)],
  "hole to hole": ["Needs two holes in one part.", "from", (m) => { const h = holesOf(m), out = []; h.forEach((a, i) => h.slice(i + 1).forEach((b) => { if (a.p !== b.p || Math.abs(dot(a.c.page.n, b.c.page.n)) < 0.999) return; const A = at3(a.c.page, a.c.round[0], a.c.round[1]), q = to2(a.c.page, at3(b.c.page, b.c.round[0], b.c.round[1])), L = Math.hypot(q[0] - a.c.round[0], q[1] - a.c.round[1]) || 1, v = L - a.c.round[2] - b.c.round[2], on = (r) => at3(a.c.page, ...[0, 1].map((i) => a.c.round[i] + (q[i] - a.c.round[i]) * r / L)); out.push({ v, who: a.c.name, of: b.c.name, part: a.p.id, step: b.c.step, p: A, from: on(a.c.round[2]), to: on(L - b.c.round[2]), ring: rimOf(a.c), ring2: rimOf(b.c) }); })); return out; }],
  "hole size": ["No holes yet.", "across, in", (m) => holesOf(m).map(({ p, c }) => ({ v: c.round[2] * 2, who: c.name, of: p.name, part: p.id, step: c.step, p: at3(c.page, c.round[0], c.round[1]), ring: rimOf(c) }))],
  "part thickness": ["No parts yet.", "thick", (m) => m.parts.map((p) => ({ v: p.t, who: p.name, part: p.id, step: p.id, p: middleOf(p), t: 1 }))],
  "longest side": ["No parts yet.", "long", (m) => m.parts.map((p) => ({ v: Math.max(p.size[0], p.t), who: p.name, part: p.id, step: p.solids[0].sketch || p.id, p: middleOf(p) }))],
  "part weight": ["No parts yet.", "", (m) => m.parts.map((p) => ({ v: p.lb, who: p.name, part: p.id, step: p.id, p: middleOf(p), lb: 1 }))],
};
const middleOf = (p) => [0, 1, 2].map((k) => (Math.min(...p.pts.map((q) => q[k])) + Math.max(...p.pts.map((q) => q[k]))) / 2);
function readRule(text) {
  const m = text.trim().match(/^(.+?)\s*:?\s+(at least|at most|no less than|no more than)\s+(.+?)\.?$/i);
  if (!m) return { err: `"${text.trim()}" is not a rule yet. Write it as: Hole to edge: at least 5/8` };
  const what = m[1].trim().replace(/^the /i, "").replace(/([^su])s$/i, "$1").toLowerCase(), least = /least|less/i.test(m[2]), heavy = /weight/.test(what), r = heavy ? (isFinite(parseFloat(m[3])) ? { v: parseFloat(m[3]) } : { err: "Type the weight in pounds, for example 50 lb." }) : parseLen(m[3]);
  if (r.err) return r; if (r.v <= 0) return { err: "A rule needs a number above 0." };
  return { what, least, v: r.v, heavy, key: Object.keys(MEASURES).find((k) => k === what || k === what.replace(/^part /, "")) || null, text: `${what[0].toUpperCase()}${what.slice(1)}: at ${least ? "least" : "most"} ${heavy ? `${r.v} lb` : fmtT(r.v)}` };
}
const sameRule = (r) => S.doc.rules.rows.find((q) => q !== r && !q.draft && q.text !== r.text && readRule(q.text).what === readRule(r.text).what);
function runRule(r, m = M) {
  if (r.draft) return { state: "draft", says: `A draft has no effect until a person approves it.${sameRule(r) ? ` It would take the place of "${sameRule(r).text}".` : ""}`, hits: [] };
  const q = readRule(r.text); if (q.err) return { state: "not", says: q.err, hits: [] };
  if (!q.key) return { state: "not", says: `Nothing in this mock-up can measure "${q.what}", so it is not covered.`, hits: [] };
  const [none, word, get] = MEASURES[q.key], h = get(m), num = (v) => q.heavy ? `${lb(v)} lb` : gaugeOf(v) ? fmtT(v) : fmt(v);
  if (!h.length) return { state: "not", says: none, hits: [] };
  const ok = (v) => q.least ? v >= q.v - 1e-6 : v <= q.v + 1e-6, bad = h.filter((x) => !ok(x.v)), worst = h.slice().sort((a, b) => q.least ? a.v - b.v : b.v - a.v)[0];
  const tell = (x) => `${x.who} is ${num(x.v)}${word ? " " + word : ""}${x.of && word ? " " + x.of : ""}`;
  return bad.length ? { state: "fail", says: `${bad.map(tell).join(". ")}. The rule wants at ${q.least ? "least" : "most"} ${num(q.v)}.`, hits: bad } : { state: "pass", says: `${h.length > 1 ? "Closest: " : ""}${tell(worst)}.`, hits: [worst] };
}
const ruleRows = (m = M) => S.doc.rules ? S.doc.rules.rows.map((r, i) => ({ ...r, i, ...runRule(r, m) })) : [];
const ruleTally = (m = M) => { const r = ruleRows(m), n = (s) => r.filter((q) => q.state === s).length; return `${n("pass")} pass, ${n("fail")} fail, ${n("not")} not covered${n("draft") ? `, ${plural(n("draft"), "draft")} with no effect` : ""}`; };
const readRules = (text, name) => { const L = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), note = L[0] && readRule(L[0]).err ? L.shift() : ""; return { name, note, rows: L.slice(0, 200).map((t) => /^draft:\s*/i.test(t) ? { text: t.replace(/^draft:\s*/i, ""), draft: true } : { text: t }) }; };
const rulesText = () => [S.doc.rules.note, ...S.doc.rules.rows.map((r) => (r.draft ? "Draft: " : "") + r.text)].filter(Boolean).join("\n");
const ruleMark = { pass: "\u2713 Pass", fail: "\u2717 Fail", not: "\u25CB Not covered", draft: "Draft" };
const ruleRow = (r) => `<li class="rule ${r.state}${S.lightRule === r.i && S.light ? " on" : ""}"><button class="show" data-tip="rule:${r.i}" data-act="rule:${r.i}" ${r.hits.length ? "" : "aria-disabled=true"}><b>${esc(r.text)}</b><span>${esc(r.says)}</span></button><span class="st ${r.state}">${ruleMark[r.state]}</span>${r.draft ? `<div class="btns"><button class="go" data-act="approve:${r.i}">Approve</button><button data-act="droprule:${r.i}">Throw away</button></div>` : S.lightRule === r.i && S.light ? `<div class="btns">${r.state === "fail" ? fixBtn(r) + r.hits.slice(0, 2).map((h) => `<button data-act="edit:${h.step}">Edit ${esc(partName(h.step))}</button>`).join("") : ""}<button data-act="editrule:${r.i}">Change the rule</button></div>` : ""}${S.editRule === r.i ? `<form data-go="saverule" class="line"><input id="ruletext" aria-label="Rule" value="${esc(r.text)}" autocomplete="off"><button class="go">Keep</button></form>${S.ruleErr ? `<p class="warn">${esc(S.ruleErr)}</p>` : ""}` : ""}</li>`;
function rulesBody() {
  if (!S.doc.rules) return `<p>No rule file is open, so shop rules are not checked.</p><div class="btns"><button class="go" data-act="examplerules">Load the example rules</button><label class="btn">Open your rule file<input type="file" accept=".txt,text/plain" data-change="openrules" aria-label="Open a rule file"></label></div><p class="fine">A rule file is plain lines, such as "Hole to edge: at least 5/8".</p>`;
  return `<p class="fine">${S.doc.rules.note.startsWith(S.doc.rules.name) ? "" : esc(S.doc.rules.name) + ". "}${esc(S.doc.rules.note)}</p><p class="tally">${ruleTally()}</p><ul class="rules">${ruleRows().map(ruleRow).join("")}</ul>${S.ruleBulk ? `<form data-go="allrules"><label class="fld">All rules, one to a line<textarea id="rulebulk" rows="8">${esc(rulesText())}</textarea></label><button class="go">Use these</button></form>` : ""}<div class="btns"><button data-act="addrule">Add a rule</button><button data-act="bulkrules">Edit as text</button><button data-act="saverules">Save file</button><label class="btn">Open file<input type="file" accept=".txt,text/plain" data-change="openrules" aria-label="Open a rule file"></label></div>`;
}
const setRules = (label, fn) => { const d = clone(S.doc); fn(d); keep(d, label); S.editRule = null; S.ruleErr = null; S.ruleBulk = false; refresh(); };
function showRule(i) {
  const r = ruleRows()[i]; if (!r || !r.hits.length) { S.light = null; S.lightRule = null; if (r) say(r.says); return refresh(); }
  if (S.tool) cancel(true); S.sel = null; S.lightRule = i; S.light = { parts: [...new Set(r.hits.map((h) => h.part))], bad: r.state === "fail", spots: r.hits, thin: r.hits.every((h) => h.ring) }; refresh();
  if (r.hits.some((h) => { const [x, y] = toScreen(h.p), g = pick(x, y, false); return !g || g.part !== h.part; })) look("home");
}

/* ---------- 14. What the buttons do ---------- */
function saveAs(name, text, type) { const a = document.createElement("a"), u = URL.createObjectURL(new Blob([text], { type })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
function readDoc(text) { // a file from outside: every part of it is checked before it is used
  const d = JSON.parse(text).design, num = (v) => { if (typeof v !== "number" || !isFinite(v) || Math.abs(v) > FARTHEST) throw 0; }, str = (v) => { if (typeof v !== "string" || v.length > 200) throw 0; };
  const spot = (on) => { if (typeof on === "string") { if (!PLANES[on]) throw 0; } else { str(on.part); str(on.solid); str(on.face); } };
  if (!Array.isArray(d.steps) || d.steps.length > 500) throw 0; str(d.name); num(d.next); if (d.marker !== null) num(d.marker);
  if (d.rules) { str(d.rules.name); str(d.rules.note); d.rules.rows.forEach((r) => str(r.text)); }
  for (const s of d.steps) { str(s.id); str(s.name); if (!/^\d+$/.test(s.id)) throw 0;
    if (s.type === "sketch") { spot(s.on); str(s.onName); s.shapes.forEach((q) => { if (q.kind === "rect") [q.x, q.y, q.w, q.h].forEach(num); else if (q.kind === "circle") [q.x, q.y, q.d].forEach(num); else if (q.kind === "line") { if (q.pts.length > 500) throw 0; q.pts.flat().forEach(num); num(q.loose); } else throw 0; if (typeof q.set !== "object") throw 0; }); }
    else if (s.type === "extrude") { if (s.on) { spot(s.on); str(s.onName); if (typeof s.on === "string") throw 0; } else str(s.sketch); if (s.depth !== "through") num(s.depth); if (!["new", "join", "cut"].includes(s.op) || !MATERIALS[s.mat]) throw 0; }
    else if (s.type === "hole") { spot(s.on); [s.x, s.y, s.d].forEach(num); if (s.depth !== "through") num(s.depth); if (typeof s.set !== "object") throw 0; } else throw 0; }
  for (const s of d.steps) for (const k in s.tie || {}) { const t = s.tie[k]; if (!Array.isArray(t) || t.length !== 4) throw 0; str(k); str(t[0]); str(t[1]); num(t[2]); num(t[3]); }
  (d.main || []).forEach((m) => { if (m.length !== 3) throw 0; m.forEach(str); });
  build(d); return d;
}
const ACTS = {
  use: useTool, tool: useTool, finish: () => { finish(); refresh(); }, commit, cancel: () => escape(), undo, redo, look, edit: (id) => editStep(id), editat: (a) => { const [id, i] = a.split(":"); editStep(id, +i); },
  size: (a) => { const i = a.indexOf(":"); S.panel = null; editSize(a.slice(0, i), a.slice(i + 1)); }, del: removeStep, off: toggleStep, roll: (n) => rollTo(+n), lock: lockSketch,
  panel: (n) => { if (S.tool) cancel(true); S.search = null; S.menu = false; S.panel = S.panel === n ? null : n; S.light = null; refresh(); const f = S.panel && $("#panel input, #panel button.go"); if (f && !P.keepFocus) f.focus(); },
  closepanel: () => { S.panel = null; S.search = null; S.light = null; refresh(); }, op: (v) => { const T = S.tool; T.op = v; T.opSet = true; if (v !== "cut" && T.fields.depth.val === "through") setField("depth", "1"); refresh(); }, below: () => { S.tool.below = !S.tool.below; refresh(); }, through: () => setField("depth", "through"),
  hide: (id) => { S.hidden.has(id) ? S.hidden.delete(id) : S.hidden.add(id); refresh(); }, rename: (v, el) => rename(el.dataset.id, v), mat: (v, el) => change(`Material to ${MATERIALS[v][0]}`, (d) => { stepOf(el.dataset.id, d).mat = v; }),
  docname: (v) => { S.doc = { ...S.doc, name: v.trim().slice(0, 60) || "Untitled" }; refresh(); }, new: () => { keep({ name: "Untitled", steps: [], next: S.doc.next, marker: null, rules: S.doc.rules }, "New design"); S.panel = null; S.tool = null; S.sk = null; S.sel = null; say("New design. Undo brings the old one back."); refresh(); look("home"); },
  savefile: () => { saveAs(`${S.doc.name}.json`, JSON.stringify({ kind: "Ivaldi CAD screen mock-up", design: S.doc }, null, 1), "application/json"); say("Saved to your downloads."); refresh(); },
  openfile: async (f) => { if (!f) return; try { const d = readDoc(await f.text()); keep(d, `Open ${d.name}`); S.tool = null; S.sk = null; S.panel = null; say(`Opened ${d.name}.`); refresh(); look("home"); } catch { say("That file is not a design saved from this mock-up. Nothing was changed.", true); refresh(); } },
  csv: () => { const c = cutList(M); if (!c.good) return; const q = (v) => `"${String(v).replace(/"/g, '""').replace(/^([=+@-])/, "'$1")}"`; saveAs(`${S.doc.name} cut list.csv`, ["Part,Size (in),Material,Qty,Weight (lb),Cuts", ...c.rows.map((r) => [q(r.name), q(r.words), q(r.mat), r.qty, lb(r.lb), q(r.cuts)].join())].join("\n"), "text/csv"); },
  version: (why) => { why = (why || "").trim(); if (!why) { say("Type a short reason first, so the version means something later.", true); return refresh(); } S.versions.push({ n: S.versions.length + 1, why, doc: clone(S.doc) }); const el = $("#why"); if (el) { el.value = ""; el.blur(); } say(`Version ${S.versions.length} saved: ${why}.`); refresh(); },
  restore: (n) => { const v = S.versions.find((q) => q.n === +n); keep(clone(v.doc), `Open version ${n}`); S.sk = null; say(`Opened version ${n}. Undo goes back.`); refresh(); look("home"); },
  search: openSearch, find: (v) => { S.search.q = v; S.search.i = 0; refresh(); }, notes: () => { S.notes = !S.notes; refresh(); if (S.notes) $("#notes .x").focus(); }, seven: () => { S.seven = !S.seven; S.notes = false; refresh(); }, cutlist: () => P.cutlist(),
  examplerules: () => setRules("Load the example rules", (d) => { d.rules = readRules(EXAMPLE_RULES, "Example rules"); }), openrules: async (f) => { if (!f) return; const t = await f.text(), r = t.length < 1e5 ? readRules(t, f.name.slice(0, 60)) : null; if (!r || !r.rows.some((q) => !readRule(q.text).err)) { say("That file has no line written as a rule, such as: Hole to edge: at least 5/8", true); return refresh(); } setRules(`Open rules ${f.name}`, (d) => { d.rules = r; }); },
  rule: (i) => showRule(+i), editrule: (i) => { S.editRule = +i; S.ruleErr = null; refresh(); const e = $("#ruletext"); if (e) { e.focus(); e.select(); } }, addrule: () => { setRules("Add a rule", (d) => { d.rules.rows.push({ text: "Hole to edge: at least 5/8" }); }); act("editrule", S.doc.rules.rows.length - 1); },
  saverule: (v) => { const r = readRule(v), i = S.editRule; if (r.err) { S.ruleErr = r.err; return refresh(); } setRules(`Rule to ${r.text}`, (d) => { d.rules.rows[i].text = r.text; }); if (S.light) showRule(i); }, droprule: (i) => { S.light = null; setRules("Take out a rule", (d) => d.rules.rows.splice(+i, 1)); },
  bulkrules: () => { S.ruleBulk = !S.ruleBulk; refresh(); }, allrules: () => { const v = $("#rulebulk").value; $("#rulebulk").blur(); setRules("Edit the rules", (d) => { const r = readRules(v, d.rules.name); d.rules = r; }); }, saverules: () => saveAs("shop rules.txt", rulesText(), "text/plain"),
  approve: (i) => setRules("Approve a rule", (d) => { const r = d.rules.rows[+i], w = readRule(r.text).what; const old = d.rules.rows.findIndex((q, k) => k !== +i && !q.draft && readRule(q.text).what === w); delete r.draft; if (old >= 0) d.rules.rows.splice(old, 1); }),
};
function act(name, arg, el) { const f = ACTS[name]; if (f) f(arg, el); }
document.addEventListener("keydown", (e) => { if (e.target.id !== "find") return; const f = found(); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); S.search.i = (S.search.i + (e.key === "ArrowDown" ? 1 : -1) + f.length) % (f.length || 1); refresh(); const on = $(".hit.on"); if (on) on.scrollIntoView({ block: "nearest" }); } else if (e.key === "Enter" && f[S.search.i]) { e.preventDefault(); e.stopPropagation(); act("use", f[S.search.i].id); } else if (e.key === "Escape") { S.search = null; } }, true);

/* ---------- 15. Notes and the seven steps, off the design until asked for ---------- */
function sevenHTML() {
  const d = S.doc.steps, b = d.filter((s) => s.type === "extrude"), sk = d.filter((s) => s.type === "sketch"), h = d.some((s) => s.type === "hole");
  const done = [true, b.length > 0, sk.length > 1 && sk[1].shapes.length > 0, b.length > 1, h, S.undo.some((u) => /sketch to |width to |depth to /.test(u.label)), !!S.sawList];
  return `<div class="head">${P.grip("seven", "The 7 steps")}<button class="x" data-act="seven" aria-label="Close the 7 steps">${icon("close")}</button></div><ol>${P.seven.map((t, i) => `<li class="${done[i] ? "done" : ""}">${t}${done[i] ? ' <span class="st pass">\u2713 Done</span>' : ""}</li>`).join("")}</ol>`;
}
function chrome() {
  const n = $("#notes"); n.hidden = !S.notes; if (S.notes) put(n, `<div class="head">${P.grip("notes", "Design notes")}<button class="x" data-act="notes" aria-label="Close the notes">${icon("close")}</button></div><div class="scroll">${P.notes}<button class="go" data-act="seven">Show the 7 steps on the screen</button><p><a href="index.html">Earlier tries</a></p></div>`);
  const s = $("#seven"); s.hidden = !S.seven; if (S.seven) put(s, sevenHTML());
  const live = $("#live"), t = S.msg ? S.msg.text : S.sel ? selWords() : ""; if (live.textContent !== t) live.textContent = t;
}
