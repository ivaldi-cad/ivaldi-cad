
/* ---------- 21. The one page: tools along the top, windows that float, a small bar beside what is picked ---------- */
P.hands = true;
const SHORT = { plane: "Sketch", member: "Tube", loft: "Sweep", rules: "Shop rules", finish: "Finish" };
/* What is kept for next time: the look, and where each window was. Nothing of the design. */
const KEEP = "ivaldi-screen-mock-up", PANES = { tree: 212, glance: 272, get panel() { return UI.wide || (W >= 1500 ? 392 : 320); }, help: 340, notes: 420, seven: 300 }, TABS = { cutlist: "Cut list", rules: "Shop rules", checks: "Checks", sizes: "Sizes", parts: "Parts" }, LOOKS = { light: "Light", dark: "Dark", auto: "Follow the computer" };
const UI = { look: "auto", fold: false, tree: true, glance: true, open: null, wide: 0, at: {} };
try {
  const u = JSON.parse(localStorage.getItem(KEEP)) || {}; if (LOOKS[u.look]) UI.look = u.look; UI.fold = u.fold === true; if (Number.isFinite(u.wide) && u.wide >= 280 && u.wide <= 560) UI.wide = u.wide; UI.tree = u.tree !== false; UI.glance = u.glance !== false; if (Object.hasOwn(TABS, u.open)) UI.open = u.open;
  for (const k in PANES) { const a = (u.at || {})[k]; if (Array.isArray(a) && a.length === 2 && a.every(Number.isFinite)) UI.at[k] = a; }
} catch { /* no storage here, or it was not ours: start plain */ }
S.panel = UI.open;
let keptUI = "";
function keepUI() { UI.open = Object.hasOwn(TABS, S.panel || "") ? S.panel : null; const j = JSON.stringify(UI); if (j === keptUI) return; keptUI = j; try { localStorage.setItem(KEEP, j); } catch { /* private window: it lasts until the page closes */ } }

/* ---------- 21a. Light, dark, or what the computer says ---------- */
const nightOut = matchMedia("(prefers-color-scheme: dark)"), isDark = () => UI.look === "dark" || (UI.look === "auto" && nightOut.matches);
function wear() { document.documentElement.dataset.theme = isDark() ? "dark" : "light"; TH = THEMES[isDark() ? "dark" : "light"]; S.lib.pics = {}; }
nightOut.addEventListener("change", () => { wear(); refresh(); });
ACTS.wear = (k) => { UI.look = k; wear(); refresh(); if (S.lib.on) fillPictures(); };
wear();

/* ---------- 21b. The top bar ---------- */
Object.assign(ICON, { half: "M12 4a8 8 0 100 16 8 8 0 000-16z|.M12 4v16M12 7h5.500M12 10h7.500M12 13h7.500M12 16h5.5", panes: "M3 5h18v14H3z|.M9 5v14M9 12h12", foldup: "M5 5h14|.M7 15l5-5 5 5", folddown: "M5 5h14|.M7 11l5 5 5-5", down: "M7 10l5 5 5-5", grip: "M9 6h.1M9 12h.1M9 18h.1M15 6h.1M15 12h.1M15 18h.1", send: "M5 12h13|.M13 7l5 5-5 5", fixit: "M4 20l9-9|.M14 4a5 5 0 00-1 7 5 5 0 007-1l-3 .5-2-2z", part: "M12 3l8 4.500v9L12 21l-8-4.500v-9z|.M4 7.500l8 4.5 8-4.500M12 12v9", surface: "M4 16c4-8 12 0 16-8|.M4 16v3c4-8 12 0 16-8V8", joint: "M8 8a3 3 0 110 6 3 3 0 010-6z|.M10.500 12.500L20 17M10 9l9-4", bolt: "M8 4h8v5H8z|.M10 9v11h4V9M10 13h4M10 16.500h4", bend: "M3 17h9l6-10|.M12 17l2-3.4", mesh: "M4 6l8-2 8 2v12l-8 2-8-2z|.M4 6l8 6 8-6M12 12v8M4 18l8-6 8 6" });
const SPACES = [["design", "Design"], ["drawings", "Drawings"], ["make", "Make"], ["simulate", "Simulate"], ["render", "Render"], ["animate", "Animate"], ["manage", "Manage"]];
const quiet = (id, name, group, ic, line, pic, how, soon) => { TOOLS.push({ id, name, key: "", group, live: false, icon: ic, will: line }); HELP[id] = [line, HELP[pic][1], how, ""]; if (soon) SOON[id] = soon; };
const LATER = "Comes later. It is not in this mock-up.";
for (const a of [["patch", "Patch", "Surface", "surface", "Fills an open edge with a skin.", "loft", ["Pick the edges around the gap."], LATER], ["thicken", "Thicken", "Surface", "extrude", "Gives a skin a thickness.", "extrude", ["Pick the skin.", "Type the thickness."], LATER], ["stitch", "Stitch", "Surface", "combine", "Joins skins into one body.", "combine", ["Pick the skins that touch."], LATER],
  ["meshin", "Bring in a mesh", "Mesh", "mesh", "Opens an STL or OBJ to measure or draw against.", "project", ["Pick the file."], LATER], ["reduce", "Reduce", "Mesh", "mesh", "Uses fewer triangles for the same shape.", "loft", ["Pick the mesh.", "Type how many to keep."], LATER], ["solidify", "Make solid", "Mesh", "whole", "Turns a mesh into a part you can edit.", "whole", ["Pick a closed mesh."], LATER],
  ["flange", "Flange", "Sheet metal", "bend", "Folds an edge of the sheet up or down.", "sheet", ["Pick an edge.", "Type the height and the angle."], "Not in this mock-up. Bends wait for the shop's own test numbers."], ["unfold", "Flat pattern", "Sheet metal", "sheet", "Shows the folded part flat, for the laser.", "sheet", ["Pick the part."], "Not in this mock-up. Bends wait for the shop's own test numbers."], ["relief", "Relief", "Sheet metal", "chamfer", "Opens the corner so a bend does not tear.", "chamfer", ["Pick the corner."], "Not in this mock-up."],
  ["rib", "Rib", "Plastic", "extrude", "Adds a thin stiff wall between two faces.", "extrude", ["Draw a line.", "Type the thickness."], LATER], ["boss", "Boss", "Plastic", "bolt", "Adds a post for a screw.", "op:new", ["Pick the spot.", "Pick the screw."], LATER], ["snapfit", "Snap fit", "Plastic", "joint", "Adds a hook and the slot it clicks into.", "mirror", ["Pick the two parts."], LATER],
  ["insert", "Insert a design", "Assembly", "library", "Puts another design in this one.", "library", ["Pick it in the library."], "Not in this mock-up. The real one goes here."], ["joint", "Joint", "Assembly", "joint", "Says how two parts meet and move.", "combine", ["Pick a spot on each part.", "Pick how they move."], "Not in this mock-up. The real one goes here."], ["fastener", "Bolts and nuts", "Assembly", "bolt", "Places hardware and adds it to the list.", "hole", ["Pick the hole.", "Pick the bolt."], "Not in this mock-up. The real one goes here."],
  ["clash", "Overlaps", "Inspect", "combine", "Finds parts that sit inside each other.", "combine", ["Choose it. Anything that overlaps lights up."], "Not in this mock-up. Nothing here checks for parts that overlap."], ["weigh", "Weight and balance", "Inspect", "measure", "Shows where a piece balances.", "measure", ["Choose it with nothing picked."], "Not in this mock-up. Weights are in the cut list."]]) quiet(...a);
