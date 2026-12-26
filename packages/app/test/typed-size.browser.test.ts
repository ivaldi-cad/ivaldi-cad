import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium, type Browser, type Page } from "playwright";

// Mount the actual editors with synthetic data. The three-way test exercises the full app and save.
let browser: Browser, script: string;
before(async () => {
  const bundle = await build({ bundle: true, write: false, jsx: "automatic", jsxImportSource: "preact",
    stdin: { resolveDir: import.meta.dirname, loader: "tsx", contents: `
      import { render } from "preact";
      import { useState } from "preact/hooks";
      import { Sketch, PATTERN, newPlate } from "../src/sketch.tsx";
      import { Sketcher, startSketch } from "../src/sketcher.tsx";
      import { Members, newMember, newFrame } from "../src/member.tsx";
      import { SizesTable } from "../src/sizes.tsx";
      import { Side } from "../src/panels/side.tsx";
      import { Params } from "../src/params.tsx";
      import { StepsPanel } from "../src/panels/steps.tsx";
      import { SolidDialog } from "../src/solids/solids.tsx";
      import { editor, drawingSizes } from "../src/boxes.tsx";
      const common = { saved: [], drawn: [], others: [], members: [], plates: [], resolveDrawing: drawingSizes({params:{}, sizes:[{name:"Span",value:12.123456}]}),
        form: { by: "", why: "", whom: {} }, frameMade: { ms: [], why: "" } };
      const params = { w: 12.123456 };
      function Form({ kind }) {
        const [ed, setEd] = useState(() => ({ ...editor(null, () => kind === "frame" ? newFrame(1, 0) :
          kind === "member" ? newMember(1, 0) : { ...newPlate(1, 0), w: params.w }), pat: PATTERN }));
        const [draft, setDraft] = useState({});
        const [design, setDesign] = useState({ params: {}, sizes: [{ name: "W", value: 12 }] });
        const [bad, setBad] = useState({});
        const [base] = useState({ params: {}, sizes: [{name:"Span",value:12}, {name:"Gap",value:2}] });
        const [sizes, setSizesDraft] = useState(base.sizes);
        const [tab, setTab] = useState("params");
        if (kind === "save") return <Side c={{ base, tab, setTab, tabs:[["params","Settings"],["part","Part"]],
          shownDesign:{...base,sizes}, sizesChanged:sizes !== base.sizes, setSizesDraft, draft, setDraft,
          info:{id:"blank", params:[]}, form:{by:"Test", why:"Sizes", whom:{}} }}/>;
        const [sketch, setSketch] = useState(() => {
          const s = startSketch("Drawing");
          return kind === "drag" ? {...s, points:{p1:[0,0],p2:[6,0]}, items:{l1:s.items.l1}, locks:{}} : s;
        });
        const [preview, setPreview] = useState({ kind, name: "Feature", distance: 1, angle: 90, depth: "through",
          sketch: "Drawing", into: "Base", thickness: 1, r: 1, d: 1 });
        window.result = { ed, draft, design, sketch, preview };
        if (kind === "plate") return <Sketch {...common} ed={ed} setEd={setEd}/>;
        if (kind === "member") return <Members {...common} ed={ed} setEd={setEd}/>;
        if (kind === "frame") return <Members {...common} frame={ed} setFrame={setEd}/>;
        if (kind === "sizes") return <SizesTable bad={bad} setBad={setBad} design={design} onChange={setDesign}/>;
        if (kind === "params") return <Params {...common} info={{id:"plate",params:[{name:"w",label:"Width",kind:"inches",about:""}]}}
          params={params} draft={draft} setDraft={setDraft}/>;
        if (kind === "list") return <Params {...common} info={{id:"case",params:[{name:"bays",label:"Bays",kind:"list",about:""}]}}
          params={{bays:[{w:12.123456}]}} draft={draft} setDraft={setDraft}/>;
        if (kind === "section") return <StepsPanel s={{steps:[], measure:{box:[],volume:1,area:1}}} onSection={setDraft}/>;
        if (kind === "continuous") return <Sketcher {...common} sketches={[sketch]} viewportHost={{current:null}}
          onPut={(was,now)=>setSketch(current=>current === was ? now : current)}/>;
        if (kind === "drawing" || kind === "drag") return <Sketcher {...common} sketches={[sketch]} viewportHost={{current:null}} onPut={(_,s)=>setSketch(s)}/>;
        const seed = {...sketch, items: {o1:{circle:"p1",d:1}}};
        return <SolidDialog preview={preview} c={{ drawn:[seed], sketches:[seed], setPreview,
          modelled:{pending:true, previewParts:[], setInvalidHole:()=>{}, before:{current:null}, left:"", setLeft:()=>{}} }}/>;
      }
      window.show = kind => render(<Form key={kind} kind={kind}/>, document.body);
    ` } });
  script = bundle.outputFiles[0]!.text;
  browser = await chromium.launch();
});
after(async () => browser?.close());

