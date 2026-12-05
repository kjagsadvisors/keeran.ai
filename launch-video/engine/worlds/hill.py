# A 3D opener for the director look, rendered in Blender (EEVEE):
# a low angle on a grassy hill under a cloudy sky, an old TV drops onto the crest with a puff of petals,
# and the camera eases in on its screen (the engine's `portal` dive takes it from there).
#
#   blender -b -P hill.py -- --screen terminal.png --out frames/ [--secs 3.8] [--drop 1.4] [--fps 30]
#                             [--w 1920 --h 1080] [--density 1400] [--samples 32] [--frames 1,40,100]
#
# Prints PORTAL x y w h: the TV screen's rect on the last frame, as fractions of the frame, for the plan.
import bpy, bmesh, math, random, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def opt(n, d):
    return argv[argv.index("--" + n) + 1] if "--" + n in argv else d
SCREEN = opt("screen", ""); OUT = opt("out", "/tmp/hill/")
FPS = int(opt("fps", 30)); SECS = float(opt("secs", 3.8)); DROP = float(opt("drop", 1.4))
W, H = int(opt("w", 1920)), int(opt("h", 1080)); DENS = float(opt("density", 1400)); SAMPLES = int(opt("samples", 32))
ONLY = opt("frames", "")
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try:
        sc.render.engine = eng; break
    except TypeError:
        pass
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.fps = FPS
N = round(SECS * FPS)
sc.frame_start, sc.frame_end = 1, N
try:
    sc.eevee.taa_render_samples = SAMPLES
except AttributeError:
    pass
sc.render.use_motion_blur = True
try:
    sc.render.motion_blur_shutter = 0.5
except AttributeError:
    pass
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
sc.render.image_settings.file_format = "PNG"
sc.view_settings.exposure = 0.3

def mat(name, color, rough=0.5, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    for k, v in kw.items():
        b.inputs[k].default_value = v
    return m, b

# ---------- sky: blue gradient with soft procedural clouds ----------
world = bpy.data.worlds.new("sky"); sc.world = world; world.use_nodes = True
nt = world.node_tree; N_ = nt.nodes; L = nt.links
N_.clear()
out = N_.new("ShaderNodeOutputWorld"); bg = N_.new("ShaderNodeBackground")
tc = N_.new("ShaderNodeTexCoord"); sep = N_.new("ShaderNodeSeparateXYZ")
L.new(tc.outputs["Generated"], sep.inputs[0])
grad = N_.new("ShaderNodeValToRGB")
grad.color_ramp.elements[0].position = 0.0; grad.color_ramp.elements[0].color = (0.30, 0.58, 1.0, 1)
grad.color_ramp.elements[1].position = 0.55; grad.color_ramp.elements[1].color = (0.02, 0.16, 0.75, 1)
L.new(sep.outputs["Z"], grad.inputs[0])
# clouds: fbm noise on the view direction, squashed so they sit in banks low over the hill
mp = N_.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.5, 1.5, 3.6)
L.new(tc.outputs["Generated"], mp.inputs[0])
nz = N_.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1.3
nz.inputs["Detail"].default_value = 7; nz.inputs["Roughness"].default_value = 0.52
L.new(mp.outputs[0], nz.inputs["Vector"])
cm = N_.new("ShaderNodeMapRange"); cm.inputs["From Min"].default_value = 0.5; cm.inputs["From Max"].default_value = 0.57
L.new(nz.outputs["Fac"], cm.inputs[0])
fade = N_.new("ShaderNodeMapRange"); fade.inputs["From Min"].default_value = -0.02; fade.inputs["From Max"].default_value = 0.12
L.new(sep.outputs["Z"], fade.inputs[0])
fade2 = N_.new("ShaderNodeMapRange"); fade2.inputs["From Min"].default_value = 0.75; fade2.inputs["From Max"].default_value = 0.35
L.new(sep.outputs["Z"], fade2.inputs[0])
m1 = N_.new("ShaderNodeMath"); m1.operation = "MULTIPLY"; L.new(cm.outputs[0], m1.inputs[0]); L.new(fade.outputs[0], m1.inputs[1])
m2 = N_.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; L.new(m1.outputs[0], m2.inputs[0]); L.new(fade2.outputs[0], m2.inputs[1])
# cloud shading: a second noise darkens the undersides a little
nz2 = N_.new("ShaderNodeTexNoise"); nz2.inputs["Scale"].default_value = 3.0; nz2.inputs["Detail"].default_value = 4
L.new(mp.outputs[0], nz2.inputs["Vector"])
shade = N_.new("ShaderNodeValToRGB")
shade.color_ramp.elements[0].color = (0.78, 0.82, 0.9, 1); shade.color_ramp.elements[1].color = (1.25, 1.25, 1.25, 1)
L.new(nz2.outputs["Fac"], shade.inputs[0])
mp2 = N_.new("ShaderNodeMapping"); mp2.inputs["Scale"].default_value = (1.5, 1.5, 3.6); mp2.inputs["Location"].default_value = (0, 0, -0.16)
L.new(tc.outputs["Generated"], mp2.inputs[0])
nzu = N_.new("ShaderNodeTexNoise"); nzu.inputs["Scale"].default_value = 1.3; nzu.inputs["Detail"].default_value = 7; nzu.inputs["Roughness"].default_value = 0.52
L.new(mp2.outputs[0], nzu.inputs["Vector"])
cu = N_.new("ShaderNodeMapRange"); cu.inputs["From Min"].default_value = 0.5; cu.inputs["From Max"].default_value = 0.62
cu.inputs["To Min"].default_value = 1.2; cu.inputs["To Max"].default_value = 0.86
L.new(nzu.outputs["Fac"], cu.inputs[0])
lit = N_.new("ShaderNodeMix"); lit.data_type = "RGBA"; lit.blend_type = "MULTIPLY"; lit.inputs["Factor"].default_value = 1.0
L.new(shade.outputs[0], lit.inputs[6]); L.new(cu.outputs[0], lit.inputs[7])
mix = N_.new("ShaderNodeMix"); mix.data_type = "RGBA"
L.new(m2.outputs[0], mix.inputs["Factor"]); L.new(grad.outputs[0], mix.inputs[6]); L.new(lit.outputs[2], mix.inputs[7])
L.new(mix.outputs[2], bg.inputs["Color"]); bg.inputs["Strength"].default_value = 1.0
L.new(bg.outputs[0], out.inputs[0])

sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 5.0; sun.angle = math.radians(6); sun.color = (1, 0.96, 0.9)
so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))

# ---------- the hill ----------
R, HH = 7.0, 1.6
def hz(x, y):
    return HH * math.exp(-(x * x + y * y) / (R * R))
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=180, y_segments=180, size=13)
for v in bm.verts:
    v.co.z = hz(v.co.x, v.co.y) + random.uniform(-0.01, 0.01)
me = bpy.data.meshes.new("hill"); bm.to_mesh(me); bm.free()
for p in me.polygons:
    p.use_smooth = True
hill = bpy.data.objects.new("hill", me); sc.collection.objects.link(hill)
soil, _ = mat("soil", (0.10, 0.16, 0.04), 0.9); me.materials.append(soil)

# grass blades and flowers, kept in a hidden collection and scattered with geometry nodes
lib = bpy.data.collections.new("grasslib"); sc.collection.children.link(lib)
lib.hide_render = True; lib.hide_viewport = True
flib = bpy.data.collections.new("flowerlib"); sc.collection.children.link(flib)
flib.hide_render = True; flib.hide_viewport = True

gm = bpy.data.materials.new("grass"); gm.use_nodes = True
gn = gm.node_tree.nodes; gb = gn["Principled BSDF"]
oc = gn.new("ShaderNodeTexCoord"); sz = gn.new("ShaderNodeSeparateXYZ"); gr = gn.new("ShaderNodeValToRGB")
gm.node_tree.links.new(oc.outputs["Object"], sz.inputs[0]); gm.node_tree.links.new(sz.outputs["Z"], gr.inputs[0])
gr.color_ramp.elements[0].color = (0.012, 0.04, 0.005, 1); gr.color_ramp.elements[1].position = 0.24
gr.color_ramp.elements[1].color = (0.13, 0.33, 0.03, 1)
oi = gn.new("ShaderNodeObjectInfo"); hv = gn.new("ShaderNodeHueSaturation")
gm.node_tree.links.new(gr.outputs[0], hv.inputs["Color"])
vr = gn.new("ShaderNodeMapRange"); vr.inputs["To Min"].default_value = 0.6; vr.inputs["To Max"].default_value = 1.35
gm.node_tree.links.new(oi.outputs["Random"], vr.inputs[0]); gm.node_tree.links.new(vr.outputs[0], hv.inputs["Value"])
hr = gn.new("ShaderNodeMapRange"); hr.inputs["To Min"].default_value = 0.47; hr.inputs["To Max"].default_value = 0.54
gm.node_tree.links.new(oi.outputs["Random"], hr.inputs[0]); gm.node_tree.links.new(hr.outputs[0], hv.inputs["Hue"])
gm.node_tree.links.new(hv.outputs[0], gb.inputs["Base Color"])
gb.inputs["Roughness"].default_value = 0.62
try:
    gb.inputs["Subsurface Weight"].default_value = 0.0
    gb.inputs["Transmission Weight"].default_value = 0.0
