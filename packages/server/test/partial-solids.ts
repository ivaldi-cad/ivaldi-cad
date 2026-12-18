// Test-only experiment. Each call returns a complete replacement preview, never a mesh delta.
import { checkDesign, Refusal, rollBack, v, walk } from "@gerarden-cad/core";
import type { SolidOut } from "../src/solids.ts";
import { stepWords } from "../src/timeline.ts";

interface Issue {
  sourceName: string;
  status: "off" | "broken" | "waits" | "skipped";
  reason: string;
  target?: string;
}

export async function partialSolids(design: unknown, marker?: number) {
  const source = checkDesign(design, true);
  const active = marker === undefined ? source : rollBack(source, marker);
  const names = new Set<string>();
  // rollBack marks the suffix off. Only the prefix owns names, including suppressed sources.
  const prefix = active.drawn?.slice(0, marker) ?? [];
  for (const { name } of prefix) {
    if (!name.trim() || names.has(name.toLowerCase())) throw new Refusal(`Ambiguous source "${name}".`);
    names.add(name.toLowerCase());
  }
  const { drawn, infos } = walk({ ...active, drawn: prefix });
  const needed = new Set(infos.map(info => info.waitsOn));
  const roots = new Set<string>();
  const targets = new Map<string, string>();
  const blocked = new Map<string, string>();
  const issues: Issue[] = [];

  // walk follows sketch and into references, but two edits of one body also depend on their order.
  // Attribute even failed edits before sending any features to the kernel.
  for (const [i, step] of drawn.entries()) {
    const info = infos[i]!;
    const { name, kind } = step;
    if (info.state === "off") {
      // A suppressed root still identifies the target of a waiting edit, but never enters replay.
      const root = (kind === "extrude" || kind === "revolve") &&
        (step.op === undefined || step.op === "new") && step.into === undefined;
      if (root) roots.add(name);
      if (needed.has(name)) issues.push({ sourceName: name, status: "off", reason: `${name} is turned off.`, target: root ? name : undefined });
      continue;
    }
    const ambiguous = () => new Refusal(`Cannot identify the target of "${name}".`);
    let target: string | undefined;
    if (kind === "extrude" || kind === "revolve") {
      if (step.op === undefined || step.op === "new") {
        if (step.into !== undefined) throw ambiguous();
        roots.add(name);
        target = name;
      } else if (step.op === "join" || step.op === "cut") target = step.into;
      else throw ambiguous();
    } else if (kind === "hole" || kind === "fillet" || kind === "chamfer" || kind === "combine" || kind === "shell") target = step.into;
    else if (kind !== "sketch") {
      if (info.state !== "built") throw ambiguous();
      continue;
    }
    if (kind !== "sketch") {
      if (!target || !roots.has(target)) throw ambiguous();
      targets.set(name, target);
    }
    if (info.state !== "built") {
      issues.push({ sourceName: name, status: info.state, reason: info.why!, target });
      if (target && !blocked.has(target)) blocked.set(target, name);
    } else if (target && blocked.has(target)) {
      issues.push({ sourceName: name, status: "skipped", reason: `Blocked by ${blocked.get(target)}.`, target });
    }
  }

  let safe = drawn.filter((s, i) => infos[i]!.state === "built" && !blocked.has(targets.get(s.name) ?? ""));
  // Keep shared validation and sizing outside the body-local mesh failure boundary.
  checkDesign({ ...source, drawn: safe });
  if (source.drawn?.some(s => (s.kind === "hole" || s.kind === "shell") && !s.off)) {
    const { solveSolidPreviewSketches } = await import("@gerarden-cad/solver");
    safe = await solveSolidPreviewSketches(safe);
  }
  const brep = await import("@gerarden-cad/brep");
  await brep.initKernel();
  const solids: SolidOut[] = [];
  // Account for every active source exactly once, including tools folded into a live body.
  const expected = new Map<string, string[]>();
  for (const step of safe) {
    const target = targets.get(step.name);
    if (!target) continue;
    if (!expected.has(target)) expected.set(target, []);
    expected.get(target)!.push(step.name);
  }
  for (const [name, part] of brep.replayDrawn(safe)) {
    const { body, steps } = part;
    const history = (target: string, rows: typeof steps) => {
      const sources = expected.get(target);
      if (!sources || sources[0] !== target || rows.length !== sources.length ||
          rows.some(({ feature }, i) => feature.sourceName !== sources[i])) {
        throw new Refusal("Unattributed replay step.");
      }
      expected.delete(target);
      return rows.map(({ feature, status, message }) => {
        if (status !== "ok") {
          if ((status !== "broken" && status !== "skipped") || !message) throw new Refusal("Unknown replay failure.");
          issues.push({ sourceName: feature.sourceName, status, reason: message, target });
        }
        return { sourceName: feature.sourceName, words: stepWords(feature), status, ...(message ? { message } : {}) };
      });
    };
    const current = history(name, steps);
    const consumed = part.consumed?.map(tool => ({ name: tool.name, steps: history(tool.name, tool.steps) }));
    // Kernel replay can return the last successful body after a failure. It is no longer current.
    if (current.some(step => step.status !== "ok")) continue;
    if (!body) throw new Refusal("Missing body after successful replay.");
    const { volume, box } = brep.measure(body);
    // Report a mesh failure against the body root without blaming any particular edit.
    let mesh;
    try {
      mesh = body.mesh({ tolerance: 0.005, angularTolerance: 0.2 }); // CAD: same screen tolerances as solidsOf
    } catch (error) {
      if (!(error instanceof Refusal) || !error.message.trim()) throw error;
      issues.push({ sourceName: name, target: name, status: "broken", reason: `Mesh: ${error.message}` });
      continue;
    }
    const { vertices: positions, triangles: indices } = mesh;
    if (!indices.length || indices.length % 3 || positions.length % 3 || !positions.every(Number.isFinite) ||
        indices.some(i => !Number.isInteger(i) || i < 0 || i >= positions.length / 3)) {
      issues.push({ sourceName: name, target: name, status: "broken", reason: "Mesh has missing or invalid triangles." });
      continue;
    }
    solids.push({
      name, volume, weightLb: volume * v("STEEL_DENSITY"), box: [...box],
      mesh: { id: `solid:${name}`, positions, indices },
      steps: current, ...(consumed ? { consumed } : {}),
    });
  }
  if (expected.size) throw new Refusal("Missing replay history.");
  return { solids, issues };
}
