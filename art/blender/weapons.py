"""
Builds every VECTOR RUSH weapon. Usage:
  blender -b --factory-startup --python weapons.py -- <weapon|all> [--render] [--no-export]
Outputs:
  art/blender/weapons/<id>.blend       editable source
  apps/client/public/models/weapons/<id>.glb
  art/renders/<id>_*.png                inspection renders (with --render)
"""
import bpy, sys, os, math
from mathutils import Vector
sys.path.insert(0, os.path.dirname(__file__))
import importlib, vrlib
importlib.reload(vrlib)
from vrlib import *

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_BLEND = os.path.join(ROOT, 'art', 'blender', 'weapons')
OUT_GLB = os.path.join(ROOT, 'apps', 'client', 'public', 'models', 'weapons')
OUT_RENDER = os.path.join(ROOT, 'art', 'renders')
OUT_THUMB = os.path.join(ROOT, 'apps', 'client', 'public', 'models', 'thumbs')
for d in (OUT_BLEND, OUT_GLB, OUT_RENDER, OUT_THUMB):
    os.makedirs(d, exist_ok=True)


def rail(name, y0, y1, z, width=0.021, material='Metal'):
    """Picatinny-style top rail with cross slots."""
    r = profile(name, [(y0, z), (y1, z), (y1, z + 0.007), (y1 - 0.002, z + 0.0095), (y0 + 0.002, z + 0.0095), (y0, z + 0.007)], width, material, bev=0.0006)
    n = int((y1 - y0 - 0.004) / 0.01)
    c = box(name + '_slots', (width * 1.2, 0.0052, 0.004), (0, y0 + 0.006, z + 0.009), material, bev=0)
    cut_array(r, c, n, (0, 0.01, 0))
    return r


def reflex(name, y, z, w=0.036, h=0.034, depth=0.034):
    """Open reflex sight: angled hood with a real window, tinted lens, mount and brightness knob.
    Returns (body parts, lens, optical-axis point)."""
    base = profile(name + '_mount', [(y - 0.024, z), (y + 0.022, z), (y + 0.018, z + 0.009), (y - 0.02, z + 0.009)], 0.026, 'Metal', bev=0.0008)
    zc = z + 0.009 + h / 2
    hood = profile(name + '_hood', [(y - depth / 2, z + 0.009), (y + depth / 2, z + 0.009), (y + depth / 2 - 0.004, z + 0.009 + h), (y - depth / 2 + 0.008, z + 0.009 + h * 0.92)], w, 'Polymer', bev=0.0025, segs=3)
    win = box(name + '_win', (w - 0.0065, depth * 3, h - 0.0085), (0, y, zc + 0.0005), 'Polymer', bev=0)
    cut(hood, win)
    lens = box(name + '_lens', (w - 0.006, 0.0012, h - 0.008), (0, y + depth * 0.22, zc), 'Lens', bev=0)
    knob = cyl(name + '_knob', 0.0062, 0.009, (w / 2 + 0.003, y - 0.004, z + 0.022), 'Metal', axis='X', segs=18)
    emitter = box(name + '_emit', (0.006, 0.005, 0.004), (0, y - depth / 2 + 0.004, z + 0.011), 'Metal', bev=0.0005)
    return [base, hood, knob, emitter], lens, Vector((0, y, zc))


def curved_mag(name, top_y0, top_y1, top_z, depth, forward, width, material='Polymer', n=10):
    """Forward-curving box magazine (parabolic sweep)."""
    k = forward / (depth * depth)
    front = [(top_y1 + k * d * d * 1.05, top_z - d) for d in [depth * i / n for i in range(n + 1)]]
    rear = [(top_y0 + k * d * d, top_z - d) for d in [depth * i / n for i in reversed(range(n + 1))]]
    return profile(name, front + rear, width, material, bev=0.0018, segs=2)


def finish(wid, body_parts, parts, arms, extras, sight, reticle, muzzle, render=True, export=True, center=(0, 0.14, -0.03), dist=1.3):
    body = join(body_parts, 'body')
    smooth(body, 32)
    objs = [body] + [p for p in parts if p] + arms
    for p in parts + arms:
        if p:
            smooth(p, 32)
    objs += [empty('sight', sight), empty('reticle', reticle), empty('muzzle', muzzle)]
    for e in extras:
        objs.append(e)
    if export:
        # third-person copy first (no detail texture: it is tiny on screen), then bake the first-person atlas
        tp_tris = export_tp(os.path.join(OUT_GLB, f'{wid}_tp.glb'), body, parts)
        bake_detail([body] + [p for p in parts if p] + arms, tag=f'{wid}_detail')
        export_glb(os.path.join(OUT_GLB, f'{wid}.glb'), objs)
        fp_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in [body] + [p for p in parts if p] + arms)
        print(f'TRIS {wid}: first-person {fp_tris}, third-person {tp_tris}')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_BLEND, f'{wid}.blend'))
    if render:
        setup_render()
        render_thumb(os.path.join(OUT_THUMB, f'{wid}.webp'), center, dist, hide=arms + [o for o in objs if o.type == 'EMPTY'])
        pre = os.path.join(OUT_RENDER, wid)
        render_views(pre, center, dist=dist, views=('side', 'three', 'left', 'top', 'front'), hide=arms)
        render_views(pre + '_arms', center, dist=dist * 1.15, views=('back', 'three'))
        render_fp(pre, sight)


def std_grip(color='PolymerDark', guard_color='Polymer', y_off=0.0):
    """Shared ergonomic pistol grip + trigger guard + trigger (keeps the right-hand pose consistent)."""
    o = y_off
    grip = profile('grip', [(o - 0.03, -0.028), (o + 0.006, -0.028), (o + 0.002, -0.045), (o - 0.006, -0.075), (o - 0.016, -0.115), (o - 0.022, -0.128), (o - 0.058, -0.13), (o - 0.062, -0.12), (o - 0.052, -0.07), (o - 0.05, -0.048), (o - 0.062, -0.036), (o - 0.058, -0.028)], 0.031, color, bev=0.0035, segs=3)
    for i in range(3):
        cut(grip, cyl(f'groove{i}', 0.006, 0.05, (0, o + 0.002 - i * 0.004, -0.058 - i * 0.02), color, axis='X', segs=14, bev=0))
    guard = profile('tguard', [(o - 0.012, -0.03), (o + 0.048, -0.03), (o + 0.048, -0.036), (o + 0.036, -0.063), (o - 0.008, -0.063), (o - 0.008, -0.057), (o + 0.03, -0.057), (o + 0.04, -0.036), (o - 0.012, -0.036)], 0.012, guard_color, bev=0.001)
    trigger = profile('trigger', [(o + 0.012, -0.03), (o + 0.02, -0.03), (o + 0.025, -0.045), (o + 0.021, -0.055), (o + 0.017, -0.051), (o + 0.017, -0.04)], 0.006, 'MetalLight', bev=0.0006)
    set_origin(trigger, (0, o + 0.016, -0.031))
    return grip, guard, trigger


def right_arm(y_off=0.0, z_off=0.0, direction=(0.42, -1, -0.8)):
    return arm('arm_r', GRIP_R, (0.03, -0.034 + y_off, -0.078 + z_off), [('Y', 90), ('X', -16), ('Z', 3)], direction)


def lens_disc(name, r, y, z, axis_len=0.0015):
    return cyl(name, r, axis_len, (0, y, z), 'Lens', axis='Y', segs=28, bev=0)


