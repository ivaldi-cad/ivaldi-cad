# Ivaldi CAD renders (HANDOFF 4.5e, D3), for Blender 4.5 LTS only.
#
#   blender -b --factory-startup -P render.py -- <model.glb> <preset> <view> <out.png>
#           --scene <scene.json> [--samples N] [--device auto|gpu|cpu]
#
# The scene is built here by script; no .blend file is kept. The Node side
# (packages/render/src) writes the GLB (metres, Y up, as glTF wants; Blender's
# importer turns it back to Z up, which is the model's own frame) and a scene
# file with the camera (framed from a fixed model-space box, R79), the image
# size, the house looks from packages/geom (the one source of their colour,
# metalness and roughness), any render-time look swap, and the panel parts'
# plank layout.
#
# Presets (HANDOFF 4.5e):
#   approval  transparent background (R79), a soft studio of area lights (no
#             HDRI download), a shadow catcher so the piece stands on something.
#   lit       the same studio on a solid RGB 38/43/50 background with an
#             environment of about 600 lx (R77: "dark, but just not black").
#   staged    a clean room built here: Iron Ore walls, Tricorn Black ceiling, a
#             concrete floor, high-contrast light with warm accents, no props
#             (R27, R28, R29).
#
# Wood is procedural (no texture files): growth rings round a log axis set per
# board, the grain along each part's length (R48, R49), one placement per 5 in
# board on plank panels with the R49a offsets (log axis 35 to 55 cm behind the
# face, tilted 0.4 to 0.9 degrees, 14 to 28 cm to the side on most boards and 2
# to 5 cm on about one in four, the cathedral ones), varied ring widths, long
# colour streaks, pores and board-to-board tone. Colours are the house look's.
# Rings are soft and fade in and out along a board, as real figure does (Dave's
# render check, 8 Dec 2026: crisp, even rings looked drawn on). A part the model
# marks as having a live edge (its node's liveEdge) gets a sapwood-to-bark edge
# in the shader; its geometry is the model's. An optional mattress (off by
# default, never in Staged: R27 to R29) is a plain soft white block.
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector


def say(*a):
    print("IVALDI", *a, flush=True)


def fail(msg):
    print("IVALDI FAILED " + msg, flush=True)
    sys.exit(1)


PRESETS = ("approval", "lit", "staged")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) < 4:
    fail("usage: render.py -- <model.glb> <preset> <view> <out.png> --scene <scene.json> [--samples N] [--device auto|gpu|cpu]")
GLB, PRESET, VIEW, OUT = argv[:4]
opts = {"samples": "128", "device": "auto"}
rest = argv[4:]
for i in range(0, len(rest) - 1, 2):
    if not rest[i].startswith("--"):
        fail("unexpected argument " + rest[i])
    opts[rest[i][2:]] = rest[i + 1]
if "scene" not in opts:
    fail("--scene <scene.json> is required")
if PRESET not in PRESETS:
    fail('no preset "%s"; there is: %s' % (PRESET, ", ".join(PRESETS)))
if bpy.app.version[:2] != (4, 5):
    fail("this script is for Blender 4.5, this is " + bpy.app.version_string)
with open(opts["scene"], encoding="utf8") as f:
    S = json.load(f)
SAMPLES = int(opts["samples"])
DEVICE = opts["device"]
INCH = 0.0254


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return [srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)]


def bytes_rgb(c):
    return [srgb_to_linear(v / 255) for v in c]


def scale_rgb(c, s):
    return [min(1.0, max(0.0, v * k)) for v, k in zip(c, s if isinstance(s, (list, tuple)) else (s, s, s))]


# --- Empty scene, then the model --------------------------------------------
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=GLB)
parts = [o for o in scene.objects if o.type == "MESH"]
if not parts:
    fail("the GLB holds no meshes: " + GLB)
say("PARTS", len(parts))

# --- Node helpers --------------------------------------------------------------
LOOKS = S["looks"]
SWAP = S.get("swap") or {}
PANELS = S.get("panels") or {}
for a, b in SWAP.items():
    for k in (a, b):
        if k not in LOOKS:
            fail('the look swap names "%s", which is not a house look' % k)