for (const [id, line, pic, how, soon] of [["drawings", "Makes sheets with sizes for the shop.", "sizes", ["Whole job shows a first look at the three plain views."], "Not in this mock-up. The Whole job view has a small preview."], ["make", "Lays out the laser sheets, saw list and jobs.", "shopfiles", ["Whole job shows the laser parts of this design."], "Not in this mock-up. The Whole job view has a small preview."], ["simulate", "Shows how a piece bends under a load.", "extrude", ["Nothing to do yet."], LATER], ["render", "Makes a finished picture of the piece.", "renders", ["Nothing to do yet."], "Not in this mock-up. The real one goes here."], ["animate", "Shows how a piece goes together.", "mirror", ["Nothing to do yet."], LATER], ["manage", "Names, materials and versions across designs.", "versions", ["Versions already work here, under the design's name."], "Not in this mock-up. The real one goes here."]]) { HELP["ws:" + id] = [line, HELP[pic][1], how, ""]; SOON["ws:" + id] = soon; }
const wsName = (id) => id.startsWith("ws:") && (SPACES.find((s) => "ws:" + s[0] === id) || [])[1];
{ const n = helpName; helpName = (id) => n(id) || wsName(id) || EXTRA[id] || id; }
const EXTRA = { job: "Whole job", panes: "Panels", foldbar: "Fold the top bar", typed: "Typed line", search: "Find a tool", pickmore: "More for this" };
Object.assign(HELP, { job: ["Shows the model, the shop rules, the drawings, the laser parts and the cut list side by side.", HELP.versions[1], ["Choose Whole job.", "Pick a size on the model and type a new one. Every tile follows."], "They all read the one design, so they cannot disagree."], panes: ["Opens and closes the windows, and puts them back.", `<path class="t" d="M50 16h140v86H50z"/><path class="t h" d="M58 26h34v40H58zM148 26h34v60h-34z"/>`, ["Drag a window by its name.", "Put panels back returns them all."], "They stay where you left them, also next time."], search: ["Finds any tool by name.", sheetPic(txt(120, 66, "S")), ["Press S.", "Type part of its name, Enter."], "Tools that are not here yet are listed too, and say so."], foldbar: ["Folds the top bar to one slim row, so the part has more room.", `<path class="t" d="M50 16h140v86H50z"/><path class="t h" d="M50 16h140v12H50z"/>`, ["Choose it again to open the bar."], "Every tool still has its key, and S finds the rest."], typed: ["Takes a tool and its sizes on one line.", sheetPic(txt(120, 66, "hole 3/8 at 1, 1")), ["Press /.", "Type, for example, rectangle 6 x 4 at 0, 0.", "Press Enter."], "The words are plain: a tool, its sizes, then where."], pickmore: ["Everything that fits what you picked.", HELP.edit[1], ["Choose it, or right click the part."], ""] });
Object.assign(toolBy("rules"), { name: "Shop rules" }); toolBy("dark").key = "";
const ROWS = {
  Sketch: [["plane"], ["line", "rect", "circle", "arc", "slot", "polygon"], ["size", "locks", "lock"], ["trim", "offset", "guide", "project"]],
  Solid: [["plane", "extrude", "revolve", "loft", "hole", "member"], ["fillet", "chamfer", "shell", "combine"], ["pattern", "mirror"], ["measure", "section"], ["cutlist", "rules"]],
  "Sheet metal": [["plane"], ["flange", "relief", "unfold"], ["extrude", "hole"], ["cutlist", "rules"]],
  Surface: [["plane"], ["patch", "thicken", "stitch"]], Mesh: [["meshin", "reduce", "solidify"]], Plastic: [["plane", "extrude"], ["rib", "boss", "snapfit"]], Assembly: [["insert", "joint", "fastener"], ["move", "parts"]], Inspect: [["measure", "section", "clash", "weigh"], ["checks", "rules", "sizes"], ["appearance"]],
};
const MAIN = ["Sketch", "Solid", "Sheet metal"]; // always in sight, side by side. The rest open from More
S.group = "Solid"; S.job = false; S.pop = null;
let wasSk = null, wasPop = null;
const popBtn = (id, ic, name, tip = "") => `<button data-act="pop:${id}" aria-haspopup="menu" aria-expanded="${S.pop === id}" aria-label="${name}"${tip ? ` data-tip="${tip}"` : ""}>${icon(ic)}<span class="lbl">${tip === "dark" ? "Look" : "Panels"}</span></button>`;
function titleRow() {
  const inJob = S.job ? "" : S.sk ? `${UI.fold ? looseBtn() + `<button class="go" data-act="finish">${icon("finish")}Finish sketch</button>` : ""}` : "";
  return `<span class="logo">${MARK}</span><button class="doc" data-act="use:files" aria-label="${esc(S.doc.name)}. Open and save">${esc(S.doc.name)}</button><nav class="ws" aria-label="Workspaces">${SPACES.map(([id, n], i) => i ? `<button data-act="ws:${id}" data-tip="ws:${id}" aria-disabled="true">${n}<small>later</small></button>` : `<button aria-current="page" data-act="job:">${n}</button>`).join("")}</nav><span class="gap"></span>${inJob}<div class="switch" role="group" aria-label="View"><button aria-pressed="${!S.job}" data-act="job:">Model</button><button aria-pressed="${S.job}" data-act="job:on" data-tip="job">Whole job</button></div><div class="ends"><button data-act="undo" aria-label="Undo">${icon("undo")}<span class="lbl">Undo</span></button><button data-act="redo" aria-label="Redo">${icon("redo")}<span class="lbl">Redo</span></button><button data-act="use:library">${icon("library")}<span class="lbl">Library</span></button><button data-act="search" data-tip="search" aria-label="Find a tool">${icon("find")}<span class="lbl">Find</span></button>${popBtn("look", "half", "Light or dark", "dark")}${popBtn("panes", "panes", "Panels", "panes")}<button class="later8" data-act="panel:ai" aria-label="Ask AI. Comes later">${icon("ai")}<span class="lbl">Ask AI<small>later</small></span></button><button data-act="use:help" aria-label="Help">${icon("help")}<span class="lbl">Help</span></button>${S.job ? "" : `<button data-act="fold" data-tip="foldbar" aria-pressed="${UI.fold}" aria-label="Fold the top bar">${icon(UI.fold ? "folddown" : "foldup")}<span class="lbl">${UI.fold ? "Open" : "Fold"}</span></button>`}</div>`;
}
const toolRow = () => `<div class="groups" role="group" aria-label="Kinds of tool">${MAIN.map((g) => `<button aria-pressed="${S.group === g}" data-act="group:${g}">${g}</button>`).join("")}<button data-act="pop:groups" aria-haspopup="menu" aria-expanded="${S.pop === "groups"}" aria-pressed="${!MAIN.includes(S.group)}" aria-label="More kinds of tool${MAIN.includes(S.group) ? "" : ", " + S.group}">${MAIN.includes(S.group) ? "More" : S.group}${icon("down")}</button></div>${ROWS[S.group].map((g) => `<div class="grp">${g.filter((id) => (W >= 1500 || id !== "section" || S.group !== "Solid") && !(id === "plane" && S.sk)).map(toolBtn).join("")}</div>`).join("")}<span class="gap"></span>${S.sk ? `${looseBtn()}<button class="go finish" data-act="finish">${icon("finish")}Finish sketch</button>` : ""}`;
/** A quiet tool or workspace never pretends: its card opens and says what it will be, and when. */
function hush(id, el) {
  S.search = null; S.menu = null; S.pop = null; refresh(); const b = el && document.contains(el) && el.offsetWidth ? el : $(`#bar [data-act="use:${id}"]`) || (!S.job && !UI.fold && $("#tools .groups"));
  if (b) return showTip({ b, id }); say(`${helpName(id)}. ${HELP[id][0]} ${SOON[id] || "Not in this mock-up."}`); refresh();
}
{ const live = ACTS.use; ACTS.use = ACTS.tool = (id, el) => { S.pop = null; const t = toolBy(id); if (t && !t.live) return hush(id, el); if (id === "dark") return act("pop", "look"); if (id === "pull") { if (S.tool) cancel(true); S.job = false; return pushPull(); } if (S.job && ["plane", "rect", "circle", "line", "extrude", "hole", "size"].includes(id)) S.job = false; return live(id); }; }
ACTS.ws = (id, el) => hush("ws:" + id, el);
ACTS.fold = () => { UI.fold = !UI.fold; refresh(); };
ACTS.group = (g) => { S.group = g; S.pop = null; refresh(); const b = $(MAIN.includes(g) ? `#tools [data-act="group:${g}"]` : '#tools [data-act="pop:groups"]'); if (b) b.focus(); };
ACTS.job = (on) => { if (S.tool) cancel(true); if (S.sk) finish(); S.job = !!on; S.pop = null; S.menu = null; S.sel = null; S.hover = null; S.loose = false; S.lib.on = false; if (S.panel && !TABS[S.panel]) S.panel = null; say(null); autoFit = autoFit || 0.72; refresh(); };

/* ---------- 21c. Small menus from the bar ---------- */
const popRow = (role, on, a, name, more = "") => `<button role="${role}"${role === "menuitem" ? "" : ` aria-checked="${on}"`} data-act="${a}"><i class="tickmark" aria-hidden="true">${on ? "\u2713" : ""}</i><span>${name}${more ? `<small>${more}</small>` : ""}</span></button>`;
const POPS = {
  look: () => `<div class="top">Light or dark</div>${Object.keys(LOOKS).map((k) => popRow("menuitemradio", UI.look === k, "wear:" + k, LOOKS[k], k === "auto" ? `It is ${nightOut.matches ? "dark" : "light"} now` : "")).join("")}`,
  panes: () => `<div class="top">Panels</div>${popRow("menuitemcheckbox", UI.tree, "pane:tree", "Parts list")}${roomy() ? popRow("menuitemcheckbox", UI.glance, "pane:glance", "Shop rules, short") : ""}${Object.entries(TABS).slice(0, 4).map(([k, n]) => popRow("menuitemcheckbox", S.panel === k, "pane:" + k, n)).join("")}<hr>${popRow("menuitemcheckbox", !!S.help, "pane:help", "Help")}${popRow("menuitemcheckbox", !!S.notes, "notes", "Design notes")}${popRow("menuitemcheckbox", !!S.seven, "seven", "The 7 steps")}${popRow("menuitemcheckbox", S.panel === "ai", "panel:ai", "Ask an AI", "After version 1")}<hr>${popRow("menuitem", false, "panesback", "Put panels back")}${popRow("menuitemcheckbox", UI.fold, "fold", "Fold the top bar")}`,
  groups: () => `<div class="top">Tools for</div>${Object.keys(ROWS).filter((g) => !MAIN.includes(g)).map((g) => popRow("menuitemradio", S.group === g, "group:" + g, g, ["Surface", "Mesh", "Plastic"].includes(g) ? "Comes later" : g === "Assembly" ? "Not in this mock-up" : "")).join("")}`,
};
ACTS.pop = (k) => { hideTip(); S.menu = null; const was = S.pop; S.pop = !k || was === k ? null : k; refresh(); if (S.pop) { const f = $('#pop [aria-checked="true"]') || $("#pop button"); f.focus({ preventScroll: true }); } else if (was) { const b = $(`[data-act="pop:${was}"]`); if (b) b.focus({ preventScroll: true }); } };
function popMenu() {
  const el = $("#pop"), b = S.pop && $(`[data-act="pop:${S.pop}"]`); if (S.pop && !b) S.pop = null; el.hidden = !S.pop; if (!S.pop) return;
  put(el, POPS[S.pop]()); const r = b.getBoundingClientRect(); el.style.left = Math.max(8, Math.min(W - el.offsetWidth - 8, r.left)) + "px"; el.style.top = r.bottom + 6 + "px";
}
document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest("#pop"); if (!m) return; if (e.key === "Tab") { act("pop", ""); return; } if (!/^(Arrow(Up|Down)|Home|End)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); const b = [...m.querySelectorAll("button")], i = b.indexOf(e.target); b[e.key === "Home" ? 0 : e.key === "End" ? b.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus(); }, true);
document.addEventListener("pointerdown", (e) => { if (S.pop && !e.target.closest("#pop,[data-act^='pop:']")) { S.pop = null; refresh(); } if (S.line.open && !e.target.closest("#type,[data-act=line]")) { S.line.open = false; refresh(); } }, true);