# =============================================================================== KESTREL — assault rifle
def kestrel(render, export):
    reset_scene()
    W = 0.034
    # upper receiver: chamfered top edges, ejection port, forward assist, brass deflector
    upper = profile('upper', [(-0.075, 0.0), (0.205, 0.0), (0.205, 0.047), (0.196, 0.056), (-0.052, 0.056), (-0.075, 0.046)], W, 'Metal', bev=0.0018)
    for sx in (1, -1):
        ch = box('ch', (0.012, 0.3, 0.012), (sx * W / 2, 0.065, 0.056), 'Metal', bev=0, rot=(0, math.radians(45), 0))
        cut(upper, ch)
    port = box('port', (0.02, 0.058, 0.015), (W / 2, 0.062, 0.03), 'Metal', bev=0)
    cut(upper, port)
    bolt = box('bolt', (0.004, 0.054, 0.012), (W / 2 - 0.006, 0.062, 0.03), 'MetalLight', bev=0.0006)
    fa = cyl('fa', 0.0068, 0.024, (W / 2 + 0.005, -0.022, 0.037), 'Metal', axis='Y', segs=18)
    deflect = profile('deflect', [(0.0, 0.016), (0.03, 0.016), (0.034, 0.044), (0.008, 0.044)], 0.012, 'Metal', x=W / 2 + 0.003, bev=0.0012)
    top = rail('rail', -0.055, 0.205, 0.056)
    # lower receiver with flared magwell and bolt catch
    lower = profile('lower', [(-0.062, -0.001), (0.142, -0.001), (0.142, -0.02), (0.122, -0.028), (0.116, -0.052), (0.104, -0.062), (0.052, -0.062), (0.046, -0.03), (-0.035, -0.03), (-0.062, -0.02)], W * 0.94, 'Polymer', bev=0.0022, segs=3)
    well = profile('flare', [(0.05, -0.05), (0.118, -0.05), (0.122, -0.064), (0.048, -0.064)], W * 1.14, 'Polymer', bev=0.002)
    catch = box('catch', (0.004, 0.016, 0.01), (-W / 2 - 0.002, 0.045, -0.012), 'Metal', bev=0.0008)
    grip, guard, trigger = std_grip()
    selector = box('selector', (0.004, 0.016, 0.006), (W / 2 + 0.002, -0.014, -0.012), 'Metal', bev=0.0008)
    selmark = box('selmark', (0.0045, 0.004, 0.004), (W / 2 + 0.002, -0.004, -0.012), 'Signal', bev=0.0004)
    # handguard: octagonal tube with M-slots, top rail, end cap
    hg = cyl('handguard', 0.028, 0.27, (0, 0.343, 0.03), 'Polymer', axis='Y', segs=8, bev=0)
    hg.rotation_euler = (math.radians(-90), math.radians(22.5), 0)
    for zz in (0.022, 0.038):
        slot = box('hgslot', (0.08, 0.019, 0.0065), (0, 0.24, zz), 'Polymer', bev=0)
        cut_array(hg, slot, 6, (0, 0.036, 0))
    slot2 = box('hgslot2', (0.012, 0.02, 0.08), (0, 0.255, 0.03), 'Polymer', bev=0)
    cut_array(hg, slot2, 5, (0, 0.042, 0))
    bevel(hg, 0.0022, 2, angle=30)
    hgrail = rail('hgrail', 0.208, 0.475, 0.056)
    cap = cyl('hgcap', 0.03, 0.012, (0, 0.481, 0.03), 'Metal', axis='Y', segs=8)
    cap.rotation_euler = (math.radians(-90), math.radians(22.5), 0)
    barrel = cyl('barrel', 0.0088, 0.13, (0, 0.548, 0.03), 'Metal', axis='Y', segs=20)
    brake = cyl('brake', 0.0145, 0.06, (0, 0.624, 0.03), 'Metal', axis='Y', segs=24, bev=0.001)
    for i in range(3):
        cut(brake, box(f'port{i}', (0.05, 0.0065, 0.012), (0, 0.604 + i * 0.012, 0.03), 'Metal', bev=0))
    cut(brake, cyl('bore', 0.0045, 0.09, (0, 0.624, 0.03), 'Metal', axis='Y', segs=12, bev=0))
    # magazine (forward curve, witness ribs, baseplate)
    mag = curved_mag('mag', 0.056, 0.114, -0.03, 0.175, 0.05, 0.026)
    for i in range(3):
        rib = box(f'rib{i}', (0.032, 0.045, 0.0028), (0, 0.098 + 0.012 * i, -0.105 - i * 0.026), 'Polymer', bev=0)
        rib.rotation_euler = (math.radians(-14 - 4 * i), 0, 0)
        cut(mag, rib)
    base = box('magbase', (0.03, 0.072, 0.011), (0, 0.133, -0.207), 'PolymerDark', bev=0.0025, rot=(math.radians(-24), 0, 0))
    mag = join([mag, base], 'mag')
    set_origin(mag, (0, 0.085, -0.03))
    # stock: buffer tube + collapsible stock with cheek riser and QD point
    tube_ = cyl('buffer', 0.0158, 0.21, (0, -0.165, 0.028), 'Metal', axis='Y', segs=22)
    castle = cyl('castle', 0.019, 0.012, (0, -0.07, 0.028), 'Metal', axis='Y', segs=12)
    stock = profile('stock', [(-0.17, 0.046), (-0.305, 0.054), (-0.318, 0.048), (-0.318, -0.07), (-0.303, -0.076), (-0.262, -0.026), (-0.2, 0.004), (-0.17, 0.01)], 0.032, 'Polymer', bev=0.003, segs=3)
    cut(stock, profile('lighten', [(-0.262, -0.006), (-0.215, 0.012), (-0.215, 0.03), (-0.287, 0.034), (-0.297, 0.004)], 0.06, 'Polymer', bev=0))
    pad = box('buttpad', (0.036, 0.014, 0.13), (0, -0.322, -0.01), 'Rubber', bev=0.003)
    cheek = profile('cheek', [(-0.205, 0.04), (-0.295, 0.047), (-0.295, 0.064), (-0.205, 0.058)], 0.026, 'Accent', bev=0.002)
    charge = profile('charging', [(-0.084, 0.043), (-0.062, 0.043), (-0.064, 0.052), (-0.084, 0.052)], 0.05, 'Metal', bev=0.0012)
    # optics: reflex + folded backup iron
    sight_parts, lens, sight_pt = reflex('red', 0.018, 0.0655)
    bus = profile('bus', [(-0.046, 0.0655), (-0.022, 0.0655), (-0.026, 0.0705), (-0.046, 0.0705)], 0.02, 'Metal', bev=0.0008)
    fsight = profile('fsight', [(0.43, 0.0655), (0.455, 0.0655), (0.452, 0.071), (0.433, 0.071)], 0.02, 'Metal', bev=0.0008)
    body_parts = [upper, bolt, fa, deflect, top, lower, well, catch, guard, grip, selector, selmark, hg, hgrail, cap, barrel, brake, tube_, castle, stock, pad, cheek, charge, bus, fsight] + sight_parts
    arms = [
        right_arm(),
        arm('arm_l', GRIP_L, (0.006, 0.33, -0.016), hand_under(roll=-18), (0.5, -1, -0.95), mirror=True),
    ]
    finish('kestrel', body_parts, [mag, trigger, lens], arms, [], sight_pt, sight_pt, (0, 0.655, 0.03), render, export)



