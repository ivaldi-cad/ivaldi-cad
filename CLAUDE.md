# Ivaldi CAD: notes for Claude

Ivaldi CAD, by Ergane Group (Dave, 9 Dec 2026), is light, browser-based, parametric furniture CAD built first for Gerarden Fabrication (code name `gerarden-cad`; it was Gerarden CAD until 8 Dec 2026). It replaces Fusion for furniture and is the foundation the bed configurator website, later furniture sites and the Shop System build on. **What to work on is the tree in `PLAN.md`, and nowhere else** (Dave, 24 Dec 2026): goal, stage, milestone, step, job. `docs/roadmap.html` is the same tree to open and close, made by `node tools/roadmap.mjs`. The pull request that finishes a step sets its state there and runs that script. Work you find missing goes in as a new step, with why and which step it was found in. No other file sets the order of work, and nobody works from `docs/history/`. **The current screen is on hold and will be replaced: add nothing to it** beyond the smallest change a step in `PLAN.md` needs. `HANDOFF.md` is the brief and the rules, `docs/END-RESULT.md` what the finished program does, `docs/fusion-parity.md` the tool checklist. Make customer-sheet and per-job calls yourself in DECISIONS rather than asking Dave. **Where the product is going** (go to market in four stages, web, desktop and headless versions, an AI connector for any AI now and our own model later, the proposed additions) is the six-page roadmap `docs/roadmap.html`, printed as `docs/Ivaldi CAD Roadmap.pdf` (8 Dec 2026, Dave's direction; rebuild with `node tools/roadmap-pdf.mjs`). Keep it current when a phase or decision changes it.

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

- One step per run, the first ready one in your lane (`node tools/roadmap.mjs --ready`). No extras, no "while I am here".
- Before writing: does it need to exist, is it already in this codebase, does the standard library or an installed package do it? Take the first yes.
- The shortest change that fully does the item, with every caller, test and fixture it touches. No options, wrappers or "for later" code nobody asked for.
- New logic leaves one test. A known shortcut gets a comment: `shortcut: <the limit>, <when to upgrade>`.
- Never cut: checks at a trust boundary, error handling that prevents data loss, security, anything Dave asked for.
- Superpowers' parallel helpers stay at two, each on its own test files (below).

## Heavy tests run on GitHub (23 Dec 2026, Dave)

Ivaldi is built on Dave's shared Linux server, not on his old laptop. One browser drawing the 3D view takes half of it.

- The whole suite runs once: in the merge line, on the exact commit that lands (step GP3c). A draft pull request runs the types and the light tests, those that hold a stopwatch one at a time after the others (step GP3h). A ready one runs those and the heavy tests that import a changed file directly, name it, open the screen of a changed style sheet, or take it in through a package's index, the quickest first within 10 minutes, one job; the run's page names what it left to the line. A change to the test runner, a workflow, the lockfile or anything it cannot place runs everything, and so does the label `full`: put it on a risky change. The green of the part stays on the page until that full run ends. Never run `npm test` on the server.
- On the server, run only the test files for the code you changed. Put `heavy` in front of anything that opens a browser or builds the app: `heavy node --test <file>`. It runs one heavy job at a time and stops a job after 20 minutes: do not work around it.
- A reviewer reads the change and GitHub's result for that same commit, and opens a browser here only to settle one named doubt.
- No more than two helpers at a time, each on its own test files. The Superpowers plugin's parallel-agent and subagent skills follow this too.
- Close any Blender, watcher or loop you started once it has done its job.

## Every new tool, both ways (24 Dec 2026, Dave)

Build a new tool in the engine first, then on screen and by command and AI connector in the same step. It is not done until a test makes the same part both ways and gets the same weight and cut list. The way of working follows Fusion (sketch on a face, size it, extrude, edit from the timeline); the look, icons and names are ours.

## Going fast (14 Dec 2026)

Brief before a lane, stall rule (15 minutes or two red runs: stop and re-plan), run your own tests before every push, a PR packet. `docs/HOW-WE-WORK.md` rules 9 to 14.

## How to talk to Dave

**Since 13 Dec 2026 (Dave: "harder, faster, stronger, and without my input"; "keep following the roadmap") do not wait on him:** take the recommended option yourself, log it in DECISIONS as Claude's call, keep going. Stop only for what the rules above reserve to him. Plain words; he is not a programmer. Lead with the result. Visual over prose. Decisions as multiple choice, recommendation first. Questions batched, one message per phase. Post progress to Fleet (project id `gerarden-cad`) with an honest ETA.

## Before you end a session

Tests green with zero skips, the step's own file in `docs/steps/` marked if it landed, commit with the **why**, and tell Dave what came out, what could not be checked and what decision is his.
