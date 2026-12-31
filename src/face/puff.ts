// 立體鼓臉：照片的輪廓變成一條共用的邊，前後兩半都從這條邊長出去，所以不可能有縫。
import * as THREE from 'three';
import { CONFIG } from '../config';
import { clamp, smooth } from '../core/util';
import { dent } from '../dog/body';
import { blur, keepMain, nearest } from './field';
import { FRAME, type FaceData, UNIT, ctx2d, makeCanvas } from './types';

const { w: W, h: H } = FRAME;
const FUR = [176, 124, 76];
/** 畫布座標轉成頭的座標：下巴是原點 */
const toX = (px: number) => (px - W / 2) * UNIT, toY = (py: number) => (FRAME.chin - py) * UNIT;

export class Puff {
  mesh: THREE.Mesh;
  /** 給摸頭判斷用：頭頂、下巴、嘴巴的高度，還有半個頭寬 */
  frame: { top: number; chin: number; mouth: number; half: number };
  /** 嘴巴在頭座標的位置 */
  lips: { x: number; y: number };
  ears!: Record<'L' | 'R', { at: THREE.Vector3; tilt: number }> & { size: number };

  constructor(face: FaceData, press: { value: THREE.Vector4 }) {
    const px = ctx2d(face.image, true).getImageData(0, 0, W, H).data;
    const shape = outline(px);
    const { geometry, bounds } = inflate(shape, face);
    const skin = (c: HTMLCanvasElement, roughness: number) => { const map = texture(c); return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: CONFIG.head.glow, roughness }); };
    const front = skin(frontImage(px), 0.75), back = skin(backImage(px, face, bounds), 0.88);
    for (const m of [front, back]) m.onBeforeCompile = (s) => dent(s, press, 0.3);
    this.mesh = new THREE.Mesh(geometry, [front, back]);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.frame = { top: toY(bounds.top), chin: Math.max(0, toY(bounds.bottom)), mouth: toY(face.mouth), half: ((bounds.right - bounds.left) / 2) * UNIT };
    this.lips = { x: toX(face.nose[0]), y: toY(face.mouth) };
    this.placeEars(shape, bounds);
  }

  /** 狗耳朵從頭髮兩側長出來，放在照片那一面的後面 */
  private placeEars(shape: Float32Array, b: Bounds) {
    const headH = Math.min(b.bottom, FRAME.chin) - b.top, y = Math.round(b.top + headH * 0.13);
    let l = W, r = 0;
    for (let x = 0; x < W; x++) if (shape[y * W + x] > 0.5) { l = Math.min(l, x); r = Math.max(r, x); }
    if (l > r) { l = b.left; r = b.right; }
    const mid = (l + r) / 2, half = clamp((r - l) / 2, 90, 260), size = clamp(headH / 610, 0.75, 1.2);
    const at = (s: number) => new THREE.Vector3(toX(mid + s * half * 0.86), toY(y) - 0.02, -0.14 * size);
    this.ears = { L: { at: at(1), tilt: 0.36 }, R: { at: at(-1), tilt: 0.36 }, size };
  }

  dispose() {
    this.mesh.geometry.dispose();
    for (const m of this.mesh.material as THREE.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose(); }
  }
}

interface Bounds { left: number; right: number; top: number; bottom: number; area: number }

/** 透明度變成順順的輪廓：只留最大一塊，再模糊掉毛邊。畫布最外圈一定是空的 */
function outline(px: Uint8ClampedArray) {
  let m: Uint8Array = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  m = keepMain(m, W, H);
  const f = new Float32Array(m.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x > 7 && y > 7 && x < W - 8 && y < H - 8) f[y * W + x] = m[y * W + x];
  return blur(f, W, H, 5, 2);
}

