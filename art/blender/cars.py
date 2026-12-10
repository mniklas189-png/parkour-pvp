"""
VECTOR RUSH parked cars (map props). Usage:
  blender -b --factory-startup --python cars.py -- [sedan|hatch|suv|all] [--render]
Outputs apps/client/public/models/props/car_<kind>.glb (+ art/blender/props/car_<kind>.blend).

Car space: length along +X (front at +X), width along Y, up +Z, origin at the ground under the
centre of the car (matches kit.ts car(): long axis along X at yaw 0).
The body paint material is "Paint" (white; the game tints it per car).
Dimensions here must match CAR_DIMS in packages/shared/src/maps/kit.ts (collision boxes).
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(__file__))
import importlib, vrlib
importlib.reload(vrlib)
from vrlib import *

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'client', 'public', 'models', 'props')
OUT_BLEND = os.path.join(ROOT, 'art', 'blender', 'props')
OUT_RENDER = os.path.join(ROOT, 'art', 'renders')
for d in (OUT, OUT_BLEND, OUT_RENDER):
    os.makedirs(d, exist_ok=True)

vrlib.PALETTE.update({
    'Paint':  ('e6e6e6', 0.45, 0.32),
    'Glass':  ('1b232c', 0.6, 0.06),
    'Trim':   ('1a1c1f', 0.0, 0.55),
    'Rim':    ('9aa0a8', 0.95, 0.25),
    'Chrome': ('c9ced4', 1.0, 0.12),
    'LightF': ('f3efe2', 0.0, 0.1),
    'LightR': ('b0221c', 0.0, 0.2),
    'Plate':  ('d9d6c8', 0.0, 0.5),
})


def side(name, pts, width, material, y=0.0, bev=0.02, segs=3):
    """Extrude a side-view polygon [(x, z)] along Y (centred on y)."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y - width / 2, z)) for (x, z) in pts]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, width, 0), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm, material)
    if bev:
        bevel(ob, bev, segs, angle=30)
    return ob


def wheel(name, x, y, r, w):
    tire = cyl(name + '_tire', r, w, (x, y, r), 'Rubber', axis='Y', segs=28, bev=0)
    bevel(tire, r * 0.22, 3, angle=30)
    s = 1 if y > 0 else -1
    rim = cyl(name + '_rim', r * 0.62, w * 0.3, (x, y + s * w * 0.36, r), 'Rim', axis='Y', segs=20, bev=0.004)
    for k in range(5):
        a = 2 * math.pi * k / 5
        hole = cyl(name + f'_h{k}', r * 0.11, w, (x + math.cos(a) * r * 0.36, y + s * w * 0.36, r + math.sin(a) * r * 0.36), 'Rim', axis='Y', segs=10, bev=0)
        cut(rim, hole)
    hub = cyl(name + '_hub', r * 0.16, w * 0.34, (x, y + s * w * 0.4, r), 'Chrome', axis='Y', segs=14, bev=0.003)
    return [tire, rim, hub]


