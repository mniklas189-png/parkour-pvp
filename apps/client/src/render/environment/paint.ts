import * as T from 'three';
import { randomStream } from './direction';

// A small library of *tileable* painted plates, in a WebGL2 texture array.
// Each has its own mip chain. There is no cross-tile bleed, even at grazing
// angles, and changing the tile or tint does not break a batch.
export const TILES = [
  'plain',
  'concrete',
  'panel',
  'grid',
  'metal',
  'grate',
  'corrugated',
  'stripes',
  'brick',
  'tile',
  'asphalt',
  'roof',
  'window',
  'glass',
  'crate',
  'timber',
  'sand',
  'rock',
  'ice',
  'snow',
  'grass',
  'water',
  'stucco',
  'cladding',
] as const;
export type Tile = (typeof TILES)[number];
export const layer = (tile: Tile) => TILES.indexOf(tile);

type Pen = CanvasRenderingContext2D;
function drawTile(c: Pen, tile: Tile) {
  const rand = randomStream(951 + layer(tile) * 965);
  function rect(x: number, y: number, w: number, h: number, colour: string) {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  }
  function line(x: number, y: number, X: number, Y: number, width: number, colour: string) {
    c.lineWidth = width;
    c.strokeStyle = colour;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
  }
  function rivet(x: number, y: number, r = 2.2) {
    rect(x - r, y - r + 1, r * 2, r * 2, '#fff9');
    rect(x - r, y - r, r * 2, r * 2, '#303346b5');
    rect(x - r * 0.7, y - r * 0.8, r * 1.35, r, '#c7c9c4');
  }
  function dabs(count: number, length: number, thick: number, contrast: number, tilt = 0) {
    for (let i = 0; i < count; i++) {
      const px = rand() * 256,
        py = rand() * 256,
        w = length * (0.1 + rand() * 0.9),
        h = thick * (rand() * 0.8 + 0.2);
      const dx = w * (tilt + (rand() - 0.5) * 0.24);
      c.fillStyle = rand() < 0.66 ? '#172951' : '#ffedb3';
      c.globalAlpha = rand() * contrast;
      const paint = (x: number, y: number) => {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + w * 0.6, y + dx * 0.6 - h * 0.3);
        c.lineTo(x + w, y + dx);
        c.lineTo(x + w * 0.67, y + dx * 0.67 + h * 0.6);
        c.lineTo(x + w * 0.12, y + h);
        c.closePath();
        c.fill();
      };
      paint(px, py);
      if (px + w > 256) paint(px - 256, py);
      if (py + dx + h > 256 || py + dx - h < 0) {
        const yy = py + (py < 128 ? 256 : -256);
        paint(px, yy);
        if (px + w > 256) paint(px - 256, yy);
      }
    }
    c.globalAlpha = 1;
  }
  // Coordinates use a fixed 256-unit grid, independent of quality.
  rect(0, 0, 256, 256, '#efeee9');
  switch (tile) {
    case 'plain':
      rect(0, 0, 256, 256, '#ffffff');
      return;
    case 'stucco':
    case 'concrete':
      dabs(210, 49, 21, 0.037, 0.05);
      dabs(950, 8, 2, 0.095);
      if (tile === 'concrete') {
        rect(0, 0, 256, 1, '#66749b46');
        rect(0, 1, 256, 1, '#fff8');
        rect(0, 0, 1, 256, '#586b7932');
        for (const x of [18, 238]) for (const y of [14, 128, 242]) rivet(x, y, 1.35);
      }
      break;
    case 'grid':
    case 'panel': {
      const floor = tile === 'grid',
        size = floor ? 128 : 256;
      for (let y = 0; y < 256; y += 128)
        for (let x = 0; x < 256; x += size) {
          const tint = 220 + Math.round(rand() * 24);
          rect(x, y, size, 128, `rgb(${tint},${tint + 3},${tint + 6})`);
          rect(x, y, size, 2, '#627185');
          rect(x, y, 2, 128, '#66768b');
          rect(x + 2, y + 2, size - 2, 1.45, '#fff');
          rect(x + 2, y + 2, 1.5, 126, '#fff');
          rect(x + 2, y + 125, size - 2, 3, '#6a7d9940');
          if (floor) {
            line(x + 10, y + 2, x + 10, y + 8, 1, '#83949f');
            rect(x + 2, y + 8, 8, 1, '#83949f');
            rect(x + size - 9, y + 121, 4, 2, '#748597');
          } else {
            rect(x + 1, y + 113, size, 12, '#8e9ca222');
            for (const px of [8, 248]) for (const py of [y + 8, y + 119]) rivet(px, py, 1.3);
            if (y === 0) {
              line(165, 1, 175, 10, 1.3, '#91a1ab');
              rect(175, 9, 65, 1.5, '#91a1ab');
              for (let i = 0; i < 5; i++) line(225 + i * 4, 4, 223 + i * 4, 7, 2, '#687993');
              rect(15, 116, 22, 3, '#9babb7');
              rect(38, 116, 4, 3, '#667689');
            }
          }
        }
      dabs(180, 45, 2, 0.032, -0.6);
      break;
    }
    case 'metal':
    case 'roof':
      dabs(300, 85, 2, 0.06);
      for (const x of [0, 128]) {
        rect(x, 0, 3, 256, '#687984');
        rect(x + 3, 0, 2, 256, '#fff');
        for (const y of [7, 121, 135, 249]) {
          rivet(x + 7, y, 1.35);
          rivet(x + 121, y, 1.35);
        }
        if (tile === 'roof') for (let i = 0; i < 4; i++) rect(x + 13 + i * 29, 0, 2, 256, '#818ea14a');
      }
      rect(0, 126, 256, 2, '#6f808f');
      rect(0, 128, 256, 1, '#fff');
      break;
    case 'grate':
      for (let x = 0; x < 256; x += 16)
        for (let y = -8; y < 256; y += 16) {
          const t = y + (x % 32 === 0 ? 0 : 8);
          rect(x, t, 13, 13, '#fff');
          rect(x + 1, t, 12, 12, '#39495b');
          rect(x + 3, t + 2, 10, 10, '#677084');
          rect(x + 1, t + 12, 12, 1, '#1b3146');
        }
      break;
    case 'corrugated':
    case 'cladding':
      for (let x = 0; x < 256; x += 32) {
        rect(x, 0, 3, 256, '#c7ccd1');
        rect(x + 3, 0, 3, 256, '#8d98a9');
        rect(x + 6, 0, 11, 256, '#b8c2c8');
        rect(x + 17, 0, 3, 256, '#fff');
      }
      if (tile === 'cladding') {
        rect(0, 0, 256, 4, '#596776');
        rect(0, 4, 256, 2, '#fff');
        for (let x = 25; x < 256; x += 32) rivet(x, 9, 1.5);
      }
      dabs(190, 15, 2, 0.09);
      break;
    case 'stripes':
      for (let x = -256; x < 300; x += 96) line(x, -32, x + 288, 288, 32, '#222d43');
      break;
    case 'brick':
    case 'tile': {
      const stone = tile === 'tile',
        h = stone ? 64 : 32,
        w = 64;
      rect(0, 0, 256, 256, stone ? '#aab0ae' : '#b8aea6');
      for (let y = 0; y < 256; y += h)
        for (let x = 0; x < 256; x += w) {
          const pos = x + ((y / h) % 2 ? w * 0.5 : 0);
          const k = 207 + Math.floor(rand() * 45);
          const t = `rgb(${k},${k + 1},${k + (rand() > 0.5 ? 4 : -6)})`;
          for (const dx of pos + w > 256 ? [pos, pos - 256] : [pos]) {
            rect(dx + 1, y + 1, w - 1.6, h - 1.6, t);
            rect(dx + 2, y + 1, w - 3, 1.2, '#ffffffa0');
            rect(dx + 1, y + h - 2, w - 1, 1.3, '#31436150');
            if (rand() > 0.74) rect(dx + 1, y + 1, rand() * 7, 2.4, '#58607644');
          }
        }
      dabs(540, 11, 3, 0.066);
      break;
    }
    case 'asphalt':
      dabs(80, 63, 38, 0.037);
      dabs(1900, 5, 3, 0.17);
      break;
    case 'window':
    case 'glass': {
      // Four unequal interior bays in two rows. Random UV offsets on each
      // storey keep a vertical stack from repeating a column of lit windows.
      rect(0, 0, 256, 256, '#1f2c46');
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 4; i++) {
          const x = i * 64,
            y = j * 128;
          const g = c.createLinearGradient(0, y, 0, y + 128);
          g.addColorStop(0, '#23395a');
          g.addColorStop(0.58, rand() < 0.5 ? '#598197' : '#477793');
          g.addColorStop(1, '#254a69');
          c.fillStyle = g;
          c.fillRect(x + 2, y + 6, 59, 114);
          rect(x + 2, y + 6, 58, 11, '#17243f85');
          if (rand() < 0.7) {
            const ht = rand() * 37 + 12;
            rect(x + 2, y + 15, 59, ht, '#292d4e4f');
            for (let l = 0; l < ht; l += 7) rect(x + 2, y + 15 + l, 59, 2, '#fff7dd3c');
          }
          rect(x + 2, y + 91, 59, 3, '#1d334fc2');
          rect(x + 10, y + 17, 36, 3, '#fff2d88c');
          rect(x + 2, y + 119, 59, 2, '#c7d7de9e');
          rect(x + 2, y + 5, 1.5, 117, '#f6eee858');
          if (rand() < 0.7) {
            c.save();
            c.beginPath();
            c.rect(x + 2, y + 17, 59, 100);
            c.clip();
            line(x + 11, y + 127, x + 63, y + 11, 15, '#bce3ee24');
            line(x + 27, y + 127, x + 79, y + 11, 4, '#daeff623');
            c.restore();
          }
        }
      break;
    }
    case 'crate':
    case 'timber': {
      for (let y = 0; y < 256; y += 32) {
        const shade = rand() * 23;
        rect(0, y, 256, 32, `rgb(${241 - shade},${229 - shade},${208 - shade})`);
        rect(0, y, 256, 2, '#4c4652');
        rect(0, y + 2, 256, 2, '#fff1c8');
        if (tile === 'timber') {
          const end = 20 + Math.floor(rand() * 212);
          rect(end, y, 1.6, 32, '#6a5861');
          for (const x of [end - 6, end + 6]) for (const yy of [8, 24]) rivet(x, y + yy, 1.15);
        }
      }
      dabs(680, 64, 3, 0.105);
      if (tile === 'crate') {
        for (const dir of [-1, 1]) {
          line(10, 128 - 115 * dir, 246, 128 + 115 * dir, 32, '#604842');
          line(10, 128 - 115 * dir, 246, 128 + 115 * dir, 24, '#fee8c1');
        }
        for (let i = 0; i < 4; i++) {
          rect(0, 0, 256, 27, '#695a5b');
          rect(0, 0, 256, 21, '#e6d6c3');
          rect(0, 1, 256, 3, '#fff');
          for (const x of [12, 41, 212]) rivet(x, 11, 3);
          c.translate(256, 0);
          c.rotate(Math.PI / 2);
        }
      }
      break;
    }
    case 'rock':
    case 'ice':
      for (let i = 0; i < 14; i++) {
        const y = rand() * 256;
        const offset = rand() * 17;
        c.fillStyle = rand() < 0.53 ? '#25304b20' : '#ffedc872';
        c.beginPath();
        c.moveTo(0, y);
        for (let x = 32; x < 256; x += 32) c.lineTo(x, y + Math.sin((x * Math.PI) / 128) * offset + (rand() - 0.5) * 5);
        c.lineTo(256, y);
        c.lineTo(256, y + 3);
        c.lineTo(0, y + 3);
        c.fill();
      }
      dabs(120, 74, 18, 0.1, tile === 'ice' ? -1.5 : -0.08);
      dabs(250, 14, 4, 0.09);
      break;
    case 'sand':
    case 'snow':
    case 'water': {
      const water = tile === 'water';
      dabs(85, 62, 15, water ? 0.19 : 0.038, 0.02);
      for (let i = 0; i < 90; i++) {
        const x = rand() * 256,
          y = rand() * 256;
        for (let j = 0; j < 1 + rand() * 2; j++) {
          const w = 4 + rand() * 36;
          line(x, y + j * 4, x + w, y + j * 4 + w * 0.14, 1 + rand() * 1.7, water ? '#ffffffc0' : '#624a6321');
        }
      }
      dabs(210, 5, 2, 0.09);
      break;
    }
    case 'grass':
      dabs(105, 41, 25, 0.085);
      for (let i = 0; i < 380; i++) {
        const x = rand() * 256,
          y = rand() * 256;
        for (let j = 0; j < 3; j++)
          line(x, y, x + j * 4 - 3, y - 3 - rand() * 6, 1 + rand() * 2, j % 2 ? '#30385133' : '#fff9b781');
      }
      break;
  }
}

const cache = new Map<number, Uint8Array>();
export function surfaceArray(low: boolean, anisotropy: number) {
  const n = low ? 128 : 256;
  let data = cache.get(n);
  if (!data) {
    data = new Uint8Array(n * n * 4 * TILES.length);
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    c.canvas.width = c.canvas.height = n;
    c.scale(n / 256, n / 256);
    for (const [i, tile] of TILES.entries()) {
      c.save();
      drawTile(c, tile);
      c.restore();
      data.set(c.getImageData(0, 0, n, n).data, n * n * 4 * i);
    }
    cache.set(n, data);
  }
  const tex = new T.DataArrayTexture(data, n, n, TILES.length);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.anisotropy = Math.min(anisotropy, 4);
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