/* ---------- 21d. Windows: close, move, come back ---------- */
P.grip = (id, name) => `<button class="grip7" data-grip="${id}" aria-label="Move ${name}. Use the arrow keys.">${icon("grip")}</button><h2>${name}</h2>`;
const M0 = () => W >= 1500 ? 14 : 8, under = () => M0() + $("#bar").offsetHeight + 8, footOf = () => S.job ? M0() : M0() + 52;
const paneEl = (id) => $(id === "tree" ? "#tree" : "#" + id), roomy = () => W >= 1500 && H >= 820, shownPane = { glance: () => UI.glance && S.doc.rules && S.doc.steps.length && !S.sk && !S.job && !S.lib.on && (UI.at.glance || (roomy() && !["notes", "help", "panel"].some((k) => shownPane[k]() && !UI.at[k]))), tree: () => UI.tree && !S.job && !S.lib.on, panel: () => S.panel && !S.lib.on, help: () => S.help, notes: () => S.notes, seven: () => S.seven && !S.lib.on };
const rightDock = () => ["notes", "help", "panel"].find((k) => shownPane[k]() && !UI.at[k]); // one at a time against the right edge
function placePanes() {
  const m = M0(), t = under(), dock = rightDock(), foot = footOf();
  for (const id in PANES) {
    const el = paneEl(id), at = UI.at[id]; let on = !!shownPane[id](); if (on && !at && ["panel", "help"].includes(id) && dock !== id) on = false; el.hidden = !on; if (!on) continue;
    const w = Math.min(PANES[id], W - 16); el.style.width = w + "px"; el.style.maxHeight = Math.max(160, H - t - foot - (at ? 0 : 8) - (id === "glance" && !at ? 112 : 0)) + "px"; const h = el.offsetHeight, home = id === "tree" ? [m, t] : id === "glance" ? [W - m - w, t + 112] : id === "seven" ? [m, Math.max(t, H - foot - 8 - h)] : [W - m - w, t], p = at || home;
    el.style.left = Math.max(4, Math.min(W - w - 4, p[0])) + "px"; el.style.top = Math.max(4, Math.min(H - h - 4, p[1])) + "px"; el.classList.toggle("moved", !!at);
  }
  const chip = $("#treeback"); chip.hidden = UI.tree || S.job || S.lib.on; chip.style.left = m + "px"; chip.style.top = t + "px";
  leftGoal = S.job ? 0 : Math.max(UI.tree && !UI.at.tree ? PANES.tree + m : 0, S.seven && !UI.at.seven ? PANES.seven + m : 0); sideGoal = S.job ? 0 : dock ? PANES[dock] + m : shownPane.glance() && !UI.at.glance ? PANES.glance + m : 0; if (calm) { cam.left = leftGoal; cam.side = sideGoal; }
}
function movePane(id, x, y) { const el = paneEl(id), w = el.offsetWidth, h = el.offsetHeight; UI.at[id] = [Math.round(Math.max(4, Math.min(W - w - 4, x))), Math.round(Math.max(4, Math.min(H - h - 4, y)))]; }
/** The window on the right takes the width it is dragged to. */
const widen = (w) => { UI.wide = Math.round(Math.max(280, Math.min(560, W - 40, w))); }; let widening = null;
document.addEventListener("pointerdown", (e) => { const h = e.button === 0 && e.target.closest(".edge12"); if (!h) return; e.stopPropagation(); const el = $("#panel"); widening = { x: e.clientX, w: el.offsetWidth, l: el.offsetLeft }; $("#panel").setPointerCapture(e.pointerId); }, true);
document.addEventListener("pointermove", (e) => { if (!widening) return; const was = PANES.panel; widen(widening.w + widening.x - e.clientX); if (UI.at.panel) UI.at.panel[0] += was - UI.wide; placePanes(); dirty = true; });
for (const n of ["pointerup", "pointercancel"]) document.addEventListener(n, () => { if (widening) { widening = null; refresh(); } });
document.addEventListener("keydown", (e) => { if (!(e.target.closest && e.target.closest(".edge12")) || !/^Arrow(Left|Right)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); widen(PANES.panel + (e.key === "ArrowLeft" ? 16 : -16)); refresh(); }, true);
let hauling = null;
document.addEventListener("pointerdown", (e) => { const h = e.button === 0 && e.target.closest(".head"), el = h && h.closest("[data-pane]"); if (!el || (e.target.closest("button,input,a") && !e.target.closest(".grip7"))) return; const r = el.getBoundingClientRect(); hauling = { id: el.dataset.pane, dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, far: false }; el.setPointerCapture(e.pointerId); });
document.addEventListener("pointermove", (e) => { if (!hauling || (!hauling.far && Math.hypot(e.clientX - hauling.x, e.clientY - hauling.y) < 5)) return; hauling.far = true; movePane(hauling.id, e.clientX - hauling.dx, e.clientY - hauling.dy); placePanes(); dirty = true; });
for (const n of ["pointerup", "pointercancel"]) document.addEventListener(n, () => { if (!hauling) return; const far = hauling.far; hauling = null; if (far) refresh(); });
document.addEventListener("keydown", (e) => { const g = e.target.closest && e.target.closest("[data-grip]"), d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key]; if (!g || !d) return; e.preventDefault(); e.stopPropagation(); const id = g.dataset.grip, r = paneEl(id).getBoundingClientRect(); movePane(id, r.left + d[0], r.top + d[1]); refresh(); }, true);
ACTS.pane = (k) => { S.pop = null; if (k === "tree" || k === "glance") { UI[k] = !UI[k]; S.job = false; } else if (k === "help") { if (S.help) return closeHelp(); return openHelp("contents"); } else { if (S.tool) cancel(true); S.panel = S.panel === k ? null : k; S.job = false; } refresh(); };
ACTS.tab = (k) => { S.panel = k; S.light = null; if (k === "cutlist") S.sawList = true; refresh(); };
ACTS.panesback = () => { UI.at = {}; UI.wide = 0; UI.tree = UI.glance = true; UI.fold = false; S.pop = null; say("Every panel is back in its place."); refresh(); };
TOOLS.push({ id: "panesback", name: "Put panels back", key: "", group: "Look", live: true, icon: "panes" }, { id: "wholejob", name: "Whole job", key: "", group: "Design", live: true, icon: "versions" }, { id: "typed", name: "Typed line", key: "/", group: "Design", live: true, icon: "send" }); HELP.panesback = HELP.panes; HELP.wholejob = HELP.job;
{ const live = ACTS.use; ACTS.use = ACTS.tool = (id, el) => id === "panesback" ? (S.search = null, act("panesback")) : id === "wholejob" ? (S.search = null, act("job", "on")) : id === "typed" ? (S.search = null, act("line")) : live(id, el); }
{ const open = ACTS.panel; ACTS.panel = (n) => { S.pop = null; if (S.job && S.panel === n) S.panel = null; S.job = false; if (n === "cutlist") S.sawList = true; open(n); }; }
P.cutlist = () => act("panel", "cutlist");
{ const n = ACTS.notes, s = ACTS.seven; ACTS.notes = () => { S.pop = null; n(); }; ACTS.seven = () => { S.pop = null; s(); }; }
/** Esc lets go of one thing at a time. A window that sits beside the part stays unless you are in it. */
function escape() {
  const T = S.tool, a = document.activeElement, inPane = a && a.closest("#panel");
  if (S.menu) S.menu = null; else if (S.pop) return act("pop", ""); else if (T) { cancel(); if (S.sk && !S.msg) say("Still in the sketch. Finish sketch leaves it."); } else if (S.panel && (inPane || !TABS[S.panel])) { S.panel = null; S.light = null; stage.focus({ preventScroll: true }); }
  else if (S.loose) { S.loose = false; say(null); } else if (S.sk) { S.shapes = null; say("Still in the sketch. Finish sketch leaves it."); } else if (S.sel || S.light || S.msg) { S.sel = null; S.light = null; say(null); } else if (S.panel) S.panel = null;
  refresh();
}
/** Parts that one step made share a line, so a frame of sixteen parts reads in five. */
const tree = () => { const by = []; for (const p of Mv.parts) { const g = by.find((q) => q.id === p.ids[0]); if (g) g.list.push(p); else by.push({ id: p.ids[0], list: [p] }); }
  return `<div class="head">${P.grip("tree", "Parts")}<span class="sum"><span class="mono">${lb(Mv.lb)}</span> lb total</span><button class="x" data-act="pane:tree" aria-label="Close the parts list">${icon("close")}</button></div>${by.length ? `<ul class="scroll">${by.map(({ id, list }) => { const p = list[0], many = list.length > 1, n = many ? stepOf(id, Mv.doc).name : p.name, on = picked().some((q) => q.part ? own(q.part) === id : q.kind === "step" && q.id === id), hid = list.every((q) => S.hidden.has(q.id)); return `<li class="${M.parts.some((q) => q.id === p.id) ? "" : "new "}${on ? "on" : ""}"><button class="pick" data-act="${many ? "step" : "part"}:${id}" aria-pressed="${!!on}">${icon(p.tube ? "member" : "part")}<span>${esc(n)}</span><em class="mono">${list.length}</em></button><button class="eye" aria-pressed="${!hid}" aria-label="Show ${esc(n)}" data-act="hideall:${id}">${icon(hid ? "hide" : "eye")}</button></li>`; }).join("")}</ul>` : `<p class="fine">None yet. A closed sketch, pulled up, makes the first one.</p>`}`; };
ACTS.hideall = (id) => { const l = M.parts.filter((p) => p.ids[0] === id).map((p) => p.id), off = l.every((q) => S.hidden.has(q)); l.forEach((q) => off ? S.hidden.delete(q) : S.hidden.add(q)); if (S.sel && l.includes(S.sel.part)) S.sel = null; refresh(); };

