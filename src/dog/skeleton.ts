// 骨架。數字是站姿時每個關節的位置（狗自己的座標：z 朝前、y 朝上、x 正是狗的左邊）
import * as THREE from 'three';

export const JOINTS = {
  pelvis: [0, 1.52, -0.98, null],
  spine1: [0, 1.66, -0.5, 'pelvis'],
  spine2: [0, 1.6, 0.18, 'spine1'],
  neck: [0, 1.7, 0.72, 'spine2'],
  head: [0, 2.05, 1.06, 'neck'],
  earL: [0.6, 3.4, 1.1, 'head'],
  earR: [-0.6, 3.4, 1.1, 'head'],
  tail: [0, 1.74, -1.36, 'pelvis'],
  // 前腳：肩、肘、腕。肘在後面
  flUp: [0.54, 1.42, 0.68, 'spine2'], flLo: [0.61, 0.9, 0.42, 'flUp'], flFt: [0.64, 0.27, 0.56, 'flLo'],
  frUp: [-0.54, 1.42, 0.68, 'spine2'], frLo: [-0.61, 0.9, 0.42, 'frUp'], frFt: [-0.64, 0.27, 0.56, 'frLo'],
  // 後腳：髖、膝、踝。膝在前面，踝很低
  hlUp: [0.33, 1.42, -0.98, 'pelvis'], hlLo: [0.42, 0.9, -0.74, 'hlUp'], hlFt: [0.45, 0.4, -1.2, 'hlLo'],
  hrUp: [-0.33, 1.42, -0.98, 'pelvis'], hrLo: [-0.42, 0.9, -0.74, 'hrUp'], hrFt: [-0.45, 0.4, -1.2, 'hrLo'],
} as const satisfies Record<string, readonly [number, number, number, string | null]>;

export type BoneName = keyof typeof JOINTS;
export const BONE_NAMES = Object.keys(JOINTS) as BoneName[];
export const LEGS = ['fl', 'fr', 'hl', 'hr'] as const;
export type Leg = (typeof LEGS)[number];

export const rest = (n: BoneName) => new THREE.Vector3(JOINTS[n][0], JOINTS[n][1], JOINTS[n][2]);

export function createSkeleton() {
  const bones = {} as Record<BoneName, THREE.Bone>;
  for (const n of BONE_NAMES) {
    const b = new THREE.Bone(), parent = JOINTS[n][3] as BoneName | null;
    b.name = n; b.position.copy(rest(n));
    if (parent) { b.position.sub(rest(parent)); bones[parent].add(b); }
    bones[n] = b;
  }
  const inv = BONE_NAMES.map((n) => { const p = rest(n); return new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z); });
  return { bones, skeleton: new THREE.Skeleton(BONE_NAMES.map((n) => bones[n]), inv) };
}
