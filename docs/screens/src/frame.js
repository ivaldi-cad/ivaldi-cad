
/* ---------- 20. The frame: title, tools, tree and the timeline drawn as a scale rule ---------- */
const toolBtn = (id) => { const t = toolBy(id), T = S.tool; return `<button class="tool${T && (T.type === id || (T.type === "plane" && id === "plane")) ? " on" : ""}${t.live ? "" : " soon"}" data-act="use:${id}"${t.live ? "" : ` aria-disabled="true"`}>${id === "rules" ? `<span class="two">${icon(t.icon)}${ruleCount()}</span>` : icon(t.icon)}<span>${SHORT[id] || t.name}</span></button>`; };
ACTS.part = (id) => { if (S.tool) cancel(true); if (!M.parts.some((q) => q.id === id)) return; tidy(); S.sel = { kind: "part", part: id }; refresh(); };
ACTS.step = (id) => { if (S.tool) cancel(true); tidy(); S.sel = { kind: "step", id }; refresh(); };
const nowMark = `<button class="now" id="now7" role="slider" aria-label="New steps go here" aria-valuemin="0" aria-valuemax="NN" aria-valuenow="AA" data-tip="now"><i></i></button>`;
/** Every step in order. Past a dozen, the ones far from where you are close up to their icon, so thirty still read. */
function timeline() {
  const d = Mv.doc, last = d.marker ?? d.steps.length, open = S.tool && S.tool.edit ? S.tool.edit.id : S.tool && !S.tool.edit && (d.steps.find((s) => !stepOf(s.id)) || {}).id || S.sk, isOn = (s) => s.id === open || (S.sel && (S.sel.kind === "step" ? S.sel.id : S.sel.kind === "cut" ? S.sel.step : null) === s.id);
  if (!d.steps.length) return `<span class="void">Each step you make lands here, by name and size.</span>`;
  const at = d.steps.findIndex(isOn), here = at < 0 ? last - 1 : at, now = nowMark.replace("NN", d.steps.length).replace("AA", last);
  return d.steps.map((s, i) => { const st = Mv.states[s.id], L = stepLoose(s), far = d.steps.length > 11 && Math.abs(i - here) > 2 && st.state !== "broken", w = st.state === "broken" ? "\u2717 broken" : s.type === "sketch" && !s.shapes.length ? "drawing" : esc(describe(s)); return `${i === last ? now : ""}<button class="step ${st.state}${isOn(s) ? " on" : ""}${far ? " far" : ""}" data-act="step:${s.id}" data-dbl="${s.id}" data-tip="step:${s.id}"${far ? ` aria-label="${esc(s.name)}, ${w}"` : ""}>${icon(s.type === "sketch" ? "sketch" : s.type)}${far ? "" : `<b>${esc(s.name)}</b><span class="mono">${w}${L && st.state === "built" ? `<i>${looseWords(looseIn(s))}</i>` : ""}</span>`}</button>`; }).join("") + (last === d.steps.length ? now : "");
}
function drawTimeline() {
  if (!put($("#rule .steps"), timeline())) return; const t = $("#rule .track"), el = $("#rule .step.on") || $("#rule .now"); if (!el) return;
  const a = el.getBoundingClientRect(), b = t.getBoundingClientRect(); if (a.right > b.right - 50) t.scrollLeft += a.right - b.right + 50; else if (a.left < b.left + 20) t.scrollLeft -= b.left + 20 - a.left;
}
function bindTimeline() { // the marker slides between steps, by hand or with the arrow keys
  const box = $("#rule"); let held = null; const stops = () => { const s = [...box.querySelectorAll(".step")].map((e) => e.getBoundingClientRect()); return [...s.map((r) => r.left), s[s.length - 1].right]; }, near = (x) => stops().reduce((b, v, i, l) => Math.abs(v - x) < Math.abs(l[b] - x) ? i : b, 0);
  box.addEventListener("pointerdown", (e) => { const m = e.target.closest(".now"); if (!m) return; held = { m, x: e.clientX, id: e.pointerId }; m.setPointerCapture(e.pointerId); });
  box.addEventListener("pointermove", (e) => { if (held) held.m.style.transform = `translateX(${e.clientX - held.x}px)`; });
  box.addEventListener("pointerup", (e) => { if (!held) return; const far = Math.abs(e.clientX - held.x) > 6, m = held.m; held = null; m.style.transform = ""; if (far) { if (S.tool) cancel(true); rollTo(near(e.clientX)); } });
  box.addEventListener("keydown", (e) => { if (!e.target.closest(".now") || !/^Arrow(Left|Right)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); const n = (S.doc.marker ?? S.doc.steps.length) + (e.key === "ArrowLeft" ? -1 : 1); if (n >= 0 && n <= S.doc.steps.length) rollTo(n); });
}