except KeyError:
    pass

def blade(i):
    h = random.uniform(0.12, 0.26); w = random.uniform(0.006, 0.011); bend = random.uniform(0.02, 0.07)
    vs, fs = [], []
    seg = 4
    for k in range(seg + 1):
        t = k / seg; ww = w * (1 - t) ** 0.8
        y = bend * t * t
        vs += [(-ww, y, h * t), (ww, y, h * t)]
    for k in range(seg):
        a = 2 * k; fs.append((a, a + 1, a + 3, a + 2))
    m = bpy.data.meshes.new(f"blade{i}"); m.from_pydata(vs, [], fs); m.materials.append(gm)
    o = bpy.data.objects.new(f"blade{i}", m); lib.objects.link(o)
for i in range(10):
    blade(i)

def flower(i, petal_col, n=9, r=0.018):
    bm = bmesh.new()
    for k in range(n):
        a = 2 * math.pi * k / n
        c = Vector((math.cos(a) * r * 0.6, math.sin(a) * r * 0.6, 0))
        v = [bm.verts.new(c + Vector((math.cos(a + s) * r * 0.55, math.sin(a + s) * r * 0.55, 0))) for s in (-0.35, 0.35)]
        v0 = bm.verts.new(Vector((0, 0, 0)))
        bm.faces.new((v0, v[0], v[1]))
    stem_h = random.uniform(0.14, 0.24)
    for v in bm.verts:
        v.co.z += stem_h
    m = bpy.data.meshes.new(f"flower{i}"); bm.to_mesh(m); bm.free()
    pm, _ = mat(f"petal{i}", petal_col, 0.5); m.materials.append(pm)
    o = bpy.data.objects.new(f"flower{i}", m); flib.objects.link(o)
for i in range(4):
    flower(i, (0.95, 0.95, 0.92))
flower(9, (0.98, 0.45, 0.06), n=6, r=0.014)
flower(10, (0.98, 0.45, 0.06), n=6, r=0.016)

def setin(node, name, typ, v):
    for i in node.inputs:
        if i.name == name and i.type == typ:
            i.default_value = v; return
    raise KeyError(name + " " + typ)
def outof(node, typ):
    for o in node.outputs:
        if o.type == typ and o.enabled:
            return o
    for o in node.outputs:
        if o.type == typ:
            return o
    raise KeyError(typ)
def scatter(obj, coll, density, seed, max_rot=0.22, smin=0.8, smax=1.35):
    md = obj.modifiers.new(f"scatter{seed}", "NODES")
    ng = bpy.data.node_groups.new(f"scatter{seed}", "GeometryNodeTree"); md.node_group = ng
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n = ng.nodes; l = ng.links
    gi = n.new("NodeGroupInput"); go = n.new("NodeGroupOutput")
    dp = n.new("GeometryNodeDistributePointsOnFaces"); dp.inputs["Density"].default_value = density; dp.inputs["Seed"].default_value = seed
    ci = n.new("GeometryNodeCollectionInfo"); ci.inputs["Collection"].default_value = coll
    ci.inputs["Separate Children"].default_value = True; ci.inputs["Reset Children"].default_value = True
    ip = n.new("GeometryNodeInstanceOnPoints"); ip.inputs["Pick Instance"].default_value = True
    rr = n.new("FunctionNodeRandomValue"); rr.data_type = "FLOAT_VECTOR"
    setin(rr, "Min", "VECTOR", (-max_rot, -max_rot, 0)); setin(rr, "Max", "VECTOR", (max_rot, max_rot, 6.283))
    rr.inputs["Seed"].default_value = seed + 1
    rs = n.new("FunctionNodeRandomValue"); rs.data_type = "FLOAT"
    setin(rs, "Min", "VALUE", smin); setin(rs, "Max", "VALUE", smax); rs.inputs["Seed"].default_value = seed + 2
    ri = n.new("FunctionNodeRandomValue"); ri.data_type = "INT"
    setin(ri, "Min", "INT", 0); setin(ri, "Max", "INT", 99); ri.inputs["Seed"].default_value = seed + 3
    j = n.new("GeometryNodeJoinGeometry")
    l.new(gi.outputs[0], dp.inputs["Mesh"])
    l.new(dp.outputs["Points"], ip.inputs["Points"])
    l.new(ci.outputs[0], ip.inputs["Instance"])
    l.new(outof(rs, "VALUE"), ip.inputs["Scale"])
    l.new(outof(ri, "INT"), ip.inputs["Instance Index"])
    l.new(outof(rr, "VECTOR"), ip.inputs["Rotation"])
    l.new(gi.outputs[0], j.inputs[0]); l.new(ip.outputs[0], j.inputs[0])
    l.new(j.outputs[0], go.inputs[0])
