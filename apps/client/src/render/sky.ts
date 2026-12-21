import * as THREE from 'three';
import { cloudPrint } from './environment/clouds';
import type { ThemeDef } from '@vr/shared';

/**
 * A painted sky in three values. The cloud banks have a violet underside and
 * a thin sunward edge. Use view rotation only so a 588 m crossing has no sky
 * parallax. Draw last among opaque surfaces to reject covered fragments early.
 */
export function createSky(theme: ThemeDef, low = false): THREE.Mesh {
  const print = theme.clouds === 0 ? null : cloudPrint(theme.clouds ?? 0.45, low);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      printMap: { value: print },
      zenith: { value: new THREE.Color(theme.skyTop) },
      horizon: { value: new THREE.Color(theme.skyHorizon) },
      nadir: { value: new THREE.Color(theme.skyBottom) },
      sunDir: { value: new THREE.Vector3(...theme.sunDir).normalize() },
      sunlight: { value: new THREE.Color(theme.sun) },
      cloudCover: { value: theme.clouds ?? 0.45 },
      cloudTint: { value: new THREE.Color(theme.cloudTint ?? theme.skyHorizon) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform vec3 zenith, horizon, nadir, sunDir, sunlight, cloudTint;
      uniform sampler2D printMap;
      uniform float cloudCover;
      varying vec3 vDir;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      float clouds(vec2 p) {
        mat2 r = mat2(1.64,1.23,-1.23,1.64);
        float a = noise(p)*.54; p = r*p+8.37;
        a += noise(p)*.26; p = r*p+7.82;
        a += noise(p)*.13; p = r*p+2.67;
        return a + noise(p)*.07;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(0., d.y), s = max(dot(d,sunDir),0.);
        float rise = 1.-exp(-h*4.);
        vec3 col = mix(horizon, zenith, rise);
        col = mix(col,nadir,smoothstep(0.,.32,-d.y));
        if (cloudCover > 0.) {
          vec2 uv = vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(h,0.,1.))*.636619772);
          // Keep the azimuth seam from forcing the coarsest mip level.
          vec2 dx=dFdx(uv), dy=dFdy(uv);
          dx.x-=round(dx.x);
          dy.x-=round(dy.x);
          vec3 bank=textureGrad(printMap,uv,dx,dy).rgb;
          float light=smoothstep(.22,.96,s);
          float hi=bank.g/max(.001,bank.r);
          vec3 shadow=mix(zenith,cloudTint,.35)*vec3(.85,.89,1.08);
          vec3 cloud=mix(shadow,cloudTint,hi*hi*.84+light*.23);
          cloud+=sunlight*light*max(hi-.72,0.)*.83;
          col=mix(col,cloud,bank.r*smoothstep(.03,.24,h)*(.66+cloudCover*.52));
          col+=sunlight*(pow(s,7.)*.14+pow(s,57.)*.36+pow(s,186.)*.36);
        } else {
          // A band of ionised dust behind the orbital track, continuous at the poles.
          float lane = d.y-.31*d.x+.16*d.z;
          float w = clouds(vec2(d.z+.31*d.y,d.x+1.6*d.y)*5.);
          float haze = exp(-abs(lane-.1+w*.22)*7.);
          col += (vec3(.14,.013,.24)*haze + vec3(.008,.04,.16)*exp(-abs(lane-.25)*6.))*w*w*3.;
          col += vec3(.28,.11,.15)*pow(s,32.);
        }
        float disc = 1.-smoothstep(.055,.058,length(d-sunDir));
        col += sunlight*(disc*2.35 + pow(s,345.)*.4);
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  if (print) mat.addEventListener('dispose', () => print.dispose());
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  sky.renderOrder = 1000;
  sky.frustumCulled = false;
  sky.name = 'sky';
  return sky;
}