# =============================================================================== HALBERD — bullpup burst rifle
def halberd(render, export):
    reset_scene()
    W = 0.04
    # monolithic bullpup shell (off-white furniture), stock integrated
    shell = profile('shell', [(-0.39, -0.075), (-0.39, 0.045), (-0.36, 0.06), (-0.12, 0.06), (0.0, 0.052), (0.22, 0.05), (0.27, 0.034), (0.28, 0.01), (0.26, -0.012), (0.2, -0.03), (0.06, -0.03), (0.05, -0.03), (-0.062, -0.03), (-0.062, -0.075)], W, 'OffWhite', bev=0.004, segs=3)
    for sx in (1, -1):
        cut(shell, box('ch', (0.02, 0.7, 0.02), (sx * W / 2, -0.06, 0.06), 'OffWhite', bev=0, rot=(0, math.radians(45), 0)))
    # side panels and vents
    for sx in (1, -1):
        panel = profile('panel', [(-0.3, -0.05), (-0.13, -0.05), (-0.12, 0.03), (-0.29, 0.03)], 0.004, 'Polymer', x=sx * (W / 2 + 0.001), bev=0.001)
        cut(shell, panel)
    vents = box('vents', (0.06, 0.012, 0.005), (0, 0.11, 0.02), 'OffWhite', bev=0)
    cut_array(shell, vents, 5, (0, 0.022, 0))
    port = box('port', (0.02, 0.05, 0.016), (W / 2, -0.2, 0.02), 'OffWhite', bev=0)
    cut(shell, port)
    butt = box('butt', (0.044, 0.016, 0.13), (0, -0.395, -0.012), 'Rubber', bev=0.003)
    cheek = profile('cheek', [(-0.34, 0.06), (-0.16, 0.06), (-0.16, 0.066), (-0.34, 0.066)], 0.03, 'Polymer', bev=0.0015)
    top = rail('rail', -0.14, 0.22, 0.05)
    grip, guard, trigger = std_grip('Polymer', 'OffWhite')
    longguard = profile('lguard', [(-0.06, -0.028), (0.05, -0.028), (0.05, -0.04), (-0.06, -0.04)], 0.012, 'OffWhite', bev=0.0015)
    # magazine behind the grip
    mag = curved_mag('mag', -0.165, -0.1, -0.03, 0.15, 0.02, 0.026)
    mag = join([mag, box('magbase', (0.03, 0.07, 0.01), (0, -0.115, -0.18), 'PolymerDark', bev=0.002, rot=(math.radians(-10), 0, 0))], 'mag')
    set_origin(mag, (0, -0.13, -0.03))
    # barrel, gas tube, flash hider
    barrel = cyl('barrel', 0.0092, 0.25, (0, 0.39, 0.012), 'Metal', axis='Y', segs=20)
    gas = cyl('shroud', 0.0165, 0.1, (0, 0.32, 0.012), 'Polymer', axis='Y', segs=16)
    cut_array(gas, box('sv', (0.05, 0.012, 0.006), (0, 0.285, 0.012), 'Polymer', bev=0), 4, (0, 0.022, 0))
    fh = tube('flash', 0.013, 0.006, 0.05, (0, 0.53, 0.012), 'Metal', segs=24)
    for i in range(4):
        sl = box('prong', (0.003, 0.04, 0.04), (0, 0.548, 0.012), 'Metal', bev=0)
        sl.rotation_euler = (0, math.radians(45 * i), 0)
        cut(fh, sl)
    # 2x prism optic: housing, objective/eyepiece lenses
    zc = 0.098
    housing = profile('prism', [(-0.06, 0.059), (0.07, 0.059), (0.07, 0.112), (0.045, 0.124), (-0.04, 0.124), (-0.06, 0.112)], 0.04, 'Polymer', bev=0.003, segs=3)
    cut(housing, cyl('bore', 0.0145, 0.2, (0, 0.0, zc), 'Polymer', axis='Y', segs=28, bev=0))
    hood = tube('hood', 0.019, 0.0145, 0.03, (0, 0.082, zc), 'Polymer', segs=28)
    eye = tube('eyecup', 0.018, 0.0145, 0.022, (0, -0.07, zc), 'Rubber', segs=28)
    lensF = lens_disc('lensF', 0.0147, 0.07, zc)
    lensR = lens_disc('lensR', 0.0147, -0.055, zc)
    turret = cyl('turret', 0.007, 0.012, (0, 0.005, 0.128), 'Metal', axis='Z', segs=18)
    sidet = cyl('sidet', 0.007, 0.012, (0.026, 0.005, zc), 'Metal', axis='X', segs=18)
    mark = box('mark', (0.002, 0.03, 0.004), (W / 2 + 0.0012, -0.25, -0.03), 'Signal', bev=0.0004)
    body_parts = [shell, butt, cheek, top, grip, guard, longguard, barrel, gas, fh, housing, hood, eye, turret, sidet, mark]
    arms = [
        right_arm(),
        arm('arm_l', GRIP_L, (0.006, 0.19, -0.044), hand_under(roll=-14), (0.5, -1, -0.95), mirror=True),
    ]
    finish('halberd', body_parts, [mag, trigger, lensF, lensR], arms, [], (0, -0.06, zc), (0, 0.07, zc), (0, 0.56, 0.012), render, export)


# =============================================================================== WISP — SMG
def wisp(render, export):
    reset_scene()
    W = 0.036
    recv = profile('recv', [(-0.085, -0.01), (-0.085, 0.045), (-0.07, 0.055), (0.17, 0.055), (0.19, 0.04), (0.19, 0.0), (0.12, -0.03), (0.06, -0.03), (0.05, -0.01)], W, 'Polymer', bev=0.003, segs=3)
    for sx in (1, -1):
        cut(recv, box('ch', (0.014, 0.4, 0.014), (sx * W / 2, 0.05, 0.055), 'Polymer', bev=0, rot=(0, math.radians(45), 0)))
    port = box('port', (0.02, 0.045, 0.014), (W / 2, 0.02, 0.03), 'Polymer', bev=0)
    cut(recv, port)
    cut_array(recv, box('vent', (0.05, 0.008, 0.016), (0, 0.11, 0.028), 'Polymer', bev=0), 4, (0, 0.016, 0))
    stripe = box('stripe', (0.002, 0.16, 0.006), (W / 2 + 0.0008, 0.05, 0.044), 'Accent', bev=0.0005)
    top = rail('rail', -0.07, 0.17, 0.055, width=0.019)
    grip, guard, trigger = std_grip()
    # magazine well + straight stick magazine ahead of the trigger guard
    well = profile('well', [(0.055, -0.01), (0.105, -0.01), (0.1, -0.06), (0.06, -0.06)], W * 0.9, 'Polymer', bev=0.002)
    mag = profile('mag', [(0.062, -0.03), (0.098, -0.03), (0.108, -0.215), (0.074, -0.215)], 0.024, 'PolymerDark', bev=0.002)
    for i in range(4):
        cut(mag, box(f'mr{i}', (0.03, 0.008, 0.012), (0.012, 0.085, -0.08 - i * 0.03), 'PolymerDark', bev=0))
    mag = join([mag, box('magbase', (0.028, 0.044, 0.01), (0, 0.091, -0.218), 'Polymer', bev=0.002)], 'mag')
    set_origin(mag, (0, 0.08, -0.03))
    # shroud with holes (barrel), muzzle
    shroud = cyl('shroud', 0.02, 0.16, (0, 0.27, 0.028), 'Metal', axis='Y', segs=20, bev=0)
    for k in range(4):
        h = cyl('hole', 0.0045, 0.08, (0, 0.215, 0.028), 'Metal', axis='X', segs=10, bev=0)
        h.rotation_euler = (0, math.radians(90), math.radians(45 * k))
        cut_array(shroud, h, 5, (0, 0.022, 0))
    bevel(shroud, 0.0012, 2)
    cut(shroud, cyl('sbore', 0.006, 0.2, (0, 0.27, 0.028), 'Metal', axis='Y', segs=12, bev=0))
    muzzle = tube('mz', 0.016, 0.006, 0.02, (0, 0.355, 0.028), 'Metal', segs=20)
    # vertical foregrip
    fg = profile('foregrip', [(0.15, -0.0), (0.19, -0.0), (0.185, -0.1), (0.176, -0.11), (0.158, -0.11), (0.152, -0.1)], 0.028, 'PolymerDark', bev=0.003, segs=3)
    fgrail = box('fgrail', (0.024, 0.06, 0.014), (0, 0.17, -0.006), 'Polymer', bev=0.0015)
    # skeletal stock
    rods = [cyl(f'rod{i}', 0.0045, 0.22, (sx * 0.012, -0.19, zz), 'Metal', axis='Y', segs=12) for i, (sx, zz) in enumerate(((1, 0.03), (-1, 0.03), (1, -0.005), (-1, -0.005)))]
    spad = profile('spad', [(-0.31, 0.05), (-0.29, 0.05), (-0.29, -0.06), (-0.31, -0.065)], 0.036, 'Rubber', bev=0.003)
    hinge = box('hinge', (0.04, 0.02, 0.05), (0, -0.09, 0.012), 'Metal', bev=0.002)
    charge = box('charge', (0.012, 0.03, 0.01), (-W / 2 - 0.004, 0.08, 0.045), 'Metal', bev=0.0012)
    sight_parts, lens, sight_pt = reflex('mini', 0.035, 0.0645, w=0.03, h=0.028, depth=0.026)
    lowerf = profile('lowerf', [(-0.075, -0.008), (0.056, -0.008), (0.05, -0.03), (-0.062, -0.03), (-0.075, -0.02)], W * 0.92, 'Polymer', bev=0.002)
    body_parts = [recv, lowerf, stripe, top, grip, guard, well, shroud, muzzle, fg, fgrail, spad, hinge, charge] + rods + sight_parts
    # support hand wrapped around the vertical foregrip (mirrored grip pose)
    arms = [
        right_arm(),
        arm('arm_l', FIST, (0.024, 0.165, -0.058), [('Y', 90), ('X', -4), ('Z', 2)], (0.55, -1, -0.55), mirror=True),
    ]
    finish('wisp', body_parts, [mag, trigger, lens], arms, [], sight_pt, sight_pt, (0, 0.365, 0.028), render, export, center=(0, 0.03, -0.04), dist=1.0)


