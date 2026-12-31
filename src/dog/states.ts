// 狗會做的事。站著、被摸、甩頭可以坐著或趴著做；閒晃、聞草、追球、叼回來會移動
import { CONFIG } from '../config';
import { intercept } from '../ball/physics';
import { clamp, smooth } from '../core/util';
import { type Pt, SURE, nearestFree, standFor } from '../yard/nav';
import type { State, World } from './machine';
import type { Pose } from './rig';

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z);
/** 有命令要做就回傳該換去哪個狀態 */
function duty(w: World): string | void {
  const { cmd, walk, ball } = w;
  if (cmd.sit) return;
  if (cmd.fetch) return ball.hold === 'mouth' ? 'carry' : 'watch';
  if (cmd.base && w.sit < 0.05 && !w.touch.on && (dist(walk, cmd.base) > 0.6 || Math.abs(w.camYaw) > 1.1)) return 'come';
}

const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
let bored = 6, last = '';
/** 閒下來要做什麼，不會連續做同一件 */
function idea(w: World) {
  const I = CONFIG.idle, list = (w.sit > 0.05 ? [['shake', I.shake]] : [['wander', I.wander], ['sniff', I.sniff], ['lie', I.lie], ['shake', I.shake]]) as [string, number][];
  const pool = list.length > 1 ? list.filter(([n]) => n !== last) : list; let r = Math.random() * pool.reduce((s, [, k]) => s + k, 0);
  for (const [n, k] of pool) if ((r -= k) < 0) return (last = n);
}

/** 站著：重心慢慢左右換，看著鏡頭 */
const stand: State = {
  name: 'stand', sit: true, idle: true,
  enter() { bored = between(CONFIG.idle.wait); },
  update(w, p, e) {
    const next = duty(w); if (next) return next;
    if (w.ball.hold === 'hand') { e.ball = true; e.wag = 0.3; } // 球在你手上，盯著看
    p.x = Math.sin(w.time * 0.37) * 0.035; p.roll = Math.sin(w.time * 0.37) * 0.018;
    p.headR = Math.sin(w.time * 0.23 + 1) * 0.05;
    p.neckP = Math.sin(w.time * 0.31) * 0.03;
    if (w.touch.on) return 'pet';
    if (w.cmd.base || w.touch.joy > 0) return; // 等你丟球，不亂跑
    if ((bored -= w.dt) > 0) return;
    bored = between(CONFIG.idle.wait);
    if (w.cmd.lie) { w.cmd.lie = false; return; }
    const todo = idea(w);
    if (todo === 'lie') { w.cmd.lie = true; bored = between(CONFIG.idle.lieFor); } else return todo;
  },
};

