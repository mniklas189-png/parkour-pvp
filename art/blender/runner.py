"""
VECTOR RUSH player character ("runner"): an armoured parkour operator built from rigid parts
parented to joint empties, so the game animates it procedurally (no skinning).
Usage:
  blender -b --factory-startup --python runner.py -- [--render]
Outputs:
  art/blender/runner.blend
  apps/client/public/models/runner.glb
  art/renders/runner_*.png  (with --render)

Joint names (the game looks these up): hips, spine, neck, shL/shR, elL/elR, hipL/hipR, kneeL/kneeR.
Materials the game recolours per skin: Armor, ArmorDark, Suit, SuitDark; team colour: Accent, Visor.
Blender +Y is the character's forward (game -Z), +Z up, +X the character's right.
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(__file__))
import importlib, vrlib
importlib.reload(vrlib)
from vrlib import *

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_GLB = os.path.join(ROOT, 'apps', 'client', 'public', 'models', 'runner.glb')
OUT_RENDER = os.path.join(ROOT, 'art', 'renders')


def front_profile(name, pts, depth, material, y=0.0, bev=0.012, segs=3):
    """Extrude a front-view polygon [(x, z)] along Y (depth centred on y)."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y - depth / 2, z)) for (x, z) in pts]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm, material)
    if bev:
        bevel(ob, bev, segs, angle=30)
    return ob


def side_profile(name, pts, width, material, x=0.0, bev=0.01, segs=2):
    """Extrude a side-view polygon [(y, z)] along X (width centred on x)."""
    return profile(name, pts, width, material, x=x, bev=bev, segs=segs)


