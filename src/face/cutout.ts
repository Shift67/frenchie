// 自動摳圖：找臉 → 把那顆頭轉正裁出來 → 分出頭髮和臉 → 收耳朵、補洞、柔邊
import { CONFIG } from '../config';
import { smooth } from '../core/util';
import { blur, keepMain } from './field';
import type { Tools } from './loader';
import { ctx2d, makeCanvas } from './types';

type P = [number, number];
/** 一張臉。單位是照片像素 */
export interface Face { x: number; y: number; w: number; h: number; score: number; eyeR: P; eyeL: P; nose: P; mouth: P }

/** 去背後的頭，加上放進畫布需要的資訊 */
export interface Cutout {
  image: HTMLCanvasElement;
  /** 都是 image 裡的像素 */
  chin: P; top: number; left: number; right: number;
  nose: P | null; mouth: number | null; faceW: number | null;
  hair: [number, number, number] | null;
}

/** 眼睛、鼻子、嘴巴的相對位置要合理 */
function looksLikeFace(f: Face) {
  const ex = f.eyeL[0] - f.eyeR[0], ey = f.eyeL[1] - f.eyeR[1], d = Math.hypot(ex, ey), mx = f.mouth[0] - (f.eyeL[0] + f.eyeR[0]) / 2, my = f.mouth[1] - (f.eyeL[1] + f.eyeR[1]) / 2;
  const down = (ex * my - ey * mx) / (d || 1); // 嘴巴在眼睛連線下方多遠
  return d > f.w * 0.12 && down > f.h * 0.2 && down < f.h * 0.75;
}

export function findFaces(t: Tools, photo: HTMLCanvasElement): Face[] {
  const out: Face[] = [], { width: W, height: H } = photo;
  // 切小塊放大來看時容易把手肘看成臉，標準要嚴一點
  const scan = (x: number, y: number, s: number, min: number) => {
    const c = makeCanvas(512, 512); ctx2d(c).drawImage(photo, x, y, s, s, 0, 0, 512, 512);
    for (const d of t.detector.detect(c).detections) {
      const b = d.boundingBox!, k = s / 512, p = (i: number): P => [x + d.keypoints[i].x * s, y + d.keypoints[i].y * s];
      const f: Face = { x: x + b.originX * k, y: y + b.originY * k, w: b.width * k, h: b.height * k, score: d.categories[0]?.score ?? 0, eyeR: p(0), eyeL: p(1), nose: p(2), mouth: p(3) };
      // 切到邊的半張臉不要，會被另一塊完整掃到
      const cut = (f.x < x - f.w * 0.1 && x > 0) || (f.y < y - f.h * 0.1 && y > 0) || (f.x + f.w > x + s + f.w * 0.1 && x + s < W) || (f.y + f.h > y + s + f.h * 0.1 && y + s < H);
      if (!cut && f.score >= min && looksLikeFace(f)) out.push(f);
    }
  };
  const big = Math.max(W, H);
  scan((W - big) / 2, (H - big) / 2, big, 0.55);
  // 偵測器看不到太小的臉，再切小塊掃一遍
  for (const s of [big * 0.6, big * 0.36]) {
    const nx = Math.max(1, Math.ceil((W - s) / (s * 0.6)) + 1), ny = Math.max(1, Math.ceil((H - s) / (s * 0.6)) + 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) scan(nx > 1 ? (i * (W - s)) / (nx - 1) : (W - s) / 2, ny > 1 ? (j * (H - s)) / (ny - 1) : (H - s) / 2, s, 0.8);
  }
  // 同一張臉只留一個
  out.sort((a, b) => b.score - a.score);
  const keep: Face[] = [];
  for (const f of out) if (!keep.some((k) => { const ix = Math.min(f.x + f.w, k.x + k.w) - Math.max(f.x, k.x), iy = Math.min(f.y + f.h, k.y + k.h) - Math.max(f.y, k.y); return ix > 0 && iy > 0 && ix * iy > 0.3 * Math.min(f.w * f.h, k.w * k.h); })) keep.push(f);
  const largest = Math.max(0, ...keep.map((f) => f.w));
  return keep.filter((f) => f.w > 22 && f.w > largest * 0.16).sort((a, b) => a.x - b.x);
}

