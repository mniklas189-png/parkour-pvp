import * as T from 'three';
import { Batch, sides } from './batch';
import { CORAL, INK, MILK } from './direction';
import type { SceneKit } from './kit';

const INDIGO = '#204261';
const end = 211;
const height = (x: number) => 38 + 7 * (x / end) ** 2;

/** Two opposite runs of cable above the play space. The end stations
 * hide the turnaround just outside the east and west limits. */
export function gondolas({ detail: g, low, group, motion }: SceneKit) {
  for (const s of [-1, 1]) {
    const z = 17 * s;
    for (const t of [-1, 1]) {
      const x = t * end;
      g.rod([x, -1, z], [x, 46, z], 3.224, INDIGO, 1.183, 6);
      g.box(x, 42.442, z, 8.554, 6.561, 8.822, INDIGO);
      g.box(x, 45.21, z, 8.841, 1.073, 9.084, CORAL);
      g.box(x, 45.879, z, 9.138, 0.32, 9.294, MILK);
      g.box(x, 39.576, z, 8.646, 0.484, 8.981, CORAL);
    }
    for (let i = 0; i < 32; i++) {
      const l = -end + (2 * end * i) / 32,
        r = l + (2 * end) / 32;
      g.rod([l, height(l), z], [r, height(r), z], 0.101, INDIGO, 0.101, 4);
    }
  }

  // Local origin at the cable grip. Each body remains vertical as the
  // cable rises out of the valley. All sixteen cabins share one draw.
  const body = new Batch();
  body.rod([0, -2.51, 0], [0, 0, 0], 0.118, INK);
  body.box(0, -0.139, 0, 1.932, 0.347, 0.479, INK);
  body.box(0, -4.909, 0, 4.611, 1.287, 3.682, CORAL);
  body.box(0, -5.412, 0, 4.331, 0.609, 3.419, INDIGO);
  body.box(0, -4.8, 0, 4.659, 0.131, 3.736, MILK);
  body.box(0, -3.601, 0, 4.639, 1.617, 3.726, '#29728c', 0, 0.38);
  body.box(0, -2.711, 0, 4.82, 0.35, 3.946, '#fff6db');
  for (const { at, angle, len } of sides(0, 0, 0, 4.639, 3.726)) {
    const frame = body.frame(...at(0, 0, 0), angle);
    for (const s of [-1, 1]) {
      frame(s * (len / 2 - 0.063), -3.602, 0, 0.169, 1.634, 0.128, INDIGO);
      if (!low) {
        frame(s * 0.612, -4.1, 0.048, 0.114, 2.749, 0.064, INDIGO);
        const u = s * 1.193;
        body.face(
          [
            at(u - 0.376, -3.048, 0.019),
            at(u + 0.189, -4.18, 0.019),
            at(u + 0.494, -4.18, 0.019),
            at(u - 0.121, -3.048, 0.019),
          ],
          '#669799'
        );
      }
    }
    frame(0, -3.61, 0.011, 0.09, 1.668, 0.093, INDIGO);
  }
  const tmp = new T.Group();
  body.add(tmp, 'Cabin', 'detail');
  const template = tmp.children[0] as T.Mesh;
  const cars = new T.InstancedMesh(template.geometry, template.material, 16);
  cars.name = 'Caldera gondolas';
  cars.instanceMatrix.setUsage(T.DynamicDrawUsage);
  cars.boundingSphere = new T.Sphere(new T.Vector3(0, 40, 0), end + 10);
  group.add(cars);
  const transform = new T.Matrix4();
  const positions = [-176, -114, -77, -34, 18, 65, 112, 169];
  let previous = -1;
  const run = (time: number) => {
    if (time === previous) return;
    previous = time;
    for (let i = 0; i < 16; i++) {
      const s = i < 8 ? 1 : -1;
      const x = s * (((positions[i % 8] + end + time * 2.15) % (2 * end)) - end);
      cars.setMatrixAt(i, transform.makeTranslation(x, height(x), s * 17));
    }
    cars.instanceMatrix.needsUpdate = true;
  };
  run(0);
  if (!low) motion.push(run);
}
