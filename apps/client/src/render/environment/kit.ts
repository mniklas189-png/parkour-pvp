import * as T from 'three';
import type { MapDef } from '@vr/shared';
import { Batch } from './batch';
import { Graphics } from './graphics';

/** Accumulate the entire static environment by lighting pass. The only
 * continuous work is a short list of transforms or shader clocks. */
export class SceneKit {
  readonly solid = new Batch();
  readonly detail = new Batch();
  readonly lit = new Batch();
  readonly distant = new Batch();
  readonly gfx: Graphics;
  readonly motion: ((time: number) => void)[] = [];

  readonly group = new T.Group();
  constructor(
    readonly map: MapDef,
    readonly low: boolean
  ) {
    this.gfx = new Graphics(low);
  }

  finish() {
    const { group, map, motion } = this;
    group.name = 'scenery';
    const sector = map.royale ? 144 : 0;
    this.solid.add(group, 'Architecture and vegetation', 'solid', sector);
    this.detail.add(group, 'Trim and inlay', 'detail', sector);
    this.lit.add(group, 'Lights', 'lit');
    this.distant.add(group, 'Horizon', 'skyline');
    this.gfx.add(group);
    if (motion.length)
      group.userData.animate = (t: number) => {
        for (const animate of motion) animate(t);
      };
    return group;
  }
}
