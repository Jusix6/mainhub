"""
Builds the turntable for /music in Blender (phase B of the turntable plan).

Run inside Blender (Blender MCP or the Text editor):
    exec(open(r"F:/MAINHUB/scripts/turntable/build_turntable.py").read())
It deletes and rebuilds the collection "Turntable", so it can be run again after
every change. Units are metres, sizes are those of a real hi-fi turntable.

Hierarchy (the web scene animates these by name):
    Turntable (empty, origin on the floor under the centre)
      Plinth, TopPlate, Feet, SpeedKnob, ... (static)
      Platter            origin on the spindle axis at the platter bottom; spins about Z
        Mat, Spindle, Record (origin at its bottom centre)
      Tonearm            origin at the pivot; yaw (rotation Z) swings it over the record
        TonearmLift      origin at the pivot; rotation X lifts the arm (cue)
          ArmTube, ArmStub, Counterweight, Headshell (-> Cartridge, Stylus, ...)
      DustCover          origin on the hinge axis; rotation X opens it (only if WITH_COVER)
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

COL = "Turntable"
WITH_COVER = False  # decided 2026-12-05: no dust cover (it mirrors and is in the way)
COVER = r"F:/MAINHUB/src/assets/music/beat01/cover.png"

# ---- the layout (world, metres) -------------------------------------------------
FOOT_H = 0.022
PLINTH = (0.460, 0.370, 0.075)  # x, y, height
PLINTH_Z = FOOT_H
PLATE_Z = PLINTH_Z + PLINTH[2]  # bottom of the top plate
PLATE_T = 0.004
DECK = PLATE_Z + PLATE_T  # top surface of the plate
SPINDLE = Vector((-0.060, 0.0))
PLATTER_Z = DECK + 0.008  # gap under the platter (sub-platter shows as a shadow line)
PLATTER_R = 0.155
PLATTER_T = 0.024
MAT_T = 0.003
REC_R = 0.1524  # 12 inch
REC_MID = 0.00105  # half the thickness at the edge bead
PIVOT = Vector((0.150, 0.070, 0.157))
ARM_L = 0.236  # effective length; pivot to spindle is 0.221, so 15 mm overhang
OFFSET = math.radians(22)  # headshell offset angle


# ---- helpers ---------------------------------------------------------------------
def reset():
    col = bpy.data.collections.get(COL)
    if col:
        for o in list(col.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        for c in list(col.children_recursive):
            bpy.data.collections.remove(c)
        bpy.data.collections.remove(col)
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials):
        for d in list(coll):
            if d.users == 0:
                coll.remove(d)
    col = bpy.data.collections.new(COL)
    bpy.context.scene.collection.children.link(col)
    return col


def link(obj, parent=None):
    bpy.data.collections[COL].objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.03
    o.location = loc
    return link(o, parent)


def smooth(me, angle=30):
    me.shade_smooth()
    try:
        me.set_sharp_from_angle(angle=math.radians(angle))
    except AttributeError:
        pass


def mesh_obj(name, bm, mats, loc=(0, 0, 0), parent=None, angle=30):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    smooth(me, angle)
    o = bpy.data.objects.new(name, me)
    o.location = loc
    return link(o, parent)


def lathe(name, prof, mats, loc=(0, 0, 0), parent=None, seg=128, mat_of=None, angle=30):
    """Spins a profile [(r, z), ...] about Z. A closed profile (first == last) makes a ring."""
    bm = bmesh.new()
    closed = prof[0] == prof[-1]
    pts = prof[:-1] if closed else prof
    vs = [bm.verts.new((r, 0, z)) for r, z in pts]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    if closed:
        es.append(bm.edges.new((vs[-1], vs[0])))
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=2 * math.pi, steps=seg, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if mat_of:
        for f in bm.faces:
            f.material_index = mat_of(f)
    return mesh_obj(name, bm, mats, loc, parent, angle)


def box(name, size, mats, loc=(0, 0, 0), parent=None, bevel=0.0015, seg=3, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    o = mesh_obj(name, bm, mats, loc, parent)
    if rot:
        o.rotation_euler = rot
    if bevel:
        bevel_mod(o, bevel, seg)
    return o


def cyl(name, r, h, mats, loc=(0, 0, 0), parent=None, axis="Z", seg=48, bevel=0.0004):
    """A cylinder centred on loc along an axis, with small chamfers."""
    c = min(bevel, r * 0.3, h * 0.3)
    prof = [(0, -h / 2), (r - c, -h / 2), (r, -h / 2 + c), (r, h / 2 - c), (r - c, h / 2), (0, h / 2)]
    o = lathe(name, prof, mats, loc, parent, seg=seg)
    if axis == "X":
        o.rotation_euler = (0, math.radians(90), 0)
    elif axis == "Y":
        o.rotation_euler = (math.radians(90), 0, 0)
    return o


def bevel_mod(o, width, seg=3, angle=35):
    m = o.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = seg
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(angle)
    m.harden_normals = True
    return m


# ---- materials -------------------------------------------------------------------
def principled(name, **v):
    m = bpy.data.materials.new("TT_" + name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.location = (300, 0)
    nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    for k, val in v.items():
        b.inputs[k].default_value = val
    return m, nt, b


def node(nt, kind, loc=(0, 0), **props):
    n = nt.nodes.new(kind)
    n.location = loc
    for k, val in props.items():
        setattr(n, k, val)
    return n


def radial_tangent(nt, b):
    t = node(nt, "ShaderNodeTangent", (0, -400), direction_type="RADIAL", axis="Z")
    nt.links.new(t.outputs["Tangent"], b.inputs["Tangent"])


def obj_coords(nt, scale=(1, 1, 1), loc=(-900, 0)):
    tc = node(nt, "ShaderNodeTexCoord", loc)
    mp = node(nt, "ShaderNodeMapping", (loc[0] + 200, loc[1]))
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    return tc, mp


def radius_node(nt, loc=(-700, -200)):
    """Distance from the object's Z axis."""
    tc = node(nt, "ShaderNodeTexCoord", (loc[0] - 200, loc[1]))
    mul = node(nt, "ShaderNodeVectorMath", loc, operation="MULTIPLY")
    mul.inputs[1].default_value = (1, 1, 0)
    nt.links.new(tc.outputs["Object"], mul.inputs[0])
    ln = node(nt, "ShaderNodeVectorMath", (loc[0] + 180, loc[1]), operation="LENGTH")
    nt.links.new(mul.outputs[0], ln.inputs[0])
    return ln.outputs["Value"]


