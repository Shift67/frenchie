// 鏡頭：繞著狗轉，不會鑽到地底下或房子裡
import * as THREE from 'three';
import { CONFIG } from '../config';
import { chase, clamp, lerp, smooth } from '../core/util';

const C = CONFIG.camera;
export class OrbitCam {
  cam = new THREE.PerspectiveCamera(C.fov, 1, 0.1, 200);
  private yaw = 0.45; private pitch = 0.12; private zoom = 1;
  private to = { yaw: 0.45, pitch: 0.12, zoom: 1 };
  private follow = new THREE.Vector3(0, 0, 1);
  readonly target = new THREE.Vector3();
  private dir = new THREE.Vector3(); private hit = new THREE.Vector3(); private ray = new THREE.Ray();

  constructor(private solid: THREE.Box3) {}
  resize(w: number, h: number) { this.cam.aspect = w / Math.max(1, h);
    // 下面有按鈕，畫面中心往上移一點，腳才不會被擋到
    this.cam.setViewOffset(w, h, 0, Math.min(46, h * 0.07), w, h); this.cam.updateProjectionMatrix(); }
  turn(dx: number, dy: number) {
    this.to.yaw -= dx * C.turnSpeed;
    this.to.pitch = clamp(this.to.pitch + dy * C.turnSpeed * 0.7, -0.14, 1.25);
  }
  scale(f: number) { this.to.zoom = clamp(this.to.zoom * f, C.zoomMin, C.zoomMax); }
  /** 轉到狗的正面附近，走最近的那一邊 */
  lookAtFace(dogYaw: number, now = false) {
    const want = dogYaw + 0.35;
    this.yaw = this.yaw % (Math.PI * 2);
    this.to.yaw = this.yaw + Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.to.pitch = 0.1; this.to.zoom = 0.85;
    if (now) { this.yaw = this.to.yaw; this.pitch = this.to.pitch; this.zoom = this.to.zoom; }
  }
  /** 測試截圖用 */
  set(yaw: number, pitch: number, zoom: number) { this.to = { yaw, pitch, zoom }; Object.assign(this, this.to); }

  update(dt: number, dog: THREE.Vector3) {
    const k = chase(C.follow, dt);
    this.yaw += (this.to.yaw - this.yaw) * k; this.pitch += (this.to.pitch - this.pitch) * k; this.zoom += (this.to.zoom - this.zoom) * k;
    this.follow.lerp(dog, chase(4, dt));
    // 拉遠時慢慢改看整個院子
    const far = smooth(1.3, 2.9, this.zoom), t = this.target;
    t.set(lerp(this.follow.x, 0, far), lerp(0.95, 0.5, far), lerp(this.follow.z, -1.6, far));
    let r = Math.max(C.distance, (C.distance * 0.6) / Math.min(1, this.cam.aspect)) * this.zoom;
    this.dir.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    this.ray.set(t, this.dir);
    const h = this.ray.intersectBox(this.solid, this.hit);
    if (h) r = Math.min(r, Math.max(1.6, h.distanceTo(t) - 0.35));
    this.cam.position.copy(t).addScaledVector(this.dir, r);
    this.cam.position.y = Math.max(C.minHeight, this.cam.position.y);
    this.cam.lookAt(t);
  }
}
