// 狗會做的事。每隻狗自己一套（createStates），才不會互相搶記憶。站著、被摸、甩頭可以坐著或趴著做；閒晃、聞草、追球、叼回來會移動
import { CONFIG } from '../config';
import { intercept } from '../ball/physics';
import { clamp, smooth } from '../core/util';
import { type Pt, SURE, nearestFree, standFor } from '../yard/nav';
import type { State, World } from './machine';
import type { Pose } from './rig';

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z);
/** 按鈕叫得動的動作。pose 是要先站好、先坐好，還是怎樣都行。加一個動作就多寫一筆，再寫同名的 State */
export const ACTIONS: { id: string; name: string; pose: 'stand' | 'sit' | 'any'; pair?: boolean }[] = [
  { id: 'shake', name: '大力搖頭', pose: 'any' }, { id: 'nope', name: '小力搖頭', pose: 'any' },
  { id: 'poop', name: '拉屎', pose: 'stand' }, { id: 'pee', name: '尿尿', pose: 'stand' }, { id: 'bark', name: '叫一聲', pose: 'any' }, { id: 'howl', name: '嚎叫', pose: 'any' },
  { id: 'paw', name: '握手', pose: 'sit' }, { id: 'spin', name: '轉圈', pose: 'stand' }, { id: 'stretch', name: '伸懶腰', pose: 'stand' },
  { id: 'mud', name: '玩泥巴', pose: 'stand' }, { id: 'invite', name: '你追我跑', pose: 'stand', pair: true },
];
/** 開始做按鈕叫的動作。空字串是還在換姿勢，再等一下 */
function begin(w: World): string {
  const { cmd } = w, a = ACTIONS.find((x) => x.id === cmd.act);
  if (!a) { cmd.act = null; return ''; }
  if (a.pose === 'stand') { cmd.sit = cmd.lie = false; if (w.sit > 0.06) return ''; }
  if (a.pose === 'sit') { cmd.sit = true; cmd.lie = false; if (w.sit < 0.98) return ''; }
  cmd.act = null; return a.id;
}
/** 有命令要做就回傳該換去哪個狀態，空字串是原地等 */
function duty(w: World): string | void {
  const { cmd, walk, ball } = w;
  if (cmd.steer) return 'steer';
  if (cmd.act) return begin(w);
  if (cmd.sit) return;
  if (cmd.fetch) { if (ball.hold !== 'mouth') return 'watch'; if (ball.owner === walk) return 'carry'; cmd.fetch = false; } // 被別隻先咬走了
  if (cmd.food) return w.sit < 0.05 ? 'dine' : '';
  if (cmd.base && !cmd.lie && w.sit < 0.05 && !w.touch.on && (dist(walk, cmd.base) > 0.6 || Math.abs(w.camYaw) > 1.1)) return 'come';
}

const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const stopped = (w: World) => w.cmd.sit || w.cmd.lie || !!w.cmd.act;
/** 動作做到一半，有新的命令就提早結束 */
const cut = (w: World, t: number) => t > 0.5 && (!!w.cmd.act || w.cmd.fetch || !!w.cmd.food);
const BOW = { neckP: 15, headP: 15, y: 13, pitch: 13, bend: 13, z: 13 };
const toward = (w: World, p: Pt) => Math.atan2(p.x - w.walk.x, p.z - w.walk.z);
/** 自己在做事時，玩家有什麼要牠做的 */
const called = (w: World) => (stopped(w) ? 'halt' : w.cmd.fetch ? 'watch' : w.cmd.food ? 'dine' : w.cmd.base ? 'come' : w.touch.on ? 'pet' : undefined);

/** 低頭碰到地上的球。a 是低到什麼程度 */
export function bow(p: Pose, a: number) {
  p.y -= 0.3 * a; p.pitch += 0.2 * a; p.bend += 0.12 * a; p.z -= 0.08 * a;
  p.neckP += 0.72 * a; p.headP += 0.28 * a; p.tailP += 0.35 * a;
}
/** 找一個走得到、離現在 near 到 far 公尺的地方 */
function spot(w: World, near: number, far: number, spread: number): Pt {
  for (let i = 0; i < 12; i++) {
    const a = w.walk.yaw + (Math.random() * 2 - 1) * spread, d = near + Math.random() * (far - near), p = { x: w.walk.x + Math.sin(a) * d, z: w.walk.z + Math.cos(a) * d };
    const q = nearestFree(p); if (dist(p, q) < 0.05) return q;
  }
  return nearestFree({ x: Math.random() * 4 - 2, z: Math.random() * 3 });
}

