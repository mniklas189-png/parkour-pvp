import * as T from 'three';
import { SHIN } from './locomotion';
import { fitGlove, gloveMesh } from './gloves';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Additional rigid pieces are built once on the cached rig. Dimensions are in metres,
// joint-local, with -Z forward. Batch by joint and material before cloning the model.
type Ring = [height: number, radiusX: number, radiusZ: number, z?: number, pitch?: number];
function shell(rows: Ring[], segments = 12) {
  const pos: number[] = [], idx: number[] = [];
  rows.forEach(([y, w, d, z = 0, slope = 0], j) => {
    for (let i = 0; i < segments; i++) {
      const t = i * Math.PI * 2 / segments;
      pos.push(Math.sin(t) * w, y - slope * Math.cos(t), z - Math.cos(t) * d);
      if (j === 0) continue;
      const a = (j - 1) * segments + i, b = (j - 1) * segments + (i + 1) % segments;
      idx.push(a, a + segments, b, b, a + segments, b + segments);
    }
  });
  const last = (rows.length - 1) * segments;
  for (let i = 1; i < segments - 1; i++) idx.push(0, i, i + 1, last, last + i + 1, last + i);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function batch(parts: T.BufferGeometry[]) {
  const g = mergeGeometries(parts.map(p => {
    const flat = p.index ? p.toNonIndexed() : p;
    flat.deleteAttribute('uv');
    flat.computeVertexNormals();
    return flat;
  }));
  return g;
}
const ball = (w: number, h: number, d: number) => new T.SphereGeometry(1, 10, 7).scale(w, h, d);
const disc = (x: number, radius: number, depth: number) =>
  new T.CylinderGeometry(radius, radius, depth, 16).rotateZ(Math.PI / 2).translate(x, .157, .012);

// The exported shins include the boots. Put the existing boot, sole and toe cap
// on a pivot once, before cloning the rig. The cap shares a material with the pad.
function addAnkle(root: T.Group, side: string) {
  const shin = root.getObjectByName('m_knee' + side)!;
  const ankle = new T.Group();
  ankle.name = 'ankle' + side;
  ankle.position.y = -SHIN;
  shin.parent!.add(ankle);
  const boot = new T.Group();
  boot.name = 'm_ankle' + side;
  boot.position.copy(shin.position).y += SHIN;
  ankle.add(boot);
  for (const mesh of [...shin.children] as T.Mesh<T.BufferGeometry, T.Material>[]) {
    const name = mesh.material.name;
    if (name === 'SuitDark' || name === 'Rubber') boot.add(mesh);
    if (name !== 'ArmorDark') continue;
    const g = mesh.geometry, pos = g.getAttribute('position'), index = g.index!;
    const toe: number[] = [], pad: number[] = [];
    // The two disconnected islands straddle the midpoint of the shin.
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i);
      const group = pos.getY(first) + shin.position.y < -SHIN / 2 ? toe : pad;
      group.push(first, index.getX(i + 1), index.getX(i + 2));
    }
    const cap = mesh.clone();
    cap.geometry = g.clone().setIndex(toe);
    g.setIndex(pad);
    boot.add(cap);
  }
}