# =============================================================================== BREAKER — pump shotgun
def breaker(render, export):
    reset_scene()
    W = 0.04
    recv = profile('recv', [(-0.07, -0.028), (-0.07, 0.048), (-0.05, 0.058), (0.13, 0.058), (0.14, 0.05), (0.14, -0.028)], W, 'Metal', bev=0.0025, segs=2)
    cut(recv, box('eport', (0.02, 0.06, 0.02), (W / 2, 0.06, 0.032), 'Metal', bev=0))
    cut(recv, box('lport', (0.026, 0.07, 0.02), (0, 0.07, -0.028), 'Metal', bev=0))
    grip, guard, trigger = std_grip('PolymerDark', 'Metal')
    barrel = cyl('barrel', 0.0115, 0.5, (0, 0.39, 0.036), 'Metal', axis='Y', segs=24)
    magt = cyl('magtube', 0.0115, 0.4, (0, 0.34, 0.006), 'Metal', axis='Y', segs=20)
    clamp = box('clamp', (0.03, 0.02, 0.048), (0, 0.5, 0.021), 'Metal', bev=0.002)
    cap = cyl('magcap', 0.0135, 0.025, (0, 0.552, 0.006), 'MetalLight', axis='Y', segs=20)
    # ventilated heat shield over the barrel
    hs = profile('heatshield', [(0.15, 0.03), (0.45, 0.03), (0.45, 0.05), (0.44, 0.056), (0.16, 0.056), (0.15, 0.05)], 0.03, 'Polymer', bev=0.0015)
    cut(hs, cyl('hsin', 0.0118, 0.5, (0, 0.3, 0.036), 'Polymer', axis='Y', segs=20, bev=0))
    cut_array(hs, box('hsv', (0.06, 0.02, 0.008), (0, 0.18, 0.046), 'Polymer', bev=0), 6, (0, 0.045, 0))
    bead = box('bead', (0.004, 0.008, 0.008), (0, 0.63, 0.05), 'Signal', bev=0.001)
    front = profile('front', [(0.615, 0.047), (0.64, 0.047), (0.636, 0.058), (0.62, 0.058)], 0.006, 'Metal', bev=0.0006)
    ghost = tube('ghost', 0.009, 0.0042, 0.004, (0, -0.03, 0.076), 'Metal', segs=20)
    ghostbase = profile('gbase', [(-0.042, 0.058), (-0.018, 0.058), (-0.022, 0.07), (-0.038, 0.07)], 0.024, 'Metal', bev=0.001)
    # pump forend with grooves
    pump = cyl('pump', 0.022, 0.15, (0, 0.29, 0.01), 'Polymer', axis='Y', segs=24, bev=0)
    pump.scale = (1.0, 1.0, 0.9)
    with bpy.context.temp_override(object=pump, active_object=pump, selected_objects=[pump], selected_editable_objects=[pump]):
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for i in range(6):
        cut(pump, tube(f'grv{i}', 0.03, 0.0205, 0.005, (0, 0.235 + i * 0.022, 0.01), 'Polymer', segs=24, bev=0))
    bevel(pump, 0.0015, 2)
    set_origin(pump, (0, 0.29, 0.01))
    # side saddle with four shells (natural red/brass accents)
    saddle = box('saddle', (0.006, 0.07, 0.03), (-W / 2 - 0.003, 0.05, 0.03), 'Polymer', bev=0.0015)
    shells = []
    for i in range(4):
        y = 0.025 + i * 0.017
        shells.append(cyl(f'shell{i}', 0.0068, 0.05, (-W / 2 - 0.009, y, 0.03), 'ShellRed', axis='Z', segs=14))
        shells.append(cyl(f'brass{i}', 0.0072, 0.012, (-W / 2 - 0.009, y, 0.004), 'Brass', axis='Z', segs=14))
    # stock with recoil pad
    stock = profile('stock', [(-0.07, 0.048), (-0.12, 0.044), (-0.35, 0.032), (-0.365, 0.026), (-0.365, -0.082), (-0.345, -0.092), (-0.2, -0.05), (-0.11, -0.016), (-0.07, -0.012)], 0.034, 'PolymerDark', bev=0.0035, segs=3)
    cut(stock, box('slingslot', (0.06, 0.03, 0.008), (0, -0.3, -0.06), 'PolymerDark', bev=0, rot=(math.radians(-17), 0, 0)))
    comb = profile('comb', [(-0.14, 0.044), (-0.32, 0.034), (-0.32, 0.04), (-0.14, 0.05)], 0.026, 'Polymer', bev=0.0015)
    rpad = box('rpad', (0.04, 0.02, 0.135), (0, -0.375, -0.03), 'Rubber', bev=0.004)
    sling = tube('sling', 0.008, 0.005, 0.006, (0.0, -0.33, -0.08), 'Metal', axis='X', segs=16)
    body_parts = [recv, grip, guard, barrel, magt, clamp, cap, hs, bead, front, ghost, ghostbase, saddle, stock, comb, rpad, sling] + shells
    arms = [
        right_arm(),
        arm('arm_l', PUMP_L, (0.004, 0.29, -0.024), hand_under(roll=-20), (0.5, -1, -0.95), mirror=True),
    ]
    finish('breaker', body_parts, [pump, trigger], arms, [], (0, -0.03, 0.076), (0, 0.63, 0.054), (0, 0.64, 0.036), render, export)


