// 摸到狗的哪裡。頭用真的形狀去測，身體用跟著骨頭跑的簡單形狀，手機上比較省
import * as THREE from 'three';
import { type BoneName, rest } from './skeleton';
import type { Zone } from './machine';

export interface Hit {
  zone: Zone; world: THREE.Vector3;
  /** 凹陷要壓在哪：頭用頭的座標，身體用站姿座標 */
  local: THREE.Vector3; onHead: boolean;
  x: number; y: number;
}

const SHAPES: [BoneName, number, number, number, number, number, number][] = [
  // 骨頭、中心、半徑（站姿座標）
  ['spine2', 0, 1.38, 0.45, 0.66, 0.66, 0.72], ['spine1', 0, 1.56, -0.3, 0.52, 0.55, 0.75], ['pelvis', 0, 1.5, -1, 0.56, 0.56, 0.5], ['neck', 0, 1.85, 0.8, 0.55, 0.5, 0.5],
  ['flUp', 0.52, 1.15, 0.55, 0.28, 0.45, 0.32], ['frUp', -0.52, 1.15, 0.55, 0.28, 0.45, 0.32], ['flLo', 0.6, 0.55, 0.55, 0.22, 0.45, 0.24], ['frLo', -0.6, 0.55, 0.55, 0.22, 0.45, 0.24],
  ['hlUp', 0.38, 1.1, -0.9, 0.3, 0.45, 0.42], ['hrUp', -0.38, 1.1, -0.9, 0.3, 0.45, 0.42], ['hlLo', 0.45, 0.55, -1.05, 0.22, 0.45, 0.26], ['hrLo', -0.45, 0.55, -1.05, 0.22, 0.45, 0.26],
  ['tail', 0, 1.74, -1.45, 0.14, 0.14, 0.2],
];

export class TouchMap {
  private proxies: THREE.Mesh[] = [];
  private ray = new THREE.Raycaster();
  /** headParts 會隨著換照片更新 */
  headParts: THREE.Object3D[] = [];
  constructor(bones: Record<BoneName, THREE.Bone>, private headSpace: () => THREE.Object3D, private frame: () => { top: number; chin: number; mouth: number; half: number }) {
    const g = new THREE.IcosahedronGeometry(1, 2), m = new THREE.MeshBasicMaterial();
    for (const [bone, x, y, z, a, b, c] of SHAPES) {
      const p = new THREE.Mesh(g, m); p.visible = false; p.userData.bone = bone;
      p.position.set(x, y, z).sub(rest(bone)); p.scale.set(a, b, c);
      bones[bone].add(p); this.proxies.push(p);
    }
  }
  test(ndc: THREE.Vector2, cam: THREE.Camera): Hit | null {
    this.ray.setFromCamera(ndc, cam);
    const h = this.ray.intersectObjects(this.headParts, true)[0], b = this.ray.intersectObjects(this.proxies, false)[0];
    if (!h && !b) return null;
    if (h && (!b || h.distance <= b.distance + 0.12)) {
      const local = this.headSpace().worldToLocal(h.point.clone()), f = this.frame();
      const y = (local.y - f.chin) / (f.top - f.chin); // 0 是下巴、1 是頭頂
      return { zone: local.y < f.mouth && local.z > -0.05 ? 'chin' : 'head', world: h.point, local, onHead: true, x: THREE.MathUtils.clamp(local.x / f.half, -1, 1), y: THREE.MathUtils.clamp(y * 2 - 1, -1, 1) };
    }
    const o = b.object as THREE.Mesh, bone = o.userData.bone as BoneName, local = o.parent!.worldToLocal(b.point.clone()).add(rest(bone));
    // 脖子前面跟下巴一樣搔
    const chin = bone === 'neck' && local.z > 0.95;
    return { zone: chin ? 'chin' : 'back', world: b.point, local, onHead: false, x: THREE.MathUtils.clamp(local.x / 0.5, -1, 1), y: THREE.MathUtils.clamp((local.z + 0.2) / 1.1, -1, 1) };
  }
}