async function open(kind: string) {
  const p = await browser.newPage();
  p.setDefaultTimeout(4000);
  p.on("pageerror", e => console.error(e.message));
  await p.addScriptTag({ content: script });
  await show(p, kind);
  return p;
}
const show = (p: Page, kind: string) => p.evaluate(k => (window as any).show(k), kind);
const box = (p: Page, label: string) => p.getByLabel(label, { exact: true });
async function reject(p: Page, label: string, action = "blur", text = "12.12345") {
  const input = box(p, label);
  await input.fill(text);
  if (action === "blur") await input.blur();
  else if (action === "lock") await p.getByText("Add lock", { exact: true }).click();
  else await input.press("Enter");
  assert.equal(await input.inputValue(), text, label);
  assert.equal(await input.getAttribute("aria-invalid"), "true", label);
  assert.match(await p.locator("body").innerText(), text === "2.5" ? /whole/i : /too many decimal places. Type at most four/, label);
}
async function check(p: Page, ...labels: string[]) {
  for (const label of labels) {
    const input = box(p, label);
    await reject(p, label);
    await input.fill("3/8");
    await input.blur();
    assert.notEqual(await input.getAttribute("aria-invalid"), "true", label);
  }
}

test("Part of E16: plate, corners, cuts and hole patterns", async () => {
  const p = await open("plate");
  await box(p, "Width").press("Enter");
  await box(p, "Height").fill("10 / 3");
  await box(p, "Height").blur();
  assert.equal(await p.evaluate(() => (window as any).result.ed.item.w), 12.123456);
  assert.equal(await box(p, "Height").inputValue(), "3-5/16 [3.3333]");
  await check(p, "Width", "Height", "Corner radius", "Corner X", "Corner Y", "Corner Z");
  await box(p, "Corners").selectOption("chamfer");
  await check(p, "Chamfer");
  await box(p, "Corners").selectOption("round");
  await p.getByText("Add a hole", { exact: true }).click();
  await box(p, "Pattern").selectOption("grid");
  await check(p, "Hole 1 x", "Hole 1 y", "Hole 1 size", "Spacing", "Row spacing");
  for (const label of ["How many", "Rows"]) {
    await reject(p, label, "blur", "2.5");
    await box(p, label).fill("2");
  }
  await box(p, "Pattern").selectOption("circle");
  await check(p, "Bolt circle diameter");
  await p.getByText("Add a slot", { exact: true }).click();
  await check(p, "Slot 1 x", "Slot 1 y", "Slot 1 length", "Slot 1 width");
  await p.getByText("Add a notch", { exact: true }).click();
  await check(p, "Notch 1 at", "Notch 1 width", "Notch 1 depth");
  const asked: string[] = [];
  p.on("dialog", (d) => { asked.push(d.message()); return d.accept(); }); // the notch would go, so it asks
  await box(p, "Shape").selectOption("corners");
  assert.match(asked.join(), /notch/i);
  await check(p, "Corner 1 x", "Corner 1 y", "Corner 1 radius");
  await p.close();
});

