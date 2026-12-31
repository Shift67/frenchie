// 狗的繞路：把院子切成小格找最短路，再把轉折拉直
import { clamp } from '../core/util';
import { BLOCKS, LAWN, ROUNDS, toLocal, toWorld } from './solids';

export interface Pt { x: number; z: number }
const CELL = 0.2, X0 = -11, Z0 = -8, NX = 110, NZ = 80;
/** 狗身體的半徑：貼牆、貼小東西 */
const BIG = 0.6, SMALL = 0.36;

/** 離最近的障礙還有多遠，負的表示已經碰到。同時給推開的方向 */
export function clearance(x: number, z: number, big = BIG, small = SMALL, bed = big * 0.75) {
  let d = 1e9, nx = 0, nz = 0;
  const see = (v: number, a: number, b: number) => { if (v < d) { d = v; nx = a; nz = b; } };
  see(x - LAWN.x0 - big, 1, 0); see(LAWN.x1 - x - bed, -1, 0); see(z - LAWN.z0 - bed, 0, 1); see(LAWN.z1 - z - big, 0, -1);
  for (const r of ROUNDS) { const a = x - r.x, b = z - r.z, l = Math.hypot(a, b) || 1e-6; see(l - r.r - (r.small ? small : big), a / l, b / l); }
  for (const b of BLOCKS) {
    const [lx, lz] = toLocal(b, x, z), px = clamp(lx, -b.hx, b.hx), pz = clamp(lz, -b.hz, b.hz), l = Math.hypot(lx - px, lz - pz);
    if (l > 1e-6) { const [a, c] = toWorld(b, (lx - px) / l, (lz - pz) / l); see(l - big, a, c); }
    else {
      const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz), [a, c] = ex < ez ? toWorld(b, Math.sign(lx) || 1, 0) : toWorld(b, 0, Math.sign(lz) || 1);
      see(-Math.min(ex, ez) - big, a, c);
    }
  }
  return { d, nx, nz };
}

const N = NX * NZ, idx = (x: number, z: number) => clamp(Math.floor((z - Z0) / CELL), 0, NZ - 1) * NX + clamp(Math.floor((x - X0) / CELL), 0, NX - 1);
const cx = (i: number) => X0 + ((i % NX) + 0.5) * CELL, cz = (i: number) => Z0 + (Math.floor(i / NX) + 0.5) * CELL;
const AROUND: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
function* near(i: number): Generator<[number, number]> {
  const x = i % NX, z = Math.floor(i / NX);
  for (const [a, b, c] of AROUND) if (x + a >= 0 && x + a < NX && z + b >= 0 && z + b < NZ) yield [i + a + b * NX, c];
}

const free = new Uint8Array(N);
for (let i = 0; i < N; i++) free[i] = clearance(cx(i), cz(i)).d >= 0 ? 1 : 0;
// 只算從院子中間走得到的地方
const reach = new Uint8Array(N);
{ const st = [idx(0, 1)]; reach[st[0]] = 1; while (st.length) for (const [j] of near(st.pop()!)) if (free[j] && !reach[j]) { reach[j] = 1; st.push(j); } }

/** 直線走過去會不會撞到 */
export function clearLine(a: Pt, b: Pt) {
  const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 0.1);
  for (let i = 1; i <= n; i++) if (clearance(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n).d < -0.015) return false;
  return true;
}
/** 離這一點最近、站得住的地方 */
export function nearestFree(p: Pt): Pt {
  if (reach[idx(p.x, p.z)] && clearance(p.x, p.z).d >= 0) return { ...p };
  let best = -1, bd = 1e9;
  for (let i = 0; i < N; i++) if (reach[i]) { const d = (cx(i) - p.x) ** 2 + (cz(i) - p.z) ** 2; if (d < bd) { bd = d; best = i; } }
  return { x: cx(best), z: cz(best) };
}

