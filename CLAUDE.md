# Ivaldi CAD: notes for Claude

Ivaldi CAD, by Ergane Group (Dave, 9 Dec 2026), is light, browser-based, parametric furniture CAD built first for Gerarden Fabrication (code name `gerarden-cad`; it was Gerarden CAD until 8 Dec 2026). It replaces Fusion for furniture and is the foundation the bed configurator website, later furniture sites and the Shop System build on. **The full brief is `HANDOFF.md`. Read it before any work.** **The end result we build toward is `docs/END-RESULT.md`** (12 Dec 2026, Dave: a full-featured CAD program on Windows, Linux, browser, tablet, phone, headless and as a web service, templates kept; every Fusion design and sheet metal tool, checklist `docs/fusion-parity.md`). **The work queue is `docs/WORKLIST.md`** (12 Dec 2026, Dave: "I shoud not really have to prompt you to keep working"): with no task from Dave, take its first unblocked item. Since 12 Dec 2026 (Dave: "Focus on the CAD program") that means the CAD program first, section D on; make customer-sheet and per-job calls yourself in DECISIONS rather than asking him. Where things stand is in `STATUS.md`; the plan Dave approved is in `PLAN.md`. **Where the product is going** (go to market in four stages, web, desktop and headless versions, Claude connector now and our own model later, the proposed additions) is the six-page roadmap `docs/roadmap.html`, printed as `docs/Ivaldi CAD Roadmap.pdf` (8 Dec 2026, Dave's direction; rebuild with `node tools/roadmap-pdf.mjs`). Keep it current when a phase or decision changes it.

Dave Williams (COO) owns this. Codey Gerarden owns the company. Kyle Milligan runs operations and the laser. Brandon Jubert is lead fabricator.

## Rules that are not up for negotiation

- **Never contact a customer, supplier or anyone outside the company.** Drafts go to Dave.
- **No customer data in this repo, ever** (14 Dec 2026, Dave: "Customer data should have never been baked into this project"). This repo is public. Customer and supplier names, prices, rates, real jobs and goldens live in the private repo `SafetyDav3/gerarden-private-data` (`npm run private:pull`, see `tools/private-data.mjs`). In code and docs a customer is a neutral label (Client A, Client B...) from its name map. `tests/no-shop-data.test.mjs` fails on a name, a rate or a dollar amount.
- **Never use an em dash**, anywhere: code, comments, docs, commits, UI text, PDFs, DXFs, CSVs.
- **Inches.** Decimal inside, fractions to 1/16 on drawings and cut lists.
- **Z is up.** X length, Y depth (0 at the front), Z height, base at Z = 0.
- **Costs, rates and margins never reach a browser bundle.** Server-only, dated, sourced.
- **Secrets never go in the repo**, a commit, an issue or a chat.
- **No outside accounts, hosting, domains, paid APIs or software installs without Dave's yes.**
- **Nothing deploys until every golden passes and Dave signs off** (HANDOFF.md, D4 and section 8). Fusion stays the tool of record until then.
- **Never re-bless a golden** to make a test pass. Differences go in `goldens/KNOWN-DIFFERENCES.md` with Dave's dated OK.
- **Skips are failures.** Every test run ends with passed, failed and skipped counts; a release refuses on any skip.
- **A fault gets a test before it gets a fix.**
- **Read-only:** `gfd-design-agent` and `gorilla-tables`. Gorilla Tables code may be reused. **Woodgrid code may not, ever.**
- **Do not invent construction.** If the house docs do not decide something, ask Dave with a recommendation.

## The smallest complete change (14 Dec 2026, Dave: Ponytail and Superpowers both)

Superpowers sets the process: a written design, a plan, tests before code, a review. Ponytail sets the size. Where the Ponytail plugin is not loaded (a scheduled cloud run may not have it), these lines are it:

- One work list item per run, from the current stage in `STATUS.md`. No extras, no "while I am here".
- Before writing: does it need to exist, is it already in this codebase, does the standard library or an installed package do it? Take the first yes.
- The shortest change that fully does the item, with every caller, test and fixture it touches. No options, wrappers or "for later" code nobody asked for.
- New logic leaves one test. A known shortcut gets a comment: `shortcut: <the limit>, <when to upgrade>`.
- Never cut: checks at a trust boundary, error handling that prevents data loss, security, anything Dave asked for.
- Superpowers' parallel helpers stay at two, each on its own test files (below).

## Keep the laptop usable (9 Dec 2026, Dave)

This laptop has 16 GB of memory that cannot be upgraded, and Fusion often runs alongside. Three full test runs at once slowed it to a crawl.

- Helpers (subagents) and worktrees run only the test files for the code they changed (`node --test <files>`), never the full suite. The full suite (`npm test`) runs in the main folder, once, before a commit.
- No more than two helpers at a time.
- `npm test` runs one full run at a time on this computer and three test files at a time (`IVALDI_TEST_CONCURRENCY` changes that). A second run waits its turn: do not work around it.
- Close any Blender, watcher or loop you started once it has done its job.
- The Superpowers plugin (11 Dec 2026) follows these limits too: its parallel-agent and subagent skills run at most two helpers, each on its own test files only.

## Going fast (14 Dec 2026)

Brief before a lane, stall rule (15 minutes or two red runs: stop and re-plan), run your own tests before every push, a PR packet. `docs/HOW-WE-WORK.md` rules 9 to 14.

## How to talk to Dave

**Since 13 Dec 2026 (Dave: "harder, faster, stronger, and without my input"; "keep following the roadmap") do not wait on him:** take the recommended option yourself, log it in DECISIONS as Claude's call, keep going. Stop only for what the rules above reserve to him. Plain words; he is not a programmer. Lead with the result. Visual over prose. Decisions as multiple choice, recommendation first. Questions batched, one message per phase. Post progress to Fleet (project id `gerarden-cad`) with an honest ETA.

## Before you end a session

Tests green with zero skips, `STATUS.md` updated, commit with the **why**, and tell Dave what came out, what could not be checked and what decision is his.
