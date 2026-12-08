"""
Builds the CRT television for /tv (JXSI TV, phase 2 of the TV plan) in Blender.

    exec(open(r"F:/MAINHUB/scripts/tv/build_tv.py", encoding="utf8").read())
    shot("hero")                 # approval render to tv-3d/renders/hero.png
    shot("front", screen=True)   # the same with a picture on the tube

or in the background (no Blender window needed):
    blender -b tv-3d/tv.blend --python-expr "exec(open(r'F:/MAINHUB/scripts/tv/build_tv.py').read()); shot('hero')"

Deletes and rebuilds the collection "TV" each run. Metres; a 1970s table set
with a 20-inch 4:3 tube in a walnut wrap, a control panel on the right and
rabbit-ear antennas. An original design (brand "JXSI").

Names the web scene uses later (phase 4/5):
    TV                 empty, on the floor under the middle of the set; -Y is the front
      TV_Glass         the curved tube face (noise / glow while no video plays)
      TV_ScreenRect    empty in the middle of the visible opening, facing -Y; custom props
                       width, height, radius (m): where the YouTube player goes
      TV_KnobChannel   origin on its axis; turns about its local Z (detents CHANNEL_ANGLES)
      TV_KnobVolume    the same
      TV_PowerButton   moves along +Y when pressed
      TV_PowerLed      its material "TV_Led" glows when on
      TV_Antenna       rabbit ears
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

ROOT = r"F:/MAINHUB"
OUT = os.path.join(ROOT, "tv-3d", "renders")
TT = os.path.join(ROOT, "scripts", "turntable", "build_turntable.py")
TEST_PICTURE = os.path.join(ROOT, "src", "assets", "projects", "frogtype", "level.png")

L = {"__name__": "lib"}
exec(open(TT, encoding="utf8").read(), L)
L["COL"] = "TV"
principled, node, bevel_mod, lathe, cyl, empty, mesh_obj = (L[k] for k in ("principled", "node", "bevel_mod", "lathe", "cyl", "empty", "mesh_obj"))
obj_coords, math_node, bump = L["obj_coords"], L["math_node"], L["bump"]

# ---- the layout (metres; x right, -y front, z up) -----------------------------------
FEET_H = 0.018
CAB = dict(w=0.70, h=0.47, d=0.32, t=0.02)  # the walnut wrap
CAB_Z = FEET_H + CAB["h"] / 2  # its middle
FRONT_Y = -CAB["d"] / 2
FASCIA_Y = FRONT_Y + 0.012  # front face of the dark front panel, set back into the wrap
SCREEN = dict(w=0.42, h=0.315, r=0.028)  # the visible picture, 4:3 (a 20-inch tube shows about this)
SCREEN_AT = Vector((-0.065, 0, FEET_H + 0.268))  # its middle (y is set by the glass)
SURROUND = 0.025  # the sloped frame from the front panel down to the glass
GLASS_R = 0.95  # radius of the tube face's curvature
GLASS_Y = FASCIA_Y + 0.024  # the apex of the glass
PANEL = dict(x=0.25, z=FEET_H + 0.255, w=0.11, h=0.37)  # brushed control panel
CHANNEL_ANGLES = (-45.0, 0.0, 45.0)  # knob angle (deg, clockwise from up) for channel 1, 2, 3


def bulge(x, z):
    """How far the tube face falls back from its apex at (x, z) from the screen middle."""
    return (x * x + z * z) / (2 * GLASS_R)


def rrect(w, h, r, seg=8):
    """Corner points of a rounded rectangle around (0, 0), counter-clockwise, as (x, z)."""
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def text(name, body, size, loc, mat, parent, align="CENTER", font=None):
    """Flat print on the front (faces -Y)."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.extrude = 0.00006
    cu.align_x = align
    cu.align_y = "CENTER"
    if font:
        cu.font = font
    o = L["link"](bpy.data.objects.new(name, cu), parent)
    o.location = loc
    o.rotation_euler = (math.radians(90), 0, 0)
    cu.materials.append(mat)
    return o


