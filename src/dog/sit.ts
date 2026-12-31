// 坐下和起來。坐姿疊在別的姿勢底下，所以坐著一樣可以摸頭、甩頭。
import { smooth } from '../core/util';
import type { Pose } from './rig';
import type { Walker } from './walk';

/** 坐下、起來各花幾秒 */
const DOWN = 0.75, UP = 0.45;

export class Sitting {
  /** 0 站著、1 坐好 */
  k = 0;
  update(dt: number, want: boolean) { this.k = Math.min(1, Math.max(0, this.k + (want ? dt / DOWN : -dt / UP))); }

  /** 順序：屁股先落地，前腳撐著，最後胸口抬起來 */
  pose(p: Pose, walk: Walker) {
    const rump = smooth(0, 0.65, this.k), chest = smooth(0.2, 1, this.k);
    p.y -= 0.88 * rump; p.z += 0.12 * rump;
    p.pitch -= 0.62 * rump; p.bend -= 0.3 * chest;
    p.neckP += 0.32 * chest; p.headP += 0.08 * chest;
    p.tailP += 0.75 * rump;
    for (const s of ['l', 'r'] as const) {
      const side = s === 'l' ? 1 : -1, h = walk.home[`h${s}`], f = walk.home[`f${s}`];
      h.x = side * 0.2 * rump; h.z = 0.62 * rump; h.y = -0.12 * rump; h.pitch = 0;
      f.x = -side * 0.12 * chest; f.z = -0.18 * chest;
    }
  }
}
