// 障礙賽場：人工草皮、圍板、看台和觀眾，還有各種障礙。每一關的擺法在 COURSES
import * as THREE from 'three';
import { add, box, cyl, inst, mat } from '../yard/kit';
import { seeded } from '../core/util';

export type P2 = [number, number];
/** 場地的半長、半寬 */
export const ARENA = { x: 10.4, z: 6.2 };
/** jump：a 是衝過去的方向（0 往右，90 往下）。tunnel：彎過哪些點。weave：第一根到最後一根。ramp：斜坡中心和方向 */
type Item = { kind: 'jump'; at: P2; a: number } | { kind: 'tunnel'; pts: P2[] } | { kind: 'weave'; from: P2; to: P2 } | { kind: 'ramp'; at: P2; a: number };
/** 加一關就多寫一筆 */
export const COURSES: { name: string; start: P2; end: P2; items: Item[] }[] = [
  { name: '第一關 暖身', start: [-9, 3], end: [9.2, -1.4], items: [
    { kind: 'jump', at: [-5.6, 3], a: 0 }, { kind: 'jump', at: [-2.4, 3], a: 0 }, { kind: 'tunnel', pts: [[0.4, 2.8], [2, 2.2], [3, 0.8]] }, { kind: 'weave', from: [4.3, -1.4], to: [7.7, -1.4] }] },
  { name: '第二關 繞一圈', start: [-9, -3.8], end: [-9, 3.8], items: [
    { kind: 'jump', at: [-6, -3.8], a: 0 }, { kind: 'ramp', at: [-2.2, -3.8], a: 0 }, { kind: 'jump', at: [2, -3.8], a: 0 }, { kind: 'tunnel', pts: [[5, -3.4], [7.2, -1.8], [7.4, 0.8], [5.6, 2.8]] },
    { kind: 'jump', at: [2.8, 3.7], a: 180 }, { kind: 'weave', from: [0.4, 3.8], to: [-3, 3.8] }, { kind: 'jump', at: [-6, 3.8], a: 180 }] },
  { name: '第三關 大迴旋', start: [-9, 0], end: [9.2, 0], items: [
    { kind: 'jump', at: [-6.6, -1.7], a: -45 }, { kind: 'tunnel', pts: [[-4.2, -3.9], [-2.4, -4.3], [-0.6, -3.9]] }, { kind: 'ramp', at: [2.8, -3.7], a: 0 }, { kind: 'jump', at: [7, -1.9], a: 90 }, { kind: 'jump', at: [6.3, 2.3], a: 135 },
    { kind: 'weave', from: [3.9, 4.2], to: [0.5, 4.2] }, { kind: 'jump', at: [-2.4, 3.6], a: 180 }, { kind: 'jump', at: [-2.6, 0.5], a: 0 }, { kind: 'jump', at: [1.6, 0.2], a: 0 }] },
];

/** 斜坡半長、半寬、頂點高度 */
const RAMP = { l: 1.7, w: 0.62, h: 0.72 };
export interface Jump { x: number; z: number; dx: number; dz: number; bar: THREE.Group; fell: number; id: number }
/** 碰到就會照著中線走完的障礙 */
export interface Guide { line: P2[]; near: number; speed: number; id: number }
export interface Course { root: THREE.Group; jumps: Jump[]; guides: Guide[]; poles: { x: number; z: number; g: THREE.Object3D; tilt: number }[]; count: number; ground: (x: number, z: number) => number }

const red = () => mat('#d3281f', { roughness: 0.5 }), white = () => mat('#f6f5f1', { roughness: 0.5 });
function sign(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = 96; const q = c.getContext('2d')!;
  q.fillStyle = '#161616'; q.beginPath(); q.arc(48, 48, 46, 0, 7); q.fill(); q.fillStyle = '#fff'; q.font = '700 62px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(String(n), 48, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); s.scale.setScalar(0.62); return s;
}
function gate(p: P2, text: string, color: string, o: THREE.Object3D) {
  for (const s of [-1, 1]) cyl(0.06, 0.06, 2.3, white(), p[0], 1.15, p[1] + s * 1.05, o);
  const c = document.createElement('canvas'); c.width = 512; c.height = 112; const q = c.getContext('2d')!;
  q.fillStyle = color; q.fillRect(0, 0, 512, 112); q.fillStyle = '#fff'; for (let i = 0; i < 32; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2 && (i < 6 || i > 25)) q.fillRect(i * 16, j * 16, 16, 16);
  q.font = '700 78px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(text, 256, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const b = box(0.05, 0.48, 2.2, mat(color), p[0], 2.2, p[1], o);
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.48), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); f.position.set(s * 0.03, 0, 0); f.rotation.y = (s * Math.PI) / 2; b.add(f); }
}