# ---- materials -------------------------------------------------------------------
def walnut_variant(base, name, streak, figure):
    """The turntable's walnut with the grain along another axis."""
    m = base.copy()
    m.name = "TV_" + name
    for n in m.node_tree.nodes:
        if n.type == "MAPPING":
            sc = tuple(round(v, 2) for v in n.inputs["Scale"].default_value)
            if sc == (3.0, 3.0, 90.0):
                n.inputs["Scale"].default_value = streak
            elif sc == (1.0, 1.0, 6.0):
                n.inputs["Scale"].default_value = figure
    return m


def mat_glass():
    """The tube face: dark grey-green phosphor behind thick glass, glossy. `TV_Picture` (an
    image node) and `TV_Glow` (emission strength) light it up for the renders with a picture."""
    m, nt, b = principled("TubeGlass", Roughness=0.035, **{"Base Color": (0.018, 0.022, 0.02, 1), "Coat Weight": 1.0, "Coat Roughness": 0.015, "Coat IOR": 1.52})
    m.name = "TV_Glass"
    uv = node(nt, "ShaderNodeUVMap", (-700, -200))
    img = node(nt, "ShaderNodeTexImage", (-450, -200), image=bpy.data.images.load(TEST_PICTURE, check_existing=True))
    img.name = "TV_Picture"
    img.extension = "CLIP"
    # a 16:9 video on the 4:3 tube: letterboxed, as the YouTube player will show it
    box = node(nt, "ShaderNodeMapping", (-600, -50))
    box.inputs["Location"].default_value = (0, -0.125 / 0.75, 0)
    box.inputs["Scale"].default_value = (1, 1 / 0.75, 1)
    nt.links.new(uv.outputs["UV"], box.inputs["Vector"])
    nt.links.new(box.outputs["Vector"], img.inputs["Vector"])
    # scan lines: the picture is drawn in lines, darker between them
    sep = node(nt, "ShaderNodeSeparateXYZ", (-450, -450))
    nt.links.new(uv.outputs["UV"], sep.inputs[0])
    lines = math_node(nt, "MULTIPLY", sep.outputs["Y"], 2 * math.pi * 240, (-300, -450))
    s = math_node(nt, "SINE", lines, None, (-150, -450))
    k = math_node(nt, "MULTIPLY_ADD", s, 0.18, (0, -450))
    nt.nodes[-1].inputs[2].default_value = 0.82
    mix = node(nt, "ShaderNodeMix", (150, -250), data_type="RGBA", blend_type="MULTIPLY")
    mix.inputs[0].default_value = 1.0
    sock = lambda socks, n_: next(x for x in socks if x.name == n_ and x.type == "RGBA")
    nt.links.new(img.outputs["Color"], sock(mix.inputs, "A"))
    nt.links.new(k, sock(mix.inputs, "B"))
    nt.links.new(sock(mix.outputs, "Result"), b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 0.0
    b.label = "TV_Glow"
    return m


def mat_perforated():
    """Speaker grille: brushed aluminium with a grid of round holes."""
    m = L["mat_brushed"]("GrilleAlu", color=(0.62, 0.62, 0.62), rough=0.38)
    m.name = "TV_Grille"
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = node(nt, "ShaderNodeTexCoord", (-1300, 600))
    mp = node(nt, "ShaderNodeMapping", (-1100, 600))
    mp.inputs["Scale"].default_value = (1 / 0.0045, 1, 1 / 0.0045)  # 4.5 mm pitch
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    sep = node(nt, "ShaderNodeSeparateXYZ", (-900, 600))
    nt.links.new(mp.outputs[0], sep.inputs[0])
    fx = math_node(nt, "FRACT", sep.outputs["X"], None, (-700, 700))
    fz = math_node(nt, "FRACT", sep.outputs["Z"], None, (-700, 500))
    dx = math_node(nt, "SUBTRACT", fx, 0.5, (-550, 700))
    dz = math_node(nt, "SUBTRACT", fz, 0.5, (-550, 500))
    comb = node(nt, "ShaderNodeCombineXYZ", (-400, 600))
    nt.links.new(dx, comb.inputs[0])
    nt.links.new(dz, comb.inputs[2])
    ln = node(nt, "ShaderNodeVectorMath", (-250, 600), operation="LENGTH")
    nt.links.new(comb.outputs[0], ln.inputs[0])
    hole = math_node(nt, "LESS_THAN", ln.outputs["Value"], 0.3, (-100, 600))
    # holes: black and rough (the dark inside of the cabinet)
    inv = math_node(nt, "SUBTRACT", 1.0, hole, (50, 650))
    col = node(nt, "ShaderNodeMix", (200, 700), data_type="RGBA", blend_type="MULTIPLY")
    col.inputs[0].default_value = 1.0
    sock = lambda socks, n_: next(x for x in socks if x.name == n_ and x.type == "RGBA")
    sock(col.inputs, "A").default_value = b.inputs["Base Color"].default_value
    val = node(nt, "ShaderNodeCombineColor", (50, 500))
    for i in range(3):
        nt.links.new(inv, val.inputs[i])
    nt.links.new(val.outputs[0], sock(col.inputs, "B"))
    nt.links.new(sock(col.outputs, "Result"), b.inputs["Base Color"])
    met = math_node(nt, "MULTIPLY", inv, 1.0, (200, 450))
    nt.links.new(met, b.inputs["Metallic"])
    return m


def build_materials():
    tt = L["build_materials"]()
    M = {k: tt[k] for k in ("chrome", "black_ano", "black_gloss", "rubber", "knurl", "knurl_black", "alu_polish")}
    base = tt["walnut"]
    M["walnut_side"] = walnut_variant(base, "WalnutSide", (3.0, 3.0, 90.0), (1.0, 1.0, 6.0))  # grain runs front to back
    M["walnut_top"] = walnut_variant(base, "WalnutTop", (90.0, 3.0, 3.0), (6.0, 1.0, 1.0))
    M["panel"] = L["mat_brushed"]("PanelAlu", color=(0.72, 0.72, 0.71), rough=0.32)
    M["fascia"], nt, b = principled("Fascia", Roughness=0.42, **{"Base Color": (0.022, 0.021, 0.02, 1)})
    nz = node(nt, "ShaderNodeTexNoise", (-300, -250))
    nz.inputs["Scale"].default_value = 3000.0
    bump(nt, b, nz.outputs["Fac"], 0.08, 0.00002)
    M["surround"] = principled("Surround", Roughness=0.7, **{"Base Color": (0.012, 0.012, 0.012, 1)})[0]
    M["back"], nt, b = principled("BackShell", Roughness=0.6, **{"Base Color": (0.011, 0.0095, 0.0085, 1)})
    nz = node(nt, "ShaderNodeTexNoise", (-300, -250))
    nz.inputs["Scale"].default_value = 1800.0
    bump(nt, b, nz.outputs["Fac"], 0.12, 0.00003)
    M["glass"] = mat_glass()
    M["grille"] = mat_perforated()
    M["print_dark"] = principled("PrintDark", Roughness=0.5, **{"Base Color": (0.03, 0.03, 0.03, 1)})[0]
    M["print_light"] = principled("PrintLight", Roughness=0.45, **{"Base Color": (0.8, 0.79, 0.76, 1)})[0]
    M["led"] = principled("Led", Roughness=0.15, **{"Base Color": (0.25, 0.01, 0.01, 1), "Emission Color": (1.0, 0.08, 0.04, 1), "Emission Strength": 0.0, "Coat Weight": 1.0})[0]
    M["led"].name = "TV_Led"
    return M


# ---- parts -------------------------------------------------------------------------
def build_cabinet(M, root):
    w, h, d, t = CAB["w"], CAB["h"], CAB["d"], CAB["t"]
    # the walnut wrap: top, bottom and sides of a box, rounded along the depth
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.y) > 0.9], context="FACES")
    for f in bm.faces:
        f.material_index = 1 if abs(f.normal.z) > 0.9 else 0
    wrap = mesh_obj("TV_Cabinet", bm, [M["walnut_side"], M["walnut_top"]], (0, 0, CAB_Z), root)
    bevel_mod(wrap, 0.022, 8, angle=60)
    sol = wrap.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = t
    sol.offset = -1  # inwards (the faces point out)
    sol.use_even_offset = True
    edge = wrap.modifiers.new("EdgeBevel", "BEVEL")  # soft front and back edges of the veneer
    edge.width = 0.002
    edge.segments = 2
    edge.limit_method = "ANGLE"
    edge.angle_limit = math.radians(60)

    # the dark front panel, set back into the wrap, with the hole for the tube
    fw, fh = w - 2 * t - 0.002, h - 2 * t - 0.002
    fascia = L["box"]("TV_Fascia", (fw, 0.012, fh), [M["fascia"]], (0, FASCIA_Y + 0.006, CAB_Z), root, bevel=0.001, seg=2)
    hole_w, hole_h, hole_r = SCREEN["w"] + 2 * SURROUND, SCREEN["h"] + 2 * SURROUND, SCREEN["r"] + SURROUND
    bm = bmesh.new()
    pts = rrect(hole_w, hole_h, hole_r)
    a = [bm.verts.new((x, -0.05, z)) for x, z in pts]
    b = [bm.verts.new((x, 0.05, z)) for x, z in pts]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cutter = mesh_obj("TV_ScreenCutter", bm, [], (SCREEN_AT.x, FASCIA_Y, SCREEN_AT.z), root)
    cutter.hide_render = True
    cutter.hide_viewport = True
    cut = fascia.modifiers.new("Hole", "BOOLEAN")
    cut.object = cutter
    cut.solver = "EXACT"
    fascia.modifiers.move(fascia.modifiers.find("Hole"), 0)

    # the slope from the front panel down to the glass, hugging its curve
    outer = rrect(hole_w, hole_h, hole_r)
    inner = rrect(SCREEN["w"], SCREEN["h"], SCREEN["r"])
    bm = bmesh.new()
    ring_o = [bm.verts.new((x, FASCIA_Y + 0.0005, z)) for x, z in outer]
    ring_i = [bm.verts.new((x, GLASS_Y + bulge(x, z) - 0.0015, z)) for x, z in inner]
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((ring_o[i], ring_o[j], ring_i[j], ring_i[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:  # the slope faces the viewer
        if f.normal.y > 0:
            f.normal_flip()
    s = mesh_obj("TV_Surround", bm, [M["surround"]], (SCREEN_AT.x, 0, SCREEN_AT.z), root, angle=50)
    s.modifiers.new("Solidify", "SOLIDIFY").thickness = 0.002

    # the tube face: a grid, curved back from its apex, a little larger than the opening
    gw, gh = SCREEN["w"] + 0.03, SCREEN["h"] + 0.03
    nx, nz = 84, 64
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    grid = [[bm.verts.new(((i / nx - 0.5) * gw, 0, (k / nz - 0.5) * gh)) for i in range(nx + 1)] for k in range(nz + 1)]
    for row in grid:
        for v in row:
            v.co.y = GLASS_Y + bulge(v.co.x, v.co.z)
    for k in range(nz):
        for i in range(nx):
            f = bm.faces.new((grid[k][i], grid[k][i + 1], grid[k + 1][i + 1], grid[k + 1][i]))
            for lp in f.loops:
                # UV 0..1 across the visible opening (the picture fills it)
                lp[uv].uv = (lp.vert.co.x / SCREEN["w"] + 0.5, lp.vert.co.z / SCREEN["h"] + 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    mesh_obj("TV_Glass", bm, [M["glass"]], (SCREEN_AT.x, 0, SCREEN_AT.z), root, angle=80)
    # the dark inside behind it (seen at a slant through the gap)
    L["box"]("TV_Inside", (CAB["w"] - 0.06, 0.02, CAB["h"] - 0.06), [M["surround"]], (0, GLASS_Y + 0.08, CAB_Z), root, bevel=0)

    rect = empty("TV_ScreenRect", (SCREEN_AT.x, GLASS_Y, SCREEN_AT.z), root)
    rect["width"], rect["height"], rect["radius"] = SCREEN["w"], SCREEN["h"], SCREEN["r"]

    # the back: a tapering plastic shell over the tube's neck, with vent slots
    bm = bmesh.new()
    fwb, fhb, bwb, bhb, y0, y1 = w - 2 * t - 0.004, h - 2 * t - 0.004, 0.40, 0.29, d / 2 - 0.03, d / 2 + 0.17
    q0 = [bm.verts.new((sx * fwb / 2, y0, sz * fhb / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    q1 = [bm.verts.new((sx * bwb / 2, y1, sz * bhb / 2 - 0.02)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(q0[::-1])
    bm.faces.new(q1)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((q0[i], q0[j], q1[j], q1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    back = mesh_obj("TV_Back", bm, [M["back"]], (0, 0, CAB_Z), root)
    bevel_mod(back, 0.018, 6, angle=20)
    for i in range(7):  # vent slots on the slope of the top
        yy = y0 + 0.03 + i * 0.019
        zz = CAB_Z + (fhb / 2) + (bhb / 2 - 0.02 - fhb / 2) * ((yy - y0) / (y1 - y0))
        slot = L["box"](f"TV_Vent{i}", (0.22, 0.007, 0.004), [M["surround"]], (0, yy, zz + 0.0005), root, bevel=0.001, seg=2)
        slot.rotation_euler = (math.atan2(bhb / 2 - 0.02 - fhb / 2, y1 - y0), 0, 0)

    # feet
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(f"TV_Foot{sx}{sy}", 0.018, FEET_H, [M["rubber"]], (sx * (w / 2 - 0.06), sy * (d / 2 - 0.05), FEET_H / 2), root, seg=32, bevel=0.003)

    # brand under the picture
    text("TV_Brand", "JXSI", 0.022, (SCREEN_AT.x, FASCIA_Y - 0.0002, SCREEN_AT.z - SCREEN["h"] / 2 - SURROUND - 0.03), M["alu_polish"], root)
    text("TV_Model", "COLOUR  20", 0.0075, (SCREEN_AT.x + SCREEN["w"] / 2 + SURROUND, FASCIA_Y - 0.0002, SCREEN_AT.z - SCREEN["h"] / 2 - SURROUND - 0.03), M["print_light"], root, align="RIGHT")


def knob(name, r, depth, M, mat_cap, loc, root, fin=False):
    """A knob on the panel: a polished skirt and a knurled cap, axis along -Y (local Z)."""
    prof = [(0, 0), (r * 1.18, 0), (r * 1.18, depth * 0.18), (r * 1.05, depth * 0.24), (r, depth * 0.3), (r, depth * 0.92), (r * 0.94, depth), (0, depth)]
    k = lathe(name, prof, [mat_cap], loc, root, seg=96)
    k.rotation_euler = (math.radians(90), 0, 0)  # local +Z → world -Y (out of the panel)
    skirt = lathe(name + "Skirt", [(0, 0), (r * 1.2, 0), (r * 1.2, depth * 0.2), (r * 1.02, depth * 0.26), (0, depth * 0.26)], [M["alu_polish"]], (0, 0, 0.0002), k, seg=96)
    if fin:
        L["box"](name + "Fin", (r * 1.6, r * 0.32, depth * 0.55), [M["black_gloss"]], (0, 0, depth + depth * 0.2), k, bevel=0.003, seg=4)
        L["box"](name + "Pointer", (r * 0.06, r * 0.75, 0.0008), [M["print_light"]], (0, r * 0.42, depth * 1.48), k, bevel=0)
    else:
        L["box"](name + "Pointer", (r * 0.09, r * 0.55, 0.0008), [M["print_light"]], (0, r * 0.55, depth + 0.0003), k, bevel=0)
    return k


def build_panel(M, root):
    px, pz, pw, ph = PANEL["x"], PANEL["z"], PANEL["w"], PANEL["h"]
    py = FASCIA_Y - 0.0015
    L["box"]("TV_Panel", (pw, 0.003, ph), [M["panel"]], (px, py, pz), root, bevel=0.0012, seg=2)
    front = py - 0.0016
    # channel selector, with the numbers round it
    cz = pz + ph / 2 - 0.075
    k = knob("TV_KnobChannel", 0.024, 0.026, M, M["knurl_black"], (px, front, cz), root, fin=True)
    k.rotation_euler.y = math.radians(CHANNEL_ANGLES[0])  # channel 1 (world -Y axis: +Y rotation turns clockwise)
    for i, ang in enumerate(CHANNEL_ANGLES):
        a = math.radians(ang)
        text(f"TV_Ch{i + 1}", str(i + 1), 0.0085, (px + math.sin(a) * 0.041, front, cz + math.cos(a) * 0.041), M["print_dark"], root)
    text("TV_LabelChannel", "CHANNEL", 0.0052, (px, front, cz + 0.058), M["print_dark"], root)
    # volume
    vz = cz - 0.098
    v = knob("TV_KnobVolume", 0.016, 0.02, M, M["knurl"], (px, front, vz), root)
    v.rotation_euler.y = math.radians(-60)
    text("TV_LabelVolume", "VOLUME", 0.0052, (px, front, vz + 0.033), M["print_dark"], root)
    for i in range(9):  # scale dots
        a = math.radians(-135 + i * 33.75)
        L["cyl"](f"TV_VolDot{i}", 0.0009 + i * 0.00012, 0.0004, [M["print_dark"]], (px + math.sin(a) * 0.026, front, vz + math.cos(a) * 0.026), root, axis="Y", seg=12, bevel=0)
    # power: a push button and the light
    bz = vz - 0.062
    btn = L["box"]("TV_PowerButton", (0.036, 0.009, 0.015), [M["black_gloss"]], (px + 0.012, front - 0.0045, bz), root, bevel=0.0025, seg=4)
    btn["press"] = 0.005  # how far it goes in
    L["cyl"]("TV_PowerLed", 0.0032, 0.004, [M["led"]], (px - 0.03, front - 0.001, bz), root, axis="Y", seg=32, bevel=0.0008)
    text("TV_LabelPower", "POWER", 0.0052, (px, front, bz + 0.02), M["print_dark"], root)
    # speaker grille below
    gh = (bz - 0.03) - (pz - ph / 2 + 0.012)
    L["box"]("TV_Grille", (pw - 0.014, 0.002, gh), [M["grille"]], (px, front - 0.0002, pz - ph / 2 + 0.012 + gh / 2), root, bevel=0.0008, seg=2)


def build_antenna(M, root):
    top = FEET_H + CAB["h"]
    base_at = Vector((0.13, 0.06, top))
    ant = empty("TV_Antenna", base_at, root)
    lathe("TV_AntennaBase", [(0, 0), (0.042, 0), (0.042, 0.006), (0.036, 0.014), (0.02, 0.026), (0.012, 0.032), (0, 0.032)], [M["black_gloss"]], (0, 0, 0), ant, seg=64)
    for side, yaw in (("L", -1), ("R", 1)):
        arm = empty(f"TV_Ear{side}", (yaw * 0.006, 0, 0.03), ant)
        arm.rotation_euler = (math.radians(-12), math.radians(yaw * 34), 0)
        z = 0.0
        for i, (r, ln) in enumerate(((0.0038, 0.15), (0.003, 0.14), (0.0023, 0.13))):
            cyl(f"TV_Ear{side}{i}", r, ln, [M["chrome"]], (0, 0, z + ln / 2), arm, seg=24, bevel=0.0004)
            z += ln - 0.006
        L["cyl"](f"TV_Ear{side}Tip", 0.0042, 0.008, [M["chrome"]], (0, 0, z + 0.006), arm, seg=24, bevel=0.003)
    return ant


def build():
    for name in ("Cube", "Light", "Camera"):  # Blender's start-up scene
        if name in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    L["reset"]()
    M = build_materials()
    root = empty("TV")
    build_cabinet(M, root)
    build_panel(M, root)
    build_antenna(M, root)
    return {"objects": len(bpy.data.collections["TV"].all_objects)}


# ---- approval renders --------------------------------------------------------------
SHOTS = {
    # name: (camera position, target, focal length mm, f-stop or None)
    "hero": ((1.2, -1.85, 0.8), (0.0, 0.0, 0.4), 50, 9.0),
    "front": ((0.0, -2.3, 0.42), (0.0, 0.0, 0.42), 55, None),
    "panel": ((0.68, -0.95, 0.42), (0.25, -0.16, 0.29), 70, 14.0),
    "back": ((-1.05, 1.25, 0.85), (0.0, 0.08, 0.28), 45, 9.0),
    "screen": ((0.62, -1.25, 0.42), (0.0, -0.14, 0.27), 55, 11.0),
}


def studio():
    S = {"__name__": "lib"}
    src = open(os.path.join(ROOT, "scripts", "turntable", "studio.py"), encoding="utf8").read().replace("result = setup()", "")
    exec(src, S)
    col = S["reset"]()
    S["cyclorama"](col)
    a = S["area"]
    a(col, "Key", (-1.7, -1.5, 1.7), (0, 0, 0.3), (1.8, 1.3), 260, (1.0, 0.95, 0.88))
    a(col, "Top", (0.2, 0.3, 2.1), (0, 0, 0.3), (1.4, 1.0), 45)
    a(col, "Rim", (1.7, 1.6, 0.95), (0, 0, 0.3), (2.4, 0.3), 380, (0.88, 0.93, 1.0))
    a(col, "Fill", (1.9, -1.1, 0.45), (0, 0, 0.3), (1.1, 1.1), 40)
    S["SHOTS"] = SHOTS
    # the cameras and render settings of studio.setup(), with these shots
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
        S["look_at"](o, target)
        col.objects.link(o)
    s = bpy.context.scene
    w = s.world or bpy.data.worlds.new("World")
    s.world = w
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.012, 0.013, 1)
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"
    s.cycles.samples = 384
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 12
    s.render.resolution_x, s.render.resolution_y = 1600, 1000
    s.view_settings.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "None"):
        try:
            s.view_settings.look = look
            break
        except TypeError:
            continue


def shot(name, screen=False, samples=384):
    """Renders one approval shot; screen=True lights the tube with the test picture."""
    s = bpy.context.scene
    glass = bpy.data.materials["TV_Glass"].node_tree.nodes
    bsdf = next(n for n in glass if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Emission Strength"].default_value = 2.2 if screen else 0.0
    led = bpy.data.materials["TV_Led"].node_tree.nodes
    next(n for n in led if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value = 6.0 if screen else 0.0
    s.camera = bpy.data.objects["Cam_" + name]
    s.cycles.samples = samples
    os.makedirs(OUT, exist_ok=True)
    s.render.filepath = os.path.join(OUT, name + ("-on" if screen else "") + ".png")
    bpy.ops.render.render(write_still=True)
    return s.render.filepath


if __name__ != "lib":
    result = build()
    if "Studio" not in bpy.data.collections:
        studio()
