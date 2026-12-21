import * as T from 'three';
import { Batch, mix, offset, Point, sides, tint } from './batch';
import { AQUA, INK, MILK, randomStream, TAU } from './direction';
import type { SceneKit } from './kit';

const MAGENTA = '#ff367c',
  VIOLET = '#7062be',
  SKIN = '#aecaf0',
  HULL = '#25335c';
const ORANGE = '#ffb749';

/** Painted, wavy belts with a spiralling eye. The cut between the light
 * and dark hemispheres and atmospheric edge are view-dependent. */
function gasGiant({ group, motion, low, map }: SceneKit) {
  const rand = randomStream(417);
  const c = document.createElement('canvas').getContext('2d')!;
  c.canvas.width = low ? 512 : 1024;
  c.canvas.height = c.canvas.width / 2;
  if (low) c.scale(0.5, 0.5);
  const bands = [
    '#332468',
    '#4c329e',
    '#984995',
    '#ed4d6c',
    '#ff946e',
    '#ffc396',
    '#ffa16f',
    '#fc6849',
    '#e0436a',
    '#842c8c',
    '#512686',
    '#2e2873',
  ];
  const gradient = c.createLinearGradient(0, 0, 0, 512);
  bands.forEach((v, i) => gradient.addColorStop(i / (bands.length - 1), v));
  c.fillStyle = gradient;
  c.fillRect(0, 0, 1024, 512);
  const belt = (Y: number, H: number, ink: string) => {
    const wave = rand() * TAU;
    const rise = (x: number) =>
      Y + 4.31 * Math.sin(wave + (TAU * x) / 512) + 3.42 * Math.cos(wave + (TAU * x) / 128) + 0.82 * Math.sin((TAU * x) / 32);
    c.beginPath();
    c.moveTo(0, rise(0));
    for (let i = 0; i <= 1024; i += 5) c.lineTo(i, rise(i));
    for (let i = 1024; i >= 0; i -= 5) c.lineTo(i, rise(i) + H * (1 + 0.18 * Math.cos((i * TAU) / 256)));
    c.closePath();
    c.fillStyle = ink;
    c.fill();
  };
  for (let i = 0; i < 122; i++) belt(rand() * 512, 1 + rand() ** 3 * 16, rand() > 0.51 ? '#52185244' : '#ffa68340');
  for (const [y, v, ink] of [
    [137, 26, '#72226091'],
    [181, 17, '#e134506d'],
    [233, 6, '#ffe49192'],
    [253, 31, '#ff934db9'],
    [291, 15, '#af194393'],
    [342, 10, '#ffc87678'],
  ] as const)
    belt(y, v, ink);
  for (const x of [68, 316, 568, 840]) {
    c.save();
    c.translate(x, x === 316 ? 298 : 177 + rand() * 152);
    const scale = x === 316 ? 1 : 0.27 + rand() * 0.31;
    c.scale(scale, scale);
    for (let i = 0; i < 5; i++) {
      c.fillStyle = ['#87226547', '#f6956971', '#ffe39b9b', '#ac3757b5', '#e85554dc'][i];
      c.beginPath();
      c.ellipse(i * 2.7, i * 0.4, 66 - i * 11, 21 - i * 3.52, -0.04, 0, TAU);
      c.fill();
    }
    c.restore();
  }
  const print = new T.CanvasTexture(c.canvas);
  print.wrapS = T.RepeatWrapping;
  print.colorSpace = T.SRGBColorSpace;
  const planet = new T.Group();
  const trial = map.id === 'apogee';
  planet.position.set(trial ? -73 : -89, trial ? 61 : 47, trial ? -135 : -119);
  planet.rotation.set(0.266, 0, -0.31);
  const light = new T.Vector3(...map.theme.sunDir).normalize();
  const paint = new T.ShaderMaterial({
    uniforms: { vrMap: { value: print }, vrLight: { value: light } },
    vertexShader: `
      varying vec3 vrNorm,vrView;
      varying vec2 vrUV;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        vrUV=uv;
        vrNorm=mat3(modelMatrix)*normal;
        vrView=cameraPosition-p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 vrNorm,vrView;
      varying vec2 vrUV;
      uniform sampler2D vrMap;
      uniform vec3 vrLight;
      void main(){
        vec3 n=normalize(vrNorm);
        float edge=pow(1.-clamp(dot(n,normalize(vrView)),0.,1.),3.);
        vec3 bands=texture2D(vrMap,vrUV).rgb;
        float lambert=dot(n,vrLight);
        float noon=smoothstep(-.19,.67,lambert);
        float dawn=smoothstep(-.46,.21,lambert);
        vec3 shade=vec3(.027,.009,.126)+bands*vec3(.128,.102,.41);
        vec3 day=bands*vec3(1.34,1.08,.93)+vec3(.072,.01,.04);
        vec3 col=mix(shade,day,noon*.64+dawn*.36);
        col+=edge*mix(vec3(.48,.12,.58),vec3(1.84,.85,.58),dawn);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  paint.addEventListener('dispose', () => print.dispose());
  const globe = new T.Mesh(new T.SphereGeometry(45, low ? 48 : 92, low ? 24 : 48), paint);
  planet.add(globe);
  const rings = new Batch();
  for (const [r, w, col] of [
    [52, 0.61, '#ffb175'],
    [53.7, 1.63, '#ff9866'],
    [56, 0.64, '#ffd3a1'],
    [57, 2.1, '#e66965'],
    [59.4, 4.63, '#ffa36e'],
    [64.3, 1.16, '#ffcb8a'],
    [68, 0.96, '#ff8b79'],
    [69.55, 0.61, '#d2608e'],
    [73, 2.47, '#d36191'],
    [77, 0.416, '#ffb886'],
  ] as const) {
    rings.ring(0, 0, 0, r, w, col, 0, TAU, low ? 76 : 144);
  }
  rings.add(planet, 'Planetary rings', 'skyline');
  for (const child of planet.children) {
    if (child === globe) continue;
    const material = (child as T.Mesh).material as T.MeshBasicMaterial;
    material.transparent = true;
    material.opacity = 0.76;
    material.depthWrite = false;
  }
  planet.name = 'Dawn giant';
  group.add(planet);
  motion.push(t => {
    globe.rotation.y = t * 0.009 - 0.37;
  });
}

function cosmos(kit: SceneKit) {
  const { group, low, distant: g, map } = kit;
  // A single star field, with fixed colour and brightness per star.
  const rand = randomStream(3019),
    stars: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < (low ? 6700 : 11600); i++) {
    const a = rand() * TAU,
      y = rand() * 2 - 1,
      r = Math.sqrt(1 - y * y);
    stars.push(716 * r * Math.sin(a), 716 * y, 716 * r * Math.cos(a));
    const k = 0.25 + rand() ** 5 * 1.61;
    colors.push(k * 0.714, k * 0.926, k * 1.35);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(stars, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  group.add(new T.Points(geo, new T.PointsMaterial({ size: 1.324, sizeAttenuation: false, vertexColors: true, fog: false })));
  gasGiant(kit);
  // A pair of cratered, faceted satellites on the dark side of the arena.
  for (const [x, y, z, r] of [
    [122, 26, 78, 15.2],
    [-135, 21, 65, 8.28],
    [32, 56, -146, 6.189],
  ]) {
    const geom = new T.IcosahedronGeometry(r, low ? 1 : 3);
    const mat = new T.MeshLambertMaterial({ color: '#726aaa', emissive: '#351760', flatShading: true, fog: false });
    const moon = new T.Mesh(geom, mat);
    moon.position.set(x, y, z);
    group.add(moon);
    for (let i = 0; i < 13; i++) {
      const a = rand() * TAU;
      const d = (1.68 + rand() * 1.732) * r;
      const p: Point = [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.32 + (rand() - 0.5) * 6, z + Math.sin(a) * d];
      const size = r * (0.016 + rand() * 0.086);
      g.drum(...p, size, 1.413 * size, mix('#543e8c', '#cdbfec', rand() * 0.4), size * 0.47, 5);
    }
  }
  const core = new T.Group();
  core.name = 'Gyroscope';
  const lines = new Batch(),
    n = low ? 42 : 81;
  for (let j = 0; j < 3; j++) {
    const r = 2.672 + 0.575 * j;
    const p = (a: number): Point => [
      r * Math.cos(a),
      r * Math.sin(a) * Math.cos(0.97 * j),
      r * Math.sin(a) * Math.sin(0.97 * j),
    ];
    for (let i = 0; i < n; i++) {
      const k = i === 0 || i === Math.floor(n / 2);
      lines.rod(
        p((TAU * i) / n),
        p((TAU * (i + 1)) / n),
        k ? 0.26 : 0.068,
        tint(j === 1 ? MAGENTA : AQUA, k ? 2.54 : 1.35),
        undefined,
        4
      );
    }
  }
  lines.add(core, 'Gyroscope rings', 'lit');
  const jewel = new T.Mesh(
    new T.OctahedronGeometry(1.854, 0),
    new T.MeshLambertMaterial({ color: '#9bdbff', emissive: '#06719b', flatShading: true })
  );
  jewel.scale.y = 1.216;
  core.add(jewel);
  const height = map.id === 'orbit' ? 15.4 : 12.44;
  kit.motion.push(t => {
    core.rotation.set(0.195 * t, 0.314 * t, t * 0.136);
    core.position.y = height + 0.43 * Math.sin(t);
  });
  group.add(core);
}

/** A segmented counter-rotating habitat. Wide gaps between the arms leave
 * the nebula visible, and the rim always stays beyond playable platforms. */
function habitat(kit: SceneKit) {
  const { map, detail: g, lit, low } = kit;
  const trial = map.id === 'apogee',
    R = trial ? 93 : 64,
    N = 60;
  const pos = (a: number, r: number, v: number): Point => [
    r * Math.sin(a),
    v + (trial ? 1 : -2) + Math.sin(a + 0.47) * R * 0.167,
    r * Math.cos(a),
  ];
  for (let i = 0; i < N; i++) {
    const a = (TAU * (i + 0.5)) / N;
    const frame = g.frame(...pos(a, R, 0), a);
    const beam = lit.frame(...pos(a, R, 0), a);
    const edge = (q: number, v: number, r = R) => pos(((i + q) * TAU) / N, r, v);
    const col = i % 10 < 5 ? MAGENTA : AQUA;
    const w = (TAU * R) / N;
    for (const dy of [-1.46, 1.46]) {
      g.rod(edge(0, dy), edge(1, dy), 0.513, '#333072', 0.513, 6);
      lit.rod(edge(0, dy, R - 0.493), edge(1, dy, R - 0.493), 0.074, tint('#8471ff', 1.22), 0.074, 4);
    }
    const a0 = i % 5;
    if (a0 === 3 || a0 === 4) {
      if (!low) g.rod(edge(0, -1.34), edge(1, 1.346), 0.265, '#4e4386', 0.264, 5);
      continue;
    }
    frame(0, 0, 0, w + 0.074, 3.911, 4.417, HULL);
    frame(0, 0, -2.116, w * 0.965, 3.676, 0.566, '#7c84be');
    frame(0, 0.14, -2.445, w * 0.97, 1.786, 0.23, '#242049');
    beam(0, 0.626, -2.594, w * 0.822, 0.32, 0.073, col);
    for (let j = 0; j < 4; j++) beam(w * (j - 1.5) * 0.212, -0.29, -2.592, w * 0.121, 0.187, 0.063, j % 3 ? SKIN : ORANGE);
    if (a0 !== 1) continue;
    frame(0, 0, 0, w * 0.486, 6.892, 6.359, '#423071');
    frame(0, 0.479, -3.17, w * 0.372, 4.967, 0.23, HULL);
    beam(0, 0.479, -3.371, w * 0.223, 4.374, 0.194, col);
    if (i % 10 === 1) {
      frame(0, 8.52, -0.72, 1.384, 11.86, 1.791, VIOLET);
      frame(0, 13.69, -0.841, 2.453, 3.874, 2.274, SKIN);
      frame(0, 16.912, -0.891, 0.17, 3.961, 0.187, INK);
      beam(0, 18.96, -0.891, 0.348, 0.587, 0.348, tint(MAGENTA, 2.14));
      for (const s of [-1, 1]) {
        frame(4.821 * s, 9.233, -0.91, 8.767, 0.351, 0.398, SKIN);
        frame(5.292 * s, 9.233, -0.925, 7.372, 5.118, 0.36, '#312a70');
        if (!low) for (let k = -2; k <= 2; k++) frame(s * 5.292 + k * 1.371, 9.24, -1.132, 1.231, 4.712, 0.121, '#504597');
        beam(5.244 * s, 11.79, -0.978, 7.463, 0.14, 0.586, '#618cff');
      }
    }
  }
  // Slim outer loops far below the time-trial route convey height.
  if (trial)
    for (const r of [41, 63, 107]) {
      g.ring(0, -21, 0, r, 2.214, HULL, 0, TAU, 97);
      lit.ring(0, -20.97, 0, r, 0.183, '#646ade', 0, TAU, 97);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU;
        g.box(Math.sin(a) * r, -21, Math.cos(a) * r, 4, 3.71, 4, INK, a);
        lit.box(Math.sin(a) * r, -19.09, Math.cos(a) * r, 3.693, 0.112, 0.548, i % 2 ? MAGENTA : AQUA, a);
      }
    }
}

function raceway(kit: SceneKit) {
  const { detail: g, lit, gfx, low } = kit;
  const half = Math.PI / 2;
  for (let i = 0; i < 24; i++) {
    const a = (i * TAU) / 24,
      sign = i < 12 ? 1 : -1;
    const col = sign > 0 ? AQUA : MAGENTA;
    const p = (u: number, v: number, r: number) => offset(0, 0, 0, a, u, v, r);
    const frame = g.frame(0, 0, 0, a);
    const lamp = lit.frame(0, 0, 0, a);
    // Inlaid navigation arcs continue below the raised raceway.
    const from = a - 0.119,
      to = a + 0.119;
    g.ring(0, 0.022, 0, 21.417, 2.383, '#38437c', from, to, 5);
    lit.ring(0, 0.028, 0, 23.801, 0.123, col, from, to, 5);
    lit.ring(0, 0.028, 0, 21.318, 0.067, '#8267e6', from, to, 5);
    if (i % 6 === 0) continue;
    // The thin underside guards follow each original flat deck segment.
    frame(0, 5.58, 23, 6.921, 0.302, 6.204, HULL);
    frame(0, 5.897, 20.019, 5.281, 0.161, 0.167, SKIN);
    lamp(0, 5.747, 19.905, 4.31, 0.069, 0.056, col);
    frame(0, 6.016, 20.422, 4.383, 0.016, 0.341, INK);
    for (const t of [-1, 1]) {
      frame(t * 2.636, 5.721, 19.931, 0.34, 0.591, 0.282, SKIN);
      lamp(t * 1.761, 6.036, 20.432, 0.62, 0.019, 0.113, col);
    }
    for (const r of [21.31, 24.83]) frame(0, 6.013, r, 5.138, 0.014, 0.078, SKIN);
    if (i % 3 === 0) {
      gfx.wall('number', String(i).padStart(2, '0'), ...p(0, 7.052, 24.348), a + Math.PI, 1.463, 1.521, MILK);
      continue;
    }
    if (i % 2 !== 0) gfx.floor('sweep', '', ...p(0, 6.048, 23), a, 3.841, 1.78, MILK);
  }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const x = 4 * s,
        z = 4 * t;
      for (const v of [0.347, 7.669, 9.25]) g.box(x, v, z, 2.187, 0.342, 2.186, INK);
      const col = s > 0 ? AQUA : MAGENTA;
      g.plane(x + s * 1.055, 4.368, z, 1.461, 5.606, s * half, INK);
      lit.plane(x + s * 1.074, 4.368, z, 0.113, 4.483, s * half, col);
      // Rim modules are behind the one-metre perimeter cap, out of play.
      for (let j = 0; j < 4; j++) {
        const d = (j + 0.5) * 7.625;
        for (const [x, z, a] of [
          [s * 32.681, t * d, s * half],
          [s * d, t * 32.681, t > 0 ? 0 : Math.PI],
        ]) {
          const frame = g.frame(x, 0.294, z, a),
            beam = lit.frame(x, 0.294, z, a);
          frame(0, 0, 0.209, 7.521, 2.112, 1.457, HULL);
          frame(0, 0.812, 0.104, 6.938, 0.64, 1.081, '#48568b');
          beam(0, 0.901, -0.466, 5.448, 0.153, 0.064, col);
          if (!low) for (const f of [-1, 1]) frame(3.355 * f, 0.771, 0.001, 0.158, 1.031, 1.014, '#839dcf');
        }
      }
    }
    const col = s > 0 ? AQUA : MAGENTA;
    const orient = s > 0 ? -half : half;
    gfx.floor('title', s > 0 ? 'NOVA' : 'PULSAR', s * 23.952, 6.047, 0, s * half, 6.42, 1.614, col);
    gfx.wall('title', 'ORBIT', s * 20.452, 3.87, 0, orient, 7.761, 1.78, col);
    for (const t of [-1, 1]) {
      // Cover faces pull the eye away from the floor at each quarter turn.
      for (const { at, angle } of sides(19 * s, 0, 19 * t, 3, 3)) {
        g.plane(...at(0, 1.475, 0.093), 2.584, 2.262, angle, HULL, 0.67);
        gfx.wall('emblem', '', ...at(0, 1.492, 0.119), angle, 1.537, 1.613, col);
      }
    }
    const angle = s > 0 ? Math.PI : 0;
    for (const q of [-1, 1]) {
      const Z = 23 * s;
      g.box(q * 4.74, 2.98, Z, 0.624, 5.941, 8.202, INK);
      lit.box(q * 4.748, 4.174, Z, 0.189, 3.558, 8.26, col);
    }
    gfx.wall('title', s > 0 ? 'ZENITH' : 'NADIR', 0, 4.13, 18.929 * s, angle, 7.21, 1.812, col);
    gfx.floor('word', 'ORBIT', 0, 6.052, s * 21.825, s > 0 ? 0 : Math.PI, 5.419, 1.28, MILK);
    for (let i = 0; i < 9; i++) {
      const z = 5.948 * s;
      g.box((i - 4) * 1.329, 0.017, z, 0.765, 0.02, 0.572, HULL);
      lit.box((i - 4) * 1.329, 0.036, z, 0.409, 0.018, 0.158, col);
    }
  }
  for (const { at, angle } of sides(0, 0, 0, 11, 11)) {
    g.plane(...at(0, 8.27, 0.064), 7.567, 0.441, angle, INK);
    gfx.wall('word', 'EVENT HORIZON', ...at(0, 8.27, 0.079), angle, 4.752, 0.403, MILK);
  }
  for (const [y, r] of [
    [8.641, 3.81],
    [0.062, 2.465],
  ]) {
    g.ring(0, y, 0, r - 0.413, 0.663, HULL);
    lit.ring(0, y + 0.016, 0, r, 0.081, AQUA);
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16;
      lit.ring(0, y + 0.016, 0, r - 0.24, 0.13, i % 4 ? VIOLET : MAGENTA, a - 0.137, a + 0.137, 6);
    }
    gfx.floor('emblem', '', 0, y + 0.057, 0, 0.36, r * 1.11, r * 1.11, SKIN);
  }
}

export function orbital(kit: SceneKit) {
  cosmos(kit);
  habitat(kit);
  if (kit.map.id === 'orbit') raceway(kit);
}
