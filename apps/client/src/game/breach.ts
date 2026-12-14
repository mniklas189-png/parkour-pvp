import * as THREE from 'three';
import { BreachState, BREACH_FUSE, MapDef, Phase } from '@vr/shared';
import { checkpointMarker } from '../render/scenery';
import { audio } from '../audio/audio';

const SITE_COLOR = '#ff7017';

/**
 * Breach world visuals: outlined site zones and the armed Core (a pulsing crystal with a
 * ground ring) that ticks faster as the fuse runs down.
 */
export class BreachView {
  readonly group = new THREE.Group();
  private sites: ReturnType<typeof checkpointMarker>[] = [];
  private core = new THREE.Group();
  private crystal: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  private ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private light = new THREE.PointLight('#ff4a2a', 0, 9, 2);
  private tickT = 0;

  constructor(map: MapDef) {
    for (const s of map.breach?.sites ?? []) {
      const m = checkpointMarker();
      m.box.position.set(s.p[0], s.p[1], s.p[2]);
      m.box.scale.set(s.s[0], 0.6, s.s[2]);
      (m.box.material as THREE.LineBasicMaterial).color.set(SITE_COLOR);
      m.tint.material.color.set(SITE_COLOR);
      m.tint.material.opacity = 0.07;
      this.sites.push(m);
      this.group.add(m.box);
    }
    this.crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), new THREE.MeshBasicMaterial({ color: '#ff5a36', toneMapped: false }));
    this.crystal.scale.y = 1.6;
    this.crystal.position.y = 0.75;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.22, 8), new THREE.MeshStandardMaterial({ color: '#2a2d33', metalness: 0.6, roughness: 0.4 }));
    base.position.y = 0.11;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 40), new THREE.MeshBasicMaterial({ color: '#ff5a36', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.core.add(base, this.crystal, this.ring);
    this.core.visible = false;
    // The light stays in the scene (intensity 0 while unarmed): toggling a light's visibility changes
    // the light count and makes three.js recompile every lit material, a hitch right at the plant.
    this.group.add(this.core, this.light);
  }

  update(dt: number, time: number, b: BreachState | undefined, phase: Phase, timeLeft: number, reduceMotion: boolean) {
    const armed = !!b?.planted && phase !== 'ended';
    for (let i = 0; i < this.sites.length; i++) this.sites[i].box.visible = !armed || b!.site === i;
    this.core.visible = armed;
    if (!armed || !b) { this.tickT = 0; this.light.intensity = 0; return; }
    this.core.position.set(b.x, b.y, b.z);
    this.light.position.set(b.x, b.y + 1, b.z);
    const live = phase === 'live';
    // ticks speed up from ~1 Hz to ~7 Hz over the fuse
    const urgency = live ? 1 - Math.max(0, Math.min(1, timeLeft / BREACH_FUSE)) : 0;
    const interval = 1 - urgency * 0.86;
    const pulse = live ? Math.max(0, 1 - ((time % interval) / interval) * 3) : 0;
    this.crystal.rotation.y += dt * (reduceMotion ? 0.3 : 1.2 + urgency * 4);
    this.crystal.material.color.setRGB(1, 0.35 + pulse * 0.5, 0.2 + pulse * 0.4);
    this.ring.scale.setScalar(1 + (reduceMotion ? 0 : pulse * 0.25));
    this.ring.material.opacity = 0.35 + pulse * 0.5;
    this.light.intensity = 2 + pulse * 6;
    if (!live) return;
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = interval;
      audio.play3d('core_tick', b.x, b.y + 0.6, b.z, 0.9, 1, 8);
    }
  }
}
