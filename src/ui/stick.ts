// 搖桿：平常看不到，按住左下角才出現在手指下面
import type { Dog } from '../dog';
import type { OrbitCam } from '../camera';

const REACH = 52;
export class Stick {
  private base = document.createElement('div'); private knob = document.createElement('div');
  private at = { x: 0, y: 0 }; private d = { x: 0, y: 0 }; private who: Dog[] = [];
  onUse: (() => void) | null = null;
  /** ready 是現在能不能用；start 會先叫狗放下手邊的事，回傳要帶誰走 */
  constructor(private orbit: OrbitCam, private ready: () => boolean, private start: () => Dog[]) {
    this.base.id = 'stick'; this.base.hidden = true; this.base.append(this.knob); document.body.append(this.base);
  }
  /** 左下角才算。橫放的手機很矮，左邊上面一點也算 */
  grab(x: number, y: number) {
    if (x > innerWidth * 0.5 || y < innerHeight * (innerHeight < 481 ? 0.3 : 0.5) || !this.ready()) return false;
    this.at = { x: Math.max(x, 70), y: Math.min(y, innerHeight - 70) }; this.d = { x: 0, y: 0 }; this.who = this.start(); this.orbit.tight = true;
    this.base.style.left = `${this.at.x}px`; this.base.style.top = `${this.at.y}px`; this.base.hidden = false; this.drag(x, y); this.onUse?.(); this.onUse = null;
    return true;
  }
  drag(x: number, y: number) {
    const dx = x - this.at.x, dy = y - this.at.y, l = Math.hypot(dx, dy), k = l > REACH ? REACH / l : 1;
    this.d = { x: (dx * k) / REACH, y: (dy * k) / REACH }; this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }
  release() { this.base.hidden = true; for (const d of this.who) d.cmd.steer = null; this.who = []; this.orbit.tight = false; }
  /** 方向跟著鏡頭：往上推就是往畫面裡面走 */
  update() {
    if (!this.who.length) return;
    const c = this.orbit.cam.position, t = this.orbit.target, dir = Math.atan2(t.x - c.x, t.z - c.z) - Math.atan2(this.d.x, -this.d.y);
    for (const d of this.who) d.cmd.steer = { dir, push: Math.hypot(this.d.x, this.d.y) };
  }
}