let joyful = false;
const pet: State = {
  name: 'pet', sit: true, enter() { joyful = false; },
  speed: { headP: 13, headR: 13, headY: 11, neckP: 12, neckY: 11, neckR: 11, squash: 16, headUp: 12, earL: 14, earR: 14, earOut: 14, y: 11, bend: 11, side: 9, chest: 10 },
  update(w, p, e, t) {
    const { touch: h } = w, next = w.cmd.fetch && duty(w), push = CONFIG.pet.push, on = h.on ? 1 : smooth(0, 0.6, h.joy) * 0.55, j = h.joy;
    if (next) return next;
    e.wag = Math.max(j, h.on ? 0.12 : 0);
    if (h.zone === 'head') {
      // 頭往手的方向頂，耳朵貼後面，脖子伸長
      e.look = 0.45;
      const nuzzle = Math.sin(t * 5.2) * 0.05 * h.speed;
      p.headR = -h.x * push * 0.9 * on + nuzzle; p.neckR = -h.x * push * 0.55 * on;
      p.headY = h.x * push * 0.35 * on;
      p.headP = (-0.1 - h.y * push * 0.45) * on; p.neckP = (-0.06 + h.y * 0.05) * on;
      p.headUp = 0.05 * on; p.squash = h.on ? 0.028 + 0.012 * h.speed : 0;
      p.earL = p.earR = 0.75 * on + j * 0.15; p.earOut = 0.22 * on;
      p.y = -0.03 * on; p.pitch = 0.03 * j;
      p.x = h.x * 0.06 * on;
    } else if (h.zone === 'chin') {
      // 下巴抬高、往前伸、頭歪一邊，享受到不動，尾巴慢慢搖
      e.look = 0.12; e.wag *= 0.45;
      p.headP = -0.34 * on; p.neckP = -0.14 * on; p.headUp = 0.07 * on;
      p.headR = (h.x * 0.2 + Math.sin(t * 1.7) * 0.07) * on; p.headY = -h.x * 0.12 * on;
      p.earL = p.earR = 0.32 * on; p.earOut = 0.5 * on;
      p.chest = -0.05 * on; p.z = 0.06 * on; p.y = -0.02 * on;
    } else {
      // 背往下沉、屁股翹起來、回頭看手
      e.look = 0.2; e.wag *= 1.1;
      p.bend = (0.16 + 0.05 * Math.sin(t * 4) * h.speed) * on; p.y = (-0.07 + 0.07 * smooth(0, -1, h.y)) * on; p.pitch = 0.09 * on;
      p.side = h.x * 0.14 * on; p.x = h.x * 0.07 * on; p.roll = -h.x * 0.05 * on;
      const toYou = clamp(h.x * 0.5 + Math.sin(w.camYaw) * 0.9, -1, 1);
      p.neckY = toYou * 0.4 * on; p.headY = toYou * 0.42 * on; p.neckP = 0.05 * on; p.headR = -h.x * 0.14 * on;
      p.earL = p.earR = 0.42 * on; p.earOut = 0.3 * on;
      p.tailP = 0.5 * on;
    }
    if (j > 0.6) joyful = true;
    if (!h.on && j < (joyful ? 0.25 : 0.03)) return joyful ? 'shake' : 'stand'; // 摸得很開心，停手後會甩一下
  },
};

/** 大力甩頭：整顆頭往兩邊倒，耳朵甩開，身體跟著扭，甩到最後慢下來 */
const shake: State = {
  name: 'shake', sit: true,
  speed: { headR: 40, headY: 36, headP: 14, neckR: 36, neckP: 12, earL: 34, earR: 34, earOut: 30, roll: 26, twist: 26, yaw: 20, x: 20, y: 12, tailY: 24 },
  update(w, p, e, t) {
    if (t > 0.25 && w.cmd.fetch) return duty(w) || 'stand';
    const size = CONFIG.idle.shakeSize, a = smooth(0.12, 0.4, t) * (1 - smooth(1.25, 1.95, t)), ph = 19 * t - 2.2 * t * t, s = Math.sin(ph), late = Math.sin(ph - 0.9), up = 1 - w.sit * 0.7;
    e.look = 0.5 * (1 - a) + 0.05;
    p.headR = s * size * a; p.neckR = s * 0.4 * a; p.headY = Math.cos(ph) * 0.4 * a;
    p.neckP = 0.24 * a; p.headP = 0.1 * a; p.y = -0.12 * a * up;
    p.twist = late * 0.22 * a * up; p.roll = -s * 0.12 * a * up; p.yaw = late * 0.07 * a * up; p.x = -s * 0.05 * a * up;
    p.earL = 0.6 * a * (1 + late); p.earR = 0.6 * a * (1 - late); p.earOut = 0.75 * a;
    p.tailY = late * 0.7 * a;
    e.wag = smooth(1.7, 2.1, t) * 0.5;
    if (t > 2.7) return w.touch.on ? 'pet' : 'stand';
  },
};

