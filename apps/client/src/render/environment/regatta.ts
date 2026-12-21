import * as T from 'three';
import { Batch, mix, offset, Point, sides, tint } from './batch';
import { CORAL, INK, MILK, randomStream, TAU } from './direction';
import { cluster, tuft } from './leaves';
import { tide } from './tide';
import { outcrops } from './wild';
import type { SceneKit } from './kit';

type Dice = () => number;
const SEA = '#086685',
  FOAM = '#30c7b9',
  RUST = '#cf4125',
  HONEY = '#ffc146',
  ROPE = '#f3cb8b',
  CEDAR = '#652e27';
const half = Math.PI / 2;

/** The bright sails are legible from either side. The V is symmetric, and
 * the top and bottom curves have extra cloth available for the wind. */
function spinnaker({ group, low }: SceneKit, s: number) {
  const c = document.createElement('canvas').getContext('2d')!;
  c.canvas.width = low ? 384 : 768;
  c.canvas.height = low ? 256 : 512;
  c.scale(low ? 0.5 : 1, low ? 0.5 : 1);
  const a = s > 0 ? SEA : RUST,
    b = s > 0 ? FOAM : HONEY;
  c.fillStyle = a;
  c.fillRect(0, 0, 768, 512);
  const panel = (ink: string, points: number[][]) => {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = ink;
    c.fill();
  };
  panel(b, [
    [0, 219],
    [322, 512],
    [0, 512],
  ]);
  panel(b, [
    [768, 219],
    [768, 512],
    [446, 512],
  ]);
  c.fillStyle = MILK;
  for (const y of [15, 480]) c.fillRect(0, y, 768, 15);
  for (const x of [18, 739]) c.fillRect(x, 0, 11, 512);
  for (let i = 0; i < 2; i++) {
    c.save();
    c.translate(i ? 768 : 0, 0);
    c.scale(i ? -1 : 1, 1);
    panel(MILK, [
      [19, 126],
      [254, 363],
      [146, 196],
      [19, 68],
    ]);
    panel(MILK, [
      [208, 137],
      [283, 137],
      [384, 297],
      [384, 419],
    ]);
    panel(b, [
      [314, 137],
      [384, 137],
      [384, 247],
    ]);
    panel(MILK, [
      [38, 374],
      [185, 470],
      [151, 419],
      [38, 342],
    ]);
    c.restore();
  }
  // Seam highlights and slight value changes on stitched panels.
  for (let i = 0; i < 12; i++) {
    c.fillStyle = '#06364713';
    c.fillRect(i * 64, 0, 3, 512);
    c.fillStyle = '#fbf6d513';
    c.fillRect(i * 64 + 3, 0, 2, 512);
  }
  for (const x of [45, 723])
    for (const y of [46, 465]) {
      c.fillStyle = INK;
      c.beginPath();
      c.arc(x, y, 10, 0, TAU);
      c.fill();
      c.strokeStyle = ROPE;
      c.lineWidth = 4;
      c.stroke();
    }
  const tex = new T.CanvasTexture(c.canvas);
  tex.anisotropy = low ? 1 : 4;
  tex.colorSpace = T.SRGBColorSpace;
  const geo = new T.PlaneGeometry(9.39, 6.03, low ? 10 : 22, low ? 6 : 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i),
      v = pos.getY(i),
      f = (v + 3.015) / 6.03;
    const bulge = Math.sin(f * Math.PI) * Math.cos(u * 0.298);
    pos.setXYZ(
      i,
      u * (1 - 0.062 * f),
      v + 0.104 * Math.cos(u * 1.35) * (1 - f),
      0.96 * bulge - 0.347 + 0.077 * Math.sin(u * 4.1)
    );
  }
  geo.computeVertexNormals();
  const cloth = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ side: T.DoubleSide, map: tex, emissive: a, emissiveIntensity: 0.13 })
  );
  cloth.name = s > 0 ? 'Tide sail' : 'Ember sail';
  cloth.position.set(s * 8.46, 8.615, s * 12);
  cloth.rotation.y = -s * half;
  cloth.castShadow = true;
  cloth.receiveShadow = true;
  group.add(cloth);
}

