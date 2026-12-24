// A made up failure of the solid modeller, for the tests: set `replay` or `checks` and what the modeller's step really gives goes
// through it first, so a test can lose a solid, empty the answer or throw. Import it before anything that loads the server.
import { registerHooks } from "node:module";

type Fault = { replay?: ((real: Map<string, unknown>) => Map<string, unknown>) | undefined; checks?: ((real: Map<string, unknown>) => Map<string, unknown>) | undefined };
export const fault: Fault = (globalThis as { solidFault?: Fault }).solidFault ??= {};

const wrapped = new Set<string>();
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    for (const [file, name, which] of [["/packages/brep/src/extrude.ts", "replayDrawn", "replay"], ["/packages/server/src/solid-checks.ts", "checkSolids", "checks"]] as const) {
      if (!url.endsWith(file)) continue;
      const was = String(r.source), now = was.replace(`export function ${name}(`, `export function ${name}(...a: any[]): any { const real = (${name}Real as any)(...a), f = (globalThis as any).solidFault.${which}; return f ? f(real) : real; }\nfunction ${name}Real(`);
      if (now === was) throw new Error(`${name} is not in ${file} any more`);
      wrapped.add(name);
      return { ...r, source: now };
    }
    return r;
  },
});
/** Both really are wrapped: a fault nobody meets would make a test pass for nothing. */
export const inPlace = (): boolean => wrapped.size === 2;
