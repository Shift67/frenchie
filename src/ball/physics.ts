// 球的重力、彈跳、滾動和碰撞。不碰畫面，所以可以拿來預測落點
import { CONFIG } from '../config';
import { BLOCKS, FENCE, ROUNDS, groundAt, inBed, toLocal, toWorld } from '../yard/solids';
import { wayOut } from '../yard/nav';

export const BALL_R = 0.17;
export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; /** 這格撞得多用力，聲音用 */ knock?: number }
const R = BALL_R, STEP = 1 / 120;

/** 撞到面 (nx,ny,nz)，先推出去再反彈。回傳撞擊力道 */
function hit(b: Body, nx: number, ny: number, nz: number, depth: number, e: number, rub: number) {
  b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
  const v = b.vx * nx + b.vy * ny + b.vz * nz;
  if (v >= 0) return 0;
  b.knock = Math.max(b.knock ?? 0, -v);
  const tx = b.vx - v * nx, ty = b.vy - v * ny, tz = b.vz - v * nz;
  b.vx = tx * rub - v * e * nx; b.vy = ty * rub - v * e * ny; b.vz = tz * rub - v * e * nz;
  return -v;
}

function tick(b: Body, dt: number) {
  const C = CONFIG.ball;
  b.vy -= C.gravity * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  let touch = false;
  const land = (g: number) => {
    if (b.y >= g + R) return;
    b.y = g + R;
    if (b.vy < -0.9) { b.knock = Math.max(b.knock ?? 0, -b.vy); b.vy *= -C.bounce; b.vx *= 0.8; b.vz *= 0.8; } else { b.vy = 0; touch = true; }
  };
  land(groundAt(b.x, b.z));
  for (const c of ROUNDS) {
    const dx = b.x - c.x, dz = b.z - c.z, l = Math.hypot(dx, dz) || 1e-6, gap = c.r + R - l;
    if (gap <= 0 || b.y - R > c.h) continue;
    if (b.y - R > c.h - 0.06) { hit(b, (dx / l) * 0.6, 0.8, (dz / l) * 0.6, 0.02, 0.4, 0.95); continue; } // 停在碗上會滑下來
    hit(b, dx / l, 0, dz / l, gap, 0.5, 0.95);
  }
  for (const k of BLOCKS) {
    const [lx, lz] = toLocal(k, b.x, b.z), ox = k.hx + R - Math.abs(lx), oz = k.hz + R - Math.abs(lz);
    if (ox <= 0 || oz <= 0) continue;
    const top = k.top(lx), over = top + R - b.y;
    if (over <= 0) continue;
    if (over < Math.min(ox, oz) || (Math.abs(lx) < k.hx && Math.abs(lz) < k.hz && over < 0.3)) {
      if (k.slope) { const n = Math.hypot(1, k.slope), [a, c] = toWorld(k, ((Math.sign(lx) || 1) * k.slope) / n, 0); hit(b, a, 1 / n, c, over / n, 0.45, 0.99); } else land(top);
    } else if (ox < oz) { const [a, c] = toWorld(k, Math.sign(lx) || 1, 0); hit(b, a, 0, c, ox, 0.5, 0.95); } else { const [a, c] = toWorld(k, 0, Math.sign(lz) || 1); hit(b, a, 0, c, oz, 0.5, 0.95); }
  }
  // 圍籬。高過圍籬的球也會被擋回來，不能飛出院子
  if (b.x < FENCE.x0 + R) hit(b, 1, 0, 0, FENCE.x0 + R - b.x, 0.5, 0.95);
  if (b.x > FENCE.x1 - R) hit(b, -1, 0, 0, b.x - FENCE.x1 + R, 0.5, 0.95);
  if (b.z < FENCE.z0 + R) hit(b, 0, 0, 1, FENCE.z0 + R - b.z, 0.5, 0.95);
  if (b.z > FENCE.z1 - R) hit(b, 0, 0, -1, b.z - FENCE.z1 + R, 0.5, 0.95);

  const low = b.y < 1, bed = low && inBed(b.x, b.z);
  if (touch) { const v = Math.hypot(b.vx, b.vz), k = v > 0 ? Math.max(0, v - C.roll * dt) / v : 0; b.vx *= k; b.vz *= k; }
  if (bed) { const k = Math.exp(-3 * dt); b.vx *= k; b.vz *= k; }
  if (bed || touch) {
    const out = wayOut(b.x, b.z);
    if (out && b.vx * out[0] + b.vz * out[1] < 1.6) { b.vx += out[0] * 6 * dt; b.vz += out[1] * 6 * dt; }
  }
}

/** 往前算 dt 秒 */
export function advance(b: Body, dt: number) { for (let t = dt; t > 1e-6; t -= STEP) tick(b, Math.min(STEP, t)); }

/** 狗從某處用某速度跑，最早可以在哪裡追到球 */
export function intercept(b: Body, x: number, z: number, speed: number, reach: number) {
  const p = { ...b };
  for (let t = 0; t < 4; t += 0.05) {
    advance(p, 0.05);
    if (p.y < 0.45 && Math.hypot(p.vx, p.vz) < 2.4 && Math.hypot(p.x - x, p.z - z) - reach < speed * t) break;
  }
  return p;
}
