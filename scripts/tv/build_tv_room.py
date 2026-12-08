"""
The corner around the TV for /tv (JXSI TV, phase 3): another corner of the same
flat as the listening room on /music (same oak floor, plaster, window light),
with a low walnut TV bench, a VCR and tapes, a mushroom lamp, a rug, the snake
plant, the floor lamp and a framed test-card print.

    exec(open(r"F:/MAINHUB/scripts/tv/build_tv_room.py", encoding="utf8").read())
    shot("main")            # renders tv-3d/renders/room-main.png

Builds the TV (build_tv.py) and the collection "TVRoom" each run, plus "TVRig"
(lights, cameras TVCam_*). The web export is export_tv_web.py.
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

ROOT = r"F:/MAINHUB"
OUT = os.path.join(ROOT, "tv-3d", "renders")

T = {"__name__": "lib"}
exec(open(os.path.join(ROOT, "scripts/tv/build_tv.py"), encoding="utf8").read(), T)
R = {"__name__": "lib"}
exec(open(os.path.join(ROOT, "scripts/turntable/build_room.py"), encoding="utf8").read(), R)
RL = R["L"]  # the room script's own copy of the turntable helpers
box, lathe, cyl, empty, mesh_obj, principled, node = (RL[k] for k in ("box", "lathe", "cyl", "empty", "mesh_obj", "principled", "node"))
math_node, bump, obj_coords = RL["math_node"], RL["bump"], RL["obj_coords"]

# ---- the layout (world, metres) --------------------------------------------------
WALL_Y = 1.0
ROOM_X = 1.9
CEIL = 2.6
BENCH = dict(x=0.05, w=1.3, d=0.42, h=0.50, leg=0.14, t=0.025)
BENCH["y"] = WALL_Y - 0.04 - BENCH["d"] / 2
TV_AT = Vector((-0.14, BENCH["y"] - 0.02, BENCH["h"]))
TV_YAW = math.radians(-4)  # turned a little towards the sofa (the camera)
PRINT = dict(x=0.6, z=1.27, w=0.44, h=0.33)


def sock(socks, name, kind="RGBA"):
    return next(x for x in socks if x.name == name and x.type == kind)


# ---- materials -------------------------------------------------------------------
def mat_rug():
    """A flat-woven wool rug: muted terracotta, a darker border, fine weave."""
    m, nt, b = principled("Rug", Roughness=0.95, **{"Sheen Weight": 0.6, "Sheen Roughness": 0.5})
    tc = node(nt, "ShaderNodeTexCoord", (-1200, 200))
    sep = node(nt, "ShaderNodeSeparateXYZ", (-1000, 200))
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    # distance to the nearest edge (the rug object is 2.0 x 1.4, centred)
    ax = math_node(nt, "ABSOLUTE", sep.outputs["X"], None, (-800, 300))
    ay = math_node(nt, "ABSOLUTE", sep.outputs["Y"], None, (-800, 100))
    ex = math_node(nt, "SUBTRACT", 1.0, ax, (-650, 300))
    ey = math_node(nt, "SUBTRACT", 0.7, ay, (-650, 100))
    e = math_node(nt, "MINIMUM", ex, ey, (-500, 200))
    band = node(nt, "ShaderNodeValToRGB", (-350, 200))
    els = band.color_ramp.elements
    band.color_ramp.interpolation = "CONSTANT"
    els[0].position, els[0].color = 0.0, (0.16, 0.05, 0.025, 1)  # border
    els[1].position, els[1].color = 0.09, (0.42, 0.17, 0.08, 1)  # field
    for pos, col in ((0.06, (0.55, 0.4, 0.2, 1)), (0.075, (0.16, 0.05, 0.025, 1))):
        el = els.new(pos)
        el.color = col
    nt.links.new(e, band.inputs["Fac"])
    # weave: fine noise
    nz = node(nt, "ShaderNodeTexNoise", (-350, -100))
    nz.inputs["Scale"].default_value = 900.0
    nz.inputs["Detail"].default_value = 3.0
    var = node(nt, "ShaderNodeMix", (-100, 150), data_type="RGBA", blend_type="MULTIPLY")
    var.inputs[0].default_value = 0.35
    nt.links.new(band.outputs["Color"], sock(var.inputs, "A"))
    nt.links.new(nz.outputs["Color"], sock(var.inputs, "B"))
    nt.links.new(sock(var.outputs, "Result"), b.inputs["Base Color"])
    bump(nt, b, nz.outputs["Fac"], 0.4, 0.002)
    return m


def mat_testcard():
    """A print of a TV test card: seven colour bars over a short strip of grey steps."""
    m, nt, b = principled("TestCard", Roughness=0.5)
    uv = node(nt, "ShaderNodeTexCoord", (-1000, 200))
    sep = node(nt, "ShaderNodeSeparateXYZ", (-800, 200))
    nt.links.new(uv.outputs["UV"], sep.inputs[0])
    bars = node(nt, "ShaderNodeValToRGB", (-500, 300))
    bars.color_ramp.interpolation = "CONSTANT"
    cols = [(0.75, 0.75, 0.75), (0.75, 0.75, 0.0), (0.0, 0.75, 0.75), (0.0, 0.75, 0.0), (0.75, 0.0, 0.75), (0.75, 0.0, 0.0), (0.0, 0.0, 0.75)]
    els = bars.color_ramp.elements
    els[0].position, els[0].color = 0.0, (*cols[0], 1)
    els[1].position, els[1].color = 6 / 7, (*cols[6], 1)
    for i in range(1, 6):
        el = els.new(i / 7)
        el.color = (*cols[i], 1)
    nt.links.new(sep.outputs["X"], bars.inputs["Fac"])
    steps = node(nt, "ShaderNodeValToRGB", (-500, 0))
    steps.color_ramp.interpolation = "CONSTANT"
    se = steps.color_ramp.elements
    se[0].position, se[0].color = 0.0, (0.02, 0.02, 0.02, 1)
    se[1].position, se[1].color = 0.8, (0.85, 0.85, 0.85, 1)
    for i, v in enumerate((0.15, 0.32, 0.5, 0.68)):
        el = se.new(0.2 * (i + 1) - 0.0001 if i else 0.2)
        el.color = (v, v, v, 1)
    nt.links.new(sep.outputs["X"], steps.inputs["Fac"])
    low = math_node(nt, "LESS_THAN", sep.outputs["Y"], 0.22, (-500, -200))
    mix = node(nt, "ShaderNodeMix", (-200, 150), data_type="RGBA")
    nt.links.new(low, mix.inputs[0])
    nt.links.new(bars.outputs["Color"], sock(mix.inputs, "A"))
    nt.links.new(steps.outputs["Color"], sock(mix.inputs, "B"))
    nt.links.new(sock(mix.outputs, "Result"), b.inputs["Base Color"])
    return m


def mat_lcd():
    """The VCR's blue-green display (the digits glow)."""
    return principled("VcrDigits", **{"Base Color": (0.0, 0.02, 0.02, 1), "Emission Color": (0.25, 1.0, 0.85, 1), "Emission Strength": 3.0})[0]


