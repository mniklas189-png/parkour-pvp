import * as T from 'three';
import { BF, BrushDef, MapDef, PINES, brushVerts } from '@vr/shared';
import { randomStream, TAU } from './direction';

type Pen = CanvasRenderingContext2D;
type Point = [number, number];

function canvas(size: number) {
  const c = document.createElement('canvas').getContext('2d')!;
  c.canvas.width = c.canvas.height = size;
  return c;
}

function ellipse(c: Pen, x: number, z: number, r: number, d: number, angle = 0) {
  c.beginPath();
  c.ellipse(x, z, r, d, angle, 0, TAU);
  c.fill();
}

/** Ground tint is painted in metres, once per level. Trails connect the
 * named districts on the minimap, with branches to the starting supplies. */
function terrain(c: Pen, map: MapDef, half: number) {
  const rand = randomStream(871 + map.name.length);
  const sand = !!map.decor?.cacti,
    snow = map.id === 'caldera',
    rail = map.id === 'junction';
  const base = map.theme.palette?.[sand ? 'sand' : snow ? 'snow' : 'yard'] ?? '#ddefff';
  c.fillStyle = base;
  c.fillRect(-half, -half, 2 * half, 2 * half);
  const colours = sand
    ? ['#ffda93', '#ffc983', '#da7754', '#fac096', '#ae4d35']
    : snow
      ? ['#ffffff', '#95badd', '#748fc3', '#fef6e6', '#9abbe1']
      : rail
        ? ['#4c6437', '#f8c857', '#789346', '#b88436', '#356f61']
        : ['#2b6955', '#7fbd56', '#aec254', '#429956', '#286754'];
  // Overlapping patches with a long axis along the valley, then crisp
  // triangular flecks. Repetition only lives in the close-up material.
  for (let i = 0; i < half * 6; i++) {
    const x = (rand() * 2 - 1) * half,
      z = (rand() * 2 - 1) * half,
      r = 4 + rand() * 30;
    c.fillStyle = colours[i % 5];
    c.globalAlpha = 0.07 + rand() * (sand || snow ? 0.12 : 0.187);
    c.beginPath();
    for (let k = 0; k < 11; k++) {
      const t = (k * TAU) / 11,
        j = r * (0.5 + rand() * 0.65);
      c.lineTo(x + Math.cos(t) * j, z + Math.sin(t + 0.26) * j * 0.62);
    }
    c.closePath();
    c.fill();
  }
  c.globalAlpha = 1;
  const { landmarks, chests } = map.royale!;
  const trails = new Path2D(),
    links = new Set<number>();
  // Each settlement connects to its three closest neighbours.
  // Limit path count at big hubs. No paths across the river except bridges.
  function path(a: Point, b: Point) {
    const [x, z] = a,
      [X, Z] = b;
    if (map.id === 'timberfall' && Math.min(x, X) < 92 && Math.max(x, X) > 41 && Math.min(Math.abs(z), Math.abs(Z)) < 97)
      return;
    const dx = X - x,
      dz = Z - z,
      bend = (rand() - 0.5) * 0.39;
    trails.moveTo(x, z);
    trails.bezierCurveTo(
      x + 0.34 * dx + dz * bend,
      z + 0.34 * dz - dx * bend,
      X - 0.42 * dx + dz * bend,
      Z - 0.42 * dz - dx * bend,
      X,
      Z
    );
  }
  landmarks.forEach(([, x, z], i) => {
    const near = landmarks
      .map(([, X, Z], j) => ({ j, X, Z, dist: (X - x) ** 2 + (Z - z) ** 2 }))
      .filter(p => p.j !== i)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3);
    for (const { j, X, Z } of near) {
      const id = Math.min(i, j) * 100 + Math.max(i, j);
      if (links.has(id)) continue;
      links.add(id);
      path([x, z], [X, Z]);
    }
    c.fillStyle = sand ? '#c06a433f' : snow ? '#8aacc947' : '#b7845351';
    ellipse(c, x, z, 19 + rand() * 16, 15 + rand() * 11, rand() * TAU);
  });
  const pathCol = sand ? '#b56842' : snow ? '#86a6cf' : '#cf9b61';
  function stroke(col: string, w: number, opacity: number, route: Path2D) {
    c.globalAlpha = opacity;
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke(route);
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  stroke(pathCol, 8, 0.13, trails);
  stroke(pathCol, 5.3, 0.24, trails);
  stroke(sand ? '#ffd18b' : snow ? '#dce8f6' : '#edbc7e', 3.3, 0.61, trails);
  stroke(base, 1.3, 0.21, trails);
  c.globalAlpha = 1;
  const trees = map.decor?.trees ?? map.decor?.cacti ?? PINES;
  for (const [x, z, h] of trees) {
    c.fillStyle = sand ? '#c974444f' : snow ? '#87a5d052' : '#225a4978';
    ellipse(c, x, z, h * 0.42, h * 0.32, x);
    c.fillStyle = sand ? '#be5d4150' : snow ? '#a1bccd50' : '#264e4969';
    ellipse(c, x, z, h * 0.25, h * 0.28);
  }
  for (const b of map.brushes) {
    const [x, y, z] = b.p,
      [w, h, d] = b.s;
    if (y > 0.2 || h < 1 || (b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR)) continue;
    const rock = b.mat === 'reef';
    c.fillStyle = sand ? '#b85c3446' : snow ? '#86aedf48' : rock ? '#3e624d61' : '#b38c636c';
    ellipse(c, x, z, w * 0.73 + 1.6, d * 0.75 + 1.6, (-(b.yaw ?? 0) * Math.PI) / 180);
  }
  for (const [i, p] of map.spawns.entries()) {
    const { x, z } = chests[i];
    const approach = new Path2D();
    approach.moveTo(p.p[0], p.p[2]);
    approach.lineTo(x, z);
    stroke(pathCol, 3.8, 0.22, approach);
    stroke(snow ? '#ffffff' : '#ffce87', 2.45, 0.32, approach);
  }
  for (let i = 0; i < half * 21; i++) {
    const x = (rand() * 2 - 1) * half,
      z = (rand() * 2 - 1) * half,
      len = 0.7 + rand() * 3;
    c.fillStyle = colours[i % 5];
    c.globalAlpha = rand() * 0.3;
    c.beginPath();
    c.moveTo(x, z);
    c.lineTo(x + len, z + 0.13);
    c.lineTo(x + len * 0.5, z + rand());
    c.fill();
  }
  c.globalAlpha = 1;
}

