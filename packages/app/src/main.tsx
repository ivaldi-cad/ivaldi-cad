// The app shell (Ivaldi CAD by Ergane Group): the state lives in state.tsx (useApp) and each part of the screen in
// panels/: the top bar, the toolbar, the browser tree, the 3D view, the side panel and the timeline. A new tool is a
// line in panels/tools.tsx; this file only puts the panels in place.
import { render } from "preact";
import { PartMenu } from "./menu.tsx";
import { useApp } from "./state.tsx";
import { TopBar } from "./panels/topbar.tsx";
import { Toolbar } from "./panels/toolbar.tsx";
import { Browser } from "./panels/browser.tsx";
import { View } from "./panels/view.tsx";
import { Side } from "./panels/side.tsx";
import { Timeline } from "./panels/timeline.tsx";
import { SolidDialog } from "./solids/solids.tsx";
import { loadRules } from "./rules.ts";
import { UNREACHABLE } from "./words.ts";

function App() {
  const c = useApp();
  const { menu, menuPart, menuItems, setMenu } = c;
  return (
    <div class="app">
      <TopBar c={c} />
      <Toolbar c={c} />
      <main>
        <Browser c={c} />
        <View c={c} />
        <Side c={c} />
      </main>
      {c.preview && <SolidDialog key={c.solidDialogKey} c={c} preview={c.preview} />}
      {menu && menuPart && <PartMenu title={menuPart.name} x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />}
      <Timeline c={c} />
    </div>
  );
}

const root = document.getElementById("root")!;
loadRules().then(() => render(<App />, root), (e: unknown) => render(<p class="error" role="alert">{e instanceof TypeError ? UNREACHABLE : (e as Error).message}</p>, root));