def build_materials():
    M = R["build_materials"]()
    tvm = bpy.data.materials["TV_WalnutSide"]  # the TV's walnut (build_tv.py); the plain one is purged as unused
    M["walnut_h"] = T["walnut_variant"](tvm, "BenchWalnutH", (3.0, 90.0, 90.0), (1.0, 6.0, 6.0))  # grain along x on the top and front
    M["walnut_v"] = T["walnut_variant"](tvm, "BenchWalnutV", (90.0, 90.0, 3.0), (6.0, 6.0, 1.0))  # vertical grain on the doors and sides
    M["rug"] = mat_rug()
    M["testcard"] = mat_testcard()
    M["lcd"] = mat_lcd()
    M["vcr"] = principled("VcrBody", Metallic=0.5, Roughness=0.4, **{"Base Color": (0.02, 0.02, 0.022, 1)})[0]
    M["tape"] = principled("TapeBlack", Roughness=0.35, **{"Base Color": (0.012, 0.012, 0.012, 1)})[0]
    M["labels"] = [principled(f"TapeLabel{i}", Roughness=0.6, **{"Base Color": (*c, 1)})[0] for i, c in enumerate([(0.8, 0.78, 0.7), (0.75, 0.2, 0.08), (0.08, 0.25, 0.6), (0.85, 0.65, 0.1)])]
    M["chrome"] = bpy.data.materials["TT_Chrome"]
    M["black_gloss"] = bpy.data.materials["TT_BlackGloss"]
    M["glass_milk"] = principled("MilkGlass", Roughness=0.25, **{"Base Color": (0.9, 0.86, 0.8, 1), "Subsurface Weight": 0.6, "Subsurface Radius": (0.05, 0.04, 0.03), "Emission Color": (1.0, 0.75, 0.45, 1), "Emission Strength": 1.2})[0]
    M["frame"] = principled("FrameBlack", Roughness=0.4, **{"Base Color": (0.015, 0.015, 0.015, 1)})[0]
    M["mat_board"] = principled("MatBoard", Roughness=0.8, **{"Base Color": (0.82, 0.8, 0.75, 1)})[0]
    return M