/* ---------- 21e. The small bar beside what is picked ---------- */
const ofSolid = () => { const s = S.sel, p = s && M.parts.find((q) => q.id === s.part), b = p && (p.solids.find((q) => q.id === s.solid) || p.solids[0]); return b && { p, b }; };
/** The one size that matters most for the picked thing. A face: how far it is from the face behind it. */
function mainSize() {
  const s = S.sel; if (!s || S.sk || s.kind === "plane") return null; const all = sizesOf(M.doc, M), get = (id, key, word) => { const z = all.find((q) => q.id === id && q.key === key); return z && { ...z, word }; }, o = ofSolid();
  if (s.kind === "cut" || s.kind === "step") { const t = stepOf(pickedStep()); return t.type === "hole" ? get(t.id, "d", "Size") : t.type === "extrude" ? get(t.id, "depth", isTube(t.id, M) ? "Length" : t.op === "cut" ? "Deep" : "Thick") : null; }
  if (!o) return null; const deep = get(o.b.step, "depth", o.p.tube ? "Length" : "Thick"), across = (k) => o.b.sketch && o.b.shape.kind === "rect" ? get(o.b.sketch, `${o.b.shapeAt}.${k}`, { w: "Width", h: onFlat(stepOf(o.b.sketch).on, M) ? "Depth" : "Height" }[k]) : null;
  if (s.kind === "part") return deep; if (s.kind === "edge") { if (s.up) return deep; const z = across(Math.abs(dot(norm(sub(s.b, s.a)), o.b.F.u)) > 0.5 ? "w" : "h"); return z && { ...z, word: "Length" }; }
  const f = findFace(M, s), cut = (o.b.trim || {})[f.id]; if (cut) return get(cut, "depth", "Deep"); if (f.id === "end" || f.id === "start") return deep; if (!o.b.sketch) return null; if (f.curved) return get(o.b.sketch, `${o.b.shapeAt}.d`, "Across"); return across(Math.abs(dot(f.n, o.b.F.u)) > 0.5 ? "w" : "h");
}
const kindIcon = { face: "pickface", edge: "pickedge", part: "part", hole: "pickhole", cut: "pickhole", step: "extrude", sketchstep: "sketch", ground: "ground" }, zText = (z) => z.key.endsWith("depth") ? fmtT(z.v) : fmt(z.v);
const PICKS = { face: ["plane", "hole", "extrude", "pull", "shell"], edge: ["fillet", "chamfer", "measure"], part: ["edit", "pattern", "combine", "hide"], hole: ["edit", "pattern", "mirror", "del"], cut: ["edit", "pattern", "mirror", "del"], step: ["edit", "pattern", "off", "del"], sketchstep: ["edit", "extrude", "hide", "off", "del"], ground: ["plane", "rect", "circle", "line"] };
const pickOn = () => S.sel && !S.sk && !S.job && !S.lib.on && !S.menu && (!S.tool || S.tool.bar);
function pickHTML() {
  const T = S.tool, k = pickKind(), z = (S.picks || []).length > 1 && picked().length > 1 ? null : mainSize(), many = S.sel.kind === "step" && M.parts.filter((p) => p.ids[0] === S.sel.id).length, more = picked().length, name = more > 1 ? `${more} picked` : S.sel.kind === "edge" ? `${edgeName(S.sel)}` : many > 1 ? `${stepOf(S.sel.id).name}, all ${many}` : S.sel.kind === "cut" ? stepOf(S.sel.step).name : selWords();
  return `<span class="who">${icon(kindIcon[k])}<b>${esc(name)}</b></span>${z ? `<label class="main"><span>${z.word}</span>${T ? sizeBox("v", "data-grow") : `<button class="num" data-act="main" data-tip="size:v" aria-label="${esc(z.name)}, ${zText(z)}. Type to change it">${zText(z)}</button>`}</label>` : S.sel.kind === "edge" ? `<span class="told mono">${fmt(Math.hypot(...sub(S.sel.b, S.sel.a)))} long</span>` : ""}${T ? okNo : `<span class="acts7">${(more > 1 ? ["hide", "del"] : PICKS[k]).map((id) => { const t = toolBy(id); return `<button class="${t.live ? "" : "soon"}" data-act="use:${id}"${t.live ? "" : ` aria-disabled="true"`}>${icon(t.icon)}${toolName(id)}</button>`; }).join("")}</span><button class="dots" data-act="pickmore" data-tip="pickmore" aria-label="More for this">${icon("more")}</button>`}`;
}
ACTS.main = () => { const z = mainSize(); if (!z) return; editSize(z.id, z.key); if (S.tool) { S.tool.bar = true; focusKey = ""; refresh(); } };
ACTS.pickmore = () => { const r = $("#pickbar .dots").getBoundingClientRect(); openMenu(r.right, r.bottom, true); };
P.enter = () => mainSize() ? act("main") : commit();
P.key = (k) => { if (k === "/") { act("line"); return true; } if (/^[0-9.]$/.test(k) && !S.tool && S.sel && !S.job && mainSize()) act("main"); return false; }; // the digit itself then lands in the box
const clearBox = () => { const i = inset(), m = 8; return { l: i.l + m, t: i.t + 2, r: W - i.r - m, b: H - i.b - m }; };
/** The picked thing's outline on the screen. */
function outline() {
  const s = S.sel; if (!s) return null; const ring = (F, pts) => pts.map((p) => toScreen(at3(F, ...p)).slice(0, 2));
  if (s.kind === "edge") return [toScreen(s.a).slice(0, 2), toScreen(s.b).slice(0, 2)]; if (s.kind === "face") { const f = findFace(M, s); return f && ring(f.F, f.pts); }
  if (s.kind === "cut") { const p = M.parts.find((q) => q.id === s.part), c = p && p.solids.flatMap((q) => q.cuts).find((q) => q.step === s.step); return c && ring(c.page, c.pts); }
  if (s.kind === "plane") { const c = toScreen(s.p || [0, 0, 0]); return [[c[0] - 4, c[1] - 4], [c[0] + 4, c[1] - 4], [c[0] + 4, c[1] + 4], [c[0] - 4, c[1] + 4]]; }
  const id = s.part || s.id, list = M.parts.filter((p) => s.part ? p.id === id : p.ids.includes(id)); if (!list.length) return null; const b = bbox(list.flatMap((p) => p.pts).map((q) => toScreen(q))); return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
}
/** The outline a rubber band would make round the whole piece on the screen. */
function wrap(p) { p = p.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = (l) => { const h = []; for (const q of l) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; }; return [...half(p), ...half(p.slice().reverse())]; }
const boxHits = (r, poly) => { const c = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]; return poly.some((p) => p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3]) || (poly.length > 2 && inside(poly, c[0])) || poly.some((p, i) => c.some((q, j) => segCross(p, poly[(i + 1) % poly.length], q, c[(j + 1) % 4]))); };
/** Beside it, joined by a short line, inside the clear middle, never over the picked thing. */
function placePick() {
  const el = $("#pickbar"); if (el.hidden) return ""; const poly = outline(); if (!poly) { el.hidden = true; return ""; }
  const w = el.offsetWidth, h = el.offsetHeight, C = clearBox(), wd = $("#word"), blocks = sideGoal === PANES.glance + M0() ? [] : [[W - inset().r - 124, C.t, W, C.t + 124]], g = grips().find((q) => q.arrow); if (wd.offsetWidth) { const r = wd.getBoundingClientRect(); blocks.push([r.left, r.top, r.right, r.bottom]); }
  if (g && spots.depth) blocks.push([Math.min(g.p[0], spots.depth[0]) - 14, Math.min(g.p[1], spots.depth[1]) - 8, Math.max(g.p[0], spots.depth[0]) + 14, Math.max(g.p[1], spots.depth[1]) + 8]);
  const over = (r) => blocks.reduce((n, b) => n + Math.max(0, Math.min(r[2], b[2]) - Math.max(r[0], b[0])) * Math.max(0, Math.min(r[3], b[3]) - Math.max(r[1], b[1])), 0); let best = null; const whole = wrap(modelPts().map((p) => toScreen(p))), bb = bbox(poly), cen = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  for (const a of poly.length === 2 ? [[(poly[0][0] + poly[1][0]) / 2, (poly[0][1] + poly[1][1]) / 2]] : mids(poly.length > 12 ? poly.filter((_, i) => i % Math.ceil(poly.length / 8) === 0) : poly)) for (const [dx, dy, tax] of [[0, 1, 0], [0, -1, 60], [1, 0, 90], [-1, 0, 90]]) for (const gap of [30, 48, 70, 100, 140, 190, 250, 320, 400]) {
    const x = Math.max(C.l, Math.min(C.r - w, dx ? (dx > 0 ? a[0] + gap : a[0] - gap - w) : a[0] - w / 2)), y = Math.max(C.t, Math.min(C.b - h, dy ? (dy > 0 ? a[1] + gap : a[1] - gap - h) : a[1] - h / 2)), r = [x, y, x + w, y + h], end = [Math.max(x + 14, Math.min(x + w - 14, a[0])), Math.max(y, Math.min(y + h, a[1]))]; if (dx) end[0] = dx > 0 ? x : x + w;
    const len = Math.hypot(end[0] - a[0], end[1] - a[1]), cost = len * 0.6 + tax + over(r) * 2 + (boxHits([x - 6, y - 6, x + w + 6, y + h + 6], whole) ? 700 : 0) + (boxHits([x - 6, y - 6, x + w + 6, y + h + 6], poly) ? 1e5 : 0) + (len < 18 ? 400 : 0) + Math.hypot(a[0] - cen[0], a[1] - cen[1]) * 0.35; if (!best || cost < best.cost) best = { cost, x, y, a, end };
  }
  el.style.left = best.x + "px"; el.style.top = best.y + "px"; return `<g class="tie"><path class="leader" d="M${pt(best.a)}L${pt(best.end)}"/><circle cx="${best.a[0].toFixed(1)}" cy="${best.a[1].toFixed(1)}" r="5.5"/></g>`;
}

