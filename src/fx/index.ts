// 小顆粒：碎屑、水滴，還有草地上會慢慢乾掉的水漬
import * as THREE from 'three';
import { groundAt } from '../yard/solids';

const MAX = 160;
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number }
export class Fx {
  private mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.4 }), MAX);
  private bits: Bit[] = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, life: 0 }));
  private next = 0; private m = new THREE.Matrix4(); private c = new THREE.Color();
  private pools: { mesh: THREE.Mesh; age: number; size: number }[] = []; private pool = 0;
  constructor(scene: THREE.Scene) {
    this.mesh.frustumCulled = false; for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.c); }
    this.mesh.userData.keep = true; scene.add(this.mesh);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: '#4d5a1c', transparent: true, opacity: 0, depthWrite: false }));
      p.rotation.x = -Math.PI / 2; p.visible = false; scene.add(p); this.pools.push({ mesh: p, age: 0, size: 0 });
    }
  }
  spawn(at: { x: number; y: number; z: number }, vx: number, vy: number, vz: number, size: number, color: string, life = 1.2) {
    const i = this.next; this.next = (i + 1) % MAX;
    Object.assign(this.bits[i], { x: at.x, y: at.y, z: at.z, vx, vy, vz, size, life });
    this.mesh.setColorAt(i, this.c.set(color)); this.mesh.instanceColor!.needsUpdate = true;
  }
  /** 草地濕一塊。同一個地方會越來越大 */
  wet(x: number, z: number, dt: number) {
    let p = this.pools[this.pool];
    if (!p.mesh.visible || p.age > 3 || Math.hypot(p.mesh.position.x - x, p.mesh.position.z - z) > 0.5) { this.pool = (this.pool + 1) % this.pools.length; p = this.pools[this.pool]; p.size = 0.05; p.mesh.position.set(x, groundAt(x, z) + 0.05, z); p.mesh.visible = true; }
    p.age = 0; p.size = Math.min(0.3, p.size + dt * 0.11);
  }
  update(dt: number) {
    this.bits.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt; b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.05) { b.y = 0.05; b.vx = b.vz = b.vy = 0; b.life = Math.min(b.life, 0.4); }
      const s = b.life <= 0 ? 0 : b.size * Math.min(1, b.life * 4);
      this.mesh.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(b.x, b.y, b.z)); this.mesh.instanceMatrix.needsUpdate = true;
    });
    for (const p of this.pools) if (p.mesh.visible) { p.age += dt; p.mesh.scale.set(p.size * 1.2, p.size, 1); (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42 * Math.max(0, 1 - p.age / 25); if (p.age > 25) p.mesh.visible = false; }
  }
}