function spar(g: Batch, a: Point, b: Point, thickness = 0.048, col = CEDAR) {
  g.rod(a, b, thickness, col, thickness, 5);
}

function flagLine(g: Batch, a: Point, b: Point, n: number, colour: string) {
  const pos = (t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - 1.42 * t * (1 - t),
    a[2] + (b[2] - a[2]) * t,
  ];
  const length = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const size = Math.min(0.616, (length / n) * 0.61);
  for (let i = 0; i < n; i++) {
    spar(g, pos(i / n), pos((i + 1) / n), 0.032);
    if (i === 0 || i === n - 1) continue;
    const [x, y, z] = pos((i + 0.52) / n);
    g.face(
      [pos((i + 0.13) / n), pos((i + 0.86) / n), [x + 0.12, y - size, z + 0.17]],
      i % 3 === 0 ? MILK : i % 3 === 1 ? HONEY : colour,
      0.91
    );
  }
}

function schooner(kit: SceneKit, s: number) {
  const { detail: g, gfx, low } = kit;
  const a = s > 0 ? SEA : RUST,
    b = s > 0 ? FOAM : HONEY;
  const x = s * 10,
    z = s * 12;
  spinnaker(kit, s);
  const mast = (dx: number, dy: number, dz: number): Point => [x + dx * s, dy, z + dz * s];
  const boat = g.frame(x, 0, z, s > 0 ? 0 : Math.PI);
  // Spar joints, lashings, painted foot and rigging.
  for (const y of [2.523, 3.713, 5.51, 11.601, 13.119]) {
    boat(0, y, 0, 1.129, 0.263, 1.129, y === 3.713 ? HONEY : INK);
    boat(0, y + 0.151, 0, 1.139, 0.058, 1.139, ROPE);
  }
  boat(0, 3.116, 0, 1.091, 0.909, 1.091, a);
  for (const t of [-1, 1]) {
    for (const j of [1.272, 3.866, 5.322]) boat(0, 12.302, t * j, 1.087, 1.086, 0.16, ROPE);
    boat(0, 12.306, t * 5.451, 1.097, 1.104, 0.198, a);
    spar(g, mast(0, 12.132, t * 4.281), mast(-1.183, 11.541, t * 4.257), 0.066);
    spar(g, mast(0, 12.302, t * 5.13), mast(7, 2.4, t * 3.728), 0.051);
    flagLine(g, mast(0, 12.302, t * 5.141), mast(-9, 2.4, t * 3.693), 14, a);
    spar(g, mast(-1.221, 5.74, t * 4.612), mast(-4, 2.4, t * 3.89), 0.044);
  }
  spar(g, mast(-1.21, 5.61, 4.714), mast(-1.21, 5.61, -4.714), 0.06, INK);
  const name = s > 0 ? 'TIDE' : 'EMBER';
  // The wheelhouse stays flush to its original collision volume. Inset
  // window strips, louvers and cabin paint make the two ships easy to call.
  for (const { at, angle, len } of sides(s * 17, 2.4, z, 6, 6)) {
    const shell = g.frame(...at(0, 0, 0), angle);
    shell(0, 0.141, 0.04, len + 0.1, 0.274, 0.087, INK);
    shell(0, 0.62, 0.045, len + 0.118, 0.711, 0.098, a);
    shell(0, 2.426, 0.061, len + 0.145, 0.157, 0.148, b);
    for (let i = -1; i <= 1; i++) {
      const u = i * 1.829;
      shell(u, 1.696, 0.021, 1.611, 1.168, 0.097, CEDAR);
      g.plane(...at(u, 1.707, 0.088), 1.469, 1.011, angle, SEA, 0.45);
      g.face(
        [at(u - 0.69, 1.92, 0.1), at(u + 0.458, 1.22, 0.1), at(u + 0.672, 1.22, 0.1), at(u - 0.491, 2.189, 0.1)],
        '#358f9f'
      );
      if (!low) shell(u, 1.707, 0.104, 0.05, 1.041, 0.033, MILK);
    }
    for (const t of [-1, 1]) shell(t * 2.888, 1.347, 0.045, 0.214, 2.667, 0.131, CEDAR);
    gfx.wall('word', name, ...at(0, 0.619, 0.13), angle, 3.721, 0.513, MILK);
    shell(0, 2.768, 0.515, 7.043, 0.125, 0.11, INK);
    shell(0, 2.964, 0.538, 7.073, 0.172, 0.12, a);
    shell(0, 3.033, 0.559, 7.092, 0.078, 0.117, b);
  }
  gfx.floor('emblem', '', s * 17, 5.473, z, -s * half, 3.609, 3.542, MILK);
  for (const { at, angle, len } of sides(x, 0, z, 24, 8)) {
    const frame = g.frame(...at(0, 0, 0), angle);
    frame(0, 0.312, 0.049, len + 0.107, 0.407, 0.104, a);
    frame(0, 0.646, 0.046, len + 0.101, 0.127, 0.106, MILK);
    frame(0, 2.22, 0.057, len + 0.119, 0.353, 0.128, CEDAR);
    frame(0, 2.353, 0.117, len + 0.131, 0.081, 0.062, ROPE);
    frame(0, 1.918, 0.051, len + 0.11, 0.286, 0.07, b);
    const n = Math.floor(len / 2);
    for (let j = 0; j < n; j++) {
      const u = ((j + 0.5) / n - 0.5) * len;
      g.rod(at(u, 1.345, 0.036), at(u, 1.345, 0.079), 0.324, ROPE, 0.324, 10, true);
      g.rod(at(u, 1.345, 0.081), at(u, 1.345, 0.11), 0.245, INK, 0.245, 10, true);
    }
    if (len < 11) gfx.wall('word', name, ...at(0, 0.914, 0.126), angle, 2.991, 0.367, IV);
  }
  for (const t of [-1, 1]) {
    const h = t === 1 ? 2.4 : 1.2;
    boat(0, h * 0.48, t * 4.858, 20.11, h * 0.785, 1.729, a);
    boat(0, 0.301, t * 4.881, 20.227, 0.153, 1.789, MILK);
    boat(0, h - 0.136, t * 4.883, 20.261, 0.211, 1.784, CEDAR);
    for (let i = -4; i <= 4; i++) {
      const u = i * 2.237;
      boat(u, h * 0.5, t * 5.726, 0.17, h, 0.116, CEDAR);
      if (!low) boat(u, h * 0.745, t * 5.801, 0.189, 0.156, 0.044, ROPE);
    }
    if (t === 1)
      for (const u of [-6.323, 6.323]) {
        const angle = s > 0 ? 0 : Math.PI;
        boat(u, 1.421, t * 5.818, 3.693, 0.883, 0.108, INK);
        gfx.wall('title', name, ...mast(u, 1.422, t * 5.886), angle, 3.518, 0.768, MILK);
      }
    boat(0, 2.419, t * 3.82, 23.955, 0.019, 0.141, ROPE);
    boat(-11.606, 2.417, t * 2.14, 0.135, 0.016, 2.811, MILK);
  }
  gfx.floor('word', 'RIPTIDE', s * 5.569, 2.419, z - 0.32 * s, -s * half, 4.87, 1.19, IV);
}

