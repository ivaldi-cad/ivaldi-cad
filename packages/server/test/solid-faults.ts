// A made up failure of the solid modeller, for the tests: set `replay` or `checks` and what the modeller's step really gives goes
// through it first, so a test can lose a solid, empty the answer or throw. Import it before anything that loads the server.
import { registerHooks } from "node:module";

type Fault = { replay?: ((real: Map<string, unknown>) => Map<string, unknown>) | undefined; checks?: ((real: Map<string, unknown>) => Map<string, unknown>) | undefined };
export const fault: Fault = (globalThis as { solidFault?: Fault }).solidFault ??= {};

const wrapped = new Set<string>();
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    // The lines added are plain JavaScript: the full test run's cache (tools/ts-cache.mjs) gives the source with its types already out.
    for (const [file, name, which] of [["/packages/brep/src/extrude.ts", "replayDrawn", "replay"], ["/packages/server/src/solid-checks.ts", "checkSolids", "checks"]] as const) {
      if (!url.endsWith(file)) continue;
      const was = String(r.source), now = was.replace(`export function ${name}(`, `export function ${name}(...a) { const real = ${name}Real(...a), f = globalThis.solidFault.${which}; return f ? f(real) : real; }\nfunction ${name}Real(`);
      if (now === was) throw new Error(`${name} is not in ${file} any more`);
      wrapped.add(name);
      return { ...r, source: now };
    }
    return r;
  },
});
/** Both really are wrapped: a fault nobody meets would make a test pass for nothing. */
export const inPlace = (): boolean => wrapped.size === 2;
// A fault is made in this program only, so while one is set the modeller works here and not on the server's thread (step 2.37).
const { MODELLER } = await import("../src/modeller.ts");
MODELLER.here = () => !!(fault.replay || fault.checks);
