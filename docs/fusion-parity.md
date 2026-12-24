# Every job Fusion does, and where Ivaldi does it

Dave, 24 Dec 2026: Fusion has "a design space, generative design, render, animation, simulation, manufacture ... I want to make sure that we're covering all of these bases in our end product. On top of that, the extensions that Fusion wants to charge you for ... I want this all included." One price, everything in it.

The tool names were read from the running program on 24 Dec 2026, 755 of them across eight work areas. Names only: Ivaldi's names, icons and look are our own. The goal is that a person can do every **job** Fusion can, not that we copy every button. Where one tool of ours does the work of several, the row says so.

**Where** is one of three things:

- **today**: a person can do it in Ivaldi now. Fusion may still have more options.
- **a step number**: the step in `PLAN.md` that brings it. The step's stage (Alpha, Beta, Final, For sale) is the job's stage.
- **not needed**, with the reason.

The counts on the roadmap page come from these tables. `tests/roadmap.test.mjs` fails if a row names a step that does not exist or was cut.

## Design: sketch

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Draw lines, rectangles, circles, arcs and slots | Line, 2-Point Rectangle, Center Rectangle, Center Diameter Circle, 3-Point Arc, Center Point Arc, Center to Center Slot | today |
| Draw them in the 3D view, on a plane or a face, catching corners and middles | Create Sketch, Finish Sketch | 2.9 |
| Lock and size a sketch so it cannot drift | Sketch Dimension, Coincident, Collinear, Concentric, MidPoint, Fix/UnFix, Parallel, Perpendicular, Horizontal/Vertical, Tangent, Equal, Symmetry | today |
| Let the program lock and size a sketch for you | AutoConstrain, AutoConstrain from datum, Quick Sketch Auto Constraint, Auto Arrange Dimension | 6.1 |
| Lock a curve's bend or a polygon by hand | Curvature, Polygon | 6.1 |
| Draw any other shape, and text. The other ways to start a rectangle, circle, arc or slot are one tool each with a choice, not a button each | Midpoint Line, 3-Point Rectangle, 2-Point Circle, 3-Point Circle, 2-Tangent Circle, 3-Tangent Circle, Tangent Arc, Circumscribed Polygon, Inscribed Polygon, Edge Polygon, Ellipse, Overall Slot, Center Point Slot, Three Point Arc Slot, Center Point Arc Slot, Fit Point Spline, Control Point Spline, Conic Curve, Point, Text | 6.1 |
| Round, scale and copy inside a sketch | Sketch Scale, Blend Curve, Equal Distance Chamfer, Distance and Angle Chamfer, Two Distance Chamfer, Fill Gaps | 6.1 |
| Trim, extend, break and offset inside a sketch | Trim, Extend, Break, Offset | 4.9 |
| Use the model's own edges in a sketch | Project, Intersect, Include 3D Geometry | 4.9 |
| Take the outline of a turned part into a sketch | Spun Profile | 6.1 |
| Draw on a curved face | Project To Surface, Intersection Curve, Isoparametric Curve | 7.1 |
| Trace a photo, or bring in artwork | Canvas, Background Canvas, Insert SVG | 6.1 |
| Start from a DXF | Insert DXF | 2.4 |