function inflate(shape: Float32Array, face: FaceData) {
  const b: Bounds = { left: W, right: 0, top: H, bottom: 0, area: 0 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (shape[y * W + x] > 0.5) {
    b.area++; b.left = Math.min(b.left, x); b.right = Math.max(b.right, x); b.top = Math.min(b.top, y); b.bottom = Math.max(b.bottom, y);
  }
  // 格子大小看頭的面積，三角面數量才固定。每格 4 個三角（前後各 2）
  const cell = clamp(Math.round(Math.sqrt((b.area * 4) / CONFIG.head.triangles)), 6, 18), X = Math.floor(W / cell) + 1, Y = Math.floor(H / cell) + 1, n = X * Y;
  const f = new Float32Array(n), PX = new Float32Array(n), PY = new Float32Array(n);
  const at = (x: number, y: number) => shape[Math.min(H - 1, y) * W + Math.min(W - 1, x)] - 0.5;
  for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const k = j * X + i; f[k] = at(i * cell, j * cell); PX[k] = i * cell; PY[k] = j * cell; }
  // 真正的邊界離格點多遠（沿著一個方向往外找）
  const cross = (x: number, y: number, dx: number, dy: number, len: number) => {
    let p = at(x, y);
    for (let s = 1; s <= len; s++) { const q = at(x + dx * s, y + dy * s); if (q <= 0) return s - 1 + p / (p - q); p = q; }
    return len;
  };

  // 解一個「肥皂膜」方程式：邊緣 0、越裡面越高，沒有稜線，比單純算距離順
  const u = new Float32Array(n), inside: number[] = [], hs: number[] = [];
  for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const k = j * X + i;
    if (f[k] <= 0) continue;
    inside.push(k);
    const x = i * cell, y = j * cell;
    for (const [dx, dy, o] of [[-1, 0, -1], [1, 0, 1], [0, -1, -X], [0, 1, X]]) hs.push(f[k + o] > 0 ? 1 : clamp(cross(x, y, dx, dy, cell) / cell, 0.08, 1));
  }
  const rho = 1.93;
  for (let it = 0; it < 260; it++) for (let q = 0; q < inside.length; q++) {
    const k = inside[q], l = hs[q * 4], r = hs[q * 4 + 1], t = hs[q * 4 + 2], d = hs[q * 4 + 3];
    const ax = 2 / (l + r), ay = 2 / (t + d);
    const sum = ax * ((l === 1 ? u[k - 1] : 0) / l + (r === 1 ? u[k + 1] : 0) / r) + ay * ((t === 1 ? u[k - X] : 0) / t + (d === 1 ? u[k + X] : 0) / d);
    const diag = ax * (1 / l + 1 / r) + ay * (1 / t + 1 / d);
    u[k] += rho * ((sum + 1) / diag - u[k]);
  }
  let max = 1e-6; for (const k of inside) max = Math.max(max, u[k]);

  // 法線直接從這個面算，不靠三角形平均，邊緣才不會有一條一條的紋路
  const gx = new Float32Array(n), gy = new Float32Array(n), has = new Uint8Array(n);
  for (let q = 0; q < inside.length; q++) {
    const k = inside[q], [l, r, t, d] = [0, 1, 2, 3].map((e) => hs[q * 4 + e]), U = u[k];
    const slope = (a: number, b: number, ha: number, hb: number) => ((b - U) * ha / hb + (U - a) * hb / ha) / (ha + hb);
    gx[k] = slope(l === 1 ? u[k - 1] : 0, r === 1 ? u[k + 1] : 0, l, r); gy[k] = slope(t === 1 ? u[k - X] : 0, d === 1 ? u[k + X] : 0, t, d); has[k] = 1;
  }
  const spread = (a: Float32Array, mark: Uint8Array) => {
    const o = a.slice(), m = mark.slice();
    for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
      const k = j * X + i; let s = mark[k] ? o[k] * 2 : 0, c = mark[k] ? 2 : 0;
      for (const e of [-1, 1, -X, X, -X - 1, X + 1, 1 - X, X - 1]) if (mark[k + e]) { s += o[k + e]; c++; }
      if (c) { a[k] = s / c; m[k] = 1; }
    }
    return m;
  };
  let mark = has; for (let p = 0; p < 3; p++) { const m = spread(gx, mark); spread(gy, mark); mark = m; }

  // 太靠近邊界的格點直接移到邊界上，不要產生細長三角形
  const g = f.slice(), DIR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]];
  for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const k = j * X + i; let best = 0.28, bx = 0, by = 0;
    for (const [dx, dy] of DIR) { const o = f[k + dx + dy * X]; if (f[k] > 0 !== o > 0) { const t = f[k] / (f[k] - o); if (t < best) { best = t; bx = dx; by = dy; } } }
    if (bx || by) { PX[k] += bx * best * cell; PY[k] += by * best * cell; g[k] = 0; }
  }

  const headW = Math.min(b.right - b.left, (Math.min(b.bottom, FRAME.chin) - b.top) * 1.05) * UNIT, dF = CONFIG.head.depthFront * headW, dB = CONFIG.head.depthBack * headW;
  const nx = toX(face.nose[0]), ny = toY(face.nose[1]), fw = face.faceW * UNIT, sx = fw * 0.115, sy = fw * 0.16, bump = fw * CONFIG.head.nose;
  const nor: number[] = [], pos: number[] = [], uv: number[] = [], FI: number[] = [], BI: number[] = [], fr = new Map<number, number>(), bk = new Map<number, number>();
  const push = (px: number, py: number, z: number, side: number) => {
    // 高度 z = D·√(u/max) 的法線：(-D²·u'/(2·max), z)，在邊緣剛好指向外面
    const ix = Math.min(X - 2, px / cell), iy = Math.min(Y - 2, py / cell), k = (iy | 0) * X + (ix | 0), a = ix % 1, c = iy % 1;
    const s = (f: Float32Array) => (f[k] * (1 - a) + f[k + 1] * a) * (1 - c) + (f[k + X] * (1 - a) + f[k + X + 1] * a) * c;
    // 正面的法線放平一點，照片本身已經有光影，再打一次會太黑
    const D = side > 0 ? dF * 0.74 : dB, m = (D * D) / (2 * max * cell * UNIT), x = toX(px), y = toY(py);
    let vx = -s(gx) * m, vy = s(gy) * m, vz = Math.abs(z) * side;
    if (side > 0 && z > 0) { const e = bump * Math.exp(-(((x - nx) / sx) ** 2) - ((y - ny) / sy) ** 2) * z; vx += (e * 2 * (x - nx)) / sx ** 2; vy += (e * 2 * (y - ny)) / sy ** 2; }
    const len = Math.hypot(vx, vy, vz) || 1; nor.push(vx / len, vy / len, vz / len);
    pos.push(toX(px), toY(py), z); uv.push(px / W, 1 - py / H);
    return pos.length / 3 - 1;
  };
  const rim = (key: number, px: number, py: number) => { let i = fr.get(key); if (i === undefined) { i = push(px, py, 0, 1); fr.set(key, i); bk.set(key, i); } return i; };
  const vert = (k: number, side: 1 | -1) => {
    if (g[k] === 0) return rim(k, PX[k], PY[k]);
    const map = side > 0 ? fr : bk; let i = map.get(k);
    if (i === undefined) {
      const z = Math.sqrt(u[k] / max), x = toX(PX[k]), y = toY(PY[k]);
      i = push(PX[k], PY[k], side > 0 ? z * dF + bump * smooth(0, 0.6, z) * Math.exp(-(((x - nx) / sx) ** 2) - ((y - ny) / sy) ** 2) : -z * dB, side);
      map.set(k, i);
    }
    return i;
  };
  const cut = (a: number, c: number) => { const t = g[a] / (g[a] - g[c]), key = n + Math.min(a, c) * n + Math.max(a, c); return rim(key, PX[a] + (PX[c] - PX[a]) * t, PY[a] + (PY[c] - PY[a]) * t); };
  const tri = (a: number, c: number, d: number) => {
    const v = [a, c, d], pc = v.filter((k) => g[k] > 0).length;
    if (!pc) return;
    for (const side of [1, -1] as const) {
      const poly: number[] = [];
      for (let e = 0; e < 3; e++) { const p = v[e], q = v[(e + 1) % 3]; if (g[p] >= 0) poly.push(vert(p, side)); if (g[p] * g[q] < 0) poly.push(cut(p, q)); }
      for (let e = 1; e + 1 < poly.length; e++) side > 0 ? FI.push(poly[0], poly[e], poly[e + 1]) : BI.push(poly[0], poly[e + 1], poly[e]);
    }
  };
  // 畫布 y 往下，所以這個順序在 3D 裡是逆時針（朝前）
  for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) { const k = j * X + i; tri(k, k + X, k + X + 1); tri(k, k + X + 1, k + 1); }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex([...FI, ...BI]);
  geometry.addGroup(0, FI.length, 0); geometry.addGroup(FI.length, BI.length, 1);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return { geometry, bounds: b };
}