const IV = '#ffe7ac';

/** Curved, folded fronds with a serrated edge. Playable trunks are vertical
 * and keep the original width. The offshore palms can lean into the wind. */
function palm(g: Batch, rand: Dice, x: number, y: number, z: number, h: number, r: number, lean = 0, far = false) {
  const turn = rand() * TAU;
  const trunk = (t: number): Point => [x + Math.cos(turn) * lean * t * t, y + h * t, z + Math.sin(turn) * lean * t * t];
  const n = far ? 4 : 9;
  for (let j = 0; j < n; j++) {
    const t = j / n,
      w = r * (1 - 0.334 * t);
    const col = j % 2 === 0 ? '#87452a' : '#a75e3b';
    g.rod(trunk(t), trunk((j + 1) / n), w, col, w * 0.904, far ? 5 : 8);
    if (!far) g.rod(trunk(t), trunk((j + 0.134) / n), w * 1.022, '#68392d', w * 0.987, 7);
  }
  const [X, Y, Z] = trunk(1);
  for (let i = 0; i < (far ? 8 : 13); i++) {
    const a = turn + i * 2.39;
    const length = h * (0.387 + rand() * 0.338),
      sag = (i % 3) * 0.227;
    const left = ['#09786c', '#3d943e', '#0f7954', '#429e42'][i % 4];
    const right = mix(left, '#c7e557', rand() * 0.454);
    const point = (k: number, t: number): Point => {
      const w = t * Math.sin(Math.PI * k) * 0.139 * length;
      return offset(X, Y, Z, a, w, length * (k * (1.281 - sag) - k * k * 1.32) - 0.536 * Math.abs(w), k * length);
    };
    const pieces = far ? 4 : 8;
    for (let j = 0; j < pieces; j++) {
      const A = j / pieces,
        B = (j + 1) / pieces;
      for (const sign of [-1, 1]) {
        const end = point(B, sign);
        const mid = point(B, 0);
        const start = point(A, sign * (far ? 1 : 0.56));
        const col = sign > 0 ? left : right;
        if (!j) g.face([point(0, 0), end, mid], col, 0.62);
        else if (j === pieces - 1) g.face([point(A, 0), start, mid], col);
        else g.face([point(A, 0), start, end, mid], col, 0.816);
      }
    }
  }
  if (!far)
    for (let i = 0; i < 4; i++)
      cluster(g, rand, X + Math.sin(i * 1.6) * r, Y - 0.196, Z + Math.cos(i * 1.6) * r, 0.266, 0.35, 0.29, CEDAR, '#b67327', 5);
}

