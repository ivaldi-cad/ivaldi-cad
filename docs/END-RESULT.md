# Ivaldi CAD: the end result

Agreed with Dave, 12 Dec 2026 (DECISIONS 2026-12-12, "The end result"). This is the target every build step works toward.
It says what the finished program does. It does not set the order of work: `PLAN.md` does. Where it differs from older documents, this wins; HANDOFF.md still holds the rules that are not up for negotiation.

## In one line

A full-featured CAD program that runs everywhere (Windows, Linux, browser, tablet, phone, headless and as a web service), built first for Gerarden to replace Fusion, then sold to other shops. The full program is the desktop app; the browser runs a lite version (Dave, 13 Dec 2026).
It keeps what makes Ivaldi different from other CAD: house templates for fast pieces, house rules that check every design,
and shop files (drawings, cut lists, laser files) that come straight from the model.

Dave, 13 Dec 2026: "This is going to be the next generation of CAD and tools like it. We want to also be extremely innovative. Find the pain points and fix them. Feel intuitive." The pain points and Ivaldi's answers are `docs/pain-points.md` (WORKLIST A15).

## What Dave decided

| Question | Answer |
| --- | --- |
| How deep does the modelling go? | **Everything Fusion does, in every work area, extensions included, at one price** (Dave, 24 Dec 2026: "I want this all included"). Every job, not every button: `docs/fusion-parity.md` lists each one and the step that brings it. |
| What happens to the house templates? | **Kept beside free modelling.** A template piece can be opened up and edited by hand; the house rules still check everything. |
| Who is it for? | **Gerarden first, then sold** to other shops (the roadmap's later stages). |
| In what order? | **Shop parts first, then grow:** draw a plate, then a tube or angle, then grow the same sketcher into full solids, sheet metal and surfaces. Every step ships something usable. |
| Where does it run? | **Everywhere:** Windows, Linux, headless, browser, tablet, phone, and as a web service. One engine under all of them. The browser version is a **lite** version (Dave, 13 Dec 2026: "The version that runs in the browser can be a lite version of the app"); the full program is the desktop app. |
| Does it need other programs? | **No. It stands alone when complete** (Dave, 13 Dec 2026: "this should be a stand alone product when complete"). Nothing else to install: Blender, which makes the photo renders today, is replaced before release by Cycles, Blender's own renderer, built into Ivaldi (Apache 2.0, so it can be ours): the same render quality, no Blender (Dave, 13 Dec 2026: "Blender does have great rendering"). |
| Do we use open-source code? | **Yes, whatever makes the build easy and fast** (Dave, 13 Dec 2026: "we should be taking whatever is open source to make our build easy and fast"), built inside Ivaldi, where the licence lets a product we sell keep its own code closed: MIT, BSD, Apache and ISC freely; LGPL as a separate library inside it (as OCCT is today); GPL and AGPL never, because they would make Ivaldi itself open source. Woodgrid's code stays out (not open source). And speed wins: "if anything slows us down, then rebuild it faster" (Dave, 13 Dec 2026). **It all ends up ours** (Dave, 13 Dec 2026: "This all should be ours when we are done"): permissive code we take in is kept as our own copy, ours to change and sell; an LGPL piece is used only where nothing else will do and is marked as not ours yet, to be replaced; OCCT, the solid modeller, is the big one (our own would be years of work, so it is weighed once the program works end to end). |
| What does it look like? | **Open again** (Dave, 24 Dec 2026). Look A, Workshop, laid out as A, Ribbon, is replaced. Three new screens are drawn and he picks one (PLAN.md S1 to S5). The brand stays: mark, colours, type. |

## Where it runs

One engine builds every piece the same way everywhere; only the screen changes.

| Where | What it is for |
| --- | --- |
| **Windows** and **Linux** desktop | The full program, every tool, fast, works offline in the shop (Dave, 13 Dec 2026: "we still need a full feature desktop version"). Make, the machine side (toolpaths for lasers and routers), comes here in the final version. |
| **Browser (lite)** | Nothing to install, opens fast. Everything the shop does day to day: templates, sketching plates and members, named sizes, every house check, cut lists, drawings, laser files, sheet metal bends and flat patterns. Work that needs the solid modeller (exact STEP, fillets, shells, lofts, sweeps, free-form surfaces) is done by the server when one is reachable, and otherwise waits for the desktop app. The solid modeller itself never loads in the browser (DECISIONS 13 Dec 2026, "The browser version is lite"). |
| **Tablet** | The shop view (look C's big buttons and fractions): read the model, cut list and drawings at the bench, measure, mark a part done; light edits. |
| **Phone** | Look, measure, approve: open a job, turn it, read sizes and the cut list, see renders, say yes to a version. |
| **Headless** | Dave, 13 Dec 2026: "Headless is going to help a lot". No screen: the `ivaldi` command, the AI connector (Claude, ChatGPT and Codex, Antigravity), and the engine behind our websites (configure on the page, the server builds the files). |
| **Web service** | Ivaldi hosted for our team and later for other shops: sign-in, each company's own jobs, the shop files made on the server. Costs and exact shop files stay on the server. Needs the security review's fixes 1, 2 and 6 and Dave's yes on a host. |

## The screen (new, not chosen yet)

The old screen section (look A, the ribbon) was replaced by Dave on 24 Dec 2026 and is in `docs/history/`. Whichever new screen he picks:

- The 3D view is the main thing. Tools appear when they are needed.
- It follows Fusion's workflow and layout as closely as is useful: sketch on a face, size it, extrude, edit from the timeline. The look, icons and names are ours.
- No form is filled in to place a part. Typed sizes and typed X, Y, Z stay as the exact way.
- Every tool, check and list in this page is reachable, by mouse and by keyboard. Light and dark.

## What it does

**Draw (sketches).** On Front, Top, Side or any flat face of a part: line, rectangle, circle, arc, slot, spline, offset,
trim, project an edge. Typed sizes in inches with fractions to 1/16. Locks: horizontal, vertical, equal, parallel,
perpendicular, tangent, centred, fixed distance. A sketch shows when it is fully sized.

**Solids.** Extrude, revolve, sweep, loft, hole (with the shop's standard sizes), fillet, chamfer, shell, combine and cut,
pattern (row, circle, along a path), mirror. Every feature edits later from the timeline and rebuilds everything after it.

**Shop parts.** A closed outline made a plate of a stock (11 ga, 16 ga, 3/4 walnut) goes to the laser DXF or the wood
list. A line made a member of a profile (2x2, 2x1, 1x1 tube, 1x1x1/8 angle) goes to the saw list with length and end cuts.
These are the first things built, because the shop can use them at once.

**Sheet metal.** A sheet part with flanges and bends, the shop's bend rules (radius, allowance), and a true flat pattern to the laser.

**Surfaces.** Free-form shapes for curved work, thickened into solids before they reach the shop.

**Templates.** The house pieces (beds, consoles, cabinets, tables, bars, wall panels) stay as today: pick, set the sizes,
done. "Open up" turns a template piece into editable features, and the house rules still check it.

**Checks.** Every design, drawn or templated, runs the house rules and the collision check on every change, and says so in plain words.

**Shop files.** Drawings with fractions to 1/16, cut lists, laser DXFs, STEP, GLB and renders come from the model, as today.
Nothing goes to the shop or a customer without a person saying so. Fusion stays the tool of record until Dave signs off.

**Files.** Open and save STEP, DXF and Ivaldi's own design files. Old jobs come in through the old-job importer.

## What stays the same

Inches, decimal inside and fractions to 1/16 on paper. Z up, X length, Y depth (0 at the front). Costs, rates and
margins never reach the app on a person's screen. No em dash anywhere. A fault gets a test before it gets a fix.
Skips are failures. Goldens are never re-blessed.

## The kinds of work, first to last

`PLAN.md` sets the order. This list only shows how the work was cut up on 12 Dec 2026.

1. **Draw a plate:** sketch a closed outline with holes and slots, give it a stock, out to the laser. (Built, in the screen that is now being replaced.)
2. **Draw a member:** a line and a profile, out to the saw list.
3. **The sketcher grows up:** sketch on a part's face, locks, typed sizes, the timeline of features.
4. **Solids:** extrude, revolve, fillet, chamfer, combine, then sweep, loft, shell, pattern, mirror.
5. **Sheet metal:** flanges, bends, flat patterns. Its first step (edge flanges, reliefs, the flat pattern) starts right after extrude, before the rest of step 4, because Gerarden is a laser and brake shop (Claude's call, 13 Dec 2026, DECISIONS).
6. **Surfaces.**
7. **Every screen:** the desktop app for Windows and Linux, the tablet shop view and the phone viewer, and the web service. Any of these can start earlier if the shop needs it sooner (the tablet shop view is a likely early one).
8. **Ready to sell:** accounts, help, import from other CAD, the roadmap's later stages.

Each step is shown to Dave before the next. Honest size: steps 1 and 2 are weeks; the whole list is a long build, a year
or more. The geometry engine for it is already in the project (OpenCascade, used today for STEP files).

## Decided since (Dave, 12 Dec 2026, "yes" to my picks)

- **Mac:** not yet; add it when we sell.
- **Make, the machine side (CAM):** part of the final version, no longer "one day" (Dave, 24 Dec 2026: "our final version needs to compete against these other tools, so we need to be able to program CAM"). Lasers first, then hobby routers, then industry; easy for a beginner, with every setting there for a pro. It starts after the beta (PLAN.md, milestone M). Until then the laser and the saw take files. It lives in the desktop app.
- **Render, animation, manage, simulation, mesh and 3D printing, inspection, generative design, plastic, multi axis, metal printing, scripts and add-ins:** all in the final version (Dave, 24 Dec 2026), after the beta, in the order in PLAN.md. This replaces "left out on purpose" for plastic, animation, simulation, generative design and CAM. No paid extensions. Electronics is not planned; Dave may overrule.
- **Stress checks:** the first step of Simulation (PLAN.md 9.9). Ivaldi shows how far a piece bends and how its stress compares with the material's published limit. It never says a design is safe.
- **Quoting:** done in the program (Dave, 12 Dec: "Quoting will be done in the program"). The house rule holds: costs, rates and margins are worked out on the server only, dated and sourced, and never reach a screen's code. The price a person may see comes back as a number from the server, and the quote gate's four checks (gfd-quote-gate) run before anything priced leaves.
- **How we sell it: ideas to workshop near launch, not decided** (Dave, 12 Dec: "we can workshop pricing models when we get closer to launch, but i just want you to understand the full scope. we need this for our use first though"). Pay once and own it, with two years of updates (Dave, 12 Dec: "pay an up front cost and own the software with 2 years of update model"). People are tired of CAD subscriptions; this is the answer to that.
- **For developers (same, to workshop near launch):** a usage or subscription plan for those who build on it: website integrations (a configurator like our bed site), headless work and the web service (Dave, 12 Dec: "some sort of usage or subscription plan for devs who want it for website intigrations and headless work"). People at a desk buy once; machines that call it pay as they use it.
- **Best of the CAD world:** take the best ideas from the open-source CAD programs (FreeCAD, Blender, SolveSpace and others) and the features people have long begged for, ideas only, never their code (Dave, 12 Dec). Changed 13 Dec (Dave: "we should be taking whatever is open source to make our build easy and fast"): their code too, where its licence allows (the open-source row at the top). The list is `docs/best-of-cad.md`.

## Shop rules load as a set (Dave, 12 Dec 2026)

The goal is a full CAD and sheet metal program, with the house features beside it. The shop's rules load as a set of pass or fail rules, each with its numbers, source and date. Gerarden Fabrication's set is the default and comes first; another shop, or a developer, can load their own set without changing the program. Sets for made-up test shops prove that later (WORKLIST section R).

## Still to decide (Dave)

1. **Outside software and accounts:** the desktop wrapper (makes it a Windows and Linux app), app-store accounts for tablet and phone, and a host for the web service each need your yes when we get there.
2. **Sheet metal rules:** the shop's bend radii and allowances, from Kyle, before sheet metal starts.