def limb(name, a, b, r1, r2, material, segs=14):
    """Tapered round segment from point a to b (soft caps)."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    bm = bmesh.new()
    g = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=L)
    q = (b - a).normalized().to_track_quat('Z', 'Y')
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4(), verts=g['verts'])
    ob = mesh_obj(name, bm, material)
    bevel(ob, min(r1, r2) * 0.45, 2, angle=40)
    return ob


def rbox(name, size, loc, material, bev=None, rot=(0, 0, 0)):
    # rounded plates: bevel scales with the smallest dimension (soft armour, not blocks)
    if bev is None or bev < min(size) * 0.22:
        bev = max(bev or 0.0, min(0.035, min(size) * 0.3))
    return box(name, size, loc, material, bev=bev, segs=3, rot=rot)


def sphere(name, r, loc, material, scale=(1, 1, 1), segs=20, rings=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    ob = mesh_obj(name, bm, material)
    ob.location = loc
    return ob


def shell(name, center, r_out, r_in, length, material, facing=(0, 1), arc=0.55, r2_scale=1.0):
    """Curved armour plate wrapping a vertical limb: a tube section facing `facing` (x, y in the
    horizontal plane), covering about `arc` of the circumference, tapered by r2_scale toward the bottom."""
    bm = bmesh.new()
    segs = 24
    th = r_out - r_in
    fx, fy = facing
    a0 = math.atan2(fy, fx)
    half = math.pi * arc
    rings = []
    for k, (z, s) in enumerate(((length / 2, 1.0), (-length / 2, r2_scale))):
        ring_o, ring_i = [], []
        for i in range(segs + 1):
            a = a0 - half + 2 * half * i / segs
            ring_o.append(bm.verts.new((center[0] + math.cos(a) * r_out * s, center[1] + math.sin(a) * r_out * s, center[2] + z)))
            ring_i.append(bm.verts.new((center[0] + math.cos(a) * (r_out - th) * s, center[1] + math.sin(a) * (r_out - th) * s, center[2] + z)))
        rings.append((ring_o, ring_i))
    (to, ti), (bo, bi) = rings
    for i in range(segs):
        bm.faces.new((to[i], to[i + 1], bo[i + 1], bo[i]))
        bm.faces.new((ti[i + 1], ti[i], bi[i], bi[i + 1]))
        bm.faces.new((to[i + 1], to[i], ti[i], ti[i + 1]))
        bm.faces.new((bo[i], bo[i + 1], bi[i + 1], bi[i]))
    for ring in ((to, ti, bo, bi), ):
        pass
    bm.faces.new((to[0], ti[0], bi[0], bo[0]))
    bm.faces.new((to[-1], bo[-1], bi[-1], ti[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm, material)
    bevel(ob, th * 0.45, 2, angle=30)
    return ob


def joint(name, loc, parent=None):
    e = empty(name, loc)
    if parent:
        e.parent = parent
        e.location = loc
    bpy.context.view_layer.update()
    return e


DECIMATE = 0.16


def attach(obs, j):
    """Merge a body segment's pieces into one mesh and parent it to its joint (keeps world placement)."""
    obs = [o for o in obs if o is not None]
    for o in obs:
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        # one Catmull-Clark level rounds every plate and limb (the bevels keep the shapes crisp enough)
        sub = o.modifiers.new('Sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1
        apply_mods(o)
    merged = join(obs, 'm_' + j.name)
    # game budget: ~10k triangles for the whole character
    dec = merged.modifiers.new('Dec', 'DECIMATE'); dec.ratio = DECIMATE; dec.use_collapse_triangulate = False
    apply_mods(merged)
    smooth(merged, 70)
    obs = [merged]
    bpy.context.view_layer.update()
    inv = j.matrix_world.inverted()
    for o in obs:
        if o is None:
            continue
        mw = o.matrix_world.copy()
        o.parent = j
        o.matrix_world = mw
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_basis = inv @ mw
    return obs


def build(render):
    reset_scene()
    mats = ['Armor', 'ArmorDark', 'Suit', 'SuitDark', 'Rubber', 'Metal', 'Accent', 'Visor']
    for m in mats:
        mat(m)
    # ---------------------------------------------------------------- skeleton (world positions)
    root = joint('runner', (0, 0, 0))
    hips = joint('hips', (0, 0, 0.92), root)
    spine = joint('spine', (0, 0, 0.08), hips)
    neck = joint('neck', (0, 0, 0.56), spine)
    J = {}
    for s, sx in (('L', -1), ('R', 1)):
        J['sh' + s] = joint('sh' + s, (sx * 0.245, 0, 0.47), spine)
        J['el' + s] = joint('el' + s, (0, 0, -0.28), J['sh' + s])
        J['hip' + s] = joint('hip' + s, (sx * 0.1, 0, -0.05), hips)
        J['knee' + s] = joint('knee' + s, (0, 0, -0.43), J['hip' + s])
    bpy.context.view_layer.update()
    W = lambda j: j.matrix_world.translation.copy()

    # ---------------------------------------------------------------- pelvis / belt (hips)
    hp = []
    hp.append(front_profile('pelvis', [(-0.16, 0.99), (0.16, 0.99), (0.15, 0.86), (0.07, 0.78), (-0.07, 0.78), (-0.15, 0.86)], 0.22, 'Suit', bev=0.03))
    hp.append(rbox('belt', (0.35, 0.245, 0.055), (0, 0, 0.975), 'ArmorDark', bev=0.01))
    hp.append(rbox('buckle', (0.07, 0.02, 0.042), (0, 0.125, 0.975), 'Metal', bev=0.006))
    for sx in (-1, 1):
        hp.append(rbox(f'pouch{sx}', (0.06, 0.08, 0.09), (sx * 0.15, 0.06, 0.94), 'ArmorDark', bev=0.012))
        hp.append(rbox(f'pouchb{sx}', (0.05, 0.07, 0.08), (sx * 0.12, -0.11, 0.94), 'ArmorDark', bev=0.012))
        t = front_profile(f'tasset{sx}', [(0, 0.95), (0.11, 0.95), (0.12, 0.8), (0.02, 0.78)], 0.025, 'Armor', y=0.115, bev=0.008)
        t.location.x = sx * 0.035 if sx > 0 else -0.155
        hp.append(t)
    attach(hp, hips)

    # ---------------------------------------------------------------- torso (spine)
    tp = []
    # barrel-shaped torso (ribcage + waist) instead of a flat extrusion
    tp.append(sphere('ribcage', 1.0, (0, 0.0, 1.31), 'Suit', scale=(0.19, 0.125, 0.2), segs=24, rings=14))
    tp.append(limb('waist', (0, 0, 1.0), (0, 0, 1.24), 0.135, 0.16, 'Suit', segs=20))
    tp.append(sphere('shoulders', 1.0, (0, 0.0, 1.46), 'Suit', scale=(0.2, 0.11, 0.075), segs=20, rings=10))
    chest = front_profile('chest', [(-0.155, 1.17), (0.155, 1.17), (0.19, 1.3), (0.175, 1.45), (0.07, 1.5), (-0.07, 1.5), (-0.175, 1.45), (-0.19, 1.3)], 0.07, 'Armor', y=0.1, bev=0.018)
    cut(chest, rbox('cgroove', (0.012, 0.2, 0.5), (0, 0.15, 1.33), 'Armor', bev=0))
    tp.append(chest)
    tp.append(front_profile('abs', [(-0.12, 1.02), (0.12, 1.02), (0.14, 1.15), (-0.14, 1.15)], 0.05, 'ArmorDark', y=0.1, bev=0.012))
    tp.append(rbox('chest_strip', (0.26, 0.015, 0.016), (0, 0.137, 1.385), 'Accent', bev=0.004))
    tp.append(front_profile('backplate', [(-0.16, 1.12), (0.16, 1.12), (0.18, 1.42), (-0.18, 1.42)], 0.05, 'Armor', y=-0.12, bev=0.015))
    pack = rbox('pack', (0.27, 0.12, 0.3), (0, -0.2, 1.3), 'ArmorDark', bev=0.02)
    tp.append(pack)
    tp.append(rbox('pack_lid', (0.25, 0.13, 0.05), (0, -0.2, 1.465), 'Armor', bev=0.015))
    tp.append(rbox('pack_light', (0.012, 0.01, 0.18), (0.09, -0.262, 1.29), 'Accent', bev=0.003))
    tp.append(rbox('pack_light2', (0.012, 0.01, 0.18), (-0.09, -0.262, 1.29), 'Accent', bev=0.003))
    for sx in (-1, 1):
        tp.append(limb(f'canister{sx}', (sx * 0.155, -0.2, 1.17), (sx * 0.155, -0.2, 1.4), 0.032, 0.032, 'Metal', segs=12))
        tp.append(rbox(f'strap{sx}', (0.045, 0.3, 0.02), (sx * 0.1, -0.02, 1.49), 'SuitDark', bev=0.006))
    tp.append(limb('collar', (0, 0, 1.52), (0, 0, 1.58), 0.085, 0.075, 'ArmorDark', segs=18))
    tp.append(limb('neckpipe', (0, 0, 1.55), (0, 0, 1.66), 0.055, 0.052, 'SuitDark', segs=12))
    attach(tp, spine)

    # ---------------------------------------------------------------- head (neck)
    nk = []
    helm = sphere('helmet', 0.134, (0, -0.005, 1.72), 'Armor', scale=(0.93, 1.05, 1.0), segs=24, rings=14)
    cut(helm, rbox('helmcut', (0.4, 0.4, 0.2), (0, 0, 1.535), 'Armor', bev=0))
    nk.append(helm)
    visor = sphere('visor', 0.126, (0, 0.012, 1.72), 'Visor', scale=(0.97, 1.05, 0.46), segs=24, rings=12)
    cut(visor, rbox('vcut', (0.4, 0.3, 0.3), (0, -0.115, 1.72), 'Visor', bev=0))
    nk.append(visor)
    nk.append(rbox('jaw', (0.15, 0.075, 0.065), (0, 0.078, 1.632), 'ArmorDark', bev=0.022))
    nk.append(rbox('crest', (0.022, 0.17, 0.02), (0, -0.02, 1.85), 'ArmorDark', bev=0.008))
    for sx in (-1, 1):
        nk.append(limb(f'ear{sx}', (sx * 0.112, 0, 1.69), (sx * 0.138, 0, 1.69), 0.042, 0.036, 'ArmorDark', segs=16))
    nk.append(rbox('antenna', (0.008, 0.008, 0.09), (0.12, -0.03, 1.77), 'Metal', bev=0.002))
    attach(nk, neck)

    # ---------------------------------------------------------------- arms and legs
    for s, sx in (('L', -1), ('R', 1)):
        sh, el, hip, kn = W(J['sh' + s]), W(J['el' + s]), W(J['hip' + s]), W(J['knee' + s])
        up = []
        pd = sphere('pauldron' + s, 0.088, (sh.x + sx * 0.012, sh.y, sh.z - 0.005), 'Armor', scale=(1.12, 1.1, 0.85), segs=18, rings=10)
        cut(pd, rbox('pdcut' + s, (0.3, 0.3, 0.2), (sh.x, sh.y, sh.z - 0.145), 'Armor', bev=0))
        cut(pd, sphere('pdin' + s, 0.07, (sh.x + sx * 0.012, sh.y, sh.z - 0.03), 'Armor', scale=(1.1, 1.05, 0.8), segs=14, rings=8))
        up.append(pd)
        up.append(rbox('pd_strip' + s, (0.012, 0.1, 0.012), (sh.x + sx * 0.088, sh.y, sh.z + 0.0), 'Accent', bev=0.003))
        up.append(limb('upperarm' + s, (sh.x, sh.y, sh.z - 0.01), (el.x, el.y, el.z + 0.01), 0.062, 0.05, 'Suit'))
        up.append(rbox('biceppad' + s, (0.03, 0.07, 0.12), (sh.x + sx * 0.05, sh.y, sh.z - 0.15), 'ArmorDark', bev=0.01))
        attach(up, J['sh' + s])
        lo = []
        lo.append(limb('elbowpad' + s, (el.x, el.y - 0.035, el.z), (el.x, el.y - 0.06, el.z), 0.045, 0.04, 'ArmorDark', segs=14))
        lo.append(limb('forearm' + s, (el.x, el.y, el.z), (el.x, el.y, el.z - 0.24), 0.05, 0.04, 'Suit'))
        lo.append(shell('bracer' + s, (el.x, el.y, el.z - 0.12), 0.06, 0.047, 0.15, 'Armor', facing=(sx * 0.6, 0.8), arc=0.42, r2_scale=0.88))
        lo.append(sphere('glove' + s, 0.047, (el.x, el.y + 0.01, el.z - 0.295), 'SuitDark', scale=(0.85, 1.0, 1.15), segs=16, rings=10))
        lo.append(rbox('knuckle' + s, (0.072, 0.03, 0.035), (el.x, el.y + 0.045, el.z - 0.31), 'ArmorDark', bev=0.008))
        attach(lo, J['el' + s])
        th = []
        th.append(limb('thigh' + s, (hip.x, hip.y, hip.z + 0.03), (kn.x, kn.y, kn.z + 0.02), 0.085, 0.064, 'Suit', segs=16))
        th.append(shell('thighplate' + s, (hip.x, hip.y, hip.z - 0.2), 0.094, 0.08, 0.22, 'Armor', facing=(sx * 0.35, 0.94), arc=0.36, r2_scale=0.86))
        if sx > 0:
            th.append(rbox('holster', (0.05, 0.12, 0.17), (hip.x + 0.085, hip.y - 0.01, hip.z - 0.17), 'ArmorDark', bev=0.014))
        attach(th, J['hip' + s])
        sn = []
        sn.append(sphere('kneepad' + s, 0.058, (kn.x, kn.y + 0.045, kn.z), 'ArmorDark', scale=(1.0, 0.75, 1.1), segs=16, rings=10))
        sn.append(limb('shin' + s, (kn.x, kn.y, kn.z), (kn.x, kn.y - 0.01, kn.z - 0.34), 0.062, 0.048, 'Suit', segs=16))
        sn.append(shell('shinguard' + s, (kn.x, kn.y, kn.z - 0.18), 0.072, 0.06, 0.24, 'Armor', facing=(0, 1), arc=0.34, r2_scale=0.82))
        sn.append(sphere('calf' + s, 0.055, (kn.x, kn.y - 0.018, kn.z - 0.12), 'Suit', scale=(0.95, 0.9, 1.6), segs=14, rings=8))
        az = kn.z - 0.36
        boot = side_profile('boot' + s, [(-0.075, az + 0.1), (0.03, az + 0.1), (0.06, az + 0.06), (0.15, az + 0.04), (0.16, az + 0.005), (0.15, az - 0.035), (-0.08, az - 0.035), (-0.09, az + 0.02)], 0.1, 'SuitDark', x=kn.x, bev=0.03)
        sole = side_profile('sole' + s, [(-0.085, az - 0.02), (0.155, az - 0.02), (0.15, az - 0.045), (-0.08, az - 0.045)], 0.105, 'Rubber', x=kn.x, bev=0.006)
        sn += [boot, sole, rbox('toecap' + s, (0.095, 0.05, 0.04), (kn.x, kn.y + 0.12, az + 0.01), 'ArmorDark', bev=0.012)]
        attach(sn, J['knee' + s])

    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in meshes:
        smooth(o, 40)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    bake_detail(meshes, size=1024, tag='runner_detail', ao_dist=0.12, edge_radius=0.004)
    allobjs = list(bpy.context.scene.objects)
    export_glb(OUT_GLB, allobjs)
    print(f'TRIS runner: {tris}')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'blender', 'runner.blend'))
    if render:
        setup_render()
        render_views(os.path.join(OUT_RENDER, 'runner'), (0, 0, 0.95), dist=4.2, views=('three', 'front', 'side', 'back'))


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    build('--render' in argv)