# =============================================================================== LONGBOW — bolt-action sniper
def longbow(render, export):
    reset_scene()
    W = 0.04
    chassis = profile('chassis', [(-0.09, -0.028), (-0.09, 0.03), (0.3, 0.03), (0.32, 0.018), (0.32, -0.018), (0.29, -0.034), (0.13, -0.034), (0.11, -0.028)], W, 'Metal', bev=0.0022, segs=2)
    for i in range(5):
        cut(chassis, box(f'lh{i}', (0.06, 0.03, 0.012), (0, 0.17 + i * 0.03, -0.006), 'Metal', bev=0))
    action = cyl('action', 0.017, 0.2, (0, 0.02, 0.03), 'MetalLight', axis='Y', segs=24)
    cut(action, box('eport', (0.03, 0.07, 0.016), (0.016, 0.04, 0.036), 'MetalLight', bev=0))
    grip, guard, trigger = std_grip('PolymerDark', 'Metal')
    # fluted barrel + brake
    barrel = cyl('barrel', 0.0105, 0.68, (0, 0.46, 0.03), 'Metal', axis='Y', segs=24, bev=0)
    for k in range(6):
        f = cyl('flute', 0.0035, 0.32, (0, 0.6, 0.03 + 0.0115), 'Metal', axis='Y', segs=10, bev=0)
        f.rotation_euler = (math.radians(-90), 0, 0)
        import mathutils
        R = mathutils.Matrix.Rotation(math.radians(60 * k), 4, 'Y')
        f.matrix_world = mathutils.Matrix.Translation((0, 0, 0.03)) @ R @ mathutils.Matrix.Translation((0, 0, -0.03)) @ f.matrix_world
        cut(barrel, f)
    bevel(barrel, 0.0008, 2)
    brake = cyl('brake', 0.0155, 0.07, (0, 0.835, 0.03), 'Metal', axis='Y', segs=20, bev=0.001)
    for i in range(4):
        cut(brake, box(f'bp{i}', (0.05, 0.008, 0.016), (0, 0.81 + i * 0.016, 0.03), 'Metal', bev=0))
    cut(brake, cyl('bbore', 0.006, 0.1, (0, 0.835, 0.03), 'Metal', axis='Y', segs=12, bev=0))
    # skeleton stock, cheek riser, adjustable buttpad
    stock = profile('stock', [(-0.09, 0.03), (-0.38, 0.03), (-0.39, 0.02), (-0.39, -0.1), (-0.35, -0.1), (-0.3, -0.05), (-0.09, -0.032)], 0.03, 'Polymer', bev=0.003, segs=3)
    cut(stock, profile('skel', [(-0.3, -0.032), (-0.13, -0.017), (-0.13, 0.014), (-0.3, 0.014)], 0.06, 'Polymer', bev=0))
    hguard = cyl('hguard', 0.026, 0.3, (0, 0.27, 0.03), 'Metal', axis='Y', segs=8, bev=0)
    hguard.rotation_euler = (math.radians(-90), math.radians(22.5), 0)
    cut_array(hguard, box('hs', (0.07, 0.03, 0.009), (0, 0.17, 0.03), 'Metal', bev=0), 5, (0, 0.045, 0))
    cut(hguard, cyl('hin', 0.02, 0.4, (0, 0.27, 0.03), 'Metal', axis='Y', segs=16, bev=0))
    bevel(hguard, 0.0018, 2)
    cheek = profile('cheek', [(-0.3, 0.03), (-0.14, 0.03), (-0.14, 0.058), (-0.15, 0.066), (-0.29, 0.066), (-0.3, 0.058)], 0.028, 'Polymer', bev=0.003)
    posts = [cyl(f'cp{i}', 0.003, 0.03, (0, yy, 0.03), 'Metal', axis='Z', segs=10) for i, yy in enumerate((-0.27, -0.17))]
    bpad = box('bpad', (0.036, 0.018, 0.15), (0, -0.398, -0.035), 'Rubber', bev=0.004)
    # scope: rings, tube, objective bell, eyepiece, turrets, lenses
    zc = 0.084
    rings = [box(f'ring{i}', (0.036, 0.016, 0.06), (0, yy, 0.058), 'Metal', bev=0.002) for i, yy in enumerate((-0.03, 0.1))]
    for r_ in rings:
        cut(r_, cyl('rb', 0.0152, 0.05, (0, r_.location.y, zc), 'Metal', axis='Y', segs=24, bev=0))
    scope = cyl('scope', 0.0152, 0.26, (0, 0.04, zc), 'Polymer', axis='Y', segs=32)
    bell = cyl('bell', 0.027, 0.07, (0, 0.205, zc), 'Polymer', axis='Y', segs=32, r2=0.016)
    bell.rotation_euler = (math.radians(90), 0, 0)
    obj = tube('objective', 0.0285, 0.024, 0.05, (0, 0.255, zc), 'Polymer', segs=32)
    eyep = cyl('eyepiece', 0.022, 0.07, (0, -0.125, zc), 'Polymer', axis='Y', segs=32)
    cut(eyep, cyl('ein', 0.017, 0.05, (0, -0.16, zc), 'Polymer', axis='Y', segs=28, bev=0))
    ring2 = tube('focus', 0.0235, 0.0215, 0.012, (0, -0.1, zc), 'Rubber', segs=32)
    lensF = lens_disc('lensF', 0.0242, 0.272, zc)
    lensR = lens_disc('lensR', 0.0172, -0.145, zc)
    tturret = cyl('tturret', 0.011, 0.022, (0, 0.04, zc + 0.024), 'Metal', axis='Z', segs=24)
    sturret = cyl('sturret', 0.011, 0.022, (0.024, 0.04, zc), 'Metal', axis='X', segs=24)
    tcap = cyl('tcap', 0.0115, 0.004, (0, 0.04, zc + 0.036), 'Signal', axis='Z', segs=24)
    saddle = box('saddle', (0.03, 0.05, 0.03), (0, 0.04, zc), 'Polymer', bev=0.003)
    # bolt (handle + knob) and magazine
    bolt = cyl('bolt_handle', 0.0035, 0.045, (0.028, -0.055, 0.03), 'Steel', axis='X', segs=12)
    knob = cyl('bolt_knob', 0.0085, 0.016, (0.053, -0.055, 0.03), 'PolymerDark', axis='X', segs=18)
    bolt = join([bolt, knob, cyl('bolt_body', 0.009, 0.06, (0, -0.06, 0.03), 'Steel', axis='Y', segs=16)], 'bolt')
    set_origin(bolt, (0, -0.06, 0.03))
    mag = profile('mag', [(0.0, -0.028), (0.085, -0.028), (0.082, -0.085), (0.003, -0.085)], 0.03, 'Polymer', bev=0.002)
    mag = join([mag, box('mbase', (0.034, 0.09, 0.008), (0, 0.042, -0.088), 'PolymerDark', bev=0.002)], 'mag')
    set_origin(mag, (0, 0.04, -0.028))
    # folded bipod
    bip = [box('bipod', (0.011, 0.16, 0.011), (sx * 0.014, 0.33, -0.01), 'Metal', bev=0.002) for sx in (1, -1)] + [box('bfoot', (0.016, 0.02, 0.014), (sx * 0.014, 0.415, -0.01), 'Rubber', bev=0.003) for sx in (1, -1)]
    bipb = box('bipodbase', (0.044, 0.03, 0.02), (0, 0.24, -0.006), 'Metal', bev=0.002)
    body_parts = [chassis, hguard, action, grip, guard, barrel, brake, stock, cheek, bpad, scope, bell, obj, eyep, ring2, tturret, sturret, tcap, saddle, bipb] + rings + posts + bip
    arms = [
        right_arm(),
        arm('arm_l', GRIP_L, (0.006, 0.22, -0.056), hand_under(roll=-16), (0.5, -1, -0.95), mirror=True),
    ]
    finish('longbow', body_parts, [mag, trigger, bolt, lensF, lensR], arms, [], (0, -0.15, zc), (0, -0.15, zc), (0, 0.87, 0.03), render, export, center=(0, 0.2, -0.02), dist=1.55)


# =============================================================================== P9 — sidearm
def p9(render, export):
    reset_scene()
    W = 0.028
    slide = profile('slide', [(-0.085, 0.0), (0.105, 0.0), (0.105, 0.026), (0.098, 0.032), (-0.078, 0.032), (-0.085, 0.026)], W, 'Metal', bev=0.0018, segs=2)
    for sx in (1, -1):
        cut(slide, box('ch', (0.008, 0.3, 0.008), (sx * W / 2, 0.01, 0.032), 'Metal', bev=0, rot=(0, math.radians(45), 0)))
    cut_array(slide, box('serr', (0.04, 0.0022, 0.02), (0, -0.078, 0.018), 'Metal', bev=0), 7, (0, 0.0055, 0))
    cut_array(slide, box('serf', (0.04, 0.0022, 0.016), (0, 0.068, 0.02), 'Metal', bev=0), 5, (0, 0.0055, 0))
    cut(slide, box('eport', (0.02, 0.038, 0.012), (W / 2 - 0.002, 0.0, 0.028), 'Metal', bev=0))
    rear = profile('rear', [(-0.08, 0.032), (-0.066, 0.032), (-0.068, 0.04), (-0.08, 0.04)], 0.022, 'PolymerDark', bev=0.0008)
    cut(rear, box('notch', (0.005, 0.03, 0.01), (0, -0.073, 0.042), 'Metal', bev=0))
    front = profile('front', [(0.088, 0.032), (0.098, 0.032), (0.097, 0.04), (0.089, 0.04)], 0.0042, 'PolymerDark', bev=0.0005)
    dot = box('fdot', (0.0044, 0.0015, 0.003), (0, 0.0899, 0.037), 'Signal', bev=0)
    barrel = cyl('pbarrel', 0.0065, 0.012, (0, 0.105, 0.012), 'MetalLight', axis='Y', segs=16)
    slide = join([slide, rear, front, dot, barrel], 'slide')
    set_origin(slide, (0, 0, 0.016))
    frame = profile('frame', [(-0.08, 0.0), (0.1, 0.0), (0.1, -0.022), (0.06, -0.022), (0.05, -0.012), (-0.03, -0.012), (-0.072, -0.004)], W * 0.92, 'Polymer', bev=0.0018)
    railp = box('frail', (0.022, 0.04, 0.004), (0, 0.075, -0.024), 'Polymer', bev=0.0008)
    cut_array(railp, box('fr', (0.03, 0.004, 0.004), (0, 0.06, -0.026), 'Polymer', bev=0), 3, (0, 0.01, 0))
    pgrip = profile('pgrip', [(-0.03, -0.008), (0.012, -0.008), (0.004, -0.05), (-0.008, -0.105), (-0.044, -0.108), (-0.05, -0.098), (-0.048, -0.05), (-0.06, -0.02), (-0.07, -0.008)], 0.03, 'PolymerDark', bev=0.003, segs=3)
    for i in range(5):
        cut(pgrip, box(f'tex{i}', (0.04, 0.03, 0.0025), (0, -0.026, -0.04 - i * 0.012), 'PolymerDark', bev=0, rot=(math.radians(-14), 0, 0)))
    guard = profile('pguard', [(-0.004, -0.008), (0.052, -0.008), (0.052, -0.036), (0.046, -0.04), (0.006, -0.04), (0.006, -0.034), (0.044, -0.034), (0.046, -0.014), (-0.004, -0.014)], 0.01, 'Polymer', bev=0.001)
    trigger = profile('trigger', [(0.014, -0.008), (0.021, -0.008), (0.025, -0.022), (0.021, -0.031), (0.017, -0.027), (0.017, -0.016)], 0.0055, 'MetalLight', bev=0.0005)
    set_origin(trigger, (0, 0.017, -0.009))
    mag = box('mag', (0.022, 0.034, 0.012), (0, -0.026, -0.112), 'PolymerDark', bev=0.002, rot=(math.radians(-14), 0, 0))
    set_origin(mag, (0, -0.02, -0.02))
    sl = box('slidelock', (0.003, 0.018, 0.004), (W / 2 + 0.001, 0.02, -0.005), 'Metal', bev=0.0005)
    body_parts = [frame, railp, pgrip, guard, sl]
    # two-handed grip: right hand on the grip, left hand cupping from the left side
    arms = [
        arm('arm_r', GRIP_R, (0.026, -0.024, -0.052), [('Y', 90), ('X', -12), ('Z', 2)], (0.32, -1, -0.45)),
        arm('arm_l', PISTOL_L, (0.024, -0.008, -0.07), [('Y', 90), ('X', -22), ('Z', 14)], (0.4, -1, -0.5), mirror=True),
    ]
    finish('p9', body_parts, [slide, mag, trigger], arms, [], (0, -0.073, 0.0396), (0, 0.093, 0.0396), (0, 0.112, 0.012), render, export, center=(0, 0.0, -0.03), dist=0.55)


