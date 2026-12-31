// 障礙賽：手指畫路線，狗照著跑。桿子跳歪會掉（加 2 秒），漏掉障礙加 5 秒，記最佳時間
import * as THREE from 'three';
import type { OrbitCam } from '../camera';
import { clamp, smooth } from '../core/util';
import type { Dog } from '../dog';
import type { Extra, World } from '../dog/machine';
import type { Pose } from '../dog/rig';
import type { Fx } from '../fx';
import { CONFIG } from '../config';
import { ARENA, COURSES, type Course, type Jump, type P2, buildArena, buildCourse } from './arena';
import type { Stage, View } from './index';
import { panel } from './panel';

const KEY = 'frenchie:best', GAP = 0.12, DOTS = 520;
const len = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function loadBest(): Record<string, number> { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }

interface Route { pts: P2[]; /** 每個點最多跑多快 */ top: number[]; hops: { i: number; jump: Jump; miss: boolean }[]; missed: number }

/** 線上每隔 GAP 放一個點 */
function even(line: P2[]): P2[] {
  const out: P2[] = [line[0]]; let last = line[0];
  for (const p of line.slice(1)) for (let d = len(last, p); d >= GAP; d = len(last, p)) { last = [last[0] + ((p[0] - last[0]) * GAP) / d, last[1] + ((p[1] - last[1]) * GAP) / d]; out.push(last); }
  return out;
}
/** 把手畫的線整理成跑得動的路線：線畫到隧道、繞桿、斜坡就照著它的中線走完 */
export function plan(drawn: P2[], c: Course): Route {
  let pts = even(drawn).map((p) => ({ p, lock: false, top: CONFIG.course.speed })); const done = new Set<number>();
  for (const g of c.guides) {
    const line = even(g.line), dist = (p: P2) => Math.min(...line.map((q) => len(p, q))), out: typeof pts = [], long = (line.length * 2.2); let last = -1e9;
    for (let i = 0; i < pts.length; i++) {
      const on = !pts[i].lock && dist(pts[i].p) < g.near;
      // 線切過彎角會碰到好幾次，短時間內都算同一次，只走一趟
      if (on && i - last > long) { const back = len(pts[i].p, line[line.length - 1]) < len(pts[i].p, line[0]); done.add(g.id); for (const p of back ? [...line].reverse() : line) out.push({ p, lock: true, top: g.speed }); }
      if (on) { while (last > 0 && i - last <= long && out.length && !out[out.length - 1].lock) out.pop(); last = i; } else out.push(pts[i]);
    }
    pts = out;
  }
  // 接起來的地方補點，手抖的地方抹平
  const full: typeof pts = [pts[0]];
  for (const q of pts.slice(1)) { const a = full[full.length - 1], d = len(a.p, q.p), n = Math.floor(d / GAP); for (let k = 1; k < n; k++) full.push({ p: [a.p[0] + ((q.p[0] - a.p[0]) * k) / n, a.p[1] + ((q.p[1] - a.p[1]) * k) / n], lock: false, top: q.top }); if (d > 0.03) full.push(q); }
  for (let r = 0; r < 14; r++) { const old = full.map((q) => q.p); for (let i = 1; i < full.length - 1; i++) if (!full[i].lock) full[i].p = [(old[i - 1][0] + old[i][0] * 2 + old[i + 1][0]) / 4, (old[i - 1][1] + old[i][1] * 2 + old[i + 1][1]) / 4]; }
  const hops: Route['hops'] = [];
  for (const j of c.jumps) for (let i = 1; i < full.length; i++) {
    const [ax, az] = full[i - 1].p, [bx, bz] = full[i].p, a = (ax - j.x) * j.dx + (az - j.z) * j.dz, b = (bx - j.x) * j.dx + (bz - j.z) * j.dz;
    if (a * b > 0 || a === b) continue;
    const side = Math.abs(-(bx - j.x) * j.dz + (bz - j.z) * j.dx); if (side > 1) continue;
    const p = full[Math.max(0, i - 4)].p, q = full[Math.min(full.length - 1, i + 4)].p, straight = Math.abs((q[0] - p[0]) * j.dx + (q[1] - p[1]) * j.dz) / (len(p, q) || 1);
    hops.push({ i, jump: j, miss: side > CONFIG.course.offCentre || straight < Math.cos((CONFIG.course.offAngle * Math.PI) / 180) }); done.add(j.id); break;
  }
  return { pts: full.map((q) => q.p), top: full.map((q) => q.top), hops, missed: c.count - done.size };
}