/* ---------- 21f. One typed line, in the command line's own words ---------- */
S.line = { open: false, err: "" };
const VERB = { rectangle: "rect", rect: "rect", circle: "circle", line: "line", extrude: "extrude", hole: "hole" }, SAYINGS = ["rectangle 6 x 4 at 0, 0", "extrude 1", "hole 3/8 through at 1, 1", "block width 5"];
/** Reads the sizes in a line into the tool it named. 6 x 4 at -1, 0. 3/8 through at 1, 1. 3/8 deep 1/2. 1 join. */
function readInto(text) {
  const T = S.tool; let t = text.trim().toLowerCase(), err = ""; const set = (k, v) => { v = (v || "").trim(); if (!v) return; if (!T.fields[k]) { err = `${TOOL_NAMES[T.type]} has no ${k.toUpperCase()}.`; return; } setField(k, v); if (T.fields[k].err) err = T.fields[k].err; }, cut = (re, f) => { const m = t.match(re); if (m) { t = t.replace(re, " ").trim(); f(m); } };
  cut(/\bat\s+([^,]*)(?:,\s*(.*))?$/, (m) => { set("x", m[1]); set("y", m[2]); }); cut(/\bnew( part)?\b|\bjoin\b|\bcut\b/, (m) => { if (T.type === "extrude") { T.op = m[0].startsWith("new") ? "new" : m[0]; T.opSet = true; } }); cut(/\bdeep\s+(.+)$/, (m) => set("depth", m[1])); cut(/\bthrough\b|\bthru\b/, () => set("depth", "through"));
  const list = t.split(/\s*,\s*|\s*x\s*|\s+by\s+/).filter(Boolean); if (list.length > T.order.length) err = `That is ${list.length} sizes, and only ${T.order.length} fit here.`; else list.forEach((w, i) => set(T.order[i], w)); T.active = T.order[0]; return err;
}
function runLine(text) {
  const t = text.trim().toLowerCase(), m = t.match(/^(\w+)\b\s*(.*)$/), v = m && VERB[m[1]], shut = () => { S.line.open = false; S.line.err = ""; }, no = (why) => { S.line.err = why; refresh(); $(".cmd").select(); };
  if (!t) { shut(); return refresh(); }
  if (v) { start(v); if (!S.tool || S.tool.type !== v) { shut(); return refresh(); } follow(); const err = m[2] ? readInto(m[2]) : ""; if (err) { cancel(); return no(err); } shut(); const full = m[2] && (v === "hole" ? S.tool.fields.x.typed && S.tool.fields.y.typed && S.tool.on : v === "extrude" ? true : v !== "line" && firstTyped(S.tool)); return full ? commit() : refresh(); }
  const z = sizesOf(S.doc, M).filter((q) => t.startsWith(q.name.toLowerCase() + " ")).sort((a, b) => b.name.length - a.name.length)[0];
  if (z) { editSize(z.id, z.key, t.slice(z.name.length).replace(/^\s*(to|=)?\s*/, "")); const e = S.tool.fields.v.err; if (e) { cancel(); return no(e); } shut(); return commit(); }
  const tool = TOOLS.find((q) => q.name.toLowerCase() === t); if (tool) { shut(); return act("use", tool.id); }
  no(`"${text.trim()}" is not a command here. Try one of the lines above.`);
}
ACTS.line = () => { if (S.tool) cancel(true); S.job = false; S.line.open = !S.line.open; S.line.err = ""; S.pop = null; refresh(); if (S.line.open) { $(".cmd").value = ""; $(".cmd").focus(); } };
ACTS.saying = (i) => { const c = $(".cmd"); c.value = SAYINGS[+i]; c.focus(); c.select(); };
ACTS.typed = (v) => runLine(v);
const typeHTML = () => `<div class="sayings">${SAYINGS.map((s, i) => `<button class="mono" data-act="saying:${i}">${s}</button>`).join("")}</div>${S.line.err ? `<p class="warn" role="alert">\u2717 ${esc(S.line.err)}</p>` : ""}<form data-go="typed"><input class="cmd" aria-label="Type a tool and its sizes" autocomplete="off" spellcheck="false" placeholder="A tool, its sizes, then where"><button class="go" aria-label="Run it">${icon("send")}</button></form>`;
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && e.target.closest && e.target.closest("#type")) { e.preventDefault(); e.stopPropagation(); S.line.open = false; refresh(); stage.focus({ preventScroll: true }); } }, true);

/* ---------- 21g. Putting a failing rule right in one press ---------- */
/** Only where the design's own numbers settle it: a hole too near an edge moves in to the nearest spot the rule allows. */
function cure(r, m = M) {
  const q = readRule(r.text); if (r.state !== "fail" || q.key !== "hole to edge") return null; const out = [];
  for (const h of r.hits) { const s = stepOf(h.step, m.doc), f = (m.pageOf(s.on) || {}).face, need = q.v + s.d / 2; if (s.type !== "hole") return null; if (!f || f.pts.length !== 4 || f.w < 2 * need - EPS || f.h < 2 * need - EPS) return null; const n = [Math.max(need, Math.min(f.w - need, s.x)), Math.max(need, Math.min(f.h - need, s.y))]; out.push({ id: s.id, name: s.name, x: n[0], y: n[1] }); }
  return out.length ? out : null;
}
const fixBtn = (r) => { const c = cure(r); return c ? `<button class="go" data-act="cure:${r.i}">${icon("fixit")}Fix it: ${c.length > 1 ? `move ${plural(c.length, "hole")} in` : `move ${esc(c[0].name)} to ${fmt(c[0].x)}, ${fmt(c[0].y)}`}</button>` : ""; };
/** The answer in one breath: a shape, a number and a word. */
const ruleCount = () => { const r = ruleRows(Mv), n = (s) => r.filter((q) => q.state === s).length; return !r.length ? `<em class="st">\u25CB no rules</em>` : n("fail") ? `<em class="st fail">\u2717 ${n("fail")} fail</em>` : n("not") ? `<em class="st">\u25CB ${n("not")} not covered</em>` : `<em class="st pass">\u2713 ${n("pass")} pass</em>`; };
const glanceHTML = () => { const r = ruleRows(Mv), bad = r.filter((q) => q.state === "fail"), open = r.filter((q) => q.state === "not"), list = [...bad, ...open].slice(0, 2); return `<div class="head">${P.grip("glance", "Shop rules")}<button class="x" data-act="pane:glance" aria-label="Close the shop rules summary">${icon("close")}</button></div><div class="body"><p class="tally"><span class="st pass">\u2713 ${r.filter((q) => q.state === "pass").length} pass</span> <span class="st ${bad.length ? "fail" : ""}">\u2717 ${bad.length} fail</span> <span class="st">\u25CB ${open.length} not covered</span></p>${list.map((q) => `<p class="${q.state === "fail" ? "warn" : "fine"}"><b>${q.state === "fail" ? "\u2717" : "\u25CB"} ${esc(q.text)}.</b> ${esc(q.says)}</p>${q.state === "fail" ? `<div class="btns">${fixBtn(q)}</div>` : ""}`).join("")}<button class="link" data-act="pane:rules">See every rule</button></div>`; };
ACTS.cure = (i) => { const r = ruleRows()[+i], c = r && cure(r); if (!c) return; change(`Fix ${r.text}`, (d) => c.forEach((h) => { setSize(d, h.id, "x", h.x); setSize(d, h.id, "y", h.y); })); S.light = null; say(`${c.map((h) => `${h.name} is now at ${fmt(h.x)}, ${fmt(h.y)}`).join(". ")}. Undo puts it back.`); refresh(); };

