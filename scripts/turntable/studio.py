"""
A photo studio for approval renders of the turntable (not part of the web scene).

    exec(open(r"F:/MAINHUB/scripts/turntable/studio.py").read())
    shot("hero")            # renders music-3d/renders/hero.png

Rebuilds the collection "Studio": a cyclorama, three soft lights and one camera
per shot. Cycles on the GPU (OptiX), AgX.
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

STUDIO = "Studio"
OUT = r"F:/MAINHUB/music-3d/renders"

SHOTS = {
    # name: (camera position, target, focal length mm, f-stop or None)
    "hero": ((0.62, -0.78, 0.52), (0.0, -0.01, 0.105), 55, 11.0),
    "front": ((0.0, -0.95, 0.32), (0.0, 0.0, 0.11), 70, 8.0),
    "top": ((0.0, -0.001, 1.05), (0.0, 0.0, 0.10), 45, None),
    "arm": ((0.40, -0.36, 0.26), (0.14, -0.12, 0.148), 85, 16.0),
    "headshell": ((0.25, -0.30, 0.20), (0.145, -0.165, 0.147), 100, 16.0),
    "platter": ((-0.42, -0.36, 0.20), (-0.17, -0.11, 0.125), 90, 11.0),
    "pivot": ((0.33, -0.05, 0.235), (0.15, 0.07, 0.15), 100, 16.0),
}


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def reset():
    col = bpy.data.collections.get(STUDIO)
    if col:
        for o in list(col.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(col)
    for o in list(bpy.context.scene.collection.objects):
        if o.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(o, do_unlink=True)
    col = bpy.data.collections.new(STUDIO)
    bpy.context.scene.collection.children.link(col)
    return col


def cyclorama(col):
    prof = [(y, 0.0) for y in (-4.0, -1.0, 0.0, 1.0, 1.6)]
    for i in range(1, 13):
        a = i / 12 * math.pi / 2
        prof.append((1.6 + math.sin(a) * 1.2, 1.2 - math.cos(a) * 1.2))
    prof.append((2.8, 4.0))
    bm = bmesh.new()
    left = [bm.verts.new((-4, y, z)) for y, z in prof]
    right = [bm.verts.new((4, y, z)) for y, z in prof]
    for i in range(len(prof) - 1):
        bm.faces.new((left[i], right[i], right[i + 1], left[i + 1]))
    me = bpy.data.meshes.new("Cyclorama")
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    m = bpy.data.materials.new("Studio_Backdrop")
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (0.032, 0.03, 0.029, 1)
    b.inputs["Roughness"].default_value = 0.55
    me.materials.append(m)
    o = bpy.data.objects.new("Cyclorama", me)
    col.objects.link(o)


def area(col, name, loc, target, size, energy, color=(1, 1, 1), shape="RECTANGLE"):
    li = bpy.data.lights.new(name, "AREA")
    li.shape = shape
    li.size, li.size_y = size
    li.energy = energy
    li.color = color
    o = bpy.data.objects.new(name, li)
    o.location = loc
    look_at(o, target)
    col.objects.link(o)
    return o


def setup():
    col = reset()
    cyclorama(col)
    area(col, "Key", (-0.9, -0.75, 1.05), (0, 0, 0.1), (1.3, 0.9), 85, (1.0, 0.95, 0.88))
    area(col, "Top", (0.1, 0.15, 1.35), (0, 0, 0.1), (1.0, 0.7), 14)
    area(col, "Rim", (0.9, 0.85, 0.45), (0, 0, 0.12), (1.6, 0.18), 140, (0.88, 0.93, 1.0))
    area(col, "Fill", (1.1, -0.6, 0.25), (0, 0, 0.12), (0.8, 0.8), 12)
    w = bpy.context.scene.world or bpy.data.worlds.new("World")
    bpy.context.scene.world = w
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.012, 0.012, 0.013, 1)
    bg.inputs["Strength"].default_value = 1.0
    for name, (pos, target, focal, fstop) in SHOTS.items():
        cam = bpy.data.cameras.new("Cam_" + name)
        cam.lens = focal
        cam.clip_start = 0.01
        if fstop:
            cam.dof.use_dof = True
            cam.dof.aperture_fstop = fstop
            cam.dof.focus_distance = (Vector(target) - Vector(pos)).length
        o = bpy.data.objects.new("Cam_" + name, cam)
        o.location = pos
        look_at(o, target)
        col.objects.link(o)

    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"
    s.cycles.samples = 384
    s.cycles.adaptive_threshold = 0.01
    s.cycles.use_denoising = True
    try:
        s.cycles.denoiser = "OPTIX"
    except TypeError:
        pass
    s.cycles.max_bounces = 12
    s.cycles.transmission_bounces = 12
    s.render.resolution_x, s.render.resolution_y = 1600, 1000
    s.render.resolution_percentage = 100
    s.view_settings.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "AgX - Punchy", "None"):
        try:
            s.view_settings.look = look
            break
        except TypeError:
            continue
    return {"cameras": list(SHOTS)}


def shot(name, samples=None, pct=100, cover=False):
    s = bpy.context.scene
    for o in bpy.data.objects:
        if o.name == "DustCoverShell" or o.name.startswith("Hinge"):
            o.hide_render = not cover
    s.camera = bpy.data.objects["Cam_" + name]
    if samples:
        s.cycles.samples = samples
    s.render.resolution_percentage = pct
    os.makedirs(OUT, exist_ok=True)
    s.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    return s.render.filepath


result = setup()