const S = 1024, M = 512; // 裁切圖、遮罩的邊長

export function cutHead(t: Tools, photo: HTMLCanvasElement, f: Face): Cutout | null {
  // 依眼睛連線轉正，裁一塊比頭大很多的正方形
  const rot = Math.atan2(f.eyeL[1] - f.eyeR[1], f.eyeL[0] - f.eyeR[0]), size = Math.max(f.w, f.h), side = size * 3.5;
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2, k = S / side, cos = Math.cos(-rot), sin = Math.sin(-rot);
  const oy = 0.02 * S; // 頭髮在上面，中心往下放一點
  const map = ([x, y]: P): P => [((x - cx) * cos - (y - cy) * sin) * k + S / 2, ((x - cx) * sin + (y - cy) * cos) * k + S / 2 + oy];
  const crop = makeCanvas(S, S), q = ctx2d(crop, true);
  q.imageSmoothingQuality = 'high';
  q.translate(S / 2, S / 2 + oy); q.rotate(-rot); q.scale(k, k); q.translate(-cx, -cy); q.drawImage(photo, 0, 0); q.setTransform(1, 0, 0, 1, 0, 0);
  const px = q.getImageData(0, 0, S, S);

  // 模型吃 512 的圖，照片外面填中性灰
  const input = makeCanvas(M, M), iq = ctx2d(input); iq.fillStyle = '#8a8a8a'; iq.fillRect(0, 0, M, M); iq.drawImage(crop, 0, 0, M, M);
  const res = t.segmenter.segment(input), masks = res.confidenceMasks;
  if (!masks || masks.length < 6) { res.close(); return null; }
  const mw = masks[0].width, C = [1, 2, 3, 5].map((i) => masks[i].getAsFloat32Array().slice());
  res.close();
  if (mw !== M) return null;
  const [hairC, bodyC, faceC, otherC] = C, s = M / S, u = (p: P): P => { const a = map(p); return [a[0] * s, a[1] * s]; };
  const eye = u([(f.eyeL[0] + f.eyeR[0]) / 2, (f.eyeL[1] + f.eyeR[1]) / 2]), mouth = u(f.mouth), nose = u(f.nose), sz = (size * k) * s, fx = (eye[0] + mouth[0]) / 2;
  const em = Math.max(mouth[1] - eye[1], sz * 0.25), chinMax = mouth[1] + em * 1.15;

  // 臉的下緣：從嘴巴往下找到臉部皮膚結束的地方
  let chin = mouth[1] + em * 0.6;
  for (let y = Math.round(mouth[1]); y < Math.min(M - 1, chinMax); y++) {
    let n = 0, all = 0;
    for (let x = Math.round(fx - sz * 0.12); x <= fx + sz * 0.12; x++) { const i = y * M + x; all++; if (faceC[i] + hairC[i] > 0.5) n++; }
    if (n > all * 0.5) chin = y;
  }

  const field = new Float32Array(M * M), bin = new Uint8Array(M * M), headH = (chin - (eye[1] - sz * 0.9)), hairEnd = chin + headH * CONFIG.photo.hairBelowChin;
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const i = y * M + x, dx = Math.abs(x - fx) / sz;
    let v = hairC[i];
    // 臉的皮膚只收到下巴，底下那段是脖子
    v += faceC[i] * (1 - smooth(chin, chin + em * 0.12, y - 0.35 * sz * Math.max(0, 0.5 - dx) + 0.175 * sz));
    // 人耳常被當成身體皮膚：臉兩側、眉毛到嘴巴的高度才收
    if (dx > 0.3 && dx < 0.86) v += bodyC[i] * smooth(eye[1] - sz * 0.35, eye[1] - sz * 0.2, y) * (1 - smooth(mouth[1] - em * 0.1, mouth[1] + em * 0.2, y));
    // 眼鏡、帽子
    if (y < mouth[1] && dx < 1.05) v += otherC[i];
    // 太長的頭髮剪圓
    const e = Math.hypot((x - fx) / (sz * 1.5), Math.max(0, y - chin) / (hairEnd - chin));
    if (y > chin) v *= 1 - smooth(0.86, 1.0, e);
    if (px.data[(y * 2 * S + x * 2) * 4 + 3] < 128) v = 0; // 照片外面
    field[i] = v; bin[i] = v > 0.5 ? 1 : 0;
  }
  // 照片本來就切到頭頂：把平平的切口修圓
  const eyeY = Math.round(eye[1]); let cutY = -1, l0 = M, r0 = 0;
  for (let y = 1; y < eyeY; y++) for (let x = 0; x < M; x++) if (bin[y * M + x] && Math.abs(x - fx) < sz && px.data[((y - 1) * 2 * S + x * 2) * 4 + 3] < 128) cutY = cutY < 0 ? y : cutY;
  if (cutY >= 0) {
    for (let y = cutY; y < eyeY; y++) for (let x = 0; x < M; x++) if (bin[y * M + x]) { l0 = Math.min(l0, x); r0 = Math.max(r0, x); }
    const mid = (l0 + r0) / 2, half = (r0 - l0) / 2 + 1, hgt = eyeY - cutY + 1;
    for (let y = 0; y < eyeY; y++) for (let x = 0; x < M; x++) if ((Math.abs(x - mid) / half) ** 2.4 + ((eyeY - y) / hgt) ** 2.4 > 1) { field[y * M + x] = 0; bin[y * M + x] = 0; }
  }
  const main = keepMain(bin, M, M, (x, y) => Math.hypot((x - fx) / (sz * 0.35), (y - (eye[1] + mouth[1]) / 2) / (sz * 0.35)) < 1);
  let area = 0; for (const v of main) area += v;
  if (area < sz * sz * 0.35) return null;
  for (let i = 0; i < field.length; i++) if (!main[i]) field[i] = Math.min(field[i], 0.3) * (bin[i] ? 0 : 1); else if (!bin[i]) field[i] = 1;
  const edge = blur(field, M, M, 2, 2);

  // 套回 1024，邊緣從輪廓往內柔化，背景色才不會混進來
  const b = { l: S, r: 0, t: S, b: 0 }, hs = [0, 0, 0]; let hn = 0;
  const fe = CONFIG.photo.feather / 12; // 這裡每個像素大約差 1/12
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = Math.min(M - 1.001, Math.max(0, (x - 0.5) / 2)), Y = Math.min(M - 1.001, Math.max(0, (y - 0.5) / 2)), i = (Y | 0) * M + (X | 0), a = X - (X | 0), c = Y - (Y | 0);
    const v = (edge[i] * (1 - a) + edge[i + 1] * a) * (1 - c) + (edge[i + M] * (1 - a) + edge[i + M + 1] * a) * c;
    const j = (y * S + x) * 4, al = smooth(0.5, 0.5 + fe, v) * px.data[j + 3];
    px.data[j + 3] = al;
    if (al > 127) { b.l = Math.min(b.l, x); b.r = Math.max(b.r, x); b.t = Math.min(b.t, y); b.b = Math.max(b.b, y); }
    if (al > 250 && hairC[i] > 0.85) { hn++; hs[0] += px.data[j]; hs[1] += px.data[j + 1]; hs[2] += px.data[j + 2]; }
  }
  if (b.r <= b.l) return null;
  q.putImageData(px, 0, 0);
  return {
    image: crop, chin: [fx / s, chin / s], top: b.t, left: b.l, right: b.r, nose: [nose[0] / s, nose[1] / s], mouth: mouth[1] / s,
    faceW: (sz / s) * 1.02, hair: hn > 400 ? [hs[0] / hn, hs[1] / hn, hs[2] / hn] : null,
  };
}

/** 圖片本來就去背好了：直接用它的透明範圍 */
export function fromTransparent(photo: HTMLCanvasElement): Cutout | null {
  const { width: w, height: h } = photo, d = ctx2d(photo, true).getImageData(0, 0, w, h).data;
  let clear = 0, l = w, r = 0, t = h, b = 0;
  for (let i = 3, n = 0; i < d.length; i += 4, n++) {
    if (d[i] < 20) clear++;
    if (d[i] > 127) { const x = n % w, y = (n / w) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  }
  // 要有明顯一塊透明才算，圓角截圖那種不算
  if (clear < w * h * 0.04 || r <= l) return null;
  const m = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return { image: photo, chin: [(l + r) / 2, b], top: t, left: l, right: r, nose: null, mouth: null, faceW: null, hair: null };
}