/* ---------- 21h. Whole job: six tiles, one live model ---------- */
/** The sizes worth showing on the model itself: the design's own list, or the biggest part's three. */
function mains(m = Mv) {
  const all = sizesOf(m.doc, m); if (m.doc.main) return m.doc.main.map(([id, key, name]) => { const z = all.find((q) => q.id === id && q.key === key); return z && { ...z, name }; }).filter(Boolean);
  const p = m.parts.slice().sort((a, b) => b.lb - a.lb)[0]; if (!p) return []; const s = p.solids[0]; return all.filter((z) => (z.id === s.sketch && z.key.startsWith(s.shapeAt + ".") && !/[xy]$/.test(z.key)) || (z.id === s.step && z.key === "depth"));
}
const mainsOn = () => !S.sk && !S.tool && !S.lib.on && !M.broken.length && (S.job || (!S.sel && S.doc.main)) ? mains() : S.job && S.tool && S.tool.type === "set" ? mains().filter((z) => z.id !== S.tool.id || z.key !== S.tool.key) : [];
/** A size line laid clear of the whole piece: along whichever side of its box needs the shortest reach. */
function outside(spot, z, hull) {
  const s = stepOf(z.id, Mv.doc), k = z.key.split(".").pop(), pg = s.type === "sketch" ? Mv.pageOf(s.on) : null, q = pg && s.shapes[+z.key.split(".")[0]], p = !pg && Mv.parts.flatMap((x) => x.solids).find((x) => x.step === z.id); if (!pg && !p) return "";
  const A = p ? at3(p.F, ...p.pts[0], p.z0) : k === "d" ? at3(pg.F, q.x - q.d / 2, q.y) : at3(pg.F, q.x, q.y), B = p ? at3(p.F, ...p.pts[0], p.z1) : k === "h" ? at3(pg.F, q.x, q.y + q.h) : at3(pg.F, q.x + (k === "d" ? q.d / 2 : q.w), q.y), axis = [0, 1, 2].filter((i) => Math.abs(A[i] - B[i]) > EPS); if (axis.length !== 1) return sizeLine(spot, z.id, z.key, 34);
  const all = modelPts(), lo = [0, 1, 2].map((i) => Math.min(...all.map((x) => x[i]))), hi = [0, 1, 2].map((i) => Math.max(...all.map((x) => x[i]))), [u, v] = [0, 1, 2].filter((i) => i !== axis[0]); let best = null;
  for (const c of [[lo, lo], [lo, hi], [hi, lo], [hi, hi]]) { const a3 = A.slice(), b3 = B.slice(); a3[u] = b3[u] = c[0][u]; a3[v] = b3[v] = c[1][v]; const a = toScreen(a3), b = toScreen(b3), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 20) return "";
    for (const w of [1, -1]) { const n = [-(b[1] - a[1]) / L * w, (b[0] - a[0]) / L * w], off = Math.max(...hull.map((h) => (h[0] - a[0]) * n[0] + (h[1] - a[1]) * n[1])) + 24, cost = off - n[1] * 6; if (!best || cost < best.cost) best = { a, b, cost, o: [n[0] * off, n[1] * off] }; } }
  return dimAt(spot, best.a, best.b, best.o);
}
const VIEWS3 = { Front: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], Side: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], Top: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
/** Every round hole, the same ones together, and the view that shows it. Its place is from the lower left of the face it is in. */
function holeRows(m) {
  const rows = [], faces = m.parts.flatMap((p) => p.solids.flatMap((s) => solidFaces(s).filter((f) => !f.curved).map((f) => ({ s, f }))));
  for (const { p, s, c } of holesOf(m)) {
    const f = solidFaces(s).find((g) => !g.curved && dot(g.n, c.page.n) > 0.999 && Math.abs(dot(sub(c.page.o, g.F.o), g.n)) < 1e-5), at = at3(c.page, c.round[0], c.round[1]); if (!f) continue; const q = to2(f.F, at), n = c.page.n, d = c.round[2] * 2;
    const view = Object.keys(VIEWS3).find((k) => { const e = VIEWS3[k][2], w = dot(n, e); return w > 0.999 || (!c.blind && w < -0.999); }), e = view && VIEWS3[view][2];
    const under = !view || faces.some((g) => g.s !== s && dot(g.f.n, e) > 0.001 && dot(sub(at3(g.f.F, ...g.f.pts[0]), at), e) > 0.01 && Math.abs(dot(g.f.n, e)) > 0.999 && inside(g.f.pts, to2(g.f.F, at).slice(0, 2)) && !mouths(g.s, g.f).some((h) => inside(h.pts, to2(h.page, at).slice(0, 2))));
    const size = `${fmt(d)} ${c.blind ? `, ${fmt(c.len)} deep` : "through"}`.replace(" ,", ","), key = [p.name.replace(/ \d+$/, ""), size, view, under].join("|"), had = rows.find((r) => r.key === key), one = { at, r: d / 2, x: q[0], y: q[1], corner: f.F }; if (had) had.list.push(one); else rows.push({ key, size, d, of: p.name.replace(/ \d+$/, ""), view: under ? null : view, list: [one] });
  }
  return rows.map((r, i) => ({ ...r, tag: String.fromCharCode(65 + i % 26) }));
}
const holeTable = (rows, most) => rows.length ? `<table class="holes"><tbody>${rows.slice(0, most).map((r) => `<tr><td><b>${r.tag}</b></td><td>${r.list.length > 1 ? `${r.list.length} x ` : ""}<span class="mono">${r.size}</span></td><td>${esc(r.of)}</td><td><span class="mono">X ${fmt(r.list[0].x)}, Y ${fmt(r.list[0].y)}</span>${r.list.length > 1 ? ` and ${r.list.length - 1} more` : ""}${r.view ? "" : ", not in view"}</td></tr>`).join("")}</tbody></table>${rows.length > most ? `<p class="fine">And ${plural(rows.length - most, "more size")} of hole.</p>` : ""}` : "";
/** Three plain views and a picture, drawn from the faces themselves: far ones first, near ones over them. */
function threeViews(m, w, h, rows) {
  const pts = m.parts.flatMap((p) => p.pts), lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))), D = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) - lo[k]), first = (v) => rows.find((r) => r.view === v), low = first("Front") || first("Side"), gx = 46, g0 = first("Top") ? 54 : 34, lft = first("Front") ? 46 : 0, wide = (v) => 8 * fmtT(+v.toFixed(6)).length, x0 = 26 + Math.max(wide(D[2]) + lft, first("Top") ? wide(first("Top").list[0].y) : 0), k = Math.min((w - gx - x0 - (first("Side") ? 74 : 14)) / (D[0] + D[1]), (h - g0 - 52 - (low ? 32 : 0)) / (D[1] + D[2])), gy = g0 + Math.min(h * 0.2, Math.max(0, h - g0 - 52 - (low ? 32 : 0) - (D[1] + D[2]) * k)); let o = ""; // room left over goes between the views
  const y0 = 18 + D[1] * k + gy, x1 = x0 + D[0] * k + gx;
  const across = (x, y, L, v) => `<path class="dm" d="M${x} ${y - 5}v10M${x + L} ${y - 5}v10M${x} ${y}h${L}"/><text class="dt" x="${x + L / 2}" y="${y + 17}">${fmtT(v)}</text>`, up = (x, y, L, v, w2 = -1) => `<path class="dm" d="M${x - 5} ${y}h10M${x - 5} ${y + L}h10M${x} ${y}v${L}"/><text class="dt" x="${x + 7 * w2}" y="${y + L / 2 + 5}" style="text-anchor:${w2 < 0 ? "end" : "start"}">${fmtT(v)}</text>`, name = (x, y, t) => `<text class="vn" x="${x}" y="${y}">${t}</text>`;
  const view = (vn, X, Y, V) => { const [u, v, n] = VIEWS3[vn], px = (p) => [X + dot(sub(p, lo), u) * k, Y + (V - dot(sub(p, lo), v)) * k], at = (p) => pt(px(p)), fs = [];
    for (const p of m.parts) for (const s of p.solids) { if (s.round && Math.abs(dot(s.F.n, n)) < 0.001) { const q = p.pts.map((a) => [dot(sub(a, lo), u), dot(sub(a, lo), v)]), b = bbox(q); fs.push([Math.max(...p.pts.map((a) => dot(a, n))), `M${pt([X + b[0] * k, Y + (V - b[1]) * k])}H${(X + b[2] * k).toFixed(1)}V${(Y + (V - b[3]) * k).toFixed(1)}H${(X + b[0] * k).toFixed(1)}Z`]); continue; }
      for (const f of solidFaces(s)) { if (f.curved || dot(f.n, n) < 0.001) continue; const holes = mouths(s, f); fs.push([f.pts.reduce((a, q) => a + dot(at3(f.F, ...q), n), 0) / f.pts.length, `M${f.pts.map((q) => at(at3(f.F, ...q))).join("L")}Z${holes.map((c) => `M${c.pts.map((q) => at(at3(c.page, ...q))).join("L")}Z`).join("")}`]); } }
    let g = fs.sort((a, b) => a[0] - b[0]).map((f) => `<path class="ln" fill-rule="evenodd" d="${f[1]}"/>`).join(""); // then each hole's letter and size, and the first one's place
    rows.filter((r) => r.view === vn).forEach((r, i) => { r.list.forEach((q) => { const c = px(q.at); g += `<path class="dm" d="M${pt([c[0] - 4, c[1]])}h8M${pt([c[0], c[1] - 4])}v8"/>`; }); const q = r.list[0], c = px(q.at), R = q.r * k * 0.71, word = `${r.tag}  ${fmt(r.d)}`, tx = Math.min(c[0] + R + 14, w - 8 * word.length); g += `<path class="dm" d="M${pt([c[0] + R, c[1] - R])}L${pt([c[0] + R + 11, c[1] - R - 11])}"/><text class="tag" x="${tx.toFixed(1)}" y="${(c[1] - R - 11).toFixed(1)}">${word}</text>`;
      if (!i) { const o0 = px(q.corner.o), l = Math.min(o0[0], c[0]), t = Math.min(o0[1], c[1]), dy = vn === "Top" ? Y + V * k + 13 : Y + V * k + 44, dx = vn === "Side" ? X + D[1] * k + 13 : X - 13; g += across(+l.toFixed(1), +dy.toFixed(1), +Math.abs(c[0] - o0[0]).toFixed(1), q.x) + up(+dx.toFixed(1), +t.toFixed(1), +Math.abs(c[1] - o0[1]).toFixed(1), q.y, vn === "Side" ? 1 : -1); } });
    return g; };
  o += view("Top", x0, 18, D[1]) + name(x0, 12, "Top") + view("Front", x0, y0, D[2]) + name(x0, y0 - 6, "Front") + view("Side", x1, y0, D[2]) + name(x1, y0 - 6, "Right side"); const pw = w - x1, ph = y0 - 26;
  if (pw > 70 && ph > 44) o += `<rect class="back7" x="${x1.toFixed(1)}" y="2" width="${Math.round(pw)}" height="${Math.round(ph)}" rx="7"/>` + picture(m.doc, Math.round(pw), Math.round(ph)).replace("<svg ", `<svg class="iso7" x="${x1.toFixed(1)}" y="2" width="${Math.round(pw)}" height="${Math.round(ph)}" `);
  const tall = Math.ceil(y0 + D[2] * k + 34 + (low ? 32 : 0));
  return `<svg class="views" viewBox="0 0 ${w} ${tall}" width="${w}" height="${tall}" role="img" aria-label="Top, front and side views. ${fmtT(+D[0].toFixed(6))} by ${fmtT(+D[1].toFixed(6))} by ${fmtT(+D[2].toFixed(6))}.">${o}${across(x0, y0 + D[2] * k + 12, D[0] * k, +D[0].toFixed(6))}${up(x0 - 12 - lft, y0, D[2] * k, +D[2].toFixed(6))}${across(x1, y0 + D[2] * k + 12, D[1] * k, +D[1].toFixed(6))}</svg>`;
}
/** Which parts a laser cuts: flat steel in one of the sheet gauges. Everything else is named with the reason it is not here. */
function laserOf(m) {
  const yes = [], no = []; for (const r of cutList(m).rows) { const p = m.parts.find((q) => q.id === r.ids[0]); if (p.mat !== "steel") no.push([r, "wood"]); else if (p.tube) no.push([r, "tube, cut on the saw"]); else if (p.solids.length > 1) no.push([r, "more than one body"]); else if (!gaugeOf(p.t)) no.push([r, `${fmt(p.t)} thick, not a sheet gauge`]); else yes.push([r, p]); }
  return { yes, no };
}
/** Parts laid in rows on an example sheet, biggest first, half an inch apart. It shows what a job needs, not how the laser would cut it. */
const SHEET = [96, 48]; // shortcut: one example sheet size and plain rows, the shop's own sheets and nesting when Make is built
function layOut(yes) {
  const by = [], big = []; for (const [r, p] of yes) { const f = solidFaces(p.solids[0])[0], turn = f.h > f.w, q = { r, p, f, turn, w: turn ? f.h : f.w, h: turn ? f.w : f.h }; if (q.w > SHEET[0] - 1 || q.h > SHEET[1] - 1) { big.push(r); continue; } let g = by.find((x) => x.t === p.t); if (!g) by.push(g = { t: p.t, list: [], sheets: [] }); for (let i = 0; i < r.qty; i++) g.list.push(q); }
  for (const g of by) { let x = 0.5, y = 0.5, row = 0, now = null; for (const q of g.list.sort((a, b) => b.h - a.h || b.w - a.w)) { if (now && x + q.w > SHEET[0] - 0.5) { x = 0.5; y += row + 0.5; row = 0; } if (!now || y + q.h > SHEET[1] - 0.5) { g.sheets.push(now = []); x = y = 0.5; row = 0; } now.push({ q, x, y }); x += q.w + 0.5; row = Math.max(row, q.h); } }
  return { by, big };
}
function laserPic(yes, w, h) {
  const { by, big } = layOut(yes), show = by.slice(0, 2), side = Math.min(w * 0.36, h * 1.5), sw = (w - side - 22 * show.length) / Math.max(1, show.length), k = Math.min(sw / SHEET[0], (h - 42) / SHEET[1]); let o = "", X = 1;
  const flatPart = (q, x, y, z, turn) => { const at = (P2) => pt(turn ? [x + P2[1] * z, y + P2[0] * z] : [x + P2[0] * z, y + (q.f.h - P2[1]) * z]), s = q.p.solids[0]; return `<path class="lz" fill-rule="evenodd" d="M${q.f.pts.map(at).join("L")}Z${s.cuts.filter((c) => Math.abs(dot(c.page.n, q.f.n)) > 0.999).map((c) => `M${c.pts.map((a) => at(to2(q.f.F, at3(c.page, ...a)))).join("L")}Z`).join("")}"/>`; };
  for (const g of show) { o += `<path class="sheet7" d="M${X} 1h${(SHEET[0] * k).toFixed(1)}v${(SHEET[1] * k).toFixed(1)}h${(-SHEET[0] * k).toFixed(1)}z"/>${g.sheets[0].map((a) => flatPart(a.q, X + a.x * k, 1 + a.y * k, k, a.q.turn)).join("")}<text class="vn" x="${X}" y="${(SHEET[1] * k + 18).toFixed(1)}">${fmtT(g.t)}: ${plural(g.sheets.length, "sheet")}, ${SHEET[1]} x ${SHEET[0]}</text><text class="vn" x="${X}" y="${(SHEET[1] * k + 35).toFixed(1)}">${plural(g.list.length, "part")} on ${g.sheets.length > 1 ? "them" : "it"}</text>`; X += SHEET[0] * k + 22; }
  const q = (by[0] || {}).list && by[0].list[0]; if (q) { const room = w - X - 2, z1 = Math.min((h - 4) / q.f.h, 60), beside = q.f.w * z1 + 120 < room, z = beside ? z1 : Math.min(room / q.f.w, (h - 42) / q.f.h, 60), tx = (beside ? X + q.f.w * z + 14 : X).toFixed(1), ty = beside ? 14 : 1 + q.f.h * z + 17; o += flatPart(q, X, 1, z, false) + `<text class="vn" x="${tx}" y="${ty.toFixed(1)}">${esc(q.r.name)}, ${q.r.qty} off</text><text class="vn" x="${tx}" y="${(ty + 17).toFixed(1)}">${q.r.words.split(" x ").slice(0, 2).join(" x ")}</text>`; }
  if (!yes.length) { const z = Math.min((w - 200) / SHEET[0], (h - 26) / SHEET[1]); o = `<path class="sheet7" d="M1 1h${(SHEET[0] * z).toFixed(1)}v${(SHEET[1] * z).toFixed(1)}h${(-SHEET[0] * z).toFixed(1)}z"/><text class="vn" x="1" y="${(SHEET[1] * z + 18).toFixed(1)}">0 sheets, ${SHEET[1]} x ${SHEET[0]}</text><text class="vn" x="${(SHEET[0] * z + 16).toFixed(1)}" y="14">Nothing here is</text><text class="vn" x="${(SHEET[0] * z + 16).toFixed(1)}" y="31">cut from sheet.</text>`; }
  return `${by.length || !yes.length ? `<svg class="views" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Laser parts on an example sheet. ${by.map((g) => `${fmtT(g.t)}: ${plural(g.sheets.length, "sheet")}`).join(", ")}">${o}</svg>` : ""}${by.length > 2 ? `<p class="fine">Also ${by.slice(2).map((g) => `${fmtT(g.t)}: ${plural(g.sheets.length, "sheet")}`).join(", ")}.</p>` : ""}${big.length ? `<p class="warn">\u2717 Too big for one ${SHEET[1]} x ${SHEET[0]} sheet: ${big.map((r) => `${esc(r.name)}, ${r.words}`).join("; ")}.</p>` : ""}`;
}
/** Where the six tiles sit. The model tile is a clear window onto the same live 3D view. Strength waits in a slim strip. */
function jobGrid() {
  const m = M0(), g = 8, t = under(), w = W - 2 * m - 2 * g, h = H - t - m - g, a = Math.round(w * 0.41), b = Math.round(w * 0.35), c = w - a - b, top = Math.round(h * 0.6), low = h - top, y2 = t + top + g, x2 = m + a + g, x3 = x2 + b + g, strip = 92;
  return { model: [m, t, a, top], laser: [m, y2, a, low], drawings: [x2, t, b, top], cuts: [x2, y2, b, low], rules: [x3, t, c, h - strip], strength: [x3, t + h - strip + g, c, strip] };
}
function jobHTML() {
  const G = jobGrid(), m = Mv, bad = m.broken[0], some = m.parts.length > 0, box = (k) => `style="left:${G[k][0]}px;top:${G[k][1]}px;width:${G[k][2]}px;height:${G[k][3]}px"`, tile = (k, name, note, body) => `<section class="tile7 t-${k}" ${box(k)} aria-label="${name}"><div class="cap"><h2>${name}</h2><span class="note">${note}</span></div>${body}</section>`, none = `<p class="fine">No parts yet. Make one in Model first.</p>`, stop = bad ? `<p class="warn">\u2717 ${esc(bad.step.name)} is broken, so this is not to be used. ${esc(bad.why)}</p>` : "";
  const R = ruleRows(m).sort((a, b) => ["fail", "not", "pass", "draft"].indexOf(a.state) - ["fail", "not", "pass", "draft"].indexOf(b.state)), L = laserOf(m), n = (s) => R.filter((r) => r.state === s).length, holes = some && !bad ? holeRows(m) : [], most = W >= 1500 ? 5 : 3, rowsH = holes.length ? Math.min(most, holes.length) * 28 + (holes.length > most ? 26 : 0) + 6 : 0;
  const why = []; for (const [r, w] of L.no) { const g = why.find((q) => q.w === w), t = `${esc(r.name)}${r.qty > 1 ? ` x ${r.qty}` : ""}`; if (g) g.list.push(t); else why.push({ w, list: [t] }); }
  const rules = `<div class="scroll">${R.length ? `<ul class="jobrules">${R.filter((r) => r.state !== "draft").map((r) => `<li class="${r.state}"><span class="st ${r.state}">${ruleMark[r.state]}</span><div><b>${esc(r.text)}</b><span>${esc(r.says)}</span>${r.state === "fail" ? `<span class="btns">${fixBtn(r)}<button data-act="rule:${r.i}">Show me</button></span>` : ""}</div></li>`).join("")}</ul>` : `<p>No rule file is open, so shop rules are not checked.</p><div class="btns"><button class="go" data-act="examplerules">Load the example rules</button></div>`}<div class="checks7"><h3>Checks</h3>${checks(m).filter((c) => c.name !== "House rules").map((c) => `<p>${mark(c.state)} <b>${c.name}.</b> ${esc(c.says)}</p>`).join("")}</div></div>`;
  const lw = G.laser[2] - 28, lh = Math.max(60, G.laser[3] - 100 - why.length * 23 - (bad ? 60 : 0));
  return tile("model", "Model", some ? "Pick a size to change it" : "", some ? "" : `<div class="hole7">${none}</div>`)
    + tile("rules", "Shop rules", R.length ? `<span class="st ${n("fail") ? "fail" : n("not") ? "not" : "pass"}">${n("fail") ? "\u2717 " : ""}${n("pass")} pass, ${n("fail")} fail, ${n("not")} not covered</span>` : "Not checked", rules)
    + tile("cuts", "Cut list", some ? `${lb(m.lb)} lb` : "", `<div class="scroll">${some ? cutTable(m) + verdict(m) : none}</div>`)
    + tile("drawings", "Drawings", some && !bad ? "Follows the model" : "", !some ? none : `<div class="scroll">${stop}${threeViews(m, G.drawings[2] - 28, G.drawings[3] - (bad ? 112 : 56) - rowsH, holes)}${holeTable(holes, most)}</div>`)
    + tile("laser", "Laser", L.yes.length ? `${plural(L.yes.reduce((a, [r]) => a + r.qty, 0), "part")} from sheet. Example sheet, simple layout` : some ? "Example sheet" : "", !some ? none : `${stop}${laserPic(L.yes, lw, lh)}${why.length ? `<ul class="nots">${why.map((q) => `<li><b>${q.list.join(", ")}</b> not here: ${q.w}</li>`).join("")}</ul>` : ""}<div class="end"><button aria-disabled="true" data-act="later:Sending to a machine">Send to the laser</button><span>Comes later</span></div>`)
    + tile("strength", "Strength", "Comes later", `<p class="fine">How a piece bends under a load you type in. Nothing is worked out yet.</p>`);
}
ACTS.later = (what) => { say(`${what} comes later. It is not in this mock-up.`); refresh(); };