test("Part of E16: member endpoints and frame", async () => {
  const p = await open("member");
  await check(p, "From X", "From Y", "From Z", "To X", "To Y", "To Z");
  await show(p, "frame");
  await check(p, "Frame width", "Frame height", "Frame corner X", "Frame corner Y", "Frame corner Z");
  await p.close();
});

test("Part of E16: template setting, named size and section height", async () => {
  const p = await open("params");
  for (const [kind, label] of Object.entries({ params: "Width", sizes: "Value of W", section: "Section height in inches" })) {
    await show(p, kind);
    await reject(p, label);
    const input = box(p, label);
    await input.fill("10 / 3");
    await input.blur();
    assert.equal(await input.inputValue(), "3-5/16 [3.3333]");
  }
  await p.close();
});

test("Part of E16: each size in a template list is checked and named", async () => {
  const p = await open("list");
  const input = box(p, "Bays");
  await reject(p, "Bays", "blur", '[{"w": 12.5}, {"w": 12.12345}]');
  assert.match(await p.locator("body").innerText(), /bays 2 w=12.12345 has too many/);
  await input.fill('[{"w": "10 / 3"}]');
  await input.blur();
  assert.equal(await input.inputValue(), '[{"w":3.3333}]');
  await p.close();
});

test("A picked distance displays four places and keeps the measurement if accepted unchanged", async () => {
  const p = await open("drawing");
  await p.getByText("Size", { exact: true }).click();
  for (const id of ["p1", "p3"]) await p.locator(`[data-point="${id}"]`).dispatchEvent("click");
  const size = box(p, "Size value");
  assert.equal(await size.inputValue(), "7.2111");
  await size.press("Enter");
  const lock = await p.evaluate(() => Object.values((window as any).result.sketch.locks).at(-1));
  assert.deepEqual(lock, { distance: ["p1", "p3"], value: Math.hypot(6, 4) });
  await p.close();
});

test("Part of E16: sketch lock, picked dimension, line, circle and rectangle", async () => {
  const p = await open("drawing");
  await box(p, "Lock kind").selectOption("size");
  await box(p, "Lock on").fill("l1");
  await reject(p, "Lock value", "lock");
  await box(p, "Lock kind").selectOption("angle");
  await box(p, "Lock on").fill("l1 l2");
  await reject(p, "Lock value", "lock");
  await box(p, "Lock kind").selectOption("across");
  await box(p, "Lock on").fill("p1 p2");
  await box(p, "Lock value").fill("-10 / 3");
  await p.getByText("Add lock", { exact: true }).click();
  assert.match(await p.locator(".locks").innerText(), /-3.3333/);
  await p.getByText("Size", { exact: true }).click();
  await p.locator('[data-item="l1"]').dispatchEvent("click");
  await reject(p, "Size value", "enter");
  for (const tool of ["Line", "Circle", "Rectangle"]) {
    await p.getByText(tool, { exact: true }).click();
    await p.locator('[data-point="p1"]').dispatchEvent("click");
    await reject(p, "Size while drawing", "enter", tool === "Rectangle" ? "3 12.12345" : "12.12345");
    const size = box(p, "Size while drawing");
    await size.fill(tool === "Rectangle" ? "10 / 3, 2" : "10 / 3");
    await size.press("Enter");
    assert.equal(await size.count(), 0);
    assert.match(await p.locator(".locks").innerText(), /3.3333/);
  }
  await p.close();
});