def math_node(nt, op, a=None, b=None, loc=(0, 0), clamp=False):
    n = node(nt, "ShaderNodeMath", loc, operation=op, use_clamp=clamp)
    for i, x in enumerate((a, b)):
        if x is None:
            continue
        if isinstance(x, (int, float)):
            n.inputs[i].default_value = x
        else:
            nt.links.new(x, n.inputs[i])
    return n.outputs[0]


def bump(nt, b, height, strength, distance, loc=(100, -300)):
    bp = node(nt, "ShaderNodeBump", loc)
    bp.inputs["Strength"].default_value = strength
    bp.inputs["Distance"].default_value = distance
    nt.links.new(height, bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return bp


def mat_walnut():
    """Oiled walnut veneer: irregular streaks running round the plinth, open pores, a satin coat."""
    m, nt, b = principled("Walnut", Roughness=0.45, **{"Coat Weight": 0.28, "Coat Roughness": 0.2})
    sock = lambda socks, name: next(x for x in socks if x.name == name and x.type == "RGBA")
    # streaks: noise stretched along the grain (x and y), fine across it (z)
    _, mp = obj_coords(nt, scale=(3.0, 3.0, 90.0))
    streak = node(nt, "ShaderNodeTexNoise", (-500, 150))
    for k, val in {"Scale": 1.0, "Detail": 9.0, "Roughness": 0.62, "Distortion": 0.35}.items():
        streak.inputs[k].default_value = val
    nt.links.new(mp.outputs[0], streak.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB", (-250, 150))
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.30, (0.016, 0.0068, 0.0032, 1)
    els[1].position, els[1].color = 0.72, (0.105, 0.052, 0.024, 1)
    for pos, col in ((0.45, (0.034, 0.0155, 0.0072, 1)), (0.56, (0.058, 0.027, 0.0125, 1))):
        el = els.new(pos)
        el.color = col
    nt.links.new(streak.outputs["Fac"], ramp.inputs["Fac"])
    # a few big soft figure changes along the board
    _, mpb = obj_coords(nt, scale=(1.0, 1.0, 6.0), loc=(-900, 450))
    figure = node(nt, "ShaderNodeTexNoise", (-500, 450))
    figure.inputs["Scale"].default_value = 4.0
    figure.inputs["Detail"].default_value = 2.0
    nt.links.new(mpb.outputs[0], figure.inputs["Vector"])
    fr = node(nt, "ShaderNodeValToRGB", (-250, 450))
    fr.color_ramp.elements[0].color = (0.7, 0.68, 0.66, 1)
    fr.color_ramp.elements[1].color = (1.25, 1.18, 1.1, 1)
    nt.links.new(figure.outputs["Fac"], fr.inputs["Fac"])
    var = node(nt, "ShaderNodeMix", (50, 250), data_type="RGBA", blend_type="MULTIPLY")
    var.inputs[0].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], sock(var.inputs, "A"))
    nt.links.new(fr.outputs["Color"], sock(var.inputs, "B"))
    # pores: short dark dashes along the grain
    _, mp2 = obj_coords(nt, scale=(40, 40, 2400), loc=(-900, -350))
    pores = node(nt, "ShaderNodeTexNoise", (-500, -300))
    pores.inputs["Scale"].default_value = 1.0
    pores.inputs["Detail"].default_value = 1.0
    nt.links.new(mp2.outputs[0], pores.inputs["Vector"])
    pr = node(nt, "ShaderNodeValToRGB", (-250, -300))
    pr.color_ramp.elements[0].position = 0.30
    pr.color_ramp.elements[0].color = (0.5, 0.5, 0.5, 1)
    pr.color_ramp.elements[1].position = 0.40
    nt.links.new(pores.outputs["Fac"], pr.inputs["Fac"])
    mix = node(nt, "ShaderNodeMix", (250, 100), data_type="RGBA", blend_type="MULTIPLY")
    mix.inputs[0].default_value = 1.0
    nt.links.new(sock(var.outputs, "Result"), sock(mix.inputs, "A"))
    nt.links.new(pr.outputs["Color"], sock(mix.inputs, "B"))
    nt.links.new(sock(mix.outputs, "Result"), b.inputs["Base Color"])
    rough = math_node(nt, "MULTIPLY_ADD", pr.outputs["Alpha"], 0.0, (0, -150))
    nt.nodes[-1].inputs[2].default_value = 0.48
    nt.links.new(rough, b.inputs["Roughness"])
    h = math_node(nt, "MULTIPLY_ADD", streak.outputs["Fac"], 0.25, (-50, -500))
    nt.links.new(pores.outputs["Fac"], nt.nodes[-1].inputs[2])
    bump(nt, b, h, 0.035, 0.0003)
    return m


