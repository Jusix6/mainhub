"""
The TV corner for the web (/tv, JXSI TV phase 3), like export_web.py for /music,
whose bake helpers it reuses: static parts joined per group, light baked into one
texture each (tv-3d/web/bake-*.png), an env map from in front of the screen for
everything that keeps its own material, and room.glb with the two web cameras.

    blender -b --python export_tv_web.py      # builds the room, bakes, exports, renders the poster
    npm run tv:room                           # → src/assets/tv/room/ (WebP, slim glb)

Kept apart (not baked, own material): the glass, both knobs, the power button and
its LED, the antenna, and the empty TV_ScreenRect (custom props width/height/radius:
the page fits the YouTube player there).
"""
import fnmatch
import math
import os

import bpy

ROOT = r"F:/MAINHUB"

B = {"__name__": "lib"}
exec(open(os.path.join(ROOT, "scripts/tv/build_tv_room.py"), encoding="utf8").read(), B)
E = {"__name__": "lib", "NO_ROOM": True}
exec(open(os.path.join(ROOT, "scripts/turntable/export_web.py"), encoding="utf8").read(), E)

E["OUT"] = OUT = os.path.join(ROOT, "tv-3d", "web")
E["g"] = B  # render_setup() calls g["exclude"]
E["GROUPS"] = {
    "floor": (["Floor", "Rug"], 2048),
    "walls": (["BackWall", "LeftWall*", "RightWall", "Baseboard*", "Window*"], 2048),
    "bench": (["Bench*"], 2048),
    "vcr": (["Vcr*", "Vhs*", "tree:Remote"], 1024),
    "decor": (["TableLamp*", "Lamp*", "Plant*", "Frame*"], 2048),
    "tv": (["TV_Cabinet", "TV_Fascia", "TV_Surround", "TV_Inside", "TV_Back", "TV_Vent*", "TV_Foot*",
            "TV_Brand", "TV_Model", "TV_Panel", "TV_Ch*", "TV_Label*", "TV_VolDot*", "TV_Grille"], 2048),
}
E["DYNAMIC_TREES"] = ["TV_Glass", "TV_KnobChannel", "TV_KnobVolume", "TV_PowerButton", "TV_PowerLed", "TV_Antenna", "TV_ScreenRect"]
E["SKIP"] = {"Ceiling", "TV_ScreenCutter"}
WEB_CAMERAS = ("TVCam_main", "TVCam_watch")


def members(patterns):
    dyn = E["dynamic_objects"]()
    pool = list(bpy.data.collections["TVRoom"].all_objects) + list(bpy.data.collections["TV"].all_objects)
    found = []
    for p in patterns:
        objs = E["tree"](p[5:]) if p.startswith("tree:") else [o for o in pool if fnmatch.fnmatchcase(o.name, p)]
        for o in objs:
            if o.type in {"MESH", "CURVE", "FONT"} and o.name not in E["SKIP"] and o not in dyn and o not in found:
                found.append(o)
    return found


def env_map():
    """A 360° picture of the corner from just in front of the screen: the reflections in the glass and knobs."""
    s = bpy.context.scene
    hide = list(bpy.data.collections["TV"].all_objects) + [bpy.data.objects["tv"]]
    was = {o.name: o.hide_render for o in hide}  # the boolean cutter stays hidden afterwards
    for o in hide:
        o.hide_render = True
    cam = bpy.data.cameras.new("EnvCam")
    cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    co = bpy.data.objects.new("EnvCam", cam)
    at = bpy.data.objects["TV_ScreenRect"].matrix_world.translation
    co.location = (at.x, at.y - 0.25, at.z)
    co.rotation_euler = (math.radians(90), 0, math.radians(-90))  # looks along +X, up = Z (as on /music)
    s.collection.objects.link(co)
    old = s.camera, s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage, s.render.image_settings.file_format
    s.camera = co
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 512, 256, 100
    s.render.image_settings.file_format = "HDR"
    s.view_settings.view_transform = "Standard"
    s.render.filepath = os.path.join(OUT, "env.hdr")
    bpy.ops.render.render(write_still=True)
    s.camera, s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage, s.render.image_settings.file_format = old
    s.view_settings.view_transform = "AgX"
    bpy.data.objects.remove(co, do_unlink=True)
    for o in hide:
        o.hide_render = was[o.name]


