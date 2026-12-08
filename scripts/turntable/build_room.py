"""
The listening room for /music (phase C): a walnut sideboard with the turntable,
an amplifier and two speakers, an open compartment full of records, a picture
ledge on the wall with Jusi's records face out, a floor lamp, a plant, a window.

    exec(open(r"F:/MAINHUB/scripts/turntable/build_room.py").read())
    shot("room")            # music-3d/renders/room-room.png

Rebuilds the turntable (build_turntable.py, its helpers are reused) and the
collections "Room" and "RoomRig" (lights and cameras). Object names the web
scene will use: Turntable, Sleeve_<slug> (one per record on the ledge), Ledge.
"""
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

TT = r"F:/MAINHUB/scripts/turntable/build_turntable.py"
MUSIC = r"F:/MAINHUB/src/assets/music"
OUT = r"F:/MAINHUB/music-3d/renders"
L = {"__name__": "lib"}
exec(open(TT, encoding="utf8").read(), L)
lathe, box, cyl, principled, node = L["lathe"], L["box"], L["cyl"], L["principled"], L["node"]
mesh_obj, bevel_mod, obj_coords, math_node, bump, empty = L["mesh_obj"], L["bevel_mod"], L["obj_coords"], L["math_node"], L["bump"], L["empty"]

# ---- the layout (world, metres) --------------------------------------------------
WALL_Y = 1.0  # inner face of the back wall
ROOM_X = 2.2
CEIL = 2.7
SB = dict(w=1.8, d=0.46, leg=0.20, top=0.66, y=WALL_Y - 0.03 - 0.23)  # sideboard
SB_FRONT = SB["y"] - SB["d"] / 2
TT_AT = Vector((-0.25, SB["y"] - 0.005, SB["top"]))
LEDGE = dict(x=0.0, w=1.5, d=0.09, z=1.10, t=0.02)
SLEEVE = 0.314
SLEEVE_T = 0.0036
WIN = dict(y=-0.55, z=1.35, w=1.1, h=1.5)  # the window in the left wall


def records_newest_first():
    """The slugs of src/content/records/*.md (no drafts), newest first, as /music sorts them:
    the page fills the sleeves left to right in this order, so the poster has to match."""
    base = r"F:/MAINHUB/src/content/records"
    out = []
    for f in sorted(os.listdir(base)):
        if not f.endswith(".md"):
            continue
        text = open(os.path.join(base, f), encoding="utf8").read().split("---")[1]
        fields = dict(line.split(":", 1) for line in text.splitlines() if line and not line.startswith(" ") and ":" in line)
        if fields.get("draft", "").split("#")[0].strip() == "true":
            continue
        out.append((fields["date"].split("#")[0].strip(), f[:-3]))
    return [slug for _, slug in sorted(out, key=lambda x: x[0], reverse=True)]


RECORDS = records_newest_first()  # left to right on the ledge; more than 4 would overlap


def sock(socks, name, kind="RGBA"):
    return next(x for x in socks if x.name == name and x.type == kind)