def mat_brushed(name, color=(0.86, 0.865, 0.87), rough=0.3, circular=False):
    m, nt, b = principled(name, Metallic=1.0, Roughness=rough, Anisotropic=0.85, **{"Base Color": (*color, 1)})
    if circular:
        radial_tangent(nt, b)
        r = radius_node(nt)
        n = math_node(nt, "MULTIPLY", r, 2 * math.pi / 0.00012, (-300, -250))
        s = math_node(nt, "SINE", n, None, (-150, -250))
        bump(nt, b, s, 0.05, 0.00002)
    else:
        cx = node(nt, "ShaderNodeCombineXYZ", (0, -450))
        cx.inputs[0].default_value = 1.0
        nt.links.new(cx.outputs[0], b.inputs["Tangent"])
        _, mp = obj_coords(nt, scale=(4, 5000, 5000), loc=(-900, -250))
        nz = node(nt, "ShaderNodeTexNoise", (-500, -250))
        nz.inputs["Detail"].default_value = 3.0
        nt.links.new(mp.outputs[0], nz.inputs["Vector"])
        rr = math_node(nt, "MULTIPLY_ADD", nz.outputs["Fac"], 0.12, (-200, -100))
        nt.nodes[-1].inputs[2].default_value = rough - 0.06
        nt.links.new(rr, b.inputs["Roughness"])
        bump(nt, b, nz.outputs["Fac"], 0.12, 0.00003)
    return m


def mat_platter_side():
    m, nt, b = principled("PlatterSide", Metallic=1.0, Roughness=0.16, Anisotropic=0.7, **{"Base Color": (0.9, 0.9, 0.9, 1)})
    radial_tangent(nt, b)
    tc = node(nt, "ShaderNodeTexCoord", (-900, -200))
    sep = node(nt, "ShaderNodeSeparateXYZ", (-700, -200))
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    n = math_node(nt, "MULTIPLY", sep.outputs["Z"], 2 * math.pi / 0.0007, (-500, -200))
    s = math_node(nt, "SINE", n, None, (-300, -200))
    bump(nt, b, s, 0.35, 0.00004)
    return m