class Nodes:
    """Builds a node tree from plain Python values and sockets."""

    def __init__(self, nt):
        self.nt = nt

    def new(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def feed(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=None, c=None):
        n = self.new("ShaderNodeMath", operation=op)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                self.feed(n.inputs[i], v)
        return n.outputs[0]

    def add(self, a, b): return self.math("ADD", a, b)
    def sub(self, a, b): return self.math("SUBTRACT", a, b)
    def mul(self, a, b): return self.math("MULTIPLY", a, b)
    def mad(self, a, b, c): return self.math("MULTIPLY_ADD", a, b, c)

    def smooth(self, x, lo, hi, out_lo=0.0, out_hi=1.0):
        n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        for i, v in enumerate((x, lo, hi, out_lo, out_hi)):
            self.feed(n.inputs[i], v)
        return n.outputs[0]

    def lerp(self, x, lo, hi, out_lo, out_hi):
        n = self.new("ShaderNodeMapRange", interpolation_type="LINEAR", clamp=True)
        for i, v in enumerate((x, lo, hi, out_lo, out_hi)):
            self.feed(n.inputs[i], v)
        return n.outputs[0]

    def sep(self, v):
        n = self.new("ShaderNodeSeparateXYZ")
        self.feed(n.inputs[0], v)
        return n.outputs[0], n.outputs[1], n.outputs[2]

    def comb(self, x, y, z):
        n = self.new("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            self.feed(n.inputs[i], v)
        return n.outputs[0]

    def vadd(self, v, s):
        n = self.new("ShaderNodeVectorMath", operation="ADD")
        self.feed(n.inputs[0], v)
        self.feed(n.inputs[1], s)
        return n.outputs[0]

    def vscale(self, v, s):
        n = self.new("ShaderNodeVectorMath", operation="MULTIPLY")
        self.feed(n.inputs[0], v)
        self.feed(n.inputs[1], s)
        return n.outputs[0]

    def noise3(self, v, scale=1.0, detail=2.0, rough=0.5):
        n = self.new("ShaderNodeTexNoise", noise_dimensions="3D")
        self.feed(n.inputs["Vector"], v)
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        return n.outputs["Fac"]

    def noise1(self, w, scale=1.0, detail=2.0):
        n = self.new("ShaderNodeTexNoise", noise_dimensions="1D")
        self.feed(n.inputs["W"], w)
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        return n.outputs["Fac"]

    def white(self, w):
        n = self.new("ShaderNodeTexWhiteNoise", noise_dimensions="1D")
        self.feed(n.inputs["W"], w)
        return self.sep(n.outputs["Color"])

    def ramp(self, fac, stops):
        n = self.new("ShaderNodeValToRGB")
        el = n.color_ramp.elements
        el[0].position, el[0].color = stops[0][0], (*stops[0][1], 1)
        el[1].position, el[1].color = stops[-1][0], (*stops[-1][1], 1)
        for pos, col in stops[1:-1]:
            e = el.new(pos)
            e.color = (*col, 1)
        self.feed(n.inputs["Fac"], fac)
        return n.outputs["Color"]

    def mix(self, fac, a, b, blend="MIX"):
        n = self.new("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        self.feed(n.inputs[0], fac)
        self.feed(n.inputs[6], a if isinstance(a, bpy.types.NodeSocket) else (*a, 1))
        self.feed(n.inputs[7], b if isinstance(b, bpy.types.NodeSocket) else (*b, 1))
        return n.outputs[2]


def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, bsdf


def edge_bevel(nt, bsdf, radius):
    # Real tube and sheet have rounded edges; a render-time bevel catches the
    # light along them the way the steel does, without changing the geometry.
    bev = nt.nodes.new("ShaderNodeBevel")
    bev.samples = 4
    bev.inputs["Radius"].default_value = radius
    nt.links.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    return bev


# --- Metal: powder coat and raw steel ---------------------------------------
def metal_material(key):
    L = LOOKS[key]
    m, nt, bsdf = principled("look " + key)
    base = hex_rgb(L["color"])
    bsdf.inputs["Base Color"].default_value = (*base, 1)
    bsdf.inputs["Metallic"].default_value = L["metalness"]
    bsdf.inputs["Roughness"].default_value = L["roughness"]
    # Powder coat is a cured film over the steel: a thin satin clear coat on
    # top gives the soft sheen of the real finish rather than bare metal.
    bsdf.inputs["Coat Weight"].default_value = 0.06
    bsdf.inputs["Coat Roughness"].default_value = max(0.3, L["roughness"])
    bev = edge_bevel(nt, bsdf, 0.0025)
    # The fine orange peel of a sprayed and cured powder: a faint bump, a few
    # mm across, so a flat face breaks up the light like the real coat does.
    G = Nodes(nt)
    tc = G.new("ShaderNodeTexCoord")
    peel = G.noise3(tc.outputs["Object"], 400.0, 2.0)
    bump = G.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.05
    bump.inputs["Distance"].default_value = 0.0002
    G.feed(bump.inputs["Height"], peel)
    nt.links.new(bump.outputs["Normal"], bev.inputs["Normal"])
    return m


# --- Part frames: which way the grain runs -----------------------------------
def surface_frame(obj):
    """Long, middle and short axes of a part's surface (object space), and its centre.

    From the exact second moments of its triangles, area weighted, so a live
    edge with many small facets or a mitred plank still gives its length, not
    the direction its vertices crowd in."""
    me = obj.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3, np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get("vertices", tri)
    t = co[tri.reshape(-1, 3)]
    a, b, c = t[:, 0], t[:, 1], t[:, 2]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    total = area.sum()
    if total <= 0:
        return Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)), Vector(co.mean(0))
    s = a + b + c
    centre = (area[:, None] * s / 3).sum(0) / total
    second = np.einsum("t,tij->ij", area, (np.einsum("ti,tj->tij", a, a) + np.einsum("ti,tj->tij", b, b)
                                           + np.einsum("ti,tj->tij", c, c) + np.einsum("ti,tj->tij", s, s)) / 12) / total
    cov = second - np.outer(centre, centre)
    w, v = np.linalg.eigh(cov)
    longest, middle, shortest = (Vector(v[:, i]) for i in (2, 1, 0))
    return longest, middle, shortest, Vector(centre)


PANEL_SAID = {}


def board_frame(obj):
    """The part's wood frame: rows (across, depth, along) and the plank layout.

    Panel parts of our designs (one box in the GLB) carry their plane and grain
    from the scene file: planks run vertical, along the panel's x for a top
    ("lengthwise", R48: the grain runs the length of the top), or on the
    diagonal for chevron and diagonal panels, mirrored on the right-hand panel
    (R48, R20); as wide as the stock's boards (5 in planks, R48a; 1-1/2 in
    butcher block staves, R79a), full boards centred with equal fillers (R48a),
    or one board with no seams when the panel is a slab. Any other part runs its
    grain along its length (R49); it is one board, and its placement is a
    plank's (R49a) when it is a plank (named one, or 5-1/2 in wide or less),
    else a wider slab's."""
    lo = Vector(obj.bound_box[0])
    hi = Vector(obj.bound_box[6])
    centre = (lo + hi) / 2
    P = PANELS.get(str(obj.get("id", "")))
    if P:
        px, py = Vector(P["x"]).normalized(), Vector(P["y"]).normalized()
        if P["grain"] == "vertical":
            along = py
        elif P["grain"] == "lengthwise":
            along = px
        else:
            # Unmirrored panels slant one way, the mirrored one the other, so a
            # pair reads as a V from the side the customer sees (an early test).
            along = (py + px if P["mirrored"] else py - px).normalized()
        normal = px.cross(py).normalized()
        across = along.cross(normal).normalized()
        span = abs(P["w"] * px.dot(across)) + abs(P["h"] * py.dot(across))
        board = P["plank"]
        if board > 0:
            # A panel no wider than one board is that board (a case piece's
            # planks are a part each): seams at its two edges, none down it.
            board = min(board, span)
            boards = math.floor(span / board + 1e-6)
            plank = {"width": board * INCH, "offset": boards / 2.0, "kind": "plank", "joint": P.get("joint", "eased")}
        else:
            boards = 0
            plank = {"width": 0.0, "offset": 0.0, "kind": "slab"}
        PANEL_SAID[str(obj.get("id"))] = {"along": [round(v, 4) for v in along], "boards": boards, "board": round(board, 4)}
    else:
        along, across, normal, _ = surface_frame(obj)
        width = 0.0
        me = obj.data
        if len(me.vertices):
            co = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get("co", co)
            d = co.reshape(-1, 3) @ np.array(across)
            width = (d.max() - d.min()) / INCH
        kind = "plank" if ("plank" in obj.name.lower() or width <= 5.5) else "slab"
        plank = {"width": 0.0, "offset": 0.0, "kind": kind}
    depth = along.cross(across).normalized()
    R = Matrix((across, depth, along))
    return R, centre, plank


# --- Wood ------------------------------------------------------------------------
# Per species: ring width range (mm), latewood colour ramp over a ring (0 is
# the start of the year's growth), colour scales off the house look's base
# (linear), pore strength and where pores sit, figure-streak strength. The
# house colour (LOOKS) stays the average: the scales straddle 1.
SPECIES = {
    # Black walnut, chocolate brown (R49a): latewood darker than earlywood
    # (R49a's early 128/85/60 and late 64/41/31) but soft-edged (R49a latewood
    # sharpness 0.15) and fading in and out (R49a's perlin profiles), so a
    # slab's cathedral reads as figure, not as drawn arcs; semi ring porous,
    # fine dark pores all through, long soft colour streaks.
    "walnut": {"ring": (3.0, 7.0), "early": (1.12, 1.14, 1.25), "late": (0.5, 0.49, 0.55),
               "ramp": ((0.0, "early"), (0.42, "early"), (0.8, "late"), (0.92, "late"), (1.0, "mid")),
               "pores": 0.35, "pore_band": 1.0, "streak": (0.82, 1.16), "fibre": 0.14, "sat": 0.86, "fade": 0.6},
    # Pine slats: pale earlywood, soft tan latewood bands, no pores.
    "pine": {"ring": (3.0, 8.0), "early": (1.04, 1.03, 1.02), "late": (0.79, 0.7, 0.58),
             "ramp": ((0.0, "early"), (0.45, "early"), (0.82, "late"), (0.92, "late"), (1.0, "mid")),
             "pores": 0.0, "pore_band": 1.0, "streak": (0.9, 1.08), "fibre": 0.08, "sat": 0.82, "fade": 0.55},
    # Oak under Jacobean stain (Client G v2 in Fusion: dark brown
    # with fine light streaks): ring porous, the stain pools in the big
    # earlywood pores, so the start of each ring reads darker and the dense
    # latewood lighter; open pores show as dark flecks; fibre streaks, short
    # and broken rather than ruled.
    "oak": {"ring": (2.0, 5.0), "early": (1.31, 1.36, 1.43), "late": (0.49, 0.49, 0.52),
            "ramp": ((0.0, "late2"), (0.2, "late"), (0.45, "early"), (0.95, "early"), (1.0, "mid")),
            "pores": 0.5, "pore_band": 0.32, "streak": (0.84, 1.16), "fibre": 0.3, "sat": 0.8, "fade": 0.6},
}
# The woods offered from 11 Dec 2026. Their colours (LOOKS) are approximations
# until Dave's photos of the sample boards come; the grain follows the species.
# Ebony is a stain on red oak, as Jacobean is: the same ring-porous oak grain.
SPECIES["ebony-oak"] = SPECIES["oak"]
# Red and white oak under a clear coat: ring porous, the open earlywood pores
# a little darker, the latewood lighter, softer than under a stain that pools.
SPECIES["red-oak"] = {"ring": (2.0, 5.0), "early": (1.1, 1.1, 1.12), "late": (0.74, 0.7, 0.66),
                      "ramp": ((0.0, "late2"), (0.2, "late"), (0.45, "early"), (0.95, "early"), (1.0, "mid")),
                      "pores": 0.35, "pore_band": 0.32, "streak": (0.88, 1.1), "fibre": 0.22, "sat": 0.85, "fade": 0.6}
SPECIES["white-oak"] = SPECIES["red-oak"]
# Maple: diffuse porous and close grained, faint rings, no open pores.
SPECIES["maple"] = {"ring": (2.0, 6.0), "early": (1.03, 1.03, 1.03), "late": (0.87, 0.84, 0.79),
                    "ramp": ((0.0, "early"), (0.45, "early"), (0.82, "late"), (0.92, "late"), (1.0, "mid")),
                    "pores": 0.0, "pore_band": 1.0, "streak": (0.93, 1.06), "fibre": 0.06, "sat": 0.85, "fade": 0.5}
WOODS = tuple(SPECIES)
# Placement of the log axis behind each board (metres, radians), R49a: planks
# 35 to 55 cm behind, tilted 0.4 to 0.9 degrees, 14 to 28 cm to the side, or 2
# to 5 cm on about one board in four (cathedral). A slab (a wide single board,
# flat sawn) sits closer to its log and nearer the centre, so its face shows
# broad cathedral figure.
PLACEMENT = {
    "plank": {"cathedral": 0.25, "rift": (0.14, 0.28), "cath": (0.02, 0.05), "depth": (0.35, 0.55), "tilt": (0.4, 0.9)},
    "slab": {"cathedral": 0.6, "rift": (0.06, 0.14), "cath": (0.0, 0.05), "depth": (0.22, 0.4), "tilt": (0.6, 1.6)},
}


def wood_material(key, obj, R, centre, plank):
    L = LOOKS[key]
    sp = SPECIES[key]
    pl = PLACEMENT[plank["kind"]]
    m, nt, bsdf = principled("look %s %s" % (key, obj.name))
    G = Nodes(nt)
    base = hex_rgb(L["color"])
    cols = {"early": scale_rgb(base, sp["early"]), "late": scale_rgb(base, sp["late"])}
    cols["late2"] = scale_rgb(cols["late"], 0.92)
    cols["mid"] = [(e + l) / 2 for e, l in zip(cols["early"], cols["late"])]

    # Board coordinates (metres): x across the board, y into it, z along the grain.
    tc = G.new("ShaderNodeTexCoord")
    mp = G.new("ShaderNodeMapping", vector_type="POINT")
    G.feed(mp.inputs["Vector"], tc.outputs["Object"])
    mp.inputs["Rotation"].default_value = R.to_euler()
    mp.inputs["Location"].default_value = -(R @ centre)
    P = mp.outputs["Vector"]
    x, y, z = G.sep(P)
    info = G.new("ShaderNodeObjectInfo")

    # Which board of a plank panel, and where across it.
    if plank["width"] > 0:
        kf = G.mad(x, 1.0 / plank["width"], plank["offset"])
        k = G.math("FLOOR", kf)
        f = G.sub(kf, k)
        xb = G.mul(G.sub(f, 0.5), plank["width"])
    else:
        k, f, xb = 0.0, 0.5, x
    seed = G.mad(info.outputs["Random"], 997.0, G.mul(k, 7.31) if plank["width"] > 0 else 0.0)
    r1, r2, r3 = G.white(seed)
    r4, r5, r6 = G.white(G.add(seed, 0.377))

    # The log axis for this board (R49a): to the side, behind the face, tilted.
    cath = G.math("LESS_THAN", r1, pl["cathedral"])
    side_rift = G.mad(r2, pl["rift"][1] - pl["rift"][0], pl["rift"][0])
    side_cath = G.mad(r2, pl["cath"][1] - pl["cath"][0], pl["cath"][0])
    side = G.add(side_rift, G.mul(cath, G.sub(side_cath, side_rift)))
    side = G.mul(side, G.mad(G.math("GREATER_THAN", r5, 0.5), 2.0, -1.0))
    depth = G.mad(r3, pl["depth"][1] - pl["depth"][0], pl["depth"][0])
    tilt = G.mad(r4, math.radians(pl["tilt"][1] - pl["tilt"][0]), math.radians(pl["tilt"][0]))
    dx = G.sub(xb, side)
    dy = G.add(G.add(y, depth), G.mul(z, tilt))
    r = G.math("SQRT", G.add(G.mul(dx, dx), G.mul(dy, dy)))
    # Wavy rings: a noise stretched along the grain (2 cm across, 30 cm along) pushes them about 2 mm.
    wv = G.vscale(P, (1 / 0.02, 1 / 0.02, 1 / 0.3))
    wv = G.vadd(wv, G.comb(seed, G.mul(seed, 0.37), 0.0))
    r = G.add(r, G.mul(G.sub(G.noise3(wv, 1.0, 3.0, 0.55), 0.5), 0.004))
    # Ring width per board, and varied year to year (a 1D noise along the radius).
    ring = G.mad(r6, (sp["ring"][1] - sp["ring"][0]) / 1000, sp["ring"][0] / 1000)
    phase = G.math("DIVIDE", r, ring)
    phase = G.add(phase, G.mul(G.sub(G.noise1(G.add(r, G.mul(seed, 0.01)), 35.0, 2.0), 0.5), 6.0))
    t = G.math("FRACT", phase)
    col = G.ramp(t, [(p, cols[c]) for p, c in sp["ramp"]])

    # Each board samples its own stretch of the noises below, so figure,
    # fibre and pores stop at the seams the way they do on real boards.
    PB = G.vadd(P, G.comb(G.mul(seed, 0.731), G.mul(seed, 0.413), G.mul(seed, 1.37)))
    # The rings fade in and out along the board (5 cm across, 35 cm along):
    # strong in places, almost gone in others, never an even ruled pattern.
    fd = G.noise3(G.vscale(PB, (1 / 0.05, 1 / 0.05, 1 / 0.35)), 1.0, 2.0, 0.5)
    fd = G.smooth(fd, 0.32, 0.68, sp["fade"], 1.0)
    col = G.mix(fd, cols["mid"], col)
    # Long figure streaks and tone, 2 to 3 cm across and half a metre along.
    st = G.noise3(G.vscale(PB, (1 / 0.025, 1 / 0.04, 1 / 0.5)), 1.0, 3.0, 0.6)
    st = G.lerp(st, 0.25, 0.75, sp["streak"][0], sp["streak"][1])
    col = G.mix(1.0, col, G.comb(st, st, st), "MULTIPLY")
    # Fibre: fine light and dark streaks along the grain, 3 mm across and
    # 8 cm along, so they break up like real fibre instead of running as ruled lines.
    fb = G.noise3(G.vscale(PB, (1 / 0.003, 1 / 0.003, 1 / 0.08)), 1.0, 2.0, 0.6)
    fb = G.lerp(fb, 0.3, 0.7, 1 - sp["fibre"], 1 + sp["fibre"])
    col = G.mix(1.0, col, G.comb(fb, fb, fb), "MULTIPLY")
    # Pores: short dark dashes along the grain.
    pores = 0.0
    if sp["pores"] > 0:
        pn = G.noise3(G.vscale(PB, (1 / 0.0007, 1 / 0.0007, 1 / 0.012)), 1.0, 0.0, 0.5)
        pores = G.smooth(pn, 0.62, 0.74)
        if sp["pore_band"] < 1:
            pores = G.mul(pores, G.math("LESS_THAN", t, sp["pore_band"]))
        dark = G.mad(pores, -sp["pores"], 1.0)
        col = G.mix(1.0, col, G.comb(dark, dark, dark), "MULTIPLY")
    # Seams between the boards of a plank panel, so the boards read as boards
    # at page size (Dave's render check, 8 Dec 2026: about 1100 px across a
    # Letter page the old 2 mm line was under a pixel and barely showed): a
    # dark line about 3 mm wide, the V the two eased edges make, and the eased
    # edges themselves (about 1/16 in roundover each side) turning away from
    # the light (below). Its depth varies a little along the board, as a real
    # joint does, so it reads as a joint, not a ruled line.
    seam, ease = 0.0, None
    if plank["width"] > 0 and plank.get("joint") == "glued":
        # Butcher block staves are glued edge to edge, no roundover (R79a, a
        # bought panel): a glue line about 1 mm across, the staves told apart
        # mostly by their tone (below).
        edge = G.mul(G.math("MINIMUM", f, G.sub(1.0, f)), plank["width"])
        seam = G.smooth(edge, 0.0007, 0.0002)
        sd = G.mad(seam, -0.35, 1.0)
        col = G.mix(1.0, col, G.comb(sd, sd, sd), "MULTIPLY")
    elif plank["width"] > 0:
        edge = G.mul(G.math("MINIMUM", f, G.sub(1.0, f)), plank["width"])
        seam = G.smooth(edge, 0.0036, 0.0015)
        ease = G.smooth(edge, 0.0008, 0.0055)
        sj = G.noise3(G.vscale(PB, (1 / 0.004, 1 / 0.004, 1 / 0.09)), 1.0, 2.0, 0.5)
        sd = G.mad(seam, G.lerp(sj, 0.3, 0.7, -0.94, -0.8), 1.0)
        # The roundover darkens a little too, as it turns away from the light.
        rd = G.mad(G.sub(1.0, ease), -0.2, 1.0)
        col = G.mix(1.0, col, G.comb(sd, sd, sd), "MULTIPLY")
        col = G.mix(1.0, col, G.comb(rd, rd, rd), "MULTIPLY")
    # Board to board: a few percent lighter or darker, a hair warmer or cooler.
    hsv = G.new("ShaderNodeHueSaturation")
    G.feed(hsv.inputs["Hue"], G.mad(r5, 0.016, 0.492))
    G.feed(hsv.inputs["Saturation"], G.mad(r2, 0.1, sp["sat"] - 0.05))
    G.feed(hsv.inputs["Value"], G.mad(r6, 0.26, 0.87))
    G.feed(hsv.inputs["Color"], col)
    col = hsv.outputs["Color"]
    rough = G.mad(pores, 0.15, L["roughness"]) if pores else L["roughness"]
    live = live_edge(obj)
    edge_bump = edge_face = None
    if live is not None:
        col, rough, edge_bump, edge_face = live_edge_shading(G, tc, live, base, col, rough)
    G.feed(bsdf.inputs["Base Color"], col)
    bsdf.inputs["Metallic"].default_value = 0.0
    G.feed(bsdf.inputs["Roughness"], rough)
    # A satin clear coat over the wood (R49a: clear satin); a live edge's own
    # rough faces hold little of it.
    bsdf.inputs["Coat Weight"].default_value = 0.3
    if edge_face is not None:
        G.feed(bsdf.inputs["Coat Weight"], G.mad(edge_face, -0.25, 0.3))
        # Rough and dry: it barely shines.
        G.feed(bsdf.inputs["Specular IOR Level"], G.mad(edge_face, -0.35, 0.5))
    bsdf.inputs["Coat Roughness"].default_value = 0.35
    # Relief: pores and seams sink, latewood stands a hair proud.
    height = G.mul(G.smooth(t, 0.6, 0.8), 0.3)
    if pores:
        height = G.sub(height, pores)
    bump = G.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.0003
    G.feed(bump.inputs["Height"], height)
    if ease is not None:
        # The eased board edge: about 0.8 mm of roundover over 5 mm.
        eb = G.new("ShaderNodeBump")
        eb.inputs["Strength"].default_value = 1.0
        eb.inputs["Distance"].default_value = 0.0008
        G.feed(eb.inputs["Height"], ease)
        nt.links.new(eb.outputs["Normal"], bump.inputs["Normal"])
    if edge_bump is not None:
        # Chained under the board-edge bump when there is one, else under the grain's.
        nt.links.new(edge_bump.outputs["Normal"], (eb if ease is not None else bump).inputs["Normal"])
    bev = edge_bevel(nt, bsdf, 0.0012)
    nt.links.new(bump.outputs["Normal"], bev.inputs["Normal"])
    return m


# --- Live edge (shader only) -------------------------------------------------------
LIVE_EDGE_PARTS = []


def lin_desat(c, s):
    """A linear colour pulled toward its own grey by 1 - s, so its hue holds."""
    y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    return [y + (v - y) * s for v in c]


def live_edge(obj):
    """The live edge a part's model marks (node extras liveEdge: top, bottom or
    long), as profiles: for each live long edge, how far the edge stands from
    the part's centre along the way it faces, sampled along the part's length.
    None when the part has no mark. Only the shading uses it; the geometry is
    the model's."""
    side = obj.get("liveEdge")
    if side not in ("top", "bottom", "long"):
        return None
    along, mid, short, centre = surface_frame(obj)
    A, M, S, C = (np.array(v, np.float64) for v in (along, mid, short, centre))
    me = obj.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3, np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get("vertices", tri)
    t = co[tri.reshape(-1, 3)]
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    ln = np.linalg.norm(n, axis=1)
    ok = ln > 1e-12
    n[ok] /= ln[ok][:, None]
    cm = (t.mean(1) - C) @ M
    # Object space is the model's (the GLB's nodes are only moved), so up is +Z.
    up = 1.0 if M[2] >= 0 else -1.0
    signs = {"top": [up], "bottom": [-up], "long": [1.0, -1.0]}[side]
    u_all = (co - C) @ A
    u0, u1 = float(u_all.min()), float(u_all.max())
    profiles = []
    for sgn in signs:
        # The edge's own faces: across the part's thickness (not its two big
        # faces), facing out along the middle axis on this side (not its ends).
        pick = ok & (np.abs(n @ S) < 0.6) & (np.abs(n @ M) > 0.3) & (sgn * cm > 0)
        if not pick.any():
            continue
        pts = t[pick].reshape(-1, 3)
        u = (pts - C) @ A
        h = sgn * ((pts - C) @ M)
        order = np.argsort(u)
        grid = np.linspace(u0, u1, 192)
        prof = np.interp(grid, u[order], h[order])
        profiles.append((sgn, prof))
    if not profiles:
        return None
    LIVE_EDGE_PARTS.append(obj.name)
    return {"A": A, "M": M, "S": S, "C": C, "u0": u0, "u1": u1, "profiles": profiles}


def live_edge_shading(G, tc, E, base, col, rough):
    """Darkens a part toward its live edge, gradually: the heartwood turns to
    darker, greyer sapwood over the last 1/2 to 1-1/4 in, streaked along the
    grain and wandering along the edge, then a thin dark bark line at the edge;
    the edge's own faces are mottled bark and sapwood, rough and uncoated.
    Colours are the house walnut's own, darkened and pulled toward grey, so the
    edge stays walnut brown, never orange. Returns the colour, the roughness,
    a bump for the edge's fibre and the edge-face mask (for the coat)."""
    A, M, S, C = E["A"], E["M"], E["S"], E["C"]
    rel = G.vadd(tc.outputs["Object"], tuple(float(-v) for v in C))

    def dot(v, w):
        n = G.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        G.feed(n.inputs[0], v)
        n.inputs[1].default_value = tuple(float(x) for x in w)
        return n.outputs["Value"]

    u = dot(rel, A)
    hm = dot(rel, M)
    uu = G.lerp(u, E["u0"], E["u1"], 0.0, 1.0)
    d = None
    for sgn, prof in E["profiles"]:
        lo, hi = float(prof.min()), float(prof.max())
        rng = max(hi - lo, 1e-5)
        fc = G.new("ShaderNodeFloatCurve")
        cv = fc.mapping.curves[0]
        k = len(prof)
        cv.points[0].location = (0.0, (prof[0] - lo) / rng)
        cv.points[1].location = (1.0, (prof[-1] - lo) / rng)
        for i in range(1, k - 1):
            cv.points.new(i / (k - 1), (prof[i] - lo) / rng)
        for pt in cv.points:
            pt.handle_type = "VECTOR"
        fc.mapping.update()
        G.feed(fc.inputs["Value"], uu)
        edge_h = G.mad(fc.outputs["Value"], rng, lo)
        di = G.sub(edge_h, G.mul(hm, sgn))
        d = di if d is None else G.math("MINIMUM", d, di)
    # Irregular, as a natural edge is: the bark line wanders a few mm along the
    # edge (4 cm and 1 cm wavelengths); the sapwood's width changes slowly
    # (12 to 30 mm over about 12 cm) and its inner side is streaked along the
    # grain (20 cm long, 4 mm across), as the growth rings run.
    w1 = G.noise1(G.mul(u, 1 / 0.04), 1.0, 2.0)
    w2 = G.noise1(G.add(G.mul(u, 1 / 0.012), 17.3), 1.0, 1.0)
    dj = G.add(d, G.add(G.mul(G.sub(w1, 0.5), 0.005), G.mul(G.sub(w2, 0.5), 0.002)))
    sw = G.noise1(G.add(G.mul(u, 1 / 0.12), 41.0), 1.0, 2.0)
    width = G.lerp(sw, 0.3, 0.7, 0.012, 0.03)
    streak = G.noise3(G.comb(G.mul(u, 1 / 0.2), G.mul(hm, 1 / 0.004), 7.7), 1.0, 2.0, 0.5)
    tt = G.add(G.math("DIVIDE", dj, width), G.mul(G.sub(streak, 0.5), 0.6))
    sap = G.smooth(tt, 1.0, 0.3)
    bark = G.smooth(dj, 0.004, 0.0008)
    # The edge's own faces: across the part's thickness, facing out along the
    # middle axis.
    nrm = tc.outputs["Normal"]
    ns = G.math("ABSOLUTE", dot(nrm, S))
    nm = G.math("ABSOLUTE", dot(nrm, M))
    face = G.mul(G.smooth(ns, 0.65, 0.5), G.smooth(nm, 0.25, 0.4))
    # Mottled: bark in patches, sapwood showing where it has worn away.
    mot = G.noise3(G.vscale(rel, (1 / 0.006, 1 / 0.006, 1 / 0.006)), 1.0, 3.0, 0.6)
    # In patches 2 to 3 cm long along the edge, lighter where the bark has worn off.
    pt = G.noise1(G.add(G.mul(u, 1 / 0.025), 5.0), 1.0, 2.0)
    face_bark = G.mul(face, G.smooth(G.add(G.mul(mot, 0.5), G.mul(pt, 0.5)), 0.42, 0.58, 0.35, 1.0))
    # The sapwood's tone wanders too (about 6 cm along the edge): greyer and
    # darker in places, nearer the heartwood in others.
    tn = G.noise1(G.add(G.mul(u, 1 / 0.06), 83.0), 1.0, 2.0)
    sapc = G.mix(G.lerp(tn, 0.3, 0.7, 0.0, 1.0), lin_desat(scale_rgb(base, 0.14), 0.75), lin_desat(scale_rgb(base, 0.3), 0.85))
    barkc = lin_desat(scale_rgb(base, 0.07), 0.85)
    col = G.mix(sap, col, sapc)
    col = G.mix(bark, col, barkc)
    # The edge's own faces: walnut brown, as its cambium and bark are, lighter
    # and darker in patches; never a grey trim (Client Z's slab, 8 Dec 2026:
    # a near-black face under the top light read as a grey rim).
    facec = G.mix(G.lerp(pt, 0.35, 0.65, 0.0, 1.0), lin_desat(scale_rgb(base, 0.3), 0.95), lin_desat(scale_rgb(base, 0.55), 0.95))
    col = G.mix(face, col, facec)
    col = G.mix(face_bark, col, lin_desat(scale_rgb(base, 0.16), 0.95))
    rough = G.mad(G.math("MAXIMUM", bark, face), 0.25, rough)
    # Fibrous relief on the edge itself.
    eb = G.new("ShaderNodeBump")
    eb.inputs["Strength"].default_value = 0.35
    eb.inputs["Distance"].default_value = 0.0008
    G.feed(eb.inputs["Height"], G.mul(mot, face))
    return col, rough, eb, face


# --- Brushed stainless (pulls) ---------------------------------------------------
STAINLESS_ANISOTROPY = 0.65  # Fusion "Stainless Steel - Brushed Linear Short", surface_anisotropy


def stainless_material(key, obj):
    L = LOOKS[key]
    along, _, _, _ = surface_frame(obj)
    m, nt, bsdf = principled("look %s %s" % (key, obj.name))
    G = Nodes(nt)
    bsdf.inputs["Base Color"].default_value = (*hex_rgb(L["color"]), 1)
    bsdf.inputs["Metallic"].default_value = L["metalness"]
    # Brushed along the pull's length: the highlight stretches across the
    # brushing, and the roughness carries fine lines along it.
    bsdf.inputs["Anisotropic"].default_value = STAINLESS_ANISOTROPY
    G.feed(bsdf.inputs["Tangent"], G.comb(*along))
    tc = G.new("ShaderNodeTexCoord")
    a = along.normalized()
    # Lines: a noise squeezed across the brushing (0.15 mm) and long along it:
    # turn the pull's length onto Z, then scale.
    u = a.orthogonal().normalized()
    v = a.cross(u)
    turn = G.new("ShaderNodeMapping", vector_type="POINT")
    G.feed(turn.inputs["Vector"], tc.outputs["Object"])
    turn.inputs["Rotation"].default_value = Matrix((u, v, a)).to_euler()
    lines = G.noise3(G.vscale(turn.outputs["Vector"], (1 / 0.00015, 1 / 0.00015, 1 / 0.03)), 1.0, 1.0, 0.5)
    G.feed(bsdf.inputs["Roughness"], G.lerp(lines, 0.3, 0.7, L["roughness"] - 0.12, L["roughness"] + 0.08))
    edge_bevel(nt, bsdf, 0.0008)
    return m


# --- Looks to materials ----------------------------------------------------------
made = {}
USE = {}


def look_material(src, obj):
    if src not in LOOKS:
        fail('part "%s" has look "%s", which is not a house look' % (obj.name, src))
    key = SWAP.get(src, src)
    if key in WOODS:
        R, centre, plank = board_frame(obj)
        mat, shader = wood_material(key, obj, R, centre, plank), "wood"
    elif key == "stainless":
        mat, shader = stainless_material(key, obj), "stainless"
    else:
        if key not in made:
            made[key] = metal_material(key)
        mat, shader = made[key], "metal"
    u = USE.setdefault(key, {"shader": shader, "parts": 0})
    u["parts"] += 1
    return mat


for o in parts:
    src = o.active_material.name.split(".")[0] if o.active_material else ""
    m = look_material(src, o)
    o.data.materials.clear()
    o.data.materials.append(m)
    # Faceted arcs (64 sides on screen) read as round under smooth shading;
    # flat faces stay flat (30 degree split).
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(30))
say("LOOKS", json.dumps(USE, sort_keys=True))
say("LIVE_EDGES", json.dumps(len(LIVE_EDGE_PARTS)))
say("PANELS", json.dumps(PANEL_SAID, sort_keys=True))
for name in LIVE_EDGE_PARTS:
    say("LIVE_EDGE", name)