function lightHouse(g: Batch, lit: Batch, x: number, z: number, y: number) {
  g.drum(x, y, z, 4.914, 1.66, INK, 4.327, 16);
  for (let j = 0; j < 5; j++) {
    const r = 3.31 - 0.263 * j;
    g.drum(x, y + 1.66 + 4 * j, z, r, 4, j % 2 ? RUST : MILK, r - 0.263, 16);
    for (let i = 0; i < 4; i++) {
      const a = i * half,
        point = (v: number) => offset(x, y, z, a, 0, v, r - 0.108);
      g.plane(...point(3.43 + 4 * j), 0.668, 1.73, a, INK);
    }
  }
  const h = y + 21.66;
  g.drum(x, h, z, 2.079, 1.09, INK, 3.669, 16);
  g.drum(x, h + 1.09, z, 3.746, 0.481, MILK, 3.746, 16);
  g.drum(x, h + 1.55, z, 2.024, 0.871, INK, 2.024, 14);
  lit.drum(x, h + 2.42, z, 1.871, 3.159, tint('#ffe057', 2.45), 1.873, 14);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    g.drum(...offset(x, h, z, a, 0, 2.412, 1.919), 0.151, 3.216, INK, 0.148, 5);
    g.drum(...offset(x, h, z, a, 0, 1.55, 3.4), 0.072, 1.269, INK, 0.072, 4);
    spar(g, offset(x, h, z, a, 0, 2.78, 3.4), offset(x, h, z, a + TAU / 8, 0, 2.78, 3.4), 0.075, INK);
  }
  g.drum(x, h + 5.538, z, 2.377, 0.327, INK, 2.77, 14);
  g.drum(x, h + 5.866, z, 2.775, 2.11, CORAL, 0.378, 14);
  g.drum(x, h + 7.932, z, 0.277, 2.017, INK, 0.12, 6);
}

/** Offshore headlands hide the edge of the ocean. The playable silhouette
 * ends at the beach, with a much lighter row of islands beyond it. */
