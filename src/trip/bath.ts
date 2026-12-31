// 洗澡：用手指搓出泡泡，再換蓮蓬頭沖乾淨，最後牠會甩你一身水
import * as THREE from 'three';
import type { OrbitCam } from '../camera';
import { seeded, smooth } from '../core/util';
import type { Dog } from '../dog';
import type { Extra, World } from '../dog/machine';
import type { Pose } from '../dog/rig';
import type { Fx } from '../fx';
import { TUB, buildBathroom } from './bathroom';
import type { Stage, View } from './index';
import { panel } from './panel';

/** 一顆泡泡：黏在哪根骨頭、在骨頭上的位置、站姿時的位置（用來比對手指） */
interface Bubble { on: THREE.Object3D; at: THREE.Vector3; rest: THREE.Vector3; head: boolean; r: number; k: number; want: number; done: boolean }
type Tool = 'rub' | 'rinse';
const YAW = Math.PI / 2;

export class Bath implements Stage {
  inside = true; root: THREE.Group; view: View = { eye: new THREE.Vector3(), look: new THREE.Vector3(), speed: 5 };
  private room = buildBathroom();
  private hose = new THREE.Group(); private foam: THREE.InstancedMesh; private bubbles: Bubble[] = [];
  private dog!: Dog; private leave: () => void = () => {};
  private tool: Tool = 'rub'; private step: 'wash' | 'shake' | 'done' = 'wash'; private t = 0; private time = 0;
  private finger: { x: number; y: number } | null = null; private ray = new THREE.Raycaster(); private ndc = new THREE.Vector2(); private hit = new THREE.Vector3();
  private rubbing = 0; private m = new THREE.Matrix4();