## Design: solids

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Push out or spin a sketch into a part that is counted, weighed and checked | Extrude, Revolve | 2.8 |
| Drill plain, counterbored and countersunk holes | Hole | today |
| Tap a hole and call out its thread | Hole, with a thread chosen | 4.10 |
| Join, cut or overlap two shapes | Combine | today |
| Repeat or mirror a feature or a part | Rectangular Pattern, Circular Pattern, Mirror | 2.3 |
| Repeat along a path or over a face | Pattern on Path, Geometric Pattern | 6.2 |
| Hollow, taper or scale any shape | Shell, Draft, Scale | 6.2 |
| Round or bevel an edge of any shape. On a box it works today | Fillet, Chamfer | 4.12 |
| Run a shape along a path, or blend between two | Sweep, Loft, Pipe, Coil | 6.2 |
| Add ribs, webs and raised letters | Rib, Web, Emboss | 6.2 |
| Push, move or swap a face | Press Pull, Edit Face, Offset Face, Replace Face | 6.2 |
| Split a part, or clean features off it | Split Face, Split Body, Silhouette Split, Remove Features, Remove Faces | 6.2 |
| Drop in a ready shape. One tool with a choice | Box, Cylinder, Sphere, Torus | 6.2 |
| Get the stock size of a part. The cut list says it by itself | Bounding Solid | 2.8c |
| Thread a hole or a rod | Thread, Manage Threads Library | 6.2 |
| Cut wood joints | Wood_Joints | 6.2 |
| Put a plane, axis or point anywhere. Three tools with a choice, in place of twenty | User Coordinate System (UCS), Offset Plane, Plane at Angle, Tangent Plane, Midplane, Perpendicular Plane, Plane Through Two Edges, Plane Through Three Points, Plane Along Path, Axis Through Cylinder/Cone/Torus, Axis Perpendicular To Face, Axis Through Two Planes, Axis Through Two Points, Axis Through Edge, Point At Vertex, Point Through Two Edges, Point Through Three Planes, Point At Center Of Circle/Sphere/Torus, Point At Edge And Plane, Point Along Path | 6.2 |
| Move, turn, line up, copy or delete a part by hand | Move/Copy, Align, Delete, Remove | 4.14 |
| Go back to any step, change it, and the rest follows. It rebuilds by itself, so nothing has to be told to | Compute All, Compute Unresolved, Enable Better Performance | today |
| Edit a shape with no history kept | Create Base Feature | 6.2 |
| Name a size and use it everywhere | Change Parameters, Insert parameters | today |
| Pick the material and get the right weight | Physical Material, Manage Materials, Center of Mass | 2.8b |
| Colour it, and put a sticker or logo on it | Appearance, Decal | 10.1 |
| Find any tool by typing its name | Modeling Tools | today |
| Ask an AI to build it | Automated Modeling | AI5 |
| Keep one piece in many sizes, in a table, with rules on what is allowed | Configure, Display Configuration Table, Create Configuration Rules | 11.4 |
| Get editable steps back from a shape that has none | Find Features, Generate Timeline | 13.3 |

## Design: surfaces and free forms

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Build, trim and stitch skins, then give them thickness | Patch, Ruled, Untrim, Stitch, Unstitch, Merge, Reverse Normal, Thicken, Boundary Fill | 7.1 |
| Sculpt a smooth shape by pushing and pulling it | Create Form, Quadball, Plane, Face, Edit Form, Edit By Curve, Insert Edge, Subdivide, Insert Point, Merge Edge, Bridge, Fill Hole, Erase And Fill, Weld Vertices, UnWeld Edges, Crease, UnCrease, Bevel Edge, Slide Edge, Smooth, Cylindrify, Pull, Flatten, Straighten, Match, Interpolate, Freeze, UnFreeze, Insert T-Spline | 7.3 |
| Keep a sculpted shape symmetrical, then turn it into a solid | Mirror - Internal, Circular - Internal, Mirror - Duplicate, Circular - Duplicate, Clear Symmetry, Isolate Symmetry, Display Mode, Repair Body, Make Uniform, Convert | 7.3 |
| See if a curve is smooth. One tool with a choice of view | Curvature Comb Analysis, Curvature Map Analysis, Environment Map Analysis, Isocurve Analysis, Zebra Analysis | 7.4 |
| See if a shape can be cut or moulded: taper, reach and tightest corner | Draft Analysis, Accessibility Analysis, Minimum Radius Analysis | 7.4 |

## Design: sheet metal

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Bend a flange and get the flat | Flange (Base, Edge), Create Flat Pattern | 3.1 |
| Use your own bend numbers | Sheet Metal Rules, Sheet Metal Rules Library | 3.2 |
| Hem, jog and fold, and join sheets with a bend | Hem, Flange (Contour), Lofted Flange, Fold, Jog, Join by Bend | 6.3 |
| Rip a corner, and round or bevel sheet metal | Rip, Sheet Metal Fillet, Sheet Metal Chamfer | 6.3 |
| Close the corners of a tray | Corner Closure | 4.11 |
| Unfold, work on the flat, and fold again | Unfold, Refold | 6.3 |
| Turn a solid into sheet metal | Convert to Sheet Metal | 6.3 |
| Lay parts out on a sheet | Arrange, Nest Preparation | 6.3 |

