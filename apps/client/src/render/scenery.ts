import * as T from 'three';
import { desertScenery, forestScenery, alpineScenery, lagoonScenery, orbitScenery } from './worlds';
import { BF, MapDef } from '@vr/shared';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Non-colliding scenery. The city is outside the clip walls. Signs sit flush on existing surfaces. */
export function scenery(map: MapDef) {
  if (map.decor?.cacti) return desertScenery(map.royale?.half ?? 196, map.decor.cacti);
  if (map.decor?.trees) return forestScenery(map.royale?.half ?? 196, map.decor.trees);
  if (map.id === 'caldera') return alpineScenery();
  if (map.id === 'riptide') return lagoonScenery();
  if (map.id === 'orbit') return orbitScenery();
  const group = new T.Group();
  group.name = 'scenery';
  const warm = map.id === 'urban' || map.id === 'crucible';
  const compact = map.id === 'crucible';
  const stadium = compact || map.id === 'arena';
  const buildings: T.BufferGeometry[] = [];
  const trim: T.BufferGeometry[] = [];
  const light: T.BufferGeometry[] = [];
  let seed = 375;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function block(out: T.BufferGeometry[], x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
    const box = new T.BoxGeometry(w, h, d).translate(x, y, z);
    const rgb = new T.Color(color);
    const col = new T.BufferAttribute(new Float32Array(24 * 3), 3);
    const uv = box.getAttribute('uv');
    for (let i = 0; i < 24; i++) {
      const k = out === buildings ? (i < 8 ? .67 : 1) : 1;
      col.setXYZ(i, rgb.r * k, rgb.g * k, rgb.b * k);
      uv.setXY(i, uv.getX(i) * (i < 8 ? d : w) / 20, uv.getY(i) * h / 44);
    }
    box.setAttribute('color', col);
    out.push(box);
  }
  const windows = document.createElement('canvas');
  windows.width = 128; windows.height = 256;
  const ctx = windows.getContext('2d')!;
  ctx.fillStyle = '#686782'; ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 12; x++) {
    ctx.fillStyle = rand() < .14 ? (warm ? '#ffca95' : '#cceeff') : rand() < .5 ? '#898eab' : '#424961';
    ctx.fillRect(x * 11, y * 8, 9, 4);
  }
  const windowTex = new T.CanvasTexture(windows);
  windowTex.colorSpace = T.SRGBColorSpace;
  windowTex.wrapS = windowTex.wrapT = T.RepeatWrapping;
  // Keep the skyline grounded even when a jump or preview camera clears the perimeter.
  block(trim, 0, -1.6, 0, 420, 1, 420, '#243146');
  for (let i = 0; i < 82; i++) {
    const angle = i * 2.4, r = (compact ? 64 : stadium ? 89 : 123) + rand() * 55;
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    const w = 6 + rand() * 12, h = 15 + rand() ** 2 * (compact ? 55 : 87);
    const color = warm ? '#e5c4db' : '#b5dbff';
    block(buildings, x, h / 2 - 1, z, w, h + 2, w * .85, color);
    block(buildings, x, h + 1.5, z, w * .7, 3, w * .55, color);
    if (i % 3) {
      block(trim, x, h + 7, z, .48, 10, .48, '#323857');
      block(light, x, h + 12, z, .6, .7, .6, '#ff5426');
      block(light, x, h - 1, z, w + .15, .25, w * .85 + .15, warm ? '#ffab53' : '#76cdff');
    }
  }

  // One atlas for the wall lettering, lane identifiers, launch chevrons and training boards.
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  const labels = [map.name.toUpperCase(), '01   //   WEST', '02   //   EAST', 'WALL RUN', 'SLIDE', 'VAULT', '10 M', '20 M', '35 M', '60 M', '90 M', 'VECTOR RUSH'];
  labels.forEach((text, i) => {
    const x = i % 2 * 512, y = Math.floor(i / 2) * 128;
    c.fillStyle = i === 2 ? '#1863b0' : '#fa501b'; c.fillRect(x, y, 512, 128);
    c.fillStyle = '#111932'; c.fillRect(x + 12, y + 4, 496, 120);
    c.fillStyle = '#f6eee4'; c.font = 'italic 800 78px "Barlow Condensed", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x + 260, y + 60, 430);
  });
  const panels: T.BufferGeometry[] = [];
  function sign(i: number, x: number, y: number, z: number, yaw: number, w: number, h: number) {
    const g = new T.PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z);
    const uv = g.getAttribute('uv');
    for (let k = 0; k < 4; k++) uv.setXY(k, (i % 2 + .004 + uv.getX(k) * .992) / 2, 1 - (Math.floor(i / 2) + .01 + (1 - uv.getY(k)) * .98) / 8);
    panels.push(g);
  }
  if (stadium) {
    const X = compact ? 30 : 50, Z = compact ? 17 : 40;
    for (const s of [-1, 1]) {
      sign(s < 0 ? 1 : 2, s * (X - .04), compact ? 7 : 8, 0, -s * Math.PI / 2, 10, 2.4);
      sign(0, 0, compact ? 7 : 8, s * (Z - .04), s < 0 ? 0 : Math.PI, 14, 3.2);
      for (let x = -X + 3; x < X; x += 6) {
        if (Math.abs(x) > 7.5) {
          block(trim, x, 6, s * (Z + .18), .48, 12, .44, '#1c2438');
          block(light, x, 5, s * (Z - .06), .14, 7, .04, x < 0 ? '#ff5619' : '#31bfff');
        }
        block(trim, x, 12.6, s * (Z + .6), 4.8, 1.3, 1.1, '#243146');
        block(light, x, 12.5, s * (Z + .01), 4.2, .23, .1, '#ffdfb6');
      }
      for (const side of [-1, 1]) {
        const x = side * (compact ? 9 : 24), z = s * (compact ? 6.5 : 24);
        if (compact) sign(3, x, 3, z - s * .32, s > 0 ? Math.PI : 0, 5, 1.18);
        for (let k = 0; k < 3; k++) {
          block(trim, x + side * k * .62, .018, z - s * 2, .39, .025, 1.9, side < 0 ? '#ff5b21' : '#1986ba');
        }
      }
    }
  } else if (map.court) {
    const [X, Z] = map.court;
    for (const s of [-1, 1]) {
      sign(0, 0, 5, s * (Z - .04), s < 0 ? 0 : Math.PI, 7, 1.65);
      sign(s < 0 ? 1 : 2, s * (X - .04), 5.55, 0, -s * Math.PI / 2, 6, 1.4);
    }
  } else if (map.id === 'range') {
    for (const [i, d] of [10, 20, 35, 60, 90].entries()) sign(i + 6, -44, 1.25, -1.28 - d, 0, 1.18, .59);
    sign(4, 20, 1.5, -8.97, 0, 2, .4);
    sign(5, 20, .55, -25.58, 0, 3, .75);
    for (const x of [34, 46]) sign(3, x + (x === 34 ? .52 : -.52), 4, -40, x === 34 ? Math.PI / 2 : -Math.PI / 2, 9, 2);
    sign(0, -20, 10, -108.95, 0, 30, 6);
    for (let x = -45; x <= 0; x += 5) block(trim, x, .006, -50, .08, .008, 96, '#ff7829');
  } else if (map.id === 'urban') {
    sign(0, 47, 11.18, 12.16, 0, 5.2, 1.36);
    sign(11, 49.71, 16.2, -38, -Math.PI / 2, 16, 3.1);
  }
  for (const b of map.brushes) if ((b.flags ?? 0) & BF.JUMPPAD) {
    const [x, y, z] = b.p;
    for (const s of [-1, 1]) {
      block(light, x + s * .98, y + .27, z, .13, .042, 2.25, '#ff5e1b');
      for (const dz of [-.32, .08, .48]) {
        block(trim, 0, 0, 0, .72, .03, .16, '#101931');
        trim[trim.length - 1].rotateY(-s * .45).translate(x + s * .29, y + .285, z + dz);
      }
    }
  }
  const leaves: T.BufferGeometry[] = [];
  for (const b of map.brushes) {
    if (b.mat !== 'foliage' || !((b.flags ?? 0) & BF.DECOR)) continue;
    const [x, y, z] = b.p;
    for (let i = 0; i < 10; i++) {
      const t = i * 2.4, r = b.s[0] * (i / 32), size = b.s[0] * (.21 + rand() * .16);
      const clump = new T.IcosahedronGeometry(size, 0).rotateY(t).scale(1, .83, 1)
        .translate(x + Math.cos(t) * r, y + b.s[1] * (.3 + rand() * .48), z + Math.sin(t) * r);
      const color = new T.Color().setHSL(.04 + rand() * .055, .7, .27 + rand() * .26);
      const rgb = new T.BufferAttribute(new Float32Array(clump.getAttribute('position').count * 3), 3);
      for (let v = 0; v < rgb.count; v++) rgb.setXYZ(v, color.r, color.g, color.b);
      clump.setAttribute('color', rgb);
      leaves.push(clump);
    }
  }
  if (leaves.length) group.add(new T.Mesh(mergeGeometries(leaves), new T.MeshLambertMaterial({ vertexColors: true })));
  group.add(new T.Mesh(mergeGeometries(buildings), new T.MeshBasicMaterial({ map: windowTex, vertexColors: true })));
  group.add(new T.Mesh(mergeGeometries(trim), new T.MeshLambertMaterial({ vertexColors: true })));
  group.add(new T.Mesh(mergeGeometries(light), new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  if (panels.length) {
    const atlas = new T.CanvasTexture(canvas);
    atlas.colorSpace = T.SRGBColorSpace;
    atlas.anisotropy = 4;
    group.add(new T.Mesh(mergeGeometries(panels), new T.MeshBasicMaterial({ map: atlas, toneMapped: false })));
  }
  return group;
}

/** Highlight the actual checkpoint volume, including its whole footprint. */
export function checkpointMarker() {
  const edges = new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1).translate(0, .5, 0));
  const box = new T.LineSegments(edges, new T.LineBasicMaterial({ color: '#fffacb', toneMapped: false }));
  const tint = new T.Mesh(new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), new T.MeshBasicMaterial({
    transparent: true, opacity: .12, depthWrite: false, side: T.DoubleSide, toneMapped: false
  }));
  box.add(tint);
  return { box, tint };
}