export class Race implements Stage {
  inside = false; root = new THREE.Group(); view: View = { eye: new THREE.Vector3(), look: new THREE.Vector3(), speed: 4 };
  private arena = buildArena(); private built: Course[] = []; private n = 0; private best = loadBest();
  private dog!: Dog; private leave: () => void = () => {};
  private step: 'draw' | 'ready' | 'run' | 'done' = 'draw'; private line: P2[] | null = null; private route: Route | null = null;
  private i = 0; private stuck = 0; private clock = 0; private lost = 0; private time = 0; private flash = 0; private cheer = 0;
  private dots: THREE.InstancedMesh; private m = new THREE.Matrix4(); private ray = new THREE.Raycaster();

  constructor(private canvas: HTMLElement, private orbit: OrbitCam, private fx: Fx) {
    this.dots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 12), new THREE.MeshBasicMaterial({ color: '#ffd21f', toneMapped: false }), DOTS); this.dots.frustumCulled = false; this.dots.count = 0;
    this.root.add(this.arena.root, this.dots); this.pick(0);
  }
  private get course() { return this.built[this.n]; }
  private pick(n: number) { if (this.built[this.n]) this.root.remove(this.course.root); this.n = n; this.built[n] ??= buildCourse(n); this.root.add(this.course.root); }
  ground(x: number, z: number) { return this.course.ground(x, z); }

  start(dog: Dog, leave: () => void) { this.dog = dog; this.leave = leave; dog.cmd.script = (w, p, e) => this.act(w, p, e); this.redraw(); this.watch(0); }
  stop() { this.line = null; this.step = 'draw'; }

  /** 回到起點重新畫 */
  private redraw() { this.route = null; this.line = null; this.reset(); this.step = 'draw'; this.show([]); this.bar(); }
  private reset() {
    const [x, z] = COURSES[this.n].start; this.dog.place(x, z, Math.PI / 2 - (this.n === 2 ? -0.7 : 0)); this.i = 0; this.stuck = this.clock = this.lost = this.flash = this.cheer = 0;
    for (const j of this.course.jumps) { j.fell = -1; j.bar.position.set(0, 0.36, 0); j.bar.rotation.set(0, 0, 0); }
    panel.clock(null); panel.note(null);
  }
  private bar() {
    const b = this.best[this.n], title = `${COURSES[this.n].name}${b ? `，最佳 ${b.toFixed(1)} 秒` : ''}`;
    const out = { id: 'leave', text: '離開', act: this.leave }, again = { id: 'redraw', text: '重畫', act: () => this.redraw() }, next = { id: 'next', text: '換關卡', act: () => { this.pick((this.n + 1) % COURSES.length); this.redraw(); } };
    const run = { id: 'run', text: '開跑', red: true, act: () => { this.reset(); this.step = 'run'; panel.say(''); this.bar(); } };
    if (this.step === 'draw') { panel.say(`${title}\n從起點畫一條線到終點，每個號碼都要經過`); panel.buttons([next, out]); }
    else if (this.step === 'ready') { panel.say(this.route!.missed ? `還漏掉 ${this.route!.missed} 個障礙，每個加 5 秒` : '每個障礙都有經過，可以開跑'); panel.buttons([again, run, out]); }
    else if (this.step === 'run') panel.buttons([{ ...again, text: '停下來' }, out]);
    else panel.buttons([{ ...run, text: '再跑一次' }, again, next, out]);
  }

  // 畫線
  private spot(x: number, y: number): P2 | null {
    const b = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.orbit.cam);
    const { origin: o, direction: d } = this.ray.ray; if (d.y > -0.01) return null; const k = -o.y / d.y;
    return [clamp(o.x + d.x * k, -ARENA.x + 0.7, ARENA.x - 0.7), clamp(o.z + d.z * k, -ARENA.z + 0.7, ARENA.z - 0.7)];
  }
  down(x: number, y: number) { if (this.step !== 'draw' && this.step !== 'ready') return; const p = this.spot(x, y); if (p) this.line = [COURSES[this.n].start, p]; }
  move(x: number, y: number) { if (!this.line) return; const p = this.spot(x, y); if (p && len(p, this.line[this.line.length - 1]) > 0.08) { this.line.push(p); this.show(even(this.line)); } }
  up() {
    const l = this.line; this.line = null; if (!l) return;
    let d = 0; for (let i = 2; i < l.length; i++) d += len(l[i - 1], l[i]);
    if (d < 1.5) { this.show(this.route?.pts ?? []); return; } // 只是碰到
    this.route = plan([...l, COURSES[this.n].end], this.course); this.show(this.route.pts); this.step = 'ready'; this.bar();
  }
  private show(p: P2[]) {
    const s = Math.max(2, Math.ceil(p.length / DOTS)), n = Math.ceil(p.length / s); this.dots.count = n;
    for (let i = 0; i < n; i++) { const [x, z] = p[i * s]; this.dots.setMatrixAt(i, this.m.makeTranslation(x, this.course.ground(x, z) + 0.03, z)); }
    this.dots.instanceMatrix.needsUpdate = true;
  }

  private act(w: World, p: Pose, e: Extra) {
    const { walk } = w, r = this.route;
    if (this.step !== 'run' || !r) { e.look = 0.6; e.wag = this.step === 'done' ? 1 : 0.5; if (this.step === 'done') p.headP = -0.1; walk.hop = 0; return; }
    e.look = 0; const { pts } = r, last = pts.length - 1, here: P2 = [walk.x, walk.z];
    // 跑到路線的哪裡了：只往前找
    let at = this.i, near = 1e9; for (let k = this.i; k <= Math.min(last, this.i + 7); k++) { const d = len(pts[k], here); if (d < near) { near = d; at = k; } }
    this.stuck = at === this.i ? this.stuck + w.dt : 0; if (this.stuck > 0.6) { at = Math.min(last, at + 3); this.stuck = 0.3; }
    this.i = at;
    // 前面轉得越急就越慢
    const a = pts[Math.min(last, at + 5)], b = pts[Math.min(last, at + 11)], turn = Math.abs(Math.atan2(Math.sin(Math.atan2(b[0] - a[0], b[1] - a[1]) - walk.yaw), Math.cos(Math.atan2(b[0] - a[0], b[1] - a[1]) - walk.yaw)));
    const top = Math.min(r.top[at], r.top[Math.min(last, at + 6)], CONFIG.course.speed * (1 - 0.45 * smooth(0.3, 1.5, turn))), goal: P2 = at + 5 > last ? [pts[last][0] + (pts[last][0] - pts[last - 3][0]), pts[last][1] + (pts[last][1] - pts[last - 3][1])] : a;
    walk.drive(Math.atan2(goal[0] - here[0], goal[1] - here[1]), top);
    // 斜坡上身體跟著斜
    const s = Math.sin(walk.yaw), c = Math.cos(walk.yaw), g = (d: number) => this.course.ground(walk.x + s * d, walk.z + c * d), slope = (g(0.45) - g(-0.45)) / 0.9; p.pitch -= slope * 0.75; p.neckP += slope * 0.3;
    // 跳欄
    let j = 0, hop: Route['hops'][number] | null = null;
    for (const h of r.hops) { const d = (walk.x - h.jump.x) * h.jump.dx + (walk.z - h.jump.z) * h.jump.dz, close = Math.abs(this.i - h.i) * GAP < 1.4 ? 1 - Math.abs(d) / 0.85 : 0; if (close > j) { j = close; hop = h; } if (h.miss && h.jump.fell < 0 && this.i >= h.i - 1) { h.jump.fell = 0; this.lost += 2; this.flash = 1.4; panel.note('掉桿，加 2 秒'); } }
    if (hop) { const before = this.i < hop.i; p.pitch += (before ? -0.22 : 0.18) * smooth(0, 0.4, j); for (const k of ['fl', 'fr'] as const) walk.raise(k, 0, 0.5 * j, 0.25 * j); for (const k of ['hl', 'hr'] as const) walk.raise(k, 0, 0.45 * j, -0.35 * j); }
    walk.hop = j > 0 ? Math.sin((j * Math.PI) / 2) * (hop!.miss ? 0.27 : 0.44) : 0;
    if (at >= last - 1) this.finish();
  }
  private finish() {
    this.step = 'done'; const lost = this.route!.missed * 5, total = this.clock + this.lost + lost, old = this.best[this.n], record = !old || total < old;
    if (record) { this.best[this.n] = total; try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch (e) { console.warn('最佳時間存不起來', e); } }
    this.cheer = 4; this.flash = 0; panel.clock(total.toFixed(1)); panel.say(`${record && old ? '破紀錄' : '跑完了'}，最佳 ${this.best[this.n].toFixed(1)} 秒`);
    const bits = [this.lost ? `掉桿 ${this.lost / 2} 支，加 ${this.lost} 秒` : '', lost ? `漏掉 ${lost / 5} 個障礙，加 ${lost} 秒` : ''].filter(Boolean).join('\n'); panel.note(bits || '全部過關，沒有扣分'); this.bar();
    const c = ['#d3281f', '#f2b51d', '#2f6fb5', '#f6f5f1'], [x, z] = COURSES[this.n].end; for (let i = 0; i < 70; i++) this.fx.spawn({ x, y: 2, z: z + (Math.random() - 0.5) * 2 }, (Math.random() - 0.5) * 4, 2 + Math.random() * 3.5, (Math.random() - 0.5) * 4, 0.025 + Math.random() * 0.025, c[i % 4], 1.6);
  }

  /** 畫線時從高處看整個場地，直的螢幕就轉成直的看；跑的時候跟著狗 */
  private watch(dt: number) {
    const { cam } = this.orbit, v = this.view, w = this.dog.walk, tall = cam.aspect < 1;
    if (this.step === 'draw' || this.step === 'ready') {
      const h = Math.tan((cam.fov * Math.PI) / 360), X = ARENA.x + 0.3, Z = ARENA.z + 0.3;
      // 從低往高退，退到四個角都看得到
      const dir = tall ? new THREE.Vector3(-0.36, 1, 0).normalize() : new THREE.Vector3(0, 1, 0.52).normalize(), f = dir.clone().negate(), side = tall ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), up = side.clone().cross(f).normalize(), look = tall ? new THREE.Vector3(-0.3, 0, 0) : new THREE.Vector3(0, 0, 0.4);
      const room = innerHeight < 500 ? 0.72 : tall ? 0.8 : 0.78; let d = 5;
      for (const x of [-X, X]) for (const z of [-Z, Z]) { const p = new THREE.Vector3(x, 0, z).sub(look), k = p.dot(f); d = Math.max(d, Math.abs(p.dot(side)) / (h * cam.aspect * 0.97) - k, Math.abs(p.dot(up)) / (h * room) - k); }
      v.look.copy(look); v.eye.copy(look).addScaledVector(dir, d); v.speed = 4;
    } else {
      const d = Math.max(5.4, 4.2 / Math.min(1, cam.aspect)); v.look.set(w.x + 0.3, 0.75, w.z); v.eye.set(w.x + d * 0.5, 0.75 + d * 0.36, w.z + d * 0.8); v.speed = this.time < 0.6 ? 5 : 9;
    }
    this.time = this.step === 'run' ? this.time + dt : 0;
  }

  update(dt: number) {
    if (this.step === 'run') { this.clock += dt; panel.clock((this.clock + this.lost).toFixed(1)); if (this.clock > 90) this.finish(); }
    if (this.flash > 0 && (this.flash -= dt) <= 0) panel.note(null);
    for (const j of this.course.jumps) if (j.fell >= 0) { j.fell += dt; const u = j.fell; j.bar.position.set(Math.min(0.7, u * 1.3), Math.max(0.05, 0.36 - 4.9 * u * u), 0); j.bar.rotation.set(0, Math.min(0.5, u), Math.min(3, u * 5)); }
    // 繞桿有彈性，被身體推開再彈回來
    const w = this.dog.walk; for (const p of this.course.poles) { let k = 0, a = 0, b = 0; for (const o of [-0.3, 0.1, 0.5]) { const x = p.x - w.x - Math.sin(w.yaw) * o, z = p.z - w.z - Math.cos(w.yaw) * o, l = Math.hypot(x, z) || 1, g = 0.45 - l; if (g > k) { k = g; a = x / l; b = z / l; } } p.tilt += (k - p.tilt) * Math.min(1, dt * 14); if (k) { p.g.userData.a = a; p.g.userData.b = b; } p.g.rotation.set((p.g.userData.b ?? 0) * p.tilt, 0, -(p.g.userData.a ?? 0) * p.tilt); }
    this.cheer = Math.max(0, this.cheer - dt); this.arena.crowd.position.y = this.cheer ? Math.abs(Math.sin(this.cheer * 8)) * 0.16 * Math.min(1, this.cheer) : 0;
    this.watch(dt);
  }
}