## Design: mesh and 3D printing

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Bring in a scan or an STL, repair and clean it | Insert Mesh, Tessellate, Create Base Mesh Feature, Repair, Generate Face Groups, Combine Face Groups, Create Face Group, Display Mesh Face Groups, Direct Edit, Remesh, Reduce, Smooth Boundary, Close Cracks | 13.1 |
| Cut, join and shape a mesh | Plane Cut, Mesh Align, Attract to Reference, Texture Extrude, Separate, Scale Mesh | 13.1 |
| Turn a mesh into a real part | Convert Mesh, Convert To Quad Mesh, Create Mesh Section Sketch, Fit Curves to Mesh Section | 13.3 |
| Send a part to a 3D printer | 3D Print | 13.2 |
| Fill a part with a lattice or give it a texture | Volumetric Model, Volumetric Lattice, Volumetric Texture, Solidity Offset, Solidity Along Path, Add Lattice, Convert Volumetric Model to Mesh | 13.4 |

## Design: plastic

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Make a plastic part that snaps, screws and closes | Boss, Snap Fit, Lip, Rest, Assign Plastic Rule, Manage Plastic Rules, Design Advice | 16.1 |

## Design: assemblies and bought parts

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Build a piece from parts and other designs | New Component, Add To Assembly, Insert Component, Insert Local, Derive, Insert Derive | 6.4 |
| Say how parts meet: hinge, slide, or fixed | Create Relationships, Align Constraint, Angle Constraint, Center Constraint, Tangent Constraint, Joint, As-Built Joint, Rigid Group, Joint Origin, Duplicate With Joints, Navigator, Component Connection Analysis, Edit Component Connection Analysis, Assembly Statistics | 6.4 |
| Open the doors and drawers and see what they hit | Drive Joints, Motion Link, Motion Study, Enable Contact Sets, Enable All Contact, Disable Contact, New Contact Set, Capture Position, Revert Position, Grapher | 6.4 |
| Use a supplier's part | Insert a manufacturer part | 2.4 |
| Pick bolts, nuts and inserts from a list, and check the bolt is long enough | Insert Fastener, Fastener Stack Analysis | 11.3 |
| Put in a part from a supplier's catalogue | Insert McMaster-Carr Component, Insert TraceParts Supplier Components, Find Similar Components | 11.5 |

## Files, view and scripts

These sit in Fusion's File, right click and view menus, so the toolbar list does not name them. Found by the Fusion Expert.

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Open, save, go back to an older version, and lose nothing in a crash | File menu, version history, recovery | today |
| Save out one part, one face or one sketch | Export, Save As DXF, Save As Mesh | 4.15 |
| Hide and show a part | Show/Hide | today |
| Save a view, group parts, show one alone, choose what a click picks | Named Views, Isolate, Group, Selection Filters | 5.10 |
| Run a script or an add-in | Scripts and Add-Ins | 19.1 |

## Design: inspect and manage

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Measure between two points | Measure | today |
| Measure an angle, a radius, a hole or face to face | Measure | 4.16 |
| Cut a section view through the piece | Section Analysis | today |
| Find parts that collide. Plates and members are checked today, modelled solids with this step | Interference | 2.8c |
| See that a solid is sound, with no open or bad surface | Validate | 2.8c |
| Colour the parts to tell them apart | Display Component Colors, Edit Component Colors | today |
| Give parts numbers, list what is bought and made, and see what changed between versions | Bill of Materials, Assign Item Number, Quick Release, History, Change Summary | 6.7 |
| Pass a change through the people who must agree | Release with Change Order, Change Orders, Dashboard, Details | 11.1 |
| Hand out tasks and see them on any screen | New Task, Related Tasks, Open on the Web | 11.2 |
| Put sizes, tolerances and notes on the 3D part itself | Hole and Thread, Leader Note, Dimension, Geometric Tolerance, General Note | 14.1 |
| Automate a repeated job without writing code | System Modeler, System Modeler Documentation | 19.3 |
| Score a design for its effect on the climate | Sustainability Insights | not needed: it rests on another company's numbers. We show weight, sheet used and waste |
| Work with a circuit board | Create Linked PCB, Derive PCB, Create Unlinked PCB | 19.4 |
| Model the space a fluid fills | Fluid Volume | 15.3 |

