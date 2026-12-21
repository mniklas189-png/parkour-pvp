import type { SceneKit } from './kit';
import { AQUA, CORAL, INK, MILK, randomStream } from './direction';
import { mix, sides, tint } from './batch';
import { challengeCourses } from './challengeCourses';
import { skyline } from './skyline';

/** Secondary skyline along the sides of each course. Leave the sunset
 * at the end of the run clear. All this geometry is outside the route. */
function avenue(kit: SceneKit) {
  const { map, detail: g, lit, low, gfx, distant } = kit;
  skyline(kit);
  const straight = map.id === 'slipstream',
    rand = randomStream(5347);
  const fog = map.theme.fog;
  const glass = straight ? '#416196' : '#272451';
  const swatch = straight ? ['#7193c6', '#a29cc7', '#647abb'] : ['#443671', '#252956', '#354f91'];
  for (const side of [-1, 1])
    for (let i = 0; i < 17; i++) {
      const x = side * ((straight ? 25 : 52) + rand() * 26),
        z = -96 + i * 11;
      const w = 5 + rand() * 10,
        h = 6 + rand() ** 2 * 43;
      const accent = i % 2 ? '#65eeff' : straight ? '#ff9468' : '#ff498e';
      const hue = swatch[i % 3];
      g.box(x, h * 0.5 - 1, z, w, h + 2, 9, hue, 0, 0.32);
      g.box(x, h + 1.4, z, w + 0.6, 0.9, 9.6, '#2b3055');
      lit.box(x, h + 1.1, z, w + 0.65, 0.2, 9.65, accent);
      if (i % 2) {
        g.box(x, h + 2.6, z, w * 0.6, 2, 6, '#383e67');
        lit.box(x - side * (w * 0.5 + 0.03), h * 0.7, z + 3, 0.08, h * 0.48, 0.4, accent);
      }
      const a = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      for (const { angle, at, len } of sides(x, 0, z, w, 9)) {
        if (Math.abs(Math.cos(angle - a) + 1) < 0.01) continue;
        for (let j = 1; j * 3 < h + 7; j++) {
          const y = h - j * 3;
          g.plane(...at(0, y, 0.034), len - 0.78, 1.58, angle, glass, 0.46);
          if (low) continue;
          if (rand() > 0.36) {
            const u = len * (rand() - 0.5) * 0.51;
            lit.plane(
              ...at(u, y, 0.061),
              len * (0.09 + rand() * 0.19),
              1.25,
              angle,
              i % 2 ? mix(accent, hue, 0.45) : '#ffb378'
            );
          }
        }
        if (h >= 24 && i % 3 === 0 && Math.cos(a - angle) > 0.98) {
          const height = Math.min(25, h - 3);
          g.box(...at(0, h * 0.537, 0.243), 7.334, height, 0.338, INK, angle);
          gfx.wall(
            'number',
            String(i + 1).padStart(2, '0'),
            ...at(0, h * 0.537 + height * 0.223, 0.44),
            angle,
            5.447,
            5.77,
            accent
          );
          gfx.wall('emblem', '', ...at(0, h * 0.537 - height * 0.169, 0.453), angle, 4.12, 4.38, MILK);
          lit.plane(...at(0, h * 0.537 - height * 0.436, 0.426), 6.23, 0.312, angle, accent);
        }
      }
    }
  // An aerial view of smaller districts far below the running surface.
  const floor = mix(glass, fog, 0.29);
  distant.box(0, -29, 0, 254, 1.2, 266, floor);
  for (let i = -6; i <= 6; i++)
    for (let j = -9; j <= 8; j++) {
      const x = i * 10,
        z = j * 11;
      const h = 5 + rand() * 12;
      const base = mix(glass, fog, 0.09 + rand() * 0.19);
      distant.box(x, -29 + h * 0.5, z, 8.7, h, 9.4, base, 0, 0.42);
      distant.box(x, -29 + h, z, 8.68, 0.74, 9.38, tint(base, 1.44));
      if (i % 3 === 0 || j % 4 === 0) {
        const accent = straight ? '#ff996a' : '#fe6696';
        distant.box(x + 3.99, -28.63 + h, z, 0.24, 0.14, 9.12, mix(accent, fog, 0.24));
      }
    }
}

/** Reuse the course's exact sign faces. The live gate, guidance, physics
 * and wide, directional launch pads are owned by the trial system. */
export function courses(kit: SceneKit) {
  const { map, gfx, detail: g, lit } = kit;
  const straight = map.id === 'slipstream',
    turn = map.id === 'switchback';
  const accent = straight ? CORAL : turn ? '#ff488d' : map.id === 'deadlock' ? '#4dffb0' : map.id === 'foundry' ? '#ffb233' : AQUA;
  if (straight || turn) avenue(kit);
  else challengeCourses(kit);
  const sign = (text: string, x: number, y: number, z: number, a: number, w: number, h: number) => {
    g.box(x, y, z, w + 0.12, h + 0.04, 0.034, INK, a);
    gfx.wall('wall', text, x + Math.sin(a) * 0.025, y, z + Math.cos(a) * 0.025, a, w, h, text === 'WALL RUN' ? AQUA : MILK);
  };
  if (straight) {
    sign('VAULT', 0, 18.55, 45.41, 0, 2.8, 0.68);
    sign('SLIDE', 0, 20.25, 31.24, 0, 4.8, 1.14);
    sign('VAULT', 0, 20.55, -38.59, 0, 2.8, 0.68);
  } else if (turn) {
    sign('WALL RUN', -28.44, 24.4, 3, Math.PI / 2, 8, 2);
    sign('WALL RUN', 25.44, 27.9, -11, -Math.PI / 2, 8, 2);
    sign('SLIDE', -16.24, 27.75, -32, -Math.PI / 2, 5, 1.14);
    sign('VAULT', 22, 26.05, 8.59, Math.PI, 2.8, 0.68);
  }
  const trial = map.trial!;
  const [x, y, z] = trial.start.p;
  gfx.floor('title', map.name.toUpperCase(), x, y + 0.067, z - (straight ? 3.14 : 4.187), 0, 6.263, 1.421, accent);
  for (const b of map.brushes) {
    if (b.mat !== 'arena_floor' || b.s[1] !== 0.8) continue;
    const [x, y, z] = b.p,
      [w, , d] = b.s;
    for (const { at, angle, len } of sides(x, y, z, w, d)) {
      g.plane(...at(0, 0.499, 0.028), len - 0.061, 0.519, angle, INK);
      for (const s of [-1, 1]) {
        lit.plane(...at(s * (len * 0.5 - 0.717), 0.499, 0.056), 1.047, 0.333, angle, accent);
        g.box(...at(s * (len * 0.5 - 0.361), -0.333, -0.142), 0.451, 0.591, 0.36, INK, angle);
      }
    }
  }
}
