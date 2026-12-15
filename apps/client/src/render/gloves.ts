import * as T from 'three';

// Hand space in mm. +X is the back of the hand, +Y the index side, -Z the fingertips.
// Sweep rounded sections along each joint chain, baking colours into one draw per glove.
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const across = v(0, 1, 0);
const leather = 0x343e53, inset = 0x192132, rubber = 0x242c40, pad = 0x596981;
const edge = 0x8293ac, orange = 0xff6327;
const material = new T.MeshStandardMaterial({ name: 'Glove', vertexColors: true, roughness: .68 });
type Section = [center: T.Vector3, halfWidth: number, depth: number, color: number];

class Glove {
  constructor(private simple = false) {}
  positions: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  sweep(rows: Section[], axis = across, power = .78, count = 12) {
    if (this.simple) count = 6;
    const start = this.positions.length / 3;
    const curve = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), power);
    rows.forEach(([center, width, depth, tint], j) => {
      const prev = rows[Math.max(j - 1, 0)][0], next = rows[Math.min(j + 1, rows.length - 1)][0];
      const tangent = next.clone().sub(prev).normalize();
      const out = tangent.clone().cross(axis).normalize();
      const side = out.clone().cross(tangent);
      const color = new T.Color(tint);
      for (let i = 0; i < count; i++) {
        const angle = 2 * Math.PI * i / count;
        const p = center.clone().addScaledVector(side, width * curve(Math.cos(angle)))
          .addScaledVector(out, depth * curve(Math.sin(angle)));
        this.positions.push(p.x * .001, p.y * .001, p.z * .001);
        this.colors.push(color.r, color.g, color.b);
        if (!j) continue;
        const a = start + (j - 1) * count + i, b = start + (j - 1) * count + (i + 1) % count;
        this.indices.push(a, b, a + count, b, b + count, a + count);
      }
    });
    const end = start + (rows.length - 1) * count;
    for (let i = 1; i < count - 1; i++) this.indices.push(start, start+i+1, start+i, end, end+i, end+i+1);
  }

  // Raised, chamfered protective plates with a contrasting band at the leading edge.
  guard(a: T.Vector3, b: T.Vector3, width: number, axis: T.Vector3, stripe = false) {
    if (this.simple) return;
    const row = (t: number, w: number, h: number, c: number): Section => [a.clone().lerp(b, t), width*w, h, c];
    this.sweep([row(0,.66,1,inset), row(.12,.95,2.7,pad), row(.21,1,3.2,edge),
      row(.28,1,3.2,pad), row(.6,1,3,pad), row(.64,1,3,stripe ? orange : pad),
      row(.79,.98,3,stripe ? orange : pad), row(.83,.96,3,pad), row(1,.63,1,inset)], axis, .46, 8);
  }

  digit(points: T.Vector3[], r: number, axis: T.Vector3, stripe: boolean) {
    const rows: Section[] = [];
    for (let j = 0; j < points.length - 1; j++) {
      const a = points[j], b = points[j+1];
      const radius = r * (1 - j * .075);
      const out = b.clone().sub(a).cross(axis).normalize();
      const row = (t: number, w: number, c: number) =>
        rows.push([a.clone().lerp(b, t), w*radius, w*radius*.97, c]);
      row(0, 1.04, rubber);
      if (this.simple) {
        row(.5, .99, stripe && j === 0 ? orange : leather);
        if (j === points.length - 2) row(1, .52, rubber);
        continue;
      }
      row(.18, 1, leather);
      row(.56, .96, leather);
      if (j === points.length - 2) {
        row(.61,.95,inset);
        row(.68,.95,pad);
        row(.74,.93,rubber);
        row(.89,.73,rubber);
        row(.98,.4,rubber);
        row(1,.16,inset);
      } else {
        row(.69, .96, rubber);
        row(.75, .91, inset);
        row(.82, .98, leather);
        this.guard(a.clone().lerp(b,.06).addScaledVector(out, radius*.91),
          a.clone().lerp(b,.69).addScaledVector(out, radius*.87), radius*.72, axis, stripe && (j === 0 || r > 14));
      }
    }
    this.sweep(rows, axis);
  }

  finish() {
    const geo = new T.BufferGeometry();
    geo.setIndex(this.indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

type Pose = 'knife' | 'primary' | 'support' | 'fist' | 'cup' | 'avatar';
function handGeometry(pose: Pose, open = 0) {
  const g = new Glove(pose === 'avatar');
  const support = pose === 'support', knife = pose === 'knife', cup = pose === 'cup';
  const x = cup ? 41 : support ? 37 : 32;
  g.sweep([
    [v(25,0,74),23,18,inset], [v(25,0,64),34,26,rubber], [v(25,0,57),35,26,leather],
    [v(25,0,52),34,25,inset], [v(26,0,49),35,26,rubber], [v(x-2,0,33),43,24,leather],
    [v(x,1,15),47,21,leather], [v(x,2,0),47,18,rubber], [v(x,2,-11),44,14,leather],
    [v(x,2,-17),37,10,inset]
  ], across, .67, 16);
  if (knife) {
    // Palm grip and thumb mound visible when the fingers unfold.
    g.sweep([[v(9,-12,43),18,2,inset], [v(8,-13,36),21,5,rubber],
      [v(11,-11,19),25,6,leather], [v(15,-9,10),22,4,inset]], across, .58);
    g.sweep([[v(14,15,54),13,4,rubber], [v(6,20,45),18,10,leather],
      [v(7,22,32),17,9,leather], [v(13,25,15),11,4,rubber]]);
  }
  // A padded metacarpal panel and individual knuckle shells.
  g.sweep([[v(48,0,50),23,2,inset], [v(x+20,0,39),31,5,rubber],
    [v(x+19,1,21),38,6,pad], [v(x+18,1,11),35,4,leather], [v(x+15,2,6),28,2,inset]], across, .54);
  for (let i = 0; i < 4; i++) {
    const y = [35, 12, -11, -32][i], r = [11.4,11.8,11,9.8][i];
    const z = [-10,-14,-12,-6][i];
    const start = v(x, y, z);
    const length = [1,1.07,1,.86][i];
    const index = i === 0 && pose === 'primary';
    const bends = index ? [7, 26, 74] : support ? [31, 98, 147]
      : knife || pose === 'avatar' ? [57, 123, 191] : [46, 111, 178];
    const points = [start];
    for (let j = 0; j < 3; j++) {
      const angle = T.MathUtils.degToRad(T.MathUtils.lerp(bends[j], 23 + j*14 + i*4, open));
      const dir = v(-Math.sin(angle), open * (.14 - .1*i), -Math.cos(angle));
      const len = (support ? [36,33,26] : [38,31,26])[j];
      points.push(points[j].clone().addScaledVector(dir, len*length));
    }
    g.digit(points, r, across, i < 2);
    g.guard(v(x+17,y,z+22), v(x+12,y,z-3), r*.8, across, true);
  }

  // The thumb opposes the curled fingers. On the horizontal hold it runs along the near side.
  if (support) {
    g.digit([v(24,7,48), v(3,19,45), v(-9,43,35), v(-9,74,31)], 15, v(-1,0,0), true);
  } else {
    const lift = open * 36;
    const h = cup ? 17 : 32;
    g.digit([v(24,17,45), v(0,h,48), v(-29,h+4+lift*.5,32+lift*.35),
      knife ? v(-47,h-17+lift,-9+lift*1.25) : v(-39,h-17,14)], 15, v(0,-1,0), true);
  }
  return g.finish();
}

const templates = new Map<Pose, T.BufferGeometry>();
export function gloveMesh(pose: Pose) {
  let geometry = templates.get(pose);
  if (!geometry) {
    geometry = handGeometry(pose);
    if (pose === 'knife') {
      // An intermediate curl keeps finger lengths through the release and catch.
      const targets = [.5, 1].map(t => handGeometry(pose, t));
      for (const attr of ['position','normal'] as const) {
        geometry.morphAttributes[attr] = targets.map(g => g.getAttribute(attr));
      }
    }
    templates.set(pose, geometry);
  }
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'glove';
  return mesh;
}

/** Soft wrist seal on the rotating forearm, so its edge stays rounded during swings. */
export function wristSeal() {
  const g = new Glove();
  const row = (y: number, radius: number, tint: number): Section => [v(0,y,0),radius,radius*.92,tint];
  g.sweep([row(-24,14,inset), row(-15,26,rubber), row(-6,33,leather), row(2,34,rubber),
    row(6,35,inset), row(8,38,pad), row(11,39,leather), row(19,39,rubber),
    row(21,39,orange), row(24,39,orange), row(25,39,rubber), row(29,38,inset),
    row(33,38,leather), row(42,40,rubber)], v(1,0,0), .92, 16);
  return new T.Mesh(g.finish(), material);
}

/** Replace the baked hand and thin skin tube. The existing sleeve and its animation stay intact. */
export function fitGlove(arm: T.Object3D, padCenter: T.Vector3, cuff: T.Vector3, sleeveAxis: T.Vector3) {
  // On the baked left arm the underhand pad is across the centre line,
  // while the cupped pose sits close to the origin and the vertical fist farther forward.
  const left = arm.name === 'arm_l';
  const pose = !left ? 'primary' : padCenter.x > 0 ? 'support' : padCenter.z > -.06 ? 'cup' : 'fist';
  const hand = gloveMesh(pose);
  for (const piece of [...arm.children]) {
    const name = ((piece as T.Mesh).material as T.Material)?.name;
    if (name === 'Glove' || name === 'GlovePad') piece.removeFromParent();
  }
  hand.position.copy(padCenter);
  if (pose === 'support') {
    hand.position.add(v(-.022,.04,0));
    hand.rotation.set(Math.PI/2, -Math.PI/2, 0);
    hand.scale.y = -1;
  } else {
    hand.scale.x = left ? -1 : 1;
    hand.position.add(v(left ? .038 : -.043, .004, .016));
  }
  arm.add(hand);
  hand.updateMatrix();
  const wrist = v(.025,0,.061).applyMatrix4(hand.matrix);
  const bridge = new Glove();
  const end = cuff.clone().addScaledVector(sleeveAxis, -.035);
  const row = (t: number, radius: number, tint: number): Section =>
    [wrist.clone().lerp(end,t).multiplyScalar(1000),radius,radius*.92,tint];
  bridge.sweep([row(-.24,26,leather), row(0,31,rubber), row(.24,34,leather),
    row(.33,33,inset), row(.42,35,rubber), row(.52,35,leather),
    row(.6,34,inset), row(.68,36,rubber), row(1,38,rubber)], v(1,0,0), .9, 16);
  arm.add(new T.Mesh(bridge.finish(),material));
}
