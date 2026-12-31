// 網球本體：自由滾、拿在手上、叼在嘴裡
import * as THREE from 'three';
import { add, mat } from '../yard/kit';
import { SUN_DIR as SUN } from '../yard/light';
import { groundAt } from '../yard/solids';
import { BALL_R, type Body, advance } from './physics';

/** free 自己滾、hand 在你手上、mouth 在狗嘴裡 */
export type Hold = 'free' | 'hand' | 'mouth';

export class Ball {
  mesh = new THREE.Group();
  body: Body = { x: 1.35, y: BALL_R, z: 2.5, vx: 0, vy: 0, vz: 0 };
  hold: Hold = 'free';
  /** 哪隻狗咬著（用牠的 walk 認） */
  owner: object | null = null;
  /** 換手時畫面上慢慢滑過去，不會瞬間移動 */
  private slip = new THREE.Vector3(); private slipT = 0; private slipLen = 0.25;
  /** 畫面上的大小。拿在手上時離鏡頭很近，要縮小 */
  size = 1; wantSize = 1;
  /** 落在草地上的影子 */
  private shade = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 0.95, 20), new THREE.MeshBasicMaterial({ color: '#1c2a10', transparent: true, opacity: 0.38, depthWrite: false }));
  private axis = new THREE.Vector3(); private spin = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    add(new THREE.SphereGeometry(BALL_R, 28, 20), mat('#cfe04a', { roughness: 0.95 }), this.mesh);
    add(new THREE.TorusGeometry(BALL_R + 0.001, 0.012, 6, 40), mat('#fff'), this.mesh).rotation.set(0.8, 0.5, 0);
    this.mesh.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    this.shade.rotation.set(-Math.PI / 2, 0, Math.atan2(SUN.z, -SUN.x)); this.shade.scale.x = 1.35;
    scene.add(this.mesh, this.shade); this.update(0);
  }
  get pos() { return this.mesh.position; }
  get knock() { return this.body.knock ?? 0; }
  set knock(v: number) { this.body.knock = v; }
  get speed() { const b = this.body; return Math.hypot(b.vx, b.vy, b.vz); }

  /** 換一個人拿。at 是新的位置 */
  take(hold: Hold, at: { x: number; y: number; z: number }, seconds = 0.25) {
    this.slip.copy(this.mesh.position).sub(at as THREE.Vector3); this.slipT = 1; this.slipLen = seconds;
    this.hold = hold;
    Object.assign(this.body, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0 });
  }
  /** 手或嘴巴每格告訴球現在在哪 */
  carry(p: THREE.Vector3) { this.body.x = p.x; this.body.y = p.y; this.body.z = p.z; }

  update(dt: number) {
    const b = this.body;
    if (this.hold === 'free' && dt) {
      advance(b, dt);
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0.01) { this.axis.set(b.vz / v, 0, -b.vx / v); this.mesh.quaternion.premultiply(this.spin.setFromAxisAngle(this.axis, (v * dt) / BALL_R)); }
    }
    this.mesh.position.set(b.x, b.y, b.z);
    if (this.slipT > 0) { this.slipT = Math.max(0, this.slipT - dt / this.slipLen); const k = this.slipT * this.slipT * (3 - 2 * this.slipT); this.mesh.position.addScaledVector(this.slip, k); }
    this.size += (this.wantSize - this.size) * (1 - Math.exp(-7 * dt)); this.mesh.scale.setScalar(this.size);
    const p = this.mesh.position, y = this.hold === 'free' ? p.y - BALL_R : 0, s = this.shade;
    s.visible = this.hold === 'free' && this.slipT < 0.5;
    const sx = p.x - (SUN.x / SUN.y) * (y + 0.1), sz = p.z - (SUN.z / SUN.y) * (y + 0.1);
    s.position.set(sx, groundAt(sx, sz) + 0.055, sz); (s.material as THREE.MeshBasicMaterial).opacity = 0.38 / (1 + y * 0.6);
  }
}