## Render

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Set the look, the lights and the scene | Physical Material, Appearance, Scene Settings, Light, Decal, Texture Map Controls, Move/Copy, Dielectric Priority Control | 10.1 |
| Take a quick picture of the 3D view | In-canvas Render, In-canvas Render Settings, Capture Image... | 10.1 |
| Make a finished photo | Render | 7.2 |
| Show the piece in a room with an AI picture | AI Visualization | 10.4 |

## Animation

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Take the piece apart on screen and put it back | Auto Explode: One Level, Auto Explode: All Levels | today |
| Lay out an exploded view your way, for a drawing | Manual Explode, Restore Home, Transform Components | 10.2 |
| Make a video that shows how it goes together | New Storyboard, Show/Hide, Appearance, View, Publish Video | 10.3 |

## Drawing

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Get the whole shop drawing set without drawing it | Base View, Projected View, Linear Dimension, Auto Dimension, Parts List, Export PDF, Text, Automation Preferences, Change Automation Settings | today |
| Add any other view to a drawing | Base View Placeholder, Projected View Placeholder, Auxiliary View, Simple Section View, Section View, Detail View, Break View, Breakout Section View, Crop View, Perspective View, Create Sketch, Rotate, Move, Copy, Delete, Offset, Trim, Extend | 6.8 |
| Add or change any size. One tool for straight, angle, radius and diameter; a choice for ordinate, baseline, chain, jogged and arc length | Dimension, Tidy Up, Ordinate Dimension, Aligned Dimension, Angular Dimension, Radius Dimension, Diameter Dimension, Jogged Radial Dimension, Arc Length Dimension, Curve Min Max Dimension, Baseline Dimension, Chain Dimension, Edge Extension | 6.8 |
| Tidy the sizes on a drawing: line up, match, flip, break | Arrange Dimensions, Match Dimension, Flip Arrows, Dimension Break | 6.8 |
| Mark the centre of holes and round parts | Center Line, Center Mark, Center Mark Pattern | 6.8 |
| Add bend, finish and tolerance marks, and every kind of note. One plain note and one size come in 4.13 | Note, Leader Note, Hole and Thread Note, Bend Note, Attribute, Surface Texture, Feature Control Frame, Datum Identifier, Taper and Slope, Edge Symbol, Insert Image, Image | 6.8 |
| Add a weld mark | Welding | 4.13 |
| Add tables, balloons and the list of revisions | Table, Table Placeholder, Custom Table, Balloon, Bend Table, Bend Identifier, Hole Table, Revision History, Revision Marker, Revision Cloud, Renumber, Align Balloons, Export CSV | 6.8 |
| Use your own title block, border, symbols and template | Manage Sketch Symbols, Insert Sketch Symbol, Create Sketch Symbol, Output Drawing Template, Line, 2-Point Rectangle, Center Radius Circle, Ellipse, 3-Point Arc, Leader, Label, Sketch Dimension, Horizontal/Vertical, Coincident, Tangent, Equal, Parallel, Perpendicular, Fix, Concentric, Collinear, Symmetric | 6.8 |
| Send a drawing sheet as DXF | Export Sheet as DXF | 6.8 |
| Draw a table of sizes for one piece | Configuration Table, Replace with Configured Aspect | 11.4 |
| Save a drawing as DWG | Export DWG | not needed: DXF opens in the same programs, and the free DWG code is GPL, which we cannot ship |
| Release a drawing and see its changes | Assign Item Number, Quick Release, Change Summary, Measure, History | 6.7 |
| Pass a drawing change through the people who must agree | Release with Change Order, Dashboard, Details, Change Orders, New Task, Related Tasks, Open on the Web | 11.1 |
| Refresh a drawing by hand | Refresh, Refresh Properties, Drawing Debug | not needed: ours are made from the model each time, so they cannot be old |
| Draw a circuit board's layers and drills | Layer Stack View, Copper View, Drills View, Layer Stack Table, Drills Table | 19.4 |