export function buildCourse(i: number): Course {
  const root = new THREE.Group(), C = COURSES[i], out: Course = { root, jumps: [], guides: [], poles: [], count: C.items.length, ground: () => 0 }, ramps: { x: number; z: number; c: number; s: number }[] = [];
  gate(C.start, '起點', '#161616', root); gate(C.end, '終點', '#d3281f', root);
  C.items.forEach((it, id) => {
    const no = sign(id + 1); root.add(no);
    if (it.kind === 'jump') {
      const a = (it.a * Math.PI) / 180, g = new THREE.Group(); g.position.set(it.at[0], 0, it.at[1]); g.rotation.y = -a; root.add(g);
      for (const s of [-1, 1]) { cyl(0.045, 0.045, 0.9, white(), 0, 0.45, s * 0.86, g); box(0.5, 0.06, 0.12, red(), 0, 0.03, s * 0.86, g); box(0.05, 0.5, 0.34, s < 0 ? red() : mat('#2f6fb5'), 0, 0.4, s * 1.08, g); }
      const bar = new THREE.Group(); bar.position.y = 0.36; g.add(bar);
      for (let k = 0; k < 7; k++) cyl(0.036, 0.036, 0.24, k % 2 ? white() : red(), 0, 0, (k - 3) * 0.24, bar, 12).rotation.x = Math.PI / 2;
      no.position.set(it.at[0] - Math.sin(a) * 1.08, 1.2, it.at[1] + Math.cos(a) * 1.08);
      out.jumps.push({ x: it.at[0], z: it.at[1], dx: Math.cos(a), dz: Math.sin(a), bar, fell: -1, id });
    } else if (it.kind === 'tunnel') {
      const curve = new THREE.CatmullRomCurve3(it.pts.map(([x, z]) => new THREE.Vector3(x, 0.72, z))), L = curve.getLength(), n = Math.round(L / 0.2);
      const blue = mat('#2f6fb5', { roughness: 0.6, side: THREE.DoubleSide }), deep = mat('#24578f', { roughness: 0.6 });
      add(new THREE.TubeGeometry(curve, 40, 0.84, 28), blue, root);
      for (let k = 0; k <= n; k++) { const p = curve.getPointAt(k / n), r = add(new THREE.TorusGeometry(0.84, 0.07, 8, 28), k % 2 ? deep : k === 0 || k === n ? white() : blue, root); r.position.copy(p); r.lookAt(p.add(curve.getTangentAt(k / n))); }
      const line: P2[] = curve.getSpacedPoints(16).map((p) => [p.x, p.z]), a = curve.getTangentAt(0), b = curve.getTangentAt(1), m = curve.getPointAt(0.5);
      line.unshift([line[0][0] - a.x * 0.7, line[0][1] - a.z * 0.7]); const e = line[line.length - 1]; line.push([e[0] + b.x * 0.7, e[1] + b.z * 0.7]);
      out.guides.push({ line, near: 0.95, speed: 3.1, id }); no.position.set(m.x, 1.95, m.z);
    } else if (it.kind === 'weave') {
      const n = 5, [ax, az] = it.from, [bx, bz] = it.to, l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, gap = l / (n - 1), line: P2[] = [[ax - ux * 1.1, az - uz * 1.1]];
      for (let k = 0; k < n; k++) {
        const x = ax + ux * gap * k, z = az + uz * gap * k, s = k % 2 ? -1 : 1, g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
        for (let j = 0; j < 4; j++) cyl(0.035, 0.035, 0.3, (j + k) % 2 ? white() : red(), 0, 0.15 + j * 0.3, 0, g, 12);
        out.poles.push({ x, z, g, tilt: 0 }); line.push([x - uz * 0.46 * s, z + ux * 0.46 * s]);
      }
      box(l + 0.3, 0.02, 0.1, mat('#d9d4c8'), (ax + bx) / 2, 0.02, (az + bz) / 2, root).rotation.y = -Math.atan2(uz, ux);
      line.push([bx + ux * 1, bz + uz * 1]); out.guides.push({ line, near: 0.85, speed: 2.5, id }); no.position.set(ax - ux * 0.1, 1.6, az - uz * 0.1);
    } else {
      const a = (it.a * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), g = new THREE.Group(), slope = Math.atan2(RAMP.h, RAMP.l), len = Math.hypot(RAMP.h, RAMP.l); g.position.set(it.at[0], 0, it.at[1]); g.rotation.y = -a; root.add(g);
      for (const k of [-1, 1]) {
        const b = box(len, 0.07, RAMP.w * 2, mat(k < 0 ? '#f2b51d' : '#2f6fb5'), (k * RAMP.l) / 2, RAMP.h / 2 - 0.035, 0, g); b.rotation.z = -k * slope;
        for (let j = -2; j <= 2; j++) box(0.05, 0.03, RAMP.w * 2, white(), (j * len) / 5.5, 0.045, 0, b);
        for (const z of [-1, 1]) box(0.07, RAMP.h * 0.72, 0.07, white(), k * 0.45, RAMP.h * 0.34, z * (RAMP.w - 0.06), g);
      }
      ramps.push({ x: it.at[0], z: it.at[1], c, s }); const line: P2[] = []; for (let k = -6; k <= 6; k++) line.push([it.at[0] + (c * RAMP.l * k) / 4.6, it.at[1] + (s * RAMP.l * k) / 4.6]);
      out.guides.push({ line, near: 0.8, speed: 2.7, id }); no.position.set(it.at[0], 1.35, it.at[1] - 0.8);
    }
  });
  out.ground = (x, z) => { for (const r of ramps) { const a = x - r.x, b = z - r.z, u = Math.abs(a * r.c + b * r.s), v = Math.abs(-a * r.s + b * r.c); if (u < RAMP.l && v < RAMP.w + 0.15) return RAMP.h * (1 - u / RAMP.l); } return 0; };
  return out;
}

