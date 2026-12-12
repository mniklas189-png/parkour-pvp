import * as THREE from 'three';
import { ThemeDef } from '@vr/shared';

/** Gradient sky dome with a soft sun disc. One draw call, no textures. */
export function createSky(theme: ThemeDef): THREE.Mesh {
  const sun = new THREE.Vector3(...theme.sunDir).normalize();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color(theme.skyTop) },
      horizon: { value: new THREE.Color(theme.skyHorizon) },
      bottom: { value: new THREE.Color(theme.skyBottom) },
      sunDir: { value: sun },
      sunColor: { value: new THREE.Color(theme.sun) },
      cloudCover: { value: theme.clouds ?? 0.45 },
      cloudTint: { value: new THREE.Color(theme.cloudTint ?? theme.skyHorizon) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
      uniform float cloudCover; uniform vec3 cloudTint;
      varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h,0.0,1.0), 0.78)) : mix(horizon, bottom, pow(clamp(-h,0.0,1.0), 0.4));
        float s = max(dot(d, sunDir), 0.0);
        // stratified cloud deck projected onto a plane; lit from the sun side, fades toward the horizon
        if (h > 0.0) {
          vec2 uv = d.xz / (h + 0.12) * 1.6;
          float c = fbm(uv) * 0.75 + fbm(uv * 3.1 + 4.0) * 0.25;
          float m = smoothstep(1.0 - cloudCover, 1.0 - cloudCover + 0.28, c) * smoothstep(0.0, 0.25, h);
          vec3 lit = mix(cloudTint * 0.75, sunColor, pow(s, 3.0) * 0.6 + 0.15);
          col = mix(col, lit, m * 0.85);
        }
        // horizon haze band
        col = mix(col, horizon, (1.0 - smoothstep(0.0, 0.08, abs(h))) * 0.35);
        col += sunColor * (smoothstep(.995, .996, s) * 3.8 + pow(s, 135.0) * .75 + pow(s, 24.0) * 0.18 + pow(s, 4.0) * 0.06);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  m.name = 'sky';
  return m;
}