# ---- parts -------------------------------------------------------------------------
def build_bench(M, root):
    x, y, w, d, h, leg, t = BENCH["x"], BENCH["y"], BENCH["w"], BENCH["d"], BENCH["h"], BENCH["leg"], BENCH["t"]
    wh, wv = [M["walnut_h"]], [M["walnut_v"]]
    box("BenchTop", (w, d, t), wh, (x, y, h - t / 2), root, bevel=0.004)
    box("BenchBottom", (w - 2 * t, d - 0.02, t), wh, (x, y + 0.01, leg + t / 2), root, bevel=0.002)
    inner = h - leg - 2 * t
    for sx in (-1, 1):
        box(f"BenchSide{sx}", (t, d, h - leg - t), wv, (x + sx * (w / 2 - t / 2), y, leg + (h - leg - t) / 2), root, bevel=0.003)
    box("BenchBack", (w - 2 * t, 0.012, h - leg - t), wh, (x, y + d / 2 - 0.006, leg + (h - leg - t) / 2), root, bevel=0)
    box("BenchDivider", (0.018, d - 0.03, inner), wv, (x + 0.0, y, leg + t + inner / 2), root, bevel=0.001)
    # the right half has a door with a brass knob; the left half is open (the VCR)
    dw = w / 2 - t - 0.009 - 0.006
    dx = x + 0.009 + 0.003 + dw / 2
    box("BenchDoor", (dw, 0.02, inner - 0.006), wv, (dx, y - d / 2 + 0.008, leg + t + inner / 2), root, bevel=0.002)
    lathe("BenchKnob", [(0, 0), (0.008, 0), (0.006, 0.012), (0.012, 0.02), (0.011, 0.026), (0, 0.027)], [M["brass"]], (dx - dw / 2 + 0.05, y - d / 2 - 0.002, leg + t + inner * 0.55), root, seg=32).rotation_euler = (math.radians(90), 0, 0)
    # splayed tapered legs with brass shoes, as the sideboard in the listening room
    for sx in (-1, 1):
        for sy in (-1, 1):
            base = Vector((x + sx * (w / 2 - 0.08), y + sy * (d / 2 - 0.07), 0))
            lg = lathe(f"BenchLeg{sx}{sy}", [(0, 0), (0.012, 0), (0.0125, 0.03), (0.019, leg - 0.004), (0.02, leg), (0, leg)], wv, base, root, seg=32)
            lg.rotation_euler = (math.radians(-sy * 7), math.radians(sx * 7), 0)
            lathe(f"BenchLegShoe{sx}{sy}", [(0, 0), (0.0132, 0), (0.0132, 0.03), (0, 0.03)], [M["brass"]], (0, 0, 0), lg, seg=32)
    return leg + t  # the floor of the compartments