/** 場地和看台。crowd 是觀眾，歡呼時會跳 */
export function buildArena() {
  const g = new THREE.Group(), R = seeded(11), { x: X, z: Z } = ARENA;
  const far = add(new THREE.CircleGeometry(88, 48), mat('#87a65c'), g); far.rotation.x = -Math.PI / 2; far.position.y = -0.04; far.castShadow = false;
  const apron = add(new THREE.PlaneGeometry(X * 2 + 7, Z * 2 + 8), mat('#c9bfa9'), g); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; apron.castShadow = false;
  inst(new THREE.PlaneGeometry(X / 4, Z * 2).rotateX(-Math.PI / 2), mat('#fff'), 8, (d, c, i) => { d.position.set(-X + (X / 4) * (i + 0.5), 0, 0); c.set(i % 2 ? '#4f8f4a' : '#5b9d55'); }, g, false);
  for (const [w, d, x, z] of [[X * 2 - 0.4, 0.08, 0, Z - 0.35], [X * 2 - 0.4, 0.08, 0, -Z + 0.35], [0.08, Z * 2 - 0.7, X - 0.2, 0], [0.08, Z * 2 - 0.7, -X + 0.2, 0]]) box(w, 0.012, d, mat('#f6f5f1'), x, 0.006, z, g).castShadow = false;
  // 圍板
  const cols = ['#d3281f', '#f6f5f1', '#2f6fb5', '#f6f5f1', '#f2b51d', '#f6f5f1'], k = 14, w = (X * 2) / k;
  for (const s of [-1, 1]) inst(new THREE.BoxGeometry(w - 0.05, 0.55, 0.08), mat('#fff'), k, (d, c, i) => { d.position.set(-X + w * (i + 0.5), 0.28, s * (Z + 0.1)); c.set(cols[i % 6]); }, g);
  for (const s of [-1, 1]) inst(new THREE.BoxGeometry(0.08, 0.55, w - 0.05), mat('#fff'), 8, (d, c, i) => { d.position.set(s * (X + 0.1), 0.28, -Z + ((Z * 2) / 8) * (i + 0.5)); d.scale.z = (Z * 2) / 8 / w; c.set(cols[(i + 2) % 6]); }, g);
  // 看台和觀眾
  const rows = 4, stand = new THREE.Group(); g.add(stand);
  for (let r = 0; r < rows; r++) { box(X * 2 - 1, 0.42 * (r + 1), 0.85, mat('#8c9196'), 0, 0.21 * (r + 1), -Z - 1.9 - r * 0.85, stand); box(X * 2 - 1.2, 0.05, 0.34, mat('#d3281f'), 0, 0.42 * (r + 1) + 0.28, -Z - 2.05 - r * 0.85, stand); }
  for (let i = 0; i <= 4; i++) cyl(0.07, 0.07, 4.5, mat('#f6f5f1'), -X + 0.6 + (i * (X * 2 - 1.2)) / 4, 2.25, -Z - 5.6, stand);
  const roof = box(X * 2, 0.1, 4.2, mat('#d3281f'), 0, 4.55, -Z - 3.9, stand); roof.rotation.x = 0.12; box(X * 2, 2.9, 0.08, mat('#dcd3c2'), 0, 1.45, -Z - 5.5, stand);
  const crowd = new THREE.Group(); g.add(crowd); const seats: [number, number, number][] = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < 24; i++) if (R() < 0.78) seats.push([-X + 1.1 + i * 0.8 + R(-0.12, 0.12), 0.42 * (r + 1) + 0.3, -Z - 2 - r * 0.85]);
  const shirts = ['#d3281f', '#2f6fb5', '#f2b51d', '#f6f5f1', '#4f8f4a', '#7a5aa6', '#e07b39'], skins = ['#f0c9a4', '#dba67c', '#a8734a', '#f6d7b8'], hair = ['#2a2320', '#5a3a22', '#161616', '#8a6a3a'], tint = seats.map(() => [Math.floor(R(0, 7)), Math.floor(R(0, 4)), Math.floor(R(0, 4))]);
  inst(new THREE.CapsuleGeometry(0.17, 0.3, 4, 10), mat('#fff'), seats.length, (d, c, i) => { const [x, y, z] = seats[i]; d.position.set(x, y + 0.3, z); c.set(shirts[tint[i][0]]); }, crowd);
  inst(new THREE.SphereGeometry(0.13, 14, 10), mat('#fff'), seats.length, (d, c, i) => { const [x, y, z] = seats[i]; d.position.set(x, y + 0.77, z); c.set(skins[tint[i][1]]); }, crowd, false);
  inst(new THREE.SphereGeometry(0.14, 14, 8, 0, 6.3, 0, 1.6), mat('#fff'), seats.length, (d, c, i) => { const [x, y, z] = seats[i]; d.position.set(x, y + 0.8, z - 0.015); c.set(hair[tint[i][2]]); }, crowd, false);
  // 三角旗和燈柱
  for (const s of [-1, 1]) for (const z of [-Z - 0.7, Z + 0.7]) { cyl(0.07, 0.1, 5.4, mat('#8c9196'), s * (X + 0.7), 2.7, z, g); box(0.9, 0.5, 0.16, mat('#3b3f40'), s * (X + 0.6), 5.4, z, g); }
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.36, 0], 3)); tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); tri.setIndex([0, 2, 1]);
  inst(tri, mat('#fff', { side: THREE.DoubleSide }), 44, (d, c, i) => { const u = i / 43; d.position.set(-X - 0.7 + u * (X * 2 + 1.4), 4.9 - Math.sin(((u * 4) % 1) * Math.PI) * 0.45, -Z - 0.7); c.set(cols[(i * 2) % 6]).lerp(new THREE.Color(cols[(i * 2 + 1) % 6]), i % 2); }, g, false);
  // 場邊的樹
  for (const [x, z, s] of [[-15, -9, 1.5], [-18, 1, 1.8], [16, -8, 1.7], [18, 3, 1.5], [-15, 12, 1.4], [15, 13, 1.6], [0, 18, 1.7], [-6, -19, 2], [6, -20, 2.2]]) { cyl(0.2 * s, 0.28 * s, 2 * s, mat('#7a5638'), x, s, z, g); for (let i = 0; i < 3; i++) add(new THREE.IcosahedronGeometry(1.25 * s * R(0.75, 1), 2), mat(i % 2 ? '#5f8f3f' : '#527f37'), g).position.set(x + R(-0.7, 0.7) * s, (2.4 + i * 0.6) * s, z + R(-0.7, 0.7) * s); }
  return { root: g, crowd };
}
