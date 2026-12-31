// 食物的樣子和狗的反應。加一種食物：在 FOODS 多寫一筆
import * as THREE from 'three';
import { add, cyl, mat } from '../yard/kit';

/** 吃完的反應：love 開心轉圈、sour 酸到甩頭、gnaw 趴著慢慢啃、like 普通 */
export type Taste = 'like' | 'love' | 'sour' | 'gnaw';
export interface FoodKind { id: string; name: string; taste: Taste; /** 吃幾秒 */ time: number; crumb: string; /** 拉出來的顏色 */ dye: string; /** 是屎的話，裡面有哪些食物 */ inside?: FoodKind[]; /** 誰不吃 */ hate?: 'male' | 'female'; make: (o: THREE.Object3D) => void }

const ball = (o: THREE.Object3D, c: string, x: number, y: number, z: number, a: number, b = a, d = a, r = 0.8) => { const m = add(new THREE.SphereGeometry(1, 18, 14), mat(c, { roughness: r }), o); m.position.set(x, y, z); m.scale.set(a, b, d); return m; };
const stick = (o: THREE.Object3D, c: string, r1: number, r2: number, len: number, x: number, y: number, z: number, turn = Math.PI / 2) => { const m = cyl(r1, r2, len, mat(c), x, y, z, o, 14); m.rotation.z = turn; return m; };
const slab = (o: THREE.Object3D, c: string, pts: [number, number][], depth: number, y: number) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(new THREE.SplineCurve(pts.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(40)), { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  const m = add(g, mat(c), o); m.rotation.x = -Math.PI / 2; m.position.y = y; return m;
};
const boneEnds = (o: THREE.Object3D, x: number, y: number, r: number) => { for (const s of [-1, 1]) ball(o, '#f3ead6', x, y, s * r * 0.75, r); };

export const FOODS: FoodKind[] = [
  { id: 'kibble', dye: '#8a5a30', name: '飼料', taste: 'like', time: 3, crumb: '#8a5a30', make(o) {
    cyl(0.2, 0.15, 0.07, mat('#f4f1ea', { roughness: 0.4 }), 0, 0.045, 0, o, 28);
    for (let i = 0; i < 34; i++) { const a = i * 2.4, r = 0.165 * Math.sqrt((i % 24) / 24), h = i > 23 ? 0.13 : 0.095; ball(o, i % 3 ? '#8a5a30' : '#a56f3c', Math.cos(a) * r * (i > 23 ? 0.6 : 1), h, Math.sin(a) * r * (i > 23 ? 0.6 : 1), 0.034, 0.024); }
  } },
  { id: 'steak', dye: '#d1342c', name: '肉排', taste: 'love', time: 3, crumb: '#a8463c', make(o) {
    slab(o, '#f0dccb', [[-0.24, 0], [-0.16, 0.15], [0.05, 0.17], [0.24, 0.07], [0.2, -0.09], [0, -0.11], [-0.18, -0.13], [-0.24, 0]], 0.05, 0.03);
    slab(o, '#b0463b', [[-0.2, 0], [-0.14, 0.11], [0.04, 0.13], [0.19, 0.05], [0.16, -0.06], [0, -0.075], [-0.15, -0.09], [-0.2, 0]], 0.065, 0.03);
    stick(o, '#f3ead6', 0.022, 0.022, 0.24, -0.03, 0.105, -0.02).rotation.y = 0.3;
  } },
  { id: 'drumstick', dye: '#c8791f', name: '雞腿', taste: 'love', time: 2.8, crumb: '#b06a2c', make(o) {
    ball(o, '#b56b2b', -0.08, 0.12, 0, 0.16, 0.115, 0.115, 0.5); stick(o, '#b56b2b', 0.035, 0.09, 0.16, 0.08, 0.11, 0, -Math.PI / 2);
    stick(o, '#f3ead6', 0.025, 0.028, 0.18, 0.2, 0.105, 0); boneEnds(o, 0.29, 0.105, 0.036);
  } },
  { id: 'bone', dye: '#f1e8d2', name: '大骨頭', taste: 'gnaw', time: 9, crumb: '#efe6d0', make(o) { stick(o, '#f3ead6', 0.042, 0.042, 0.4, 0, 0.075, 0); boneEnds(o, -0.21, 0.075, 0.062); boneEnds(o, 0.21, 0.075, 0.062); } },
  { id: 'carrot', dye: '#f07a1c', name: '紅蘿蔔', taste: 'like', time: 2.6, crumb: '#e8792b', make(o) {
    stick(o, '#e8792b', 0.012, 0.075, 0.42, -0.04, 0.08, 0); ball(o, '#e8792b', 0.17, 0.08, 0, 0.03, 0.075, 0.075);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28; stick(o, '#4f9a3a', 0.008, 0.018, 0.17, 0.26, 0.09 + Math.cos(a) * 0.035, Math.sin(a) * 0.04, -Math.PI / 2 + Math.cos(a) * 0.35); }
  } },
  { id: 'melon', dye: '#ff5470', name: '西瓜', taste: 'like', time: 2.8, crumb: '#dd4a48', make(o) {
    const g = new THREE.Group(); o.add(g); g.position.y = 0.27; g.rotation.x = 0.12;
    for (const [r, c, d] of [[0.26, '#3f7d35', 0.09], [0.24, '#eef0d2', 0.093], [0.222, '#dd4a48', 0.1]] as [number, string, number][]) { const m = add(new THREE.CylinderGeometry(r, r, d, 32, 1, false, 0, Math.PI), mat(c), g); m.rotation.set(Math.PI / 2, Math.PI / 2, 0, 'YXZ'); m.rotation.set(Math.PI / 2, 0, 0); m.rotateY(-Math.PI / 2); }
    const top = add(new THREE.BoxGeometry(0.444, 0.004, 0.1), mat('#dd4a48'), g); top.position.y = 0;
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) ball(g, '#2a1c17', -0.13 + i * 0.065, -0.06 - (i % 2) * 0.05, s * 0.051, 0.01, 0.016, 0.005);
  } },
  { id: 'cheese', dye: '#f6c81e', name: '起司', taste: 'love', time: 2.2, crumb: '#f0c23c', make(o) {
    const m = add(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 24, 1, false, -0.42, 0.84), mat('#f0c23c', { side: THREE.DoubleSide }), o); m.position.set(0, 0.1, -0.18);
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.34, 0), new THREE.Vector2(0.34, 0.16), new THREE.Vector2(0, 0.16)]);
    for (const a of [-0.42, 0.42]) { const f = add(new THREE.ShapeGeometry(s), mat('#f5d05c', { side: THREE.DoubleSide }), o); f.position.set(0, 0.02, -0.18); f.rotation.y = a - Math.PI / 2; }
    for (const [x, y, z, r] of [[0.075, 0.1, -0.01, 0.028], [-0.055, 0.07, -0.055, 0.024], [0.1, 0.06, 0.05, 0.02], [-0.095, 0.12, 0.035, 0.022], [0.03, 0.18, 0.05, 0.03], [-0.04, 0.18, 0.08, 0.022]]) ball(o, '#cf9a22', x, y, z, r, r * 0.8);
  } },
  { id: 'lemon', dye: '#e6f03a', name: '檸檬', taste: 'sour', time: 1.5, crumb: '#f2d92f', make(o) { ball(o, '#f2d92f', 0, 0.11, 0, 0.15, 0.108, 0.108, 0.45); for (const s of [-1, 1]) ball(o, '#ecd024', s * 0.145, 0.11, 0, 0.035, 0.03, 0.03); } },
  { id: 'broccoli', dye: '#3f9a35', name: '花椰菜', taste: 'like', time: 2.6, crumb: '#4a8a3a', hate: 'male', make(o) {
    cyl(0.05, 0.065, 0.16, mat('#a9c878'), 0, 0.09, 0, o, 12);
    for (let i = 0; i < 17; i++) { const a = i * 2.4, r = 0.13 * Math.sqrt(i / 17); ball(o, i % 2 ? '#4a8a3a' : '#3d7831', Math.cos(a) * r, 0.23 - r * 0.45, Math.sin(a) * r, 0.06); }
  } },
];

