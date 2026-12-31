// 後院的房子、木露台、紅色遮陽棚，還有圍籬
import * as THREE from 'three';
import { BX, BZ, type V3, add, box, cyl, inst, mat, rnd } from './kit';
import { outerTrees } from './plants';

/** 圍籬的一面。nx、nz 是朝外的方向，鏡頭跑到外面時整面藏起來 */
export interface Wall { g: THREE.Group; nx: number; nz: number }

export function buildFences(yard: THREE.Group): Wall[] {
  const wood = mat('#fff'), walls: Wall[] = [];
  const side = (len: number, x: number, z: number, ry: number, nx: number, nz: number, trees: V3[]) => {
    const all = new THREE.Group(), g = new THREE.Group();
    yard.add(all); all.add(g);
    g.position.set(x, 0, z); g.rotation.y = ry;
    walls.push({ g: all, nx, nz });
    const k = Math.round(len / 0.42), w = len / k;
    inst(new THREE.BoxGeometry(w - 0.035, 2.35, 0.07), wood, k, (d, c, i) => {
      d.position.set(-len / 2 + w * (i + 0.5), 1.32 + rnd(-0.02, 0.02), 0);
      c.set('#b98a5a').offsetHSL(rnd(-0.01, 0.01), rnd(-0.06, 0.04), rnd(-0.06, 0.05));
    }, g);
    for (const y of [0.55, 2.05]) box(len, 0.13, 0.09, mat('#9a6f45'), 0, y, 0.08, g);
    box(len + 0.1, 0.08, 0.24, mat('#a67a4d'), 0, 2.54, 0.02, g);
    const posts = Math.round(len / 3.6);
    for (let i = 0; i <= posts; i++) box(0.2, 2.72, 0.2, mat('#8d643d'), -len / 2 + (i * len) / posts, 1.36, 0.03, g);
    outerTrees(trees, trees.length * 900, all);
  };
  side(12.4, 4.8, -BZ, 0, 0, -1, [[1, -13, 2.2], [5, -15, 3], [14, -12, 2.8]]);
  side(BZ * 2, BX, 0, -Math.PI / 2, 1, 0, [[16, -3, 2.4], [17, 6, 2.8]]);
  side(BZ * 2, -BX, 0, Math.PI / 2, -1, 0, [[-15, -3, 2.2], [-16, 5, 2.6]]);
  side(BX * 2, 0, BZ, Math.PI, 0, 1, [[-4, 16, 3], [8, 16, 2.6]]);
  return walls;
}

/** 房子占的範圍，鏡頭不能進去 */
export const HOUSE_BOX = new THREE.Box3(new THREE.Vector3(-11.6, -1, -10.6), new THREE.Vector3(-1.1, 8.2, -6.75));

/** 會滑開的那片玻璃門，還有門口的地面高度 */
export const DOOR = { x: -5.98, z: -6.9 };
export const porch = (x: number, z: number) => (Math.abs(x + 6.4) < 4.3 && z < -4.5 ? 0.4 : Math.abs(x + 6.4) < 1.3 && z < -4 ? 0.19 : 0);
export function buildHouse(g: THREE.Group) {
  const w = mat('#ece6da'), fr = mat('#3b3f40', { roughness: 0.5 }), x0 = -6.2, zf = -BZ + 0.93;
  box(9.6, 5.4, 3, w, x0, 2.7, -BZ - 0.6, g);
  inst(new THREE.BoxGeometry(9.62, 0.02, 0.03), mat('#cfc7b8'), 13, (d, _c, i) => d.position.set(x0, 0.4 + i * 0.4, -BZ + 0.91), g, false);
  const rf = add(new THREE.CylinderGeometry(3.1, 3.1, 10.8, 3, 1), mat('#6f5247'), g);
  rf.rotation.order = 'ZXY'; rf.rotation.set(0, 0, Math.PI / 2); rf.scale.set(0.62, 1, 1); rf.position.set(x0, 6.1, -BZ - 0.6);
  box(3.9, 2.95, 0.08, fr, -6.9, 1.86, zf, g);
  const gl = mat('#8fb4bf', { roughness: 0.12, metalness: 0.55 });
  box(1.72, 2.72, 0.05, gl, -7.82, 1.86, zf + 0.05, g);
  box(1.72, 2.72, 0.02, mat('#2a2522'), -5.98, 1.86, zf + 0.045, g);
  const door = box(1.72, 2.72, 0.04, gl, DOOR.x, 1.86, zf + 0.1, g);
  box(0.55, 2.6, 0.03, mat('#f6f1e6'), -8.36, 1.86, zf + 0.085, g);
  box(1.7, 1.3, 0.08, fr, -3.2, 2.35, zf, g); box(1.52, 1.12, 0.05, gl, -3.2, 2.35, zf + 0.05, g); box(1.9, 0.1, 0.26, w, -3.2, 1.66, zf + 0.1, g);
  box(4.6, 0.09, 1.9, mat('#d3281f'), -6.9, 3.85, -6.2, g).rotation.x = 0.28;
  for (const x of [-9, -4.8]) box(0.07, 0.07, 1.8, fr, x, 3.72, -6.2, g).rotation.x = 0.28;
  cyl(0.1, 0.16, 0.26, fr, -4.5, 2.9, zf + 0.18, g);
  inst(new THREE.BoxGeometry(8.6, 0.12, 0.27), mat('#fff'), 9, (d, c, i) => { d.position.set(-6.4, 0.34, -6.92 + i * 0.29); c.set('#a77b50').offsetHSL(0, 0, rnd(-0.05, 0.04)); }, g);
  box(8.5, 0.3, 2.45, mat('#6d4c30'), -6.4, 0.15, -5.78, g);
  box(2.6, 0.17, 0.5, mat('#a77b50'), -6.4, 0.1, -4.25, g);
  return door;
}

export function buildNeighbours(o: THREE.Object3D) {
  for (const [x, z, c] of [[11, -22, '#d8cfc0'], [-22, -8, '#cfd4d3'], [24, 1, '#dcd3c2']] as [number, number, string][]) {
    box(8, 5, 6, mat(c), x, 2.5, z, o);
    const f = add(new THREE.ConeGeometry(6.4, 2.6, 4), mat('#8b6657'), o);
    f.rotation.y = Math.PI / 4; f.position.set(x, 6.2, z);
  }
}