# --- Mattress (an option, off by default; never Staged: R27 to R29) ----------------
MAT = S.get("mattress")
if MAT:
    if PRESET == "staged":
        fail("Staged renders have no props (R27 to R29), so no mattress")
    lo, hi = Vector(MAT["min"]), Vector(MAT["max"])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(lo + hi) / 2)
    mat_ob = bpy.context.active_object
    mat_ob.name = "mattress (option)"
    mat_ob.scale = hi - lo
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # Soft, rounded edges and a gently crowned top, as a real mattress has.
    bv = mat_ob.modifiers.new("round", "BEVEL")
    bv.width = 1.25 * INCH
    bv.segments = 6
    bv.limit_method = "NONE"
    mm, mnt, mb = principled("mattress")
    MG = Nodes(mnt)
    mtc = MG.new("ShaderNodeTexCoord")
    mb.inputs["Base Color"].default_value = (0.8, 0.8, 0.79, 1)
    mb.inputs["Roughness"].default_value = 0.85
    mb.inputs["Sheen Weight"].default_value = 0.4
    mb.inputs["Sheen Roughness"].default_value = 0.6
    mbump = MG.new("ShaderNodeBump")
    mbump.inputs["Strength"].default_value = 0.08
    mbump.inputs["Distance"].default_value = 0.001
    MG.feed(mbump.inputs["Height"], MG.noise3(mtc.outputs["Object"], 220.0, 2.0, 0.5))
    mnt.links.new(mbump.outputs["Normal"], mb.inputs["Normal"])
    mat_ob.data.materials.append(mm)
    for poly in mat_ob.data.polygons:
        poly.use_smooth = True
    size_in = [round((hi[i] - lo[i]) / INCH, 3) for i in range(3)]
    say("MATTRESS", json.dumps(size_in))