/* ---------- 20b. What fits what is picked. One order for every tool, so nothing changes places ---------- */
Object.assign(ICON, { edit: "M4 20l4-1L19 8l-3-3L5 16z|.M14 7l3 3", hide: "M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z|.M5 19L19 5", off: "M7 7a7 7 0 1010 0|.M12 3v9", del: "M6 8h12l-1 12H7z|.M4 8h16M9 8V5h6v3", whole: "M12 3l8 4v10l-8 4-8-4V7z|.M4 7l8 4 8-4M12 11v10", pickface: "M4 17V9l8-4 8 4v8l-8 4z|.M4 9l8 4 8-4-8-4z", pickedge: "M4 17V9l8-4 8 4v8l-8 4zM4 9l8 4 8-4|.M12 13v8", pickpart: "M4 17V9l8-4 8 4v8l-8 4z|.M4 9l8 4 8-4M12 13v8", pickhole: "M3 12l9-5 9 5-9 5z|.M12 9.5c2.2 0 3.6 1 3.6 2.5s-1.4 2.5-3.6 2.5-3.6-1-3.6-2.5 1.4-2.5 3.6-2.5z", none: "M6 3l12 9-5 1.5L10.5 19z", ground: "M2 14l10-5 10 5-10 5z|.M7 11.5l10 5M17 11.5l-10 5" });
const pickedStep = () => { const s = S.sel; return s && (s.kind === "step" ? s.id : s.kind === "cut" ? s.step : s.kind === "part" ? s.part : null); };
const DOING = { edit: () => { const id = pickedStep(); if (id) editStep(id); }, whole: () => { if (S.sel && S.sel.part) { S.sel = { kind: "part", part: S.sel.part }; refresh(); } }, hide: () => { if (S.sel && S.sel.part) { const id = S.sel.part; S.sel = null; act("hide", id); } }, off: () => { const id = pickedStep(); if (id) toggleStep(id); }, del: () => { const id = pickedStep(); if (id) { S.sel = null; removeStep(id); } } };
TOOLS.push(...[["edit", "Edit", ""], ["whole", "Whole part", ""], ["hide", "Hide", ""], ["off", "Turn off", ""], ["del", "Delete", "Del"]].map(([id, name, key]) => ({ id, name, key, group: "Picked", live: true, icon: id })));
const useBefore = ACTS.use; ACTS.use = ACTS.tool = (id) => { S.menu = null; if (!DOING[id]) return useBefore(id); S.search = null; if (!pickedStep() && !(S.sel && S.sel.part)) { say(`Pick a part, a hole or a step first, then ${toolBy(id).name}.`); return refresh(); } DOING[id](); };
const ORDER = ["plane", "line", "rect", "circle", "arc", "slot", "size", "lock", "trim", "project", "edit", "extrude", "hole", "fillet", "chamfer", "shell", "combine", "pattern", "mirror", "measure", "whole", "hide", "cutlist", "off", "del", "library", "templates"];
const FIT = { empty: ["plane", "rect", "circle", "library", "templates"], none: ["plane", "extrude", "hole", "measure", "cutlist"], ground: ["plane", "line", "rect", "circle", "project"], sketch: ["line", "rect", "circle", "arc", "slot", "size", "lock", "trim", "project"], face: ["plane", "size", "extrude", "hole", "shell", "whole"], edge: ["size", "fillet", "chamfer", "measure"], part: ["edit", "combine", "pattern", "mirror", "hide", "cutlist", "del"], hole: ["size", "edit", "pattern", "mirror", "off", "del"], cut: ["edit", "pattern", "mirror", "off", "del"], step: ["edit", "off", "del"], sketchstep: ["edit", "extrude", "off", "del"] };
const pickKind = () => { const s = S.sel; if (S.sk) return "sketch"; if (!s) return M.parts.length || S.doc.steps.length ? "none" : "empty"; if (s.kind === "plane") return "ground"; if (s.kind === "cut" || s.kind === "step") { const t = stepOf(s.step || s.id); return t.type === "hole" ? "hole" : t.type === "sketch" ? "sketchstep" : s.kind === "cut" ? "cut" : "step"; } return s.kind; };
const fits = () => { const f = FIT[pickKind()]; return ORDER.filter((id) => f.includes(id)); };