test("Part of E16: solid distance, angle, edge finishes, shell, hole depth, row and mirror", async () => {
  const p = await open("extrude");
  for (const [kind, label] of Object.entries({ extrude: "Distance", revolve: "Angle", fillet: "Radius", chamfer: "Distance", shell: "Wall thickness", hole: "Depth" })) {
    await show(p, kind);
    await reject(p, label);
    await box(p, label).fill("10 / 3");
    await box(p, label).blur();
    assert.equal(await box(p, label).inputValue(), "3.3333");
  }
  await box(p, "Depth").fill("through");
  await box(p, "Row").check();
  await reject(p, "Count", "blur", "2.5");
  await box(p, "Count").fill("2");
  await reject(p, "Spacing (in)");
  await box(p, "Row").uncheck();
  await box(p, "Mirror").check();
  await reject(p, "Offset (in)");
  await p.close();
});

test("Continuous drag draws slow replies in order and reaches the last move after release", async () => {
  const p = await open("continuous");
  const corner = p.locator('[data-point="p3"]');
  await corner.hover();
  await p.mouse.down();
  const moves = await corner.evaluateHandle(async el => {
    const point = el as SVGCircleElement;
    const svg = point.ownerSVGElement!;
    const origin = svg.querySelector<SVGCircleElement>('[data-point="p1"]')!;
    const x = () => Number(point.dataset.x);
    const during = new Set<number>(), starts: number[] = [], ends: number[] = [];
    window.fetch = async (_, init) => {
      const { sketch, drag } = JSON.parse(String(init!.body));
      if (drag) {
        starts.push(sketch.points.p3[0]);
        await new Promise(resolve => setTimeout(resolve, 100));
        sketch.points.p3 = drag.to;
        ends.push(drag.to[0]);
      }
      return Response.json({ ok: true, sketch, status: "solved", loose: [], fights: [], message: "Solved" });
    };
    // Move inside the rectangle so the other corners keep the view fixed.
    let last = 6;
    for (let i = 1; i <= 200; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      during.add(x());
      last = 6 - i / 50;
      const screen = new DOMPoint(origin.cx.baseVal.value + last, point.cy.baseVal.value).matrixTransform(svg.getScreenCTM()!);
      point.dispatchEvent(new PointerEvent("pointermove", { clientX: screen.x, clientY: screen.y }));
    }
    point.dispatchEvent(new PointerEvent("pointerup"));
    return { during: [...during], starts, ends, last };
  });
  await p.mouse.up();
  await p.waitForFunction(({ last }) => Number(document.querySelector('[data-point="p3"]')?.getAttribute("data-x")) === last, moves);
  const { during, starts, ends, last } = await moves.jsonValue();
  await p.close();
  assert.ok(during.length >= 5, `corner positions during drag: ${during}`);
  assert.deepEqual(starts, [6, ...ends.slice(0, -1)]);
  assert.equal(ends.at(-1), last);
});

test("A drag answer after pointer up cannot undo a newer lock", async () => {
  const p = await open("drag");
  await p.evaluate(() => {
    const w = window as any;
    window.fetch = async (_, init) => {
      const { sketch, drag } = JSON.parse(String(init!.body));
      if (drag) {
        sketch.points[drag.point] = drag.to;
        await new Promise(resolve => { w.release = resolve; });
      } else if (sketch.locks.k1) sketch.points.p2 = [sketch.locks.k1.value, 0];
      return Response.json({ ok: true, sketch, status: "solved", loose: [], fights: [], message: drag ? "Old drag" : "Solved" });
    };
  });
  const point = p.locator('[data-point="p2"]');
  await point.hover();
  await p.mouse.down();
  const pos = (await point.boundingBox())!;
  await p.mouse.move(pos.x - 10, pos.y);
  await p.mouse.up();
  await p.waitForFunction(() => (window as any).release !== undefined);
  await box(p, "Lock kind").selectOption("size");
  await box(p, "Lock on").fill("l1");
  await box(p, "Lock value").fill("5");
  await p.getByText("Add lock", { exact: true }).click();
  await p.getByText("Solved", { exact: true }).waitFor();
  await p.locator('[data-point="p2"][data-x="5"]').waitFor();
  const locked = await p.evaluate(() => (window as any).result.sketch);
  assert.deepEqual(locked.locks.k1, { size: "l1", value: 5 });
  await p.evaluate(async () => {
    (window as any).release();
    await new Promise(requestAnimationFrame);
  });
  assert.deepEqual(await p.evaluate(() => (window as any).result.sketch), locked);
  assert.equal(await p.locator(".solved").innerText(), "Solved");
  await p.close();
});