# --- Camera (framed by the Node side from the fixed box, R79) ---------------
C = S["camera"]
cam_data = bpy.data.cameras.new("camera")
if C["orthoScale"] > 0:
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = C["orthoScale"]
else:
    cam_data.lens = C["lens"]
cam_data.sensor_fit = "HORIZONTAL"
cam_data.sensor_width = C["sensor"]
cam_data.shift_x = C["shiftX"]
cam_data.shift_y = C["shiftY"]
cam_data.clip_start = 0.05
cam_data.clip_end = 200
cam = bpy.data.objects.new("camera", cam_data)
scene.collection.objects.link(cam)
eye, target = Vector(C["eye"]), Vector(C["target"])
fwd = (target - eye).normalized()
cam.location = eye
cam.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

# --- Light --------------------------------------------------------------------
fmin, fmax = Vector(S["frame"]["min"]), Vector(S["frame"]["max"])
centre = (fmin + fmax) / 2
size = (fmax - fmin).length
# The lights were set for the bed box (R79). They stand off the piece by a
# multiple of the box's diagonal, so a smaller box (a case piece's) brings them
# closer: there their watts go with the square of the diagonal, and the piece
# is lit as the bed box lights a bed. A box the bed box or bigger (a bed, a job
# that states a bigger box, the wood check) keeps the watts it was tuned with.
LIGHT_GAIN = min(1.0, (size / S["light_ref"]) ** 2) if S.get("light_ref") else 1.0
B = S.get("bounds") or S["frame"]
bmin, bmax = Vector(B["min"]), Vector(B["max"])

