// 走路和跑步。每隻腳踩下去就釘在那塊草地上，直到輪到它抬起來，所以不會滑步。
import { CONFIG } from '../config';
import { chase, clamp, lerp, smooth } from '../core/util';
import { type Pt, clearance, findPath } from '../yard/nav';
import { groundAt } from '../yard/solids';
import { LEGS, type Leg, rest } from './skeleton';
import type { Rig } from './rig';

const K = CONFIG.dogScale, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** 四隻腳的節奏：走（四拍）、小跑（對角一起）、衝刺（後腳一起蹬、前腳一起收） */
const BEAT: Record<Leg, [number, number, number]> = { hl: [0, 0, 0], fl: [0.25, 0.5, 0.52], hr: [0.5, 0.5, 0.1], fr: [0.75, 0, 0.42] };

interface Foot { x: number; z: number; y: number; down: boolean; fx: number; fz: number; fy: number; pitch: number }
/** 坐下時腳要換地方：狗自己的座標（還沒縮小），再加腳掌角度 */
export interface Home { x: number; y: number; z: number; pitch: number }

export class Walker {
  x = 0; z = 1; yaw = 0; speed = 0; yawRate = 0;
  phase = 0;
  feet = {} as Record<Leg, Foot>;
  home = Object.fromEntries(LEGS.map((k) => [k, { x: 0, y: 0, z: 0, pitch: 0 }])) as Record<Leg, Home>;
  /** 院子裡別隻狗，會互相讓開 */
  others: Walker[] = [];
  /** 出門時（屋裡、比賽場）地面不是院子的，也不用避開院子的東西 */
  ground: (x: number, z: number) => number = groundAt; free = false;
  /** 身體站多高（台階、浴缸），hop 是跳起來離地多高 */
  h = 0; hop = 0;
  private lift = Object.fromEntries(LEGS.map((k) => [k, { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 }])) as Record<Leg, { x: number; y: number; z: number; tx: number; ty: number; tz: number }>;
  /** 剛踩到地的腳有幾隻，聲音用完會歸零 */
  landed = 0;
  /** 四隻腳都踩定了 */
  settled = true;
  private path: Pt[] = []; private goal: Pt | null = null; private age = 0;
  /** 想走卻一直沒前進多久了 */
  private stall = 0;
  private want = { speed: 0, dir: null as number | null };

  constructor() { for (const k of LEGS) { const [x, z] = this.spot(k, this.yaw); this.feet[k] = { x, z, y: groundAt(x, z), down: true, fx: x, fz: z, fy: 0, pitch: 0 }; } }

  put(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.speed = 0; for (const k of LEGS) { const [a, b] = this.spot(k, yaw); Object.assign(this.feet[k], { x: a, z: b, y: this.ground(a, b), down: true }); } this.h = this.free ? this.ground(x, z) : 0; this.hop = 0; this.stall = 0; }
  /** 這隻腳現在該踩的地方 */
  private spot(k: Leg, yaw: number, ox = 0, oz = 0): [number, number] {
    const r = rest(`${k}Ft`), h = this.home[k], reachOut = k[0] === 'h' ? 0.2 * smooth(0.8, 2.2, this.speed) : 0, a = (r.x + h.x) * K, b = (r.z + h.z + reachOut) * K, c = Math.cos(yaw), s = Math.sin(yaw);
    return [this.x + ox + a * c + b * s, this.z + oz - a * s + b * c];
  }

  /** 這一格把某隻腳抬到別的地方（狗自己的座標，還沒縮小）。沒叫就會放回去 */
  raise(k: Leg, x: number, y: number, z: number) { const l = this.lift[k]; l.tx = x; l.ty = y; l.tz = z; }

