// 餵食：把食物丟到草地上，分給有空的狗吃
import * as THREE from 'three';
import { BALL_R, type Body, advance } from '../ball/physics';
import type { Dog } from '../dog';
import { nearestFree } from '../yard/nav';
import { FENCE, groundAt } from '../yard/solids';
import { FOODS, type FoodKind, poop } from './models';

/** 地上最多幾份食物、幾坨屎（超過就收掉最舊的） */
const MOST = 8, PILES = 10;
export interface Food {
  kind: FoodKind; body: Body; mesh: THREE.Group;
  /** 還剩多少，1 到 0 */
  left: number;
  eater: Dog | null;
  /** 聞過不想吃的狗 */
  no: Set<Dog>;
  age: number; refusedAt: number;
  /** 多大，屎才會不一樣 */
  size: number;
}

export class Meals {
  items: Food[] = [];
  private spin = 0;
  constructor(private scene: THREE.Scene, private dogs: () => Dog[]) {}

  /** 從鏡頭那邊拋到 to 的前面。回傳有沒有丟成功 */
  serve(id: string, cam: THREE.Vector3, to: Dog) {
    const kind = FOODS.find((f) => f.id === id); if (!kind || this.items.filter((f) => !f.kind.inside).length >= MOST) return false;
    const w = to.walk, a = Math.atan2(cam.x - w.x, cam.z - w.z) + (Math.random() - 0.5) * 1.2, d = 1.4 + Math.random() * 0.6;
    const goal = nearestFree({ x: w.x + Math.sin(a) * d, z: w.z + Math.cos(a) * d }), T = 0.75;
    // 起點離落點不要太遠，才不會從畫面外很慢地飛進來
    const far = Math.min(3, Math.hypot(cam.x - goal.x, cam.z - goal.z)), b = Math.atan2(cam.x - goal.x, cam.z - goal.z);
    const x = THREE.MathUtils.clamp(goal.x + Math.sin(b) * far, FENCE.x0 + 0.4, FENCE.x1 - 0.4), z = THREE.MathUtils.clamp(goal.z + Math.cos(b) * far, -4, FENCE.z1 - 0.4), y = 1.1;
    const mesh = new THREE.Group(); kind.make(mesh); mesh.rotation.y = this.spin += 1.1; this.scene.add(mesh);
    this.items.push({ kind, mesh, left: 1, eater: null, no: new Set(), age: 0, refusedAt: 0, size: 1, body: { x, y, z, vx: (goal.x - x) / T, vz: (goal.z - z) / T, vy: (BALL_R - y) / T + (9.8 * T) / 2 } });
    for (const g of this.dogs()) if (!g.cmd.fetch) g.cmd.sit = g.cmd.lie = false;
    return true;
  }
  /** 地上有沒有還沒吃完的食物（剛丟出來的不算） */
  get leftovers() { return this.items.some((f) => !f.kind.inside && f.left > 0 && f.age > 0.8); }
  /** 放下手邊的事，把地上的食物全部吃完 */
  finish(dogs: Dog[]) { for (const f of this.items) f.refusedAt = 0; for (const d of dogs) d.cmd.all = true; }
  /** 地上還沒人吃的屎 */
  get piles() { return this.items.filter((f) => f.kind.inside && !f.eater && f.left > 0); }
  /** 拉一坨在狗的屁股後面。吃越多越大坨 */
  private drop(d: Dog) {
    const kind = poop(d.belly.splice(0)), a = d.walk.yaw, p = nearestFree({ x: d.walk.x - Math.sin(a) * 0.62, z: d.walk.z - Math.cos(a) * 0.62 });
    const mesh = new THREE.Group(); kind.make(mesh); mesh.rotation.y = a; this.scene.add(mesh);
    const old = this.piles; if (old.length >= PILES) old[0].left = 0;
    this.items.push({ kind, mesh, left: 1, eater: null, no: new Set(), age: 0, refusedAt: 0, size: Math.min(1.5, 0.85 + kind.inside!.length * 0.12), body: { x: p.x, y: BALL_R + 0.22, z: p.z, vx: 0, vy: 0, vz: 0 } });
  }
  /** 叫這些狗去吃最近的屎，一隻一坨 */
  feast(dogs: Dog[]) {
    for (const d of dogs) {
      const near = this.piles.sort((a, b) => Math.hypot(a.body.x - d.walk.x, a.body.z - d.walk.z) - Math.hypot(b.body.x - d.walk.x, b.body.z - d.walk.z))[0];
      if (!near) return;
      this.release(d); near.eater = d; d.cmd.food = near;
    }
  }
  /** 狗離開院子時，牠在吃的還回去 */
  release(dog: Dog) { for (const f of this.items) if (f.eater === dog) f.eater = null; dog.cmd.food = null; }

  update(dt: number) {
    for (const d of this.dogs()) if (d.pooped) { d.pooped = false; if (d.belly.length) this.drop(d); }
    for (const f of this.items) {
      const b = f.body; f.age += dt;
      if (!f.eater || f.eater.machine.current.name !== 'eat') {
        advance(b, dt);
        if (b.y < BALL_R + 0.12 && Math.abs(b.vy) < 1.5) { const k = Math.exp(-5 * dt); b.vx *= k; b.vz *= k; } // 食物不太會滾
      }
      f.mesh.position.set(b.x, Math.max(b.y - BALL_R, groundAt(b.x, b.z)) + 0.02, b.z);
      f.mesh.scale.setScalar(f.size * Math.max(0.001, f.left < 1 ? 0.35 + 0.65 * f.left : Math.min(1, 0.4 + f.age * 3)));
      if (f.refusedAt && !f.eater && f.age - f.refusedAt > 12) f.left -= dt; // 沒人要吃，過一陣子收走
    }
    for (const d of this.dogs()) {
      const c = d.cmd;
      if (c.food && (c.steer || c.script || c.sit || c.lie && c.stay || c.act || c.fetch || c.food.left <= 0)) this.release(d);
      if (c.all && !this.leftovers) c.all = false;
      if (c.food || c.steer || c.script || c.sit || c.lie || c.act || c.fetch || d.touch.on || !d.machine.current.idle && d.machine.current.name !== 'come') continue;
      let best: Food | null = null, near = 1e9;
      for (const f of this.items) { if (f.kind.inside || f.eater || (f.no.has(d) && !c.all) || f.left <= 0 || f.age < 0.45) continue; const r = Math.hypot(f.body.x - d.walk.x, f.body.z - d.walk.z); if (r < near) { near = r; best = f; } }
      if (best) { best.eater = d; c.food = best; }
    }
    this.items = this.items.filter((f) => {
      if (f.left > 0) return true;
      this.scene.remove(f.mesh); f.mesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); if (f.eater?.cmd.food === f) f.eater.cmd.food = null; return false;
    });
  }
}