/** 自己在做事時，玩家有什麼要牠做的 */
const called = (w: World) => (w.cmd.sit ? 'halt' : w.cmd.fetch ? 'watch' : w.cmd.base ? 'come' : w.touch.on ? 'pet' : undefined);
/** 找一個走得到、離現在 near 到 far 公尺的地方 */
function spot(w: World, near: number, far: number, spread: number): Pt {
  for (let i = 0; i < 12; i++) {
    const a = w.walk.yaw + (Math.random() * 2 - 1) * spread, d = near + Math.random() * (far - near), p = { x: w.walk.x + Math.sin(a) * d, z: w.walk.z + Math.cos(a) * d };
    const q = nearestFree(p); if (dist(p, q) < 0.05) return q;
  }
  return nearestFree({ x: Math.random() * 4 - 2, z: Math.random() * 3 });
}

let place: Pt = { x: 0, z: 0 }, picked = false;
/** 閒晃：慢慢走去院子裡某個地方，邊走邊看 */
const wander: State = {
  name: 'wander', idle: true, enter() { picked = false; },
  update(w, p, e, t) {
    const c = called(w); if (c) return c;
    if (!picked) { place = spot(w, 1.8, 4.5, 2.4); picked = true; }
    e.look = 0.25; e.wag = 0.12;
    p.headY = Math.sin(t * 0.9) * 0.3; p.neckP = 0.06;
    if (w.walk.goTo(place, CONFIG.idle.stroll) < 0.15 || t > 14) return Math.random() < 0.45 ? 'sniff' : 'stand';
  },
};

/** 聞草：鼻子貼著地，左右聞，慢慢往前挪 */
const sniff: State = {
  name: 'sniff', idle: true, speed: { neckP: 7, headP: 7, y: 6, neckY: 8, headY: 8 }, enter() { picked = false; },
  update(w, p, e, t) {
    const c = called(w); if (c) return c;
    if (!picked) { place = spot(w, 0.7, 1.4, 0.8); picked = true; }
    const a = smooth(0, 0.7, t) * (1 - smooth(5.6, 6.2, t));
    e.look = 0; e.wag = 0.2 * a;
    bow(p, 0.9 * a); // 跟咬球一樣低頭，但是慢慢來
    p.neckY = Math.sin(t * 1.5) * 0.28 * a; p.headY = Math.sin(t * 1.5 + 0.6) * 0.15 * a;
    p.headP += Math.sin(t * 15) * 0.025 * a; // 鼻子一抽一抽
    if (t > 1.4 && t < 5 && Math.sin(t * 1.3) > -0.2) w.walk.goTo(place, 0.35);
    if (t > 6.4) return 'stand';
  },
};

/** 低頭碰到地上的球。a 是低到什麼程度 */
export function bow(p: Pose, a: number) {
  p.y -= 0.3 * a; p.pitch += 0.2 * a; p.bend += 0.12 * a; p.z -= 0.08 * a;
  p.neckP += 0.72 * a; p.headP += 0.28 * a; p.tailP += 0.35 * a;
}
const BOW = { neckP: 15, headP: 15, y: 13, pitch: 13, bend: 13, z: 13 };
const toward = (w: World, p: Pt) => Math.atan2(p.x - w.walk.x, p.z - w.walk.z);

/** 走回你面前，轉過來看你 */
const come: State = {
  name: 'come',
  update(w, _p, e) {
    if (w.cmd.sit || !w.cmd.base) return 'halt';
    if (w.cmd.fetch) return 'watch';
    e.wag = 0.25; e.ball = w.ball.hold === 'hand';
    if (dist(w.walk, w.cmd.base) > 0.12 && w.walk.goTo(w.cmd.base, 1.5) > 0) return;
    if (w.walk.face(w.toCam) < 0.12) return 'stand';
  },
};

/** 球丟出去了：先盯著，身體壓低準備衝 */
const watch: State = {
  name: 'watch',
  update(w, p, e, t) {
    if (w.cmd.sit) return 'halt';
    e.ball = true; e.wag = 0.35;
    p.y = -0.1; p.pitch = 0.04; p.earL = p.earR = -0.1;
    if (t > CONFIG.move.react && w.sit < 0.3) return 'chase';
  },
};