def mat_vinyl():
    m, nt, b = principled("Vinyl", Roughness=0.1, Anisotropic=0.95, **{"Base Color": (0.008, 0.008, 0.009, 1), "Specular IOR Level": 0.55, "Coat Weight": 0.0})
    radial_tangent(nt, b)
    r = radius_node(nt)
    n = math_node(nt, "MULTIPLY", r, 2 * math.pi / 0.0004, (-400, -250))
    s = math_node(nt, "SINE", n, None, (-250, -250))
    # grooves only between lead-in and run-out
    a = math_node(nt, "GREATER_THAN", r, 0.0605, (-400, -450))
    c = math_node(nt, "LESS_THAN", r, 0.1465, (-400, -600))
    mask = math_node(nt, "MULTIPLY", a, c, (-250, -500))
    h = math_node(nt, "MULTIPLY", s, mask, (-100, -300))
    bump(nt, b, h, 0.04, 0.00002)
    # a little dust and handling on the roughness
    nz = node(nt, "ShaderNodeTexNoise", (-400, 200))
    nz.inputs["Scale"].default_value = 60.0
    nz.inputs["Detail"].default_value = 8.0
    rr = math_node(nt, "MULTIPLY_ADD", nz.outputs["Fac"], 0.07, (-150, 150))
    nt.nodes[-1].inputs[2].default_value = 0.06
    nt.links.new(rr, b.inputs["Roughness"])
    return m


def mat_label(path):
    m, nt, b = principled("Label", Roughness=0.55)
    img = bpy.data.images.load(path, check_existing=True)
    tex = node(nt, "ShaderNodeTexImage", (-300, 100), image=img)
    tex.extension = "CLIP"
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    nz = node(nt, "ShaderNodeTexNoise", (-300, -250))
    nz.inputs["Scale"].default_value = 2500.0
    bump(nt, b, nz.outputs["Fac"], 0.05, 0.00002)
    return m


def mat_felt():
    m, nt, b = principled("Felt", Roughness=0.95, **{"Base Color": (0.022, 0.022, 0.024, 1), "Sheen Weight": 0.5, "Sheen Roughness": 0.45, "Sheen Tint": (0.6, 0.6, 0.6, 1)})
    nz = node(nt, "ShaderNodeTexNoise", (-300, -250))
    nz.inputs["Scale"].default_value = 4000.0
    nz.inputs["Detail"].default_value = 4.0
    bump(nt, b, nz.outputs["Fac"], 0.35, 0.0002)
    return m


def mat_knurl(name, color, rough, metallic=1.0, count=120):
    m, nt, b = principled(name, Metallic=metallic, Roughness=rough, **{"Base Color": (*color, 1)})
    tc = node(nt, "ShaderNodeTexCoord", (-900, -200))
    sep = node(nt, "ShaderNodeSeparateXYZ", (-700, -200))
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    at = math_node(nt, "ARCTAN2", sep.outputs["Y"], sep.outputs["X"], (-500, -200))
    n = math_node(nt, "MULTIPLY", at, count, (-350, -200))
    s = math_node(nt, "SINE", n, None, (-200, -200))
    sepn = node(nt, "ShaderNodeSeparateXYZ", (-500, -450))
    nt.links.new(tc.outputs["Normal"], sepn.inputs[0])  # object space, so rotated parts work
    az = math_node(nt, "ABSOLUTE", sepn.outputs["Z"], None, (-350, -450))
    side = math_node(nt, "LESS_THAN", az, 0.4, (-200, -450))
    h = math_node(nt, "MULTIPLY", s, side, (-50, -300))
    bump(nt, b, h, 0.6, 0.0002)
    return m


def build_materials():
    M = {}
    M["walnut"] = mat_walnut()
    M["plate"] = mat_brushed("PlateAlu", color=(0.54, 0.545, 0.55), rough=0.42)
    M["alu_circ"] = mat_brushed("AluCircular", rough=0.22, circular=True)
    M["alu_polish"] = principled("AluPolished", Metallic=1.0, Roughness=0.07, **{"Base Color": (0.93, 0.93, 0.93, 1)})[0]
    M["platter_side"] = mat_platter_side()
    M["chrome"] = principled("Chrome", Metallic=1.0, Roughness=0.035, **{"Base Color": (0.96, 0.96, 0.96, 1)})[0]
    M["black_ano"] = principled("BlackAnodized", Metallic=0.75, Roughness=0.32, **{"Base Color": (0.03, 0.03, 0.033, 1)})[0]
    M["black_gloss"] = principled("BlackGloss", Roughness=0.1, **{"Base Color": (0.012, 0.012, 0.012, 1), "Coat Weight": 0.5, "Coat Roughness": 0.05})[0]
    M["red_gloss"] = principled("RedGloss", Roughness=0.12, **{"Base Color": (0.42, 0.015, 0.02, 1), "Coat Weight": 0.6, "Coat Roughness": 0.04})[0]
    M["rubber"] = principled("Rubber", Roughness=0.78, **{"Base Color": (0.018, 0.018, 0.018, 1)})[0]
    M["shadow"] = principled("SubPlatter", Roughness=0.6, **{"Base Color": (0.01, 0.01, 0.01, 1)})[0]
    M["print"] = principled("Print", Roughness=0.45, **{"Base Color": (0.82, 0.82, 0.8, 1)})[0]
    M["engrave"] = principled("Engrave", Metallic=1.0, Roughness=0.5, **{"Base Color": (0.35, 0.35, 0.36, 1)})[0]
    M["felt"] = mat_felt()
    M["vinyl"] = mat_vinyl()
    M["label"] = mat_label(COVER)
    M["knurl"] = mat_knurl("AluKnurled", (0.9, 0.9, 0.9), 0.24)
    M["knurl_black"] = mat_knurl("BlackKnurled", (0.03, 0.03, 0.033), 0.3, metallic=0.75, count=90)
    M["acrylic"] = principled(
        "Acrylic", Roughness=0.01, IOR=1.49, **{"Base Color": (0.82, 0.82, 0.85, 1), "Transmission Weight": 1.0}
    )[0]
    M["stylus"] = principled("Diamond", Roughness=0.0, IOR=2.4, **{"Transmission Weight": 1.0})[0]
    return M