## Simulation

| Job | Fusion's tools | Where |
| --- | --- | --- |
| See whether a shelf or a bed holds the load you type | New Simulation Study, Copy Study, Update Simulation Study, Study Materials, Material Properties, Manage Physical Materials, Display Study Material Colors, Structural Constraints, Structural Loads, Linear Global Load, Toggle Gravity On, Toggle Gravity Off, Edit Gravity, Point Mass (Auto), Point Mass (Manual), Load Case Attributes, Safety Factor Thresholds, Settings, Pre-check, Data Check, Solve, Job Status, Solve Details, Midsurface Shell, Offset Shell, Shell from Surface | 9.9 |
| Read the answer: where it bends, how far, and where it is worst | Simulation Results, Guided Results, Results, Undeformed, Actual, Adjusted 0.5x, Adjusted, Adjusted 2x, Adjusted 5x, Mesh View, Wireframe View, Model View, DOF View, Groups View, Toggle Wireframe Visibility, Min/Max Probes, Point Probes, Surface Probes, Show All Probes, Hide All Probes, Delete All Probes, Cutting Planes, Reactions, Center of Mass, Legend Min/Max, Legend Options, 2D Chart, Transparent Surfaces Toggle, Report | 9.9 |
| Know the answer has settled. It refines by itself and says when it has not | Generate Mesh, Local Mesh Control, Adaptive Mesh Refinement, Show Meshing Issues, Hide Meshing Issues, Convergence Plot | 9.9 |
| Test a bolted, welded or touching joint | Global Contacts, Manage Contacts, Automatic Contacts, Manual Contacts, Bolt Connector, Rigid Body Connector, Spring Connector, Rigid Bodies, Prescribed Translation, Prescribed Rotation | 12.1 |
| Make a simpler copy to test | Simplify, New Simulation Model, New Generative Model, Connector Obstacle, Gap Fill, Replace with Primitives | 12.1 |
| Compare two versions side by side | Compare, Synchronize Camera, Synchronize Result Type, Synchronize Min/Max, Two Horizontal Views, Two Vertical Views, One Vertical and Two Horizontal Views, One Horizontal and Two Vertical Views, Four Views, One Horizontal and Three Vertical Views, One Vertical and Three Horizontal Views | 12.1 |
| See when it buckles, how it shakes and what heat does | Mass Participation Factors, Thermal Loads | 12.2 |
| See what a drop, a hit or a heavy bend does | Transient Loads, Initial Linear Velocity, Initial Angular Velocity, Angular Global Load, Element Deletion Criteria, Animate | 12.3 |
| Take away the metal a part does not need | Target Body, Preserve Region, Shape Optimization Criteria, Symmetry Plane, New Simulation Study From Generative Design | 15.1 |
| See how plastic fills a mould | Molding Process, Return to Moldflow | 16.2 |
| Hand the study to a bigger paid program | Send Study to Ansys® Mechanical™, Send Study to Ansys® Discovery™, Export Study to Ansys® Setup, Solver Data, Return to Previous Workspace | not needed: it needs that company's licence. Our STEP file opens there |

## Generative design

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Say what must stay, what must be clear and what it carries | New Generative Study, Copy Study, Study Settings, Edit Model, Preserve Geometry, Obstacle Geometry, Solid Obstacle Geometry, Starting Shape, Symmetry Plane, Obstacle Offset, Solid Obstacle Offset, Structural Constraints, Structural Loads, Angular Global Load, Linear Global Load, Load Case Attributes, Point Mass (Manual), Study Materials, Study Material, Manage Physical Materials, Preserve Geometry View, Obstacle Geometry View, Starting Shape View | 15.1 |
| Get several shapes, each one your machines can make | Objectives, Manufacturing, Pre-check, Previewer, Generate, Job Status, Generate Details | 15.2 |
| Compare them and turn the best into a part you can edit | Explore Generative Results, Thumbnail View, Properties View, Scatter Plot View, Table View, Model View, Transparent View, Stress View, Design Preview, Export CSV, Compare, Add to Favorites, Add Label, Design from Outcome, Mesh Design from Outcome | 15.2 |
| Shape the path a fluid or air takes | Fluid Preserve Geometry, Fluid Starting Shape, Pressure View, Flow Line View | 15.3 |

