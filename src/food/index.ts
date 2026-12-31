// 餵食：把食物丟到草地上，分給有空的狗吃
import * as THREE from 'three';
import { BALL_R, type Body, advance } from '../ball/physics';
import type { Dog } from '../dog';
import { nearestFree } from '../yard/nav';
import { FENCE, groundAt } from '../yard/solids';
import { FOODS, type FoodKind } from './models';

const MOST = 8;
export interface Food {
  kind: FoodKind; body: Body; mesh: THREE.Group;
  /** 還剩多少，1 到 0 */
  left: number;
  eater: Dog | null;
  /** 聞過不想吃的狗 */
  no: Set<Dog>;
  age: number; refusedAt: number;
}

export class Meals {
  items: Food[] = [];
  private spin = 0;
  constructor(private scene: THREE.Scene, private dogs: () => Dog[]) {}

  /** 從鏡頭那邊拋到 to 的前面。回傳有沒有丟成功 */
  serve(id: string, cam: THREE.Vector3, to: Dog) {
    const kind = FOODS.find((f) => f.id === id); if (!kind || this.items.length >= MOST) return false;
    const w = to.walk, a = Math.atan2(cam.x - w.x, cam.z - w.z) + (Math.random() - 0.5) * 1.2, d = 1.4 + Math.random() * 0.6;
    const goal = nearestFree({ x: w.x + Math.sin(a) * d, z: w.z + Math.cos(a) * d }), T = 0.75;
    // 起點離落點不要太遠，才不會從畫面外很慢地飛進來
    const far = Math.min(3, Math.hypot(cam.x - goal.x, cam.z - goal.z)), b = Math.atan2(cam.x - goal.x, cam.z - goal.z);
    const x = THREE.MathUtils.clamp(goal.x + Math.sin(b) * far, FENCE.x0 + 0.4, FENCE.x1 - 0.4), z = THREE.MathUtils.clamp(goal.z + Math.cos(b) * far, -4, FENCE.z1 - 0.4), y = 1.1;
    const mesh = new THREE.Group(); kind.make(mesh); mesh.rotation.y = this.spin += 1.1; this.scene.add(mesh);
    this.items.push({ kind, mesh, left: 1, eater: null, no: new Set(), age: 0, refusedAt: 0, body: { x, y, z, vx: (goal.x - x) / T, vz: (goal.z - z) / T, vy: (BALL_R - y) / T + (9.8 * T) / 2 } });
    for (const g of this.dogs()) if (!g.cmd.fetch) g.cmd.sit = g.cmd.lie = false;
    return true;
  }
  /** 狗離開院子時，牠在吃的還回去 */
  release(dog: Dog) { for (const f of this.items) if (f.eater === dog) f.eater = null; dog.cmd.food = null; }

  update(dt: number) {
    for (const f of this.items) {
      const b = f.body; f.age += dt;
      if (!f.eater || f.eater.machine.current.name !== 'eat') {
        advance(b, dt);
        if (b.y < BALL_R + 0.12 && Math.abs(b.vy) < 1.5) { const k = Math.exp(-5 * dt); b.vx *= k; b.vz *= k; } // 食物不太會滾
      }
      f.mesh.position.set(b.x, Math.max(b.y - BALL_R, groundAt(b.x, b.z)) + 0.02, b.z);
      f.mesh.scale.setScalar(Math.max(0.001, f.left < 1 ? 0.35 + 0.65 * f.left : Math.min(1, 0.4 + f.age * 3)));
      if (f.refusedAt && !f.eater && f.age - f.refusedAt > 12) f.left -= dt; // 沒人要吃，過一陣子收走
    }
    for (const d of this.dogs()) {
      const c = d.cmd;
      if (c.food && (c.sit || c.lie && c.stay || c.act || c.fetch || c.food.left <= 0)) this.release(d);
      if (c.food || c.sit || c.lie || c.act || c.fetch || d.touch.on || !d.machine.current.idle && d.machine.current.name !== 'come') continue;
      let best: Food | null = null, near = 1e9;
      for (const f of this.items) { if (f.eater || f.no.has(d) || f.left <= 0 || f.age < 0.45) continue; const r = Math.hypot(f.body.x - d.walk.x, f.body.z - d.walk.z); if (r < near) { near = r; best = f; } }
      if (best) { best.eater = d; c.food = best; }
    }
    this.items = this.items.filter((f) => {
      if (f.left > 0) return true;
      this.scene.remove(f.mesh); f.mesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); if (f.eater) f.eater.cmd.food = null; return false;
    });
  }
}
