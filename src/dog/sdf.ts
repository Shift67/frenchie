// 用距離場捏形狀，再轉成一整片平滑的網格
export type Fn = (x: number, y: number, z: number) => number;

/** 橢圓球 */
export function ell(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = Math.sqrt(a * a + b * b + c * c);
  const g = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
  return g < 1e-6 ? -Math.min(rx, ry, rz) : (k * (k - 1)) / g;
}
/** 兩頭粗細不同的膠囊 */
export function cap(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, s: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, qx = x - ax, qy = y - ay, qz = z - az;
  const t = Math.max(0, Math.min(1, (qx * dx + qy * dy + qz * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(qx - dx * t, qy - dy * t, qz - dz * t) - (r + (s - r) * t);
}
/** 平滑相接，k 越大接得越圓 */
export function join(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** 距離場轉網格（surface nets），法線直接從距離場算，表面很順 */
export function nets(f: Fn, lo: number[], hi: number[], h: number) {
  const X = Math.ceil((hi[0] - lo[0]) / h) + 1, Y = Math.ceil((hi[1] - lo[1]) / h) + 1, Z = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const v = new Float32Array(X * Y * Z), m = new Int32Array(X * Y * Z).fill(-1), P: number[] = [], N: number[] = [], I: number[] = [];
  for (let k = 0, n = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) v[n++] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const off = [0, 1, X, X + 1, X * Y, X * Y + 1, X * Y + X, X * Y + X + 1], E: number[][] = [];
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const n = i + X * (j + Y * k);
    let c = 0, x = 0, y = 0, z = 0;
    for (const [a, b] of E) {
      const A = v[n + off[a]], B = v[n + off[b]];
      if (A < 0 === B < 0) continue;
      const t = A / (A - B); c++;
      x += (a & 1) + t * ((b & 1) - (a & 1)); y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2));
    }
    if (!c) continue;
    let px = lo[0] + (i + x / c) * h, py = lo[1] + (j + y / c) * h, pz = lo[2] + (k + z / c) * h;
    const s = 0.012;
    let nx = 0, ny = 0, nz = 0;
    // 往真正的表面推兩次，同時得到法線
    for (let q = 0; q < 2; q++) {
      nx = f(px + s, py, pz) - f(px - s, py, pz); ny = f(px, py + s, pz) - f(px, py - s, pz); nz = f(px, py, pz + s) - f(px, py, pz - s);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const d = Math.max(-h * 0.4, Math.min(h * 0.4, f(px, py, pz)));
      px -= nx * d; py -= ny * d; pz -= nz * d;
    }
    m[n] = P.length / 3; P.push(px, py, pz); N.push(nx, ny, nz);
  }
  const quad = (s: boolean, o: number, a: number, b: number, c: number, d: number) => {
    if (s === v[o] < 0) return;
    if (s) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
  };
  const sy = X, sz = X * Y;
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const n = i + X * (j + Y * k), s = v[n] < 0;
    quad(s, n + 1, m[n - sy - sz], m[n - sz], m[n], m[n - sy]);
    quad(s, n + sy, m[n - 1 - sz], m[n - 1], m[n], m[n - sz]);
    quad(s, n + sz, m[n - 1 - sy], m[n - sy], m[n], m[n - 1]);
  }
  return { P: new Float32Array(P), N: new Float32Array(N), I };
}