function texture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** 照片邊緣往外擴：輪廓外面全部填成最近的實心像素，側面才不會出現白邊或背景色 */
function frontImage(px: Uint8ClampedArray) {
  const { id } = nearest(W, H, solid(px, W, H, 4)), { d } = nearest(W, H, (i) => px[i * 4 + 3] < 128), c = makeCanvas(W, H), q = ctx2d(c), out = q.createImageData(W, H);
  // 靠近邊緣的地方混入模糊過的顏色，側面看才不會有拉長的條紋
  const soft = [0, 1, 2].map((k) => { const a = new Float32Array(W * H); for (let i = 0; i < a.length; i++) a[i] = px[Math.max(0, id[i]) * 4 + k]; return blur(a, W, H, 9, 2); });
  for (let i = 0; i < id.length; i++) {
    const s = Math.max(0, id[i]);
    const e = 1 - smooth(3, 22, d[i]);
    for (let k = 0; k < 3; k++) out.data[i * 4 + k] = px[s * 4 + k] + (soft[k][i] - px[s * 4 + k]) * e;
    out.data[i * 4 + 3] = 255;
  }
  q.putImageData(out, 0, 0);
  return c;
}

/** 完全不透明、而且離邊緣至少 r 像素的點，顏色才可靠 */
function solid(px: Uint8ClampedArray, w: number, h: number, r: number) {
  const { d } = nearest(w, h, (i) => px[i * 4 + 3] < 250);
  let any = false;
  for (let i = 0; i < d.length && !any; i++) any = d[i] > r;
  return (i: number) => (any ? d[i] > r : px[i * 4 + 3] > 127);
}