# ---- parts -------------------------------------------------------------------------
def build_base(M, root):
    w, d, h = PLINTH
    box("Plinth", (w, d, h), [M["walnut"]], (0, 0, PLINTH_Z + h / 2), root, bevel=0.004, seg=4)
    box("TopPlate", (w - 0.014, d - 0.014, PLATE_T), [M["plate"]], (0, 0, PLATE_Z + PLATE_T / 2), root, bevel=0.0009, seg=2)
    # feet: tapered aluminium on a rubber pad
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p = (sx * (w / 2 - 0.045), sy * (d / 2 - 0.045), 0)
        lathe(f"Foot{i}", [(0, 0.004), (0.020, 0.004), (0.0225, 0.0045), (0.026, 0.0205), (0.0255, 0.022), (0, 0.022)], [M["alu_circ"]], p, root, seg=64)
        lathe(f"FootPad{i}", [(0, 0), (0.0185, 0), (0.0195, 0.001), (0.0195, 0.004), (0, 0.004)], [M["rubber"]], p, root, seg=48)
    # the sub-platter, seen as a dark ring under the platter
    lathe("SubPlatter", [(0, DECK), (0.142, DECK), (0.142, PLATTER_Z), (0, PLATTER_Z)], [M["shadow"]], (SPINDLE.x, SPINDLE.y, 0), root, seg=96)


def build_platter(M, root):
    r, t = PLATTER_R, PLATTER_T
    prof = [(0, 0), (r - 0.004, 0), (r, 0.004), (r, 0.0175), (r - 0.0045, 0.022), (r - 0.0052, t), (0, t)]

    def which(f):
        n = f.normal
        if abs(n.z) < 0.2:
            return 1  # ribbed side
        if n.z > 0.2 and n.z < 0.99:
            return 2  # diamond-cut chamfer
        return 0

    pl = lathe("Platter", prof, [M["alu_circ"], M["platter_side"], M["alu_polish"]], (SPINDLE.x, SPINDLE.y, PLATTER_Z), root, seg=192, mat_of=which, angle=20)
    lathe("Mat", [(0.0045, t), (0.1475, t), (0.148, t + 0.0005), (0.148, t + MAT_T), (0.0045, t + MAT_T), (0.0045, t)], [M["felt"]], (0, 0, 0), pl, seg=160, angle=20)
    z0 = t
    lathe(
        "Spindle",
        [(0, z0), (0.0036, z0), (0.0036, z0 + 0.0175), (0.0033, z0 + 0.0188), (0.0024, z0 + 0.0196), (0.0011, z0 + 0.0199), (0, z0 + 0.02)],
        [M["chrome"]],
        (0, 0, 0),
        pl,
        seg=48,
        angle=50,
    )
    build_record(M, pl, t + MAT_T)
    return pl


def record_profile():
    """Half thickness by radius: label area, grooved area, edge bead."""
    top = [
        (0.00362, 0.00095),
        (0.0500, 0.00095),
        (0.0530, 0.00070),
        (0.1460, 0.00070),
        (0.1490, 0.00104),
        (0.1505, 0.00105),
        (0.1517, 0.00085),
        (0.1523, 0.00045),
    ]
    up = [(r, REC_MID + d) for r, d in top]
    down = [(r, REC_MID - d) for r, d in reversed(top)]
    mid = [(REC_R, REC_MID)]
    return [(0.00362, REC_MID - 0.00095)] + up + mid + down[:-1] + [(0.00362, REC_MID - 0.00095)]


