// 丟球模式：球拿在手上、滑出去、狗撿回來再回到手上。也管叫狗做動作的按鈕
import * as THREE from 'three';
import { CONFIG } from '../config';
import type { OrbitCam } from '../camera';
import { clamp, lerp } from '../core/util';
import type { Dog } from '../dog';
import { nearestFree } from '../yard/nav';
import { FENCE, LAWN } from '../yard/solids';
import type { Ball } from './ball';
import { BALL_R } from './physics';

/** 球在手上時離鏡頭多遠、畫面上半徑幾像素、離畫面底部幾像素 */
const DEPTH = 1.4, SIZE = 36, UP = 206;

export class Play {
  on = false;
  onChange: () => void = () => {};
  onThrow: () => void = () => {};
  /** 狗把球撿到一半被叫坐下，球還在外面 */
  private left = false;
  private wait = 0;
  private at = new THREE.Vector2(); private pull = new THREE.Vector2(); private holding = false;
  private track: { x: number; y: number; t: number }[] = [];
  private spot = new THREE.Vector3(); private shown = '';
  private seen: THREE.Vector3[] = []; private chest = new THREE.Vector3();

  constructor(private el: HTMLElement, private dogs: () => Dog[], private ball: Ball, private orbit: OrbitCam) {}

  get fetching() { return this.dogs().some((d) => d.cmd.fetch); }

  /** 叫狗做動作。sit、lie 再按一次就起來 */
  command(id: string, who: Dog[]) {
    const up = (id === 'sit' && who.every((d) => d.cmd.sit)) || (id === 'lie' && who.every((d) => d.cmd.lie && d.cmd.stay));
    for (const { cmd } of who) {
      // 撿到一半：球留在原地，下次按丟球再去撿
      if (cmd.fetch) { cmd.fetch = false; this.left = true; }
      cmd.act = null; cmd.all = false;
      if (id === 'sit') { cmd.sit = !up; cmd.lie = false; } else if (id === 'lie') { cmd.lie = cmd.stay = !up; cmd.sit = false; } else if (id === 'up') cmd.sit = cmd.lie = false; else cmd.act = id;
    }
    if (this.left && this.fetching) this.left = false; // 另一隻還在撿
    if (this.left && this.on) this.end();
  }
  toggle() { if (this.on) this.end(); else this.begin(); }

  private begin() {
    const all = this.dogs(), { walk, cmd } = all[0], { cam } = this.orbit;
    this.on = true; this.orbit.setPlay(true);
    // 你面前的位置：太靠邊就往院子中間挪，後面才有地方可以丟
    if (!cmd.base) cmd.base = nearestFree({ x: clamp(walk.x, -4, 4), z: clamp(walk.z, -0.5, 3) });
    const b = cmd.base, a = Math.atan2(cam.position.x - b.x, cam.position.z - b.z);
    all.forEach((d, i) => { if (i) d.cmd.base = nearestFree({ x: b.x + Math.cos(a) * 1.25 * i, z: b.z - Math.sin(a) * 1.25 * i }); });
    const again = this.left; this.left = false;
    for (const d of all) { d.cmd.lie = false; d.cmd.act = null; if (again) { d.cmd.sit = false; d.cmd.fetch = true; } }
    if (!again && !this.fetching) this.toHand(0.4);
  }
  private end() {
    const { ball } = this, w = this.dogs()[0].walk;
    this.on = false; this.holding = false; this.orbit.setPlay(false);
    if (!this.fetching) this.leave(); // 還在撿的話，撿回來才算結束
    if (ball.hold === 'hand') {
      const a = w.yaw + 0.9, p = nearestFree({ x: w.x + Math.sin(a) * 1.3, z: w.z + Math.cos(a) * 1.3 });
      ball.wantSize = 1; ball.take('free', { x: p.x, y: BALL_R, z: p.z }, 0.45);
    }
  }
  private leave() { for (const d of this.dogs()) d.cmd.base = null; }
  /** 狗離開院子。嘴裡有球就先掉下來 */
  gone(d: Dog) { if (this.ball.hold === 'mouth' && this.ball.owner === d.walk) { this.ball.take('free', this.ball.pos, 0.01); this.left = !this.dogs().some((x) => x !== d && x.cmd.fetch); } d.cmd.fetch = false; d.cmd.base = null; }

  /** 手上的球在畫面哪裡 */
  private hand() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.at.set(w / 2 + this.pull.x, h - (h < 500 ? 108 : Math.min(UP, h * 0.36)) + this.pull.y);
    const cam = this.orbit.cam, p = this.spot.set((this.at.x / w) * 2 - 1, 1 - (this.at.y / h) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
    const f = cam.getWorldDirection(this.chest).dot(p), ground = p.y < 0 ? -(cam.position.y - 0.05) / p.y : 99, d = Math.min(DEPTH / f, ground * 0.7);
    p.multiplyScalar(d).add(cam.position);
    this.ball.wantSize = (SIZE * d * f * Math.tan((cam.fov * Math.PI) / 360)) / (h / 2) / BALL_R;
    return p;
  }
  private toHand(seconds: number) { this.pull.set(0, 0); this.ball.take('hand', this.hand(), seconds); }

