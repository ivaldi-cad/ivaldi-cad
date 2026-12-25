import type { DrawnStep } from "@gerarden-cad/core/drawn";
import type { toolWords } from "@gerarden-cad/core/words/tools";
import type { Ctx } from "../state.tsx";
import { nameOf } from "./draw.tsx";
import type { IconName } from "./icons.tsx";
import type { Screen } from "./screen.ts";
import type { OldPlace } from "./switch.ts";

export interface Action {
  id: keyof typeof toolWords; icon: IconName; group: string;
  run?: (c: Ctx, s: Screen) => void; on?: (c: Ctx, s: Screen) => boolean;
  old?: OldPlace; held?: (c: Ctx, s: Screen) => string | undefined;
}

export const button = (press: string): { old: OldPlace } => ({ old: { press } });
/** The step that made what is picked: the picked one, or the one the picked part comes from. */
export const pickedStep = (c: Ctx, s: Screen): DrawnStep | undefined => { const name = s.step ?? (c.selected ? nameOf(c, c.selected) : undefined); return (c.drawn as DrawnStep[]).find((d) => d.name === name); };
