// 手指和滑鼠：從狗身上開始就是摸，從空白處開始就是轉鏡頭，一開始就決定，中途不換
import * as THREE from 'three';
import type { OrbitCam } from '../camera';
import type { Dog } from '../dog';
import type { Play } from '../ball/play';
import type { Stick } from './stick';

export class Input {
  /** 正在摸的那隻 */
  private dog: Dog | null = null;
  private fingers = new Map<number, { x: number; y: number }>();
  private mode: 'none' | 'pet' | 'ball' | 'turn' | 'pinch' | 'steer' | 'trip' = 'none';
  private lead = -1; private gap = 0;
  private ndc = new THREE.Vector2(); private hover: { x: number; y: number } | null = null;
  /** 出門時手指的事交給它管 */
  trip: { down(x: number, y: number): void; move(x: number, y: number): void; up(): void } | null = null;
  onFirstPet: (() => void) | null = null;

  constructor(private el: HTMLCanvasElement, private dogs: () => Dog[], private orbit: OrbitCam, private play: Play, private stick: Stick) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => this.up(e));
    el.addEventListener('pointerleave', () => { this.hover = null; });
    el.addEventListener('wheel', (e) => { e.preventDefault(); orbit.scale(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // 手指的事全部自己處理。不擋的話，甩一下畫面後馬上按按鈕，第一下會被瀏覽器當成停住滑動吃掉
    el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault()); // iPad 不要整頁縮放
  }
  get state() { return this.mode; }

  private hit(x: number, y: number) {
    const r = this.el.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    const at = this.orbit.cam.position; let best = null, dog: Dog | null = null;
    for (const d of this.dogs()) { const h = d.map.test(this.ndc, this.orbit.cam); if (h && (!best || h.world.distanceTo(at) < best.world.distanceTo(at))) { best = h; dog = d; } }
    return best && dog ? { h: best, dog } : null;
  }
  private down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { this.el.setPointerCapture(e.pointerId); } catch { /* 手指已經離開 */ }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.trip) { if (this.fingers.size === 1) { this.lead = e.pointerId; this.mode = 'trip'; this.trip.down(e.clientX, e.clientY); } return; }
    if (this.mode === 'steer') return; // 另一隻手指可以轉鏡頭
    if (this.fingers.size === 2) { if (this.mode === 'pet') this.dog?.petEnd(); if (this.mode === 'ball') this.play.release(false); this.mode = 'pinch'; this.gap = this.spread(); return; }
    if (this.fingers.size > 2) return;
    this.lead = e.pointerId;
    if (this.play.grab(e.clientX, e.clientY, e.timeStamp)) { this.mode = 'ball'; this.cursor(); return; }
    const h = this.hit(e.clientX, e.clientY);
    if (h) { this.mode = 'pet'; this.dog = h.dog; h.dog.petStart(h.h); this.onFirstPet?.(); this.onFirstPet = null; } else this.mode = this.stick.grab(e.clientX, e.clientY) ? 'steer' : 'turn';
    this.cursor();
  }
  private move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (!f) { if (e.pointerType === 'mouse') this.hover = { x: e.clientX, y: e.clientY }; return; }
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    if (this.mode === 'steer') { if (e.pointerId === this.lead) this.stick.drag(e.clientX, e.clientY); else this.orbit.turn(dx, dy); return; }
    if (this.mode === 'trip') { if (e.pointerId === this.lead) this.trip?.move(e.clientX, e.clientY); return; }
    if (this.mode === 'pinch') { const g = this.spread(); if (this.gap > 0 && g > 0) this.orbit.scale(this.gap / g); this.gap = g; return; }
    if (e.pointerId !== this.lead) return;
    if (this.mode === 'turn') this.orbit.turn(dx, dy);
    else if (this.mode === 'ball') this.play.drag(e.clientX, e.clientY, e.timeStamp);
    else if (this.mode === 'pet') { const h = this.hit(e.clientX, e.clientY); if (h && h.dog === this.dog) h.dog.petMove(h.h, Math.hypot(dx, dy) / Math.min(this.el.clientWidth, this.el.clientHeight)); }
  }
  private up(e: PointerEvent) {
    if (!this.fingers.delete(e.pointerId)) return;
    if (this.mode === 'steer' || this.mode === 'trip') { if (e.pointerId !== this.lead) return; if (this.mode === 'steer') this.stick.release(); else this.trip?.up(); this.mode = 'none'; this.fingers.clear(); this.cursor(); return; }
    if (this.mode === 'pet') this.dog?.petEnd();
    if (this.mode === 'ball') this.play.release(e.type === 'pointerup', e.timeStamp);
    // 兩指縮放放開一指後，剩下那指不接著轉或摸，避免畫面突然跳
    this.mode = this.fingers.size === 2 ? 'pinch' : 'none';
    this.gap = this.fingers.size === 2 ? this.spread() : 0;
    this.cursor();
  }
  /** 切到別的地方時，手指全部放開 */
  drop() { this.stick.release(); this.dog?.petEnd(); this.play.release(false); this.fingers.clear(); this.mode = 'none'; }
  private spread() { const [a, b] = [...this.fingers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }
  private cursor() { this.el.style.cursor = this.mode !== 'none' && this.mode !== 'pinch' ? 'grabbing' : ''; }
  /** 滑鼠移到狗身上時換游標，一格最多測一次 */
  frame() {
    if (this.trip) { this.el.style.cursor = 'crosshair'; return; }
    if (!this.hover || this.mode !== 'none') return;
    this.el.style.cursor = this.play.over(this.hover.x, this.hover.y) ? 'grab' : this.hit(this.hover.x, this.hover.y) ? 'pointer' : 'move';
    this.hover = null;
  }
}