  // 狀態每格呼叫其中一個；都沒叫就是停下來
  stop() { this.want.speed = 0; this.want.dir = null; this.goal = null; }
  /** 原地轉向某個角度，回傳還差多少 */
  face(dir: number) { this.stop(); this.want.dir = dir; return Math.abs(wrap(dir - this.yaw)); }
  /** 不繞路，直接往一個方向走。搖桿和比賽用 */
  drive(dir: number, speed: number) { this.stop(); this.stall = 0; this.want.dir = dir; this.want.speed = speed; }
  /** 被頂住了，重新找路 */
  retry() { this.stall = 0; this.path = []; }
  /** 繞過障礙走到那裡，回傳還有多遠 */
  goTo(p: Pt, speed: number) {
    if (!this.goal || this.age > 0.4 || Math.hypot(p.x - this.goal.x, p.z - this.goal.z) > 0.25 || !this.path.length) { this.path = findPath(this, p); this.goal = { ...p }; this.age = 0; }
    while (this.path.length > 1 && Math.hypot(this.path[0].x - this.x, this.path[0].z - this.z) < 0.3) this.path.shift();
    let left = 0, a: Pt = this; for (const q of this.path) { left += Math.hypot(q.x - a.x, q.z - a.z); a = q; }
    const n = this.path[0], corner = this.path.length > 1 ? 0.75 : 1;
    if (this.stall > 0.7) return 0; // 被東西頂住，就當作到了
    this.want.dir = left > 0.06 ? Math.atan2(n.x - this.x, n.z - this.z) : null;
    this.want.speed = Math.min(speed * corner, Math.sqrt(2 * CONFIG.move.brake * 0.8 * Math.max(0, left - 0.03)));
    return left;
  }

  update(dt: number) {
    const M = CONFIG.move, w = this.want; this.age += dt;
    const e = w.dir === null ? 0 : wrap(w.dir - this.yaw), top = M.turn * lerp(1, 0.75, clamp(this.speed / M.run, 0, 1));
    this.yawRate += (clamp(e * 7, -top, top) - this.yawRate) * chase(14, dt);
    this.yaw = wrap(this.yaw + this.yawRate * dt);
    // 方向差太多就先慢下來轉身
    const aim = w.speed * Math.max(0.06, 1 - smooth(0.35, 1.5, Math.abs(e)));
    this.speed = aim > this.speed ? Math.min(aim, this.speed + M.accel * dt) : Math.max(aim, this.speed - M.brake * dt);
    if (this.speed < 0.02 && w.speed === 0) this.speed = 0;
    this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt;
    const wasX = this.x - Math.sin(this.yaw) * this.speed * dt, wasZ = this.z - Math.cos(this.yaw) * this.speed * dt;
    // 保險：身體和鼻子都不能進到東西裡面（頭可以伸進花圃）
    this.h += ((this.free ? this.ground(this.x, this.z) : 0) - this.h) * chase(12, dt);
    for (let i = 0; i < 3 && !this.free; i++) {
      const c = clearance(this.x, this.z, 0.5, 0.3); if (c.d < 0) { this.x -= c.nx * c.d; this.z -= c.nz * c.d; }
      const f = clearance(this.x + Math.sin(this.yaw) * 0.68, this.z + Math.cos(this.yaw) * 0.68, 0.1, 0.02, -0.45); if (f.d < 0) { this.x -= f.nx * f.d * 0.7; this.z -= f.nz * f.d * 0.7; }
    }
    // 兩隻狗不能疊在一起：身體前後各當一個圓，撞到就往旁邊讓
    if (!this.free) for (const o of this.others) for (const a of [-0.3, 0.42]) for (const b of [-0.3, 0.42]) {
      const dx = this.x + Math.sin(this.yaw) * a - o.x - Math.sin(o.yaw) * b, dz = this.z + Math.cos(this.yaw) * a - o.z - Math.cos(o.yaw) * b, l = Math.hypot(dx, dz) || 1e-3, gap = 0.6 - l;
      if (gap > 0) { const k = Math.min(gap, 1.6 * dt); this.x += (dx / l) * k - (dz / l) * k * 0.4; this.z += (dz / l) * k + (dx / l) * k * 0.4; }
    }
    const stuck = w.dir !== null && w.speed > 0 && Math.abs(e) < 0.5 && Math.hypot(this.x - wasX, this.z - wasZ) < 0.12 * dt;
    this.stall = stuck ? Math.min(1, this.stall + dt) : Math.max(0, this.stall - dt * 0.5);
    this.step(dt);
  }