## Manufacture: set up, check and send

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Set up a job on a machine | New Setup, Create NC Program, New Folder, New Pattern, Manual NC, New Setup Group, Tool Orientation, Insert Manufacturing Data, Create Manufacturing Model | M1 |
| Change a cut by hand | Trim, Delete Passes, Leads and Links, Replace Tool, Move Entry Positions, Feedrate | M1 |
| See every cut, how long it takes and what is wrong, then write the machine file | Generate, Simulate, Post Process, Machining Time, Toolpaths, Stock, NC Code, Issues, Exit Simulation | M1 |
| Watch the whole machine cut in 3D and see any crash | Simulate with Machine, Machine, Holder, Shaft, Flute, Hide Tool, Section Analysis, Stock to Model, Simulate Faster (GPU), Automatic In-Process Stock Generation, Clear In-Process Stock Cache, Generate Setup based GPU IPS | M5 |
| Keep your tools, machines, materials and favourite settings | Form Mill, Turning Tool Holder, Tool Block, Milling Tool Holder, Tool Library, Stock Materials Library, Machine Library, Post Library, Template Library, Task Manager, Export Defaults, Import Defaults, Reset Defaults | M8 |
| Print the sheet the operator works from | Setup Sheet, Setup Sheet Configurations | M8 |
| Automate a repeated machine job without writing code | System Modeler, System Modeler Documentation | 19.3 |
| Let the program plan the cuts | Feature Recognition, Hole Recognition, Automated CAM | M11 |

## Manufacture: cut

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Cut profiles on a laser, plasma or water table | 2D Profile | M2 |
| Lay a whole job out on sheets and use the leftovers | Component Sources, Create Nest Study, Process Material Library, Material and Packaging Presets, Automatic Naming | M12 |
| Rout pockets, profiles, slots and letters | 2D Adaptive Roughing, 2D Offset Roughing (Pocket), Face, 2D Contour, Slot, Trace, Thread, Bore, Circular, Engrave, 2D Chamfer | M4 |
| Drill | Drill, Hole Manager, Hole Machining | M4 |
| Mill a curved shape. We offer rough, finish and clean up, and pick the pattern to suit the shape; a pro can choose it | 3D Adaptive Roughing, 3D Offset Roughing (Pocket), Model Area Clearance, Steep and Shallow, Flat, Wall, Rib, Parallel, Scallop, 3D Contour, Ramp, Pencil, Horizontal, Spiral, Radial, Morphed Spiral, Project, Blend, Morph, Corner, Flow (Old), Flow, 3D Chamfer, Deburr, Geodesic | M9 |
| Turn a part on a lathe | Turning Face, Turning Profile Roughing, Turning Profile Finishing, Turning Groove Roughing, Turning Groove Finishing, Turning Profile, Turning Adaptive Roughing, Turning Groove, Turning Single Groove, Turning Thread, Turning Chamfer, Turning Part, Turning Trace, Bar Pull, Tool Call | M10 |
| Tilt or turn the part and mill each side | 3+2 Roughing, Rotary Offset Roughing (Pocket), Rotary Parallel, Rotary Contour | 17.1 |
| Mill with five axes moving at once | Multi-Axis Roughing, Swarf, Advanced Swarf, Multi-Axis Contour, Multi-Axis Finishing | 17.2 |
| Pass a part between two spindles | Subspindle Grab, Subspindle Return | 17.3 |

