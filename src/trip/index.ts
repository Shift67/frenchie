// 出門：帶狗離開院子去別的地方（浴室、障礙賽場），玩完再回來。加一個地方就寫一個 Stage
import * as THREE from 'three';
import type { OrbitCam } from '../camera';
import { chase } from '../core/util';
import type { Dog } from '../dog';
import type { Input } from '../ui/input';
import type { Yard } from '../yard';
import { DOOR, porch } from '../yard/house';
import type { YardLight } from '../yard/light';
import { nearestFree } from '../yard/nav';
import { groundAt } from '../yard/solids';
import { panel } from './panel';

/** 鏡頭站哪裡、看哪裡、跟得多緊 */
export interface View { eye: THREE.Vector3; look: THREE.Vector3; speed: number }
export interface Stage {
  root: THREE.Group; inside: boolean; view: View;
  ground(x: number, z: number): number;
  start(dog: Dog, leave: () => void): void;
  update(dt: number): void;
  down(x: number, y: number): void; move(x: number, y: number): void; up(): void;
  stop(): void;
}

const GATE = nearestFree({ x: DOOR.x, z: -3.3 });

export class Outing {
  /** 現在帶誰出門 */
  dog: Dog | null = null;
  private stage: Stage | null = null;
  /** lead 是在院子裡走去門口，in 是到了 */
  private phase: 'none' | 'lead' | 'in' = 'none';
  private wait = 0; private then: (() => void) | null = null;
  private hidden: THREE.Object3D[] = []; private back = { x: 0, z: 0, yaw: 0 };
  private eye = new THREE.Vector3(); private look = new THREE.Vector3();
  private leash = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#d3281f', roughness: 0.7 }));

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, private light: YardLight, private orbit: OrbitCam, private yard: Yard, private input: Input) { this.leash.frustumCulled = false; }

  get busy() { return this.phase !== 'none' || !!this.then; }
  /** 不在院子裡，院子的東西先停住 */
  get away() { return this.phase === 'in'; }

  /** walk 是要不要先牽著狗走進屋裡 */
  go(stage: Stage, dog: Dog, walk: boolean) {
    if (this.busy) return;
    this.dog = dog; this.stage = stage; this.input.drop(); panel.clear(); panel.open(true);
    const none = () => {}; this.input.trip = { down: none, move: none, up: none };
    this.back = { x: dog.walk.x, z: dog.walk.z, yaw: dog.walk.yaw };
    if (!walk) { dog.cmd.script = () => {}; this.fade(() => this.enter()); return; }
    this.phase = 'lead'; this.back = { ...GATE, yaw: 0 };
    panel.say('牽牠進屋洗澡'); panel.buttons([{ id: 'cancel', text: '不洗了', act: () => { if (this.phase === 'lead' && !this.then) this.home(); } }]);
    this.orbit.toward(0.3, 0.3, 0.95); this.scene.add(this.leash);
    let time = 0, blocked = 0; dog.walk.retry();
    dog.cmd.script = (w, _p, e) => {
      const { walk: k } = w; time += w.dt; e.look = 0.12; e.wag = 0.5;
      if (w.ball.hold === 'mouth' && w.ball.owner === k) w.ball.take('free', w.ball.pos, 0.01);
      if (this.then) { k.drive(Math.PI, k.free ? 1.2 : 0); return; }
      if (w.sit > 0.1) return;
      if (!k.free) {
        const left = k.goTo(GATE, 2.9);
        if (left < 0.2) { if (Math.hypot(k.x - GATE.x, k.z - GATE.z) < 0.5) { k.free = true; k.ground = porch; } else { k.retry(); if (++blocked > 4) this.fade(() => this.enter()); } } // 一直被擋住就直接進屋
      } else { k.drive(Math.atan2(DOOR.x - k.x, -9 - k.z), 1.5); this.yard.openDoor(Math.min(1, Math.max(0, (-4.1 - k.z) / 1.1))); }
      if ((k.free && k.z < -5.7) || time > 12) this.fade(() => this.enter());
    };
  }

  private fade(then: () => void) { if (this.then) return; this.then = then; this.wait = 0.42; document.getElementById('fade')!.classList.add('on'); }

  private enter() {
    const { stage, dog, scene } = this; if (!stage || !dog) return;
    this.phase = 'in'; this.scene.remove(this.leash);
    for (const o of scene.children) if (!(o as THREE.Light).isLight && o !== dog.root && !o.userData.keep && o.visible) { o.visible = false; this.hidden.push(o); }
    dog.walk.free = true; dog.walk.ground = (x, z) => stage.ground(x, z); dog.petEnd();
    panel.clear(); scene.add(stage.root); this.light.mood(stage.inside);
    stage.start(dog, () => { if (!this.then) this.fade(() => { stage.stop(); scene.remove(stage.root); this.home(); }); });
    this.input.trip = stage;
    this.eye.copy(stage.view.eye); this.look.copy(stage.view.look); this.aim(); this.bake(stage.root);
  }
  private home() {
    const dog = this.dog!, { back } = this;
    this.scene.remove(this.leash); dog.cmd.script = null; dog.walk.ground = groundAt; dog.walk.free = false;
    if (this.phase === 'in') {
      dog.place(back.x, back.z, back.yaw); for (const o of this.hidden) o.visible = true; this.hidden = [];
      this.light.mood(false); this.yard.showAll(); this.orbit.lookAtFace(back.yaw, true); this.orbit.update(2, dog.walk); this.bake(this.yard.root);
    } else { const p = nearestFree(dog.walk); if (Math.hypot(p.x - dog.walk.x, p.z - dog.walk.z) > 0.3) dog.place(p.x, p.z, dog.walk.yaw); }
    this.yard.openDoor(0); this.input.trip = null; this.phase = 'none'; this.dog = null; this.stage = null; panel.clear(); panel.open(false);
  }
  private bake(o: THREE.Object3D) { this.light.bake(this.renderer, this.orbit.cam, o, this.dog ? [this.dog.root] : []); }
  private aim() { const { cam } = this.orbit; cam.position.copy(this.eye); cam.lookAt(this.look); cam.updateMatrixWorld(); }

  /** 牽繩：從項圈垂到你手上 */
  private rope() {
    const { cam } = this.orbit, w = this.dog!.walk, a = new THREE.Vector3(w.x + Math.sin(w.yaw) * 0.32, w.h + 0.86, w.z + Math.cos(w.yaw) * 0.32);
    const b = new THREE.Vector3(0.3, -0.55, -1.4).applyMatrix4(cam.matrixWorld), m = a.clone().lerp(b, 0.5); m.y = Math.max(w.h + 0.25, m.y - 0.45);
    this.leash.geometry.dispose(); this.leash.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 18, 0.012, 6);
  }

  update(dt: number) {
    if (this.then && (this.wait -= dt) <= 0) { const f = this.then; this.then = null; f(); document.getElementById('fade')!.classList.remove('on'); }
    if (this.phase === 'lead') this.rope();
    if (this.phase !== 'in' || !this.stage) return;
    this.stage.update(dt);
    const v = this.stage.view, k = chase(v.speed, dt); this.eye.lerp(v.eye, k); this.look.lerp(v.look, k); this.aim();
  }
}
