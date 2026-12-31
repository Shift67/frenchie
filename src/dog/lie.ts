// 趴下。跟坐下一樣疊在別的姿勢底下，所以趴著也可以摸
import { smooth } from '../core/util';
import type { Pose } from './rig';
import type { Walker } from './walk';

/** 趴下、爬起來各花幾秒 */
const DOWN = 1.3, UP = 0.6;

export class Lying {
  /** 0 站著、1 趴好 */
  k = 0;
  /** 趴久了下巴慢慢放到地上 */
  private rest = 0;
  update(dt: number, want: boolean, awake: boolean) {
    this.k = Math.min(1, Math.max(0, this.k + (want ? dt / DOWN : -dt / UP)));
    this.rest += ((want && this.k === 1 && !awake ? 1 : 0) - this.rest) * (1 - Math.exp(-1.2 * dt));
  }
  /** 下巴貼地的程度，頭就少看鏡頭 */
  get sleepy() { return this.rest; }

  /** 順序：前腳往前滑、胸口先下去，屁股再下去 */
  pose(p: Pose, walk: Walker) {
    const chest = smooth(0, 0.75, this.k), rump = smooth(0.25, 1, this.k), r = this.rest;
    p.y -= 0.84 * rump; p.pitch += 0.5 * (chest - rump) - 0.06 * rump;
    p.y -= 0.12 * (chest - rump);
    p.neckP += 0.1 * chest + 0.5 * r; p.headP += 0.02 * chest - 0.28 * r; p.headR += 0.1 * r;
    p.earOut += 0.25 * r; p.earL += 0.2 * r; p.earR += 0.2 * r; p.tailP += 0.6 * rump;
    for (const s of ['l', 'r'] as const) {
      const side = s === 'l' ? 1 : -1, h = walk.home[`h${s}`], f = walk.home[`f${s}`];
      h.x += side * 0.3 * rump; h.z += 0.6 * rump; h.y -= 0.12 * rump;
      f.x += side * 0.04 * chest; f.z += 0.85 * chest;
    }
  }
}
