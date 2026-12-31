// 屋子裡的浴室：磁磚牆、浴缸、蓮蓬頭、洗手台、馬桶。左邊和後面有牆，前面和右邊是鏡頭站的地方
import * as THREE from 'three';
import { type V3, add, box, cyl, mat } from '../yard/kit';

/** 浴缸的半長、半寬、裡面的地板高度 */
export const TUB = { x: 1.55, z: 0.92, floor: 0.13 };

function tiles(color: string, line: string, w: number, h: number, nx: number, ny: number) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d')!;
  q.fillStyle = line; q.fillRect(0, 0, 256, 256);
  const a = new THREE.Color(color), b = new THREE.Color();
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { b.copy(a).offsetHSL(0, 0, (((i * 7 + j * 5) % 4) - 1.5) * 0.008); q.fillStyle = `#${b.getHexString()}`; q.fillRect(i * 64 + 1.5, j * 64 + 1.5, 61, 61); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set((w * nx) / 4, (h * ny) / 4); t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 });
}
const lathe = (pts: [number, number][], m: THREE.Material, o: THREE.Object3D, n = 56) => add(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), m, o);

export function buildBathroom() {
  const g = new THREE.Group(), L = -2.9, B = -1.45, H = 3.7;
  const white = mat('#f7f7f4', { roughness: 0.22 }), steel = mat('#c4c9cc', { roughness: 0.25, metalness: 0.7 }), wood = mat('#a9794c'), dark = mat('#3b3f40', { roughness: 0.5 }), plaster = mat('#efe9dd');
  // 地板、牆、天花板
  const floor = add(new THREE.PlaneGeometry(16, 14), tiles('#d9d4c8', '#b7b0a2', 16, 14, 2, 2), g); floor.rotation.x = -Math.PI / 2; floor.position.set(L + 8, 0, B + 7); floor.castShadow = false;
  const wall = (w: number, x: number, z: number, ry: number) => {
    const low = add(new THREE.PlaneGeometry(w, 1.9), tiles('#7fb3ae', '#d8e6e3', w, 1.9, 3.2, 3.2), g), up = add(new THREE.PlaneGeometry(w, H - 1.9), plaster, g), rim = box(w, 0.07, 0.06, white, x, 1.92, z, g), base = box(w, 0.12, 0.05, white, x, 0.06, z, g);
    low.position.set(x, 0.95, z); up.position.set(x, 1.9 + (H - 1.9) / 2, z); for (const o of [low, up, rim, base]) { o.rotation.y = ry; o.castShadow = false; }
  };
  wall(16, L + 8, B, 0); wall(14, L, B + 7, Math.PI / 2);
  const top = add(new THREE.PlaneGeometry(16, 14), mat('#f4f1ea'), g); top.rotation.x = Math.PI / 2; top.position.set(L + 8, H, B + 7); top.castShadow = top.receiveShadow = false;
  // 浴缸
  const tub = lathe([[0, 0.06], [0.72, 0.06], [0.86, 0.2], [0.97, 0.52], [1.03, 0.58], [1.05, 0.55], [1.03, 0.5], [0.98, 0.48], [0.9, 0.2], [0.8, 0.02]].reverse() as [number, number][], mat('#f7f7f4', { roughness: 0.18, side: THREE.DoubleSide }), g); tub.scale.set(TUB.x, 1, TUB.z);
  const water = add(new THREE.CircleGeometry(0.93, 48), mat('#9fd3ea', { transparent: true, opacity: 0.72, roughness: 0.1 }), g); water.rotation.x = -Math.PI / 2; water.scale.set(TUB.x, TUB.z, 1); water.position.y = 0.33; water.castShadow = false;
  // 蓮蓬頭和水龍頭
  cyl(0.025, 0.025, 1.9, steel, -1.15, 2, B + 0.09, g); const arm = cyl(0.02, 0.02, 0.62, steel, -1.15, 2.94, B + 0.38, g); arm.rotation.x = Math.PI / 2; cyl(0.05, 0.2, 0.07, steel, -1.15, 2.88, B + 0.68, g);
  box(0.36, 0.09, 0.12, steel, -1.15, 1.1, B + 0.1, g); for (const s of [-1, 1]) cyl(0.05, 0.05, 0.08, s < 0 ? mat('#d3281f') : mat('#2f6fb5'), -1.15 + s * 0.24, 1.1, B + 0.12, g).rotation.x = Math.PI / 2;
  // 架子、瓶子、鴨子
  box(1.1, 0.05, 0.24, wood, 0.55, 1.7, B + 0.13, g);
  ([['#d3281f', 0.15, 0.3], ['#f2b51d', 0.4, 0.22], ['#f6f1e6', 0.62, 0.34], ['#2f6fb5', 0.88, 0.24]] as [string, number, number][]).forEach(([c, x, h]) => { cyl(0.065, 0.07, h, mat(c, { roughness: 0.35 }), x, 1.725 + h / 2, B + 0.13, g); cyl(0.025, 0.03, 0.06, dark, x, 1.75 + h, B + 0.13, g); });
  const duck = new THREE.Group(), yel = mat('#f6c81e', { roughness: 0.4 }); g.add(duck); duck.position.set(-1.12, 0.38, 0.3); duck.rotation.y = 0.9;
  const db = add(new THREE.SphereGeometry(0.13, 20, 14), yel, duck); db.scale.set(0.9, 0.75, 1.2); const dh = add(new THREE.SphereGeometry(0.085, 18, 12), yel, duck); dh.position.set(0, 0.14, 0.1); const bk = add(new THREE.ConeGeometry(0.04, 0.08, 10), mat('#e06a1c'), duck); bk.position.set(0, 0.13, 0.2); bk.rotation.x = Math.PI / 2; for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.014, 8, 6), dark, duck).position.set(s * 0.045, 0.17, 0.165);
  // 洗手台和鏡子
  box(1.5, 0.75, 0.62, wood, 3.1, 0.38, B + 0.32, g); box(1.6, 0.08, 0.68, white, 3.1, 0.79, B + 0.34, g); for (const s of [-1, 1]) { box(0.7, 0.62, 0.02, mat('#b98a5a'), 3.1 + s * 0.37, 0.39, B + 0.64, g); box(0.03, 0.16, 0.03, steel, 3.1 + s * 0.08, 0.45, B + 0.66, g); }
  lathe([[0.2, 0], [0.3, 0.12], [0.33, 0.13], [0.3, 0.1], [0.16, 0.03], [0, 0.02]].reverse() as [number, number][], mat('#f7f7f4', { roughness: 0.18, side: THREE.DoubleSide }), g, 36).position.set(3.1, 0.83, B + 0.36);
  cyl(0.02, 0.025, 0.24, steel, 3.1, 0.95, B + 0.1, g); cyl(0.018, 0.018, 0.2, steel, 3.1, 1.06, B + 0.19, g).rotation.x = Math.PI / 2;
  box(1.3, 1.2, 0.05, wood, 3.1, 1.9, B + 0.04, g); box(1.18, 1.08, 0.02, mat('#cfe3e8', { roughness: 0.08, metalness: 0.35 }), 3.1, 1.9, B + 0.075, g);
  // 左牆：窗、毛巾架、馬桶
  box(0.06, 1.15, 1.5, white, L + 0.03, 2.45, 0.35, g); box(0.02, 1, 1.35, mat('#dff0f6', { emissive: '#dff0f6', emissiveIntensity: 0.55 }), L + 0.07, 2.45, 0.35, g); box(0.05, 1, 0.05, white, L + 0.08, 2.45, 0.35, g); box(0.16, 0.05, 1.6, white, L + 0.08, 1.86, 0.35, g);
  const bar = cyl(0.018, 0.018, 0.9, steel, L + 0.12, 1.45, 0.5, g); bar.rotation.x = Math.PI / 2; box(0.05, 0.72, 0.62, mat('#d3281f'), L + 0.13, 1.12, 0.5, g); box(0.055, 0.06, 0.62, mat('#f6f1e6'), L + 0.13, 0.86, 0.5, g);
  const wc = new THREE.Group(); g.add(wc); wc.position.set(L, 0, 2.5); box(0.24, 0.62, 0.62, white, 0.14, 0.72, 0, wc); box(0.28, 0.05, 0.66, white, 0.14, 1.05, 0, wc);
  const bowl = lathe([[0, 0], [0.2, 0], [0.18, 0.18], [0.3, 0.42], [0.3, 0.45], [0, 0.45]], white, wc, 32); bowl.position.x = 0.58; bowl.scale.x = 1.15; const lid = add(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 32), mat('#ececE8'.toLowerCase()), wc); lid.position.set(0.56, 0.48, 0); lid.scale.x = 1.15;
  // 踏墊、籃子、盆栽
  const rug = add(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 40), mat('#f2b51d'), g); rug.scale.set(1.5, 1, 0.8); rug.position.set(0.2, 0.015, 1.65);
  cyl(0.3, 0.24, 0.5, mat('#c69a63'), -2.4, 0.25, 1.5, g); ([[-2.45, 0.52, 1.45, '#f6f1e6'], [-2.32, 0.54, 1.55, '#2f6fb5']] as [number, number, number, string][]).forEach(([x, y, z, c]) => { add(new THREE.SphereGeometry(0.17, 14, 10), mat(c), g).position.set(x, y, z); });
  cyl(0.2, 0.15, 0.3, mat('#c8623a'), 1.98, 0.15, B + 0.3, g); const leaf = mat('#4f8a3c'); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28, l = add(new THREE.SphereGeometry(0.2, 10, 8), leaf, g), p: V3 = [1.98 + Math.sin(a) * 0.13, 0.62 + (i % 3) * 0.12, B + 0.32 + Math.cos(a) * 0.1]; l.position.set(...p); l.scale.set(0.35, 1.25, 0.16); l.rotation.set(Math.cos(a) * 0.5, a, -Math.sin(a) * 0.5); }
  return { root: g, water, duck };
}