export function createStates(): State[] {
let bored = 6, last = '';
/** 閒下來要做什麼，不會連續做同一件 */
function idea(w: World) {
  const I = CONFIG.idle, list = (w.sit > 0.05 ? [['shake', I.shake]] : [['wander', I.wander], ['sniff', I.sniff], ['lie', I.lie], ['shake', I.shake], ['pee', I.pee], ['bark', I.bark], ['stretch', I.stretch], ['mud', I.mud], ...(w.pal?.free ? [['invite', I.chasePal], ['greet', I.greet]] : [])]) as [string, number][];
  const pool = list.length > 1 ? list.filter(([n]) => n !== last) : list; let r = Math.random() * pool.reduce((s, [, k]) => s + k, 0);
  for (const [n, k] of pool) if ((r -= k) < 0) return (last = n);
}

/** 站著：重心慢慢左右換，看著鏡頭 */
const stand: State = {
  name: 'stand', sit: true, idle: true,
  enter() { bored = between(CONFIG.idle.wait); },
  update(w, p, e) {
    const next = duty(w); if (next !== undefined) { if (next) return next; bored = 2; }
    if (w.ball.hold === 'hand') { e.ball = true; e.wag = 0.3; } // 球在你手上，盯著看
    p.x = Math.sin(w.time * 0.37) * 0.035; p.roll = Math.sin(w.time * 0.37) * 0.018;
    p.headR = Math.sin(w.time * 0.23 + 1) * 0.05;
    p.neckP = Math.sin(w.time * 0.31) * 0.03;
    if (w.touch.on) return 'pet';
    if (w.cmd.base || w.touch.joy > 0) return; // 等你丟球，不亂跑
    if ((bored -= w.dt) > 0) return;
    bored = between(CONFIG.idle.wait);
    if (w.cmd.lie) { if (!w.cmd.stay) w.cmd.lie = false; return; }
    const todo = idea(w);
    if (todo === 'lie') { w.cmd.lie = true; bored = between(CONFIG.idle.lieFor); } else return todo;
  },
};

let joyful = false;
const pet: State = {
  name: 'pet', sit: true, enter() { joyful = false; },
  speed: { headP: 13, headR: 13, headY: 11, neckP: 12, neckY: 11, neckR: 11, squash: 16, headUp: 12, earL: 14, earR: 14, earOut: 14, y: 11, bend: 11, side: 9, chest: 10 },
  update(w, p, e, t) {
    const { touch: h } = w, next = (w.cmd.fetch || w.cmd.act || w.cmd.food) && duty(w), push = CONFIG.pet.push, on = h.on ? 1 : smooth(0, 0.6, h.joy) * 0.55, j = h.joy;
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
    if (cut(w, t)) return 'stand';
    const size = CONFIG.idle.shakeSize, a = smooth(0.12, 0.4, t) * (1 - smooth(1.25, 1.95, t)), ph = 19 * t - 2.2 * t * t, s = Math.sin(ph), late = Math.sin(ph - 0.9), up = 1 - w.sit * 0.7;
    if (t - w.dt <= 0.12 && t > 0.12) e.say = 'shake';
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


/** 走回你面前，轉過來看你 */
const come: State = {
  name: 'come',
  update(w, _p, e) {
    if (stopped(w) || !w.cmd.base) return 'halt';
    if (w.cmd.fetch) return 'watch';
    if (w.cmd.food) return 'dine';
    e.wag = 0.25; e.ball = w.ball.hold === 'hand';
    if (dist(w.walk, w.cmd.base) > 0.12 && w.walk.goTo(w.cmd.base, 1.5) > 0) return;
    if (w.walk.face(w.toCam) < 0.12) return 'stand';
  },
};

let delay = 0;
/** 球丟出去了：先盯著，身體壓低準備衝 */
const watch: State = {
  name: 'watch', enter() { delay = CONFIG.move.react + Math.random() * 0.25; },
  update(w, p, e, t) {
    if (stopped(w)) return 'halt';
    e.ball = true; e.wag = 0.35;
    p.y = -0.1; p.pitch = 0.04; p.earL = p.earR = -0.1;
    if (t > delay && w.sit < 0.3) return 'chase';
  },
};

let goal: Pt = { x: 0, z: 0 }, plan = 0;
/** 追球：先算球會到哪裡，跑去那裡等 */
const chase: State = {
  name: 'chase',
  enter() { plan = 0; },
  update(w, _p, e, t) {
    if (stopped(w)) return 'halt';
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
    if (stopped(w)) return 'halt';
    const { walk, ball } = w, b = ball.body, held = ball.hold === 'mouth';
    if (ball.hold === 'hand' || (held && ball.owner !== walk)) return 'stand';
    e.look = 0; e.wag = 0.4;
    if (!held) {
      const off = walk.face(toward(w, b)), k = Math.exp(-9 * w.dt); b.vx *= k; b.vz *= k;
      if (dist(walk, b) > w.reach + 0.6 && t < 1) return 'chase';
      if (t > 0.42 && (off < 0.2 || t > 1.5)) { ball.take('mouth', w.mouth, 0.16); ball.owner = walk; caught = t; }
    } else if (t > caught + 0.12) return 'carry';
    bow(p, smooth(0, 0.3, t));
  },
};
let caught = 0;

/** 叼著球跑回你面前。頭抬高，很得意 */
const carry: State = {
  name: 'carry',
  update(w, p, e) {
    if (stopped(w)) return 'halt';
    if (w.ball.hold !== 'mouth' || w.ball.owner !== w.walk) return 'stand';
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
    if (stopped(w)) return 'halt';
    e.look = 0; e.wag = 0.4;
    bow(p, smooth(0, 0.3, t) * (1 - smooth(0.5, 0.75, t)));
    if (t > 0.42 && w.ball.hold === 'mouth' && w.ball.owner === w.walk) w.ball.take('free', w.ball.pos, 0.01);
    if (t > 0.6) { w.cmd.fetch = false; w.cmd.sit = true; return 'stand'; }
  },
};

/** 被叫坐下：先減速停好。嘴裡有球就掉在原地 */
const halt: State = {
  name: 'halt',
  update(w, p, _e, t) {
    if (w.ball.hold === 'mouth' && w.ball.owner === w.walk) w.ball.take('free', w.ball.pos, 0.01);
    p.pitch = -0.05 * smooth(0.3, 2, w.walk.speed); p.y = -0.06;
    if (!stopped(w) || w.walk.settled || t > 3) return 'stand';
  },
};

/** 小力搖頭：像在說不要 */
const nope: State = {
  name: 'nope', sit: true, speed: { headY: 22, neckY: 20, headR: 14, earL: 16, earR: 16 },
  update(w, p, e, t) {
    if (cut(w, t)) return 'stand';
    const a = smooth(0, 0.25, t) * (1 - smooth(1.3, 1.7, t)), s = Math.sin(t * 9.5);
    e.look = 1 - a * 0.4; p.headY = s * 0.42 * a; p.neckY = s * 0.12 * a; p.headR = 0.1 * a; p.headP = 0.06 * a;
    p.earL = 0.15 * a * (1 + s); p.earR = 0.15 * a * (1 - s);
    if (t > 1.9) return 'stand';
  },
};

/** 尿尿：公的抬後腳，母的蹲下 */
const pee: State = {
  name: 'pee', speed: { x: 9, roll: 9, y: 8 },
  update(w, p, e, t) {
    if (stopped(w) || cut(w, t)) return 'stand';
    const a = smooth(0, 0.7, t) * (1 - smooth(3.4, 3.9, t));
    e.look = 0.75; p.earOut = 0.2 * a;
    if (w.female) { p.y = -0.62 * a; p.pitch = -0.3 * a; p.neckP = 0.18 * a; p.tailP = 0.7 * a; w.walk.raise('hl', 0.12 * a, 0, 0.25 * a); w.walk.raise('hr', -0.12 * a, 0, 0.25 * a); }
    else { p.x = -0.2 * a; p.roll = 0.2 * a; p.y = -0.04 * a; p.twist = -0.12 * a; p.headR = -0.1 * a; w.walk.raise('hl', 0.62 * a, 0.72 * a, 0.12 * a); }
    if (t > 0.85 && t < 3.3) { e.fx = 'pee'; if (t - w.dt <= 0.85) e.say = 'pee'; }
    if (t > 4.1) return 'stand';
  },
};

/** 拉屎：蹲下、拱背、用力抖三下，拉完輕鬆甩一下屁股。肚子裡要有東西 */
const poo: State = {
  name: 'poop', speed: { x: 9, y: 7, bend: 7, squash: 20, pitch: 7 },
  update(w, p, e, t) {
    if (!w.belly.length && t < 2.6) return 'stand';
    if (stopped(w) || cut(w, t)) return 'stand';
    const a = smooth(0, 0.8, t) * (1 - smooth(3.1, 3.7, t)), push = Math.max(0, Math.sin((t - 0.9) * 4.2)) * smooth(0.9, 1, t) * (1 - smooth(2.7, 2.8, t));
    e.look = 0.9 - push * 0.3; e.wag = 0.5 * smooth(3.1, 3.4, t);
    p.y = -0.6 * a; p.pitch = -0.34 * a; p.bend = 0.2 * a; p.neckP = 0.24 * a; p.tailP = 1 * a;
    p.squash = 0.05 * push; p.headP = 0.1 * push; p.headR = Math.sin(t * 46) * 0.035 * push; p.x = Math.sin(t * 40) * 0.012 * push; p.earL = p.earR = 0.45 * push;
    w.walk.raise('hl', 0.14 * a, 0, 0.3 * a); w.walk.raise('hr', -0.14 * a, 0, 0.3 * a);
    if (t > 1 && t - w.dt <= 1) e.say = 'poop';
    if (t > 2.6 && t - w.dt <= 2.6) e.fx = 'poop';
    if (t > 3.9) return 'stand';
  },
};

/** 玩泥巴：肚子貼地扭來扭去，全身弄髒，要洗澡才會乾淨 */
const mud: State = {
  name: 'mud', speed: { roll: 16, twist: 14, side: 14, y: 9, headR: 14 },
  update(w, p, e, t) {
    if (stopped(w)) return 'stand';
    const a = smooth(0, 0.6, t) * (1 - smooth(3.2, 3.8, t)), s = Math.sin(t * 9), c = Math.sin(t * 9 - 1);
    e.look = 0.4; e.wag = 0.4 * a; if (a > 0.6) e.fx = 'mud';
    p.y = -0.72 * a; p.pitch = 0.12 * a * c; p.roll = 0.36 * a * s; p.twist = 0.2 * a * c; p.side = 0.22 * a * s; p.neckP = 0.35 * a; p.headR = 0.4 * a * c; p.earL = p.earR = 0.4 * a;
    for (const k of ['fl', 'hl', 'fr', 'hr'] as const) w.walk.raise(k, (k[1] === 'l' ? 0.22 : -0.22) * a, 0, (k[0] === 'f' ? 0.4 : -0.1) * a);
    if (t > 3.9) return 'shake';
  },
};

/** 搖桿帶著走。推越多跑越快 */
const steer: State = {
  name: 'steer',
  update(w, _p, e) {
    const c = w.cmd.steer; if (!c) return 'stand';
    e.look = 0.15; e.wag = 0.25;
    if (w.ball.hold === 'mouth' && w.ball.owner === w.walk) w.ball.take('free', w.ball.pos, 0.01);
    if (w.sit > 0.1) return; // 先站起來
    if (c.push < 0.12) return;
    w.walk.drive(c.dir, 0.55 + (CONFIG.move.run - 0.55) * Math.min(1, c.push) ** 1.7);
  },
};
/** 出門時聽外面的安排 */
const script: State = {
  name: 'script', speed: { headR: 24, roll: 20, headY: 18, earL: 18, earR: 18, pitch: 14 },
  update(w, p, e, t) { if (!w.cmd.script) return 'stand'; w.cmd.script(w, p, e, t); },
};

/** 叫：頭往上一頂一頂，前面跟著彈起來 */
const bark: State = {
  name: 'bark', sit: true, speed: { headP: 26, neckP: 26, y: 22, pitch: 22, headUp: 24, squash: 26, earL: 20, earR: 20 },
  update(w, p, e, t) {
    if (cut(w, t)) return 'stand';
    const k = Math.floor((t - 0.2) / 0.46), u = (t - 0.2) / 0.46 - k, on = t > 0.2 && k < 3, a = on ? smooth(0, 0.18, u) * (1 - smooth(0.25, 0.7, u)) : 0, up = 1 - w.sit;
    if (on && u * 0.46 - w.dt <= 0) e.say = 'bark';
    e.wag = 0.35; p.headP = -0.4 * a + 0.05; p.neckP = -0.22 * a; p.headUp = 0.1 * a; p.squash = -0.07 * a;
    p.y = (-0.08 + 0.12 * a) * up; p.pitch = -0.07 * a * up; p.earL = p.earR = 0.3 * a;
    if (t > 1.8) return 'stand';
  },
};

/** 嚎叫：鼻子指天空 */
const howl: State = {
  name: 'howl', sit: true, speed: { headP: 6, neckP: 6 },
  update(w, p, e, t) {
    if (cut(w, t)) return 'stand';
    const a = smooth(0, 0.6, t) * (1 - smooth(2.9, 3.4, t));
    if (t > 0.55 && t - w.dt <= 0.55) e.say = 'howl';
    e.look = 0.1; p.headP = (-0.62 + Math.sin(t * 13) * 0.02) * a; p.neckP = -0.38 * a; p.headUp = 0.1 * a; p.squash = -0.04 * a; p.earL = p.earR = 0.7 * a; p.headR = Math.sin(t * 1.6) * 0.08 * a;
    if (t > 3.6) return 'stand';
  },
};

/** 握手：坐著伸出一隻前腳 */
const paw: State = {
  name: 'paw', sit: true, speed: { roll: 8, x: 8 },
  update(w, p, e, t) {
    if (cut(w, t) || !w.cmd.sit) return 'stand';
    const a = smooth(0, 0.45, t) * (1 - smooth(3, 3.5, t));
    e.wag = 0.3; w.walk.raise('fr', 0.16 * a, (0.72 + Math.sin(t * 7) * 0.05 * smooth(0.6, 0.9, t)) * a, 0.62 * a);
    p.x = 0.06 * a; p.roll = -0.05 * a; p.headR = 0.16 * a;
    if (t > 3.7) return 'stand';
  },
};

let turned = 0, faced = 0;
/** 開心轉圈，兩圈 */
const spin: State = {
  name: 'spin', enter() { turned = -1; },
  update(w, p, e, t) {
    if (stopped(w) || (t > 0.5 && w.cmd.fetch)) return 'stand';
    if (turned < 0) { turned = 0; faced = w.walk.yaw; }
    turned += Math.abs(Math.atan2(Math.sin(w.walk.yaw - faced), Math.cos(w.walk.yaw - faced))); faced = w.walk.yaw;
    e.wag = 0.7; e.look = 0; p.side = 0.4; p.neckY = 0.35; p.headY = 0.3; p.y = -0.08 + Math.abs(Math.sin(t * 9)) * 0.05;
    if (turned > Math.PI * 4 || t > 5) return 'stand';
    w.walk.face(w.walk.yaw + 1.6);
  },
};

/** 伸懶腰，也是找人玩的姿勢：前面趴低、屁股翹高 */
function playBow(w: World, p: Pose, a: number) {
  p.y -= 0.1 * a; p.pitch += 0.42 * a; p.bend -= 0.1 * a; p.neckP -= 0.28 * a; p.headP -= 0.16 * a; p.tailP += 0.7 * a;
  w.walk.raise('fl', 0.03 * a, 0, 0.62 * a); w.walk.raise('fr', -0.03 * a, 0, 0.62 * a);
}
const stretch: State = {
  name: 'stretch', speed: { y: 5, pitch: 5 },
  update(w, p, e, t) {
    if (stopped(w) || cut(w, t)) return 'stand';
    const a = smooth(0, 0.8, t) * (1 - smooth(2.2, 2.9, t));
    playBow(w, p, a); e.look = 0.6; e.wag = 0.25 * a; p.earL = p.earR = 0.4 * a; p.headR = Math.sin(t * 5) * 0.04 * a;
    if (t > 3.1) return 'stand';
  },
};

let dish: Pt = { x: 0, z: 0 }, replan = 0;
/** 走去吃東西 */
const dine: State = {
  name: 'dine', idle: true, enter() { replan = 0; },
  update(w, _p, e, t) {
    const f = w.cmd.food;
    if (stopped(w)) return 'halt';
    if (w.cmd.fetch) return 'watch';
    if (!f) return 'stand';
    e.look = 0; e.wag = 0.5;
    if ((replan -= w.dt) <= 0) { replan = 0.3; dish = [w.reach, w.reach - 0.12, w.reach + 0.12, SURE].reduce<Pt | null>((s, d) => s ?? standFor(f.body, w.walk, d), null) ?? nearestFree(f.body); }
    const still = Math.hypot(f.body.vx, f.body.vz) < 0.5 && f.body.y < 0.4;
    if (w.walk.goTo(dish, CONFIG.food.speed) < 0.08) { const off = w.walk.face(toward(w, f.body)); if (still && (off < 0.15 || t > 12)) return 'eat'; }
  },
};

let bites = 0;
/** 低頭吃。討厭的聞一聞就走開，大骨頭趴著啃 */
const eat: State = {
  name: 'eat', sit: true, speed: { ...BOW, headP: 18 }, enter() { bites = 0; },
  update(w, p, e, t) {
    const { cmd } = w, f = cmd.food;
    if (cmd.act || cmd.sit || cmd.fetch || !f || f.left <= 0) { if (f?.kind.taste === 'gnaw') cmd.lie = false; return 'stand'; }
    e.look = 0;
    if (!cmd.all && f.kind.hate && f.kind.hate === (w.female ? 'female' : 'male')) {
      bow(p, 0.85 * smooth(0, 0.4, t) * (1 - smooth(1.5, 1.8, t))); p.headP += Math.sin(t * 15) * 0.02;
      if (t > 1.9) { f.no.add(f.eater!); f.eater = null; f.refusedAt = f.age; cmd.food = null; cmd.act = 'nope'; return 'stand'; }
      return;
    }
    const gnaw = f.kind.taste === 'gnaw', start = gnaw ? 1.6 : 0.4, k = clamp((t - start) / f.kind.time, 0, 1);
    e.wag = 0.35;
    if (gnaw) {
      cmd.lie = true; cmd.stay = false;
      // 骨頭夾在兩隻前腳中間，歪頭啃
      const pull = 1 - Math.exp(-5 * w.dt); f.body.x += (w.mouth.x - f.body.x) * pull; f.body.z += (w.mouth.z - f.body.z) * pull;
      const a = smooth(1, 1.6, t); p.neckP = 0.62 * a; p.headP = (0.12 + Math.sin(t * 11) * 0.05) * a; p.headR = Math.sin(t * 0.9) * 0.3 * a;
    } else { bow(p, smooth(0, 0.3, t)); p.headP += Math.sin(t * 17) * 0.07 * smooth(0.35, 0.5, t); p.headR = Math.sin(t * 2.3) * 0.08; }
    f.left = Math.max(0.02, 1 - k * 0.98);
    const n = Math.floor((t - start) / 0.37); if (t > start && n >= bites) { bites = n + 1; e.say = 'eat'; e.fx = 'crumb'; }
    if (k >= 1) {
      // 吃屎等於把裡面的東西再吃一次
      f.left = 0; cmd.food = null; w.belly.push(...(f.kind.inside ?? [f.kind])); const { taste } = f.kind;
      if (taste === 'love') cmd.act = 'spin'; else if (taste === 'sour') cmd.act = 'shake'; else if (gnaw) { bored = 4; return 'stand'; }
      return 'stand';
    }
  },
};

/** 對方還在、還願意玩 */
const palIn = (w: World, ...names: string[]) => !!w.pal && names.includes(w.pal.machine.current.name);
/** 找對方玩：跑到牠面前趴低，牠有空就開始追 */
const invite: State = {
  name: 'invite',
  update(w, p, e, t) {
    const c = called(w); if (c) return c;
    if (!w.pal) return 'stand';
    e.wag = 0.6; e.look = 0;
    if (asked < 0) {
      if (dist(w.walk, w.pal.walk) > 1.7 && t < 8 && w.walk.goTo(w.pal.walk, 2) > 0) return;
      if (w.walk.face(toward(w, w.pal.walk)) < 0.2 || t > 9) { asked = t; e.say = 'bark'; }
      return;
    }
    playBow(w, p, smooth(0, 0.3, t - asked) * (1 - smooth(0.9, 1.2, t - asked)));
    if (t > asked + 1.2) { if (!w.pal.free) return 'stand'; rounds = 0; w.pal.send('tag'); return 'flee'; }
  },
  enter() { asked = -1; },
};
let asked = -1, rounds = 0, spotAt: Pt = { x: 0, z: 0 }, hurry = 0;
/** 追的那隻。碰到就換牠跑 */
const tag: State = {
  name: 'tag',
  update(w, _p, e, t) {
    const c = called(w); if (c) return c;
    if (t > 0.2 && !palIn(w, 'flee')) return 'stand';
    if (w.sit > 0.1) return;
    const o = w.pal!.walk; e.wag = 0.3; e.look = 0;
    if (t > 8) { w.pal!.send('stand'); return 'stand'; }
    if (t > 1.5 && dist(w.walk, o) < 1.15) { rounds++; e.say = rounds % 2 ? 'growl' : 'bark'; if (rounds >= CONFIG.pal.rounds) { w.pal!.send('stand'); return 'stand'; } w.pal!.send('tag'); return 'flee'; }
    w.walk.goTo(o, CONFIG.move.run * CONFIG.pal.tag);
  },
};
/** 跑的那隻：一直找離對方遠的地方 */
const flee: State = {
  name: 'flee', enter() { hurry = 0; },
  update(w, _p, e, t) {
    const c = called(w); if (c) return c;
    if (t > 0.2 && !palIn(w, 'tag')) return 'stand';
    if (w.sit > 0.1) return;
    e.wag = 0.3; e.look = 0;
    if ((hurry -= w.dt) <= 0) {
      let best = -1e9;
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * 6.28, d = 2.5 + Math.random() * 3, q = nearestFree({ x: clamp(w.walk.x + Math.sin(a) * d, -7, 7), z: clamp(w.walk.z + Math.cos(a) * d, -3.5, 6) });
        const s = dist(q, w.pal!.walk) + Math.cos(a - w.walk.yaw) * 1.5; if (s > best) { best = s; spotAt = q; }
      }
      hurry = 1.6;
    }
    if (w.walk.goTo(spotAt, CONFIG.move.run * CONFIG.pal.flee) < 0.6) hurry = 0;
  },
};
/** 走過去聞聞對方 */
const greet: State = {
  name: 'greet', idle: true, enter() { met = -1; },
  update(w, p, e, t) {
    const c = called(w); if (c) return c;
    if (!w.pal) return 'stand';
    const o = w.pal.walk; e.wag = 0.45; e.look = 0;
    if (met < 0) {
      const a = toward(w, o), at = { x: o.x - Math.sin(a) * 1.5, z: o.z - Math.cos(a) * 1.5 };
      if (dist(w.walk, o) > 1.6 && t < 9 && w.walk.goTo(at, 1.5) > 0) return;
      if (w.walk.face(toward(w, o)) < 0.15 || t > 10) { met = t; if (w.pal.free) w.pal.send('meet'); }
      return;
    }
    const k = smooth(0, 0.5, t - met) * (1 - smooth(2.4, 3, t - met));
    p.neckP = 0.2 * k; p.z = 0.1 * k; p.headP = Math.sin(t * 14) * 0.02 * k; p.headR = Math.sin(t * 1.8) * 0.18 * k;
    if (t > met + 3) return w.pal.free && Math.random() < 0.5 ? 'invite' : 'stand';
  },
};
let met = -1;
/** 被聞的那隻：轉過去看牠 */
const meet: State = {
  name: 'meet', idle: true,
  update(w, p, e, t) {
    const c = called(w); if (c) return c;
    if (!w.pal || t > 3) return 'stand';
    e.look = 0; e.wag = 0.5; if (w.sit < 0.1) w.walk.face(toward(w, w.pal.walk));
    p.neckP = 0.12; p.headR = -Math.sin(t * 1.8) * 0.18;
  },
};

return [stand, pet, shake, nope, pee, poo, mud, steer, script, bark, howl, paw, spin, stretch, dine, eat, invite, tag, flee, greet, meet, wander, sniff, come, watch, chase, pick, carry, drop, halt];
}
