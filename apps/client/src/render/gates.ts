import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CheckpointDef } from '@vr/shared';

/** Transparent centre keeps the line to the following obstacle visible. */
function lightCurtain() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  for (const [x, y] of [[128, 0], [0, 128]]) {
    const fade = c.createLinearGradient(0, 0, x, y);
    for (const [t, alpha] of [[0, .8], [.012, .35], [.08, .08], [.3, .01], [.7, .01], [.92, .08], [.988, .35], [1, .8]]) {
      fade.addColorStop(t, 'rgba(255,255,255,' + alpha + ')');
    }
    c.fillStyle = fade;
    c.fillRect(0, 0, 128, 128);
  }
  c.fillStyle = 'rgba(255,255,255,.09)';
  for (let y = 0; y < 128; y+=6) c.fillRect(0, y, 128, 1);
  return new T.CanvasTexture(canvas);
}

/** Outline the entire scoring volume. All trim stays at the edges, even on very wide classic gates. */
export function checkpointMarker(preview = false) {
  const box = new T.Group();
  const frame = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({
    vertexColors: true, toneMapped: false, transparent: preview, opacity: preview ? .46 : 1, depthWrite: !preview,
  }));
  const curtain = new T.Mesh(new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), new T.MeshBasicMaterial({
    transparent: true, depthWrite: false, map: lightCurtain(), toneMapped: false, side: T.FrontSide,
  }));
  box.visible = false;
  box.add(frame, curtain);
  let current: CheckpointDef | undefined;
  function place(cp: CheckpointDef | undefined, finish: boolean, t: number) {
    box.visible = !!cp;
    curtain.material.opacity = preview ? .15 : .65 + Math.sin(t*4)*.12;
    if (!cp || current === cp) return;
    current = cp;
    box.position.set(...cp.p);
    box.scale.set(...cp.s);
    const [sx, h, sz] = cp.s;
    const w = Math.max(sx, sz), d = Math.min(sx, sz);
    const accent = finish ? '#41ffab' : preview ? '#62eaff' : '#ff7328';
    const white = finish ? '#e5fff3' : '#fff8d8', dark = '#151d37';
    curtain.material.color.set(accent);
    const parts: T.BufferGeometry[] = [];
    function part(x: number, y: number, z: number, width: number, height: number, depth: number, color: string) {
      const geom = new T.BoxGeometry(width,height,depth).translate(x,y,z);
      const attr = new T.BufferAttribute(new Float32Array(24*3), 3);
      const rgb = new T.Color(color);
      for (let i = 0; i < attr.count; i++) attr.setXYZ(i, rgb.r, rgb.g, rgb.b);
      geom.setAttribute('color',attr);
      parts.push(geom);
    }
    const a = Math.min(.13, h*.045);
    for (const side of [-1,1]) {
      const x = side*w/2, z = side*d/2;
      part(x, h, 0, a, a, d, accent);
      part(x, .054, 0, a, .045, d, accent);
      part(0, .054, z, w, .05, a*1.6, accent);
      part(0, h, z, w, a, a, accent);
      if (finish) {
        const tiles = Math.max(10, Math.min(42, Math.round(w/(a*1.6))));
        for (let j = 0; j < tiles; j++) for (let row = 0; row < 2; row++) {
          part((j+.5)*w/tiles-w/2, h+a*(1.4+row*1.6), z, w/tiles, a*1.6, a*.8, (j+row)%2 ? white : dark);
        }
      }
      for (const sign of [-1,1]) {
        const px = sign*w/2;
        part(px, h/2, z, a, h, a, accent);
        if (preview) continue;
        part(px, h/2, z+side*a*.52, a*.4, h, .015, white);
        for (const end of [-1,1]) {
          const y = end > 0 ? h : 0;
          part(px+sign*a*.75, y-end*a*2.7, z, a*2.4, a*6.6, a*2.3, dark);
          part(px-sign*a*.4, y-end*a*2.5, z, a*.56, a*6, a*2.5, accent);
          part(px+sign*a*.5, y-end*a*1.1, z, a*1.1, a*2.5, a*2.5, white);
          part(px-sign*a*3.1, end > 0 ? h : .095, z, a*5.2, a*1.55, a*1.8, white);
        }
      }
    }
    const geometry = mergeGeometries(parts);
    if (sx < sz) geometry.rotateY(Math.PI/2);
    geometry.scale(1/sx,1/h,1/sz);
    frame.geometry.dispose();
    frame.geometry = geometry;
  }
  return { box, place };
}
