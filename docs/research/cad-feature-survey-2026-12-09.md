# What other CAD programs offer, and what Ivaldi CAD adds next (9 Dec 2026)

Dave, 9 Dec: "check what other CAD programs are doing ... we like speed, and we like our UI to look cool."
A research pass over public help pages (sources at the end). Effort: S days, M one to two weeks, L weeks.

The big CAD programs (Fusion, SolidWorks, Onshape, Shapr3D) lead on viewing and design workflow; the
cabinet programs (Mozaik, Cabinet Vision, Microvellum, Polyboard, OpenCutList) lead on shop output.
Ivaldi already has orbit, section, explode, show-only, measure, undo, cut list, DXF, STEP and PDFs.

| # | Feature | Who has it | Why it matters here | Effort | Tonight |
|---|---|---|---|---|---|
| 1 | Cut list row and 3D part linked both ways | Fusion browser, SketchUp Outliner, OpenCutList, Mozaik | "Which piece is this?" at QC and at the bench | S | Yes |
| 2 | View cube and standard views | Fusion, SolidWorks, Onshape, Shapr3D, SketchUp | The first thing a Fusion user reaches for | S | Views exist; keys added |
| 3 | Ghost (X-ray) the rest instead of hiding | SketchUp X-ray, Fusion, Onshape | The steel frame inside the wood, a drawer inside the case | S | Yes |
| 4 | Hover info (name, stock, size) | Fusion, Onshape, Shapr3D | Answers with no clicks | S | Yes |
| 5 | Visual version compare (overlay in two colours) | Onshape Compare | Revisions safe to show; `ivaldi compare` already does the work | M | Later |
| 6 | Size variants table | SolidWorks design tables, Onshape configurations, Mozaik | One piece, many sizes; feeds the bed configurator | M | Later |
| 7 | Command search and keyboard shortcuts, a "?" sheet | SketchUp, Onshape, Shapr3D, Plasticity | Feels fast | S | Shortcuts yes |
| 8 | Saved views | SketchUp Scenes, Shapr3D, Fusion | The same approval angles every time | S | Later |
| 9 | Draggable section plane | Shapr3D, SketchUp, Fusion | Joinery and clearances live | M | Later |
| 10 | Animated explode, play and reverse | Fusion Animation, SolidWorks | Assembly and customer wow | M | Yes (Gorilla Tables way) |
| 11 | Explode as a video | Fusion Publish Video | Website and sales | M | Later |
| 12 | Clash highlight | SolidWorks Interference Detection | Collisions before cutting (our checks find them; showing them is the step) | M | Later |
| 13 | Overall dimensions on the model | SketchUp, Polyboard, 2020 Design | Size at a glance | S | Yes |
| 14 | Undo history list | Fusion timeline, Onshape | Jump back safely | S | Later |
| 15 | Template catalogue with pictures | 2020 Design, Mozaik, Cabinet Vision | Faster start; the configurator's front door | S | Names yes, pictures later |
| 16 | Live cost (internal, server only) | Polyboard, Cabinet Vision, OpenCutList | Quoting speed; must stay server-side | M | No (house rule) |
| 17 | Part labels with QR codes | Mozaik, Microvellum, OpenCutList | Parts stay named from saw to finish | M | Later |
| 18 | Sheet nesting for wood | OpenCutList, Mozaik, Polyboard | Plywood yield | L | Later |
| 19 | Dark mode | Shapr3D, Fusion, Onshape | Long sessions | S | Yes (Dave: toggle) |
| 20 | Read-only share link | Onshape, Fusion viewers | Customer approval in 3D; needs hosting (Dave's yes) | M | No |

Notes: facts on Plasticity, CabinetSense and KD Max were thin and count for nothing above. Whether
OpenCutList's nesting shipped in version 7 is not confirmed.

Sources: help.autodesk.com (Fusion visibility, isolate, animation, sharing); help.solidworks.com
(explode animation wizard, design tables); cad.onshape.com/help (configurations, compare, measure,
shortcuts); help.sketchup.com (section, search); OpenCutList on opencollective.com and
forums.sketchup.com; mozaiksoftware.com, cyncly.com; hexagon.com (Cabinet Vision); microvellum.com;
wooddesigner.org (Polyboard); 2020spaces.com; shapr3d.com and support.shapr3d.com;
doc.plasticity.xyz; graitec.com (Woodwork for Inventor).