  private step(dt: number) {
    const v = this.speed, trot = smooth(0.7, 1.3, v), run = smooth(2.4, 3.1, v), turning = Math.min(1, Math.abs(this.yawRate) / 3);
    const period = lerp(lerp(lerp(0.52, 0.66, smooth(0, 0.5, v)), 0.33, trot), 0.33, run) * (1 - 0.2 * turning * (1 - trot)), duty = lerp(lerp(0.66, 0.42, trot), 0.24, run);
    let off = 0, air = false;
    for (const k of LEGS) { const [x, z] = this.spot(k, this.yaw), f = this.feet[k]; if (f.down) off = Math.max(off, Math.hypot(f.x - x, f.z - z)); else air = true; }
    this.settled = v < 0.02 && !air && off < 0.05;
    if (v > 0.05 || off > 0.05 || air) this.phase = (this.phase + dt / period) % 1;
    const vx = Math.sin(this.yaw) * v, vz = Math.cos(this.yaw) * v;
    for (const k of LEGS) {
      const f = this.feet[k], b = BEAT[k], p = (this.phase + lerp(lerp(b[0], b[1], trot), b[2], run) + 1) % 1, h = this.home[k];
      const [hx, hz] = this.spot(k, this.yaw), err = Math.hypot(f.x - hx, f.z - hz);
      if (f.down && p >= duty && (v > 0.05 || err > 0.03 || Math.abs(f.pitch - h.pitch) > 0.05)) { f.down = false; f.fx = f.x; f.fz = f.z; f.fy = f.y; }
      if (!f.down) {
        const s = p < duty ? 1 : (p - duty) / (1 - duty), left = (1 - s) * (1 - duty) * period + (duty * period) / 2;
        const [tx, tz] = this.spot(k, this.yaw + this.yawRate * left, vx * left, vz * left);
        if (p < duty) { f.x = tx; f.z = tz; f.y = this.ground(tx, tz); f.down = true; f.pitch = h.pitch; this.landed++; continue; }
        const q = smooth(0, 1, s), lift = lerp(lerp(0.06, 0.1, trot), 0.15, run) * smooth(0, 0.5, v + err * 4);
        f.x = lerp(f.fx, tx, q); f.z = lerp(f.fz, tz, q);
        f.y = lerp(f.fy, this.ground(tx, tz), q) + Math.sin(Math.PI * s) * lift;
        f.pitch = h.pitch * q + Math.sin(Math.PI * Math.min(1, s * 1.35)) * 0.75 * smooth(0.1, 0.8, v);
      }
    }
  }

  /** 腳的位置回到站姿，坐姿和趴姿再往上加 */
  resetHome() { for (const k of LEGS) Object.assign(this.home[k], { x: 0, y: 0, z: 0, pitch: 0 }); }

  /** 把世界座標的腳換成骨架要的位移 */
  pose(rig: Rig, dt: number) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), m = chase(11, dt);
    for (const k of LEGS) {
      const l = this.lift[k]; l.x += (l.tx - l.x) * m; l.y += (l.ty - l.y) * m; l.z += (l.tz - l.z) * m; l.tx = l.ty = l.tz = 0;
      const f = this.feet[k], r = rest(`${k}Ft`), dx = (f.x - this.x) / K, dz = (f.z - this.z) / K;
      rig.feet[k].set(dx * c - dz * s - r.x + l.x, (f.y - this.h) / K + this.home[k].y + l.y, dx * s + dz * c - r.z + l.z);
      rig.footPitch[k] = f.pitch + Math.min(0.9, l.y * 0.8);
    }
  }
}