const cost = new Float32Array(N), from = new Int32Array(N);
/** 從 a 走到 b 的路，不含起點。一定找得到（終點會先挪到站得住的地方） */
export function findPath(a: Pt, b: Pt): Pt[] {
  const goal = nearestFree(b), start = nearestFree(a);
  if (clearLine(a, goal)) return [goal];
  cost.fill(1e9); from.fill(-1);
  const s = idx(start.x, start.z), g = idx(goal.x, goal.z), heap: [number, number][] = [[0, s]];
  const h = (i: number) => Math.hypot(cx(i) - goal.x, cz(i) - goal.z) / CELL;
  cost[s] = 0;
  while (heap.length) {
    const [f, i] = heap[0], last = heap.pop()!;
    if (heap.length) { let k = 0; heap[0] = last; for (;;) { let m = k; const l = 2 * k + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === k) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; } }
    if (i === g) break;
    if (f > cost[i] + h(i) + 1e-3) continue;
    for (const [j, c] of near(i)) {
      if (!reach[j] || cost[i] + c >= cost[j]) continue;
      cost[j] = cost[i] + c; from[j] = i;
      let k = heap.push([cost[j] + h(j), j]) - 1;
      while (k && heap[(k - 1) >> 1][0] > heap[k][0]) { const p = (k - 1) >> 1; [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; }
    }
  }
  const raw: Pt[] = [goal]; for (let i = from[g]; i >= 0 && i !== s; i = from[i]) raw.push({ x: cx(i), z: cz(i) });
  raw.push(start); raw.reverse();
  // 拉直：能直接走到的就跳過中間的點
  const out: Pt[] = []; let cur: Pt = a, i = 0;
  while (i < raw.length) { let k = raw.length - 1; while (k > i && !clearLine(cur, raw[k])) k--; out.push(raw[k]); cur = raw[k]; i = k + 1; }
  return out;
}

/** 任何構得到的球，站這麼遠一定有位置（下面的 okay 就是用它算的） */
export const SURE = 0.8;
/** 球停在這裡，狗要站哪裡才咬得到。dist 是嘴巴離身體中心多遠 */
export function standFor(ball: Pt, dog: Pt, dist: number): Pt | null {
  let best: Pt | null = null, bc = 1e9;
  const a0 = Math.atan2(dog.x - ball.x, dog.z - ball.z);
  for (let k = 0; k < 24; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12), p = { x: ball.x + Math.sin(a) * dist, z: ball.z + Math.cos(a) * dist };
    if (p.x < X0 || p.z < Z0 || !reach[idx(p.x, p.z)] || clearance(p.x, p.z).d < 0) continue;
    const c = Math.hypot(p.x - dog.x, p.z - dog.z) + (clearLine(dog, p) ? 0 : 2);
    if (c < bc) { bc = c; best = p; }
  }
  return best;
}

// 狗構不到的角落（露台上、花圃裡、狗屋後面）：球在那裡會慢慢滾出來
const flow = new Int32Array(N).fill(-1), okay = new Uint8Array(N);
{
  const solid = (i: number) => BLOCKS.some((b) => { if (b.low) return false; const [x, z] = toLocal(b, cx(i), cz(i)); return Math.abs(x) < b.hx + 0.12 && Math.abs(z) < b.hz + 0.12; }) || ROUNDS.some((r) => r.h > 1 && Math.hypot(cx(i) - r.x, cz(i) - r.z) < r.r + 0.12);
  const q: number[] = [];
  for (let i = 0; i < N; i++) if (!solid(i) && !BLOCKS.some((b) => { const [x, z] = toLocal(b, cx(i), cz(i)); return Math.abs(x) < b.hx + 0.2 && Math.abs(z) < b.hz + 0.2; }) && standFor({ x: cx(i), z: cz(i) }, { x: 0, z: 1 }, SURE)) { okay[i] = 1; q.push(i); }
  for (let k = 0; k < q.length; k++) for (const [j] of near(q[k])) if (!okay[j] && flow[j] < 0 && !solid(j)) { flow[j] = q[k]; q.push(j); }
}
/** 球在構不到的地方時，該往哪滾；構得到就回傳 null */
export function wayOut(x: number, z: number): [number, number] | null {
  const i = idx(x, z);
  if (okay[i]) return null;
  let t = flow[i] < 0 ? idx(0, 1) : flow[i];
  for (let k = 0; k < 2 && flow[t] >= 0; k++) t = flow[t];
  const a = cx(t) - x, b = cz(t) - z, l = Math.hypot(a, b) || 1;
  return [a / l, b / l];
}
