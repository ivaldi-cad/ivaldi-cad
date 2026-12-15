import type { Ctx } from "../state.tsx";
import { GROUPS, TOOLS, readout } from "./tools.tsx";

export function Toolbar({ c }: { c: Ctx }) {
  return (
      <div class="toolbar" role="toolbar" aria-label="Tools">
        {GROUPS.map((g) => (
          <div class="group">
            <div class="items">{TOOLS.filter((t) => t.group === g).map((t) => <>{t.view(c)}</>)}</div>
            <span class="label">{g}</span>
          </div>
        ))}
        {readout(c)}
      </div>
  );
}