def build(kind, render):
    reset_scene()
    D = {
        # L, W, wheel r, wheelbase, beltline z, roof z, cabin x0 (rear), cabin x1 (front), hood z, nose z
        'sedan': dict(L=4.5, W=1.84, r=0.33, wb=2.7, belt=0.98, roof=1.44, c0=-1.35, c1=0.75, hood=0.86, nose=0.62, tail=0.92),
        'hatch': dict(L=4.0, W=1.8, r=0.31, wb=2.55, belt=0.98, roof=1.5, c0=-1.85, c1=0.55, hood=0.86, nose=0.6, tail=1.0),
        'suv':   dict(L=4.6, W=1.94, r=0.38, wb=2.8, belt=1.12, roof=1.78, c0=-2.05, c1=0.62, hood=1.04, nose=0.78, tail=1.12),
    }[kind]
    L, W, r = D['L'], D['W'], D['r']
    hx = L / 2
    parts = []
    # lower body: side profile with rounded nose/tail, wheel arches cut afterwards
    body = side('body', [(-hx, 0.3), (hx - 0.05, 0.3), (hx, 0.42), (hx, D['nose']), (hx - 0.18, D['hood']), (D['c1'], D['belt']),
                          (D['c0'], D['belt']), (-hx + 0.1, D['tail']), (-hx, D['tail'] - 0.08), (-hx, 0.42)], W, 'Paint', bev=0.05, segs=3)
    for sx in (1, -1):
        for sy in (1, -1):
            arch = cyl('arch', r * 1.18, W * 0.5, (sx * D['wb'] / 2, sy * (W / 2 - 0.1), r), 'Paint', axis='Y', segs=24, bev=0)
            cut(body, arch)
    # door seams + handles
    for x in (D['c1'] - 0.95, D['c1'] - 0.05, D['c0'] + 0.7) if kind != 'hatch' else (D['c1'] - 0.05, D['c0'] + 1.0):
        cut(body, box('seam', (0.012, W + 0.2, D['belt'] - 0.35), (x, 0, (D['belt'] + 0.35) / 2 + 0.02), 'Paint', bev=0))
    parts.append(body)
    for x in ((D['c1'] - 0.75, D['c1'] - 1.6) if kind != 'hatch' else (D['c1'] - 0.75,)):
        for sy in (1, -1):
            parts.append(box('handle', (0.16, 0.025, 0.03), (x, sy * (W / 2 + 0.005), D['belt'] - 0.12), 'Chrome', bev=0.006))
    # cabin (glasshouse): tapered roof, glass inset slightly on the sides
    cw = W - 0.16
    rake_f, rake_r = (0.55, 0.4) if kind == 'sedan' else (0.5, 0.15) if kind == 'hatch' else (0.42, 0.12)
    cab_pts = [(D['c0'], D['belt']), (D['c1'], D['belt']), (D['c1'] - rake_f, D['roof']), (D['c0'] + rake_r, D['roof'])]
    glass = side('glass', cab_pts, cw, 'Glass', bev=0.03, segs=2)
    parts.append(glass)
    roof = side('roof', [(D['c0'] + rake_r - 0.02, D['roof'] - 0.03), (D['c1'] - rake_f + 0.02, D['roof'] - 0.03), (D['c1'] - rake_f - 0.04, D['roof'] + 0.03), (D['c0'] + rake_r + 0.04, D['roof'] + 0.03)], cw + 0.02, 'Paint', bev=0.02)
    parts.append(roof)
    # pillars (B and C) in paint over the glass sides
    for xp in ((D['c0'] + D['c1']) / 2 - 0.1, D['c0'] + rake_r + 0.12):
        t = (xp - D['c0']) / (D['c1'] - D['c0'])
        parts.append(box('pillar', (0.09, cw + 0.03, D['roof'] - D['belt']), (xp, 0, (D['roof'] + D['belt']) / 2), 'Paint', bev=0.01))
    # bumpers, grille, lights, plates, mirrors, sills
    parts.append(box('bump_f', (0.14, W + 0.02, 0.18), (hx - 0.03, 0, 0.42), 'Trim', bev=0.03))
    parts.append(box('bump_r', (0.14, W + 0.02, 0.18), (-hx + 0.03, 0, 0.42), 'Trim', bev=0.03))
    parts.append(box('grille', (0.04, W * 0.42, 0.12), (hx + 0.012, 0, D['nose'] - 0.08), 'Trim', bev=0.01))
    for sy in (1, -1):
        parts.append(box('head', (0.06, 0.38, 0.1), (hx + 0.012, sy * (W / 2 - 0.27), D['nose'] - 0.06), 'LightF', bev=0.015))
        parts.append(box('tail', (0.06, 0.36, 0.12), (-hx - 0.012, sy * (W / 2 - 0.25), D['tail'] - 0.16), 'LightR', bev=0.015))
        parts.append(box('mirror', (0.14, 0.12, 0.08), (D['c1'] - 0.1, sy * (W / 2 + 0.03), D['belt'] + 0.06), 'Trim', bev=0.02))
        parts.append(box('sill', (D['wb'] - r * 2.4, 0.05, 0.1), (0, sy * (W / 2 - 0.01), 0.34), 'Trim', bev=0.015))
    parts.append(box('plate_f', (0.01, 0.48, 0.11), (hx + 0.045, 0, 0.42), 'Plate', bev=0.004))
    parts.append(box('plate_r', (0.01, 0.48, 0.11), (-hx - 0.045, 0, 0.62), 'Plate', bev=0.004))
    if kind == 'suv':
        for sy in (1, -1):
            parts.append(box('rail', (D['c1'] - D['c0'] - 0.7, 0.04, 0.05), ((D['c0'] + D['c1']) / 2 - 0.05, sy * (cw / 2 - 0.08), D['roof'] + 0.06), 'Trim', bev=0.01))
    # undercarriage (dark, hides the gap between wheels)
    parts.append(box('under', (L - 0.5, W - 0.3, 0.16), (0, 0, 0.24), 'Trim', bev=0.02))
    # wheels
    for sx in (1, -1):
        for sy in (1, -1):
            parts += wheel(f'w{sx}{sy}', sx * D['wb'] / 2, sy * (W / 2 - 0.13), r, 0.24)
    car = join(parts, 'car_' + kind)
    smooth(car, 40)
    tris = sum(len(p.vertices) - 2 for p in car.data.polygons)
    bake_detail([car], size=1024, tag=f'car_{kind}_detail', ao_dist=0.25, edge_radius=0.008)
    export_glb(os.path.join(OUT, f'car_{kind}.glb'), [car])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_BLEND, f'car_{kind}.blend'))
    print(f'TRIS car_{kind}: {tris}')
    if render:
        setup_render()
        render_views(os.path.join(OUT_RENDER, f'car_{kind}'), (0, 0, 0.7), dist=9, views=('three', 'side', 'back'))


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['all']
    which = argv[0] if argv and not argv[0].startswith('--') else 'all'
    for k in ('sedan', 'hatch', 'suv'):
        if which in ('all', k):
            build(k, '--render' in argv)