/* ---------- 21i. A richer sample, drawn from boxes and holes like anything else ---------- */
function benchDoc() {
  const d = { name: "Entry bench, sample", steps: [], next: 1, marker: null, rules: readRules(EXAMPLE_RULES, "Example rules") }, wall = GAUGE[11], set = { w: true, h: true, at: true }, tube = (x, y) => [{ kind: "rect", x, y, w: 1.5, h: 1.5, set: { ...set } }, { kind: "rect", x: x + wall, y: y + wall, w: 1.5 - 2 * wall, h: 1.5 - 2 * wall, set: { ...set } }];
  const put2 = (name, on, onName, shapes, depth, mat, tieS, tieE) => { const a = String(d.next++), b = String(d.next++); d.steps.push({ id: a, type: "sketch", name: `${name} sketch`, on, onName, shapes, ...(tieS ? { tie: tieS } : {}) }, { id: b, type: "extrude", name, sketch: a, depth, op: "new", mat, ...(tieE ? { tie: { depth: tieE } } : {}) }); return b; }, face = (p, f, k = 0) => ({ part: k ? `${p}.${k}` : p, solid: `${p}.${k}`, face: f });
  const L = "9", pair = (i, k, t, plus) => ({ [`${i}.${k}`]: t, [`${i + 1}.${k}`]: [t[0], t[1], t[2], t[3] + plus] }); // step 9 is the seat sketch, its first width the length of the bench
  const leg = put2("Leg", "ground", "the ground", [...tube(2, 0.75), ...tube(44.5, 0.75), ...tube(2, 11.75), ...tube(44.5, 11.75)], 16.75, "steel", { ...pair(2, "x", [L, "0.w", 1, -3.5], wall), ...pair(6, "x", [L, "0.w", 1, -3.5], wall) });
  put2("Long rail", face(leg, "s1"), "Right of Leg 1", [...tube(0, 15.25), ...tube(11, 15.25), ...tube(0, 4), ...tube(11, 4)], 41, "steel", { ...pair(0, "y", [leg, "depth", 1, -1.5], wall), ...pair(2, "y", [leg, "depth", 1, -1.5], wall) }, [L, "0.w", 1, -7]);
  put2("Short rail", face(leg, "s2"), "Back of Leg 1", [...tube(0, 15.25), ...tube(-42.5, 15.25), ...tube(0, 4), ...tube(-42.5, 4)], 9.5, "steel", { ...pair(0, "y", [leg, "depth", 1, -1.5], wall), ...pair(2, "y", [leg, "depth", 1, -1.5], wall), ...pair(2, "x", [L, "0.w", -1, 5.5], wall), ...pair(6, "x", [L, "0.w", -1, 5.5], wall) });
  d.next = 7; const shelf = put2("Shelf", face("4", "s2", 2), "Top of Long rail 3", [{ kind: "rect", x: 0, y: 0, w: 41, h: 12.5, set: { ...set } }], wall, "steel", { "0.w": [L, "0.w", 1, -7] });
  put2("Seat slat", face(leg, "end"), "Top of Leg 1", [0, 1, 2].map((i) => ({ kind: "rect", x: -2, y: -0.75 + i * 4.875, w: 48, h: 4.25, set: { ...set } })), 1.25, "white oak", { "1.w": [L, "0.w", 1, 0], "2.w": [L, "0.w", 1, 0] });
  for (const [x, y] of [[1, 1], [40, 1], [40, 11.5], [1, 11.5]]) d.steps.push({ id: String(d.next++), type: "hole", name: `Hole ${d.next - 11}`, on: face(shelf, "end"), x, y, d: 0.25, depth: "through", below: false, set: { x: true, y: true }, ...(x > 1 ? { tie: { x: [L, "0.w", 1, -8] } } : {}) });
  d.main = [[L, "0.w", "Length"], [leg, "depth", "Leg length"]]; return d;
}
LIBRARY.push({ id: LIBRARY.length, name: "Entry bench, sample", folder: FOUND[0].path, customer: "Made-up sample", job: "Show piece", changed: day("2026-12-24T08:00"), checked: null, result: null, doc: benchDoc(), pinned: true, opened: 1 });
ACTS.bench = () => act("lib", String(LIBRARY.find((r) => r.name === "Entry bench, sample").id));

