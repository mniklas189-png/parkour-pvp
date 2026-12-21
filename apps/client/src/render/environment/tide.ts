import * as T from 'three';
import { BF } from '@vr/shared';
import { cast } from './ground';
import type { SceneKit } from './kit';

// The red channel is the distance from a shoreline or hull. Green holds the
// projected shadows for the low preset. Both are sampled in world space.
const SPAN = 96;
function coast({ map, low }: SceneKit) {
  const size = low ? 512 : 1024,
    k = size / SPAN;
  const c = document.createElement('canvas').getContext('2d')!;
  c.canvas.width = size;
  c.canvas.height = size;
  c.translate(size / 2, size / 2);
  c.scale(k, k);
  c.fillStyle = '#000';
  c.fillRect(-SPAN / 2, -SPAN / 2, SPAN, SPAN);
  const shapes = new Path2D();
  for (const b of map.brushes) {
    if (b.p[1] !== 0 || (b.flags ?? 0) & (BF.PLAYER_CLIP | BF.DECOR)) continue;
    const a = (-(b.yaw ?? 0) * Math.PI) / 180;
    const [x, , z] = b.p,
      [w, , d] = b.s;
    const shell = new Path2D();
    shell.rect(-w / 2, -d / 2, w, d);
    shapes.addPath(shell, new DOMMatrix([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), x, z]));
  }
  c.lineJoin = 'round';
  for (let i = 32; i > 0; i--) {
    c.lineWidth = 0.25 * i;
    c.strokeStyle = 'rgb(' + (255 - i * 7) + ',0,0)';
    c.stroke(shapes);
  }
  c.fillStyle = '#f00';
  c.fill(shapes);
  const [sx, sy, sz] = map.theme.sunDir;
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = '#0f0';
  for (const b of map.brushes) {
    if (b.p[1] < 0 || (b.flags ?? 0) & (BF.PLAYER_CLIP | BF.DECOR)) continue;
    cast(c, b, -sx / sy, -sz / sy);
  }
  const tex = new T.CanvasTexture(c.canvas);
  tex.flipY = false;
  return tex;
}

/** One surface for the whole bay, including the playable shallows. Small
 * glints disappear at grazing angles before they can shimmer in motion. */
export function tide(kit: SceneKit) {
  const { group, motion, low } = kit;
  const mat = new T.MeshLambertMaterial();
  const clock = { value: 0 },
    shore = coast(kit);
  mat.addEventListener('dispose', () => shore.dispose());
  mat.onBeforeCompile = sh => {
    sh.uniforms.vrCoast = { value: shore };
    sh.uniforms.vrTime = clock;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
      varying vec3 vrPoint;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vrPoint=position;`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      varying vec3 vrPoint;
      uniform sampler2D vrCoast;
      uniform float vrTime;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 p=vrPoint.xz;
      float t=vrTime*.72;
      vec2 field=texture2D(vrCoast,p/${SPAN}.+.5).rg;
      float reach=distance(cameraPosition,vrPoint);
      float detail=1.-smoothstep(20.,61.,reach);
      float ao=1.-field.r;
      float wave=sin(p.x*.79+p.y*.47+t)+sin(p.y*1.41-t*1.64);
      float a=sin(dot(p,vec2(1.7,-2.14))+1.11*wave+t);
      float b=sin(dot(p,vec2(.31,3.8))+1.41*a-t*.63);
      float up=sin(dot(p,vec2(.41,.19))+wave*.16+.32*t);
      float shallow=1.-smoothstep(24.,68.,length(p)+up*4.);
      vec3 deep=vec3(.012,.148,.39);
      vec3 sea=mix(deep,vec3(.002,.307,.423),shallow);
      sea+=vec3(.004,.086,.055)*(up*.44+a*.23+wave*.21);
      sea=mix(sea,vec3(.049,.635,.53),field.r*.92);
      float roll=ao+.014*wave+.012*a;
      float wash=1.-smoothstep(.068,.104,roll);
      float crest=1.-smoothstep(.006,.023,abs(roll-.144-.045*b));
      float foam=max(wash,.82*crest*max(0.,a+.13));
      sea=mix(sea,vec3(.69,1.,.88),foam);
      float fleck=smoothstep(.86,.95,a*b)*smoothstep(-.4,.51,wave);
      float bands=1.-smoothstep(.002,.058,abs(a*.57+b*.43));
      sea+=vec3(.08,.14,.12)*detail*bands;
      float fresnel=pow(1.-clamp(normalize(cameraPosition-vrPoint).y,0.,1.),4.);
      sea=mix(sea,vec3(.54,.87,1.),fresnel*.32);
      float farShadow=1.;
      #ifdef USE_SHADOWMAP
        farShadow=smoothstep(30.,46.,reach);
      #endif
      diffuseColor.rgb=sea*(1.-field.g*.49*farShadow);
      totalEmissiveRadiance+=(sea*.115+vec3(.74,1.,1.)*(detail*fleck*.76+foam*.144));
    `
      );
  };
  mat.customProgramCacheKey = () => 'vr-bay';
  const surface = new T.Mesh(new T.PlaneGeometry(460, 460).rotateX(-Math.PI / 2), mat);
  surface.name = 'Tidal flats';
  surface.receiveShadow = true;
  surface.position.y = 0.045;
  group.add(surface);
  if (!low)
    motion.push(t => {
      clock.value = t;
    });
}
