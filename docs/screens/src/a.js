
/* ---------- 21. Page A: Fusion made clear ---------- */
const BAR = {
  Sketch: [["line", "rect", "circle", "arc", "slot", "polygon"], ["size", "locks", "lock"], ["trim", "project"]],
  Solid: [["plane"], ["extrude", "hole", "revolve", "loft", "member"], ["fillet", "chamfer", "shell", "combine"], ["pattern", "mirror"], ["measure", "section"]],
  "Sheet metal": [["plane"], ["sheet"], ["extrude", "hole"], ["measure"]],
  Shop: [["cutlist", "checks", "rules"], ["shopfiles", "renders"], ["parts", "sizes", "versions"]],
};
S.stage = "Solid"; P.inset = () => ({ l: 0, r: 0, t: 120, b: 104 });
ACTS.stage = (v) => { if (S.sk && v !== "Sketch") { finish(); } S.stage = v; refresh(); };
let wasSk = null;
P.ui = () => {
  if (S.sk !== wasSk) { S.stage = S.sk ? "Sketch" : S.stage === "Sketch" ? "Solid" : S.stage; wasSk = S.sk; }
  put($("#title"), `<span class="logo">${LOGO}</span><button class="doc" data-act="use:files">${esc(S.doc.name)}</button><div id="stages">${Object.keys(BAR).map((k) => `<button aria-current="${S.stage === k}" data-act="stage:${k}">${k}</button>`).join("")}</div><span class="gap"></span>${titleRight()}`);
  put($("#tools"), BAR[S.stage].map((g) => `<div class="grp">${g.map(toolBtn).join("")}</div>`).join("") + `<span class="gap"></span>${S.sk ? `${looseBtn()}<button class="go finish" data-act="finish">${icon("finish")}Finish sketch</button>` : ""}`);
  put($("#float"), floats(true, true)); frameUI();
};
P.seven = ["A new design is open.", "Press R, click the ground, type 4 Tab 4. Press E, type 11 ga. Click the plate's top, press R.", "Click, type 6 Tab 4.", "Press E, type 1.", "Press H, click the block, type X Tab Y. Read what it cuts.", "Double-click Block sketch, type 5.", "Open Shop, then Cut list."];
P.notes = `<p><b>Fusion's own order, made clear.</b> Four stages across the top, a name under every tool, and each size typed on the line it belongs to.</p>
<h3>How it beats Fusion on this job</h3><ul><li>Every tool wears its name, always. Nothing to hover over and guess.</li><li>Starting a sketch moves you to the Sketch stage, and one large button leaves it.</li><li>The hole says in words what it cuts, and what it leaves alone, before you press Enter.</li><li>A broken step says what broke, why, and what to do, with a button that opens it.</li></ul>
<h3>Pain points it answers</h3><ul><li>Row 10, hard to learn: names, stages, and a card on every tool.</li><li>Row 4, what is loose: counted beside Finish sketch. Pick the count and the loose ones light up.</li><li>Row 6, undo: every change comes back, one at a time.</li><li>Row 11, versions: a saved version asks why.</li><li>Row 1, silent breaks: see above.</li></ul>
<h3>For</h3><p>A Fusion user can work here in the first minute.</p><h3>Against</h3><p>It is the closest to Fusion, so it saves the fewest moves. The Cut list takes one more click than in B or C.</p>`+MOCK;
bindTips(); bindTimeline(); boot();
