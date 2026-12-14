# Quick shaded preview of a spike OBJ (inches, Z up). Not the Phase 4 studio.
# blender -b -P preview.py -- <model.obj> <outDir>
import bpy, sys, math, os
from mathutils import Vector

obj_path, out_dir = sys.argv[sys.argv.index("--") + 1:][:2]
os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=obj_path, forward_axis="Y", up_axis="Z")
parts = [o for o in bpy.context.scene.objects if o.type == "MESH"]

def mat(name, rgb, metal, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    return m

steel = mat("steel", (0.035, 0.035, 0.038), 0.6, 0.45)
wood = mat("wood", (0.72, 0.50, 0.28), 0.0, 0.65)
walnut = mat("walnut", (0.20, 0.11, 0.06), 0.0, 0.55)
def pick(o):
    n = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
    return wood if n.startswith("wood") else walnut if n.startswith("walnut") else steel
for o in parts:
    m = pick(o)
    o.data.materials.clear()
    o.data.materials.append(m)

lo = Vector((min(v[i] for o in parts for v in o.bound_box) for i in range(3)))
hi = Vector((max(v[i] for o in parts for v in o.bound_box) for i in range(3)))
c = (lo + hi) / 2

bpy.ops.mesh.primitive_plane_add(size=2000, location=(c.x, c.y, 0))
floor = bpy.context.object
floor.data.materials.append(mat("floor", (0.55, 0.55, 0.55), 0.0, 0.8))

world = bpy.data.worlds.new("w"); bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.9, 0.92, 0.95, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8

def light(kind, loc, energy, size=None):
    d = bpy.data.lights.new(kind, kind)
    d.energy = energy
    if size: d.size = size
    o = bpy.data.objects.new(kind, d); o.location = loc
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (c - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

light("SUN", (c.x - 100, c.y + 150, 200), 3.0)
light("AREA", (c.x + 120, c.y + 120, 120), 400000, 80)

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "CUDA"; prefs.get_devices()
    for d in prefs.devices: d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU not used:", e)
scene.render.resolution_x, scene.render.resolution_y = 1600, 1200
scene.view_settings.view_transform = "AgX"

cam_data = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_data)
bpy.context.collection.objects.link(cam); scene.camera = cam

def shot(name, loc, target, lens=50, ortho=None):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam_data.type = "ORTHO" if ortho else "PERSP"
    if ortho: cam_data.ortho_scale = ortho
    cam_data.lens = lens
    scene.render.filepath = os.path.join(out_dir, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("wrote", scene.render.filepath)

# The headboard is at Y = 0, the foot at high Y. Look in from the foot corner.
shot("1-three-quarter", (c.x + 120, hi.y + 130, 95), (c.x, c.y - 5, 14), 35)
shot("2-from-foot", (c.x, hi.y + 220, 30), (c.x, c.y, 22), 50, ortho=None)
shot("3-top", (c.x, c.y, 300), (c.x, c.y + 0.01, 0), 50, ortho=max(hi.x - lo.x, (hi.y - lo.y) * 4 / 3) * 1.12)
shot("4-corner-close", (hi.x + 22, hi.y - 30, 20), (hi.x - 4, hi.y - 6, 9), 35)
