// 院子共用的小工具：木板、圓柱、大量重複的東西
import * as THREE from 'three';
import { seeded } from '../core/util';

export const BX = 11, BZ = 8; // 院子半寬、半深
export const rnd = seeded(7);
export type V3 = [number, number, number];

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, o: THREE.MeshStandardMaterialParameters = {}) {
  const key = color + JSON.stringify({ ...o, map: o.map?.uuid });
  let m = cache.get(key);
  if (!m) cache.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o })));
  return m;
}
export function add(g: THREE.BufferGeometry, m: THREE.Material, o: THREE.Object3D) {
  const x = new THREE.Mesh(g, m);
  x.castShadow = x.receiveShadow = true;
  o.add(x);
  return x;
}
export function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, o: THREE.Object3D) {
  const b = add(new THREE.BoxGeometry(w, h, d), m, o);
  b.position.set(x, y, z);
  return b;
}
export function cyl(a: number, b: number, h: number, m: THREE.Material, x: number, y: number, z: number, o: THREE.Object3D, n = 20) {
  const c = add(new THREE.CylinderGeometry(a, b, h, n), m, o);
  c.position.set(x, y, z);
  return c;
}
export function inst(g: THREE.BufferGeometry, m: THREE.Material, n: number, f: (d: THREE.Object3D, c: THREE.Color, i: number) => void, o: THREE.Object3D, shadow = true) {
  const I = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); c.set('#fff');
    f(d, c, i);
    d.updateMatrix();
    I.setMatrixAt(i, d.matrix); I.setColorAt(i, c);
  }
  I.castShadow = shadow; I.receiveShadow = true; I.frustumCulled = false;
  o.add(I);
  return I;
}