let goal: Pt = { x: 0, z: 0 }, plan = 0;
/** 追球：先算球會到哪裡，跑去那裡等 */
const chase: State = {
  name: 'chase',
  enter() { plan = 0; },
  update(w, _p, e, t) {
    if (w.cmd.sit) return 'halt';
    const { walk, ball } = w, b = ball.body;
    if (ball.hold !== 'free') return 'stand';
    e.ball = true;
    if ((plan -= w.dt) <= 0) {
      const at = ball.speed < 0.05 ? b : intercept(b, walk.x, walk.z, CONFIG.move.run * 0.8, w.reach);
      goal = [w.reach, w.reach - 0.12, w.reach + 0.12, w.reach + 0.25, SURE].reduce<Pt | null>((s, d) => s ?? standFor(at, walk, d), null) ?? nearestFree(at);
      plan = ball.speed < 0.05 ? 0.5 : 0.15;
    }
    const d = dist(walk, b), low = b.y < 0.5 && Math.hypot(b.vx, b.vz) < 1.6;
    // 球就在嘴巴前面，直接低頭咬
    if (low && Math.abs(d - w.reach) < 0.28 && walk.speed < 1.5) return 'pick';
    const left = walk.goTo(goal, CONFIG.move.run);
    if (left < 0.08) { walk.face(toward(w, b)); if (low && (d < w.reach + 0.45 || t > 15)) return 'pick'; }
  },
};

/** 低頭咬球 */
const pick: State = {
  name: 'pick', speed: BOW,
  update(w, p, e, t) {
    if (w.cmd.sit) return 'halt';
    const { walk, ball } = w, b = ball.body, held = ball.hold === 'mouth';
    e.look = 0; e.wag = 0.4;
    if (!held) {
      const off = walk.face(toward(w, b)), k = Math.exp(-9 * w.dt); b.vx *= k; b.vz *= k;
      if (dist(walk, b) > w.reach + 0.6 && t < 1) return 'chase';
      if (t > 0.42 && (off < 0.2 || t > 1.5)) { ball.take('mouth', w.mouth, 0.16); caught = t; }
    } else if (t > caught + 0.12) return 'carry';
    bow(p, smooth(0, 0.3, t));
  },
};
let caught = 0;

/** 叼著球跑回你面前。頭抬高，很得意 */
const carry: State = {
  name: 'carry',
  update(w, p, e) {
    if (w.cmd.sit) return 'halt';
    if (w.ball.hold !== 'mouth') return 'stand';
    e.look = 0.15; e.wag = 0.45; p.headP = -0.08; p.neckP = -0.08;
    const base = w.cmd.base;
    if (base && dist(w.walk, base) > 0.12 && w.walk.goTo(base, CONFIG.move.trot) > 0) return;
    e.look = 0.6;
    if (w.walk.face(w.toCam) < 0.12 && w.walk.settled) return 'drop';
  },
};

/** 放下球，然後坐好等你再丟 */
const drop: State = {
  name: 'drop', speed: BOW,
  update(w, p, e, t) {
    if (w.cmd.sit) return 'halt';
    e.look = 0; e.wag = 0.4;
    bow(p, smooth(0, 0.3, t) * (1 - smooth(0.5, 0.75, t)));
    if (t > 0.42 && w.ball.hold === 'mouth') w.ball.take('free', w.ball.pos, 0.01);
    if (t > 0.6) { w.cmd.fetch = false; w.cmd.sit = true; return 'stand'; }
  },
};

/** 被叫坐下：先減速停好。嘴裡有球就掉在原地 */
const halt: State = {
  name: 'halt',
  update(w, p, _e, t) {
    if (w.ball.hold === 'mouth') w.ball.take('free', w.ball.pos, 0.01);
    p.pitch = -0.05 * smooth(0.3, 2, w.walk.speed); p.y = -0.06;
    if (!w.cmd.sit || w.walk.settled || t > 3) return 'stand';
  },
};

export const STATES = [stand, pet, shake, wander, sniff, come, watch, chase, pick, carry, drop, halt];