// Project the convex silhouette along the sun onto the field. The alpha
// channel stores one union of all occluders, so intersecting shadows do not
// multiply each other. The nearby live shadow map takes over at full detail.
export function cast(c: Pen, b: BrushDef, dx: number, dz: number) {
  const pts = brushVerts(b)
    .map(p => [p.x + p.y * dx, p.z + p.y * dz] as Point)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hull: Point[] = [];
  for (const seq of [pts, pts.slice().reverse()]) {
    const start = hull.length;
    for (const p of seq) {
      while (hull.length > start + 1) {
        const [ax, az] = hull[hull.length - 2],
          [bx, bz] = hull[hull.length - 1];
        if ((bx - ax) * (p[1] - az) - (bz - az) * (p[0] - ax) > 0) break;
        hull.pop();
      }
      hull.push(p);
    }
    hull.pop();
  }
  c.beginPath();
  for (const [x, z] of hull) c.lineTo(x, z);
  c.closePath();
  c.fill();
}

export function paintGround(map: MapDef, low: boolean) {
  const half =
    map.royale?.half ??
    (map.id === 'range' ? 112 : map.id === 'urban' || map.id === 'industrial' ? 80 : map.id === 'arena' ? 56 : 44);
  const n = low ? (map.royale ? 1024 : 512) : map.royale ? 2048 : 1024;
  const c = canvas(n),
    ao = canvas(n),
    shade = canvas(n);
  const rate = n / (2 * half);
  for (const pen of [c, ao, shade]) {
    pen.translate(n / 2, n / 2);
    pen.scale(rate, rate);
  }
  if (map.royale) terrain(c, map, half);
  else {
    c.fillStyle = '#fff';
    c.fillRect(-half, -half, half * 2, half * 2);
  }
  const [sx, sy, sz] = map.theme.sunDir,
    dx = -sx / sy,
    dz = -sz / sy;
  shade.fillStyle = '#000';
  ao.fillStyle = '#101635';
  for (const b of map.brushes) {
    const [x, y, z] = b.p,
      [w, h, d] = b.s,
      f = b.flags ?? 0;
    if (f & (BF.PLAYER_CLIP | BF.DECOR) || y + h <= 0.18 || b.mat === 'glass') continue;
    cast(shade, b, dx, dz);
    if (y > 0.22 || b.shape === 'ramp') continue;
    ao.save();
    ao.translate(x, z);
    ao.rotate((-(b.yaw ?? 0) * Math.PI) / 180);
    ao.fillRect(-w * 0.5 - 0.07, -d * 0.5 - 0.07, w + 0.14, d + 0.14);
    ao.restore();
  }
  for (const b of map.brushes) {
    if (b.mat !== 'foliage' || !((b.flags ?? 0) & BF.DECOR)) continue;
    const [x, y, z] = b.p;
    ellipse(shade, x + y * dx, z + y * dz, b.s[0] * 0.78, b.s[0] * 0.69);
  }
  if (map.royale) {
    for (const [x, z, h] of map.decor?.trees ?? (map.id === 'caldera' ? PINES : [])) {
      ellipse(shade, x + h * dx * 0.56, z + h * dz * 0.56, h * 0.37, h * 0.212, Math.atan2(dz, dx));
    }
    for (const p of map.royale.chests) if (p.y < 0.2) ellipse(ao, p.x, p.z, 0.7, 0.52);
  }
  c.resetTransform();
  for (const [blur, strength] of [
    [0.85, 0.38],
    [0.22, 0.58],
  ]) {
    c.globalAlpha = strength;
    c.filter = 'blur(' + Math.max(1, rate * blur) + 'px)';
    c.drawImage(ao.canvas, 0, 0);
  }
  c.filter = 'none';
  c.globalAlpha = 0.78;
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(shade.canvas, 0, 0);
  const tex = new T.CanvasTexture(c.canvas);
  tex.flipY = false;
  tex.anisotropy = low ? 1 : 4;
  return { tex, span: 2 * half };
}
