import * as T from 'three';
import { randomStream } from './direction';

/**
 * A cylindrical print of cumulus banks. It stores just coverage and value,
 * so the same silhouettes can reflect the scene's light, cloud and haze inks.
 * Wrap the paint at azimuth 0 and keep the zenith clear of pinching.
 */
export function cloudPrint(cover: number, low: boolean) {
  const c = document.createElement('canvas').getContext('2d')!;
  const W = 4096,
    H = 1024,
    resolution = low ? 0.5 : 1;
  c.canvas.width = W * resolution;
  c.canvas.height = H * resolution;
  c.scale(resolution, resolution);
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  const rand = randomStream(5019 + Math.floor(cover * 127));
  function stroke(x: number, y: number, w: number, h: number, ink: string) {
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(x - w / 2, y);
    c.quadraticCurveTo(x - w * 0.03, y - h * 0.97, x + w / 2, y);
    c.quadraticCurveTo(x - w * 0.06, y + h * 0.54, x - w / 2, y);
    c.fill();
  }
  function bank(x: number, y: number, w: number, h: number) {
    const shift = rand() * 0.32 - 0.16;
    const lobes = Array.from({ length: 11 }, (_, i) => {
      const u = (i - 5) / 11;
      const r = 0.083 + rand() * 0.1;
      const dy = Math.exp(-((u - shift) ** 2) * 15) * (0.72 + rand() * 0.36);
      return { x: u * w, r: r * w, h: (0.12 + dy) * h };
    });
    const under = rand() * 0.077;
    for (const delta of [-W, 0, W]) {
      if (x + delta + w < 0 || x + delta - w > W) continue;
      c.save();
      c.translate(x + delta, y);
      stroke(0, 0, w * 1.35, h * 0.22, '#bb681e');
      for (const [level, shade] of [
        [1, '#fffa64'],
        [0.93, '#ffca50'],
        [0.63, '#ff7825'],
        [under + 0.18, '#ff4a19'],
      ] as const) {
        c.fillStyle = shade;
        for (const l of lobes) {
          const k = 1 - level;
          c.beginPath();
          c.ellipse(
            l.x - k * l.r * 0.35,
            -l.h * level * 0.17,
            l.r * (1 - k * 0.38),
            l.h * level * 0.87,
            0,
            Math.PI,
            2 * Math.PI
          );
          c.lineTo(l.x + l.r * (1 - k * 0.38) - k * l.r * 0.35, 0);
          c.lineTo(l.x - l.r * (1 - k * 0.38) - k * l.r * 0.35, 0);
          c.closePath();
          c.fill();
        }
      }
      stroke(0, 0, w * 1.31, h * 0.15, '#ed5c1f');
      stroke(0.12 * w, -0.08 * h, w * 0.4, h * 0.026, '#ffab40');
      stroke(-0.22 * w, h * 0.03, w * 0.6, h * 0.022, '#e8822c');
      stroke(0.27 * w, h * 0.089, w * 0.55, h * 0.036, '#704118');
      c.restore();
    }
  }
  for (let i = 0; i < 80; i++) {
    const x = rand() * W,
      y = H * (0.39 + rand() * 0.53),
      len = 56 + rand() * 432;
    for (const dx of [-W, 0, W]) stroke(x + dx, y, len, rand() * 13 + 2, '#48351a');
  }
  // Small high wisps, larger banks, then streaks of distant cloud at the horizon.
  for (const [count, base, span, width, height] of [
    [8, 0.47, 0.21, 272, 46],
    [9, 0.65, 0.16, 525, 165],
    [17, 0.83, 0.09, 309, 67],
    [35, 0.93, 0.04, 229, 37],
  ]) {
    for (let i = 0; i < count; i++) {
      const t = (i + rand() * 0.8) / count,
        s = 0.64 + rand() * 0.54;
      bank(
        t * W,
        (base + rand() * span) * H,
        width * s * (cover + 0.37),
        height * s * (0.37 + rand() * 0.74) * (0.3 + cover * 1.45)
      );
    }
  }
  const tex = new T.CanvasTexture(c.canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.anisotropy = low ? 1 : 4;
  return tex;
}
