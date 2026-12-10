"""
VECTOR RUSH — Blender modeling helpers (Blender 5.x, run headless).

Conventions (match the game after glTF's Z-up -> Y-up conversion):
  Blender +Y = barrel / forward   -> game -Z
  Blender +Z = up                 -> game +Y
  Blender +X = right              -> game +X
Units are meters. The weapon origin sits at the rear of the grip (where the right hand holds it).

Named nodes the game looks for:
  "body"      static weapon mesh (joined, multi-material)
  "mag", "bolt", "slide", "pump", "drum", "trigger", "hammer"   animated parts
  "arm_r", "arm_l"   posed first-person arms
  "muzzle"    empty at the barrel tip
  "sight"     empty on the optical axis at the optic (for ADS alignment)
  "reticle"   empty where the reflex/scope reticle is projected
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

# ----------------------------------------------------------------------------- scene / materials
PALETTE = {
    # name: (base color hex, metallic, roughness)
    'Polymer':    ('42464d', 0.0, 0.64),
    'PolymerDark': ('2e3136', 0.0, 0.72),
    'PolymerTan': ('6e675c', 0.0, 0.7),
    'OffWhite':   ('cfccc4', 0.0, 0.55),
    'Metal':      ('5a6068', 0.88, 0.34),
    'MetalLight': ('9aa0a8', 0.95, 0.24),
    'Steel':      ('a7adb4', 1.0, 0.22),
    'Accent':     ('4a6684', 0.2, 0.45),
    'Signal':     ('c8632f', 0.0, 0.5),
    'Rubber':     ('141517', 0.0, 0.9),
    'Wood':       ('5b3d2a', 0.0, 0.6),
    'Brass':      ('b08a45', 1.0, 0.3),
    'ShellRed':   ('8c2a24', 0.0, 0.5),
    'Lens':       ('6f8fa8', 0.2, 0.05),
    'Glove':      ('34383e', 0.0, 0.78),
    'GlovePad':   ('454a52', 0.0, 0.62),
    'Sleeve':     ('3a4250', 0.0, 0.92),
    'SleeveCuff': ('262a31', 0.0, 0.9),
    # player character
    'Armor':      ('5d646e', 0.25, 0.5),
    'ArmorDark':  ('3b4048', 0.3, 0.48),
    'Suit':       ('2d3138', 0.0, 0.85),
    'SuitDark':   ('1e2126', 0.0, 0.9),
    'Visor':      ('e0533f', 0.0, 0.2),
}


def hex_rgb(h):
    c = tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    # sRGB -> linear
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1.0,)


_mats = {}


def mat(name):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    col, metal, rough = PALETTE[name]
    bsdf.inputs['Base Color'].default_value = hex_rgb(col)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if name == 'Lens':
        bsdf.inputs['Alpha'].default_value = 0.25
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    _mats[name] = m
    return m


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_obj(name, bm, material):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    me.materials.append(mat(material))
    return link(ob)


def apply_mods(ob):
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        for m in list(ob.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception as e:
                print('modifier apply failed', ob.name, m.name, e)
                ob.modifiers.remove(m)


def bevel(ob, width=0.0015, segments=2, angle=40, apply=True):
    m = ob.modifiers.new('Bevel', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.use_clamp_overlap = True
    m.harden_normals = False
    if apply:
        apply_mods(ob)
    return ob


def smooth(ob, angle=35):
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
        except Exception:
            bpy.ops.object.shade_smooth()
    return ob


# ----------------------------------------------------------------------------- primitives
def profile(name, pts, width, material, x=0.0, bev=0.0015, segs=2):
    """Extrude a side-view polygon (list of (y, z)) symmetrically along X. The workhorse for silhouettes."""
    bm = bmesh.new()
    vs = [bm.verts.new((x - width / 2, y, z)) for (y, z) in pts]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(width, 0, 0), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm, material)
    if bev:
        bevel(ob, bev, segs)
    return ob


def plan_profile(name, pts, height, material, z=0.0, bev=0.0012, segs=2):
    """Extrude a top-view polygon (list of (x, y)) upward along Z."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, z)) for (x, y) in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, height), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm, material)
    if bev:
        bevel(ob, bev, segs)
    return ob