function islands(kit: SceneKit, rand: Dice) {
  const { detail: g, low, lit } = kit;
  for (let i = 0; i < 32; i++) {
    const a = (i * TAU) / 32;
    const D = 86 + rand() * 53;
    const x = D * Math.sin(a),
      z = D * Math.cos(a);
    const r = 9 + rand() * 13,
      h = 3.8 + rand() ** 2 * 31;
    cluster(g, rand, x, -1, z, r, h, r * 0.91, '#733747', '#de8250', 7);
    cluster(g, rand, x, h * 0.636, z, r * 0.706, h * 0.452, r * 0.782, '#16504f', '#468d47', 7);
    if (h > 12 && !low) palm(g, rand, x, h * 0.933, z, 8.314, 0.47, 2, true);
  }
  for (const [x, z, r, landmark] of [
    [-56, -46, 16, 1],
    [59, 36, 13, 0],
    [1, -56, 11, 0],
    [-46, 44, 12, 0],
    [51, -26, 9, 0],
  ]) {
    g.drum(x, -3.212, z, r * 1.252, 5.111, '#ffc689', r * 0.893, 14);
    g.drum(x, 1.857, z, r * 0.901, 1.019, '#d7ad60', r * 0.732, 14);
    g.drum(x, 2.876, z, r * 0.739, 1.04, '#44905b', r * 0.664, 14);
    if (landmark) lightHouse(g, lit, x, z, 3.916);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.394;
      const X = x + Math.sin(a) * r * 0.69,
        Z = z + Math.cos(a) * r * 0.69;
      if (i % 2 === 0) palm(g, rand, X, 1.24, Z, 6 + rand() * 6.2, 0.46, rand() * 3, true);
      cluster(g, rand, X, 2.23, Z, r * 0.19, 2 + rand() * 2.442, r * 0.21, '#783643', '#de834f');
      if (!low) cluster(g, rand, X, 4.71, Z, 2.243, 1.744, 2.327, '#186757', '#85a83f', 5);
    }
    if (!landmark)
      for (const t of [-1, 1]) {
        const X = x + t * 3.527;
        g.box(X, 5.621, z, 5.31, 3.757, 4.51, t > 0 ? MILK : IV);
        for (const q of [-1, 1]) {
          g.plane(X, 5.51, z + 2.278 * q, 3.715, 1.279, q > 0 ? 0 : Math.PI, SEA, 0.63);
          g.face(
            [
              [X - 3.117, 7.44, z + 2.841 * q],
              [X + 3.117, 7.44, z + 2.841 * q],
              [X + 3.117, 9.197, z],
              [X - 3.117, 9.197, z],
            ],
            t < 0 ? RUST : SEA,
            0.62
          );
          g.face(
            [
              [X + q * 2.651, 7.43, z - 2.837],
              [X + q * 2.651, 7.43, z + 2.837],
              [X + q * 2.651, 9.19, z],
            ],
            IV
          );
        }
      }
  }
  // Buoys sit beyond the clip line and keep the open horizon readable.
  for (const { at } of sides(0, 0, 0, 84, 62)) {
    for (let j = -3; j <= 3; j++) {
      const [x, , z] = at(j * 7.46, 0, 0.49);
      g.drum(x, -0.073, z, 0.536, 0.372, CORAL, 0.527, 8);
      g.drum(x, 0.298, z, 0.527, 0.323, MILK, 0.394, 8);
      g.drum(x, 0.621, z, 0.395, 0.66, RUST, 0.121, 8);
    }
  }
}