## Manufacture: 3D print

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Place parts on the bed, add supports, slice and print in plastic | New Setup from G-Code, Move Components, Minimize Build Height, Automatic Orientation, Arrange, Sub-Nest Group, Place on Platform, Interference Analysis, Volume Support, Surround Volume by Polyline Support, Bar Support, Edge with Bar Support, Lattice Support, Manual Support, Convert Automatic Support, Delete Supports, Simulate Additive Toolpath, Print Statistics, Platform Statistics, Slice Analysis, 3MF Scene Export, Print Setting Library | 13.2 |
| Hold and build a part in metal | Solid Volume Support, Solid Bar Support, Down Oriented Point Bar Support, Polyline Support, Edge with Polyline Support, Cluster Contour with Polyline Support, Medial Axis with Polyline Support, Base Plate Support, Setter Support, Lateral Support, Create Machine Build File | 18.1 |
| See how metal will warp, and correct for it | Study, PreCheck, Solve, View Mesh, View Results, Toggle Element Edges, Toggle Min/Max Probes, Open Results Folder, Export Compensated, Export Compensated STL, Export Warped STL, Export Color 3MF | 18.2 |
| Build a part up with a moving head | Feature Construction | 18.3 |

## Manufacture: inspect

| Job | Fusion's tools | Where |
| --- | --- | --- |
| Find the part with a probe | Probe WCS | 14.2 |
| Fill in an inspection sheet by hand | Create Manual Inspection, Record Manual Inspection | 14.1 |
| Measure the part on the machine and get a report | Probe Geometry, Inspect Surface, Create Inspection Plan, Import Inspection Results, Live Connection, Inspection Report | 14.3 |
| Cut to where the part really sits | Part Alignment, Live Part Alignment, Edit Alignment, Post For Alignment, Show Part Alignment Information, Show Results, Post with Alignment, Exit Part Alignment, Post For Live Alignment, Exit Live Part Alignment | 14.3 |
| Use a measuring machine | CMM Inspection Setup, Align CAD to Part, Manual Inspect Surface, Scan Surface | 14.4 |

## Ours, with no match in Fusion

Not counted above.

- House templates: beds, consoles, cabinets, tables, bars and wall panels, opened up into steps you can change (2.7).
- A plate with a stock and a member with a profile, which go straight to the laser file and the saw list.
- House rules that check every design on every change, and each shop's own rule set (AI4).
- The whole shop set from the model: drawings, cut list, laser files.
- Score, fill and photo engraving on a laser (M2, M2b, M3), and running the machine from the same program (M6).
- Everything by command and by any AI, not only on screen.

## Electronics

Fusion has an electronics area too. Dave, 24 Dec 2026: "I'm gonna say in but aspirational." It is step 19.4: a goal kept in sight, with no date and no jobs yet. Its tools are not counted one by one here.

## What is not certain

- **Grapher** is in Fusion's Inspect list, but neither we nor the Fusion Expert found a page for it in Autodesk's help. In their Inventor program it plots motion, so it sits with moving parts. One minute in Fusion on a Windows PC settles it, and no step rests on it.
- What Fusion does with each tool comes from Autodesk's public help, not from using all 755. The Fusion Expert read this list once (24 Dec 2026) and its fixes are in.

## Sources

- The tool list: read from the running program, 24 Dec 2026.
- Study types, and which cost tokens: https://help.autodesk.com/view/NINVFUS/ENU/?guid=GUID-8CC26683-A6DD-4FDC-80BD-0DC40D7ACAF2 and https://help.autodesk.com/view/NINVFUS/ENU/?guid=GUID-97268379-A0C4-4426-8929-2FB3F3FB439C
- Inspect tools: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SLD-INSPECT-TOOLS
- System Modeler: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SYSM-OVERVIEW
- What the design extension adds: https://help.autodesk.com/view/NINVFUS/ENU/?guid=UI-EXT-MGR-DOC-F360PDE-FINDSIMILAR
- Sheet metal rules and flanges (read 12 Dec 2026): https://help.autodesk.com/view/NINVFUS/ENU/?guid=SM-RULES-REF and https://help.autodesk.com/view/NINVFUS/ENU/?guid=SM-FLANGES