/** 肚子裡的食物混出來的顏色：一種就是它的顏色，兩種混在一起，三種以上固定咖啡色 */
export function mix(belly: FoodKind[]) {
  const kinds = [...new Set(belly)]; if (kinds.length > 2) return '#6b4323';
  const v = kinds.map((k) => parseInt(k.dye.slice(1), 16)), ch = (n: number) => Math.round(v.reduce((s, c) => s + ((c >> n) & 255), 0) / v.length);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}
/** 屎也是一種「食物」，只是要玩家叫才會去吃 */
export function poop(belly: FoodKind[]): FoodKind {
  const c = mix(belly);
  return { id: 'poop', name: '屎', taste: 'sour', time: 2.6, crumb: c, dye: c, inside: belly, make(o) {
    const m = mat(c, { roughness: 0.42 });
    for (const [r, t, y, x] of [[0.115, 0.075, 0.07, 0], [0.078, 0.064, 0.165, 0.012], [0.038, 0.052, 0.245, -0.008]]) { const g = add(new THREE.TorusGeometry(r, t, 14, 28), m, o); g.position.set(x, y, 0); g.rotation.set(Math.PI / 2 + 0.09, x * 6, 0); }
    ball(o, c, 0, 0.1, 0, 0.1, 0.1, 0.1, 0.42);
    const tip = add(new THREE.ConeGeometry(0.052, 0.13, 16), m, o); tip.position.set(-0.012, 0.325, 0); tip.rotation.z = -0.28;
  } };
}

/** 每種食物拍一張小圖給按鈕用 */
export const portraits = () => shoot(FOODS.map((f) => () => { const g = new THREE.Group(); f.make(g); return g; }), 112, [0.45, 0.72, 1.25], [0, 0.12, 0]);
/** 把模型拍成小圖 */
export function shoot(make: (() => THREE.Object3D)[], size: number, from: [number, number, number], at: [number, number, number]): string[] {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(size, size, false);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 10); cam.position.set(...from); cam.lookAt(...at);
  const out = make.map((f) => {
    const s = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff1da', 3); sun.position.set(1, 3, 2); s.add(sun, new THREE.HemisphereLight('#fff', '#998', 2));
    const g = f(); s.add(g); r.render(s, cam);
    return r.domElement.toDataURL();
  });
  r.dispose(); r.forceContextLoss();
  return out;
}
