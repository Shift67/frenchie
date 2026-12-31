// 踏腳石、狗屋、水碗、繩結玩具、曬衣繩
import * as THREE from 'three';
import { CONFIG } from '../config';
import { STONES, wind } from './lawn';
import { add, box, cyl, mat, rnd } from './kit';

export function buildStones(o: THREE.Object3D) {
  for (const [x, z] of STONES) { const s = cyl(rnd(0.46, 0.56), 0.58, 0.09, mat('#a9a69d'), x, 0.04, z, o, 9); s.rotation.y = rnd(0, 3); s.scale.z = 0.82; }
}

export function buildKennel(o: THREE.Object3D) {
  const h = new THREE.Group(); h.position.set(5, 0, -4.4); h.rotation.y = -0.32; o.add(h);
  const w = mat('#d9c7a6'), rw = mat('#d3281f', { roughness: 0.7 }), tr = mat('#f4efe4');
  const wall = () => { const s = new THREE.Shape(); s.moveTo(-1.15, 0.15); s.lineTo(1.15, 0.15); s.lineTo(1.15, 1.55); s.lineTo(0, 2.45); s.lineTo(-1.15, 1.55); s.closePath(); return s; };
  const front = wall(), hole = new THREE.Path();
  hole.moveTo(-0.58, 0.18); hole.lineTo(-0.58, 1); hole.absarc(0, 1, 0.58, Math.PI, 0, true); hole.lineTo(0.58, 0.18); hole.closePath(); front.holes.push(hole);
  add(new THREE.ExtrudeGeometry(front, { depth: 0.1, bevelEnabled: false }), w, h).position.z = 1.05;
  add(new THREE.ExtrudeGeometry(wall(), { depth: 0.1, bevelEnabled: false }), w, h).position.z = -1.15;
  for (const x of [-1.1, 1.1]) box(0.1, 1.42, 2.2, w, x, 0.85, 0, h);
  box(2.3, 0.14, 2.3, mat('#8a6440'), 0, 0.08, 0, h);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5; box(0.4, 0.07, 2.75, rw, s * t * 1.42, 2.62 - t * 1.11, 0, h).rotation.z = -s * 0.594; }
  box(0.9, 0.26, 0.06, tr, 0, 1.86, 1.19, h);
  add(new THREE.CylinderGeometry(0.72, 0.78, 0.14, 30), mat('#7f8a90'), h).position.set(0, 0.2, 0.1);
}

export function buildToys(o: THREE.Object3D) {
  for (const [x, c, f] of [[2.95, '#d3281f', '#7a4b2a'], [2.2, '#f4efe4', '#7fb7cc']] as [number, string, string][]) {
    cyl(0.24, 0.32, 0.18, mat(c, { roughness: 0.35 }), x, 0.1, -2.05, o);
    cyl(0.2, 0.2, 0.02, mat(f, { roughness: f === '#7fb7cc' ? 0.08 : 0.95 }), x, 0.185, -2.05, o).castShadow = false;
  }
  const r = cyl(0.06, 0.06, 0.75, mat('#e9e0cc'), -1.7, 0.08, 2.2, o); r.rotation.set(Math.PI / 2, 0, 0.7);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.12, 12, 10), mat('#d3281f'), o).position.set(-1.7 + s * 0.24, 0.1, 2.2 - s * 0.28);
}

export function buildClothesline(o: THREE.Object3D) {
  for (const z of [-3.2, 3.2]) cyl(0.06, 0.07, 2.5, mat('#cfd2d2', { roughness: 0.4 }), -9.4, 1.25, z, o);
  cyl(0.012, 0.012, 6.4, mat('#eee'), -9.4, 2.4, 0, o).rotation.x = Math.PI / 2;
  for (const [z, w, h, c] of [[-1.7, 1.5, 1.25, '#f4efe4'], [0.1, 1.1, 0.95, '#5b86a8'], [1.6, 0.95, 1.1, '#e8b63a']] as [number, number, number, string][]) {
    const g = new THREE.PlaneGeometry(w, h, 16, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 7 + z) * 0.06 * (1 - (p.getY(i) / h + 0.5) * 0.8));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.uniforms.wind = wind;
      s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float hang = ${(h / 2).toFixed(3)} - position.y;
        transformed.z += hang * hang * ${(0.1 * CONFIG.yard.wind).toFixed(3)} * (sin(wind*1.3 + ${z.toFixed(1)}) + .4*sin(wind*2.9 + position.x*3. + ${z.toFixed(1)}));`);
    };
    const cloth = add(g, m, o); cloth.rotation.y = Math.PI / 2; cloth.position.set(-9.4, 2.4 - h / 2, z);
  }
}
