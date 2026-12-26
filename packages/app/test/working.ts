import type { Page } from "playwright";

/**
 * The page's own working time while something happens: the CPU time of each task its screen and its worker ran, in ms,
 * from the browser's trace, not the clock on the wall, so another program on the same computer cannot fail a test.
 * held: what the trace holds of every thread, for the words of a test that is red.
 * shortcut: a wait that does no work is not counted; time it on the wall only on a computer that runs nothing else.
 */
export async function working(p: Page, what: () => Promise<unknown>) {
  const browser = p.context().browser()!;
  await browser.startTracing(p, { categories: ["disabled-by-default-devtools.timeline"] });
  await what();
  await p.evaluate(() => new Promise((r) => setTimeout(r))); // the last task is over, so the trace holds it
  const { traceEvents: es } = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: { name: string; pid: number; tid: number; tdur?: number; args: { name?: string } }[] };
  const tasks = (thread: string) => {
    const on = new Set(es.filter((e) => e.name === "thread_name" && e.args.name === thread).map((e) => `${e.pid}:${e.tid}`));
    return es.filter((e) => e.name === "RunTask" && on.has(`${e.pid}:${e.tid}`)).map((e) => (e.tdur ?? 0) / 1000); // tdur is left out only where it is nothing
  };
  const held = [...new Set(es.filter((e) => e.name === "thread_name").map((e) => e.args.name!))].map((n) => [n, tasks(n)] as const).filter(([, t]) => t.length)
    .map(([n, t]) => `${n} ${t.length} tasks, ${t.reduce((a, x) => a + x, 0).toFixed(1)} ms`).join("; ");
  return { screen: tasks("CrRendererMain"), worker: tasks("DedicatedWorker thread"), held };
}