/* ---------- 20c. Sizes at the line, a tool's choices, and what it will do in plain words ---------- */
const freshId = () => { const T = S.tool; return T && (T.edit ? T.edit.id : (Mv.doc.steps.find((s) => !stepOf(s.id)) || {}).id); };
const opTabs = (T) => `<div class="tabs ops" role="group" aria-label="What Extrude makes">${[["new", "New part"], ["join", "Join"], ["cut", "Cut"]].map(([v, n]) => `<button aria-pressed="${T.op === v}" data-act="op:${v}" data-tip="op:${v}">${n}</button>`).join("")}</div>`;
function choices(T, bare) {
  if (!T) return ""; const st = Mv.states[freshId()] || {}, thru = `<button class="tog" aria-pressed="${T.fields.depth && T.fields.depth.val === "through"}" data-act="through">All the way</button>`;
  if (T.type === "extrude") return opTabs(T) + (T.op === "cut" ? thru : "");
  if (T.type === "hole") return `${bare ? "" : `<label class="deep">Deep ${sizeBox("depth", "data-grow")}</label>`}${thru}${(st.under || []).length || T.below ? `<label class="tick"><input type="checkbox" data-change="below" ${T.below ? "checked" : ""}> Cut ${esc((st.under || []).join(" and ") || "the part under it")} too</label>` : ""}`;
  return "";
}
const okNo = `<button class="go ok" data-act="commit" aria-label="Keep it" title="Keep it (Enter)">${icon("finish")}</button><button class="no" data-act="cancel" aria-label="Stop" title="Stop (Esc)">${icon("close")}</button>`;
/** Boxes that sit on the size lines. xy: also X and Y (pages that keep those elsewhere leave it off). */
function floats(xy, opts) {
  const T = S.tool; let h = "";
  if (T && T.bar) return h; if (T && T.placed || T && T.type === "hole" && T.edit) {
    for (const k of T.order) if (!["x", "y", "ang"].includes(k) && !(T.type === "hole" && k === "depth") || (T.type === "hole" && ["x", "y"].includes(k) && xy)) h += `<div data-at="${k}">${sizeBox(k, "data-grow")}</div>`;
    if (xy && (T.type === "rect" || T.type === "circle")) h += `<div class="pair" data-at="pair"><span>${T.type === "circle" ? "Centre" : !T.edit && T.dir[0] > 0 && T.dir[1] > 0 ? "Start" : "Corner"}</span><label>X ${sizeBox("x", "data-grow")}</label><label>Y ${sizeBox("y", "data-grow")}</label></div>`;
    if (T.type === "line") h += `<div class="pair" data-at="pair"><label>Angle ${sizeBox("ang", "data-grow")}</label></div>`;
    if (opts && (T.type === "extrude" || T.type === "hole")) h += `<div class="opts" data-at="opts">${choices(T)}${okNo}</div>`;
  } else if (T && T.type === "hole" && opts) h += `<div class="opts top" data-at="opts"><label class="deep">Size ${sizeBox("d", "data-grow")}</label>${choices(T)}</div>`;
  if (S.loose) for (const z of looseSizes(Mv, S.sk)) h += z.v === null ? "" : `<button class="ask" data-at="L${z.id}:${z.key}" data-act="size:${z.id}:${z.key}" aria-label="${esc(z.name)}, loose, ${fmt(z.v)}">${z.key.split(".").pop().replace(/^[wh]$|^d$/, "").toUpperCase()} ${fmt(z.v)}</button>`;
  return h;
}
/** One line of plain words under the view: a problem first, then what the running tool will do. */
function words() {
  const T = S.tool, f = T && T.fields && T.fields[T.active], st = T && ["hole", "extrude", "set", "rect", "circle"].includes(T.type) && Mv.states[freshId()] || {};
  if (f && f.err) return [esc(f.err), 1]; if (T && !S.msg && st.state === "broken") return [esc(`${st.why} ${st.fix}`), 1];
  if (T && T.edit) { const b = Mv.broken.find((q) => !M.broken.some((o) => o.step.id === q.step.id)); if (b) return [esc(`That would break ${b.step.name}. ${b.why}`), 1]; }
  if (S.msg && !(T && T.type === "hole" && T.placed && !S.msg.bad)) { const b = S.msg.bad && !T && M.broken[0]; if (b && S.panel === "cutlist") return ["", 0]; return [esc(S.msg.text) + (b ? `<span class="btns">${fixes(b)}</span>` : ""), S.msg.bad]; }
  if (!T && M.broken.length && S.panel !== "cutlist") return [`<b>${esc(M.broken[0].step.name)} is broken.</b> ${esc(M.broken[0].why)} ${esc(M.broken[0].fix)}<span class="btns">${fixes(M.broken[0])}</span>`, 1];
  if (T && T.type === "hole") return [T.on && st.says ? esc(st.says) : "Point at a flat face to drill.", 0];
  if (T && T.type === "extrude" && st.says) return [esc(st.says), 0]; return ["", 0];
}
ACTS.loose = () => { const l = looseSizes(M, S.sk); if (S.tool && !S.tool.edit) return say(null); S.loose = !S.loose && l.length > 0; say(S.loose ? `${l.some((z) => !/[xy]$/.test(z.key)) ? "Still loose" : "The sizes are set. Its place is not"}: ${l.map((z) => z.name).join(", ")}. Pick one to type it, or choose Fix sizes to keep it as drawn.` : null); refresh(); };
ACTS.below = (on) => { S.tool.below = !!on; refresh(); };
ACTS.op = (v) => { const T = S.tool; if (!T) return; T.op = v; T.opSet = true; if (v !== "cut" && T.fields.depth.val === "through") return setField("depth", "1"); refresh(); };
const throughOn = ACTS.through; ACTS.through = () => { const f = S.tool && S.tool.fields.depth; if (!f) return; if (f.val === "through") { f.val = 0.5; f.text = "1/2"; f.typed = true; S.tool.active = "depth"; refresh(); } else throughOn(); };
const looseBtn = () => { const n = S.sk ? looseWords(looseIn(stepOf(S.sk, Mv.doc) || curSketch())) : "", sk = curSketch(); return !sk ? "" : n ? `<button class="loosetag" data-act="loose" aria-pressed="${!!S.loose}">${n}</button>` : sk.shapes.length || S.tool && S.tool.placed ? `<span class="loosetag done">All set</span>` : ""; };

