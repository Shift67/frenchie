// 把「姿勢」套到骨架上。腳掌釘在地上，身體怎麼動，膝蓋和手肘自己跟著彎。
import * as THREE from 'three';
import { type BoneName, LEGS, type Leg, createSkeleton, rest } from './skeleton';

/** 一個姿勢就是這些數字，全部是 0 就是站直。角度是弧度 */
export const POSE0 = {
  x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, // 骨盆
  bend: 0, side: 0, twist: 0, // 脊椎：拱背、往旁彎、扭
  chest: 0, // 胸口抬起
  neckP: 0, neckY: 0, neckR: 0,
  headP: 0, headY: 0, headR: 0, headUp: 0, squash: 0,
  earL: 0, earR: 0, earOut: 0, // 耳朵往後貼、往外開
  tailY: 0, tailP: 0,
};
export type Pose = typeof POSE0;
export type Channel = keyof Pose;
export const CHANNELS = Object.keys(POSE0) as Channel[];

const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
const XAXIS = new THREE.Vector3(1, 0, 0), eu = new THREE.Euler(), n = v(), pole = v(), knee = v(), hip = v(), dir = v(), qa = q(), qb = q(), tmp = v();

interface LegRest { up: BoneName; lo: BoneName; ft: BoneName; parent: BoneName; a: number; b: number; u: THREE.Vector3; l: THREE.Vector3; pole: THREE.Vector3; foot: THREE.Vector3 }

export class Rig {
  bones; skeleton;
  /** 每隻腳踝相對站姿的位移（之後走路、坐下會用到） */
  feet = Object.fromEntries(LEGS.map((k) => [k, v()])) as Record<Leg, THREE.Vector3>;
  /** 腳掌往下勾（正）或翹起來（負） */
  footPitch = { fl: 0, fr: 0, hl: 0, hr: 0 } as Record<Leg, number>;
  earRest = { L: 0.3, R: -0.3 };
  private legs = {} as Record<Leg, LegRest>;
  private pos = { pelvis: v(), spine1: v(), spine2: v() } as Record<string, THREE.Vector3>;
  private rot = { pelvis: q(), spine1: q(), spine2: q() } as Record<string, THREE.Quaternion>;

  constructor() {
    const s = createSkeleton(); this.bones = s.bones; this.skeleton = s.skeleton;
    for (const k of LEGS) {
      const up = `${k}Up` as BoneName, lo = `${k}Lo` as BoneName, ft = `${k}Ft` as BoneName, A = rest(up), K = rest(lo), F = rest(ft);
      const axis = F.clone().sub(A).normalize(), off = K.clone().sub(A);
      this.legs[k] = {
        up, lo, ft, parent: k[0] === 'f' ? 'spine2' : 'pelvis', a: off.length(), b: F.distanceTo(K), u: off.clone().normalize(),
        l: F.clone().sub(K).normalize(), pole: off.addScaledVector(axis, -off.dot(axis)).normalize(), foot: F,
      };
    }
  }

  apply(p: Pose) {
    const { bones: b, pos, rot } = this;
    const set = (k: BoneName, x: number, y: number, z: number) => b[k].quaternion.setFromEuler(eu.set(x, y, z, 'YXZ'));
    b.pelvis.position.copy(rest('pelvis')).add(tmp.set(p.x, p.y, p.z));
    set('pelvis', p.pitch, p.yaw, p.roll);
    set('spine1', p.bend * 0.5, p.side * 0.5, p.twist * 0.5);
    set('spine2', p.bend * -0.9 + p.chest, p.side * 0.5, p.twist * 0.5);
    set('neck', p.neckP, p.neckY, p.neckR);
    set('head', p.headP, p.headY, p.headR);
    b.head.position.copy(rest('head')).sub(rest('neck')); b.head.position.y += p.headUp;
    b.head.scale.set(1 + p.squash * 0.35, 1 - p.squash, 1 + p.squash * 0.35);
    b.earL.quaternion.setFromEuler(eu.set(-p.earL, p.earL * 0.5, -(this.earRest.L + p.earOut), 'ZYX'));
    b.earR.quaternion.setFromEuler(eu.set(-p.earR, -p.earR * 0.5, -(this.earRest.R - p.earOut), 'ZYX'));
    set('tail', p.tailP, p.tailY, 0);

    // 軀幹三節在狗座標裡的位置和方向，給腳用
    pos.pelvis.copy(b.pelvis.position); rot.pelvis.copy(b.pelvis.quaternion);
    for (const [k, par] of [['spine1', 'pelvis'], ['spine2', 'spine1']] as [BoneName, BoneName][]) {
      pos[k].copy(b[k].position).applyQuaternion(rot[par]).add(pos[par]);
      rot[k].copy(rot[par]).multiply(b[k].quaternion);
    }
    for (const k of LEGS) this.solve(k);
  }

  /** 兩節 IK：腳踝固定，算出膝蓋（手肘）該在哪 */
  private solve(k: Leg) {
    const L = this.legs[k], b = this.bones, pr = this.rot[L.parent];
    hip.copy(b[L.up].position).applyQuaternion(pr).add(this.pos[L.parent]);
    dir.copy(L.foot).add(this.feet[k]).sub(hip);
    const d = Math.min(dir.length(), (L.a + L.b) * 0.9995); n.copy(dir).normalize();
    const x = (L.a * L.a - L.b * L.b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L.a * L.a - x * x));
    pole.copy(L.pole).applyQuaternion(pr); pole.addScaledVector(n, -pole.dot(n)).normalize();
    knee.copy(n).multiplyScalar(x).addScaledVector(pole, h);
    qa.setFromUnitVectors(L.u, dir.copy(knee).normalize());
    b[L.up].quaternion.copy(pr).invert().multiply(qa);
    qb.setFromUnitVectors(L.l, dir.copy(n).multiplyScalar(d).sub(knee).normalize());
    b[L.lo].quaternion.copy(qa).invert().multiply(qb);
    b[L.ft].quaternion.copy(qb).invert(); // 腳掌平平踩著
    if (this.footPitch[k]) b[L.ft].quaternion.multiply(qa.setFromAxisAngle(XAXIS, this.footPitch[k]));
  }
}