def box(name, size, loc, material, bev=0.0012, segs=2, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    ob = mesh_obj(name, bm, material)
    ob.location = loc
    ob.rotation_euler = rot
    if bev:
        bevel(ob, bev, segs, angle=30)
    return ob


def cyl(name, r, length, loc, material, axis='Y', segs=24, r2=None, bev=0.0008, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=length)
    ob = mesh_obj(name, bm, material)
    ob.location = loc
    if axis == 'Y':
        ob.rotation_euler = (math.radians(-90), 0, 0)
    elif axis == 'X':
        ob.rotation_euler = (0, math.radians(90), 0)
    if bev:
        bevel(ob, bev, 2, angle=30)
    return ob


def tube(name, r_out, r_in, length, loc, material, axis='Y', segs=28, bev=0.0006):
    """Hollow cylinder (rings, muzzle devices, scope bells)."""
    outer = cyl(name, r_out, length, loc, material, axis, segs, bev=0)
    inner = cyl(name + '_cut', r_in, length * 1.5, loc, material, axis, segs, bev=0)
    cut(outer, inner)
    if bev:
        bevel(outer, bev, 2, angle=30)
    return outer


def cut(ob, cutter, op='DIFFERENCE', keep=False):
    m = ob.modifiers.new('Bool', 'BOOLEAN')
    m.operation = op
    m.object = cutter
    try:
        m.solver = 'EXACT'
    except Exception:
        pass
    apply_mods(ob)
    if not keep:
        bpy.data.objects.remove(cutter, do_unlink=True)
    return ob


def cut_array(ob, cutter, count, offset, op='DIFFERENCE'):
    """Boolean an arrayed cutter (slots, serrations, flutes, vents)."""
    a = cutter.modifiers.new('Arr', 'ARRAY')
    a.count = count
    a.use_relative_offset = False
    a.use_constant_offset = True
    a.constant_offset_displace = offset
    apply_mods(cutter)
    return cut(ob, cutter, op)


def radial_cut(ob, make_cutter, count, axis_loc, axis='Y'):
    """Cut `count` copies of a cutter rotated around an axis (cylinder flutes, ports)."""
    for i in range(count):
        c = make_cutter()
        ang = 2 * math.pi * i / count
        if axis == 'Y':
            R = Matrix.Rotation(ang, 4, 'Y')
        else:
            R = Matrix.Rotation(ang, 4, axis)
        c.matrix_world = Matrix.Translation(axis_loc) @ R @ Matrix.Translation(-Vector(axis_loc)) @ c.matrix_world
        cut(ob, c)
    return ob


def join(objs, name):
    objs = [o for o in objs if o is not None]
    for o in objs:
        o.select_set(False)
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    ob = objs[0]
    ob.name = name
    ob.data.name = name
    # apply transforms so the joined mesh is in weapon space
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return ob


def empty(name, loc):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.02
    e.location = loc
    return link(e)


def set_origin(ob, loc):
    """Move the object origin to `loc` (pivot for animation) without moving geometry."""
    mw = ob.matrix_world.copy()
    off = mw.inverted() @ Vector(loc)
    ob.data.transform(Matrix.Translation(-off))
    ob.matrix_world = mw @ Matrix.Translation(off)
    return ob


# ----------------------------------------------------------------------------- hands & arms
FINGERS = {
    # name: (x offset across palm, segment lengths, radius)
    'index': (-0.025, (0.042, 0.025, 0.021), 0.0092),
    'middle': (-0.0075, (0.047, 0.029, 0.022), 0.0096),
    'ring': (0.0095, (0.044, 0.027, 0.021), 0.0091),
    'pinky': (0.025, (0.034, 0.021, 0.018), 0.0081),
}


def _basis(rot):
    """rot: Matrix (3x3/4x4) or sequence of (axis, degrees) world-frame rotations applied in order."""
    if isinstance(rot, Matrix):
        return rot.to_4x4()
    R = Matrix.Identity(4)
    for ax, deg in rot:
        R = Matrix.Rotation(math.radians(deg), 4, ax) @ R
    return R


def hand_skeleton(curls, thumb, spread=0.0):
    """Joint chains in hand space: +Y fingers, +Z back of hand, palm faces -Z, thumb toward -X."""
    pts, edges, radii = [], [], []

    def add(p, r):
        pts.append(Vector(p)); radii.append(r); return len(pts) - 1

    W = add((0, -0.058, 0.0), (0.029, 0.021))
    for f, (x0, segs, r) in FINGERS.items():
        j = curls.get(f, (10, 10, 10))
        mid = add((x0 * 0.62, -0.012, 0.0005), (0.0125, 0.0135))
        k = add((x0, 0.04, 0.002), (r * 1.12, r * 1.05))
        edges += [(W, mid), (mid, k)]
        R = Matrix.Rotation(math.radians(spread * x0 * 600), 3, 'Z')
        p = Vector((x0, 0.04, 0.002))
        prev = k
        for i, L in enumerate(segs):
            R = R @ Matrix.Rotation(math.radians(-j[i]), 3, 'X')
            p = p + R @ Vector((0, L, 0))
            rr = r * (1 - 0.1 * (i + 1))
            cur = add(p, (rr, rr * 0.92))
            edges.append((prev, cur)); prev = cur
    ty, tf1, tf2 = thumb
    Rb = Matrix.Rotation(math.radians(ty), 3, 'Z') @ Matrix.Rotation(math.radians(-38), 3, 'Y')
    p = Vector((-0.02, -0.04, -0.006))
    prev = add(p, (0.014, 0.013))
    edges.append((W, prev))
    for i, (L, fl) in enumerate(((0.034, 0), (0.029, tf1), (0.025, tf2))):
        Rb = Rb @ Matrix.Rotation(math.radians(-fl), 3, 'X')
        p = p + Rb @ Vector((0, L, 0))
        cur = add(p, (0.0118 - i * 0.0014, 0.0108 - i * 0.0013))
        edges.append((prev, cur)); prev = cur
    return pts, edges, radii, W


def arm(name, hand_pose, wrist_loc, hand_rot, arm_dir, length=0.36, mirror=False):
    """
    Organic first-person arm: Skin-modifier skeleton (hand + forearm) smoothed with Subdivision Surface,
    then a tactical sleeve, cuff band and knuckle guard on top.
    hand_rot: Matrix or [(axis, deg), ...]; wrist_loc: where the palm centre goes (weapon space);
    arm_dir: direction from wrist toward the elbow.
    """
    M = Matrix.Translation(wrist_loc) @ _basis(hand_rot)
    pts, edges, radii, wi = hand_skeleton(**hand_pose)
    wpts = [M @ p for p in pts]
    d = Vector(arm_dir).normalized()
    wrist = wpts[wi]
    e1 = len(wpts); wpts.append(wrist + d * 0.12); radii.append((0.034, 0.03))
    e2 = len(wpts); wpts.append(wrist + d * length); radii.append((0.036, 0.033))
    edges += [(wi, e1), (e1, e2)]
    me = bpy.data.meshes.new(name + '_skin')
    me.from_pydata([tuple(p) for p in wpts], edges, [])
    ob = link(bpy.data.objects.new(name + '_skin', me))
    me.materials.append(mat('Glove'))
    sk = ob.modifiers.new('Skin', 'SKIN')
    sk.use_smooth_shade = True
    sk.branch_smoothing = 0.6
    for i, r in enumerate(radii):
        sv = me.skin_vertices[0].data[i]
        sv.radius = r
        sv.use_root = (i == e2)
    sub = ob.modifiers.new('Sub', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_mods(ob)
    smooth(ob, 80)
    parts = [ob]
    # knuckle guard plate over the back of the hand
    kg = box(name + '_kg', (0.058, 0.022, 0.008), (0, 0.034, 0.0145), 'GlovePad', bev=0.003, segs=2)
    kg.matrix_world = M @ kg.matrix_world
    parts.append(kg)
    # sleeve over the forearm + cuff band + patch
    q = d.to_track_quat('Z', 'Y')
    def tube_along(nm, r1, r2, a, b, material):
        bm = bmesh.new()
        L = (b - a).length
        g = bmesh.ops.create_cone(bm, cap_ends=False, segments=22, radius1=r1, radius2=r2, depth=L)
        T = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=T, verts=g['verts'])
        o = mesh_obj(nm, bm, material)
        sol = o.modifiers.new('Sol', 'SOLIDIFY'); sol.thickness = 0.004
        apply_mods(o)
        smooth(o, 60)
        return o
    parts.append(tube_along(name + '_sleeve', 0.038, 0.044, wrist + d * 0.055, wrist + d * (length + 0.02), 'Sleeve'))
    parts.append(tube_along(name + '_fold', 0.0395, 0.041, wrist + d * 0.16, wrist + d * 0.19, 'SleeveCuff'))
    parts.append(tube_along(name + '_cuff', 0.0405, 0.0415, wrist + d * 0.05, wrist + d * 0.085, 'SleeveCuff'))
    a = join(parts, name)
    if mirror:
        a.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        a.data.flip_normals()
    return a


def hand_under(roll=0.0):
    """Basis for a support hand under a handguard (pre-mirror, right-hand frame):
    palm up, fingers pointing across to -X so they wrap up the far side, thumb along the near side."""
    B = Matrix(((0, -1, 0), (-1, 0, 0), (0, 0, -1))).transposed()
    return (Matrix.Rotation(math.radians(roll), 3, 'Y') @ B)


# Common hand poses (degrees of flexion per joint)
GRIP_R = dict(curls={'index': (14, 30, 20), 'middle': (70, 85, 50), 'ring': (74, 86, 50), 'pinky': (78, 86, 48)}, thumb=(40, 30, 20))
GRIP_L = dict(curls={'index': (40, 62, 40), 'middle': (48, 66, 44), 'ring': (52, 66, 44), 'pinky': (56, 66, 42)}, thumb=(-5, 8, 4))
PUMP_L = dict(curls={'index': (55, 72, 42), 'middle': (60, 76, 46), 'ring': (62, 76, 46), 'pinky': (65, 76, 46)}, thumb=(5, 20, 12))
FIST = dict(curls={'index': (60, 80, 48), 'middle': (66, 84, 50), 'ring': (70, 84, 50), 'pinky': (74, 84, 48)}, thumb=(40, 34, 22))
PISTOL_L = dict(curls={'index': (62, 70, 40), 'middle': (66, 76, 45), 'ring': (68, 76, 45), 'pinky': (70, 76, 45)}, thumb=(30, 10, 5))


# ----------------------------------------------------------------------------- render & export
def setup_render(res=(960, 540), samples=24):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('W')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.55, 0.58, 0.62, 1)
    bg.inputs[1].default_value = 0.25
    sc.world = world
    for name, loc, energy, size in (('Key', (0.9, -0.7, 1.2), 70, 0.8), ('Fill', (-1.1, 0.4, 0.6), 22, 1.2), ('Rim', (0.0, 1.4, 0.7), 45, 0.5)):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = energy
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0.2, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        link(lo)


