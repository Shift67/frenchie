// 身上的泥巴。身體直接改毛色，臉上黏幾塊。洗澡時一塊一塊洗掉
import * as THREE from 'three';
import { clamp, seeded, smooth } from '../core/util';

const MUD = new THREE.Color('#4b3018'), SPOTS = 26;
interface Spot { at: THREE.Vector3; m: THREE.Matrix4; size: THREE.Vector3; left: number; soap: boolean }

export class Dirt {
  /** 每個點本來會髒多少、現在還剩多少、有沒有抹過泡泡 */
  private most: Float32Array; private left: Float32Array; private soap: Uint8Array; private base: Float32Array;
  private col: THREE.BufferAttribute; private pos: THREE.BufferAttribute;
  private spots: Spot[] = []; private blobs: THREE.InstancedMesh | null = null; private face: THREE.Mesh | null = null;
  constructor(g: THREE.BufferGeometry) {
    this.col = g.attributes.color as THREE.BufferAttribute; this.pos = g.attributes.position as THREE.BufferAttribute;
    const n = this.pos.count; this.base = Float32Array.from(this.col.array); this.most = new Float32Array(n); this.left = new Float32Array(n); this.soap = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const x = this.pos.getX(i), y = this.pos.getY(i), z = this.pos.getZ(i), w = Math.sin(x * 5 + z * 3.1) + Math.sin(y * 4.3 - z * 4.7 + 1) + Math.sin(x * 3 - y * 6 + z * 2);
      this.most[i] = Math.min(1, smooth(-0.2, 0.6, w) + 1 - smooth(0.5, 1, y)) * 0.93;
    }
  }
  /** 換頭後重新黏。髒的程度不變 */
  wear(face: THREE.Mesh) {
    const had = this.spots.length ? this.spots.reduce((s, p) => s + p.left, 0) / this.spots.length : 0, R = seeded(5);
    if (this.blobs) { this.face?.remove(this.blobs); this.blobs.dispose(); this.blobs.geometry.dispose(); (this.blobs.material as THREE.Material).dispose(); }
    this.face = face; this.spots = [];
    const P = face.geometry.attributes.position, N = face.geometry.attributes.normal, v = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion();
    for (let n = 0; n < 6000 && this.spots.length < SPOTS; n++) {
      const i = Math.floor(R(0, P.count)), nr = v.fromBufferAttribute(N, i).clone(); if (nr.z < 0.35) continue;
      const at = new THREE.Vector3().fromBufferAttribute(P, i), r = R(0.03, 0.11);
      this.spots.push({ at, m: new THREE.Matrix4().compose(at, q.setFromUnitVectors(up, nr), new THREE.Vector3(1, 1, 1)), size: new THREE.Vector3(r * R(1, 1.6), r, 0.018), left: had, soap: false });
    }
    this.blobs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: MUD, roughness: 0.6 }), SPOTS);
    this.blobs.frustumCulled = false; this.blobs.receiveShadow = true; face.add(this.blobs); this.paint();
  }
  /** 還有多髒，0 到 1 */
  get amount() { let a = 0, b = 0; for (let i = 0; i < this.left.length; i += 7) { a += this.left[i]; b += this.most[i]; } return a / b; }
  /** 玩泥巴時一點一點變髒 */
  splash(dt: number) { const k = dt / 2.2; for (let i = 0; i < this.left.length; i++) { this.left[i] = Math.min(this.most[i], this.left[i] + this.most[i] * k); this.soap[i] = 0; } for (const s of this.spots) { s.left = Math.min(1, s.left + k); s.soap = false; } this.paint(); }
  soapAll() { this.soap.fill(1); for (const s of this.spots) s.soap = true; }
  clean() { this.left.fill(0); this.soap.fill(0); for (const s of this.spots) { s.left = 0; s.soap = false; } this.paint(); }

  /** 沿著手指指的方向搓或沖。o、d 是射線（狗站姿的座標、頭的座標各一條），r 是範圍 */
  work(how: 'rub' | 'rinse', body: THREE.Ray, head: THREE.Ray, r: number, headR: number, dt: number) {
    const P = this.pos, v = new THREE.Vector3(), k = dt * 5; let any = false;
    for (let i = 0; i < P.count; i++) {
      if (how === 'rub' ? this.soap[i] : !this.soap[i] || !this.left[i]) continue;
      if (body.distanceSqToPoint(v.fromBufferAttribute(P, i)) > r * r) continue;
      if (how === 'rub') this.soap[i] = 1; else { this.left[i] = Math.max(0, this.left[i] - k); any = true; }
    }
    for (const s of this.spots) if (head.distanceSqToPoint(s.at) < headR * headR) { if (how === 'rub') s.soap = true; else if (s.soap && s.left) { s.left = Math.max(0, s.left - k); any = true; } }
    if (any) this.paint();
  }
  private paint() {
    const C = this.col.array as Float32Array, m = [MUD.r, MUD.g, MUD.b];
    for (let i = 0; i < this.left.length; i++) { const k = clamp(this.left[i], 0, 1); for (let j = 0; j < 3; j++) C[i * 3 + j] = this.base[i * 3 + j] * (1 - k) + m[j] * k; }
    this.col.needsUpdate = true;
    if (!this.blobs) return;
    const M = new THREE.Matrix4(), z = new THREE.Vector3(); let on = false;
    this.spots.forEach((s, i) => { if (s.left > 0) on = true; this.blobs!.setMatrixAt(i, M.copy(s.m).scale(z.copy(s.size).multiplyScalar(Math.max(1e-4, s.left)))); });
    for (let i = this.spots.length; i < SPOTS; i++) this.blobs.setMatrixAt(i, M.makeScale(0, 0, 0));
    this.blobs.instanceMatrix.needsUpdate = true; this.blobs.visible = on;
  }
}