function bridges(kit: SceneKit, rand: Dice) {
  const { detail: g, solid, low, gfx } = kit;
  for (const s of [-1, 1]) {
    const z = s * 2.066;
    for (let i = -6; i <= 6; i++) {
      const x = i * 3.994;
      g.box(x, 0.757, z, 0.281, 1.493, 0.281, CEDAR);
      g.box(x, 1.252, z, 0.31, 0.141, 0.316, ROPE);
      if (!low) g.box(x, 1.531, z, 0.257, 0.038, 0.242, '#e4b979');
    }
    g.box(0, 1.371, z, 51.984, 0.189, 0.146, CEDAR);
    g.box(0, 1.522, s * 1.811, 51.911, 0.018, 0.081, ROPE);
    for (const i of [7, 19]) {
      palm(solid, rand, 37 * s, 1.5, -i * s, 5, 0.577);
      palm(solid, rand, 37 * s, 1.5, i * s, 7, 0.413);
    }
    const a = s > 0 ? 0 : Math.PI;
    for (const q of [-1, 1]) {
      const angle = q > 0 ? 0 : Math.PI;
      const x = s * 9,
        Z = q * 4.404;
      g.plane(x, 3.44, Z + q * 0.067, 2.722, 1.769, angle, s > 0 ? SEA : RUST, 0.644);
      gfx.wall('number', s > 0 ? '02' : '01', x, 3.473, Z + q * 0.102, angle, 2.314, 1.637, MILK);
      // Carve the arch silhouette into the existing rock shelf.
      for (let j = 0; j < 7; j++) {
        const X = x + rand() * 5.178 - 2.589;
        const size = 0.161 + rand() * 0.633;
        const y = 5.263 + rand() * 0.19;
        cluster(g, rand, X, y, q * 4.323, size, size * 0.84, size, '#823b38', '#fd9a50', 6);
      }
      for (let j = 0; j < 6; j++) {
        const X = s * (6.417 + rand() * 3.784);
        const Z = q * (2.221 + rand() * 1.93);
        tuft(g, rand, X, 6.703, Z, rand() * 0.483 + 0.269, '#088075', '#b6d84e', 7);
      }
      for (let i = 0; i < 13; i++) {
        const x = s * (38.61 + rand()),
          z = q * (2 + rand() * 21);
        const k = 0.438 + rand() * 0.669;
        tuft(g, rand, x, 1.517, z, k, '#08645b', '#80c64c', 7);
        if (!low && i % 2 === 0) cluster(g, rand, x - 0.36 * s, 1.765, z, 0.131, 0.218, 0.14, '#dc2834', '#ff8035', 5);
      }
      g.box(32.913 * s, 1.256, 25.024 * q, 13.933, 0.247, 0.067, '#db873f');
    }
    // Tide pools and the sand cap on the little offshore stumps.
    for (const { at, angle, len } of sides(0, 2, s * 23, 4, 3)) {
      const trim = g.frame(...at(0, 0, 0), angle);
      trim(0, 0.162, 0.014, len + 0.114, 0.322, 0.088, '#ba633c');
      trim(0, 0.384, 0.016, len + 0.102, 0.143, 0.079, '#e3813e');
      trim(0, 2.139, 0.015, len + 0.13, 0.285, 0.099, '#f8bc6d');
    }
    for (let j = 0; j < 3; j++) {
      const X = 1.613 * Math.sin(j * 2.39),
        Z = 23 * s + 1.179 * Math.cos(j * 2.39);
      tuft(g, rand, X, 4.307, Z, 0.72, '#14775c', '#b2d032', 7);
      cluster(g, rand, X + 0.127, 4.483, Z, 0.241, 0.205, 0.226, '#bf341e', '#ff782f', 4);
    }
    // A little seaweed and darker rock at the waterline.
    for (const b of kit.map.brushes) {
      if (b.mat !== 'reef' || b.p[1] !== 0 || Math.sign(b.p[0]) !== s) continue;
      const [x, , z] = b.p,
        [w, , d] = b.s;
      for (const { at, len } of sides(x, 0, z, w, d)) {
        for (let i = 0; i < len * 0.46; i++) {
          const u = (rand() - 0.5) * (len - 0.56);
          const r = 0.162 + rand() * 0.32;
          cluster(g, rand, ...at(u, 0.141, 0.044), r, 0.611 * r, r, '#3e4146', '#99633f', 5);
          if (i % 2 === 0) tuft(g, rand, ...at(u + 0.151, 0.124, 0.198), 0.442, '#076758', '#84b647', 6);
        }
      }
    }
    for (let i = 0; i < 24; i++) {
      const k = 0.149 + rand() * 0.375;
      cluster(g, rand, s * (26.063 + rand() * 0.58), 1.521, (rand() - 0.5) * 43, k, k * 0.62, k, '#b45831', '#f6ac6a', 4);
    }
    for (const t of [0.644, 2.623, 3.847]) g.box(s * 23, t, s * 5, 1.094, 0.211, 1.102, t > 3 ? INK : ROPE);
    gfx.wall('emblem', '', s * 23, 3.195, s * 5.541, a, 0.852, 0.852, IV);
    for (const t of [-1, 1]) {
      const X = s * 37,
        Z = t * 19;
      for (let i = 0; i < 6; i++)
        tuft(
          g,
          rand,
          X + (rand() - 0.5) * 1.62,
          1.513,
          Z + (rand() - 0.5) * 1.217,
          0.46 + rand() * 0.381,
          '#127464',
          '#8ab940',
          7
        );
    }
  }
}

export function regatta(kit: SceneKit) {
  const rand = randomStream(628);
  tide(kit);
  outcrops(kit);
  islands(kit, rand);
  bridges(kit, rand);
  for (const s of [-1, 1]) schooner(kit, s);
}