  over(x: number, y: number) {
    if (!this.on || this.ball.hold !== 'hand') return false;
    const r = this.el.getBoundingClientRect();
    return Math.hypot(x - r.left - this.at.x, y - r.top - this.at.y) < SIZE + 28;
  }
  /** 手指按下去。按到球就回傳 true */
  grab(x: number, y: number, t: number) {
    if (!this.over(x, y)) return false;
    this.holding = true; this.track = [{ x, y, t }]; this.start = { x: x - this.pull.x, y: y - this.pull.y };
    return true;
  }
  private start = { x: 0, y: 0 };
  drag(x: number, y: number, t: number) {
    if (!this.holding) return;
    this.track.push({ x, y, t }); while (this.track.length > 2 && t - this.track[0].t > 110) this.track.shift();
    this.pull.set(x - this.start.x, y - this.start.y);
  }
  /** 放開。ok 是正常放開；滑得太慢或往下就當作沒丟 */
  release(ok: boolean, now = 0) {
    if (!this.holding) return;
    this.holding = false;
    const a = this.track[0], b = this.track[this.track.length - 1], short = Math.min(this.el.clientWidth, this.el.clientHeight);
    // 停住才放開不算滑
    const dt = Math.max(0.016, (Math.max(b.t, now) - a.t) / 1000), up = (a.y - b.y) / short / dt, side = (b.x - a.x) / short / dt;
    if (!ok || a.y - b.y < 12 || up < 0.35) return;
    this.throw(Math.atan2(side, up), Math.hypot(up, side) / CONFIG.ball.fullSwipe);
  }

  /** angle 是偏右幾弧度，power 是 0 到 1 的力道 */
  throw(angle: number, power: number) {
    const { ball, orbit } = this, C = CONFIG.ball;
    if (ball.hold !== 'hand') return;
    const cam = orbit.cam, f = cam.getWorldDirection(this.chest), a = Math.atan2(f.x, f.z) - clamp(angle, -1.2, 1.2) * 0.8;
    const from = { x: clamp(ball.body.x, FENCE.x0 + 0.4, FENCE.x1 - 0.4), y: clamp(ball.body.y, 0.5, 1.6), z: clamp(ball.body.z, -4, FENCE.z1 - 0.4) };
    if (from.z < -3.5 && from.x < -1) from.z = -3.5; // 站在房子那邊時，從露台前面丟
    // 落地後還會滾一段，所以落點抓近一點；超出院子就縮回來
    const sx = Math.sin(a), sz = Math.cos(a); let d = lerp(C.near, C.far, clamp(power, 0, 1)) * 0.72;
    const wall = (p: number, v: number, lo: number, hi: number) => { if (Math.abs(v) > 1e-3) d = Math.min(d, Math.max(0.8, ((v > 0 ? hi : lo) - p) / v)); };
    wall(from.x, sx, LAWN.x0 + 0.6, LAWN.x1 - 0.6); wall(from.z, sz, LAWN.z0 + 0.6, LAWN.z1 - 0.6);
    const T = 0.62 + d * 0.065;
    ball.take('free', from, 0.3); ball.wantSize = 1;
    Object.assign(ball.body, { vx: (sx * d) / T, vz: (sz * d) / T, vy: (BALL_R - from.y) / T + (C.gravity * T) / 2 });
    this.pull.set(0, 0);
    ball.owner = null;
    for (const { cmd } of this.dogs()) { cmd.sit = cmd.lie = false; cmd.act = null; cmd.fetch = true; }
    this.onThrow();
  }

  /** 鏡頭要顧到的東西 */
  watch() {
    this.seen.length = 0;
    const all = this.dogs(), busy = this.on && this.fetching;
    if (busy || all.length > 1) all.forEach((d, i) => { if (!busy || d.cmd.fetch) this.seen.push((this.chests[i] ??= new THREE.Vector3()).copy(d.root.position).setY(0.7)); });
    if (busy && this.ball.hold === 'free') this.seen.push(this.ball.pos);
    return this.seen;
  }
  private chests: THREE.Vector3[] = [];

  update(dt: number) {
    const { ball } = this, all = this.dogs();
    // 球被別隻咬走了，沒搶到的就回來
    if (ball.hold === 'mouth') for (const d of all) if (d.walk !== ball.owner) d.cmd.fetch = false;
    const busy = this.fetching;
    if (!busy && !this.left && ball.hold === 'free' && this.on) { this.wait += dt; if (this.wait > 0.35) this.toHand(0.5); } else this.wait = 0;
    if (!this.on && !busy) this.leave();
    if (ball.hold === 'hand') { if (!this.holding) this.pull.multiplyScalar(Math.exp(-12 * dt)); ball.carry(this.hand()); } else ball.wantSize = 1;
    const now = `${this.on}${ball.hold}` + all.map((d) => `${d.cmd.sit}${d.cmd.lie && d.cmd.stay}`).join();
    if (now !== this.shown) { this.shown = now; this.onChange(); }
  }
}