def build_record(M, parent, z):
    def which(f):
        c = f.calc_center_median()
        r = math.hypot(c.x, c.y)
        return 1 if r < 0.0502 and abs(f.normal.z) > 0.9 else 0

    rec = lathe("Record", record_profile(), [M["vinyl"], M["label"]], (0, 0, z), parent, seg=256, mat_of=which, angle=15)
    # UVs: the label disc (100 mm) maps onto the whole cover image; the back is mirrored
    me = rec.data
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            u = co.x / 0.1 + 0.5
            if poly.normal.z < 0:
                u = 1 - u
            uv.data[li].uv = (u, co.y / 0.1 + 0.5)
    return rec


def bezier_point(p0, p1, p2, p3, t):
    s = 1 - t
    return p0 * s**3 + p1 * 3 * s * s * t + p2 * 3 * s * t * t + p3 * t**3


def build_tonearm(M, root):
    # static: pivot base with height collar, anti-skate dial, cue lever, arm rest
    px, py = PIVOT.x, PIVOT.y
    lathe(
        "PivotBase",
        [(0, DECK), (0.0300, DECK), (0.0310, DECK + 0.0008), (0.0310, DECK + 0.0042), (0.0298, DECK + 0.0052), (0.0190, DECK + 0.0052), (0, DECK + 0.0052)],
        [M["alu_polish"]],
        (px, py, 0),
        root,
        seg=96,
    )
    lathe("PivotCollar", [(0, DECK + 0.005), (0.0185, DECK + 0.005), (0.0185, DECK + 0.021), (0, DECK + 0.021)], [M["knurl_black"]], (px, py, 0), root, seg=96)
    lathe(
        "PivotPillar",
        [(0, DECK + 0.02), (0.0105, DECK + 0.02), (0.0105, PIVOT.z - 0.011), (0.0095, PIVOT.z - 0.010), (0, PIVOT.z - 0.010)],
        [M["chrome"]],
        (px, py, 0),
        root,
        seg=64,
    )
    lathe("AntiSkate", [(0, DECK), (0.0085, DECK), (0.0085, DECK + 0.007), (0.0078, DECK + 0.0078), (0, DECK + 0.0078)], [M["knurl"]], (px + 0.034, py - 0.016, 0), root, seg=64)
    box("AntiSkateMark", (0.0012, 0.006, 0.0003), [M["print"]], (px + 0.034, py - 0.0125, DECK + 0.0079), root, bevel=0)
    # cue lever
    cx, cy = px - 0.040, py - 0.046
    cyl("CueBase", 0.0065, 0.010, [M["alu_polish"]], (cx, cy, DECK + 0.005), root)
    cyl("CuePost", 0.0032, 0.024, [M["chrome"]], (cx, cy, DECK + 0.022), root)
    lever = box("CueLever", (0.026, 0.0045, 0.004), [M["black_ano"]], (cx + 0.012, cy - 0.004, DECK + 0.034), root, bevel=0.0012, rot=(0, math.radians(-8), math.radians(-25)))
    cyl("CueKnob", 0.003, 0.008, [M["black_gloss"]], (0.011, 0, 0), lever, axis="X")

    # the arm: yaw (gimbal) -> lift -> tube, headshell, counterweight
    arm = empty("Tonearm", PIVOT, root)
    cyl("Gimbal", 0.0135, 0.026, [M["black_ano"]], (0, 0, 0), arm, bevel=0.0015)
    cyl("GimbalCapL", 0.0055, 0.006, [M["chrome"]], (-0.0158, 0, 0), arm, axis="X")
    cyl("GimbalCapR", 0.0055, 0.006, [M["chrome"]], (0.0158, 0, 0), arm, axis="X")
    lift = empty("TonearmLift", (0, 0, 0), arm)

    h = Vector((-math.sin(OFFSET), -math.cos(OFFSET), 0))
    stylus = Vector((0, -ARM_L, 0))
    collar = stylus - h * 0.040
    p0, p3 = Vector((0, 0, 0)), Vector((collar.x, collar.y, 0))
    p1 = Vector((0, -0.105, 0))
    p2 = p3 - h * 0.065
    cu = bpy.data.curves.new("ArmTube", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 0.0045
    cu.bevel_resolution = 6
    cu.resolution_u = 24
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(1)
    a, b = sp.bezier_points
    a.co, a.handle_right, a.handle_left = p0, p1, p0 - (p1 - p0)
    b.co, b.handle_left, b.handle_right = p3, p2, p3 + (p3 - p2)
    tube = link(bpy.data.objects.new("ArmTube", cu), lift)
    tube.data.materials.append(M["alu_polish"])

    # the rear stub and the counterweight
    cyl("ArmStub", 0.0042, 0.072, [M["chrome"]], (0, 0.036, 0), lift, axis="Y")
    cw = lathe(
        "Counterweight",
        [(0.0045, -0.016), (0.0160, -0.016), (0.0172, -0.0148), (0.0172, 0.0148), (0.0160, 0.016), (0.0045, 0.016), (0.0045, -0.016)],
        [M["knurl_black"]],
        (0, 0.054, 0),
        lift,
        seg=96,
    )
    cw.rotation_euler = (math.radians(-90), 0, 0)
    ring = lathe("CounterweightRing", [(0.0172, -0.0018), (0.01735, -0.0018), (0.01735, 0.0018), (0.0172, 0.0018), (0.0172, -0.0018)], [M["alu_polish"]], (0, 0.044, 0), lift, seg=96)
    ring.rotation_euler = (math.radians(-90), 0, 0)

    # the headshell, built forward = -Y and turned by the offset angle; origin = stylus tip
    zs = (DECK + PLATTER_Z - DECK + PLATTER_T + MAT_T + REC_MID + 0.0007) - PIVOT.z  # stylus tip height relative to the pivot
    hs = empty("Headshell", (stylus.x, stylus.y, zs), lift)
    hs.rotation_euler = (0, 0, -OFFSET)
    tz = -zs  # tube axis height in headshell space
    box("HeadshellPlate", (0.019, 0.044, 0.0028), [M["black_ano"]], (0, 0.012, tz - 0.0045), hs, bevel=0.0009)
    cyl("HeadshellCollar", 0.0058, 0.014, [M["alu_polish"]], (0, 0.039, tz), hs, axis="Y")
    cyl("HeadshellNeck", 0.0045, 0.012, [M["black_ano"]], (0, 0.031, tz - 0.002), hs, axis="Y")
    # cartridge: black body, red front, the cantilever and the diamond
    body_top = tz - 0.0059
    box("Cartridge", (0.0168, 0.026, body_top - 0.0028), [M["black_gloss"]], (0, 0.007, (body_top + 0.0028) / 2), hs, bevel=0.0012)
    box("CartridgeFront", (0.0150, 0.007, body_top - 0.0040), [M["red_gloss"]], (0, -0.0058, (body_top + 0.0040) / 2), hs, bevel=0.0018, seg=4)
    cant = cyl("Cantilever", 0.00035, 0.0062, [M["alu_polish"]], (0, -0.0012, 0.0016), hs, axis="Y", seg=12, bevel=0)
    cant.rotation_euler = (math.radians(90 - 28), 0, 0)
    lathe("Stylus", [(0, 0), (0.00035, 0.0007), (0, 0.0007)], [M["stylus"]], (0, 0, 0), hs, seg=12)
    # the four signal pins at the back (red, green, white, blue) and the model name
    pins = [("PinR", (0.55, 0.02, 0.02)), ("PinG", (0.02, 0.35, 0.05)), ("PinW", (0.8, 0.8, 0.8)), ("PinB", (0.02, 0.06, 0.5))]
    for i, (nm, col) in enumerate(pins):
        pm = principled("Pin" + nm, Roughness=0.3, **{"Base Color": (*col, 1)})[0]
        x = -0.0045 + (i % 2) * 0.009
        z = 0.0055 + (i // 2) * 0.0048
        cyl(nm, 0.0011, 0.004, [pm], (x, 0.0215, z), hs, axis="Y", seg=16, bevel=0.0002)
    side = text("CartridgeName", "JX-1", 0.0032, (0.0085, 0.006, (body_top + 0.0028) / 2), M["print"], hs)
    side.rotation_euler = (math.radians(90), 0, math.radians(90))
    for i, y in enumerate((0.0015, 0.0135)):
        for sx in (-1, 1):
            cyl(f"Screw{i}{sx}", 0.0011, 0.0012, [M["chrome"]], (sx * 0.0064, y, tz - 0.0025), hs, seg=24)
    # finger lift: a bent wire on the outer side
    fl = bpy.data.curves.new("FingerLift", "CURVE")
    fl.dimensions = "3D"
    fl.bevel_depth = 0.0008
    fl.bevel_resolution = 4
    fl.use_fill_caps = True
    s = fl.splines.new("BEZIER")
    s.bezier_points.add(1)
    a, b = s.bezier_points
    a.co = (0.0088, 0.004, tz - 0.0045)
    a.handle_right = (0.019, 0.004, tz - 0.0048)
    a.handle_left = (0.004, 0.004, tz - 0.0045)
    b.co = (0.031, -0.006, tz + 0.007)
    b.handle_left = (0.027, 0.001, tz + 0.0)
    b.handle_right = (0.034, -0.012, tz + 0.012)
    flo = link(bpy.data.objects.new("FingerLift", fl), hs)
    flo.data.materials.append(M["chrome"])

    # arm rest under the tube where it lies in the rest position (arm pointing to -y)
    best = min((bezier_point(p0, p1, p2, p3, i / 200) for i in range(201)), key=lambda v: abs(v.y + 0.125))
    rx, ry = px + best.x, py + best.y
    rest_top = PIVOT.z - 0.0045 - 0.0005
    cyl("ArmRestBase", 0.0055, 0.004, [M["alu_polish"]], (rx, ry, DECK + 0.002), root)
    cyl("ArmRestPost", 0.0028, rest_top - 0.004 - DECK, [M["chrome"]], (rx, ry, (DECK + rest_top - 0.004) / 2), root)
    box("ArmRestCradle", (0.012, 0.010, 0.004), [M["rubber"]], (rx, ry, rest_top - 0.002), root, bevel=0.0012)
    return arm


def text(name, body, size, loc, mat, parent, align="CENTER", rot_z=0.0):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.extrude = 0.00008
    cu.align_x = align
    cu.align_y = "CENTER"
    o = link(bpy.data.objects.new(name, cu), parent)
    o.location = loc
    o.rotation_euler = (0, 0, rot_z)
    cu.materials.append(mat)
    return o


def build_controls(M, root):
    kx, ky = -0.192, -0.150
    lathe(
        "SpeedKnob",
        [(0, DECK), (0.0145, DECK), (0.0145, DECK + 0.0105), (0.0138, DECK + 0.0125), (0.0125, DECK + 0.013), (0, DECK + 0.013)],
        [M["knurl"]],
        (kx, ky, 0),
        root,
        seg=96,
    )
    knob = bpy.data.objects["SpeedKnob"]
    knob.rotation_euler = (0, 0, math.radians(35))
    box("SpeedKnobMark", (0.0013, 0.007, 0.0003), [M["black_ano"]], (0, 0.0062, DECK + 0.0131), knob, bevel=0)
    for label, ang in (("OFF", 150), ("33", 90), ("45", 35)):
        a = math.radians(ang)
        text(f"Label{label}", label, 0.0042, (kx + math.cos(a) * 0.0215, ky + math.sin(a) * 0.0215, DECK + 0.00005), M["print"], root)
    text("Logo", "JXSI", 0.0085, (0.190, -0.158, DECK + 0.00005), M["engrave"], root, align="RIGHT")
    text("LogoSub", "DIRECT DRIVE  ·  33 / 45 RPM", 0.0032, (0.190, -0.1665, DECK + 0.00005), M["engrave"], root, align="RIGHT")
    # power light
    cyl("PowerLed", 0.0018, 0.001, [M["red_gloss"]], (kx + 0.030, ky - 0.012, DECK + 0.0004), root, seg=24)


def build_cover(M, root):
    w, d, h = PLINTH[0] - 0.002, PLINTH[1] - 0.002, 0.092
    hinge = Vector((0, PLINTH[1] / 2 + 0.006, PLATE_Z + 0.004))
    pivot = empty("DustCover", hinge, root)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    bottom = [f for f in bm.faces if f.normal.z < -0.9]
    bmesh.ops.delete(bm, geom=bottom, context="FACES")
    centre = Vector((0, 0, PLATE_Z + h / 2 + 0.0005)) - hinge
    o = mesh_obj("DustCoverShell", bm, [M["acrylic"]], centre, pivot)
    bevel_mod(o, 0.010, 6)
    sol = o.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.004
    sol.offset = -1
    pivot.rotation_euler = (math.radians(-72), 0, 0)
    # hinges on the back of the plinth
    for sx in (-1, 1):
        box(f"Hinge{sx}", (0.034, 0.012, 0.030), [M["black_ano"]], (sx * 0.150, PLINTH[1] / 2 + 0.006, PLATE_Z - 0.008), root, bevel=0.0015)
        cyl(f"HingePin{sx}", 0.0035, 0.038, [M["chrome"]], (sx * 0.150, PLINTH[1] / 2 + 0.006, PLATE_Z + 0.004), root, axis="X")
    return pivot


def build():
    reset()
    M = build_materials()
    root = empty("Turntable")
    build_base(M, root)
    build_platter(M, root)
    build_tonearm(M, root)
    build_controls(M, root)
    if WITH_COVER:
        build_cover(M, root)
    return {"objects": len(bpy.data.collections[COL].all_objects)}


if __name__ != "lib":  # build_room.py loads this file only for its helpers
    result = build()