# Lights follow the camera round the piece, so every view is lit the same way:
# a soft key high on the camera's left, a fill low on its right, a rim behind
# to pull the frame off the background, a soft top light and a front card.
flat = Vector((fwd.x, fwd.y, 0)).normalized()
right = flat.cross(Vector((0, 0, 1))).normalized()


def area(name, azimuth_deg, elevation_deg, dist, watts, sz, warmth=(1, 1, 1), shadow=True, aim=None):
    a, e = math.radians(azimuth_deg), math.radians(elevation_deg)
    # azimuth 0 = at the camera, positive toward the camera's left.
    back = -flat
    d = (back * math.cos(a) - right * math.sin(a)) * math.cos(e) + Vector((0, 0, math.sin(e)))
    L = bpy.data.lights.new(name, "AREA")
    L.shape = "DISK"
    L.size = sz
    L.energy = watts * LIGHT_GAIN
    L.color = warmth
    L.use_shadow = shadow
    ob = bpy.data.objects.new(name, L)
    at = aim if aim is not None else centre
    ob.location = at + d.normalized() * dist
    ob.rotation_euler = (at - ob.location).normalized().to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    return ob


def world_nodes(name):
    world = bpy.data.worlds.new(name)
    scene.world = world
    world.use_nodes = True
    wn = world.node_tree
    for n in list(wn.nodes):
        wn.nodes.remove(n)
    wo = wn.nodes.new("ShaderNodeOutputWorld")
    bg = wn.nodes.new("ShaderNodeBackground")
    wn.links.new(bg.outputs["Background"], wo.inputs["Surface"])
    return wn, bg