def build_vcr(M, root, floor_z):
    """A VCR in the open compartment, its clock blinking 12:00, and some tapes."""
    cx = BENCH["x"] - BENCH["w"] / 4 - 0.04
    front = BENCH["y"] - BENCH["d"] / 2 + 0.03
    w, d, h = 0.43, 0.30, 0.09
    y = front + d / 2
    box("VcrBody", (w, d, h), [M["vcr"]], (cx, y, floor_z + 0.008 + h / 2), root, bevel=0.003)
    for sx in (-1, 1):
        cyl(f"VcrFoot{sx}", 0.012, 0.008, [M["rubber"] if "rubber" in M else M["black_metal"]], (cx + sx * (w / 2 - 0.04), front + 0.05, floor_z + 0.004), root, seg=24)
    fz = floor_z + 0.008 + h / 2
    # the cassette flap, display, buttons
    box("VcrFlap", (0.2, 0.002, 0.03), [M["black_gloss"]], (cx - 0.07, front - 0.0005, fz + 0.012), root, bevel=0.001)
    box("VcrDisplay", (0.08, 0.002, 0.022), [M["black_gloss"]], (cx + 0.12, front - 0.0005, fz + 0.012), root, bevel=0.0008)
    T["text"]("VcrClock", "12:00", 0.014, (cx + 0.12, front - 0.0018, fz + 0.012), M["lcd"], root)
    for i in range(5):
        box(f"VcrButton{i}", (0.022, 0.004, 0.007), [M["vcr"]], (cx + 0.035 + i * 0.03 - 0.06, front - 0.001, fz - 0.022), root, bevel=0.001)
    T["text"]("VcrLogo", "JXSI  VIDEO", 0.0065, (cx - 0.17, front - 0.0012, fz - 0.022), M["mat_board"], root, align="LEFT")
    # tapes standing on the right of it, spines to the front
    tx = cx + w / 2 + 0.02
    for i in range(4):
        tw, td, th = 0.026, 0.104, 0.188
        tape = box(f"VhsTape{i}", (tw, td, th), [M["tape"]], (tx + i * (tw + 0.002), front + td / 2 + 0.005, floor_z + th / 2), root, bevel=0.0015)
        tape.rotation_euler.y = math.radians(-6 if i == 3 else 0)
        box(f"VhsLabel{i}", (tw - 0.006, 0.001, th * 0.6), [M["labels"][i]], (tx + i * (tw + 0.002), front + 0.0045, floor_z + th / 2 + 0.01), root, bevel=0)


def build_table_lamp(M, root):
    """A small mushroom lamp on the bench, warm and dim."""
    x, y, z = BENCH["x"] + 0.46, BENCH["y"] + 0.04, BENCH["h"]
    lathe("TableLampBase", [(0, 0), (0.05, 0), (0.05, 0.006), (0.018, 0.02), (0.014, 0.14), (0, 0.14)], [M["mat_board"]], (x, y, z), root, seg=64)
    lathe("TableLampShade", [(0, 0.24), (0.06, 0.232), (0.1, 0.205), (0.118, 0.17), (0.12, 0.145), (0.105, 0.14), (0.06, 0.15), (0, 0.155), (0, 0.24)], [M["glass_milk"]], (x, y, z), root, seg=96, angle=40)
    li = bpy.data.lights.new("TableLampBulb", "POINT")
    li.energy = 9
    li.color = (1.0, 0.66, 0.36)
    li.shadow_soft_size = 0.04
    o = bpy.data.objects.new("TableLampBulb", li)
    o.location = (x, y, z + 0.175)
    bpy.data.collections["TVRoom"].objects.link(o)


def build_remote(M, root):
    x, y, z = BENCH["x"] + 0.24, BENCH["y"] - 0.1, BENCH["h"]
    rem = box("Remote", (0.05, 0.17, 0.018), [M["vcr"]], (x, y, z + 0.009), root, bevel=0.005, seg=4)
    rem.rotation_euler.z = math.radians(18)
    for i in range(3):
        for j in range(3):
            cyl(f"RemoteKey{i}{j}", 0.004, 0.003, [M["mat_board"] if i else M["labels"][1]], ((j - 1) * 0.013, -0.035 + i * 0.018, 0.009), rem, seg=16, bevel=0.001)