# =============================================================================== ROOK — revolver
def rook(render, export):
    reset_scene()
    W = 0.03
    frame = profile('frame', [(-0.05, -0.012), (-0.05, 0.03), (-0.035, 0.044), (0.07, 0.044), (0.07, -0.016), (0.03, -0.022), (-0.02, -0.02)], W, 'Steel', bev=0.002, segs=2)
    cut(frame, box('win', (0.05, 0.07, 0.05), (0, 0.022, 0.014), 'Steel', bev=0))
    barrel = profile('barrel', [(0.07, -0.012), (0.23, -0.012), (0.23, 0.034), (0.07, 0.044)], 0.024, 'Steel', bev=0.0022, segs=2)
    cut(barrel, cyl('bbore', 0.0055, 0.2, (0, 0.2, 0.022), 'Steel', axis='Y', segs=14, bev=0))
    rib = profile('rib', [(0.07, 0.044), (0.23, 0.034), (0.23, 0.04), (0.07, 0.05)], 0.012, 'Metal', bev=0.0008)
    cut_array(rib, box('rv', (0.02, 0.008, 0.01), (0, 0.085, 0.045), 'Metal', bev=0), 6, (0, 0.022, 0))
    blade = profile('blade', [(0.21, 0.039), (0.228, 0.037), (0.226, 0.05), (0.215, 0.05)], 0.004, 'Metal', bev=0.0005)
    fins = box('fins', (0.0045, 0.002, 0.003), (0, 0.216, 0.046), 'Signal', bev=0)
    rear = profile('rear', [(-0.04, 0.044), (-0.02, 0.044), (-0.022, 0.051), (-0.038, 0.051)], 0.016, 'Metal', bev=0.0006)
    cut(rear, box('rnotch', (0.004, 0.04, 0.008), (0, -0.03, 0.052), 'Metal', bev=0))
    # cylinder: fluted, chambers in the front face
    drum = cyl('drum', 0.02, 0.046, (0, 0.022, 0.014), 'Metal', axis='Y', segs=36, bev=0)
    for k in range(6):
        a = math.radians(60 * k + 30)
        cut(drum, cyl('flute', 0.0055, 0.03, (math.cos(a) * 0.0215, 0.022, 0.014 + math.sin(a) * 0.0215), 'Metal', axis='Y', segs=12, bev=0))
        a2 = math.radians(60 * k)
        cut(drum, cyl('ch', 0.0052, 0.01, (math.cos(a2) * 0.0115, 0.044, 0.014 + math.sin(a2) * 0.0115), 'Metal', axis='Y', segs=12, bev=0))
    bevel(drum, 0.0012, 2)
    set_origin(drum, (0, 0.022, 0.014))
    hammer = profile('hammer', [(-0.052, 0.02), (-0.04, 0.03), (-0.05, 0.052), (-0.062, 0.05), (-0.058, 0.03)], 0.008, 'Metal', bev=0.0008)
    set_origin(hammer, (0, -0.048, 0.022))
    gripw = profile('gripwood', [(-0.05, -0.012), (-0.01, -0.016), (-0.012, -0.05), (-0.022, -0.1), (-0.034, -0.112), (-0.07, -0.11), (-0.072, -0.096), (-0.06, -0.045), (-0.064, -0.02)], 0.032, 'Wood', bev=0.004, segs=3)
    for i in range(3):
        cut(gripw, cyl(f'fg{i}', 0.006, 0.05, (0, -0.007 - i * 0.003, -0.045 - i * 0.022), 'Wood', axis='X', segs=12, bev=0))
    medal = cyl('medal', 0.006, 0.034, (0, -0.045, -0.06), 'Metal', axis='X', segs=16)
    guard = profile('rguard', [(-0.01, -0.016), (0.04, -0.018), (0.042, -0.03), (0.03, -0.048), (0.006, -0.048), (0.006, -0.042), (0.026, -0.042), (0.034, -0.03), (-0.01, -0.022)], 0.01, 'Steel', bev=0.001)
    trigger = profile('trigger', [(0.006, -0.016), (0.014, -0.016), (0.017, -0.032), (0.012, -0.04), (0.009, -0.034), (0.008, -0.024)], 0.006, 'Metal', bev=0.0005)
    set_origin(trigger, (0, 0.009, -0.017))
    latch = box('latch', (0.004, 0.012, 0.008), (-W / 2 - 0.001, -0.025, 0.018), 'Metal', bev=0.0008)
    ejector = cyl('ejrod', 0.0035, 0.05, (0, 0.07, 0.004), 'Steel', axis='Y', segs=10)
    body_parts = [frame, barrel, rib, blade, fins, rear, gripw, medal, guard, latch, ejector]
    arms = [
        arm('arm_r', GRIP_R, (0.026, -0.03, -0.05), [('Y', 90), ('X', -16), ('Z', 2)], (0.32, -1, -0.45)),
        arm('arm_l', PISTOL_L, (0.024, -0.016, -0.07), [('Y', 90), ('X', -24), ('Z', 14)], (0.4, -1, -0.5), mirror=True),
    ]
    finish('rook', body_parts, [drum, hammer, trigger], arms, [], (0, -0.03, 0.0515), (0, 0.218, 0.0515), (0, 0.235, 0.022), render, export, center=(0, 0.05, -0.02), dist=0.6)


