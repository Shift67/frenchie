// 狗的狀態機：同一時間只做一件事。之後加坐下、跑步，就是多寫一個 State。
// 狀態只說「我想要什麼姿勢」，實際數字由彈簧追過去，所以換狀態不會跳。
import type { Channel, Pose } from './rig';

/** 狀態每格可以看到的外面情況 */
export interface World {
  dt: number;
  time: number;
  /** 鏡頭在狗的左右哪邊（弧度，正是狗的左邊）、高低 */
  camYaw: number; camPitch: number;
  touch: Touch;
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
export interface Extra { wag: number; look: number; breath: number }

export interface State {
  name: string;
  enter?(): void;
  /** 改 pose、extra，回傳下一個狀態的名字就換過去 */
  update(w: World, pose: Pose, extra: Extra, t: number): string | void;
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
