// 狗的狀態機：同一時間只做一件事。之後加坐下、跑步，就是多寫一個 State。
// 狀態只說「我想要什麼姿勢」，實際數字由彈簧追過去，所以換狀態不會跳。
import type * as THREE from 'three';
import type { Ball } from '../ball/ball';
import type { Food } from '../food';
import type { FoodKind } from '../food/models';
import type { Pt } from '../yard/nav';
import type { Dog } from './index';
import type { Channel, Pose } from './rig';
import type { Walker } from './walk';

/** 狀態每格可以看到的外面情況 */
export interface World {
  dt: number;
  time: number;
  /** 鏡頭在狗的左右哪邊（弧度，正是狗的左邊）、高低 */
  camYaw: number; camPitch: number;
  touch: Touch;
  /** 走路。會移動的狀態每格呼叫 goTo 或 face，沒叫就會停下來 */
  walk: Walker;
  ball: Ball;
  /** 玩家的命令 */
  cmd: Command;
  /** 坐著或趴著的程度，0 站著、1 坐好 */
  sit: number;
  /** 鏡頭在世界的哪個方向 */
  toCam: number;
  female: boolean;
  /** 吃下去還沒拉的 */
  belly: FoodKind[];
  /** 另一隻狗 */
  pal: Dog | null;
  /** 低頭時嘴巴離身體中心多遠 */
  reach: number;
  /** 嘴巴前面放球的位置 */
  mouth: THREE.Vector3;
}
export interface Command {
  /** 要坐著 */
  sit: boolean;
  /** 趴著。stay 是玩家叫的，不會自己爬起來 */
  lie: boolean; stay: boolean;
  /** 按鈕叫的動作，開始做就會清掉 */
  act: string | null;
  /** 搖桿：往哪個方向、推多少（0 到 1） */
  steer: { dir: number; push: number } | null;
  /** 把地上的食物全部吃完，連不愛吃的也吃 */
  all: boolean;
  /** 出門時由外面決定牠做什麼 */
  script: ((w: World, p: Pose, e: Extra, t: number) => void) | null;
  /** 分到的食物 */
  food: Food | null;
  /** 球在外面，要去撿回來 */
  fetch: boolean;
  /** 你面前的位置。丟球模式才有，狗會待在這裡 */
  base: Pt | null;
}
export type Zone = 'head' | 'chin' | 'back';
export interface Touch {
  /** 手指正按著 */
  on: boolean;
  zone: Zone;
  /** 手在頭上（或背上）的左右、前後，-1 到 1 */
  x: number; y: number;
  /** 摸得多開心，0 到 1，停手後慢慢退 */
  joy: number;
  /** 手現在滑多快，0 到 1 */
  speed: number;
}
/** 搖屁股和抖動是疊在姿勢上面的，狀態只給強度 */
export interface Extra { wag: number; look: number; breath: number; /** 改成看球 */ ball: boolean;
  /** 這一格要發出的聲音、要噴的東西 */ say?: string; fx?: 'pee' | 'crumb' | 'poop' | 'mud' }

export interface State {
  name: string;
  enter?(): void;
  /** 改 pose、extra，回傳下一個狀態的名字就換過去 */
  update(w: World, pose: Pose, extra: Extra, t: number): string | void;
  /** 這個狀態可以坐著做 */
  sit?: boolean;
  /** 沒事自己做的，一摸就停下來給你摸 */
  idle?: boolean;
  /** 某些部位要追得比較快 */
  speed?: Partial<Record<Channel, number>>;
}

export class Machine {
  current!: State;
  t = 0;
  private states = new Map<string, State>();
  constructor(list: State[]) { for (const s of list) this.states.set(s.name, s); this.go(list[0].name); }
  go(name: string) {
    const s = this.states.get(name);
    if (!s) throw new Error(`沒有這個狀態：${name}`);
    this.current = s; this.t = 0; s.enter?.();
  }
  update(w: World, pose: Pose, extra: Extra) {
    this.t += w.dt;
    const next = this.current.update(w, pose, extra, this.t);
    if (next && next !== this.current.name) this.go(next);
  }
}
