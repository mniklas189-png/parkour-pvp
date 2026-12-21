import { settings } from '../engine/settings';
import { artUrl } from '../render/thumbs';
import { h } from './dom';

export const WALLPAPER_DESCRIPTIONS: Record<string, string> = {
  afterglow: 'Rain sweeps across the rooftops as the city lights come on.',
  urban: 'Sparks rise over the construction site at sunset.',
  riptide: 'Gulls circle above the ships in the sea spray.',
  solstice: 'Golden leaves tumble through the courtyard.',
  sundial: 'Waves of sunlit sand drift across the ruins.',
  orbit: 'Meteors streak past the orbital raceway.',
};

const W = 1280, H = 720;
const wrap = (n: number, size: number) => ((n % size) + size) % size;

/** A single weather layer shared by the lobby and the catalog. No extra WebGL scene. */
export function wallpaper(id: string) {
  const photo = h('img', { src: artUrl('background', id), alt: '', draggable: false });
  const scene = h('div', { class: 'wallpaper', 'aria-hidden': 'true' }, photo);
  if (settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) return scene;

  scene.classList.add('moving');
  const canvas = h('canvas');
  const low = settings.quality === 'low';
  canvas.width = low ? W / 2 : W;
  canvas.height = low ? H / 2 : H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return scene;
  ctx.scale(canvas.width / W, canvas.height / H);
  scene.append(canvas);

  const rain = id === 'afterglow', space = id === 'orbit', leaves = id === 'solstice';
  const sea = id === 'riptide', sand = id === 'sundial';
  const count = rain ? 220 : leaves ? 36 : sea ? 65 : 110;
  // Vary apparent size and speed together so nearer particles cross the view faster.
  const particles = Array.from({ length: count }, () => ({
    x: Math.random() * W, y: Math.random() * H, phase: Math.random() * 6.28, depth: .25 + Math.random() ** 2,
  }));
  const color = rain ? '#b7e5ff' : space || sea ? '#e5faff' : sand ? '#ffe4a0' : leaves ? '#ffc155' : '#ffae55';
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  let last = -Infinity;
  function draw(c: CanvasRenderingContext2D, t: number) {
    c.clearRect(0, 0, W, H);
    for (const p of particles) {
      const d = p.depth, phase = p.phase + t * 1.9;
      const travel = t * d;
      c.globalAlpha = Math.min(1, (.45 + .22 * Math.sin(phase)) * d);
      if (rain) {
        const x = wrap(p.x - travel * 155, W + 22) - 11;
        const y = wrap(p.y + travel * 670, H + 60) - 30;
        c.globalAlpha = d * .38;
        c.lineWidth = .55 + d;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 5 * d, y - 22 * d); c.stroke();
      } else if (space) {
        // Keep twinkling stars above the raceway.
        c.fillRect(p.x, p.y * .47, 2 * d, 2 * d);
      } else if (leaves) {
        const x = wrap(p.x + travel * 85 + Math.sin(phase) * 32, W + 30) - 15;
        const y = wrap(p.y + travel * 58 + Math.cos(phase) * 12, H + 30) - 15;
        c.beginPath();
        c.ellipse(x, y, d * 8, d * (1 + 2 * Math.abs(Math.sin(phase))), phase * .8, 0, 2 * Math.PI);
        c.fill();
      } else {
        const x = wrap(p.x + travel * (sand ? 184 : 55) + Math.sin(phase) * 13, W + 30) - 15;
        const y = sand ? p.y + Math.sin(phase * .7) * 17 : wrap(p.y - travel * (sea ? 48 : 94), H);
        c.beginPath(); c.ellipse(x, y, d * (sand ? 6 : 2.4), d * 1.6, sand ? -.08 : -1, 0, 2 * Math.PI); c.fill();
      }
    }
    if (space) {
      const pass = Math.floor(t / 4);
      const age = (t % 4) / 1.3;
      if (age < 1) {
        const x = 430 + (pass * 457 + 470) % 810 - age * 390, y = 16 + 232 * age;
        const trail = c.createLinearGradient(x, y, x + 150, y - 89);
        trail.addColorStop(0, '#f2ffff'); trail.addColorStop(1, '#65ceff00');
        c.globalAlpha = Math.sin(age * Math.PI);
        c.strokeStyle = trail; c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 150, y - 89); c.stroke();
      }
    } else if (sea) {
      c.strokeStyle = '#183346'; c.globalAlpha = .8;
      for (let i = 0; i < 5; i++) {
        const x = wrap(300 + t * 47 + i * 36, W + 80) - 40;
        const y = 130 + Math.sin(t * .55 + i) * 14 + Math.abs(2 - i) * 15;
        const wing = Math.sin(t * 4 + i * 2) * 5 - 2;
        c.lineWidth = 1.7;
        c.beginPath(); c.moveTo(x - 10, y + wing); c.quadraticCurveTo(x - 4, y - 5, x, y);
        c.quadraticCurveTo(x + 4, y - 5, x + 10, y + wing); c.stroke();
      }
    }
  }
  const frame = (now: number) => {
    if (!scene.isConnected) return;
    if (now - last >= (low ? 48 : 32)) {
      last = now;
      draw(ctx, now / 1000);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return scene;
}