def luminance(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def studio(scale=1.0):
    R = size  # the framing box diagonal, about 3.4 m
    area("key", 40, 50, R * 1.1, 150 * scale, R * 0.5, (1.0, 0.97, 0.93))
    area("fill", -65, 18, R * 1.2, 70 * scale, R * 0.6, (0.95, 0.97, 1.0), shadow=False)
    area("rim", 160, 35, R * 1.0, 120 * scale, R * 0.3, shadow=False)
    area("top", 0, 88, R * 0.9, 90 * scale, R * 0.4)
    # A broad, dim card just behind the camera: faces turned to the camera
    # reflect it, so metal seen straight on reads lit, not dark. Only the key
    # and the top light cast shadows on the floor; the rest would smear it.
    area("card", 0, 8, R * 1.6, 90 * scale, R * 1.2, shadow=False)
    # A broad soft light behind the piece where a level top mirrors the camera:
    # tops and shelves catch a satin sheen across them, as a finished wood top
    # does in a showroom, instead of reading flat (Dave, 9 Dec: "The renders are wanting").
    cam_el = math.degrees(math.asin(max(-1.0, min(1.0, -fwd.z))))
    area("sheen", 180, cam_el, R * 1.2, 110 * scale, R * 0.9, shadow=False)


def shadow_catcher():
    # A floor that only catches shadows: the piece stands on something, and the
    # PNG stays clear everywhere else. Only as big as the shadows reach: every
    # floor pixel costs light samples.
    bpy.ops.mesh.primitive_plane_add(size=size * 3, location=(centre.x, centre.y, 0))
    floor = bpy.context.active_object
    floor.name = "shadow catcher"
    floor.is_shadow_catcher = True
    # It fades to clear with distance from the piece's footprint (Dave, 9 Dec: a
    # tall piece's long key shadow ran off the floor's edge, a hard grey wedge
    # across the clear background): solid to FADE[0] of the box diagonal out
    # from the footprint, clear by FADE[1], well inside the floor's edge.
    FADE = (0.08, 0.3)
    CONTACT_W = 260
    m = bpy.data.materials.new("shadow floor")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    G = Nodes(nt)
    out = G.new("ShaderNodeOutputMaterial")
    diff = G.new("ShaderNodeBsdfDiffuse")
    clear = G.new("ShaderNodeBsdfTransparent")
    mixn = G.new("ShaderNodeMixShader")
    geo = G.new("ShaderNodeNewGeometry")
    p = G.sep(geo.outputs["Position"])
    half = ((bmax.x - bmin.x) / 2, (bmax.y - bmin.y) / 2)
    mid = ((bmax.x + bmin.x) / 2, (bmax.y + bmin.y) / 2)
    dx = G.math("MAXIMUM", G.sub(G.math("ABSOLUTE", G.sub(p[0], mid[0])), half[0]), 0.0)
    dy = G.math("MAXIMUM", G.sub(G.math("ABSOLUTE", G.sub(p[1], mid[1])), half[1]), 0.0)
    dist = G.math("SQRT", G.add(G.mul(dx, dx), G.mul(dy, dy)))
    # Only as the camera sees it: to light bouncing off it onto the piece the
    # floor stays whole, as before, or the piece's fronts lose light and grain.
    cam_ray = G.new("ShaderNodeLightPath").outputs["Is Camera Ray"]
    G.feed(mixn.inputs["Fac"], G.mul(G.smooth(dist, FADE[0] * size, FADE[1] * size), cam_ray))
    nt.links.new(diff.outputs["BSDF"], mixn.inputs[1])
    nt.links.new(clear.outputs["BSDF"], mixn.inputs[2])
    nt.links.new(mixn.outputs["Shader"], out.inputs["Surface"])
    floor.data.materials.append(m)
    # A contact light: overhead, fairly small, lighting this floor only (light
    # linking), so where the piece stands the floor reads a real shadow, not a
    # faint smudge, and the piece is lit exactly as before (Dave, 9 Dec: the
    # piece floated; the shadow under it was about 20 % dark).
    lit = bpy.data.collections.new("the shadow floor")
    lit.objects.link(floor)
    # Large, at 260 W, so the shadows of slats, pickets and shelves blur into one
    # shade under the piece: a small one drew every slat crisply, and seen almost
    # edge on from the front and back the stripes stacked into a grey band (Dave,
    # 11 Dec, proof 3). 0.6 of the box diagonal across on the angled views, where
    # the feet keep a sharp contact shadow; 2.0 on the straight-on front and back,
    # where the floor is seen almost edge on and anything smaller still ripples.
    contact = area("contact", 0, 89, size * 0.9, CONTACT_W, size * (2.0 if C["orthoScale"] > 0 else 0.6))
    contact.light_linking.receiver_collection = lit
    # The studio's top light lights the piece only, not this floor: overhead and
    # smaller, it too drew every slat on the floor. On the straight-on front and
    # back views (parallel, 6 degrees up) the key light keeps off the floor too:
    # seen almost edge on, any slat shadow on it stacks into stripes, so there
    # the soft contact shadow alone sits under the piece, as on the drawings.
    # The angled views keep the key's long shadow. The piece is lit as before.
    not_floor = bpy.data.collections.new("not the shadow floor")
    not_floor.objects.link(floor)
    not_floor.collection_objects[0].light_linking.link_state = "EXCLUDE"
    for name in ("top", "key") if C["orthoScale"] > 0 else ("top",):
        light = bpy.data.objects.get(name)
        if light is not None:
            light.light_linking.receiver_collection = not_floor


if PRESET == "approval":
    studio()
    # World: never seen (film is transparent) but lights the piece and gives the
    # metal something to reflect: a soft grey studio, brighter overhead.
    wn, bg = world_nodes("studio")
    grad_tc = wn.nodes.new("ShaderNodeTexCoord")
    sep = wn.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wn.nodes.new("ShaderNodeValToRGB")
    wn.links.new(grad_tc.outputs["Generated"], sep.inputs["Vector"])
    wn.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    # Generated Z on the world: 0 straight down, 1 straight up.
    ramp.color_ramp.elements[0].position = 0.4
    ramp.color_ramp.elements[0].color = (0.03, 0.03, 0.032, 1)
    ramp.color_ramp.elements[1].position = 0.9
    ramp.color_ramp.elements[1].color = (0.42, 0.42, 0.43, 1)
    hz = ramp.color_ramp.elements.new(0.52)
    hz.color = (0.3, 0.3, 0.31, 1)
    wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.3
    shadow_catcher()
elif PRESET == "lit":
    # R77: the environment about 600 lx, in the backdrop's own colour, so the
    # metal reflects the dark room it sits in; the studio a little lower.
    LIT = S["preset"]["lit"]
    studio(0.8)
    wn, bg = world_nodes("lit")
    col = bytes_rgb(LIT["background"])
    bg.inputs["Color"].default_value = (*col, 1)
    # Illuminance on a level face under a uniform sky of radiance L: pi * L,
    # times 683 lm/W (Blender's watts to lumens for white light).
    strength = LIT["lux"] / (math.pi * 683 * luminance(col))
    bg.inputs["Strength"].default_value = strength
    say("WORLD_LUX", "%.1f" % (math.pi * 683 * luminance(col) * strength))
    shadow_catcher()
else:
    # Staged (R27 to R29): a room round the piece. The wall it stands against
    # (behind a bed's headboard, behind a case's back) and, for the three-
    # quarter views, a side wall on the far side make a corner; a concrete
    # floor; the ceiling at 9 ft or over the camera. Walls are never put between the camera and
    # the piece. No props: nothing to carry text, logos, books or a window.
    ST = S["preset"]["staged"]
    side = S.get("side", "front")
    # 9 ft, or higher when the fixed camera (R79) looks down from above that:
    # the ceiling is never between the camera and the piece.
    H = max(108 * INCH, eye.z + 0.3)
    GAP = 1.5 * INCH

    def painted(name, hexcol, rough):
        m, nt, bsdf = principled(name)
        G = Nodes(nt)
        c = hex_rgb(hexcol)
        tc = G.new("ShaderNodeTexCoord")
        # A flat paint with the faintest roller texture.
        n = G.noise3(tc.outputs["Object"], 60.0, 3.0, 0.5)
        v = G.lerp(n, 0.3, 0.7, 0.96, 1.04)
        G.feed(bsdf.inputs["Base Color"], G.mix(1.0, c, G.comb(v, v, v), "MULTIPLY"))
        bsdf.inputs["Roughness"].default_value = rough
        return m

    def concrete():
        m, nt, bsdf = principled("staged floor")
        G = Nodes(nt)
        tc = G.new("ShaderNodeTexCoord")
        big = G.noise3(tc.outputs["Object"], 1.2, 4.0, 0.6)
        fine = G.noise3(tc.outputs["Object"], 40.0, 2.0, 0.6)
        v = G.add(G.lerp(big, 0.3, 0.7, 0.85, 1.12), G.lerp(fine, 0.3, 0.7, -0.05, 0.05))
        base = hex_rgb("#45433f")
        G.feed(bsdf.inputs["Base Color"], G.mix(1.0, base, G.comb(v, v, v), "MULTIPLY"))
        G.feed(bsdf.inputs["Roughness"], G.lerp(big, 0.3, 0.7, 0.28, 0.5))
        return m

    def plane(name, loc, rot, sx, sy, mat):
        bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
        ob = bpy.context.active_object
        ob.name = name
        ob.scale = (sx, sy, 1)
        ob.data.materials.append(mat)
        return ob

    wall_m = painted("Iron Ore SW 7069", ST["wall"], 0.85)
    ceil_m = painted("Tricorn Black SW 6258", ST["ceiling"], 0.9)
    floor_m = concrete()
    ROOM = 16.0
    plane("floor", (centre.x, centre.y, 0), (0, 0, 0), ROOM, ROOM, floor_m)
    plane("ceiling", (centre.x, centre.y, H), (math.pi, 0, 0), ROOM, ROOM, ceil_m)
    # The wall behind the piece, on the far side from where the customer stands.
    wy = bmin.y - GAP if side == "back" else bmax.y + GAP
    if (eye.y - wy) * (centre.y - wy) < 0:  # the camera is behind that wall: use the other side
        wy = bmax.y + 1.0 if eye.y < centre.y else bmin.y - 1.0
    plane("wall", (centre.x, wy, H / 2), (math.pi / 2, 0, 0), ROOM, H, wall_m)
    walls = [("y", wy)]
    if abs(eye.x - centre.x) > 0.25 * abs(eye.y - centre.y):
        wx = bmin.x - 1.0 if eye.x > centre.x else bmax.x + 1.0
        plane("side wall", (wx, centre.y, H / 2), (math.pi / 2, 0, math.pi / 2), ROOM, H, wall_m)
        walls.append(("x", wx))
    # Light: high contrast (R29). A soft key from high on the camera's left,
    # a faint cool fill, and warm accents: downlights 9 ft up washing the
    # wall in scallops, and a warm uplight between the piece and the wall.
    R = size
    area("key", 50, 52, R * 0.9, 260, R * 0.22, (1.0, 0.97, 0.94))
    area("fill", -60, 15, R * 1.3, 12, R * 0.8, (0.88, 0.93, 1.0), shadow=False)
    warm = (1.0, 0.7, 0.42)  # about 2700 K
    toward = 1 if wy > centre.y else -1
    span = bmax.x - bmin.x
    xs = [centre.x + d * span for d in (-0.42, 0.0, 0.42)] if span > 1.2 else [centre.x - 0.35 * span, centre.x + 0.35 * span]
    for i, x in enumerate(xs):
        L = bpy.data.lights.new("wash %d" % i, "SPOT")
        L.energy = 420
        L.color = warm
        L.spot_size = math.radians(55)
        L.spot_blend = 0.45
        L.shadow_soft_size = 0.02
        ob = bpy.data.objects.new("wash %d" % i, L)
        ob.location = (x, wy - toward * 0.3, 108 * INCH - 0.05)
        ob.rotation_euler = (Vector((0, toward * 0.35, -1))).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(ob)
    up = bpy.data.lights.new("uplight", "AREA")
    up.shape = "RECTANGLE"
    up.size, up.size_y = max(0.5, span * 0.8), 0.05
    up.energy = 90
    up.color = warm
    ob = bpy.data.objects.new("uplight", up)
    ob.location = (centre.x, wy - toward * 0.06, 0.05)
    ob.rotation_euler = (Vector((0, toward * 0.25, 1))).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    wn, bg = world_nodes("staged")
    bg.inputs["Color"].default_value = (0.01, 0.01, 0.011, 1)
    bg.inputs["Strength"].default_value = 1.0
    say("ROOM", json.dumps({"walls": ST["wall"], "ceiling": ST["ceiling"], "floor": "concrete #45433f", "props": ST["props"]}))

# --- Render settings ----------------------------------------------------------
scene.render.engine = "CYCLES"
scene.render.resolution_x = S["width"]
scene.render.resolution_y = S["height"]
scene.render.resolution_percentage = 100
scene.render.film_transparent = PRESET != "staged"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "8"
scene.render.image_settings.compression = 15
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Punchy"
cy = scene.cycles
cy.samples = SAMPLES
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.03
cy.use_light_tree = PRESET == "staged"
cy.use_denoising = True
cy.denoiser = "OPENIMAGEDENOISE"
# Albedo and normal guide the denoiser, so wood grain (in the albedo) is kept
# while the noise goes.
cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
cy.max_bounces = 6
cy.glossy_bounces = 3
cy.diffuse_bounces = 3
cy.transmission_bounces = 2
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.blur_glossy = 1.0
scene.render.filepath = OUT

# Empty background stays exactly clear. On the CPU, and on graphics cards
# without OptiX, Cycles denoises with OpenImageDenoise, which lays a faint
# alpha (up to 12 of 255) over background nothing covers. The denoised alpha
# is kept only within CLEAR_GAP_PX of a pixel the raw render covered: the soft
# floor shadow, whose pixels always have covered neighbours, stays as the
# denoiser made it; the empty frame goes back to clear. (Clearing every pixel
# the raw render left empty punches pinholes in the shadow at low samples.)
CLEAR_GAP_PX = 3
scene.view_layers[0].cycles.denoising_store_passes = True
scene.use_nodes = True
comp_nodes = scene.node_tree.nodes
comp_links = scene.node_tree.links
comp_nodes.clear()
layer = comp_nodes.new("CompositorNodeRLayers")
raw = comp_nodes.new("CompositorNodeSeparateColor")
covered = comp_nodes.new("CompositorNodeMath")
covered.operation = "GREATER_THAN"
covered.inputs[1].default_value = 0.0
near = comp_nodes.new("CompositorNodeDilateErode")
near.mode = "DISTANCE"
near.inputs["Size"].default_value = CLEAR_GAP_PX
kept = comp_nodes.new("CompositorNodeMath")
kept.operation = "MULTIPLY"
set_alpha = comp_nodes.new("CompositorNodeSetAlpha")
set_alpha.mode = "REPLACE_ALPHA"
composite = comp_nodes.new("CompositorNodeComposite")
comp_links.new(layer.outputs["Noisy Image"], raw.inputs[0])
comp_links.new(raw.outputs["Alpha"], covered.inputs[0])
comp_links.new(covered.outputs[0], near.inputs["Mask"])
comp_links.new(near.outputs["Mask"], kept.inputs[0])
comp_links.new(layer.outputs["Alpha"], kept.inputs[1])
comp_links.new(layer.outputs["Image"], set_alpha.inputs["Image"])
comp_links.new(kept.outputs[0], set_alpha.inputs["Alpha"])
comp_links.new(set_alpha.outputs["Image"], composite.inputs["Image"])


def use_device(kind):
    """Sets Cycles to OPTIX, CUDA or CPU; returns the name used, or None."""
    if kind == "CPU":
        cy.device = "CPU"
        return "CPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = kind
    except TypeError:
        return None
    prefs.refresh_devices()
    gpus = [d for d in prefs.devices if d.type == kind]
    if not gpus:
        return None
    for d in prefs.devices:
        d.use = d.type == kind
    cy.device = "GPU"
    return "%s (%s)" % (kind, ", ".join(d.name for d in gpus))


def use_denoiser(kind):
    # Measured on the GTX 1650 Ti (4 GB) at 2400 x 1600: OpenImageDenoise on
    # that GPU took over 3 minutes on its own; OptiX's denoiser takes seconds.
    # Elsewhere OpenImageDenoise on the CPU, which every machine has.
    choice = opts.get("denoiser") or ("optix" if kind == "OPTIX" else "oidn-cpu")
    if choice == "optix":
        cy.denoiser = "OPTIX"
    else:
        cy.denoiser = "OPENIMAGEDENOISE"
        cy.denoising_use_gpu = choice == "oidn-gpu"
    return choice


order = {"auto": ["OPTIX", "CUDA", "CPU"], "gpu": ["OPTIX", "CUDA"], "cpu": ["CPU"]}.get(DEVICE)
if not order:
    fail('device "%s": use auto, gpu or cpu' % DEVICE)
# Tests only: IVALDI_TEST_GPU_FAULT=1 fails the GPU the way a real fault does
# when another render has the card (an illegal address, after which no device
# in this Blender can render), on any machine, so the CPU fallback in
# blender.ts (a fresh Blender on the CPU) is tested everywhere.
if DEVICE != "cpu" and os.environ.get("IVALDI_TEST_GPU_FAULT") == "1":
    say("DEVICE FAILED", "GPU", "Illegal address (simulated: IVALDI_TEST_GPU_FAULT)")
    fail("no device could render this scene")
done = False
for kind in order:
    name = use_device(kind)
    if not name:
        continue
    say("DEVICE", name)
    say("DENOISER", use_denoiser(kind))
    t = time.time()
    try:
        bpy.ops.render.render()
    except Exception as e:  # GPU out of memory or a kernel that would not load
        say("DEVICE FAILED", kind, str(e).strip().replace("\n", " "))
        continue
    say("SECONDS", "%.1f" % (time.time() - t))
    done = True
    break
if not done:
    fail("no device could render this scene")
# Saved apart from the render, so a file that cannot be written is reported
# as that, not taken for a device fault.
try:
    bpy.data.images["Render Result"].save_render(filepath=bpy.path.abspath(OUT))
except Exception as e:
    fail("could not save %s: %s" % (OUT, str(e).strip()))

if PRESET == "lit":
    # The solid background (R77), laid under the finished picture so it comes
    # out exactly RGB 38/43/50 whatever the view transform does: the piece and
    # its shadow over the colour, every pixel opaque. Byte images read and
    # write their stored sRGB values, untouched by colour management.
    try:
        img = bpy.data.images.load(bpy.path.abspath(OUT))
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        a = px[:, 3:4]
        bgc = np.array(S["preset"]["lit"]["background"], np.float32) / 255
        px[:, :3] = px[:, :3] * a + bgc * (1 - a)
        px[:, 3] = 1
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = bpy.path.abspath(OUT)
        img.file_format = "PNG"
        img.save()
    except Exception as e:
        fail("could not lay the Lit background under %s: %s" % (OUT, str(e).strip()))
say("WROTE", OUT)