const MOCK = `<h3>What is mock-up</h3><p>Real here: sketches, extrudes, holes, the timeline, undo, weights, the cut list, checks and shop rules. All are worked out live from the model.</p><p>Not real: grey tools, templates, sheet metal, renders and shop drawings. The folders and designs in the library are made up. Nothing checks for parts that overlap.</p>`;

/* ---------- 20d. Right click ---------- */
function openMenu(x, y, byKey) {
  const T = S.tool; hideTip();
  if (!T) { if (S.sk) S.hoverShape = shapeAt(x, y); else if (!byKey) { S.sel = pick(x, y) || { kind: "plane", plane: "ground" }; S.sel.at = [x, y]; } }
  S.menu = { x, y, byKey }; refresh(); const f = $("#menu button"); if (f) f.focus({ preventScroll: true });
}
function menuHTML() {
  const T = S.tool, it = (id) => { const t = toolBy(id); return `<button role="menuitem" class="${t.live ? "" : "soon"}" data-act="use:${id}">${icon(t.icon)}<span>${t.name}</span>${t.key ? `<kbd>${t.key}</kbd>` : ""}</button>`; }, raw = (a, i, n, k = "") => `<button role="menuitem" data-act="${a}">${icon(i)}<span>${n}</span>${k ? `<kbd>${k}</kbd>` : ""}</button>`;
  if (T) return `<div class="top">${TOOL_NAMES[T.type]}</div>${raw("commit", "finish", "Keep it", "Enter")}${T.type === "extrude" ? "<hr>" + ["new", "join", "cut"].map((o) => raw("op:" + o, o === "cut" ? "hole" : o === "join" ? "combine" : "whole", { new: "New part", join: "Join", cut: "Cut" }[o] + (T.op === o ? " \u2713" : ""))).join("") : T.type === "hole" ? raw("through", "hole", "Through" + (T.fields.depth.val === "through" ? " \u2713" : "")) : ""}<hr>${raw("cancel", "close", "Stop", "Esc")}`;
  const kind = pickKind(), all = fits(), live = all.filter((id) => toolBy(id).live), soon = all.filter((id) => !toolBy(id).live), what = S.sk ? "Sketch on " + ((M.states[S.sk].page || {}).label || "").replace(/^Top/, "top") : S.sel ? selWords() : "Nothing picked", i = S.hoverShape;
  return `<div class="top">${esc(what)}</div>${S.sk && i >= 0 && curSketch().shapes[i] ? raw(`editat:${S.sk}:${i}`, "edit", `Edit ${shapeWords(curSketch().shapes[i])}`) : ""}${live.map(it).join("")}${soon.length ? "<hr>" + soon.map(it).join("") : ""}<hr>${S.sk ? raw("finish", "finish", "Finish sketch", "Enter") : ""}${S.undo.length ? raw("undo", "undo", "Undo", "Ctrl+Z") : ""}${kind === "none" || kind === "ground" ? raw("use:fit", "find", "Fit the view", "F6") : ""}`;
}
/** Beside the shape it belongs to, never on top of it. */
function placeMenu() {
  const el = $("#menu"); if (!S.menu || el.hidden) return; const w = el.offsetWidth, h = el.offsetHeight, m = S.menu, T = S.tool, sel = S.sel, i = P.inset(); let pts = [];
  if (S.sk) { const pg = sketchPage(); (stepOf(S.sk, Mv.doc) || curSketch()).shapes.forEach((q) => pts.push(...shapePts(q).map((p) => at3(pg.F, ...p)))); } else { const id = sel && (sel.part || (sel.kind === "step" && sel.id)) || (T && freshId()), p = Mv.parts.find((q) => q.id === id || q.ids.includes(id)); if (p) pts = p.pts; }
  const b = pts.length ? bbox(pts.map((p) => toScreen(p))) : [m.x, m.y, m.x, m.y], g = 18, C = clearBox(), R = C.r, y = Math.max(i.t + 8, Math.min(C.b - h, m.y - 30)), x = Math.max(C.l, Math.min(R - w - 8, m.x + 8)), dims = T || S.sk ? 74 : 0;
  const spot = [[b[2] + g + dims, y], [b[0] - g - w - dims, y], [x, b[3] + g + dims], [x, b[1] - g - h]].filter(([X, Y]) => X >= C.l && X + w <= R - 8 && Y >= i.t + 4 && Y + h <= C.b).sort((p, q) => Math.hypot(p[0] + (p[0] < m.x ? w : 0) - m.x, p[1] - m.y) - Math.hypot(q[0] + (q[0] < m.x ? w : 0) - m.x, q[1] - m.y))[0] || [m.x > (C.l + R) / 2 ? C.l : R - w - 8, y]; // a shape that fills the view: the far edge of the window
  el.style.left = spot[0] + "px"; el.style.top = spot[1] + "px";
}

