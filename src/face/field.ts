// 圖片運算：模糊、找最近的像素、只留最大一塊、補洞
export function blur(src: Float32Array, w: number, h: number, r: number, passes = 2) {
  let a = src, b = new Float32Array(src.length);
  const n = r * 2 + 1;
  for (let p = 0; p < passes; p++) {
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      const o = y * w; let s = a[o] * (r + 1);
      for (let i = 1; i <= r; i++) s += a[o + Math.min(w - 1, i)];
      for (let x = 0; x < w; x++) { b[o + x] = s / n; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = b[x] * (r + 1);
      for (let i = 1; i <= r; i++) s += b[x + Math.min(h - 1, i) * w];
      for (let y = 0; y < h; y++) { out[x + y * w] = s / n; s += b[x + Math.min(h - 1, y + r + 1) * w] - b[x + Math.max(0, y - r) * w]; }
    }
    a = out;
  }
  return a;
}

/** 每個像素離「來源像素」多遠、最近的是哪一個。inside(i) 是來源 */
export function nearest(w: number, h: number, inside: (i: number) => boolean) {
  const id = new Int32Array(w * h).fill(-1), d = new Float32Array(w * h).fill(1e9);
  for (let i = 0; i < id.length; i++) if (inside(i)) { id[i] = i; d[i] = 0; }
  const look = (x: number, y: number, i: number, a: number, b: number) => {
    const X = x + a, Y = y + b;
    if (X < 0 || Y < 0 || X >= w || Y >= h) return;
    const s = id[Y * w + X];
    if (s < 0) return;
    const e = Math.hypot((s % w) - x, Math.floor(s / w) - y);
    if (e < d[i]) { d[i] = e; id[i] = s; }
  };
  for (let round = 0; round < 2; round++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) { const i = y * w + x; look(x, y, i, -1, 0); look(x, y, i, 0, -1); look(x, y, i, -1, -1); look(x, y, i, 1, -1); }
      for (let x = w - 1; x >= 0; x--) look(x, y, y * w + x, 1, 0);
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) { const i = y * w + x; look(x, y, i, 1, 0); look(x, y, i, 0, 1); look(x, y, i, 1, 1); look(x, y, i, -1, 1); }
      for (let x = 0; x < w; x++) look(x, y, y * w + x, -1, 0);
    }
  }
  return { id, d };
}

/** 標出每一塊相連的區域 */
function regions(w: number, h: number, on: (i: number) => boolean) {
  const lab = new Int32Array(w * h), size = [0], st: number[] = [];
  for (let s = 0; s < lab.length; s++) {
    if (lab[s] || !on(s)) continue;
    const n = size.length; size.push(0); st.push(s); lab[s] = n;
    while (st.length) {
      const i = st.pop()!, x = i % w; size[n]++;
      if (x > 0 && !lab[i - 1] && on(i - 1)) { lab[i - 1] = n; st.push(i - 1); }
      if (x < w - 1 && !lab[i + 1] && on(i + 1)) { lab[i + 1] = n; st.push(i + 1); }
      if (i >= w && !lab[i - w] && on(i - w)) { lab[i - w] = n; st.push(i - w); }
      if (i < w * (h - 1) && !lab[i + w] && on(i + w)) { lab[i + w] = n; st.push(i + w); }
    }
  }
  return { lab, size };
}

/** 只留最大的一塊（有給 prefer 就優先留蓋到那裡最多的），再把裡面的洞補起來 */
export function keepMain(m: Uint8Array, w: number, h: number, prefer?: (x: number, y: number) => boolean) {
  const { lab, size } = regions(w, h, (i) => !!m[i]);
  if (size.length < 2) return m;
  const score = size.slice();
  if (prefer) { score.fill(0); for (let i = 0; i < m.length; i++) if (lab[i] && prefer(i % w, Math.floor(i / w))) score[lab[i]]++; }
  score[0] = -1;
  let best = score.indexOf(Math.max(...score));
  if (score[best] <= 0) best = size.indexOf(Math.max(...size.slice(1)), 1);
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) out[i] = lab[i] === best ? 1 : 0;
  const bg = regions(w, h, (i) => !out[i]), edge = new Set<number>();
  for (let x = 0; x < w; x++) { edge.add(bg.lab[x]); edge.add(bg.lab[(h - 1) * w + x]); }
  for (let y = 0; y < h; y++) { edge.add(bg.lab[y * w]); edge.add(bg.lab[y * w + w - 1]); }
  for (let i = 0; i < m.length; i++) if (!out[i] && !edge.has(bg.lab[i])) out[i] = 1;
  return out;
}