scatter(hill, lib, DENS, 3)
scatter(hill, flib, 32, 11, max_rot=0.15, smin=0.8, smax=1.2)

# ---------- the TV ----------
tv = bpy.data.objects.new("tv", None); sc.collection.objects.link(tv)
def part(name, size, loc, m, bevel=0.0, parent=tv):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new("bev", "BEVEL"); b.width = bevel; b.segments = 4
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    o.parent = parent
    return o
plastic, _ = mat("plastic", (0.55, 0.46, 0.33), 0.42)
dark, _ = mat("bezel", (0.03, 0.03, 0.035), 0.35)
chrome, _ = mat("chrome", (0.8, 0.8, 0.82), 0.15, Metallic=1.0)
TW, TD, TH = 0.82, 0.62, 0.62
part("body", (TW, TD, TH), (0, 0.04, TH / 2 + 0.06), plastic, 0.05)
part("base", (TW * 0.7, TD * 0.8, 0.07), (0, 0.06, 0.035), plastic, 0.02)
SW, SH = 0.56, 0.42
SX, SZ = -0.08, TH / 2 + 0.07
part("bezel", (SW + 0.06, 0.02, SH + 0.06), (SX, -TD / 2 + 0.035, SZ), dark, 0.012)
# screen with the image, slightly in front of the bezel
bpy.ops.mesh.primitive_plane_add(size=1, location=(SX, -TD / 2 + 0.022, SZ), rotation=(math.radians(90), 0, 0))
scr = bpy.context.active_object; scr.name = "screen"; scr.scale = (SW, SH, 1)
bpy.ops.object.transform_apply(scale=True)
scr.parent = tv
sm = bpy.data.materials.new("screen"); sm.use_nodes = True
sn = sm.node_tree.nodes; sb = sn["Principled BSDF"]
sb.inputs["Base Color"].default_value = (0, 0, 0, 1); sb.inputs["Roughness"].default_value = 0.12
if SCREEN:
    img = sn.new("ShaderNodeTexImage"); img.image = bpy.data.images.load(SCREEN)
    sm.node_tree.links.new(img.outputs[0], sb.inputs["Emission Color"])
sb.inputs["Emission Strength"].default_value = 1.35
scr.data.materials.append(sm)
for k in range(2):   # knobs
    bpy.ops.mesh.primitive_cylinder_add(radius=0.035, depth=0.03, location=(TW / 2 - 0.1, -TD / 2 + 0.02, SZ + 0.1 - k * 0.14), rotation=(math.radians(90), 0, 0))
    o = bpy.context.active_object; o.data.materials.append(dark); o.parent = tv
for s in (-1, 1):    # antennas
    a = math.radians(28) * s
    bpy.ops.mesh.primitive_cylinder_add(radius=0.006, depth=0.55, location=(math.sin(a) * 0.27, 0.06, TH + 0.06 + math.cos(a) * 0.27), rotation=(0, a, 0))
    o = bpy.context.active_object; o.data.materials.append(chrome); o.parent = tv
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.014, location=(math.sin(a) * 0.55, 0.06, TH + 0.06 + math.cos(a) * 0.55))
    o = bpy.context.active_object; o.data.materials.append(chrome); o.parent = tv
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.04, location=(0, 0.06, TH + 0.07))
o = bpy.context.active_object; o.data.materials.append(plastic); o.parent = tv

# the drop: from above the frame onto the crest, a small squash and settle
f_land = round(DROP * FPS)
f_start = f_land - round(0.42 * FPS)
ground = HH - 0.03
tv.rotation_euler = (0, 0, math.radians(-8))
def key(f, z, rx=0, ry=0, sz=1.0):
    tv.location = (0, 0, z); tv.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(-8)); tv.scale = (1 / math.sqrt(sz), 1 / math.sqrt(sz), sz)
    tv.keyframe_insert("location", frame=f); tv.keyframe_insert("rotation_euler", frame=f); tv.keyframe_insert("scale", frame=f)
