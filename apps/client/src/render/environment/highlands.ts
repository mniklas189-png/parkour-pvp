import type { SceneKit } from './kit';
import { mix, offset, Point, sides, tint } from './batch';
import { cluster, tuft } from './leaves';
import { INK, MILK, randomStream } from './direction';

const cedar = '#7a382d',
  ochre = '#d19553',
  spruce = '#176451',
  moss = '#6f9c40';

/** The paving follows both real slopes, the metre-wide intermediate lip
 * and the keep courtyard. The path narrows at the four open gate arches. */
export function highlands({ detail: g, gfx, low }: SceneKit) {
  const rand = randomStream(6173);
  const cypress = () => mix(spruce, moss, rand() * 0.84);
  for (const { at, angle } of sides(0, 6, 0, 28.8, 28.8)) {
    const local = g.frame(...at(0, 0, 0), angle);
    const p = (x: number, y: number, d: number): Point => offset(0, 0, 0, angle, x, y, d);
    for (const [near, far, y1, y2, width, count] of [
      [24, 38, 3, 0, 4.81, 10],
      [23, 24, 3, 3, 4.44, 1],
      [17, 23, 6, 3, 3.98, 5],
      [10.33, 17, 6, 6, 3.97, 6],
    ]) {
      const row = (u: number, t: number, dy = 0) => p(u, y1 + (y2 - y1) * t + 0.032 + dy, near + (far - near) * t);
      const colour = mix('#a57845', ochre, y1 === 6 ? 0.63 : 0.36);
      for (let j = 0; j < count; j++) {
        const a = j / count,
          b = (j + 1) / count,
          reach = width * 0.46;
        // A small jog between rows keeps the hand-set flagstones from
        // creating a grid. The gaps reveal the dirt underneath.
        const split = (rand() - 0.5) * 0.6;
        for (const s of [-1, 1]) {
          const left = split + s * 0.04,
            right = s * (reach + rand() * 0.271),
            cut = s * (0.088 + rand() * 0.243);
          const A = a + 0.036 / count,
            B = b - 0.046 / count;
          const pigment = tint(colour, 0.82 + 0.37 * rand());
          g.face(
            [
              row(left, A),
              row(right - cut, A),
              row(right, A + 0.197 / count),
              row(right, B),
              row(left + cut, B),
              row(left, B - 0.183 / count),
            ],
            pigment,
            0.83
          );
          if (low) continue;
          if (rand() > 0.26) {
            const x = right + s * 0.15;
            g.face(
              [row(x, A), row(x + s * 0.409, A + 0.162 / count), row(x + s * 0.327, B), row(x, B - 0.046 / count)],
              tint(pigment, 0.78)
            );
          }
          if (rand() > 0.57) tuft(g, rand, ...row(right + s * 0.516, (A + B) / 2), 0.28, spruce, '#bdd458', 4);
        }
      }
    }
    // A flared base and contact strip where the keep meets the upper
    // terrace. Continue the pale path around the two sides of the launch pad.
    g.face([p(-5.08, 6.021, 5.08), p(5.08, 6.021, 5.08), p(6.45, 6.021, 6.45), p(-6.45, 6.021, 6.45)], '#628949', 0.37);
    for (const s of [-1, 1]) {
      local(s * 6.811, 0.183, 0.068, 9.248, 0.354, 0.152, cedar);
      g.face(
        [at(s * 2.087, 0.024, 0.021), at(s * 11.431, 0.024, 0.021), at(s * 11.415, 0.024, 1.103), at(s * 2.25, 0.024, 0.923)],
        '#82a24d',
        0.41
      );
      for (let j = 0; j < 6; j++) {
        const d = 6.294 + j * 0.684;
        const u = (1.824 + 0.29 * rand()) * s,
          w = 0.44 + rand() * 0.237;
        g.face(
          [p(u - w, 6.037, d), p(u + w, 6.037, d), p(u + w * 0.78, 6.037, d + 0.604), p(u - w * 0.938, 6.037, d + 0.566)],
          tint('#b58047', 0.8 + rand() * 0.43),
          0.82
        );
      }
      if (!low)
        for (let j = 0; j < 8; j++) {
          const k = s * (5.227 + rand() * 2.49);
          tuft(g, rand, ...p(k, 6.021, 5.462 + rand() * 0.76), 0.22 + rand() * 0.292, spruce, '#bdd458', 4);
          const c = cypress();
          if (j % 2 === 0) cluster(g, rand, ...p(k, 6.09, 5.374), 0.521, 0.224, 0.318, spruce, c, 5);
        }
    }
    for (const s of [-1, 1]) {
      // Jambs stay outside the four metre gap. All trim on the lintel
      // starts at the shared head clearance of 3.2 metres.
      local(s * 2.236, 1.606, 0.076, 0.412, 3.21, 0.171, cedar);
      local(s * 2.254, 0.386, 0.134, 0.498, 0.752, 0.207, INK);
      local(s * 2.294, 3.411, 0.128, 0.682, 0.324, 0.214, ochre);
      local(s * 3.296, 2.079, 0.122, 0.617, 0.794, 0.112, cedar);
      g.plane(...at(s * 3.296, 2.079, 0.188), 0.447, 0.633, angle, '#ffc653');
      local(s * 3.296, 2.023, 0.196, 0.511, 0.079, 0.063, INK);
      for (const u of [4.4, 8.5]) {
        local(s * u, 3.047, 0.048, 0.834, 0.092, 0.129, ochre);
        local(s * u, 2.677, 0.049, 0.368, 0.698, 0.123, INK);
      }
    }
    local(0, 3.472, 0.093, 4.23, 0.428, 0.186, cedar);
    local(0, 3.529, 0.177, 1.386, 0.561, 0.135, INK);
    gfx.wall('emblem', '', ...at(0, 3.542, 0.258), angle, 0.839, 0.409, MILK);
    // Yellow flowers and fern fans settle into pockets along the two
    // hillside edges. Leave the staging areas by the crates bare.
    for (const [edge, top] of [
      [24, 3],
      [17, 6],
    ]) {
      for (const s of [-1, 1]) {
        const n = low ? 4 : 11;
        for (let i = 0; i < n; i++) {
          const x = s * (4.6 + rand() * (edge - 5.451));
          const scale = 0.19 + rand() * 0.378,
            z = edge - 0.284 - rand() * 0.622;
          tuft(g, rand, ...p(x, top + 0.018, z), scale, spruce, '#c7cd4c', 5);
          if (low) continue;
          const r = 0.21 + rand() * 0.33;
          cluster(g, rand, ...p(x, top + 0.084, z), r * 1.72, r * 0.57, r, spruce, cypress(), 4);
          if (i % 3 === 0) {
            for (let f = 0; f < 3; f++) {
              const u = x + (f - 1) * 0.177,
                h = top + r * 0.53 + 0.072 + rand() * 0.11;
              cluster(g, rand, ...p(u, h, z + 0.113), 0.091, 0.085, 0.12, '#e38d27', '#ffdc5a', 3);
            }
          }
        }
        if (low) continue;
        // Flat, irregular moss on the terraces and around each corner
        // tower, tapering to warm ochre at the edge of the path.
        for (let i = 0; i < 35; i++) {
          const x = s * (3.28 + rand() * (edge - 4.81)),
            z = edge - 0.32 - rand() * (top === 3 ? 6.2 : 1.55);
          const w = 0.08 + rand() * 0.86,
            d = 0.06 + rand() * 0.41;
          g.face(
            [p(x - w, top + 0.022, z), p(x, top + 0.022, z - d), p(x + w, top + 0.022, z + d * 0.46)],
            mix('#46813e', '#b9b556', rand())
          );
        }
      }
    }
    if (!low)
      for (const side of [-1, 1]) {
        const root = side * (7.4 + rand() * 2.9);
        for (let i = -3; i <= 3; i++) {
          const x = root + i * 0.348,
            h = 0.513 + rand() * 1.374;
          const colour = cypress();
          for (let j = 0; j < 5; j++) {
            const r = 0.326 - j * 0.047;
            cluster(
              g,
              rand,
              ...at(x + Math.sin(j) * 0.126, 3.897 - h * j * 0.25, 0.155),
              r,
              r * 1.375,
              0.199,
              spruce,
              colour,
              4
            );
          }
        }
      }
  }
  // Logging crane cable drum and service stripes. All parts stay tight
  // against the existing post and horizontal arm.
  for (const s of [-1, 1]) {
    const z = 50 + s * 1.037;
    g.plane(-60, 5.374, z, 1.308, 9.672, s > 0 ? 0 : Math.PI, INK);
    for (let i = 0; i < 5; i++) {
      const y = 1 + i * 1.819;
      const a = i % 2 === 0 ? 0.572 : -0.572;
      g.rod([-60 + a, y, z + 0.04 * s], [-60 - a, y + 1.822, z + 0.04 * s], 0.132, ochre, 0.132, 4);
    }
    g.box(-54, 11.154, z, 13.97, 0.203, 0.146, INK);
    gfx.wall('stripe', '', -53.945, 11.494, z + s * 0.082, s > 0 ? 0 : Math.PI, 8.28, 0.431, INK);
  }
  g.box(-60, 0.452, 50, 2.188, 0.901, 2.195, INK);
  g.box(-47.464, 11.431, 50, 0.832, 0.835, 2.119, cedar);
}