def export(col):
    drop_orig_uvs()
    keep = set(col.all_objects) | E["dynamic_objects"]() | {bpy.data.objects["TV"]}
    keep |= {bpy.data.objects[n] for n in WEB_CAMERAS}
    for o in bpy.context.view_layer.objects:
        o.select_set(o in keep)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "room.glb"),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_cameras=True,
        export_lights=False,
        export_extras=True,  # TV_ScreenRect's width/height/radius
        export_image_format="NONE",
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
    )


def joined_copy(name, objs, col):
    """export_web.joined_copy(), but each part's own UVs survive as "Orig", the render
    UVs for the bake (the test card and the plant's bands are drawn in UV space).
    The fresh "UVMap" is the active one, the one the bake writes into."""
    dg = bpy.context.evaluated_depsgraph_get()
    parts = []
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
        me.transform(o.matrix_world)
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        if me.uv_layers:
            me.uv_layers[0].name = "Orig"
        else:
            me.uv_layers.new(name="Orig")
        c = bpy.data.objects.new(o.name + "_w", me)
        col.objects.link(c)
        parts.append(c)
    with bpy.context.temp_override(active_object=parts[0], object=parts[0], selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    o = parts[0]
    o.name = o.data.name = name
    uv = o.data.uv_layers.new(name="UVMap")
    o.data.uv_layers["Orig"].active_render = True
    o.data.uv_layers.active = uv
    return o


def drop_orig_uvs():
    """Before the glb: only the bake UVs go to the web (TEXCOORD_0)."""
    for o, _, _ in E["JOINED"].values():
        if "Orig" in o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers["Orig"])
        o.data.uv_layers["UVMap"].active_render = True


def prepare(samples):
    """export_web.prepare() without the music room's sleeves and tonearm."""
    os.makedirs(OUT, exist_ok=True)
    E["render_setup"](samples)
    col = E["web_collection"]()
    E["JOINED"].clear()
    for name, (patterns, size) in E["GROUPS"].items():
        objs = members(patterns)
        o = joined_copy(name, objs, col)
        # the boolean's hole walls (fascia) take the cutter's slot, which has no material
        first = next(m for m in o.data.materials if m)
        for i, m in enumerate(o.data.materials):
            if m is None:
                o.data.materials[i] = first
        E["unwrap"](o)
        E["JOINED"][name] = (o, size, objs)
    E["HIDDEN"][:] = [x for _, _, objs in E["JOINED"].values() for x in objs]
    for o in E["HIDDEN"]:
        o.hide_render = True
    return {n: len(o.data.polygons) for n, (o, _, _) in E["JOINED"].items()}


E["members"], E["env_map"], E["export"] = members, env_map, export


def render_poster():
    """The page's poster (screen off; shot() leaves the "Web" copies out). The boolean
    cutter must stay hidden, or it covers the tube in white."""
    bpy.data.objects["TV_ScreenCutter"].hide_render = True
    return B["shot"]("main")


def run(samples=None):
    """Builds the corner, bakes every group, writes env map and glb, renders the poster (screen off)."""
    for name in ("Cube", "Light", "Camera"):
        if name in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    B["build"]()
    # the bakes see the set switched off
    for mat, inp in (("TV_Glass", 0.0), ("TV_Led", 0.0)):
        n = next(n for n in bpy.data.materials[mat].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        n.inputs["Emission Strength"].default_value = inp
    print("PREPARED", prepare(samples or E["SAMPLES"]), flush=True)
    for name in E["GROUPS"]:
        E["bake_group"](name)
        print("BAKED", name, flush=True)
    files = E["finish"]()
    poster = render_poster()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "tv-3d", "tv.blend"))
    return files, poster


if __name__ != "lib":
    import sys

    if "--poster" in sys.argv:  # only the poster again, from the saved tv-3d/tv.blend
        render_poster()
        raise SystemExit
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    result = run(int(args[0]) if args else None)  # `-- 64` for a quick test
