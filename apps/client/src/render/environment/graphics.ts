import * as T from 'three';
import { AQUA, CORAL, INK, MILK, TAU } from './direction';
import { offset, Point } from './batch';

type Pen = CanvasRenderingContext2D;
export type Print =
  | 'title'
  | 'route'
  | 'number'
  | 'ascent'
  | 'sweep'
  | 'word'
  | 'emblem'
  | 'wall'
  | 'pallet'
  | 'dial'
  | 'poster'
  | 'boost'
  | 'lift'
  | 'sun'
  | 'freight'
  | 'vent'
  | 'stripe';
type UV = [number, number];

/** The game's slanted V and its two speed lines, traced from icon.svg. */
function mark(c: Pen, x: number, y: number, n: number, fill: string, streak: string) {
  c.save();
  c.translate(x, y);
  c.scale(n / 52, n / 52);
  c.fillStyle = fill;
  c.fill(new Path2D('M0 5H12L11 34L24 5H35L14 48H1Z'));
  c.fillStyle = streak;
  c.fill(new Path2D('M39 5H45L25 48H18ZM48 5H51L32 48H28Z'));
  c.restore();
}

function print(c: Pen, kind: Print, title: string, accent: string, w: number) {
  const alt = accent === AQUA ? '#1768ad' : '#c33226';
  function rect(x: number, y: number, a: number, b: number, col: string) {
    c.fillStyle = col;
    c.fillRect(x, y, a, b);
  }
  function text(str: string, x: number, y: number, size: number, width: number, colour: string, mono = false) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = colour;
    c.font = mono ? `500 ${size}px "JetBrains Mono", monospace` : `italic 800 ${size}px "Barlow Condensed", sans-serif`;
    c.fillText(str, x, y, width);
  }
  function poly(color: string, ...p: number[]) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath();
    c.fill();
  }
  function circle(x: number, y: number, r: number, col: string) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = col;
    c.fill();
  }
  function bars(x: number, y: number, h: number, n: number, gap: number, col: string) {
    for (let i = 0; i < n; i++) {
      const t = x + i * gap,
        s = h * 0.42;
      poly(col, t, y, t + gap * 0.65, y, t + gap * 0.65 - s, y + h, t - s, y + h);
    }
  }
  switch (kind) {
    case 'title':
      rect(0, 0, w, 128, INK);
      poly(alt, 0, 0, 135, 0, 77, 128, 0, 128);
      poly(accent, 0, 0, 110, 0, 52, 128, 0, 128);
      mark(c, 19, 30, 68, MILK, INK);
      bars(481, 0, 128, 4, 19, accent);
      text(title, 272, 61, 81, 314, MILK);
      break;
    case 'route':
      rect(0, 0, w, 128, INK);
      poly(accent, 0, 0, 130, 0, 75, 128, 0, 128);
      text(title.slice(0, 2), 54, 60, 78, 87, MILK);
      text(title.slice(2).trim(), 302, 60, 79, 340, MILK);
      rect(115, 110, 368, 3, accent);
      break;
    case 'number':
      text(title, 62, 54, 112, 112, accent);
      bars(23, 105, 14, 9, 11, accent);
      break;
    case 'word':
      text(title, 256, 61, 105, 480, accent);
      break;
    case 'emblem':
      mark(c, 5, 4, 119, accent, accent);
      break;
    case 'sweep':
      for (let i = 0; i < 4; i++) {
        const x = 89 + 79 * i;
        poly(accent, x, 11, x + 52, 11, x + 92, 64, x + 52, 117, x, 117, x + 40, 64);
      }
      break;
    case 'wall':
      for (let j = 0; j < 2; j++) {
        const x = 23 + j * 363;
        for (let i = 0; i < 3; i++) {
          const X = x + 26 * i,
            d = j === 0 ? 1 : -1;
          poly(accent, X, 26, X + 19, 26, X + 19 + 20 * d, 64, X + 19, 102, X, 102, X + 20 * d, 64);
        }
      }
      text(title, 256, 62, 76, 237, accent);
      break;
    case 'freight':
      mark(c, 13, 16, 96, MILK, MILK);
      text('RUSH', 232, 59, 105, 226, MILK);
      rect(378, 22, 3, 84, MILK);
      text('CARGO', 442, 42, 28, 95, MILK, true);
      bars(409, 66, 34, 8, 11, MILK);
      break;
    case 'poster': {
      // A travel print in three inks with a low horizon and cut-paper peaks.
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, alt);
      g.addColorStop(1, accent);
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
      circle(78, 57, 38, '#ffcc6d');
      for (let i = 0; i < 4; i++) rect(20, 54 + i * 8, 100, i + 1, accent);
      poly(INK, 0, 86, 26, 52, 51, 84, 82, 66, 128, 83, 128, 128, 0, 128);
      poly('#47618c', 0, 102, 26, 52, 19, 89, 82, 66, 68, 88);
      text(title, 64, 108, 27, 105, MILK);
      break;
    }
    case 'ascent':
      for (const y of [16, 54]) poly(accent, 12, y + 36, 64, y, 116, y + 36, 116, y + 58, 64, y + 22, 12, y + 58);
      break;
    case 'pallet':
    case 'lift':
    case 'boost': {
      const pad = kind !== 'pallet';
      if (pad) {
        rect(0, 0, 128, 128, '#0e2037');
        rect(3, 3, 122, 122, '#6b8794');
        rect(5, 5, 118, 118, '#182844');
        for (const y of [10, 100]) for (const x of [9, 114]) rect(x, y, 5, 18, CORAL);
        for (const x of [9, 114]) rect(x, 33, 5, 62, accent);
        if (kind === 'boost')
          for (const y of [14, 41, 68]) poly(accent, 26, y + 24, 64, y, 102, y + 24, 102, y + 42, 64, y + 18, 26, y + 42);
        else {
          for (const [r, col] of [
            [43, accent],
            [35, INK],
            [25, accent],
            [18, INK],
            [9, accent],
          ] as const) {
            poly(col, 64, 64 - r, 64 + r, 64, 64, 64 + r, 64 - r, 64);
          }
        }
      } else {
        for (let i = 0; i < 4; i++) {
          rect(7, 7, 30, 5, accent);
          rect(7, 7, 5, 26, accent);
          c.translate(128, 0);
          c.rotate(Math.PI / 2);
        }
        rect(40, 115, 48, 4, accent);
      }
      break;
    }
    case 'dial':
      circle(64, 64, 63, INK);
      circle(64, 64, 59, accent);
      circle(64, 64, 56, '#ffefd1');
      c.translate(64, 64);
      for (let i = 0; i < 12; i++) {
        rect(-2, -51, 4, i % 3 === 0 ? 11 : 6, INK);
        c.rotate(TAU / 12);
      }
      c.rotate(-1.06);
      rect(-3, -34, 6, 36, INK);
      c.rotate(2.07);
      rect(-2, -44, 4, 48, INK);
      circle(0, 0, 6, CORAL);
      break;
    case 'sun':
      c.translate(64, 64);
      for (let i = 0; i < 16; i++) {
        poly(accent, -4, -34, 0, i % 2 ? -49 : -63, 4, -34);
        c.rotate(TAU / 16);
      }
      circle(0, 0, 30, accent);
      circle(0, 0, 18, INK);
      circle(0, 0, 13, accent);
      break;
    case 'vent':
      rect(0, 0, w, 128, '#29405a');
      rect(7, 7, w - 14, 114, '#162a3d');
      for (let y = 14; y < 117; y += 12) {
        rect(14, y, w - 28, 6, '#506275');
        rect(14, y, w - 28, 1, '#a5bac1');
      }
      for (let x = 28; x < w - 20; x += 150) rect(x, 8, 6, 114, '#30455a');
      break;
    case 'stripe':
      bars(40, 28, 72, 17, 28, accent);
      break;
  }
}

