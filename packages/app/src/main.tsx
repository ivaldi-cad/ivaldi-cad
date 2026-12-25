// The app shell (Ivaldi CAD by Ergane Group): the state lives in state.tsx (useApp) and each part of the screen in
// panels/: the top bar, the toolbar, the browser tree, the 3D view, the side panel and the timeline. A new tool is a
// line in panels/tools.tsx; this file only puts the panels in place.
// Step S3: the new screen (next/) is drawn beside the old one, on the same state and the same 3D view. The view stays in one
// place in the tree, so changing screens loads nothing again; the old parts stay behind the new ones once they have opened.
import { render } from "preact";
import { useLayoutEffect } from "preact/hooks";
import { PartMenu } from "./menu.tsx";
import { useApp } from "./state.tsx";
import { TopBar } from "./panels/topbar.tsx";
import { Toolbar } from "./panels/toolbar.tsx";
import { Browser } from "./panels/browser.tsx";
import { View } from "./panels/view.tsx";
import { Side } from "./panels/side.tsx";
import { Timeline } from "./panels/timeline.tsx";
import { SolidDialog } from "./solids/solids.tsx";
import { useTurn } from "./next/cube.tsx";
import { settle } from "./next/draw.tsx";
import { Next } from "./next/frame.tsx";
import { halfDrawn, useLive, waiting } from "./next/screen.ts";
import { OpenTools } from "./next/history.ts";
import { useSwitch } from "./next/switch.ts";
import "./next/next.css";

function App() {
  const c = useApp();
  const { menu, menuPart, menuItems, setMenu } = c;
  const { next, old, go, lost } = useSwitch(c), turn = useTurn(c.viewer), live = useLive(c);
  c.halfDrawn.current = () => !!halfDrawn(live);
  // Undo on the old screen can land on a size nobody has asked the solver about yet (step S12a).
  useLayoutEffect(() => { if (!next && live.s) settle(live.s, false); }, [c.sketches, c.saving]);
  return (
    <OpenTools.Provider value={c.setOpenTools}>
    <div class={next ? "app next" : "app"}>
      {old && <TopBar c={c} waits={waiting(live)} tryNew={() => go("new")} />}
      {old && <Toolbar c={c} />}
      <main>
        {old && <Browser c={c} />}
        <View c={c} />
        {old && <Side c={c} />}
      </main>
      {c.preview && old && <SolidDialog key={c.solidDialogKey} c={c} preview={c.preview} />}
      {menu && menuPart && !next && <PartMenu title={menuPart.name} x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />}
      {old && <Timeline c={c} />}
      {next && <Next c={c} live={live} go={go} lost={lost} turn={turn} />}
    </div>
    </OpenTools.Provider>
  );
}

render(<App />, document.getElementById("root")!);