export function buildRunnerArmor(root: T.Group) {
  const mats = new Map<string, T.MeshStandardMaterial>();
  function add(joint: string, name: string, ...parts: T.BufferGeometry[]) {
    let mat = mats.get(name);
    if (!mat) {
      mat = new T.MeshStandardMaterial({
        name, color: name === 'Glass' ? '#14182b' : '#303547',
        roughness: name === 'Glass' ? .13 : .46, metalness: name === 'Glass' ? .65 : .16
      });
      mats.set(name, mat);
    }
    const m = new T.Mesh(batch(parts), mat);
    m.name = joint + '_' + name;
    root.getObjectByName(joint)!.add(m);
  }
  root.getObjectByName('m_neck')!.removeFromParent();
  // Swept shell, dark wraparound faceplate, inset luminous seam and ear discs.
  const crown = shell([[.052, .085, .098, -.018, .026], [.105, .13, .142, 0, .03],
  [.202, .14, .164, .006, .02], [.26, .108, .13, .022, .01], [.293, .062, .07, .02]], 10);
  const cheeks: T.BufferGeometry[] = [], seals: T.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    cheeks.push(shell([[.052, .014, .025, -.093, .025], [.13, .027, .063, -.052, .037], [.19, .015, .035, -.028]]).translate(s * .103, 0, 0),
      disc(s * .144, .054, .014));
    seals.push(disc(s * .142, .064, .016), disc(s * .154, .041, .013));
  }
  add('neck', 'Armor', crown, ...cheeks);
  add('neck', 'Glass', shell([[.068, .064, .051, -.097, .038], [.143, .127, .106, -.073, .022],
  [.18, .126, .112, -.067, .02], [.199, .113, .099, -.064, .022]], 10), ...seals);
  add('neck', 'Visor', shell([[.14, .129, .114, -.071, .024], [.154, .128, .114, -.071, .025]], 10));

  // High folded collar and two tapered tails clear the backplate even at rest.
  add('spine', 'Accent', shell([[.46, .11, .14, 0, .044], [.525, .175, .164, 0, .028],
  [.547, .148, .158, 0, .025], [.57, .168, .162, 0, .008], [.607, .13, .132, 0, .008]]));
  const tail = new T.Group();
  tail.name = 'scarf';
  tail.position.set(.085, .56, .11);
  root.getObjectByName('spine')!.add(tail);
  add('scarf', 'Accent',
    shell([[-.62, .02, .012, .09, .04], [-.42, .06, .02, .04], [-.22, .058, .02, .084], [0, .05, .034]]).rotateZ(.21),
    shell([[-.4, .046, .01, .04, .034], [-.2, .056, .022, .07], [0, .046, .034]]).rotateZ(-.17));

  add('spine', 'Suit', ball(.262, .105, .112).translate(0, .429, 0),
    shell([[-.04, .148, .102], [.14, .165, .128], [.33, .217, .132]]));
  add('spine', 'ArmorDark', shell([[.147, .093, .028, -.113], [.269, .166, .043, -.102],
  [.354, .188, .052, -.099], [.435, .167, .041, -.095]], 8));
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'L' : 'R';
    add('sh' + side, 'Armor', shell([[-.098, .099, .098], [-.038, .114, .117], [.047, .098, .105], [.087, .058, .068]]).translate(.012 * s, 0, 0));
    add('sh' + side, 'Accent', shell([[-.105, .098, .098], [-.082, .106, .106]]).translate(.012 * s, 0, 0));
    // The exported mitten and knuckle block share the elbow's local frame.
    const forearm = root.getObjectByName('m_el' + side)!;
    for (const piece of [...forearm.children]) {
      const mat = ((piece as T.Mesh).material as T.Material)?.name;
      if (mat === 'SuitDark' || mat === 'ArmorDark') piece.removeFromParent();
    }
    const glove = gloveMesh('avatar');
    glove.position.set(0, -.3, 0);
    glove.rotation.x = -Math.PI / 2;
    glove.scale.x = s;
    root.getObjectByName('el' + side)!.add(glove);
    add('el' + side, 'SuitDark', ball(.062, .065, .061),
      shell([[-.262,.038,.038],[-.242,.046,.046],[-.2,.044,.044]]));
    add('el' + side, 'Armor', shell([[-.205, .052, .054], [-.094, .071, .074], [-.055, .067, .067]]));
    // Replace the thin baked thigh panel, which intersects the new fabric when bent.
    const thigh = root.getObjectByName('m_hip' + side)!;
    for (const piece of [...thigh.children]) {
      if (((piece as T.Mesh).material as T.Material)?.name === 'Armor') piece.removeFromParent();
    }
    add('hip' + side, 'Armor', shell([[-.294, .049, .022, -.076, .006], [-.26, .072, .036, -.072],
    [-.131, .079, .041, -.076], [-.106, .054, .03, -.078]], 8).rotateY(-s * .36));
    add('hip' + side, 'Suit', shell([[-.43, .064, .073], [-.27, .086, .084], [-.09, .099, .104], [.018, .092, .084]]));
    add('hip' + side, 'Accent', shell([[-.35, .082, .084], [-.32, .084, .085]]));
    addAnkle(root, side);
    add('knee' + side, 'SuitDark', ball(.074, .091, .072), ball(.059, .062, .062).translate(0, -.32, 0));
    add('ankle' + side, 'SuitDark', shell([[-.055, .068, .129, -.036], [-.022, .071, .128, -.035],
      [.015, .069, .103, -.012, .025], [.055, .061, .07, .006, .012]]));
    add('knee' + side, 'Armor', shell([[-.074, .054, .041, -.06], [.01, .077, .055, -.056], [.075, .061, .038, -.055]]));
  }
}

/** At long range keep a head, separate limbs and a readable stance in a single draw. */
export function runnerSilhouette() {
  const body = [ball(.14, .155, .145).translate(0, 1.687, 0), shell([[.76, .18, .13], [1.08, .16, .133], [1.42, .251, .166], [1.56, .14, .105]])];
  for (const s of [-1, 1]) body.push(
    shell([[0, .067, .1, -.04], [.45, .077, .089, -.04], [.88, .104, .116]]).rotateZ(.07 * s).translate(.16 * s, 0, 0),
    ball(.082, .22, .1).rotateX(.56).translate(.22 * s, 1.31, -.068),
    ball(.078, .073, .19).translate(.17 * s, 1.21, -.24));
  return batch(body);
}

/** Fit segmented bracers to the sleeve axis on each of the existing first-person hand poses. */
export function addBracers(root: T.Group) {
  const panel = new T.MeshStandardMaterial({ name: 'Armor' });
  const seams = new T.MeshStandardMaterial({ name: 'Trim', color: '#ff5219', roughness: .39 });
  for (const name of ['arm_l', 'arm_r']) {
    const arm = root.getObjectByName(name);
    if (!arm) continue;
    const center = (material: string) => {
      const m = arm.children.find(o => ((o as T.Mesh).material as T.Material)?.name === material) as T.Mesh;
      if (!m) return;
      m.geometry.computeBoundingBox();
      return m.geometry.boundingBox!.getCenter(new T.Vector3());
    };
    const middle = center('Sleeve'), wrist = center('SleeveCuff');
    if (!middle || !wrist) continue;
    const frame = new T.Group();
    frame.name = 'bracer';
    frame.position.copy(wrist);
    const axis = middle.sub(wrist).normalize();
    frame.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis);
    frame.add(new T.Mesh(batch([
      shell([[-.038, .042, .042], [-.033, .048, .048], [.018, .051, .051, 0, .01], [.022, .046, .046, 0, .01]], 10),
      shell([[.052, .046, .046, 0, .01], [.06, .051, .051, 0, .01], [.132, .056, .056, 0, -.013], [.14, .046, .046, 0, -.013]], 10)
    ]), panel));
    frame.add(new T.Mesh(batch([
      shell([[-.052, .044, .044], [-.043, .044, .044]]),
      shell([[.025, .047, .047, 0, .01], [.04, .047, .047, 0, .01]]),
      shell([[.043, .047, .047, 0, .01], [.046, .047, .047, 0, .01]])
    ]), seams));
    arm.add(frame);

    const pad = center('GlovePad');
    if (pad) fitGlove(arm, pad, wrist, axis);
  }
}