def build_print(M, root):
    x, z, w, h = PRINT["x"], PRINT["z"], PRINT["w"], PRINT["h"]
    y = WALL_Y - 0.012
    box("FrameBack", (w + 0.06, 0.02, h + 0.06), [M["frame"]], (x, y, z), root, bevel=0.003)
    box("FrameMat", (w + 0.03, 0.002, h + 0.03), [M["mat_board"]], (x, y - 0.0105, z), root, bevel=0)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new((x + sx * w / 2, y - 0.012, z + sz * h / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm.faces.new(vs)
    for lp, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = c
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if f.normal.y > 0:
        f.normal_flip()
    mesh_obj("FramePrint", bm, [M["testcard"]], parent=root)


def build_rug(M, root):
    box("Rug", (2.0, 1.4, 0.008), [M["rug"]], (BENCH["x"], 0.15, 0.004), root, bevel=0.003)


def build_rig():
    col = bpy.data.collections.get("TVRig")
    if col:
        for o in list(col.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(col)
    col = bpy.data.collections.new("TVRig")
    bpy.context.scene.collection.children.link(col)

    def area(name, loc, rot, size, energy, color):
        li = bpy.data.lights.new(name, "AREA")
        li.shape = "RECTANGLE"
        li.size, li.size_y = size
        li.energy = energy
        li.color = color
        o = bpy.data.objects.new(name, li)
        o.location = loc
        o.rotation_euler = rot
        o.visible_camera = False
        col.objects.link(o)

    win = R["WIN"]
    area("WindowLight", (-ROOM_X - 0.3, win["y"], win["z"]), (0, math.radians(-90), 0), (win["w"], win["h"]), 240, (0.78, 0.86, 1.0))
    area("RoomFill", (0.3, -2.6, 1.8), (math.radians(70), 0, 0), (2.0, 1.0), 28, (1.0, 0.93, 0.85))
    screen = TV_AT + Vector((T["SCREEN_AT"].x, T["GLASS_Y"], T["SCREEN_AT"].z))
    cams = {
        # the web scene's two views: the corner, and close in front of the set for watching
        "main": ((0.3, -1.45, 1.0), (-0.08, 0.62, 0.78), 32, 8.0),
        "watch": ((-0.15, -0.42, screen.z + 0.02), (screen.x - 0.01, screen.y, screen.z), 35, 11.0),
        "vcr": ((0.05, -0.3, 0.42), (-0.3, 0.6, 0.3), 45, 5.6),
        "wide": ((0.9, -2.6, 1.4), (-0.1, 0.6, 0.8), 28, 8.0),
    }
    for name, (pos, target, focal, fstop) in cams.items():
        cam = bpy.data.cameras.new("TVCam_" + name)
        cam.lens = focal
        cam.clip_start = 0.02
        cam.dof.use_dof = True
        cam.dof.aperture_fstop = fstop
        cam.dof.focus_distance = (Vector(target) - Vector(pos)).length
        o = bpy.data.objects.new("TVCam_" + name, cam)
        o.location = pos
        o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        col.objects.link(o)


def exclude(name, on):
    lc = bpy.context.view_layer.layer_collection.children.get(name)
    if lc:
        lc.exclude = on


def build():
    T["build"]()  # the TV (its own collection "TV")
    tv = bpy.data.objects["TV"]
    tv.location = TV_AT
    tv.rotation_euler = (0, 0, TV_YAW)
    # the room: the listening room's materials and parts, in the collection "TVRoom"
    for k, v in (("WALL_Y", WALL_Y), ("ROOM_X", ROOM_X), ("CEIL", CEIL)):
        R[k] = v
    R["WIN"] = dict(y=-0.3, z=1.3, w=1.0, h=1.45)
    RL["COL"] = "TVRoom"
    RL["reset"]()
    T["L"]["COL"] = "TVRoom"  # the print helper (text) of build_tv.py links there too
    M = build_materials()
    M["rubber"] = bpy.data.materials["TT_Rubber"]
    root = empty("TVRoom")
    R["build_shell"](M, root)
    floor_z = build_bench(M, root)
    build_vcr(M, root, floor_z)
    build_table_lamp(M, root)
    build_remote(M, root)
    build_print(M, root)
    build_rug(M, root)
    R["build_plant"](M, root, at=(-1.02, 0.66))
    R["build_lamp"](M, root, at=(1.32, 0.55), col="TVRoom")
    build_rig()
    exclude("Studio", True)
    return {"room": len(bpy.data.collections["TVRoom"].all_objects), "tv": len(bpy.data.collections["TV"].all_objects)}


def shot(name, samples=384, pct=100, screen=False):
    s = bpy.context.scene
    exclude("Studio", True)
    exclude("Web", True)  # the baked copies overlap the room
    s.render.engine = "CYCLES"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = 1600, 1000
    s.render.resolution_percentage = pct
    s.view_settings.view_transform = "AgX"
    try:
        s.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    s.camera = bpy.data.objects["TVCam_" + name]
    w = s.world or bpy.data.worlds.new("World")
    s.world = w
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.6, 0.75, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.15
    glass = next(n for n in bpy.data.materials["TV_Glass"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    glass.inputs["Emission Strength"].default_value = 2.2 if screen else 0.0
    led = next(n for n in bpy.data.materials["TV_Led"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    led.inputs["Emission Strength"].default_value = 6.0 if screen else 0.0
    os.makedirs(OUT, exist_ok=True)
    s.render.filepath = os.path.join(OUT, f"room-{name}{'-on' if screen else ''}.png")
    bpy.ops.render.render(write_still=True)
    return s.render.filepath


if __name__ != "lib":
    result = build()