test("Rectangle keeps a mixed inch size whole and asks about ambiguous sums", async () => {
  const p = await open("drawing");
  for (const [text, expected] of Object.entries({ "12 1/8": [12.125, 12.125], "4 2": [4, 2], "4x2": [4, 2], "12, 1/8": [12, 0.125], "10 /3": [3.3333, 3.3333] })) {
    await p.getByText("Rectangle", { exact: true }).click();
    await p.locator('[data-point="p1"]').dispatchEvent("click");
    const size = box(p, "Size while drawing");
    await size.fill(text);
    await size.press("Enter");
    assert.deepEqual(await p.evaluate(() => Object.values((window as any).result.sketch.locks).slice(-2).map((lock: any) => lock.value)), expected, text);
    await show(p, "sizes");
    await show(p, "drawing");
  }
  await p.getByText("Rectangle", { exact: true }).click();
  await p.locator('[data-point="p1"]').dispatchEvent("click");
  const size = box(p, "Size while drawing");
  await size.fill("4 +2");
  await size.press("Enter");
  assert.equal(await size.getAttribute("aria-invalid"), "true");
  assert.match(await p.locator("body").innerText(), /comma/i);
  await p.close();
});

test("A plate width and a template setting keep the same named formula", async () => {
  const p = await open("plate");
  for (const kind of ["plate", "params"]) {
    await show(p, kind);
    const width = box(p, "Width");
    await width.fill("Span - 1");
    await width.blur();
    assert.notEqual(await width.getAttribute("aria-invalid"), "true");
    assert.equal(await p.evaluate(k => {
      const { ed, draft } = (window as any).result;
      return (k === "plate" ? ed.item : draft).w;
    }, kind), "Span - 1");
  }
  await p.close();
});

test("a size called constructor is a size like any other: not marked wrong, and it can be renamed and changed", async () => {
  const p = await open("save");
  await box(p, "Name of Gap").fill("constructor");
  await box(p, "Name of Gap").blur();
  assert.ok(await box(p, "Name of constructor").isEnabled());
  assert.notEqual(await box(p, "Value of constructor").getAttribute("aria-invalid"), "true");
  assert.equal(await p.getByRole("alert").count(), 0);
  await reject(p, "Value of constructor");
  await box(p, "Value of constructor").fill("3");
  await box(p, "Value of constructor").blur();
  assert.equal(await p.getByRole("alert").count(), 0);
  await p.close();
});

test("Save names the refused size and waits for a correction or a cleared box", async () => {
  const p = await open("save");
  const span = box(p, "Value of Span"), gap = box(p, "Value of Gap");
  const save = p.getByRole("button", { name: "Save as next version" });
  await span.fill("10 / 3");
  await span.blur();
  assert.ok(await save.isEnabled());
  for (const fix of ["", "12.1235"]) {
    await reject(p, "Value of Gap");
    assert.ok(await save.isDisabled());
    assert.match(await p.locator(".params").innerText(), /Gap/);
    await p.getByRole("tab", { name: "Part" }).click();
    await p.getByRole("tab", { name: "Settings" }).click();
    assert.equal(await gap.inputValue(), "12.12345");
    await gap.fill(fix);
    await gap.blur();
    assert.ok(await save.isEnabled());
    assert.equal(await gap.inputValue(), fix ? "12-1/8 [12.1235]" : "2");
  }
  await p.close();
});
