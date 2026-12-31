export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 跟畫面格數無關的追趕：speed 越大越快 */
export const chase = (speed: number, dt: number) => 1 - Math.exp(-speed * dt);

/** 固定種子的亂數，院子每次長得一樣 */
export function seeded(seed: number) {
  return (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + ((b - a) * seed) / 2147483647; };
}

/** 臨界阻尼彈簧：不管目標怎麼跳，數值和速度都連續，所以姿勢不會瞬間跳 */
export class Spring {
  v = 0;
  constructor(public x = 0, public speed = 8) {}
  to(target: number, dt: number, speed = this.speed) {
    const d = this.x - target, t = this.v + speed * d, e = Math.exp(-speed * dt);
    this.x = target + (d + t * dt) * e;
    this.v = (this.v - speed * t * dt) * e;
    return this.x;
  }
}

export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