/* ---------- 20e. Windows: beside the part, or over it for the library ---------- */
PANEL.cutlist = () => ["Cut list", `${cutTable(Mv)}${verdict(Mv)}<div class="btns"><button data-act="csv" ${cutList(M).good ? "" : "disabled"}>Save as CSV</button></div>`];
P.cutlist = () => { S.sawList = true; if (S.panel !== "cutlist") act("panel", "cutlist"); };
const libHTML = () => `<div class="libtop"><h2>Designs</h2>${libFind()}<span class="count">${plural(libRows().length, "design")}</span><span class="gap"></span><button class="go" data-act="new2">New design</button><button class="x" data-act="libclose" aria-label="Close the designs">${icon("close")}</button></div><div class="libside scroll"><h3>Folders</h3><p class="fine">Folders on this computer. Synced ones work too. No sign-in.</p>${libFolders()}</div><div class="libmain"><div class="libbar">${libShow()}${libFrom()}<span class="gap"></span>${libCols()}${libViews()}</div>${libKept()}<div class="libbody scroll">${libBody()}</div></div>`;
ACTS.new2 = () => { S.lib.on = false; act("new"); };
ACTS.rowlight = (id) => { const r = cutList(M).rows.find((q) => q.ids.includes(id)); S.light = !r || S.light && S.light.parts[0] === r.ids[0] ? null : { parts: r.ids, spots: [] }; refresh(); };
let emptyHTML = () => `<h2>Start with a sketch</h2><p>Press <kbd>R</kbd> and click on the grid. Type the sizes as you draw.</p><div class="btns"><button class="go" data-act="use:rect">${icon("rect")}Rectangle</button><button data-act="use:circle">${icon("circle")}Circle</button><button data-act="use:line">${icon("line")}Line</button></div><button class="link" data-act="use:library">Open a design</button> <button class="link" data-act="use:templates">Start from a template</button>`;
document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest("#menu"); if (!m || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); const b = [...m.querySelectorAll("button")]; b[(b.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus(); }, true);
document.addEventListener("pointerdown", (e) => { if (S.menu && !e.target.closest("#menu")) { S.menu = null; refresh(); } if (S.search && !e.target.closest("#search,[data-act=search]")) { S.search = null; refresh(); } }, true);
document.addEventListener("click", (e) => { if (S.menu && e.target.closest("#menu [data-act]")) { S.menu = null; refresh(); } });
