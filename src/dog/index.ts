import * as THREE from 'three';
import { CONFIG } from '../config';
import { Spring, chase, clamp, smooth } from '../core/util';
import type { Ball } from '../ball/ball';
import { BALL_R } from '../ball/physics';
import type { FaceData } from '../face/types';
import { Puff } from '../face/puff';
import { createBodyGeometry, createCollar, createEarGeometry, furMaterial } from './body';
import { type Command, type Extra, Machine, type Touch, type World } from './machine';
import { CHANNELS, POSE0, type Pose, Rig } from './rig';
import { Lying } from './lie';
import { Sitting } from './sit';
import { STATES, bow } from './states';
import { type Hit, TouchMap } from './touch';
import { Walker } from './walk';

/** 頭的原點（下巴附近）放在脖子前面一點 */
const HEAD_AT = new THREE.Vector3(0, -0.36, 0.42);

export class Dog {
  root = new THREE.Group();
  touch: Touch = { on: false, zone: 'head', x: 0, y: 0, joy: 0, speed: 0 };
  machine = new Machine(STATES);
  walk = new Walker();
  cmd: Command = { sit: false, lie: false, fetch: false, base: null };
  readonly sitting = new Sitting();
  readonly lying = new Lying();
  /** 跑多累，0 到 1，會喘 */
  tired = 0;
  /** 圓牌現在晃多快 */
  jingle = 0;
  /** 嘴巴前面放球的位置（世界座標） */
  readonly mouth = new THREE.Vector3();
  /** 低頭時嘴巴離身體中心多遠 */
  private reach = 0.9;
  private lips = new THREE.Vector3(); private front = new THREE.Vector3();
  map: TouchMap;
  puff: Puff | null = null;
  private rig = new Rig();
  private headRoot = new THREE.Group();
  private pose: Pose = { ...POSE0 };
  private want: Pose = { ...POSE0 };
  private springs = Object.fromEntries(CHANNELS.map((c) => [c, new Spring(0, 7)])) as Record<keyof Pose, Spring>;
  private extra = { wag: new Spring(0, 5), look: new Spring(1, 4) };
  private lookYaw = 0; private lookPitch = 0;
  private wagPhase = 0; private breathPhase = 0;
  private twitch = { L: { wait: 3, t: 9 }, R: { wait: 5, t: 9 } };
  private pressHead = { value: new THREE.Vector4(0, 0, 0, 0) };
  private pressBody = { value: new THREE.Vector4(0, 0, 0, 0) };
  private breath = { value: 0 };
  private dentV = 0; private dentOn: 'head' | 'body' = 'head';
  private ears: THREE.Mesh[] = [];
  private tag: THREE.Object3D; private tagSwing = { x: 0, v: 0, last: 0 };
  private headSize = CONFIG.head.size;

  constructor(scene: THREE.Scene, private ball: Ball) {
    const { root, rig } = this, fur = furMaterial(this.pressBody, this.breath);
    const body = new THREE.SkinnedMesh(createBodyGeometry(), fur);
    body.castShadow = body.receiveShadow = true; body.frustumCulled = false;
    root.add(rig.bones.pelvis, body); body.bind(rig.skeleton, new THREE.Matrix4());
    rig.bones.head.add(this.headRoot); this.headRoot.position.copy(HEAD_AT);
    const eg = createEarGeometry(), earFur = furMaterial();
    for (const k of ['earL', 'earR'] as const) {
      const e = new THREE.Mesh(eg, earFur); e.castShadow = e.receiveShadow = true;
      if (k === 'earR') e.scale.x = -1;
      rig.bones[k].add(e); this.headRoot.add(rig.bones[k]); this.ears.push(e);
    }
    const collar = createCollar(); this.tag = collar.tag;
    rig.bones.neck.add(collar.group); collar.group.position.set(0, 0.2, 0.27); collar.group.rotation.x = 0.62;
    this.map = new TouchMap(rig.bones, () => this.headRoot, () => this.puff!.frame);
    root.scale.setScalar(CONFIG.dogScale); root.position.set(0, 0, 1);
    scene.add(root);
  }

