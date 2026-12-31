// 院子裡擋路的東西。球的碰撞、狗的繞路都看這份清單，院子物件搬家時這裡要一起改
import { STONES } from './lawn';

/** 圓柱：樹幹、曬衣桿、碗。small 的狗可以貼近一點走 */
export interface Round { x: number; z: number; r: number; h: number; small?: boolean }
/** 方塊：可以轉角度。top 是那個位置的高度（狗屋是斜屋頂） */
export interface Block { x: number; z: number; hx: number; hz: number; rot: number; top: (lx: number) => number; slope?: number; low?: boolean }

export const ROUNDS: Round[] = [
  { x: 8.6, z: -4.6, r: 0.5, h: 3.6 },
  { x: -9.4, z: -3.2, r: 0.08, h: 2.5, small: true }, { x: -9.4, z: 3.2, r: 0.08, h: 2.5, small: true },
  { x: 2.95, z: -2.05, r: 0.31, h: 0.19, small: true }, { x: 2.2, z: -2.05, r: 0.31, h: 0.19, small: true },
  { x: -1.7, z: 2.2, r: 0.26, h: 0.14, small: true },
];
export const BLOCKS: Block[] = [
  { x: 5, z: -4.4, hx: 1.22, hz: 1.25, rot: -0.32, top: (x) => 2.66 - Math.abs(x) * 0.78, slope: 0.78 }, // 狗屋
  { x: -6.4, z: -5.75, hx: 4.27, hz: 1.4, rot: 0, top: () => 0.4, low: true }, // 露台
  { x: -6.4, z: -4.2, hx: 1.3, hz: 0.3, rot: 0, top: () => 0.19, low: true }, // 露台的踏階
  { x: -6.2, z: -8.6, hx: 4.85, hz: 1.52, rot: 0, top: () => 6 }, // 房子
];
/** 圍籬裡面 */
export const FENCE = { x0: -10.9, x1: 10.9, z0: -7.88, z1: 7.88 };
/** 狗走得到的範圍：花圃不能踩 */
export const LAWN = { x0: -10.9, x1: 9.95, z0: -6.75, z1: 7.88 };
/** 花圃：球掉進去會被灌木彈出來 */
export const inBed = (x: number, z: number) => (z < LAWN.z0 && x > -1.35) || x > LAWN.x1;

/** 地面高度：踏腳石比草地高一點 */
export function groundAt(x: number, z: number) {
  for (const [a, b] of STONES) if (((x - a) / 0.52) ** 2 + ((z - b) / 0.44) ** 2 < 1) return 0.085;
  return 0;
}
export function toLocal(b: Block, x: number, z: number): [number, number] {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export function toWorld(b: Block, x: number, z: number): [number, number] {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return [x * c + z * s, -x * s + z * c];
}