def render_views(prefix, center, dist=0.9, views=('side', 'three', 'top', 'front', 'left'), ortho=None, hide=()):
    sc = bpy.context.scene
    cam_d = bpy.data.cameras.new('Cam')
    cam = bpy.data.objects.new('Cam', cam_d)
    link(cam)
    sc.camera = cam
    for o in hide:
        o.hide_render = True
    c = Vector(center)
    dirs = {
        'side': Vector((1, 0, 0.05)), 'left': Vector((-1, 0.05, 0.08)), 'three': Vector((0.8, -0.65, 0.4)),
        'top': Vector((0.02, 0, 1)), 'front': Vector((0.15, 1, 0.12)), 'back': Vector((0.3, -1, 0.35)),
    }
    out = []
    for v in views:
        d = dirs[v].normalized()
        cam.location = c + d * dist
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        if ortho:
            cam_d.type = 'ORTHO'
            cam_d.ortho_scale = ortho
        else:
            cam_d.type = 'PERSP'
            cam_d.lens = 50
        path = f'{prefix}_{v}.png'
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        out.append(path)
    for o in hide:
        o.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)
    return out


def render_fp(prefix, sight_loc, fov=58, hip=(0.19, -0.2, -0.42)):
    """Render the first-person hip view (camera at origin looking +Y) and the ADS view through the sight."""
    sc = bpy.context.scene
    cam_d = bpy.data.cameras.new('FP')
    cam_d.lens_unit = 'FOV'
    cam_d.angle = math.radians(fov)
    cam_d.clip_start = 0.005
    cam = bpy.data.objects.new('FP', cam_d)
    link(cam)
    sc.camera = cam
    res = sc.render.resolution_x, sc.render.resolution_y
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    # game hip offset (x right, y up, z back) -> blender (x, -z, y)
    hx, hy, hz = hip
    cam.location = (-hx, -(-hz), -hy)
    cam.location = Vector((-hx, hz, -hy))
    cam.rotation_euler = (math.radians(90), 0, 0)
    sc.render.filepath = f'{prefix}_fp_hip.png'
    bpy.ops.render.render(write_still=True)
    s = Vector(sight_loc)
    cam.location = s + Vector((0, -0.17, 0))
    sc.render.filepath = f'{prefix}_fp_ads.png'
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    sc.render.resolution_x, sc.render.resolution_y = res