  setFace(face: FaceData) {
    const old = this.puff;
    this.puff = new Puff(face, this.pressHead);
    if (old) { this.headRoot.remove(old.mesh); old.dispose(); }
    this.headRoot.add(this.puff.mesh);
    this.map.headParts = [this.puff.mesh, ...this.ears];
    const { L, R, size } = this.puff.ears, b = this.rig.bones;
    b.earL.position.copy(L.at); b.earR.position.copy(R.at);
    b.earL.scale.setScalar(size); b.earR.scale.setScalar(size);
    this.rig.earRest = { L: L.tilt, R: -R.tilt };
    // 找臉在嘴巴高度最凸的地方，球就放在那前面
    const p = this.puff.mesh.geometry.attributes.position, { x, y } = this.puff.lips; let z = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.12 && Math.abs(p.getY(i) - y) < 0.12) z = Math.max(z, p.getZ(i));
    this.lips.set(x, y - 0.17, z); // 球比嘴巴大，放低一點才不會蓋住鼻子
    this.measure();
  }
  setHeadSize(s: number) { this.headSize = clamp(s, CONFIG.head.min, CONFIG.head.max); this.headRoot.scale.setScalar(this.headSize); if (this.puff) this.measure(); }

  /** 先擺一次低頭的姿勢，量嘴巴構得到多遠。頭的大小和照片不同，距離就不同 */
  private measure() {
    const p = { ...POSE0 }; bow(p, 1); this.rig.apply(p); this.findMouth();
    this.reach = clamp(Math.hypot(this.mouth.x - this.root.position.x, this.mouth.z - this.root.position.z), 0.6, 1.15);
    this.rig.apply(this.pose); this.findMouth();
  }
  private findMouth() {
    this.headRoot.updateWorldMatrix(true, false);
    this.front.set(0, 0, 1).transformDirection(this.headRoot.matrixWorld);
    this.mouth.copy(this.lips).applyMatrix4(this.headRoot.matrixWorld).addScaledVector(this.front, BALL_R * 0.6);
  }

  /** 手指碰到狗。strokes 是滑了多遠（畫面短邊的比例） */
  petStart(h: Hit) { this.touch.on = true; this.petMove(h, 0); if (this.machine.current.idle) this.machine.go('pet'); }
  petMove(h: Hit, stroke: number) {
    const t = this.touch;
    if (!t.on) return;
    t.zone = h.zone; t.x = h.x; t.y = h.y;
    t.joy = Math.min(1, t.joy + stroke / CONFIG.pet.fullStroke);
    t.speed = Math.min(1, t.speed + stroke * 5);
    const part = h.onHead ? 'head' : 'body';
    // 換地方時先把舊的凹陷收掉，不要留在原處
    if (part !== this.dentOn) { (part === 'head' ? this.pressBody : this.pressHead).value.w = 0; this.dentOn = part; this.dentV = 0; }
    (h.onHead ? this.pressHead : this.pressBody).value.set(h.local.x, h.local.y, h.local.z, (h.onHead ? this.pressHead : this.pressBody).value.w);
  }
  petEnd() { this.touch.on = false; }

  update(dt: number, time: number, cam: THREE.Vector3) {
    const { touch, want, pose, springs, machine, walk, ball, cmd } = this, P = CONFIG.pet, I = CONFIG.idle;
    if (!touch.on) touch.joy *= Math.exp(-dt / P.calmDown); else touch.joy = Math.max(0.05, touch.joy * Math.exp(-dt / (P.calmDown * 6)));
    if (touch.joy < 0.002) touch.joy = 0;
    touch.speed *= Math.exp(-dt * 5);

    // 鏡頭在狗的哪個方向
    const dx = cam.x - this.root.position.x, dz = cam.z - this.root.position.z, r = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz) - this.root.rotation.y, camYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const w: World = { dt, time, camYaw, camPitch: Math.atan2(cam.y - 1.1, r), touch, walk, ball, cmd, sit: Math.max(this.sitting.k, this.lying.k), toCam: Math.atan2(dx, dz), reach: this.reach, mouth: this.mouth };

    Object.assign(want, POSE0);
    const ex: Extra = { wag: 0, look: 1, breath: 1, ball: false };
    walk.stop();
    machine.update(w, want, ex);
    this.sitting.update(dt, cmd.sit && !!machine.current.sit && (walk.settled || this.sitting.k > 0)); // 站穩了才坐
    this.lying.update(dt, cmd.lie && !cmd.sit && !!machine.current.sit && (walk.settled || this.lying.k > 0), touch.joy > 0.05);
    walk.resetHome(); this.sitting.pose(want, walk); this.lying.pose(want, walk);
    ex.look *= 1 - this.lying.sleepy * 0.75;
    walk.update(dt);
    this.root.position.set(walk.x, 0, walk.z); this.root.rotation.y = walk.yaw;
    const wag = this.extra.wag.to(ex.wag, dt), look = this.extra.look.to(ex.look, dt);
    const fast = machine.current.speed;
    for (const c of CHANNELS) pose[c] = springs[c].to(want[c], dt, fast?.[c] ?? 6);

    // 看鏡頭：太後面就不勉強回頭
    let gazeY = camYaw, gazeP = w.camPitch, sharp = I.lookSpeed;
    if (ex.ball) {
      const bx = ball.pos.x - walk.x, bz = ball.pos.z - walk.z, a = Math.atan2(bx, bz) - walk.yaw;
      gazeY = Math.atan2(Math.sin(a), Math.cos(a)); gazeP = Math.atan2(ball.pos.y - 0.9, Math.max(0.6, Math.hypot(bx, bz))); sharp = 9;
    }
    const reach = Math.abs(gazeY) > 2.3 ? 0.35 : 1, k = chase(sharp, dt);
    this.lookYaw += (clamp(gazeY, -I.lookYaw, I.lookYaw) * reach - this.lookYaw) * k;
    this.lookPitch += (clamp(gazeP, -0.35, 0.45) * reach - this.lookPitch) * k;
    pose.neckY += this.lookYaw * look * 0.42; pose.headY += this.lookYaw * look * 0.58;
    pose.headP -= this.lookPitch * look * 0.7; pose.neckP -= this.lookPitch * look * 0.15;

    // 走和跑：身體跟著腳的節奏起伏，跑快時背一弓一伸，轉彎時往裡面傾
    const go = smooth(0.1, 0.8, walk.speed), gallop = smooth(2.4, 3.1, walk.speed), ph = walk.phase * Math.PI * 2;
    pose.y += go * (Math.sin(ph * 2) * 0.025 * (1 - gallop) - 0.13) + gallop * (Math.sin(ph + 2.6) * 0.07 - 0.07);
    pose.pitch += gallop * Math.sin(ph + 1) * 0.07; pose.bend += gallop * Math.sin(ph + 0.4) * 0.16;
    pose.neckP -= gallop * Math.sin(ph + 1) * 0.12 - go * 0.05; pose.headP += gallop * Math.sin(ph + 0.2) * 0.05;
    pose.roll += go * (1 - gallop) * Math.sin(ph) * 0.035 - clamp(walk.yawRate * walk.speed * 0.022, -0.16, 0.16);
    const flap = gallop * (0.35 + Math.sin(ph - 0.8) * 0.3) + go * (1 - gallop) * Math.sin(ph * 2 - 1) * 0.08;
    pose.earL += flap; pose.earR += flap;

    // 搖屁股：骨盆左右甩，胸口反方向抵銷，頭盡量穩住
    this.wagPhase += dt * Math.PI * 2 * P.wagSpeed * (0.72 + 0.28 * wag);
    const s = Math.sin(this.wagPhase) * wag * P.wagSize, s2 = Math.sin(this.wagPhase - 0.9) * wag;
    pose.yaw += s; pose.side -= s * 1.25; pose.x -= s * 0.42; pose.roll += s * 0.22; pose.neckY += s * 0.2;
    pose.tailY += s2 * 0.85; pose.tailP += wag * 0.25;

    this.tired = clamp(this.tired + (walk.speed > 1.8 ? dt / 5 : -dt / 9), 0, 1);
    // 呼吸，越開心喘越快
    this.breathPhase += dt * Math.PI * 2 * (I.breathsPerMinute / 60) * (1 + touch.joy * 0.8 + this.tired * 3.5);
    const br = 0.5 + 0.5 * Math.sin(this.breathPhase);
    this.breath.value = br * I.breathSize * 2; pose.neckP -= br * 0.012; pose.y += (br - 0.5) * 0.012;

    // 耳朵偶爾抖一下
    for (const [side, ch] of [['L', 'earL'], ['R', 'earR']] as const) {
      const e = this.twitch[side]; e.t += dt; e.wait -= dt;
      if (e.wait < 0) { e.t = 0; e.wait = I.earTwitch[0] + Math.random() * (I.earTwitch[1] - I.earTwitch[0]); }
      if (e.t < 0.5) pose[ch] += Math.sin(e.t * 42) * Math.exp(-e.t * 9) * 0.34;
    }

    // 凹陷：壓下去、放開彈回來
    const press = this.dentOn === 'head' ? this.pressHead.value : this.pressBody.value;
    const depth = touch.on ? P.dent * (this.dentOn === 'head' ? 1 / this.headSize : 1) : 0;
    for (let left = dt; left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.dentV += ((depth - press.w) * P.dentSpring - this.dentV * 15) * h; press.w += this.dentV * h;
    }

    walk.pose(this.rig);
    this.rig.apply(pose);
    this.findMouth();
    if (ball.hold === 'mouth') ball.carry(this.mouth);

    // 圓牌晃
    const T = this.tagSwing, move = (pose.yaw + pose.neckY + pose.headR - T.last) / Math.max(dt, 1e-3); T.last = pose.yaw + pose.neckY + pose.headR;
    T.v += (-T.x * 90 - T.v * 4 - clamp(move, -6, 6) * 6) * Math.min(dt, 0.03); T.x = clamp(T.x + T.v * Math.min(dt, 0.03), -0.7, 0.7);
    this.jingle = Math.abs(T.v);
    this.tag.rotation.set(-0.62 - pose.neckP, 0, T.x);
  }

  triangles() { let n = 0; this.root.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && o.visible) n += (g.index ? g.index.count : g.attributes.position.count) / 3; }); return n; }
}