/* ---------- 21j. Everything on the screen, after every change ---------- */
P.inset = () => { if (S.job) { const [x, y, w, h] = jobGrid().model; return { l: x, r: W - x - w + 76, t: y + 40, b: H - y - h + 6 }; } return { l: 0, r: 0, t: under() - 6, b: footOf() }; };
P.svg = () => {
  const T = S.tool; let o = ""; const on = mainsOn(); if (on.length) { const hull = modelPts().map((p) => toScreen(p)); on.forEach((z, i) => { o += outside(`m${i}`, z, hull); }); }
  if (T && T.bar) o += label("v", T.fields.v.text, "now"); return `<g class="quiet">${o}</g>` + placePick();
};
P.frame = () => {
  const T = S.tool, C = clearBox(), mid = (C.l + C.r) / 2;
  for (const el of document.querySelectorAll("#float>*")) {
    const k = el.dataset.at, w = el.offsetWidth, h = el.offsetHeight; let s = spots[k];
    if (k === "pair") s = spots.corner && [spots.corner[0] - w / 2 - 18, spots.corner[1] + 4];
    if (k === "opts") { const a = T.type === "extrude" ? spots.depth && [spots.depth[0] + 44, spots.depth[1]] : spots.d && [spots.d[0] + 44, spots.d[1]]; s = a ? [a[0] + w / 2, a[1]] : [mid, C.t + h / 2 + 4]; }
    if (!s && k === "v") s = [mid, C.t + 40];
    el.hidden = !s; if (s) { el.style.left = Math.max(C.l + w / 2, Math.min(C.r - w / 2, s[0])) + "px"; el.style.top = Math.max(C.t + h / 2, Math.min(C.b - h / 2, s[1])) + "px"; }
  }
  const c = $("#cube"), wd = $("#word"); c.style.right = (sideGoal === PANES.glance + M0() ? M0() + 88 : W - C.r + (S.job ? -72 : 4)) + "px"; c.style.top = C.t + 6 + "px"; wd.style.left = mid + "px"; wd.style.bottom = H - C.b + "px"; wd.style.maxWidth = Math.min(640, C.r - C.l - 16) + "px"; placeMenu();
};
let wasLay = "";
P.ui = () => {
  if (S.sk && S.job) S.job = false; if (S.sk !== wasSk) { S.group = S.sk ? "Sketch" : S.group === "Sketch" ? "Solid" : S.group; wasSk = S.sk; }
  const B = document.body, bar = $("#bar"); B.classList.toggle("folded", UI.fold && !S.job); B.classList.toggle("jobbing", S.job); B.classList.toggle("liblook", S.lib.on);
  put($("#title"), titleRow()); put($("#tools"), toolRow()); $("#tools").hidden = S.job || UI.fold; bar.style.setProperty("--m", M0() + "px"); document.documentElement.style.setProperty("--m", M0() + "px");
  put($("#tree"), tree()); $("#rule").hidden = S.job || S.lib.on; drawTimeline(); $("#rule .prompt").setAttribute("aria-expanded", S.line.open);
  const ty = $("#type"); ty.hidden = !S.line.open || S.job; if (S.line.open) put(ty, typeHTML());
  const p = $("#panel"); if (S.panel) { const h = panelHTML(S.panel), tabs = Object.hasOwn(TABS, S.panel); put(p, `<div class="edge12" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Width of this window. Use the arrow keys." aria-valuemin="280" aria-valuemax="560" aria-valuenow="${PANES.panel}"></div><div class="head">${P.grip("panel", h.title)}${close}</div>${tabs ? `<div class="tabrow" role="group" aria-label="Window">${Object.entries(TABS).map(([k, n]) => `<button aria-pressed="${S.panel === k}" data-act="tab:${k}">${n}</button>`).join("")}</div>` : ""}<div class="body scroll">${h.html}</div>`); }
  if (shownPane.glance()) put($("#glance"), glanceHTML());
  chrome(); helpPanel(); placePanes();
  const j = $("#job"); j.hidden = !S.job; if (S.job) put(j, jobHTML()); else if (j._h) j._h = j.innerHTML = "";
  if (S.job) { const [x, y, w, h] = jobGrid().model; stage.style.clipPath = `inset(${y}px ${W - x - w}px ${H - y - h}px ${x}px round 12px)`; } else stage.style.clipPath = "";
  const pb = $("#pickbar"); pb.hidden = !pickOn(); if (pickOn()) { pb.setAttribute("aria-label", `Tools for ${selWords()}`); put(pb, pickHTML()); }
  put($("#float"), S.lib.on ? "" : floats(true, true) + mainsOn().map((z, i) => `<button class="ask rest" data-at="m${i}" data-act="size:${z.id}:${z.key}" aria-label="${esc(z.name)}, ${zText(z)}. Change it">${zText(z)}</button>`).join(""));
  const w = $("#word"), [t, bad] = words(); w.className = "ui" + (bad ? " bad" : ""); w.hidden = S.line.open; put(w, (bad && t ? `<b class="x7">\u2717 </b>` : "") + t);
  const q = $("#search"); q.hidden = !S.search; if (S.search) { if (!$("#find", q)) put(q, searchBox()); else put($("#hits"), searchList()); } else q._h = q.innerHTML = "";
  const l = $("#lib"); l.hidden = !S.lib.on; if (S.lib.on) put(l, libHTML());
  const m = $("#menu"); m.hidden = !S.menu; if (S.menu) { put(m, menuHTML()); placeMenu(); }
  const e = $("#empty"), none = !S.doc.steps.length && !S.tool && !S.lib.on && !S.job; e.hidden = !none; if (none) { put(e, emptyHTML()); const C = clearBox(); e.style.left = (C.l + C.r) / 2 + "px"; }
  const C = inset(true); stage.style.setProperty("--cx", (C.l + W - C.r) / 2 + "px"); stage.style.setProperty("--cy", (C.t + H - C.b) / 2 + "px");
  popMenu(); keepUI();
  const lay = [leftGoal, sideGoal, C.t, C.b, W, H, S.job].join(); if (wasLay && lay !== wasLay) { wasLay = lay; reframe(true); } wasLay = lay;
};
/** Where a new piece starts, with the richer sample one press away. */
{ const e = emptyHTML; emptyHTML = () => e().replace(`<button class="link" data-act="use:templates">Start from a template</button>`, `<button class="link" data-act="bench">Look at the sample bench</button>`); }
P.seven = ["A new design is open.", "Press R, click the ground, type 4 Tab 4 Enter. Press E, type 11 ga. Click the plate's top, press R.", "Click, type 6 Tab 4 Enter.", "Press E, type 1.", "Press H, click the block, type X Tab Y. Read what it cuts.", "Double-click Block sketch, type 5.", "Choose Cut list."];
P.notes = `<p><b>One screen, two views.</b> Model gives the part the whole window: tools along the top, windows that float, and a small bar beside whatever you pick. Whole job puts the model, rules, cut list, drawings and laser side by side.</p>
<h3>What it does about today's pain</h3><ul><li>Hard to learn: every tool wears its name, and Sketch, Solid and Sheet metal sit side by side. The small bar shows only what fits the pick, with its main size ready to type.</li><li>Drawing: press, drag, let go, or click and click. The view turns only on Shift and the middle button.</li><li>What is loose: counted beside Finish sketch. Pick the count and the loose ones light up. Where a thing sits is a choice: tie it, or leave it.</li><li>Silent breaks: a broken step says what broke, why, and what to do, with a button that opens it.</li><li>Long designs: steps close up under the part they work on.</li><li>Undo: every change comes back, one at a time.</li><li>Versions: a saved version asks why.</li><li>Lists that disagree: every tile in Whole job reads the one model.</li></ul>
<h3>For</h3><p>Fusion's order, keys and timeline, with less on the screen and the numbers next to the part.</p><h3>Against</h3><p>The small bar moves with the pick, so it is never in one fixed place. The top bar and the keys are. At 1366 x 768 an open window takes a third of the width.</p>` + MOCK;
bindTips(); bindTimeline(); boot();