# =============================================================================== VANDAL — light machine gun
def vandal(render, export):
    reset_scene()
    W = 0.046
    recv = profile('recv', [(-0.09, -0.03), (-0.09, 0.05), (-0.07, 0.062), (0.25, 0.062), (0.26, 0.05), (0.26, -0.03), (0.15, -0.035), (0.04, -0.035)], W, 'Metal', bev=0.0025, segs=2)
    for sx in (1, -1):
        cut(recv, box('ch', (0.016, 0.5, 0.016), (sx * W / 2, 0.08, 0.062), 'Metal', bev=0, rot=(0, math.radians(45), 0)))
    cut_array(recv, box('rib', (W * 1.3, 0.006, 0.02), (0, -0.04, 0.02), 'Metal', bev=0), 6, (0, 0.03, 0))
    cut(recv, box('eport', (0.02, 0.08, 0.02), (W / 2, 0.12, 0.012), 'Metal', bev=0))
    # hinged feed-tray cover with ribs and latch
    cover = profile('cover', [(-0.05, 0.062), (0.2, 0.062), (0.2, 0.082), (0.17, 0.092), (-0.03, 0.092), (-0.05, 0.08)], W * 0.92, 'PolymerDark', bev=0.003, segs=3)
    cut_array(cover, box('cr', (0.06, 0.005, 0.008), (0, 0.0, 0.092), 'PolymerDark', bev=0), 5, (0, 0.035, 0))
    latch = box('latch', (0.05, 0.016, 0.01), (0, -0.045, 0.094), 'Metal', bev=0.002)
    top = rail('rail', -0.02, 0.17, 0.092)
    sight_parts, lens, sight_pt = reflex('red', 0.06, 0.1015)
    grip, guard, trigger = std_grip('PolymerDark', 'Metal')
    # ammo box (belt) under the receiver + feed chute
    mag = box('mag', (0.06, 0.11, 0.11), (-0.012, 0.11, -0.095), 'PolymerTan', bev=0.004)
    cut_array(mag, box('mr', (0.08, 0.09, 0.004), (-0.012, 0.11, -0.06), 'PolymerTan', bev=0), 3, (0, 0, -0.025))
    chute = box('chute', (0.034, 0.05, 0.03), (0.0, 0.11, -0.03), 'PolymerDark', bev=0.002)
    lid = box('lid', (0.062, 0.112, 0.012), (-0.012, 0.11, -0.04), 'PolymerDark', bev=0.002)
    mag = join([mag, chute, lid], 'mag')
    set_origin(mag, (0, 0.11, -0.03))
    # heavy barrel with cooling jacket, carry handle, flash hider, folded bipod
    jacket = cyl('jacket', 0.024, 0.26, (0, 0.39, 0.03), 'Metal', axis='Y', segs=20, bev=0)
    for k in range(3):
        h = cyl('vh', 0.0065, 0.08, (0, 0.29, 0.03), 'Metal', axis='X', segs=10, bev=0)
        h.rotation_euler = (0, math.radians(90), math.radians(60 * k))
        cut_array(jacket, h, 6, (0, 0.038, 0))
    bevel(jacket, 0.0012, 2)
    barrel = cyl('barrel', 0.011, 0.2, (0, 0.6, 0.03), 'Metal', axis='Y', segs=20)
    fh = tube('flash', 0.016, 0.007, 0.06, (0, 0.72, 0.03), 'Metal', segs=24)
    for i in range(3):
        sl = box('prong', (0.004, 0.05, 0.05), (0, 0.74, 0.03), 'Metal', bev=0)
        sl.rotation_euler = (0, math.radians(60 * i), 0)
        cut(fh, sl)
    handle = profile('handle', [(0.22, 0.062), (0.25, 0.062), (0.27, 0.12), (0.37, 0.12), (0.39, 0.06), (0.42, 0.06), (0.4, 0.135), (0.25, 0.135)], 0.016, 'PolymerDark', bev=0.003, segs=3)
    hguard = profile('hguard', [(0.26, -0.012), (0.5, -0.012), (0.52, 0.0), (0.52, 0.03), (0.26, 0.03)], 0.05, 'Polymer', bev=0.004, segs=3)
    cut(hguard, cyl('hgin', 0.026, 0.5, (0, 0.39, 0.03), 'Polymer', axis='Y', segs=20, bev=0))
    cut_array(hguard, box('hgs', (0.07, 0.02, 0.008), (0, 0.29, 0.005), 'Polymer', bev=0), 6, (0, 0.035, 0))
    bip = [box(f'bipod{sx}', (0.012, 0.2, 0.012), (sx * 0.014, 0.6, 0.0), 'Metal', bev=0.002) for sx in (1, -1)]
    bipb = box('bipodbase', (0.046, 0.03, 0.024), (0, 0.5, 0.006), 'Metal', bev=0.002)
    # fixed stock with buffer and pad
    stock = profile('stock', [(-0.09, 0.055), (-0.36, 0.05), (-0.37, 0.042), (-0.37, -0.085), (-0.35, -0.095), (-0.25, -0.05), (-0.09, -0.02)], 0.038, 'Polymer', bev=0.004, segs=3)
    cut(stock, profile('sk', [(-0.31, -0.04), (-0.17, -0.01), (-0.17, 0.02), (-0.31, 0.025)], 0.06, 'Polymer', bev=0))
    pad = box('buttpad', (0.042, 0.016, 0.145), (0, -0.377, -0.02), 'Rubber', bev=0.004)
    stripe = box('stripe', (0.002, 0.12, 0.006), (W / 2 + 0.0008, 0.06, 0.046), 'Signal', bev=0.0005)
    body_parts = [recv, cover, latch, top, grip, guard, jacket, barrel, fh, handle, hguard, bipb, stock, pad, stripe] + bip + sight_parts
    arms = [
        right_arm(),
        arm('arm_l', GRIP_L, (0.006, 0.4, -0.036), hand_under(roll=-18), (0.5, -1, -0.95), mirror=True),
    ]
    finish('vandal', body_parts, [mag, trigger, lens], arms, [], sight_pt, sight_pt, (0, 0.75, 0.03), render, export, center=(0, 0.17, -0.02), dist=1.45)


# =============================================================================== TALON — marksman rifle
def talon(render, export):
    reset_scene()
    W = 0.034
    upper = profile('upper', [(-0.08, 0.0), (0.21, 0.0), (0.21, 0.048), (0.2, 0.056), (-0.058, 0.056), (-0.08, 0.046)], W, 'Metal', bev=0.0018)
    for sx in (1, -1):
        cut(upper, box('ch', (0.012, 0.32, 0.012), (sx * W / 2, 0.065, 0.056), 'Metal', bev=0, rot=(0, math.radians(45), 0)))
    cut(upper, box('port', (0.02, 0.06, 0.015), (W / 2, 0.06, 0.03), 'Metal', bev=0))
    top = rail('rail', -0.06, 0.6, 0.056)
    lower = profile('lower', [(-0.065, -0.001), (0.15, -0.001), (0.15, -0.022), (0.13, -0.03), (0.12, -0.058), (0.05, -0.058), (0.045, -0.03), (-0.035, -0.03), (-0.065, -0.02)], W * 0.94, 'Polymer', bev=0.0022, segs=3)
    grip, guard, trigger = std_grip('PolymerDark', 'Polymer')
    # long free-float handguard (round, with ports), thin profile
    hg = cyl('handguard', 0.026, 0.4, (0, 0.415, 0.03), 'Polymer', axis='Y', segs=24, bev=0)
    for k in (-1, 1):
        p_ = cyl('hgp', 0.006, 0.08, (0, 0.27, 0.03), 'Polymer', axis='X', segs=12, bev=0)
        p_.rotation_euler = (0, math.radians(90), math.radians(35 * k))
        cut_array(hg, p_, 7, (0, 0.045, 0))
    cut(hg, cyl('hgin', 0.021, 0.5, (0, 0.415, 0.03), 'Polymer', axis='Y', segs=20, bev=0))
    bevel(hg, 0.0016, 2)
    barrel = cyl('barrel', 0.0095, 0.16, (0, 0.69, 0.03), 'Metal', axis='Y', segs=20)
    brake = cyl('brake', 0.0155, 0.065, (0, 0.795, 0.03), 'Metal', axis='Y', segs=24, bev=0.001)
    for i in range(3):
        cut(brake, box(f'bp{i}', (0.05, 0.008, 0.014), (0, 0.775 + i * 0.016, 0.03), 'Metal', bev=0))
    cut(brake, cyl('bbore', 0.005, 0.1, (0, 0.795, 0.03), 'Metal', axis='Y', segs=12, bev=0))
    # straight 12-round magazine
    mag = profile('mag', [(0.052, -0.03), (0.118, -0.03), (0.124, -0.15), (0.058, -0.15)], 0.026, 'PolymerDark', bev=0.002)
    cut_array(mag, box('mr', (0.03, 0.05, 0.003), (0.0, 0.09, -0.07), 'PolymerDark', bev=0), 3, (0, 0, -0.022))
    mag = join([mag, box('magbase', (0.03, 0.074, 0.01), (0, 0.091, -0.152), 'Polymer', bev=0.002)], 'mag')
    set_origin(mag, (0, 0.085, -0.03))
    # precision stock: buffer, adjustable cheek riser, pad, monopod knob
    tube_ = cyl('buffer', 0.0158, 0.2, (0, -0.16, 0.028), 'Metal', axis='Y', segs=22)
    stock = profile('stock', [(-0.15, 0.05), (-0.33, 0.05), (-0.34, 0.04), (-0.34, -0.08), (-0.32, -0.088), (-0.29, -0.06), (-0.2, -0.02), (-0.15, -0.0)], 0.034, 'Polymer', bev=0.003, segs=3)
    cut(stock, profile('sk', [(-0.28, -0.04), (-0.2, -0.008), (-0.2, 0.02), (-0.3, 0.025)], 0.06, 'Polymer', bev=0))
    cheek = profile('cheek', [(-0.17, 0.05), (-0.31, 0.05), (-0.31, 0.072), (-0.17, 0.068)], 0.03, 'Accent', bev=0.002)
    posts = [cyl(f'cp{i}', 0.0028, 0.03, (0, yy, 0.055), 'Metal', axis='Z', segs=10) for i, yy in enumerate((-0.28, -0.2))]
    pad = box('buttpad', (0.038, 0.016, 0.13), (0, -0.345, -0.02), 'Rubber', bev=0.003)
    # 3x prism optic on the rail
    zc = 0.1
    housing = profile('prism', [(-0.04, 0.062), (0.09, 0.062), (0.09, 0.118), (0.07, 0.126), (-0.02, 0.126), (-0.04, 0.115)], 0.036, 'Polymer', bev=0.003, segs=3)
    cut(housing, cyl('bore', 0.0135, 0.2, (0, 0.02, zc), 'Polymer', axis='Y', segs=28, bev=0))
    mount = profile('mount', [(-0.03, 0.056), (0.08, 0.056), (0.08, 0.064), (-0.03, 0.064)], 0.026, 'Metal', bev=0.001)
    hood = tube('hood', 0.018, 0.0135, 0.03, (0, 0.105, zc), 'Polymer', segs=28)
    eye = tube('eyecup', 0.017, 0.0135, 0.02, (0, -0.05, zc), 'Rubber', segs=28)
    lensF = lens_disc('lensF', 0.0137, 0.09, zc)
    lensR = lens_disc('lensR', 0.0137, -0.035, zc)
    turret = cyl('turret', 0.0065, 0.01, (0, 0.025, 0.13), 'Metal', axis='Z', segs=18)
    mark = box('mark', (0.002, 0.03, 0.004), (W / 2 + 0.0012, -0.02, -0.012), 'Signal', bev=0.0004)
    body_parts = [upper, top, lower, grip, guard, hg, barrel, brake, tube_, stock, cheek, pad, housing, mount, hood, eye, turret, mark] + posts
    arms = [
        right_arm(),
        arm('arm_l', GRIP_L, (0.006, 0.36, -0.018), hand_under(roll=-18), (0.5, -1, -0.95), mirror=True),
    ]
    finish('talon', body_parts, [mag, trigger, lensF, lensR], arms, [], (0, -0.04, zc), (0, 0.09, zc), (0, 0.83, 0.03), render, export, center=(0, 0.24, -0.02), dist=1.4)