def export_glb(path, objs, textures=True):
    for o in bpy.context.scene.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=16, export_draco_normal_quantization=12, export_draco_texcoord_quantization=12,
        export_yup=True, export_materials='EXPORT', export_extras=True,
        export_image_format='WEBP' if textures else 'NONE', export_image_quality=80, export_texcoords=textures,
    )


# ----------------------------------------------------------------------------- detail bake (AO + edge wear)
def _enable_gpu():
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                prefs.compute_device_type = kind
            except Exception:
                continue
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == kind]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == kind
                bpy.context.scene.cycles.device = 'GPU'
                return kind
    except Exception as e:
        print('gpu setup failed', e)
    bpy.context.scene.cycles.device = 'CPU'
    return 'CPU'


def _gltf_output_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g:
        return g
    g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    g.interface.new_socket('Thickness', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def bake_detail(objs, size=1024, samples=48, edge_radius=0.0022, tag='detail', ao_dist=0.06):
    """
    Shared-atlas detail bake for a set of meshes:
      R = ambient occlusion (exported as the glTF occlusion texture)
      G = edge mask from a Bevel-normal comparison (the game uses it for edge wear / chipped paint)
    Every material on these meshes gets the atlas wired to its glTF occlusion output.
    Returns the meshes that were baked.
    """
    import numpy as np
    meshes = [o for o in objs if o and o.type == 'MESH' and not any(m and m.name == 'Lens' for m in o.data.materials)]
    if not meshes:
        return []
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    dev = _enable_gpu()
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    world = sc.world or bpy.data.worlds.new('BakeWorld')
    world.use_nodes = True
    sc.world = world
    world.light_settings.distance = ao_dist  # local cavities only (arms must not shadow the gun)
    # --- one shared UV atlas
    for o in meshes:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='UVMap')
    for o in sc.objects:
        o.select_set(o in meshes)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.006, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    try:
        bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
    except Exception as e:
        print('pack failed', e)
    bpy.ops.object.mode_set(mode='OBJECT')
    mats = []
    for o in meshes:
        for m in o.data.materials:
            if m and m not in mats:
                mats.append(m)
    # --- bake targets
    def target(name):
        img = bpy.data.images.get(name) or bpy.data.images.new(name, size, size, alpha=False)
        img.generated_color = (1, 1, 1, 1)
        for m in mats:
            nt = m.node_tree
            n = nt.nodes.get('BakeTarget') or nt.nodes.new('ShaderNodeTexImage')
            n.name = 'BakeTarget'
            n.image = img
            nt.nodes.active = n
        return img
    ao = target(tag + '_ao')
    bpy.ops.object.bake(type='AO', margin=6, use_clear=True)
    # edge mask: emission = clamp((1 - dot(bevelN, N)) * k)
    saved = {}
    for m in mats:
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        saved[m] = [l.from_socket for l in nt.links if l.to_socket == out.inputs['Surface']]
        bev = nt.nodes.new('ShaderNodeBevel'); bev.samples = 8; bev.inputs['Radius'].default_value = edge_radius
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
        nt.links.new(bev.outputs['Normal'], dot.inputs[0]); nt.links.new(geo.outputs['Normal'], dot.inputs[1])
        inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
        nt.links.new(dot.outputs['Value'], inv.inputs[1])
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 6.0; mul.use_clamp = True
        nt.links.new(inv.outputs[0], mul.inputs[0])
        em = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(mul.outputs[0], em.inputs['Color'])
        nt.links.new(em.outputs[0], out.inputs['Surface'])
        for n in (bev, geo, dot, inv, mul, em):
            n['vr_tmp'] = 1
    edge = target(tag + '_edge')
    bpy.ops.object.bake(type='EMIT', margin=6, use_clear=True)
    for m in mats:
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.get('vr_tmp')]:
            nt.nodes.remove(n)
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        for s in saved[m]:
            nt.links.new(s, out.inputs['Surface'])
    # --- combine into one RGB atlas
    n = size * size * 4
    a = np.empty(n, dtype=np.float32); ao.pixels.foreach_get(a)
    e = np.empty(n, dtype=np.float32); edge.pixels.foreach_get(e)
    out_px = np.ones(n, dtype=np.float32)
    out_px[0::4] = a[0::4]
    # emission bakes in linear; store the mask as-is
    out_px[1::4] = e[0::4]
    out_px[2::4] = 0.0
    print(f'BAKE stats {tag}: ao mean {a[0::4].mean():.3f} min {a[0::4].min():.3f}, edge mean {e[0::4].mean():.3f} max {e[0::4].max():.3f}')
    det = bpy.data.images.get(tag) or bpy.data.images.new(tag, size, size, alpha=False)
    det.colorspace_settings.name = 'Non-Color'
    det.pixels.foreach_set(out_px)
    det.update()
    bake_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'renders', 'bakes')
    os.makedirs(bake_dir, exist_ok=True)
    det.filepath_raw = os.path.join(bake_dir, tag + '.png')
    det.file_format = 'PNG'
    det.save()
    det.pack()
    grp = _gltf_output_group()
    for m in mats:
        nt = m.node_tree
        bt = nt.nodes.get('BakeTarget')
        if bt:
            nt.nodes.remove(bt)
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = det; tex.interpolation = 'Linear'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
        g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = grp
        nt.links.new(sep.outputs['Red'], g.inputs['Occlusion'])
    for img in (ao, edge):
        bpy.data.images.remove(img)
    print(f'BAKE {tag}: {len(meshes)} meshes, {len(mats)} materials, {size}px on {dev}')
    return meshes