key(1, ground + 6)
key(f_start, ground + 4.2, 6, -10)
key(f_land, ground, 0, 0, 0.9)
key(f_land + 3, ground, -2, 1, 1.04)
key(f_land + 7, ground, 0, 0, 1.0)
for fc in (tv.animation_data.action.fcurves if hasattr(tv.animation_data.action, "fcurves") else []):
    for kp in fc.keyframe_points:
        kp.interpolation = "QUAD" if kp.co[0] <= f_land else "SINE"

# the puff: petals and grass bits thrown off the crest on landing
pm_w, _ = mat("pw", (0.96, 0.96, 0.93), 0.5)
pm_o, _ = mat("po", (0.98, 0.55, 0.14), 0.5)
pm_g, _ = mat("pg", (0.30, 0.50, 0.10), 0.5)
g = -9.8 * 0.35
for i in range(130):
    bpy.ops.mesh.primitive_plane_add(size=random.uniform(0.022, 0.045))
    o = bpy.context.active_object
    o.data.materials.append(random.choice([pm_w, pm_w, pm_w, pm_o, pm_g, pm_g]))
    a = random.uniform(0, 2 * math.pi); sp = random.uniform(1.2, 3.2)
    v = Vector((math.cos(a) * sp, abs(math.sin(a)) * sp * 0.5, random.uniform(1.6, 3.2)))
    p0 = Vector((math.cos(a) * 0.4, math.sin(a) * 0.3, ground + random.uniform(0.12, 0.3)))
    spin = Vector([random.uniform(-14, 14) for _ in range(3)])
    o.scale = (0, 0, 0); o.keyframe_insert("scale", frame=f_land - 1)
    for f in range(f_land, N + 1, 2):
        t = (f - f_land) / FPS
        o.location = p0 + v * t + Vector((0, 0, 0.5 * g * t * t)) * 1.0
        o.location.z = max(o.location.z, hz(o.location.x, o.location.y) + 0.01)
        o.rotation_euler = spin * t
        o.scale = (1, 1, 1)
        o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_euler", frame=f); o.keyframe_insert("scale", frame=f)

# ---------- the camera: low in the grass, looking up at the crest, easing in ----------
cam = bpy.data.cameras.new("cam"); cam.lens = 30
cam.dof.use_dof = True; cam.dof.aperture_fstop = 2.2
co = bpy.data.objects.new("cam", cam); sc.collection.objects.link(co); sc.camera = co
tgt = bpy.data.objects.new("tgt", None); sc.collection.objects.link(tgt)
tgt.location = (0, 0, HH + 1.25)
tr = co.constraints.new("TRACK_TO"); tr.target = tgt; tr.track_axis = "TRACK_NEGATIVE_Z"; tr.up_axis = "UP_Y"
foc = bpy.data.objects.new("foc", None); sc.collection.objects.link(foc); foc.location = (0, 0, HH + 0.3)
cam.dof.focus_object = foc
y0 = -7.2
co.location = (0.25, y0, hz(0.25, y0) + 0.42); co.keyframe_insert("location", frame=1)
co.location = (0.05, y0 + 1.2, hz(0.05, y0 + 1.2) + 0.46); co.keyframe_insert("location", frame=f_land)
co.location = (-0.02, y0 + 4.5, HH + 0.38); co.keyframe_insert("location", frame=N)
tgt.keyframe_insert("location", frame=1)
tgt.location = (SX * 0.6, 0, HH + 0.42); tgt.keyframe_insert("location", frame=N)

# ---------- render ----------
sc.frame_set(N)
from bpy_extras.object_utils import world_to_camera_view
bpy.context.view_layer.update()
pts = [scr.matrix_world @ Vector(c) for c in scr.bound_box]
uv = [world_to_camera_view(sc, co, p) for p in pts]
xs = [p.x for p in uv]; ys = [1 - p.y for p in uv]
print("PORTAL %.4f %.4f %.4f %.4f" % (min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)))

frames = [int(f) for f in ONLY.split(",") if f.strip()] if ONLY else range(1, N + 1)
for f in frames:
    sc.frame_set(f)
    sc.render.filepath = f"{OUT}/{f:04d}.png"
    bpy.ops.render.render(write_still=True)
    print("frame", f, flush=True)
