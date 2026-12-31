// 階段一的三個狀態：站著、被摸、甩頭
import { CONFIG } from '../config';
import { clamp, smooth } from '../core/util';
import type { State } from './machine';

/** 站著：重心慢慢左右換，看著鏡頭 */
const stand: State = {
  name: 'stand',
  update(w, p) {
    p.x = Math.sin(w.time * 0.37) * 0.035; p.roll = Math.sin(w.time * 0.37) * 0.018;
    p.headR = Math.sin(w.time * 0.23 + 1) * 0.05;
    p.neckP = Math.sin(w.time * 0.31) * 0.03;
    if (w.touch.on) return 'pet';
  },
};

const pet: State = {
  name: 'pet',
  speed: { headP: 13, headR: 13, headY: 11, neckP: 12, neckY: 11, neckR: 11, squash: 16, headUp: 12, earL: 14, earR: 14, earOut: 14, y: 11, bend: 11, side: 9, chest: 10 },
  update(w, p, e, t) {
    const { touch: h } = w, push = CONFIG.pet.push, on = h.on ? 1 : smooth(0, 0.6, h.joy) * 0.55, j = h.joy;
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
    if (!h.on && j < 0.03) return 'stand';
  },
};

/** 裝上新的頭之後甩一下 */
const shake: State = {
  name: 'shake',
  speed: { headR: 34, headY: 30, neckR: 30, earL: 30, earR: 30, earOut: 26, roll: 20 },
  update(w, p, e, t) {
    const a = smooth(0, 0.22, t) * (1 - smooth(0.95, 1.5, t)), s = Math.sin(t * 25);
    e.look = 0.5 * (1 - a) + 0.1;
    p.headR = s * 0.62 * a; p.headY = Math.cos(t * 25) * 0.16 * a; p.neckR = s * 0.2 * a; p.neckP = 0.1 * a;
    p.roll = -s * 0.05 * a;
    p.earL = 0.5 * a * (1 + s); p.earR = 0.5 * a * (1 - s); p.earOut = 0.35 * a;
    e.wag = smooth(1.1, 1.5, t) * 0.5;
    if (t > 2.3) return w.touch.on ? 'pet' : 'stand';
  },
};

export const STATES = [stand, pet, shake];
