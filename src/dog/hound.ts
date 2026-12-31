// 一般的法鬥頭：不用照片。寬腦袋、扁臉、大嘴邊肉、圓眼睛。用起來跟照片做的頭（Puff）一樣
import * as THREE from 'three';
import { smooth } from '../core/util';
import type { Puff } from '../face/puff';
import { type Coat, furMaterial } from './body';
import { cap, ell, join, nets } from './sdf';

/** 裝在脖子上的頭要有的東西 */
export type Head = Pick<Puff, 'mesh' | 'frame' | 'lips' | 'ears' | 'dispose'>;
export const HOUND = 'dog';

/** 嘴巴的線：中間從鼻子下來，再往兩邊垂 */
const lipLine = (x: number) => 0.3 - 0.75 * Math.max(0, x - 0.06) ** 1.7;
function field(X: number, y: number, z: number) {
  const x = Math.abs(X);
  let d = ell(x, y, z, 0, 0.84, -0.06, 0.66, 0.54, 0.6);
  d = join(d, ell(x, y, z, 0.36, 0.5, 0.08, 0.36, 0.36, 0.42), 0.2);
  d = join(d, ell(x, y, z, 0, 0.5, 0.42, 0.36, 0.24, 0.32), 0.16);
  d = join(d, ell(x, y, z, 0.19, 0.37, 0.56, 0.235, 0.21, 0.23), 0.07); // 嘴邊肉
  d = join(d, ell(x, y, z, 0, 0.13, 0.42, 0.29, 0.15, 0.27), 0.05); // 下巴
  d = join(d, ell(x, y, z, 0.27, 1.02, 0.43, 0.17, 0.075, 0.1), 0.1); // 眉骨
  d = join(d, cap(x, y, z, 0, 0.79, 0.55, 0.13, 0.75, 0.55, 0.055, 0.05), 0.06); // 鼻子上的皺褶
  d = Math.max(d, 0.045 - Math.hypot(x - 0.3, y - 0.83, z - 0.6) + 0.1); // 眼窩
  if (z > 0.3) d = Math.max(d, 0.022 - Math.hypot(x, z - 0.8 + 0.02) * (y > 0.3 && y < 0.56 ? 1 : 9)); // 人中
  return d;
}

const cache = new Map<Coat, THREE.BufferGeometry>();
function shape(coat: Coat) {
  const had = cache.get(coat); if (had) return had;
  const { P, N, I } = nets(field, [-0.95, -0.2, -0.85], [0.95, 1.55, 1], 0.045), C = new Float32Array(P.length);
  const fur = new THREE.Color(coat.fur), dark = new THREE.Color(coat.dark), mask = new THREE.Color('#4a352c'), white = new THREE.Color('#efe6d8'), c = new THREE.Color();
  for (let i = 0; i < P.length; i += 3) {
    const x = Math.abs(P[i]), y = P[i + 1], z = P[i + 2];
    c.copy(fur).lerp(dark, smooth(0.9, 1.4, y) * 0.35);
    c.lerp(white, (1 - smooth(0.03, 0.11, x)) * smooth(0.86, 0.96, y) * smooth(0.1, 0.4, z) * 0.85); // 額頭一道白
    c.lerp(mask, (1 - smooth(0.75, 1.1, Math.hypot(x / 0.45, (y - 0.48) / 0.34))) * smooth(0.38, 0.58, z) * 0.82); // 黑嘴巴
    c.lerp(mask, (1 - smooth(0.13, 0.22, Math.hypot(x - 0.3, y - 0.83))) * smooth(0.3, 0.45, z) * 0.75); // 眼圈
    c.lerp(mask.clone().multiplyScalar(0.3), (1 - smooth(0.012, 0.045, Math.abs(y - lipLine(x) + 0.09))) * smooth(0.5, 0.6, z) * (1 - smooth(0.3, 0.42, x)));
    c.toArray(C, i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(I);
  cache.set(coat, g); return g;
}

export function createHound(coat: Coat, press?: { value: THREE.Vector4 }): Head {
  const skin = furMaterial(press, undefined, false), mesh = new THREE.Mesh(shape(coat), skin), own: THREE.Material[] = [skin], geo: THREE.BufferGeometry[] = [];
  const mat = (color: string, roughness: number) => { const m = new THREE.MeshStandardMaterial({ color, roughness }); own.push(m); return m; };
  const sphere = new THREE.SphereGeometry(1, 24, 18); geo.push(sphere);
  const blob = (m: THREE.Material, x: number, y: number, z: number, a: number, b: number, c: number) => { const o = new THREE.Mesh(sphere, m); o.position.set(x, y, z); o.scale.set(a, b, c); mesh.add(o); return o; };
  const black = mat('#17110f', 0.22), white = mat('#f4efe8', 0.3), brown = mat('#4a2814', 0.18), shine = new THREE.MeshBasicMaterial({ color: '#fff' }), pink = mat('#d9707a', 0.5), hole = mat('#050404', 0.9);
  own.push(shine);
  for (const s of [-1, 1]) {
    blob(white, s * 0.3, 0.83, 0.4, 0.128, 0.128, 0.11);
    blob(brown, s * 0.3, 0.83, 0.425, 0.12, 0.121, 0.105); blob(black, s * 0.296, 0.83, 0.468, 0.076, 0.078, 0.074);
    blob(shine, s * 0.296 + 0.035, 0.872, 0.528, 0.02, 0.02, 0.01);
    blob(black, s * 0.062, 0.615, 0.735, 0.085, 0.066, 0.065); blob(hole, s * 0.07, 0.605, 0.792, 0.026, 0.02, 0.014);
  }
  blob(black, 0, 0.625, 0.74, 0.1, 0.074, 0.065);
  blob(pink, 0, 0.17, 0.665, 0.085, 0.085, 0.045);
  mesh.traverse((o) => { o.castShadow = o.receiveShadow = true; }); mesh.frustumCulled = false;
  return {
    mesh, frame: { top: 1.38, chin: 0, mouth: 0.32, half: 0.68 }, lips: { x: 0, y: 0.32 },
    ears: { L: { at: new THREE.Vector3(0.47, 1.17, -0.1), tilt: 0.34 }, R: { at: new THREE.Vector3(-0.47, 1.17, -0.1), tilt: 0.34 }, size: 0.95 },
    dispose() { for (const m of own) m.dispose(); for (const g of geo) g.dispose(); },
  };
}
