// 大樹、灌木、花、圍籬外的樹
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { type V3, add, box, cyl, inst, mat, rnd } from './kit';

type Blob = [number, number, number, number];

/** 圓一點、微微捲起來的葉子，不是方形紙片 */
function leafGeometry() {
  const n = 6, P = [0, 0, 0.028], I: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, x = Math.cos(a) * 0.16, y = Math.sin(a) * 0.105 * (1 - 0.28 * Math.cos(a));
    P.push(x, y, -0.03 * (x * x) / 0.0256);
    I.push(0, i + 1, ((i + 1) % n) + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(n + 1).fill([0, 0, 1]).flat(), 3));
  g.setIndex(I);
  return g;
}

/** 葉子的明暗跟著整團樹叢走，看起來才是一團，不是一片一片 */
function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute vec3 puffNormal;\n' + s.vertexShader.replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * puffNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
  };
  return m;
}
const leaf = leafGeometry(), leafMat = leafMaterial();

export function foliage(list: Blob[], n: number, [dark, mid, light]: string[], size: number, o: THREE.Object3D) {
  n = Math.round(n * CONFIG.yard.leaves);
  const coreMat = mat(`#${new THREE.Color(dark).lerp(new THREE.Color(mid), 0.55).getHexString()}`, { roughness: 1 });
  for (const [x, y, z, a] of list) {
    const ico = new THREE.IcosahedronGeometry(a * 0.9, 4); ico.deleteAttribute('uv'); ico.deleteAttribute('normal');
    const g = mergeVertices(ico, 1e-3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i) / a, Y = p.getY(i) / a, Z = p.getZ(i) / a, k = 1 + 0.07 * (Math.sin(X * 6 + x) + Math.sin(Y * 7 + z) + Math.sin(Z * 6 + y));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    add(g, coreMat, o).position.set(x, y, z);
  }
  const total = list.reduce((s, b) => s + b[3] ** 2, 0), v = new THREE.Vector3(), k = new THREE.Vector3(), N = new Float32Array(n * 3);
  const cd = new THREE.Color(dark), cm = new THREE.Color(mid), cl = new THREE.Color(light);
  const g = leaf.clone();
  inst(g, leafMat, n, (d, c, i) => {
    let r = rnd(0, total), b = list[0];
    for (const q of list) { b = q; r -= q[3] ** 2; if (r <= 0) break; }
    v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    const depth = rnd(0.86, 1.1);
    d.position.set(b[0], b[1], b[2]).addScaledVector(v, b[3] * depth);
    k.copy(d.position).add(v).add(new THREE.Vector3(rnd(-0.55, 0.55), rnd(-0.2, 0.7), rnd(-0.55, 0.55)));
    d.lookAt(k); d.rotateZ(rnd(0, 6.3)); d.scale.setScalar(size * rnd(0.7, 1.25));
    // 顏色：裡面和底下深、外面和上面淺，中間慢慢過渡
    const t = THREE.MathUtils.clamp(0.42 + v.y * 0.36 + (depth - 0.98) * 1.4 + rnd(-0.1, 0.1), 0, 1);
    if (t < 0.4) c.copy(cd).lerp(cm, 0.35 + (t / 0.4) * 0.65); else c.copy(cm).lerp(cl, (t - 0.4) / 0.6);
    v.y += 0.25; v.normalize().toArray(N, i * 3);
  }, o);
  g.setAttribute('puffNormal', new THREE.InstancedBufferAttribute(N, 3));
}

const BARK = () => mat('#6b4c35');

export function buildTree(o: THREE.Object3D) {
  const bk = BARK(), t = add(new THREE.CylinderGeometry(0.3, 0.55, 3.6, 14, 5), bk, o);
  t.position.set(8.6, 1.7, -4.6);
  for (const [x, z, a, b] of [[8.1, -4.4, 0.5, 0.1], [9.2, -4.7, -0.55, 0.1], [8.7, -5.2, 0, -0.5]]) cyl(0.12, 0.22, 1.9, bk, x, 3.8, z, o).rotation.set(b, 0, a);
  foliage([[8.5, 5.2, -4.6, 1.75], [7.1, 4.7, -4.1, 1.15], [9.9, 4.8, -4.8, 1.25], [8.6, 4.7, -3.3, 1.1], [8.5, 6.4, -5, 1.2], [7.6, 5.8, -5.4, 1.1]], 8200, ['#2f4f22', '#4a762e', '#94bb50'], 1, o);
}

export function buildFlowerbed(o: THREE.Object3D) {
  const bu: Blob[] = [];
  for (let i = 0; i < 9; i++) bu.push([-0.5 + i * 0.95, 0.38 + rnd(-0.05, 0.1), -7.35 + rnd(-0.1, 0.1), rnd(0.45, 0.62)]);
  for (let i = 0; i < 7; i++) bu.push([10.45, 0.4, -2.2 + i * 1.25, rnd(0.42, 0.6)]);
  foliage(bu, 6000, ['#335425', '#4f7c32', '#8cb04f'], 0.6, o);
  box(9.4, 0.12, 1.2, mat('#5e4632'), 3.4, 0.02, -7.4, o);
  box(0.95, 0.12, 10, mat('#5e4632'), 10.5, 0.02, 1.6, o);
  const fc = ['#f2efe6', '#e8b63a', '#d3281f', '#e58fa0'];
  inst(new THREE.IcosahedronGeometry(0.085, 1), mat('#fff'), 150, (d, c, i) => {
    const b = bu[i % bu.length], a = rnd(0, 6.3), u = rnd(0.2, 1);
    d.position.set(b[0] + Math.cos(a) * b[3] * 0.8 * (1 - u * 0.4), b[1] + b[3] * u, b[2] + Math.sin(a) * b[3] * 0.8);
    d.scale.set(1.2, 0.7, 1.2);
    c.set(fc[Math.floor((i % bu.length) / 2) % 4]);
  }, o);
}

/** 圍籬外的樹：跟著那一面圍籬一起藏 */
export function outerTrees(spots: V3[], n: number, o: THREE.Object3D) {
  const list: Blob[] = [], bk = BARK();
  for (const [x, z, a] of spots) {
    list.push([x, 2.6, z, a], [x + 1.3, 3.3, z + 0.6, a * 0.7]);
    cyl(0.25, 0.35, 2.4, bk, x, 1.2, z, o);
  }
  foliage(list, n, ['#4d6d3c', '#64894a', '#a3c273'], 1.7, o);
}
