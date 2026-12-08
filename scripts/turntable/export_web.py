"""
Phase D: turns the Blender room into what the web scene loads (src/assets/music/room/).

    exec(open(r"F:/MAINHUB/scripts/turntable/export_web.py").read())

1. Rebuilds the room (build_room.py).
2. Static parts are joined into a few groups ("floor", "walls", "sideboard", ...).
   Each gets one UV map and one baked texture: Cycles DIFFUSE (direct + indirect +
   colour), so the soft shadows, the light from the window and the lamps and all
   procedural wood grain end up in a picture. Stored at half the radiance in sRGB
   (bake-<group>.png, the web side multiplies by BAKE_SCALE again).
3. The moving parts keep their hierarchy and get no bake: the platter with mat,
   record and spindle (`Platter`, turns about its Z), the tonearm (`Tonearm` yaw,
   `TonearmLift` pitch) and the sleeves on the ledge (`Sleeve_<slug>`). The web
   side lights them with env.hdr, a 360° picture of the room from the turntable.
4. Exports room.glb (no images inside: the page loads every texture itself, so the
   CSP stays as it is) with the cameras RoomCam_*.
"""
import fnmatch
import math
import os

import bpy
import numpy as np

ROOT = r"F:/MAINHUB"
OUT = os.path.join(ROOT, "music-3d", "web")  # PNG/HDR/GLB before conversion
BAKE_SCALE = 2.0  # radiance / BAKE_SCALE is stored, so up to 2.0 fits into 8 bits
SAMPLES = 768

# the TV room (scripts/tv/export_tv_web.py) loads this file for its bake helpers only: NO_ROOM
if not globals().get("NO_ROOM"):
    g = {"__name__": "room"}
    exec(open(os.path.join(ROOT, "scripts/turntable/build_room.py"), encoding="utf8").read(), g)

# group: (patterns or ("tree", root name), texture size)
GROUPS = {
    "floor": (["Floor"], 2048),
    "walls": (["BackWall", "LeftWall*", "RightWall", "Baseboard*", "Window*"], 2048),
    "sideboard": (["Sideboard*", "Leg*", "DoorPull*"], 2048),
    "records": (["RecordCollection"], 1024),
    "speakers": (["tree:SpeakerL", "tree:SpeakerR"], 2048),
    "amp": (["tree:Amplifier"], 1024),
    "ledge": (["Ledge", "LedgeLip", "PictureLight*"], 1024),
    "decor": (["Lamp*", "Plant*"], 2048),
    "deck": (["tree:Turntable"], 2048),
}
DYNAMIC_TREES = ["Platter", "Tonearm"]  # inside Turntable, not baked
SKIP = {"WooferCut", "WooferCut.001", "Ceiling"}


def tree(name):
    o = bpy.data.objects[name]
    return [o] + list(o.children_recursive)


def dynamic_objects():
    out = set()
    for n in DYNAMIC_TREES:
        out.update(tree(n))
    return out


def members(patterns):
    dyn = dynamic_objects()
    found = []
    for p in patterns:
        if p.startswith("tree:"):
            objs = tree(p[5:])
        else:
            objs = [o for o in bpy.data.collections["Room"].all_objects if fnmatch.fnmatchcase(o.name, p)]
        for o in objs:
            if o.type in {"MESH", "CURVE", "FONT"} and o.name not in SKIP and o not in dyn and not o.name.startswith("Sleeve_") and o not in found:
                found.append(o)
    return found