/** Pack only the signs used here, with gutters for mipmapped lettering. */
export class Graphics {
  private cache = new Map<string, UV[]>();
  private pos: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  private cursor = 0;
  private ctx: Pen;
  constructor(private low: boolean) {
    this.ctx = document.createElement('canvas').getContext('2d')!;
    this.ctx.canvas.width = this.ctx.canvas.height = low ? 1024 : 2048;
    this.ctx.scale(low ? 0.5 : 1, low ? 0.5 : 1);
  }
  private tile(kind: Print, title: string, accent: string) {
    const key = kind + '|' + title + '|' + accent;
    let uv = this.cache.get(key);
    if (uv) return uv;
    const square = ['ascent', 'boost', 'lift', 'emblem', 'number', 'sun', 'pallet', 'poster', 'dial'].includes(kind);
    const span = square ? 1 : 4;
    if ((this.cursor % 14) + span > 14) this.cursor += 14 - (this.cursor % 14);
    const x = (this.cursor % 14) * 146 + 8,
      y = Math.floor(this.cursor / 14) * 146 + 8;
    this.cursor += span;
    if (y + 128 > 2048) throw new Error('Map signage atlas capacity exceeded');
    const w = span * 128;
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, 128);
    c.clip();
    print(c, kind, title, accent, w);
    c.restore();
    uv = [
      [x, y + 128],
      [x + w, y + 128],
      [x + w, y],
      [x, y],
    ].map(([u, v]) => [u / 2048, 1 - v / 2048] as UV);
    this.cache.set(key, uv);
    return uv;
  }
  private quad(kind: Print, label: string, accent: string, pts: Point[]) {
    const tex = this.tile(kind, label, accent),
      i = this.pos.length / 3;
    for (let k = 0; k < 4; k++) {
      this.pos.push(...pts[k]);
      this.uv.push(...tex[k]);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  wall(kind: Print, label: string, x: number, y: number, z: number, yaw: number, w: number, h: number, accent = CORAL) {
    const at = (u: number, v: number) => offset(x, y, z, yaw, (u * w) / 2, (v * h) / 2, 0);
    this.quad(kind, label, accent, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
  }
  floor(
    kind: Print,
    label: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    w: number,
    d: number,
    accent = MILK,
    rise = 0
  ) {
    const at = (u: number, v: number) => offset(x, y, z, yaw, (u * w) / 2, (v * rise) / 2, (-v * d) / 2);
    this.quad(kind, label, accent, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
  }
  add(group: T.Group) {
    if (!this.pos.length) return;
    // Only upload the rows that contain ink. Small levels often use
    // less than a quarter of the available atlas.
    const source = this.ctx.canvas;
    const height = 146 * Math.ceil(this.cursor / 14) * (this.low ? 0.5 : 1);
    const crop = document.createElement('canvas');
    crop.width = source.width;
    crop.height = height;
    crop.getContext('2d')!.drawImage(source, 0, 0);
    for (let i = 1; i < this.uv.length; i += 2) this.uv[i] = 1 - ((1 - this.uv[i]) * source.height) / height;
    source.width = source.height = 1;
    const map = new T.CanvasTexture(crop);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = this.low ? 1 : 4;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx);
    geo.computeVertexNormals(); // Also used by the Ultra normals pass.
    const mat = new T.MeshBasicMaterial({
      map,
      alphaTest: 0.41,
      alphaToCoverage: !this.low,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = 'Painted graphics';
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
}