# ---- materials ---------------------------------------------------------------------
def mat_oak_floor():
    m, nt, b = principled("OakFloor", Roughness=0.42, **{"Coat Weight": 0.15, "Coat Roughness": 0.25})
    tc, mp = obj_coords(nt)
    brick = node(nt, "ShaderNodeTexBrick", (-500, 200), offset=0.0, offset_frequency=1, squash=1.0, squash_frequency=1)
    for k, v in {"Scale": 1.0, "Mortar Size": 0.0018, "Mortar Smooth": 0.2, "Bias": 0.0, "Brick Width": 1.35, "Row Height": 0.165}.items():
        brick.inputs[k].default_value = v
    brick.inputs["Color1"].default_value = (0.78, 0.75, 0.72, 1)
    brick.inputs["Color2"].default_value = (1.12, 1.08, 1.02, 1)
    brick.inputs["Mortar"].default_value = (0.12, 0.09, 0.07, 1)
    # stagger the joints: every row shifts by the golden ratio of a plank length
    sep = node(nt, "ShaderNodeSeparateXYZ", (-650, 350))
    nt.links.new(mp.outputs[0], sep.inputs[0])
    row = math_node(nt, "FLOOR", math_node(nt, "DIVIDE", sep.outputs["Y"], 0.165, (-500, 450)), None, (-380, 450))
    shift = math_node(nt, "MULTIPLY", row, 1.35 * 0.618, (-260, 450))
    x = math_node(nt, "ADD", sep.outputs["X"], shift, (-140, 450))
    comb = node(nt, "ShaderNodeCombineXYZ", (-20, 350))
    nt.links.new(x, comb.inputs["X"])
    nt.links.new(sep.outputs["Y"], comb.inputs["Y"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Z"])
    nt.links.new(comb.outputs[0], brick.inputs["Vector"])
    # grain along x inside every plank
    _, mp2 = obj_coords(nt, scale=(4, 120, 4), loc=(-900, -200))
    grain = node(nt, "ShaderNodeTexNoise", (-500, -150))
    for k, v in {"Scale": 1.0, "Detail": 8.0, "Roughness": 0.6, "Distortion": 0.3}.items():
        grain.inputs[k].default_value = v
    nt.links.new(mp2.outputs[0], grain.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB", (-250, -150))
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.32, (0.13, 0.07, 0.032, 1)
    e[1].position, e[1].color = 0.7, (0.36, 0.22, 0.11, 1)
    nt.links.new(grain.outputs["Fac"], ramp.inputs["Fac"])
    mix = node(nt, "ShaderNodeMix", (50, 0), data_type="RGBA", blend_type="MULTIPLY")
    mix.inputs[0].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], sock(mix.inputs, "A"))
    nt.links.new(brick.outputs["Color"], sock(mix.inputs, "B"))
    nt.links.new(sock(mix.outputs, "Result"), b.inputs["Base Color"])
    h = math_node(nt, "ADD", brick.outputs["Fac"], grain.outputs["Fac"], (-50, -400))
    bump(nt, b, h, 0.15, 0.0008)
    return m


def mat_plaster():
    m, nt, b = principled("Plaster", Roughness=0.9, **{"Base Color": (0.36, 0.33, 0.29, 1)})
    nz = node(nt, "ShaderNodeTexNoise", (-400, -250))
    nz.inputs["Scale"].default_value = 40.0
    nz.inputs["Detail"].default_value = 10.0
    bump(nt, b, nz.outputs["Fac"], 0.08, 0.002)
    return m


def mat_sleeve_front(slug):
    """The printed cover on glossy-ish card, with ring wear where the record presses."""
    m, nt, b = principled("Cover_" + slug, Roughness=0.38, **{"Coat Weight": 0.25, "Coat Roughness": 0.3})
    img = bpy.data.images.load(os.path.join(MUSIC, slug, "cover.png"), check_existing=True)
    uv = node(nt, "ShaderNodeUVMap", (-700, 150))
    tex = node(nt, "ShaderNodeTexImage", (-450, 150), image=img)
    tex.interpolation = "Cubic"
    nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    # ring wear: a faint circle 300 mm across
    sub = node(nt, "ShaderNodeVectorMath", (-450, -200), operation="SUBTRACT")
    sub.inputs[1].default_value = (0.5, 0.5, 0)
    nt.links.new(uv.outputs["UV"], sub.inputs[0])
    ln = node(nt, "ShaderNodeVectorMath", (-300, -200), operation="LENGTH")
    nt.links.new(sub.outputs[0], ln.inputs[0])
    d = math_node(nt, "SUBTRACT", ln.outputs["Value"], 0.477, (-150, -200))
    a = math_node(nt, "ABSOLUTE", d, None, (0, -200))
    ring = math_node(nt, "LESS_THAN", a, 0.012, (100, -200))
    bump(nt, b, ring, 0.25, 0.0003, loc=(200, -300))
    return m


def build_materials():
    M = {}
    M["floor"] = mat_oak_floor()
    M["plaster"] = mat_plaster()
    M["ceiling"] = principled("Ceiling", Roughness=0.9, **{"Base Color": (0.7, 0.69, 0.66, 1)})[0]
    M["paint"] = principled("WhitePaint", Roughness=0.35, **{"Base Color": (0.72, 0.71, 0.68, 1)})[0]
    M["card"] = principled("Card", Roughness=0.7, **{"Base Color": (0.62, 0.6, 0.56, 1)})[0]
    M["brass"] = principled("Brass", Metallic=1.0, Roughness=0.25, **{"Base Color": (0.78, 0.6, 0.32, 1)})[0]
    M["black_metal"] = principled("BlackMetal", Metallic=0.6, Roughness=0.45, **{"Base Color": (0.02, 0.02, 0.02, 1)})[0]
    M["cone"] = principled("ConePaper", Roughness=0.9, **{"Base Color": (0.008, 0.008, 0.009, 1)})[0]
    M["baffle"] = principled("BafflePaint", Roughness=0.55, **{"Base Color": (0.012, 0.012, 0.013, 1)})[0]
    M["silk"] = principled("SilkDome", Roughness=0.6, **{"Base Color": (0.05, 0.05, 0.05, 1), "Sheen Weight": 0.4})[0]
    M["ceramic"] = principled("Ceramic", Roughness=0.55, **{"Base Color": (0.55, 0.52, 0.47, 1)})[0]
    M["soil"] = principled("Soil", Roughness=1.0, **{"Base Color": (0.03, 0.022, 0.015, 1)})[0]
    M["glow"] = principled("AmpDisplay", **{"Base Color": (0.02, 0.01, 0, 1), "Emission Color": (1.0, 0.55, 0.15, 1), "Emission Strength": 4.0})[0]
    M["spines"] = [
        principled(f"Spine{i}", Roughness=0.6, **{"Base Color": (*c, 1)})[0]
        for i, c in enumerate(
            [(0.02, 0.02, 0.02), (0.6, 0.57, 0.5), (0.3, 0.2, 0.12), (0.28, 0.03, 0.03), (0.03, 0.06, 0.15), (0.14, 0.16, 0.08), (0.45, 0.35, 0.1), (0.1, 0.1, 0.1)]
        )
    ]
    M["leaf"] = mat_leaf()
    M["shade"] = mat_shade()
    return M


def mat_leaf():
    """Sansevieria: dark green with lighter wavy cross bands, a yellow-green margin.
    UV u goes around the leaf (edges at 0, 0.5, 1), v is the height in metres."""
    m, nt, b = principled("SnakeLeaf", Roughness=0.38, **{"Coat Weight": 0.25, "Coat Roughness": 0.3, "Subsurface Weight": 0.04})
    uv = node(nt, "ShaderNodeUVMap", (-1100, 0))
    sep = node(nt, "ShaderNodeSeparateXYZ", (-900, 0))
    nt.links.new(uv.outputs["UV"], sep.inputs[0])
    # cross bands: a wave along the height, distorted so they zigzag
    wave = node(nt, "ShaderNodeTexWave", (-600, 250), wave_type="BANDS", bands_direction="Y")
    wave.inputs["Scale"].default_value = 15.0
    wave.inputs["Distortion"].default_value = 5.0
    wave.inputs["Detail"].default_value = 3.0
    nt.links.new(uv.outputs["UV"], wave.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB", (-350, 250))
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (0.018, 0.05, 0.02, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.09, 0.19, 0.07, 1)
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    # margin: near an edge, i.e. u*2 close to a whole number
    u2 = math_node(nt, "MULTIPLY", sep.outputs["X"], 2.0, (-700, -150))
    rn = math_node(nt, "ROUND", u2, None, (-550, -150))
    d = math_node(nt, "SUBTRACT", u2, rn, (-400, -150))
    a = math_node(nt, "ABSOLUTE", d, None, (-250, -150))
    edge = math_node(nt, "LESS_THAN", a, 0.09, (-100, -150))
    mix = node(nt, "ShaderNodeMix", (100, 100), data_type="RGBA")
    nt.links.new(edge, mix.inputs[0])
    nt.links.new(ramp.outputs["Color"], sock(mix.inputs, "A"))
    sock(mix.inputs, "B").default_value = (0.42, 0.42, 0.07, 1)
    nt.links.new(sock(mix.outputs, "Result"), b.inputs["Base Color"])
    return m


def mat_shade():
    """Linen lamp shade: lets warm light through."""
    m = bpy.data.materials.new("TT_LampShade")
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    out = node(nt, "ShaderNodeOutputMaterial", (500, 0))
    dif = node(nt, "ShaderNodeBsdfDiffuse", (0, 100))
    dif.inputs["Color"].default_value = (0.75, 0.68, 0.56, 1)
    tr = node(nt, "ShaderNodeBsdfTranslucent", (0, -100))
    tr.inputs["Color"].default_value = (1.0, 0.78, 0.52, 1)
    mix = node(nt, "ShaderNodeMixShader", (250, 0))
    mix.inputs[0].default_value = 0.55
    nt.links.new(dif.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m


# ---- geometry helpers ------------------------------------------------------------
def quad(name, pts, mats, parent=None):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts]
    bm.faces.new(vs)
    return mesh_obj(name, bm, mats, parent=parent)


def sleeve(name, mats, loc, rot, front_slot=0, back_slot=1, edge_slot=2):
    """A record sleeve, thin along local Y, front face = -Y, with planar UVs on both faces."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(SLEEVE, SLEEVE_T, SLEEVE), verts=bm.verts)
    bm.normal_update()
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.material_index = front_slot if f.normal.y < -0.9 else back_slot if f.normal.y > 0.9 else edge_slot
        for lp in f.loops:
            u = lp.vert.co.x / SLEEVE + 0.5
            lp[uv].uv = (u if f.normal.y <= 0 else 1 - u, lp.vert.co.z / SLEEVE + 0.5)
    o = mesh_obj(name, bm, mats, loc)
    o.rotation_euler = rot
    bevel_mod(o, 0.0007, 2)
    return o


# ---- parts -------------------------------------------------------------------------
def build_shell(M, root):
    quad("Floor", [(-ROOM_X, -3, 0), (ROOM_X, -3, 0), (ROOM_X, WALL_Y, 0), (-ROOM_X, WALL_Y, 0)], [M["floor"]], root)
    quad("BackWall", [(-ROOM_X, WALL_Y, 0), (ROOM_X, WALL_Y, 0), (ROOM_X, WALL_Y, CEIL), (-ROOM_X, WALL_Y, CEIL)], [M["plaster"]], root)
    y0, y1, z0, z1 = WIN["y"] - WIN["w"] / 2, WIN["y"] + WIN["w"] / 2, WIN["z"] - WIN["h"] / 2, WIN["z"] + WIN["h"] / 2
    for i, (ya, yb, za, zb) in enumerate(((-3, WALL_Y, 0, z0), (-3, WALL_Y, z1, CEIL), (-3, y0, z0, z1), (y1, WALL_Y, z0, z1))):
        quad(f"LeftWall{i}", [(-ROOM_X, ya, za), (-ROOM_X, yb, za), (-ROOM_X, yb, zb), (-ROOM_X, ya, zb)], [M["plaster"]], root)
    quad("RightWall", [(ROOM_X, WALL_Y, 0), (ROOM_X, -3, 0), (ROOM_X, -3, CEIL), (ROOM_X, WALL_Y, CEIL)], [M["plaster"]], root)
    quad("Ceiling", [(-ROOM_X, -3, CEIL), (-ROOM_X, WALL_Y, CEIL), (ROOM_X, WALL_Y, CEIL), (ROOM_X, -3, CEIL)], [M["ceiling"]], root)
    box("Baseboard", (2 * ROOM_X, 0.014, 0.08), [M["paint"]], (0, WALL_Y - 0.007, 0.04), root, bevel=0.002)
    box("BaseboardL", (0.014, 4.0, 0.08), [M["paint"]], (-ROOM_X + 0.007, WALL_Y - 2.0, 0.04), root, bevel=0.002)
    # the window in the left wall: frame, sill and a pane of light
    wy, wz, ww, wh = WIN["y"], WIN["z"], WIN["w"], WIN["h"]
    for i, (dy, dz, sy, sz) in enumerate(((0, wh / 2, ww + 0.1, 0.06), (0, -wh / 2, ww + 0.1, 0.06), (ww / 2, 0, 0.06, wh), (-ww / 2, 0, 0.06, wh), (0, 0, 0.04, wh))):
        box(f"WindowFrame{i}", (0.07, sy, sz), [M["paint"]], (-ROOM_X + 0.03, wy + dy, wz + dz), root, bevel=0.004)
    box("WindowSill", (0.16, ww + 0.2, 0.03), [M["paint"]], (-ROOM_X + 0.07, wy, wz - wh / 2 - 0.045), root, bevel=0.004)


def build_sideboard(M, root):
    w, d, y, top, leg = SB["w"], SB["d"], SB["y"], SB["top"], SB["leg"]
    wal = [L_MAT["walnut_h"]]
    walv = [L_MAT["walnut_v"]]
    t = 0.025
    box("SideboardTop", (w, d, t), wal, (0, y, top - t / 2), root, bevel=0.004)
    box("SideboardBottom", (w - 2 * t, d - 0.02, t), wal, (0, y + 0.01, leg + t / 2), root, bevel=0.002)
    for sx in (-1, 1):
        box(f"SideboardSide{sx}", (t, d, top - leg - t), walv, (sx * (w / 2 - t / 2), y, leg + (top - leg - t) / 2), root, bevel=0.003)
    box("SideboardBack", (w - 2 * t, 0.012, top - leg - t), wal, (0, y + d / 2 - 0.006, leg + (top - leg - t) / 2), root, bevel=0)
    inner_h = top - leg - 2 * t
    for sx in (-1, 1):
        box(f"SideboardDivider{sx}", (0.018, d - 0.03, inner_h), walv, (sx * 0.3, y + 0.0, leg + t + inner_h / 2), root, bevel=0.001)
        # doors with a black finger slot
        door_w = w / 2 - t - 0.3 - 0.006
        cx = sx * (0.3 + 0.009 + door_w / 2 + 0.003)
        door = box(f"SideboardDoor{sx}", (door_w, 0.02, inner_h - 0.006), walv, (cx, y - d / 2 + 0.008, leg + t + inner_h / 2), root, bevel=0.002)
        box(f"DoorPull{sx}", (0.012, 0.006, 0.14), [M["black_metal"]], (cx - sx * (door_w / 2 - 0.04), y - d / 2 - 0.0035, leg + t + inner_h * 0.6), root, bevel=0.002)
    # splayed tapered legs with brass shoes
    for sx in (-1, 1):
        for sy in (-1, 1):
            base = Vector((sx * (w / 2 - 0.09), y + sy * (d / 2 - 0.07), 0))
            lg = lathe(f"Leg{sx}{sy}", [(0, 0), (0.013, 0), (0.0135, 0.035), (0.021, leg - 0.004), (0.022, leg), (0, leg)], walv, base, root, seg=32)
            lg.rotation_euler = (math.radians(-sy * 7), math.radians(sx * 7), 0)
            lathe(f"LegShoe{sx}{sy}", [(0, 0), (0.0142, 0), (0.0142, 0.035), (0, 0.035)], [M["brass"]], (0, 0, 0), lg, seg=32)
    build_record_crate(M, root, leg + t)


def build_record_crate(M, root, floor_z):
    """The middle compartment: a row of records, spines out, the last ones leaning."""
    rnd = random.Random(7)
    bm = bmesh.new()
    x = -0.3 + 0.009 + 0.002
    n = 92
    mats = M["spines"] + [M["card"]]
    lean_from, lean_deg = n - 7, 11.0
    for i in range(n):
        t = SLEEVE_T + rnd.uniform(-0.0004, 0.0008)
        h = SLEEVE * rnd.uniform(0.995, 1.0)
        lean = 0.0
        if i >= lean_from:  # the last ones lean back against the upright ones
            lean = math.radians(lean_deg)
            if i == lean_from:
                x += SLEEVE * math.sin(lean)
        # bottom left corner of this sleeve sits at x; rotate about Y around it
        piv = Vector((x, SB["y"] + 0.05 + rnd.uniform(-0.006, 0.004), floor_z))
        mat = Matrix.Translation(piv) @ Matrix.Rotation(-lean, 4, "Y") @ Matrix.Translation((t / 2, 0, h / 2)) @ Matrix.Diagonal((t, SLEEVE, h, 1))
        res = bmesh.ops.create_cube(bm, size=1, matrix=mat)
        idx = rnd.randrange(len(M["spines"]))
        faces = {f for v in res["verts"] for f in v.link_faces}
        for f in faces:
            f.material_index = idx
        x += t / math.cos(lean) + rnd.uniform(0.0001, 0.0009)
    o = mesh_obj("RecordCollection", bm, mats, parent=root)
    bevel_mod(o, 0.0006, 1)


def driver_profile():
    return [(0, -0.008), (0.012, -0.0105), (0.022, -0.017), (0.03, -0.0148), (0.058, 0.0004), (0.0605, 0.003), (0.063, 0.0043), (0.0655, 0.003), (0.0675, 0.0006), (0.072, 0.0006), (0.072, -0.003), (0.0605, -0.003)]


def build_speaker(M, root, x, y, toe):
    wd, dp, ht = 0.19, 0.25, 0.32
    sp = empty(f"Speaker{'L' if x < 0 else 'R'}", (x, y, SB["top"]), root)
    sp.rotation_euler = (0, 0, toe)
    cab = box("Cabinet", (wd, dp, ht), [L_MAT["walnut_y"]], (0, 0, ht / 2), sp, bevel=0.006, seg=4)
    baffle = box("Baffle", (wd - 0.008, 0.006, ht - 0.008), [M["baffle"]], (0, -dp / 2 - 0.002, ht / 2), sp, bevel=0.002)
    cut = cyl("WooferCut", 0.0605, 0.06, [L_MAT["black_ano"]], (0, -dp / 2, 0.115), sp, axis="Y")
    cut.hide_render = cut.hide_viewport = True
    cut.display_type = "WIRE"
    for o in (cab, baffle):
        bo = o.modifiers.new("Hole", "BOOLEAN")
        bo.operation = "DIFFERENCE"
        bo.object = cut
        bo.solver = "EXACT"
    baffle.data.shade_flat()  # smooth normals across the boolean's ngons shade the flat front like a pyramid

    def which(f):
        c = f.calc_center_median()
        r = math.hypot(c.x, c.y)
        return 0 if r < 0.023 else 1 if r < 0.058 else 2 if r < 0.0675 else 3

    woof = lathe("Woofer", driver_profile(), [M["cone"], M["cone"], L_MAT["rubber"], M["baffle"]], (0, -dp / 2 - 0.006, 0.115), sp, seg=96, mat_of=which, angle=25)
    woof.rotation_euler = (math.radians(90), 0, 0)
    tw = lathe("Tweeter", [(0, 0.009), (0.008, 0.0065), (0.0125, 0.002), (0.014, 0.0), (0.026, 0.0), (0.026, -0.003), (0, -0.003)], [M["silk"]], (0, -dp / 2 - 0.006, 0.245), sp, seg=64, angle=40)
    tw.rotation_euler = (math.radians(90), 0, 0)
    ring = lathe("TweeterPlate", [(0.0145, 0.0006), (0.027, 0.0006), (0.027, -0.002), (0.0145, -0.002), (0.0145, 0.0006)], [M["baffle"]], (0, -dp / 2 - 0.006, 0.245), sp, seg=64)
    ring.rotation_euler = (math.radians(90), 0, 0)


def build_amp(M, root):
    x, y, z = 0.27, SB["y"] - 0.01, SB["top"]
    w, d, h = 0.34, 0.29, 0.085
    amp = empty("Amplifier", (x, y, z), root)
    amp.rotation_euler = (0, 0, math.radians(-4))
    box("AmpBody", (w - 0.004, d, h - 0.004), [L_MAT["black_ano"]], (0, 0.004, h / 2), amp, bevel=0.002)
    box("AmpFront", (w, 0.008, h), [L_MAT["plate"]], (0, -d / 2, h / 2), amp, bevel=0.0015)
    for i, sx in enumerate((-1, 1)):
        k = lathe(f"AmpKnob{i}", [(0, 0), (0.019, 0), (0.019, 0.016), (0.0175, 0.019), (0, 0.019)], [L_MAT["knurl"]], (sx * 0.105, -d / 2 - 0.004, h / 2), amp, seg=96)
        k.rotation_euler = (math.radians(90), 0, 0)
    box("AmpDisplay", (0.09, 0.002, 0.028), [M["glow"]], (0, -d / 2 - 0.0045, h * 0.56), amp, bevel=0)
    cyl("AmpPower", 0.004, 0.006, [L_MAT["chrome"]], (-0.012, -d / 2 - 0.006, h * 0.2), amp, axis="Y")
    cyl("AmpLed", 0.0018, 0.002, [L_MAT["red_gloss"]], (0.012, -d / 2 - 0.0045, h * 0.2), amp, axis="Y", seg=16)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(f"AmpFoot{sx}{sy}", 0.011, 0.008, [L_MAT["rubber"]], (sx * (w / 2 - 0.03), sy * (d / 2 - 0.03), -0.004), amp)
    amp.location.z = z + 0.008


def build_ledge(M, root):
    x, w, d, z, t = LEDGE["x"], LEDGE["w"], LEDGE["d"], LEDGE["z"], LEDGE["t"]
    ledge = box("Ledge", (w, d, t), [L_MAT["walnut_h"]], (x, WALL_Y - d / 2, z - t / 2), root, bevel=0.002)
    box("LedgeLip", (w, 0.012, 0.03), [L_MAT["walnut_h"]], (x, WALL_Y - d + 0.006, z + 0.015 - 0.002), root, bevel=0.002)
    # Jusi's records, leaning against the wall, covers to the front
    bottom_y = WALL_Y - d + 0.012 + SLEEVE_T / 2 + 0.002
    lean = math.asin((WALL_Y - 0.002 - bottom_y - SLEEVE_T / 2) / SLEEVE)
    gap = (w - 0.12) / max(len(RECORDS), 4)
    for i, slug in enumerate(RECORDS):
        cx = x - (len(RECORDS) - 1) * gap / 2 + i * gap
        rot = Matrix.Rotation(-lean, 3, "X")
        centre = Vector((cx, bottom_y, z)) + rot @ Vector((0, 0, SLEEVE / 2))
        sleeve(f"Sleeve_{slug}", [mat_sleeve_front(slug), M["card"], M["card"]], centre, (-lean, 0, 0)).parent = root
    # a picture light above, lighting the covers
    arm_z = z + SLEEVE + 0.16
    cyl("PictureLight", 0.016, 0.9, [M["brass"]], (x, WALL_Y - 0.13, arm_z), root, axis="X")
    for sx in (-1, 1):
        box(f"PictureLightArm{sx}", (0.01, 0.13, 0.01), [M["brass"]], (x + sx * 0.3, WALL_Y - 0.065, arm_z + 0.004), root, bevel=0.002)
    return ledge


def build_lamp(M, root, at=(1.3, 0.55), col="Room"):
    x, y = at
    lathe("LampBase", [(0, 0), (0.15, 0), (0.152, 0.004), (0.146, 0.018), (0, 0.022)], [M["black_metal"]], (x, y, 0), root, seg=64)
    cyl("LampPole", 0.011, 1.45, [M["brass"]], (x, y, 0.745), root)
    lathe("LampShade", [(0.21, 1.42), (0.215, 1.42), (0.165, 1.72), (0.16, 1.72), (0.21, 1.42)], [M["shade"]], (x, y, 0), root, seg=96, angle=10)
    li = bpy.data.lights.new("LampBulb", "POINT")
    li.energy = 70
    li.color = (1.0, 0.68, 0.38)
    li.shadow_soft_size = 0.04
    o = bpy.data.objects.new("LampBulb", li)
    o.location = (x, y, 1.56)
    bpy.data.collections[col].objects.link(o)


def build_plant(M, root, at=(-1.3, 0.62)):
    """A snake plant (Sansevieria): thick sword-shaped leaves from three shoots,
    the outer ones leaning out. Each leaf is a closed tube: a shallow channel in
    front, a rounded back, so it reads from every side (the first version was
    flat, single-sided ribbons). UV: u runs once around the cross-section (the
    two edges at u = 0/1 and 0.5, where the yellow margin goes), v is the height
    in metres, so the bands keep their real spacing on short and tall leaves."""
    x, y = at
    lathe("PlantPot", [(0, 0), (0.13, 0), (0.15, 0.3), (0.155, 0.32), (0.14, 0.32), (0.125, 0.04), (0, 0.04)], [M["ceramic"]], (x, y, 0), root, seg=64)
    lathe("PlantSoil", [(0, 0.28), (0.142, 0.28), (0.142, 0.285), (0, 0.29)], [M["soil"]], (x, y, 0), root, seg=48)
    rnd = random.Random(7)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    SEC = 10  # points around the cross-section
    ROWS = 22
    shoots = [Vector((x + dx, y + dy, 0.285)) for dx, dy in ((-0.03, 0.02), (0.035, 0.025), (0.0, -0.035))]
    leaves = []
    for sh in shoots:
        n = rnd.randint(6, 8)
        for k in range(n):
            leaves.append((sh, k, n))
    for sh, k, n in leaves:
        inner = k < n // 2  # the young leaves stand up in the middle, the old ones lean out
        ang = rnd.uniform(0, 2 * math.pi)
        out = Vector((math.cos(ang), math.sin(ang), 0))
        base = sh + out * rnd.uniform(0.0, 0.025)
        height = rnd.uniform(0.62, 0.9) if inner else rnd.uniform(0.4, 0.72)
        lean = rnd.uniform(0.03, 0.09) if inner else rnd.uniform(0.1, 0.24)
        width = rnd.uniform(0.06, 0.085)
        thick = rnd.uniform(0.006, 0.009)
        twist = rnd.uniform(-0.9, 0.9)
        face0 = Matrix.Rotation(rnd.uniform(-0.5, 0.5), 3, "Z") @ Vector((-out.y, out.x, 0))  # the blade's width direction
        sway = Vector((-out.y, out.x, 0)) * rnd.uniform(-0.04, 0.04)
        rings = []
        for r in range(ROWS + 1):
            t = r / ROWS
            # a sword: narrow at the soil, widest at a third, a long point
            w = width * (0.45 + 0.55 * math.sin(math.pi * min(1.0, t * 1.5) / 2)) * (1 - t) ** 0.55
            th = thick * (1 - 0.7 * t)
            c = base + out * lean * t * t + sway * math.sin(math.pi * t) + Vector((0, 0, height * t))
            side = Matrix.Rotation(twist * t, 3, "Z") @ face0
            front = side.cross(Vector((0, 0, 1))).normalized()
            if front.dot(out) < 0:
                front = -front  # the channel faces outwards, like the real plant
            ring = []
            for j in range(SEC):
                a = 2 * math.pi * j / SEC
                sx = -math.cos(a)  # -1 .. 1 across the blade
                # front half (a < pi): a shallow channel; back half: rounded
                depth = (-0.35 * (1 - sx * sx)) if a < math.pi else (1 - sx * sx) ** 0.5
                p = c + side * (sx * w / 2) - front * (depth * th)
                ring.append(bm.verts.new(p))
            rings.append((ring, height * t))
        tip = bm.verts.new(base + out * lean + sway * 0 + Vector((0, 0, height + 0.02)))
        for (ra, va), (rb, vb) in zip(rings, rings[1:]):
            for j in range(SEC):
                j2 = (j + 1) % SEC
                f = bm.faces.new((ra[j], ra[j2], rb[j2], rb[j]))
                u0, u1 = j / SEC, (j + 1) / SEC
                for lp, uv in zip(f.loops, ((u0, va), (u1, va), (u1, vb), (u0, vb))):
                    lp[uvl].uv = uv
        last, vl = rings[-1]
        for j in range(SEC):
            f = bm.faces.new((last[j], last[(j + 1) % SEC], tip))
            for lp, uv in zip(f.loops, ((j / SEC, vl), ((j + 1) / SEC, vl), ((j + 0.5) / SEC, vl + 0.02))):
                lp[uvl].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh_obj("PlantLeaves", bm, [M["leaf"]], parent=root, angle=50)


def build_rig():
    col = bpy.data.collections.get("RoomRig")
    if col:
        for o in list(col.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(col)
    col = bpy.data.collections.new("RoomRig")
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

    # daylight through the window (late afternoon, slightly cool), a soft sky fill, the picture light
    area("WindowLight", (-ROOM_X - 0.3, WIN["y"], WIN["z"]), (0, math.radians(-90), 0), (WIN["w"], WIN["h"]), 260, (0.78, 0.86, 1.0))
    area("PictureLightBeam", (LEDGE["x"], WALL_Y - 0.13, LEDGE["z"] + SLEEVE + 0.14), (math.radians(28), 0, 0), (0.85, 0.03), 30, (1.0, 0.78, 0.55))
    area("RoomFill", (0.3, -2.6, 1.8), (math.radians(70), 0, 0), (2.0, 1.0), 25, (1.0, 0.93, 0.85))
    cams = {
        "room": ((0.35, -2.1, 1.35), (-0.05, 0.75, 0.85), 30, 8.0),
        "setup": ((0.25, -0.75, 1.15), (-0.08, 0.75, 0.78), 38, 8.0),
        "ledge": ((0.05, -0.35, 1.2), (0.0, 0.95, 1.24), 40, 8.0),
        "crate": ((0.05, -0.35, 0.5), (-0.12, 0.74, 0.38), 38, 5.6),
        "turntable": ((0.05, -0.38, 1.02), (-0.25, 0.74, 0.70), 50, 8.0),
    }
    for name, (pos, target, focal, fstop) in cams.items():
        cam = bpy.data.cameras.new("RoomCam_" + name)
        cam.lens = focal
        cam.clip_start = 0.02
        cam.dof.use_dof = True
        cam.dof.aperture_fstop = fstop
        cam.dof.focus_distance = (Vector(target) - Vector(pos)).length
        o = bpy.data.objects.new("RoomCam_" + name, cam)
        o.location = pos
        o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        col.objects.link(o)


def exclude(name, on):
    lc = bpy.context.view_layer.layer_collection.children.get(name)
    if lc:
        lc.exclude = on


def shot(name, samples=384, pct=100):
    s = bpy.context.scene
    exclude("Studio", True)
    exclude("Collection", True)  # Blender's default light lives there
    s.render.engine = "CYCLES"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = 1600, 1000
    s.render.resolution_percentage = pct
    s.view_settings.view_transform = "AgX"
    s.camera = bpy.data.objects["RoomCam_" + name]
    w = s.world
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.6, 0.75, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.15
    os.makedirs(OUT, exist_ok=True)
    s.render.filepath = os.path.join(OUT, f"room-{name}.png")
    bpy.ops.render.render(write_still=True)
    return s.render.filepath


def walnut_variant(name, streak, figure):
    """The turntable's walnut with the grain along another axis (it runs round the plinth there)."""
    m = bpy.data.materials["TT_Walnut"].copy()
    m.name = "TT_" + name
    for n in m.node_tree.nodes:
        if n.type == "MAPPING":
            sc = tuple(round(v, 2) for v in n.inputs["Scale"].default_value)
            if sc == (3.0, 3.0, 90.0):
                n.inputs["Scale"].default_value = streak
            elif sc == (1.0, 1.0, 6.0):
                n.inputs["Scale"].default_value = figure
    return m


def build():
    # the room first: it uses the turntable's materials, which the turntable rebuild replaces
    L["COL"] = "Room"
    L["reset"]()
    L["COL"] = "Turntable"
    L["build"]()
    tt = bpy.data.objects["Turntable"]
    tt.location = TT_AT
    tt.rotation_euler = (0, 0, math.radians(-3))
    global L_MAT
    L_MAT = dict(
        walnut=bpy.data.materials["TT_Walnut"],
        black_ano=bpy.data.materials["TT_BlackAnodized"],
        black_gloss=bpy.data.materials["TT_BlackGloss"],
        rubber=bpy.data.materials["TT_Rubber"],
        alu_polish=bpy.data.materials["TT_AluPolished"],
        plate=bpy.data.materials["TT_PlateAlu"],
        knurl=bpy.data.materials["TT_AluKnurled"],
        chrome=bpy.data.materials["TT_Chrome"],
        red_gloss=bpy.data.materials["TT_RedGloss"],
        walnut_h=walnut_variant("WalnutH", (3.0, 90.0, 90.0), (1.0, 6.0, 6.0)),
        walnut_v=walnut_variant("WalnutV", (90.0, 90.0, 3.0), (6.0, 6.0, 1.0)),
        walnut_y=walnut_variant("WalnutY", (90.0, 3.0, 90.0), (6.0, 1.0, 6.0)),
    )
    L["COL"] = "Room"  # already emptied above
    M = build_materials()
    root = empty("Room")
    build_shell(M, root)
    build_sideboard(M, root)
    build_speaker(M, root, -0.72, SB["y"] + 0.02, math.radians(8))
    build_speaker(M, root, 0.72, SB["y"] + 0.02, math.radians(-8))
    build_amp(M, root)
    build_ledge(M, root)
    build_lamp(M, root)
    build_plant(M, root)
    build_rig()
    exclude("Studio", True)
    return {"room": len(bpy.data.collections["Room"].all_objects), "turntable": len(bpy.data.collections["Turntable"].all_objects)}


L_MAT = {}
if __name__ != "lib":  # the TV room (scripts/tv/build_tv_room.py) only borrows materials and parts
    result = build()