def web_collection():
    col = bpy.data.collections.get("Web")
    if col:
        for o in list(col.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(col)
    col = bpy.data.collections.new("Web")
    bpy.context.scene.collection.children.link(col)
    return col


def joined_copy(name, objs, col):
    """One mesh in world space with every modifier applied."""
    dg = bpy.context.evaluated_depsgraph_get()
    parts = []
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
        me.transform(o.matrix_world)
        c = bpy.data.objects.new(o.name + "_w", me)
        col.objects.link(c)
        parts.append(c)
    with bpy.context.temp_override(active_object=parts[0], object=parts[0], selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    o = parts[0]
    o.name = o.data.name = name
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    return o


def strip_hidden_record_faces(o):
    """In the stack only the spines, the tops and the last sleeves' faces can be seen;
    the faces pressed against each other would eat most of the texture."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.normal_update()
    xmax = max(v.co.x for v in bm.verts)
    xmin = min(v.co.x for v in bm.verts)
    dead = []
    for f in bm.faces:
        n, c = f.normal, f.calc_center_median()
        if n.y > 0.9 or n.z < -0.9:
            dead.append(f)
        elif abs(n.x) > 0.9 and xmin + 0.003 < c.x < xmax - 0.12:
            dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    bm.to_mesh(o.data)
    bm.free()


def unwrap(o):
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def to_png(img, path):
    """Linear float bake → radiance / BAKE_SCALE, sRGB encoded, 8-bit PNG."""
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    v = np.clip(px[:, :3] / BAKE_SCALE, 0, 1)
    v = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
    px[:, :3] = v
    px[:, 3] = 1
    out = bpy.data.images.new(img.name + "_srgb", w, h, alpha=False, float_buffer=False)
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(px.ravel())
    out.filepath_raw = path
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)


def bake(name, o, size):
    img = bpy.data.images.get("Bake_" + name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new("Bake_" + name, size, size, alpha=False, float_buffer=True)
    for slot in o.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get("BakeTarget") or nt.nodes.new("ShaderNodeTexImage")
        n.name = "BakeTarget"
        n.image = img
        n.location = (900, -600)
        nt.nodes.active = n
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT", "COLOR"}, margin=16, use_clear=True)
    to_png(img, os.path.join(OUT, f"bake-{name}.png"))


def render_setup(samples):
    s = bpy.context.scene
    g["exclude"]("Studio", True)
    g["exclude"]("Collection", True)
    s.render.engine = "CYCLES"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    w = s.world
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.6, 0.75, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.15


def env_map():
    """A 360° picture of the room from just above the record: the reflections for everything that moves."""
    s = bpy.context.scene
    hide = [o for o in bpy.data.collections["Turntable"].all_objects] + [o for o in bpy.data.collections["Web"].all_objects if o.name == "deck"]
    for o in hide:
        o.hide_render = True
    cam = bpy.data.cameras.new("EnvCam")
    cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    co = bpy.data.objects.new("EnvCam", cam)
    tt = bpy.data.objects["Turntable"].matrix_world.translation
    co.location = (tt.x, tt.y - 0.05, tt.z + 0.25)
    co.rotation_euler = (math.radians(90), 0, math.radians(-90))  # looks along +X, up = Z
    s.collection.objects.link(co)
    old = s.camera, s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage, s.render.image_settings.file_format
    s.camera = co
    # 512 × 256 is enough: PMREM blurs it anyway, and the sharp chrome looked the same as at 1024 (360 KB instead of 1.3 MB)
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 512, 256, 100
    s.render.image_settings.file_format = "HDR"
    s.view_settings.view_transform = "Standard"
    s.render.filepath = os.path.join(OUT, "env.hdr")
    bpy.ops.render.render(write_still=True)
    s.camera, s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage, s.render.image_settings.file_format = old
    s.view_settings.view_transform = "AgX"
    bpy.data.objects.remove(co, do_unlink=True)
    for o in hide:
        o.hide_render = False


def export(col):
    keep = set(col.all_objects) | dynamic_objects() | {bpy.data.objects["Turntable"]}
    keep |= {o for o in bpy.data.collections["Room"].all_objects if o.name.startswith("Sleeve_")}
    keep |= {o for o in bpy.data.collections["RoomRig"].all_objects if o.type == "CAMERA"}
    for o in bpy.context.view_layer.objects:
        o.select_set(o in keep)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "room.glb"),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_cameras=True,
        export_lights=False,
        export_image_format="NONE",
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
    )


JOINED = {}
HIDDEN = []


def prepare(samples=SAMPLES):
    """Joins and unwraps the groups and hides what the bakes must not see."""
    os.makedirs(OUT, exist_ok=True)
    render_setup(samples)
    col = web_collection()
    JOINED.clear()
    for name, (patterns, size) in GROUPS.items():
        objs = members(patterns)
        o = joined_copy(name, objs, col)
        if name == "records":
            strip_hidden_record_faces(o)
        unwrap(o)
        JOINED[name] = (o, size, objs)
    # bake with the joined copies only (the originals would double every surface)
    HIDDEN[:] = [x for _, _, objs in JOINED.values() for x in objs]
    HIDDEN.extend(o for o in bpy.data.collections["Room"].all_objects if o.name.startswith("Sleeve_"))
    HIDDEN.extend(tree("Tonearm"))
    for o in HIDDEN:
        o.hide_render = True
    return {n: len(o.data.polygons) for n, (o, _, _) in JOINED.items()}


def bake_group(name):
    o, size, _ = JOINED[name]
    bake(name, o, size)
    return name


def finish():
    """Env map and glb (call after every bake_group)."""
    static = {x for _, _, objs in JOINED.values() for x in objs}
    for o in HIDDEN:
        o.hide_render = o in static  # the joined copies stand in for the static parts
    env_map()
    for o in static:
        o.hide_render = False
    export(bpy.data.collections["Web"])
    return {f: os.path.getsize(os.path.join(OUT, f)) for f in sorted(os.listdir(OUT))}


def run():
    prepare()
    for name in GROUPS:
        bake_group(name)
    return finish()


if __name__ != "lib":
    result = run()
