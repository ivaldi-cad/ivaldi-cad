# Open source for the Final stage

Read 24 Dec 2026, each from the licence file in the project itself, not from memory. Lasers, routers and machine control have their own page: `docs/research/make-2026-12-24.md`.

- **Inside** means the licence lets us put it in a program we sell closed, with its notice.
- **Separate library** means LGPL: it ships as its own file, a person may swap it, and it is marked as not ours.
- **Beside us** means a separate program the person installs. We hand it a file.
- **Never** means GPL or AGPL: inside Ivaldi it would make Ivaldi open source too.

This says what we may use. It adds nothing: each one needs Dave's yes when its step starts (decision I), and its own parts are read again then. This is not legal advice.

| For | Project | Licence | In a product we sell | What it does |
| --- | --- | --- | --- | --- |
| Simulation | [MFEM](https://github.com/mfem/mfem) | BSD-3-Clause | Inside | Solves the study |
| Simulation | [Netgen](https://github.com/NGSolve/netgen) | LGPL-2.1 | Inside, as a separate library | Cuts a part into small pieces |
| Simulation | [fTetWild](https://github.com/wildmeshing/fTetWild) | MPL-2.0 | Inside; changes to its own files stay open | The same, for rough shapes |
| Simulation | [CalculiX](https://github.com/Dhondtguido/CalculiX) | GPL-2.0 | Never. Our own tests may compare with it | Solver |
| Simulation | [Elmer](https://github.com/ElmerCSC/elmerfem) | GPL-2.0 (some parts LGPL) | Never | Solver |
| Simulation | [Gmsh](https://gitlab.onelab.info/gmsh/gmsh) | GPL-2.0 or later | Never | Cuts a part into small pieces |
| Generative | [pyMOTO](https://github.com/aatmdelissen/pyMOTO) | MIT | Inside | Ideas for shape finding |
| Generative | [TopOpt.jl](https://github.com/JuliaTopOpt/TopOpt.jl) | MIT | Inside | Ideas for shape finding |
| Generative | [SU2](https://github.com/su2code/SU2) | LGPL-2.1 | Inside, as a separate library | Fluid flow |
| Generative, plastic | [OpenFOAM](https://github.com/OpenFOAM/OpenFOAM-dev) | GPL-3.0 | Never | Fluid flow and filling |
| Render | [Cycles](https://github.com/blender/cycles) | Apache-2.0 | Inside | The photo renderer in Blender |
| Render | [MaterialX](https://github.com/AcademySoftwareFoundation/MaterialX) | Apache-2.0 | Inside | Describes a finish |
| Animation | [FFmpeg](https://github.com/FFmpeg/FFmpeg) | LGPL-2.1 or later; GPL if its GPL parts are switched on | Inside, as a separate library, GPL parts off | Writes video |
| Free forms | [OpenSubdiv](https://github.com/PixarAnimationStudios/OpenSubdiv) | TOST 1.0 (Apache 2.0 with other trademark words) | Inside | Smooths a sculpted shape |
| Mesh | [Manifold](https://github.com/elalish/manifold) | Apache-2.0 | Inside | Clean cuts and joins |
| Mesh | [lib3mf](https://github.com/3MFConsortium/lib3mf) | BSD-2-Clause | Inside | 3D print files |
| Mesh | [Geogram](https://github.com/BrunoLevy/geogram) | BSD-3-Clause | Inside | Repair and reshape |
| Mesh | [QuadriFlow](https://github.com/hjwdzh/QuadriFlow) | BSD style | Inside | Reshape into squares |
| Mesh | [OpenVDB](https://github.com/AcademySoftwareFoundation/openvdb) | Apache-2.0 | Inside | Lattices |
| Mesh | [MeshLab](https://github.com/cnr-isti-vclab/meshlab) | GPL-3.0 | Never | Repair |
| Mesh | [CGAL](https://github.com/CGAL/cgal) | GPL or LGPL, file by file | Avoid | Geometry |
| Mesh | [libigl](https://github.com/libigl/libigl) | MPL-2.0, with GPL parts | Avoid the GPL parts | Geometry |
| 3D printing | [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer) | AGPL-3.0 | Beside us only | Slicer |
| 3D printing | [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) | AGPL-3.0 | Beside us only | Slicer |
| 3D printing | [CuraEngine](https://github.com/Ultimaker/CuraEngine) | AGPL-3.0 | Beside us only | Slicer |
| 3D printing, milling | [Kiri:Moto](https://github.com/GridSpace/grid-apps) | MIT | Inside (not its sketcher, see the Make page) | Slicer and toolpaths |
| Milling | [OpenCAMLib](https://github.com/aewallin/opencamlib) | LGPL-2.1 | Inside, as a separate library | Curved milling |
| Turning | [LibLathe](https://github.com/dubstar-04/LibLathe) | GPL-2.0 | Never | Lathe paths |
| Metal printing | [PySLM](https://github.com/drlukeparry/pyslm) | LGPL-2.1 | Inside, as a separate library | Laser paths for metal |
| Inspection | [small_gicp](https://github.com/koide3/small_gicp) | MIT | Inside | Lines a measured part up with its model |
| Inspection | [QIF](https://github.com/QualityInformationFramework/qif-community) | BSL-1.0 | Inside | Open format for results |
| Scripts | [QuickJS](https://github.com/bellard/quickjs) | MIT | Inside | Runs a script shut in a box |
| Drawings | [LibreDWG](https://github.com/LibreDWG/libredwg) | GPL-3.0 | Never | DWG files |

## Gaps

- No free engine we may ship was found for turning, for four and five axis milling, or for filling a plastic mould. Those are our own work, or a yes or no from Dave when we get there.
- The licence of a project says nothing about patents. Video (H.264) and some metal printing methods need a check before we sell.

## Cloud

Everything in the Final can run on the person's own computer. Three jobs would gain from a server: many generative shapes at once, drop tests, and metal warping. Autodesk's help says Fusion's studies run in its cloud, and that all but simple static stress cost tokens or a paid extension: https://help.autodesk.com/view/NINVFUS/ENU/?guid=GUID-97268379-A0C4-4426-8929-2FB3F3FB439C