def export_tp(path, body, parts, ratio=0.18):
    """Third-person LOD: weapon only (no arms/lenses), decimated, for other players' hands."""
    import bmesh as _bm
    keep = [o for o in [body] + [p for p in parts if p] if o.type == 'MESH' and not any(m and m.name == 'Lens' for m in o.data.materials)]
    copies = []
    for o in keep:
        c = o.copy(); c.data = o.data.copy(); link(c)
        d = c.modifiers.new('Dec', 'DECIMATE'); d.ratio = ratio
        apply_mods(c)
        copies.append(c)
    tp = join(copies, 'body')
    tris = sum(len(p.vertices) - 2 for p in tp.data.polygons)
    export_glb(path, [tp], textures=False)
    bpy.data.objects.remove(tp, do_unlink=True)
    return tris


def render_thumb(path, center, dist, hide=()):
    """Loadout thumbnail: 3/4 product shot, transparent background, WebP."""
    sc = bpy.context.scene
    cam_d = bpy.data.cameras.new('Thumb')
    cam_d.type = 'ORTHO'
    cam = link(bpy.data.objects.new('Thumb', cam_d))
    sc.camera = cam
    for o in hide:
        o.hide_render = True
    c = Vector(center)
    d = Vector((1, -0.32, 0.22)).normalized()
    cam.location = c + d * 2.0
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_d.ortho_scale = dist * 0.92
    res = sc.render.resolution_x, sc.render.resolution_y
    sc.render.resolution_x, sc.render.resolution_y = 640, 300
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.quality = 88
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.resolution_x, sc.render.resolution_y = res
    for o in hide:
        o.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)