  constructor(private canvas: HTMLElement, private orbit: OrbitCam, private fx: Fx) {
    this.root = this.room.root;
    this.foam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.35, emissive: '#fff', emissiveIntensity: 0.18 }), 760);
    this.foam.frustumCulled = false; this.foam.receiveShadow = true; this.root.add(this.foam);
    // 手上的蓮蓬頭
    const steel = new THREE.MeshStandardMaterial({ color: '#c4c9cc', roughness: 0.25, metalness: 0.6 }), a = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.04, 0.07, 24), steel), b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 14), steel);
    a.rotation.x = Math.PI / 2; b.position.set(0, -0.2, -0.05); b.rotation.x = 0.25; this.hose.add(a, b); this.hose.visible = false; this.root.add(this.hose);
  }
  ground() { return TUB.floor; }

  start(dog: Dog, leave: () => void) {
    this.dog = dog; this.leave = leave; this.tool = 'rub'; this.step = 'wash'; this.t = this.time = 0; this.finger = null;
    dog.place(-0.12, 0, YAW); dog.cmd.script = (w, p, e) => this.act(w, p, e);
    this.grow(); this.frame(); this.bar();
  }
  stop() { this.finger = null; this.hose.visible = false; this.bubbles = []; }
  private frame() {
    const c = this.orbit.cam, d = Math.max(4.6, 2.75 / Math.min(1.2, c.aspect) / Math.tan((c.fov * Math.PI) / 360) / 2 + 1), a = YAW - 0.86;
    this.view.look.set(0.12, 0.92, 0); this.view.eye.set(0.12 + Math.sin(a) * d, 1.15 + d * 0.16, Math.cos(a) * d);
  }

  /** 在身上和頭上隨機選位置放泡泡 */
  private grow() {
    const { dog } = this, R = seeded(9), g = dog.body.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, sk = dog.body.skeleton, list: Bubble[] = [];
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let k = 0; k < 4000 && list.length < 430; k++) {
      const i = Math.floor(R(0, P.count)); v.fromBufferAttribute(P, i); if (v.y < 0.45 || v.z > 0.95) continue;
      const r = R(0.07, 0.2), b = I.getX(i); v.addScaledVector(n.fromBufferAttribute(N, i), r * 0.35);
      list.push({ on: sk.bones[b], at: v.clone().applyMatrix4(sk.boneInverses[b]), rest: v.clone(), head: false, r, k: 0, want: 0, done: false });
    }
    const face = dog.puff!.mesh, HP = face.geometry.attributes.position, HN = face.geometry.attributes.normal;
    // 臉的正中間留著，看得到表情
    for (let k = 0; k < 4000 && list.length < 760; k++) {
      const i = Math.floor(R(0, HP.count)); v.fromBufferAttribute(HP, i); n.fromBufferAttribute(HN, i);
      if (n.z > 0.35 && v.y > 0.32 && v.y < 1.42) continue;
      const r = R(0.08, 0.22); v.addScaledVector(n, r * 0.4); list.push({ on: face, at: v.clone(), rest: v.clone(), head: true, r, k: 0, want: 0, done: false });
    }
    this.bubbles = list;
  }

  private bar() {
    const w = this.step === 'wash', set = (t: Tool) => { this.tool = t; this.finger = null; this.bar(); };
    panel.buttons(w ? [{ id: 'rub', text: '搓泡泡', red: this.tool === 'rub', act: () => set('rub') }, { id: 'rinse', text: '沖水', red: this.tool === 'rinse', act: () => set('rinse') }, { id: 'leave', text: '離開', act: this.leave }]
      : [{ id: 'leave', text: '回院子', red: true, off: this.step === 'shake', act: this.leave }]);
    if (w) panel.say(this.tool === 'rub' ? '用手指在牠身上搓出泡泡' : '按住牠，把泡泡沖乾淨');
  }

  private act(w: World, p: Pose, e: Extra) {
    const t = this.t;
    if (this.step === 'shake') {
      const a = smooth(0.4, 0.7, t) * (1 - smooth(2.3, 2.8, t)), s = Math.sin(t * 27);
      if (t - w.dt <= 0.4 && t > 0.4) { e.say = 'shake'; panel.splash(18); }
      e.look = 0.5 * (1 - a); p.headR = s * 1.05 * a; p.neckR = s * 0.3 * a; p.roll = -s * 0.2 * a; p.twist = s * 0.15 * a; p.earL = s * 1.2 * a; p.earR = -s * 1.2 * a; p.y = -0.1 * a; p.neckP = 0.12 * a;
      if (a > 0.3) for (let k = 0; k < 6; k++) { const an = Math.random() * 6.28, h = Math.random(); this.fx.spawn({ x: w.walk.x + h * 0.7 - 0.2, y: 1.05, z: w.walk.z }, Math.sin(an) * 3, 1 + Math.random() * 2.4, Math.cos(an) * 3, 0.008 + Math.random() * 0.011, '#e6f6fd', 0.8); }
      return;
    }
    e.look = 0.75; e.wag = this.step === 'done' ? 1 : 0.35;
    if (this.step === 'done') { p.headP = -0.12; return; }
    const on = this.finger ? 1 : 0;
    if (this.tool === 'rub') { p.headR = Math.sin(t * 2) * 0.12 * on; p.headP = -0.1 * on; p.earL = p.earR = 0.5 * on; e.wag += 0.3 * on; } else { p.earL = p.earR = 0.8 * on; p.headP = 0.1 * on; p.headR = Math.sin(t * 3) * 0.06 * on; p.y = -0.1 * on; }
  }

  down(x: number, y: number) { if (this.step === 'wash') { this.finger = { x, y }; } }
  move(x: number, y: number) { if (this.finger) { this.rubbing = Math.min(0.25, this.rubbing + Math.hypot(x - this.finger.x, y - this.finger.y) * 0.004); this.finger = { x, y }; } }
  up() { this.finger = null; }

  /** 手指按著的地方：搓或沖 */
  private work(dt: number) {
    const { dog, finger, orbit: { cam } } = this; if (!finger) return;
    const b = this.canvas.getBoundingClientRect(); this.ndc.set(((finger.x - b.left) / b.width) * 2 - 1, 1 - ((finger.y - b.top) / b.height) * 2);
    this.ray.setFromCamera(this.ndc, cam);
    const h = dog.map.test(this.ndc, cam), { ray } = this.ray;
    if (h) this.hit.copy(h.world); else this.hit.copy(ray.direction).multiplyScalar(cam.position.distanceTo(this.view.look)).add(ray.origin);
    if (this.tool === 'rinse') this.spray();
    if (this.tool === 'rub' && (this.rubbing = this.rubbing - dt) < 0) { this.rubbing = 0; return; } // 要動才會起泡
    const face = dog.puff!.mesh, s = new THREE.Vector3(), R = this.tool === 'rub' ? 0.27 : 0.3;
    const br = ray.clone().applyMatrix4(this.m.copy(dog.root.matrixWorld).invert()), hr = ray.clone().applyMatrix4(this.m.copy(face.matrixWorld).invert()); br.direction.normalize(); hr.direction.normalize();
    const rb = R / dog.root.scale.x, rh = (R * 0.95) / face.getWorldScale(s).x;
    for (const u of this.bubbles) if ((u.head ? hr : br).distanceSqToPoint(u.rest) < (u.head ? rh * rh : rb * rb)) { if (this.tool === 'rub') { u.want = 1; u.done = true; } else u.want = 0; }
    dog.dirt.work(this.tool, br, hr, rb * 1.1, rh * 1.1, dt);
  }
  private spray() {
    const { cam } = this.orbit, from = new THREE.Vector3(0.34, -0.36, -1.5).applyMatrix4(cam.matrixWorld), D = 0.3, r = () => (Math.random() - 0.5) * 0.7, { hit } = this;
    this.hose.position.copy(from); this.hose.lookAt(hit);
    for (let k = 0; k < 7; k++) this.fx.spawn(from, (hit.x - from.x) / D + r(), (hit.y - from.y) / D + 4.9 * D + r(), (hit.z - from.z) / D + r(), 0.008 + Math.random() * 0.008, '#e6f6fd', D + 0.12);
  }

  update(dt: number) {
    this.t += dt; this.time += dt; this.frame(); const { bubbles, dog } = this;
    this.hose.visible = this.step === 'wash' && this.tool === 'rinse' && !!this.finger;
    this.room.duck.position.y = 0.38 + Math.sin(this.time * 1.7) * 0.012; this.room.duck.rotation.z = Math.sin(this.time * 1.3) * 0.08;
    if (this.step === 'wash') {
      this.work(dt);
      const n = bubbles.length, soaped = bubbles.reduce((s, b) => s + +b.done, 0) / n, left = bubbles.reduce((s, b) => s + b.want, 0) / n;
      // 差一點點就算搓完，不用找死角
      if (this.tool === 'rub' && soaped > 0.9 && soaped < 1) { for (const b of bubbles) { b.done = true; b.want = 1; } dog.dirt.soapAll(); panel.say('全身都是泡泡了，換沖水'); }
      if (this.tool === 'rinse' && soaped > 0.99 && left < 0.1) { for (const b of bubbles) b.want = 0; dog.dirt.clean(); this.finger = null; this.step = 'shake'; this.t = 0; panel.say('牠要甩水了'); this.bar(); }
      const k = 0.45 * soaped + 0.55 * soaped * (1 - left) * (this.tool === 'rinse' || soaped > 0.99 ? 1 : 0); panel.meter(this.step === 'shake' ? 1 : k, `乾淨 ${this.step === 'shake' ? 100 : Math.round(k * 100)}%`);
      if (this.tool === 'rinse' && this.finger && left < 0.02 && soaped < 0.9) panel.say('先搓泡泡，泥巴才沖得掉');
    } else if (this.step === 'shake' && this.t > 2.9) { this.step = 'done'; panel.say('洗好了，香噴噴'); this.bar(); }
    // 泡泡黏在骨頭上跟著動
    dog.root.updateMatrixWorld(true); const p = new THREE.Vector3();
    bubbles.forEach((b, i) => { b.k += (b.want - b.k) * Math.min(1, dt * 9); const s = Math.max(1e-4, b.r * b.k * (1 + 0.06 * Math.sin(this.time * 5 + i))); p.copy(b.at).applyMatrix4(b.on.matrixWorld); this.foam.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(p)); });
    this.foam.count = bubbles.length; this.foam.instanceMatrix.needsUpdate = true;
  }
}