# =============================================================================== HORNET — machine pistol
def hornet(render, export):
    reset_scene()
    W = 0.029
    slide = profile('slide', [(-0.085, 0.0), (0.11, 0.0), (0.11, 0.027), (0.102, 0.033), (-0.078, 0.033), (-0.085, 0.027)], W, 'Metal', bev=0.0018, segs=2)
    for sx in (1, -1):
        cut(slide, box('ch', (0.008, 0.3, 0.008), (sx * W / 2, 0.01, 0.033), 'Metal', bev=0, rot=(0, math.radians(45), 0)))
    cut_array(slide, box('serr', (0.04, 0.0022, 0.02), (0, -0.078, 0.018), 'Metal', bev=0), 6, (0, 0.0055, 0))
    cut_array(slide, box('win', (0.04, 0.012, 0.008), (0, 0.035, 0.024), 'Metal', bev=0), 4, (0, 0.017, 0))
    cut(slide, box('eport', (0.02, 0.036, 0.012), (W / 2 - 0.002, -0.005, 0.029), 'Metal', bev=0))
    # mini reflex on the slide (rides with it)
    msight, lens, sight_pt = reflex('mini', -0.03, 0.033, w=0.026, h=0.022, depth=0.022)
    slide = join([slide] + msight, 'slide')
    set_origin(slide, (0, 0, 0.016))
    comp = profile('comp', [(0.11, 0.0), (0.15, 0.0), (0.15, 0.028), (0.11, 0.028)], W * 0.95, 'Metal', bev=0.002)
    cut_array(comp, box('cp', (0.006, 0.008, 0.02), (0, 0.118, 0.03), 'Metal', bev=0), 3, (0, 0.011, 0))
    cut(comp, cyl('cbore', 0.0055, 0.1, (0, 0.13, 0.012), 'Metal', axis='Y', segs=14, bev=0))
    frame = profile('frame', [(-0.08, 0.0), (0.105, 0.0), (0.105, -0.024), (0.06, -0.024), (0.05, -0.012), (-0.03, -0.012), (-0.072, -0.004)], W * 0.92, 'Polymer', bev=0.0018)
    pgrip = profile('pgrip', [(-0.03, -0.008), (0.012, -0.008), (0.004, -0.05), (-0.008, -0.105), (-0.044, -0.108), (-0.05, -0.098), (-0.048, -0.05), (-0.06, -0.02), (-0.07, -0.008)], 0.031, 'PolymerDark', bev=0.003, segs=3)
    for i in range(5):
        cut(pgrip, box(f'tex{i}', (0.04, 0.03, 0.0025), (0, -0.026, -0.04 - i * 0.012), 'PolymerDark', bev=0, rot=(math.radians(-14), 0, 0)))
    guard = profile('pguard', [(-0.004, -0.008), (0.052, -0.008), (0.052, -0.036), (0.046, -0.04), (0.006, -0.04), (0.006, -0.034), (0.044, -0.034), (0.046, -0.014), (-0.004, -0.014)], 0.01, 'Polymer', bev=0.001)
    trigger = profile('trigger', [(0.014, -0.008), (0.021, -0.008), (0.025, -0.022), (0.021, -0.031), (0.017, -0.027), (0.017, -0.016)], 0.0055, 'MetalLight', bev=0.0005)
    set_origin(trigger, (0, 0.017, -0.009))
    # extended magazine sticking out of the grip
    mag = box('mag', (0.023, 0.034, 0.1), (0, -0.034, -0.15), 'PolymerTan', bev=0.002, rot=(math.radians(-14), 0, 0))
    mag = join([mag, box('magbase', (0.026, 0.04, 0.012), (0, -0.046, -0.2), 'PolymerDark', bev=0.002, rot=(math.radians(-14), 0, 0))], 'mag')
    set_origin(mag, (0, -0.02, -0.02))
    sel = box('selector', (0.003, 0.016, 0.005), (W / 2 + 0.001, -0.05, -0.002), 'Signal', bev=0.0005)
    fgrip = profile('fgrip', [(0.07, -0.024), (0.095, -0.024), (0.092, -0.07), (0.076, -0.072)], 0.022, 'PolymerDark', bev=0.003, segs=2)
    body_parts = [frame, comp, pgrip, guard, sel, fgrip]
    arms = [
        arm('arm_r', GRIP_R, (0.026, -0.024, -0.052), [('Y', 90), ('X', -12), ('Z', 2)], (0.32, -1, -0.45)),
        arm('arm_l', FIST, (0.02, 0.084, -0.052), [('Y', 90), ('X', -6), ('Z', 2)], (0.45, -1, -0.5), mirror=True),
    ]
    finish('hornet', body_parts, [slide, mag, trigger, lens], arms, [], sight_pt, sight_pt, (0, 0.152, 0.012), render, export, center=(0, 0.02, -0.04), dist=0.6)


BUILDERS = {'kestrel': kestrel, 'halberd': halberd, 'wisp': wisp, 'breaker': breaker, 'longbow': longbow, 'p9': p9, 'rook': rook, 'vandal': vandal, 'talon': talon, 'hornet': hornet}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['all']
    which = argv[0]
    render = '--render' in argv
    export = '--no-export' not in argv
    for wid, fn in BUILDERS.items():
        if which in ('all', wid):
            print('BUILD', wid)
            fn(render, export)
