import * as THREE from 'three';
import { ThemeDef } from '@vr/shared';
import { settings, QUALITY_PRESETS } from './settings';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Owns the WebGL renderer, main scene/camera, the first-person viewmodel layer,
 * lighting, shadows and dynamic resolution scaling.
 */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1200);
  readonly vmScene = new THREE.Scene();
  readonly vmCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  readonly ambient = new THREE.AmbientLight(0xffffff, 0.3);
  readonly vmSun = new THREE.DirectionalLight(0xffffff, 2);
  readonly vmHemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private shadowRight = new THREE.Vector3();
  private shadowUp = new THREE.Vector3();
  private sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
  private dynScale = 1;
  private frameEma = 1 / 60;
  private lastScaleChange = 0;
  private width = 1;
  private height = 1;
  drawViewmodel = true;
  private pmrem: THREE.PMREMGenerator | null = null;
  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  info = { calls: 0, tris: 0, scale: 1 };

  constructor(readonly canvas: HTMLCanvasElement) {
    const q = QUALITY_PRESETS[settings.quality];
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: 'high-performance', stencil: false, alpha: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1;
    this.gl.autoClear = false;
    this.gl.info.autoReset = false;
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.sun, this.sun.target, this.hemi, this.ambient);
    this.vmScene.add(this.vmSun, this.vmHemi);
    this.applyQuality();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  applyQuality() {
    const q = QUALITY_PRESETS[settings.quality];
    const shadows = settings.shadows && q.shadowMap > 0;
    this.gl.shadowMap.enabled = shadows;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = shadows;
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    if (shadows) {
      this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      const cam = this.sun.shadow.camera;
      const ext = settings.quality === 'ultra' ? 70 : 50;
      cam.left = -ext; cam.right = ext; cam.top = ext; cam.bottom = -ext; cam.near = 1; cam.far = 400;
      cam.updateProjectionMatrix();
      this.sun.shadow.bias = -0.00016;
      this.sun.shadow.radius = settings.quality === 'ultra' ? 2 : 1.4;
      this.sun.shadow.normalBias = 0.03;
    }
    this.dynScale = 1;
    this.buildPost();
    // Ultra draws the scene again for normals. Its second pass can use
    // the same shadow map as the colour pass.
    this.gl.shadowMap.autoUpdate = !this.gtao;
    this.resize();
  }

  /** High and Ultra share the bloom pass. Only Ultra draws ambient occlusion. */
  private buildPost() {
    // These materials are omitted from the bundled Three.js pass disposal methods.
    this.gtao?.gtaoMaterial.dispose();
    this.gtao?.blendMaterial.dispose();
    this.composer?.passes.forEach(pass => {
      if (pass instanceof UnrealBloomPass) pass.materialHighPassFilter.dispose();
      pass.dispose();
    });
    this.composer?.dispose();
    this.composer = null; this.gtao = null;
    const hq = settings.quality === 'high' || settings.quality === 'ultra';
    if (!hq || (!settings.ambientOcclusion && !settings.bloom)) return;
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: QUALITY_PRESETS[settings.quality].aa ? 4 : 0 });
    const c = new EffectComposer(this.gl, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    // GTAO re-renders the scene for normals (2x draw calls): Ultra only.
    if (settings.ambientOcclusion && settings.quality === 'ultra') {
      const g = new GTAOPass(this.scene, this.camera, w, h);
      g.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      g.blendIntensity = 0.85;
      c.addPass(g);
      this.gtao = g;
    }
    if (settings.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.145, 0.3, 1.14));
    c.addPass(new OutputPass());
    this.composer = c;
  }

  applyTheme(theme: ThemeDef, sky: THREE.Mesh) {
    const q = QUALITY_PRESETS[settings.quality];
    this.scene.fog = new THREE.Fog(theme.fog, theme.fogNear * q.fogScale, theme.fogFar * q.fogScale);
    this.scene.background = new THREE.Color(theme.fog);
    this.sunDir.set(...theme.sunDir).normalize();
    this.shadowRight.set(0, 1, 0).cross(this.sunDir);
    if (this.shadowRight.lengthSq() < 1e-8) this.shadowRight.set(1, 0, 0);
    this.shadowRight.normalize();
    this.shadowUp.crossVectors(this.sunDir, this.shadowRight);
    this.sun.color.set(theme.sun); this.sun.intensity = theme.sunIntensity;
    this.hemi.color.set(theme.hemiSky); this.hemi.groundColor.set(theme.hemiGround); this.hemi.intensity = theme.hemiIntensity;
    this.ambient.color.set(theme.hemiSky); this.ambient.intensity = theme.hemiIntensity * 0.52;
    this.vmSun.color.set(theme.sun).lerp(new THREE.Color('#ffffff'), 0.6);
    this.vmSun.position.copy(this.sunDir).multiplyScalar(5).add(new THREE.Vector3(1, 0, 2));
    this.vmHemi.color.set(theme.hemiSky).lerp(new THREE.Color('#dde3ea'), 0.6); this.vmHemi.groundColor.set(theme.hemiGround).lerp(new THREE.Color('#555a60'), 0.5); this.vmHemi.intensity = 1.2;
    this.vmSun.intensity = 2.2;
    this.gl.toneMappingExposure = theme.exposure;
    this.buildEnvironment(theme, sky);
  }

  /**
   * Image-based lighting from the map's own sky: a tiny scene (sky dome + ground disc tinted with the
   * theme's ground colour) is prefiltered with PMREM and used as the environment for world and weapons.
   * Gives metals real reflections and lifts shadowed areas with correctly coloured bounce light.
   */
  private buildEnvironment(theme: ThemeDef, sky: THREE.Mesh) {
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(this.gl);
    const s = new THREE.Scene();
    // The temporary sky shares the live print and shader. The session
    // owns both resources and disposes them when the player leaves.
    s.add(sky.clone());
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.hemiGround).multiplyScalar(1.4) }));
    ground.position.y = -2;
    s.add(ground);
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(s, 0.035, 0.1, 100);
    this.scene.environment = this.envRT.texture;
    this.vmScene.environment = this.envRT.texture;
    this.scene.environmentIntensity = theme.envIntensity ?? 0.55;
    this.vmScene.environmentIntensity = 1.0;
    ground.geometry.dispose(); ground.material.dispose();
  }

  resize() {
    this.width = window.innerWidth; this.height = window.innerHeight;
    this.gl.setSize(this.width, this.height, false);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.applyPixelRatio();
    this.camera.aspect = this.width / this.height;
    this.vmCamera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.vmCamera.updateProjectionMatrix();
    this.setFov(settings.fov);
  }

  private applyPixelRatio() {
    const q = QUALITY_PRESETS[settings.quality];
    const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatio) * settings.renderScale * this.dynScale;
    this.gl.setPixelRatio(Math.max(0.35, pr));
    if (this.composer) { this.composer.setPixelRatio(this.gl.getPixelRatio()); this.composer.setSize(this.width, this.height); }
    this.info.scale = this.dynScale * settings.renderScale;
  }

  /** Horizontal FOV in degrees -> vertical camera FOV. */
  setFov(hfovDeg: number, mul = 1) {
    const aspect = this.width / this.height;
    const h = (Math.min(hfovDeg, 150) * Math.PI) / 180;
    const v = 2 * Math.atan(Math.tan(h / 2) / Math.max(aspect, 0.5)) * mul;
    const deg = (v * 180) / Math.PI;
    if (Math.abs(this.camera.fov - deg) > 0.01) { this.camera.fov = deg; this.camera.updateProjectionMatrix(); }
    const vm = Math.min(70, 2 * Math.atan(Math.tan((78 * Math.PI) / 360) / Math.max(aspect, 0.5)) * 180 / Math.PI);
    if (Math.abs(this.vmCamera.fov - vm) > 0.01) { this.vmCamera.fov = vm; this.vmCamera.updateProjectionMatrix(); }
  }

  /** Keep the shadow frustum centred on the player, snapped to texels to avoid shimmering. */
  updateShadowCenter(x: number, y: number, z: number) {
    if (!this.sun.castShadow) { this.sun.position.copy(this.sunDir).multiplyScalar(100); this.sun.target.position.set(0, 0, 0); return; }
    const ext = this.sun.shadow.camera.right * 2;
    const texel = ext / this.sun.shadow.mapSize.x;
    // Quantise in the light's image plane. Snapping world X/Y/Z still makes
    // diagonal edges swim as the player runs along or up a wall.
    const center = this.sun.target.position.set(x, y, z);
    const u = center.dot(this.shadowRight), v = center.dot(this.shadowUp);
    center.addScaledVector(this.shadowRight, Math.round(u / texel) * texel - u);
    center.addScaledVector(this.shadowUp, Math.round(v / texel) * texel - v);
    this.sun.position.copy(center).addScaledVector(this.sunDir, 150);
    this.sun.target.updateMatrixWorld();
  }

  private dtWindow: number[] = [];
  private winTime = 0;
  private refreshDt = 1 / 60;
  private badWins = 0;
  private goodWins = 0;
  /** Seconds of headroom required before scaling back up; doubles whenever an upscale had to be undone. */
  private upWait = 4;
  private lastUp = -1e9;
  /**
   * Dynamic resolution. Resizing the render targets is expensive (a visible hitch), so the controller
   * is deliberately slow and stable: it looks at the MEDIAN frame time of 1-second windows (single hitches
   * don't count), only drops resolution after 2 consecutive slow seconds, only raises it after several
   * seconds at full refresh rate, and backs off exponentially if it keeps bouncing.
   * The target is never faster than the measured display refresh, so vsync isn't mistaken for GPU load.
   */
  updateDynamicResolution(dt: number, now: number) {
    if (document.hidden || dt > 0.1 || dt <= 0) return;
    this.frameEma += (dt - this.frameEma) * 0.05;
    if (now - this.lastScaleChange < 1) { this.dtWindow.length = 0; this.winTime = 0; return; } // settle after a resize
    this.dtWindow.push(dt);
    this.winTime += dt;
    if (this.winTime < 1) return;
    const sorted = this.dtWindow.sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    // display refresh = the fastest steady frame interval ever seen (slow GPU-bound windows must not raise it)
    this.refreshDt = Math.min(this.refreshDt, Math.max(1 / 360, sorted[Math.floor(sorted.length * 0.25)]));
    this.dtWindow.length = 0; this.winTime = 0;
    if (!settings.dynamicResolution) { if (this.dynScale !== 1) { this.dynScale = 1; this.applyPixelRatio(); } return; }
    const requested = Math.min(settings.targetFps, settings.fpsCap || Infinity);
    const target = Math.max(1 / Math.max(30, requested), this.refreshDt);
    if (median > target * 1.15) { this.badWins++; this.goodWins = 0; }
    else if (median < target * 1.04) { this.goodWins++; this.badWins = 0; }
    else { this.badWins = 0; this.goodWins = 0; }
    let next = this.dynScale;
    if (this.badWins >= 2 && this.dynScale > 0.5) {
      next = Math.max(0.5, Math.round((this.dynScale - 0.1) * 10) / 10);
      if (now - this.lastUp < 10) this.upWait = Math.min(120, this.upWait * 2); // the last upscale didn't hold
    } else if (this.goodWins >= this.upWait && this.dynScale < 1) {
      next = Math.min(1, Math.round((this.dynScale + 0.1) * 10) / 10);
      this.lastUp = now;
    }
    if (next !== this.dynScale) { this.dynScale = next; this.lastScaleChange = now; this.badWins = this.goodWins = 0; this.applyPixelRatio(); }
  }

  /** Compile every shader in both scenes now (hidden objects included) so they don't compile mid-fight. */
  warm() {
    const hidden: THREE.Object3D[] = [];
    const show = (o: THREE.Object3D) => { if (!o.visible) { hidden.push(o); o.visible = true; } };
    this.scene.traverse(show); this.vmScene.traverse(show);
    try {
      void this.gl.compileAsync(this.scene, this.camera).catch(() => {});
      void this.gl.compileAsync(this.vmScene, this.vmCamera).catch(() => {});
    } finally { for (const o of hidden) o.visible = false; }
  }

  render() {
    this.gl.info.reset();
    if (this.gtao) this.gl.shadowMap.needsUpdate = this.sun.castShadow;
    if (this.composer) this.composer.render();
    else { this.gl.clear(); this.gl.render(this.scene, this.camera); }
    if (this.drawViewmodel) {
      this.gl.clearDepth();
      this.gl.render(this.vmScene, this.vmCamera);
    }
    this.info.calls = this.gl.info.render.calls;
    this.info.tris = this.gl.info.render.triangles;
  }
}