/** 後腦：邊緣接照片的顏色，往裡面變成頭髮色，再往下變成狗毛色 */
function backImage(full: Uint8ClampedArray, face: FaceData, b: Bounds) {
  const w = W / 4, h = H / 4, small = makeCanvas(w, h), sq = ctx2d(small, true);
  sq.drawImage(face.image, 0, 0, w, h);
  const px = sq.getImageData(0, 0, w, h).data, ok = solid(px, w, h, 1.5), { id } = nearest(w, h, ok);
  const { id: rimId, d } = nearest(w, h, (i) => px[i * 4 + 3] < 128);
  const hair = face.hair ?? topColour(full, b);
  const edge = [0, 1, 2].map((k) => {
    const a = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = px[Math.max(0, id[Math.max(0, rimId[i])]) * 4 + k];
    return blur(a, w, h, 8, 2);
  });
  const top = b.top / 4, chin = Math.min(b.bottom, FRAME.chin) / 4, blend = Math.max(4, ((b.right - b.left) / 4) * CONFIG.head.backBlend);
  // 長髮的人，後腦的頭髮也留長一點
  const long = smooth(20, 110, b.bottom - FRAME.chin), from = 0.24 + 0.3 * long, to = 0.62 + 0.36 * long;
  const col = Float32Array.from({ length: w }, (_, x) => Math.abs((Math.sin(x * 127.1 + 3.7) * 43758.5453) % 1) - 0.5);
  const out = sq.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, t = (y - top) / (chin - top), wob = Math.sin(x * 0.53) * 0.012 + Math.sin(x * 0.21 + 1) * 0.02 + col[x] * 0.05;
    const toFur = smooth(from, to, t + wob), e = 1 - smooth(0, blend, d[i] - 1);
    // 很淡的一絲一絲，不然後腦像塑膠
    const lean = Math.round(x + Math.sin(y * 0.05) * 2), strand = 1 + 0.13 * (col[clamp(lean, 0, w - 1)] * 0.6 + col[clamp(lean + 1, 0, w - 1)] * 0.4);
    for (let k = 0; k < 3; k++) {
      const c = (hair[k] + (FUR[k] - hair[k]) * toFur) * (1 + (strand - 1) * (1 - e));
      out.data[i * 4 + k] = c + (edge[k][i] - c) * e;
    }
    out.data[i * 4 + 3] = 255;
  }
  sq.putImageData(out, 0, 0);
  return small;
}

function topColour(px: Uint8ClampedArray, b: Bounds): number[] {
  const s = [0, 0, 0]; let n = 0;
  const y1 = b.top + (Math.min(b.bottom, FRAME.chin) - b.top) * 0.16;
  for (let y = b.top; y < y1; y += 2) for (let x = b.left; x < b.right; x += 2) { const i = (y * W + x) * 4; if (px[i + 3] > 250) { n++; for (let k = 0; k < 3; k++) s[k] += px[i + k]; } }
  return n ? s.map((v) => v / n) : FUR;
}
