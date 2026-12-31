// 換照片的整個流程：選檔 → 下載工具 → 選臉 → 微調 → 裝上去
import type { Cutout, Face } from '../face/cutout';
import { FRAME, type FaceData, ctx2d, makeCanvas } from '../face/types';
import { headPath } from '../face/sample';
import { CONFIG } from '../config';
import { clamp, nextFrame } from '../core/util';
import { $ } from './dom';

interface Place { x: number; y: number; scale: number; rot: number }
type Step = 'busy' | 'pick' | 'fit' | 'oops';

export class PhotoFlow {
  private box = $<HTMLDialogElement>('photo'); private file = $<HTMLInputElement>('file');
  private photo: HTMLCanvasElement | null = null;
  private cut: Cutout | null = null; private manual = false;
  private place: Place = { x: 0, y: 0, scale: 1, rot: 0 }; private base = 1;
  private cv = $<HTMLCanvasElement>('fit-canvas'); private fingers = new Map<number, { x: number; y: number }>();
  private job = 0; private again = false;

  constructor(private done: (f: FaceData, again: boolean) => void) {
    this.cv.width = FRAME.w; this.cv.height = FRAME.h;
    this.file.onchange = () => { const f = this.file.files?.[0]; this.file.value = ''; if (f) void this.start(f); };
    $('photo-cancel').onclick = $('pick-cancel').onclick = $('oops-cancel').onclick = $('busy-cancel').onclick = () => this.box.close();
    this.box.addEventListener('close', () => { if (!this.box.open) this.job++; this.fingers.clear(); }); // 事件會晚一點到，可能已經開始下一張了
    $('fit-ok').onclick = () => this.finish();
    $('fit-manual').onclick = $('oops-manual').onclick = $('busy-manual').onclick = $('pick-manual').onclick = () => { this.job++; this.goManual(); };
    $('oops-retry').onclick = () => { if (this.photo) void this.auto(); else { this.box.close(); this.file.click(); } };
    $<HTMLInputElement>('fit-zoom').oninput = (e) => { const s = this.base * Math.exp(+(e.target as HTMLInputElement).value); this.around(s / this.place.scale, 0, FRAME.w / 2, 400); this.draw(); };
    $<HTMLInputElement>('fit-turn').oninput = (e) => { const r = (+(e.target as HTMLInputElement).value * Math.PI) / 180; this.around(1, r - this.place.rot, FRAME.w / 2, 400); this.draw(); };
    this.gestures();
  }

  pick() { this.file.click(); }
  /** 這次打開網頁之後換過照片，就可以再調一次 */
  get canAdjust() { return !!this.photo && (!!this.cut || this.manual); }
  adjust() { this.again = true; this.show('fit'); this.sync(); this.draw(); }
  forget() { this.photo = this.cut = null; this.manual = false; }

  private show(s: Step) {
    for (const k of ['busy', 'pick', 'fit', 'oops']) $(`step-${k}`).hidden = k !== s;
    if (!this.box.open) this.box.showModal();
  }
  private busy(text: string, ratio: number | null = null) {
    $('busy-text').textContent = text;
    $('busy-bar').hidden = ratio === null;
    if (ratio !== null) { $('busy-fill').style.width = `${(ratio * 100).toFixed(1)}%`; $('busy-bar').setAttribute('aria-valuenow', String(Math.round(ratio * 100))); }
    this.show('busy');
  }
  private oops(text: string, manual: boolean) { $('oops-text').textContent = text; $('oops-manual').hidden = !manual; $('oops-retry').textContent = manual ? '再試一次' : '選別張'; this.show('oops'); }

  private async start(f: File) {
    const job = ++this.job;
    this.photo = this.cut = null; this.manual = this.again = false;
    this.busy('正在打開照片');
    const url = URL.createObjectURL(f);
    try {
      // 瀏覽器會照 EXIF 轉正，畫出來就是正的
      const im = new Image(); im.src = url; await im.decode();
      if (job !== this.job) return;
      const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, CONFIG.photo.maxSide / Math.max(w, h));
      if (!w || !h) throw new Error('空的圖');
      const c = makeCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), q = ctx2d(c, true);
      q.imageSmoothingQuality = 'high'; q.drawImage(im, 0, 0, c.width, c.height);
      this.photo = c;
    } catch (e) {
      console.warn('照片打不開', e);
      if (job === this.job) this.oops('這張照片打不開，換一張 JPG 或 PNG 試試。', false);
      return;
    } finally { URL.revokeObjectURL(url); }
    await this.auto();
  }

  private async auto() {
    const job = ++this.job, photo = this.photo!, live = () => job === this.job;
    this.manual = false;
    const { cutHead, findFaces, fromTransparent } = await import('../face/cutout');
    if (!live()) return;
    const ready = fromTransparent(photo);
    if (ready) return this.fit(ready);
    try {
      const { loadTools, TOTAL_BYTES } = await import('../face/loader'), mb = (n: number) => (n / 1048576).toFixed(1);
      this.busy('正在準備摳圖工具', 0);
      const tools = await loadTools((n) => { if (live()) this.busy(n < TOTAL_BYTES ? `下載摳圖工具 ${mb(n)} / ${mb(TOTAL_BYTES)} MB，只有第一次要等` : '正在啟動摳圖工具', n / TOTAL_BYTES); });
      if (!live()) return;
      this.busy('正在找臉'); await nextFrame();
      const faces = findFaces(tools, photo);
      if (!live()) return;
      const go = async (f: Face) => {
        this.busy('正在把頭摳出來'); await nextFrame();
        if (!live()) return;
        const c = cutHead(tools, photo, f);
        if (c) this.fit(c); else this.goManual('這張摳不乾淨，改成自己對位。');
      };
      if (!faces.length) return this.goManual('找不到臉，自己把臉拖進框裡。');
      if (faces.length === 1) return await go(faces[0]);
      this.choose(faces, (f) => go(f).catch((e) => this.fail(e, live())));
    } catch (e) { this.fail(e, live()); }
  }
  private fail(e: unknown, live: boolean) {
    console.warn('自動摳圖失敗', e);
    if (live) this.oops('摳圖工具沒有準備好，可能是網路斷了。可以再試一次，或自己對位。', true);
  }

  /** 好幾張臉：框出來讓玩家點 */
  private choose(faces: Face[], go: (f: Face) => void) {
    const p = this.photo!, stage = $('pick-stage');
    stage.replaceChildren(p); stage.style.aspectRatio = `${p.width} / ${p.height}`; stage.style.setProperty('--r', String(p.width / p.height));
    faces.forEach((f, i) => {
      const b = document.createElement('button'), pad = 0.18;
      b.type = 'button'; b.className = 'facebox'; b.setAttribute('aria-label', `第 ${i + 1} 張臉`);
      b.style.left = `${((f.x - f.w * pad) / p.width) * 100}%`; b.style.top = `${((f.y - f.h * (pad + 0.25)) / p.height) * 100}%`;
      b.style.width = `${((f.w * (1 + pad * 2)) / p.width) * 100}%`; b.style.height = `${((f.h * (1.25 + pad * 2)) / p.height) * 100}%`;
      b.onclick = () => go(f); stage.append(b);
    });
    this.show('pick');
  }

  private fit(c: Cutout) {
    this.cut = c; this.manual = false;
    // 下巴對到固定位置，整顆頭放得進畫布；頭髮偏一邊就整顆往旁邊挪一點
    const edge = 14, scale = Math.min(600 / (c.chin[1] - c.top), (FRAME.w - edge * 2) / (c.right - c.left)), l = (c.left - c.chin[0]) * scale, r = (c.right - c.chin[0]) * scale;
    this.place = { x: clamp(FRAME.w / 2, edge - l, FRAME.w - edge - r), y: FRAME.chin, scale, rot: 0 };
    this.base = this.place.scale;
    $('fit-text').textContent = '可以拖曳、縮放、旋轉，差不多就裝上去。';
    this.show('fit'); this.sync(); this.draw();
  }
  private goManual(note = '拖曳和縮放，讓整顆頭剛好塞滿框。') {
    const p = this.photo; if (!p) return;
    this.cut = null; this.manual = true;
    this.base = Math.max(512 / p.width, 640 / p.height);
    this.place = { x: FRAME.w / 2, y: 394, scale: this.base, rot: 0 };
    $('fit-text').textContent = note;
    this.show('fit'); this.sync(); this.draw();
  }

  private src() { return this.cut ? { im: this.cut.image, ax: this.cut.chin[0], ay: this.cut.chin[1] } : { im: this.photo!, ax: this.photo!.width / 2, ay: this.photo!.height / 2 }; }
  private paint(q: CanvasRenderingContext2D) {
    const { im, ax, ay } = this.src(), p = this.place;
    q.save(); q.imageSmoothingQuality = 'high'; q.translate(p.x, p.y); q.rotate(p.rot); q.scale(p.scale, p.scale); q.drawImage(im, -ax, -ay); q.restore();
  }
  private draw() {
    const q = ctx2d(this.cv); q.clearRect(0, 0, FRAME.w, FRAME.h);
    if (this.manual) { q.globalAlpha = 0.3; this.paint(q); q.globalAlpha = 1; q.save(); headPath(q); q.clip(); this.paint(q); q.restore(); } else this.paint(q);
    headPath(q); q.lineWidth = this.manual ? 5 : 3; q.strokeStyle = this.manual ? '#161616' : 'rgba(22,22,22,.35)'; q.setLineDash(this.manual ? [] : [10, 12]); q.stroke(); q.setLineDash([]);
  }
  /** 以某一點為中心縮放、旋轉 */
  private around(f: number, r: number, cx: number, cy: number) {
    const p = this.place, s = clamp(p.scale * f, this.base * 0.25, this.base * 6), k = s / p.scale, c = Math.cos(r) * k, d = Math.sin(r) * k, x = p.x - cx, y = p.y - cy;
    p.x = cx + x * c - y * d; p.y = cy + x * d + y * c; p.scale = s; p.rot += r;
  }
  private sync() { $<HTMLInputElement>('fit-zoom').value = String(Math.log(this.place.scale / this.base)); $<HTMLInputElement>('fit-turn').value = String((this.place.rot * 180) / Math.PI); }
  private gestures() {
    const c = this.cv, at = (e: PointerEvent) => { const r = c.getBoundingClientRect(), k = FRAME.w / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
    c.onpointerdown = (e) => { try { c.setPointerCapture(e.pointerId); } catch { /* 手指已經離開 */ } if (this.fingers.size < 2) this.fingers.set(e.pointerId, at(e)); };
    c.onpointermove = (e) => {
      const f = this.fingers.get(e.pointerId); if (!f) return;
      const n = at(e), o = [...this.fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (o) { const a = { x: f.x - o.x, y: f.y - o.y }, b = { x: n.x - o.x, y: n.y - o.y }, l = Math.hypot(a.x, a.y); if (l > 8) this.around(Math.hypot(b.x, b.y) / l, Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y), o.x, o.y); }
      else { this.place.x += n.x - f.x; this.place.y += n.y - f.y; }
      this.fingers.set(e.pointerId, n); this.sync(); this.draw();
    };
    c.onpointerup = c.onpointercancel = (e) => { this.fingers.delete(e.pointerId); };
    c.addEventListener('wheel', (e) => { e.preventDefault(); const p = at(e as unknown as PointerEvent); this.around(Math.exp(-e.deltaY * 0.0015), 0, p.x, p.y); this.sync(); this.draw(); }, { passive: false });
  }

  private finish() {
    const image = makeCanvas(FRAME.w, FRAME.h), q = ctx2d(image, true), p = this.place, { ax, ay } = this.src();
    if (this.manual) { headPath(q); q.clip(); }
    this.paint(q);
    const d = q.getImageData(0, 0, FRAME.w, FRAME.h).data; let n = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 127) n++;
    if (n < 4000) { $('fit-text').textContent = '頭太小或跑出框了，拉回來再裝。'; return; }
    const map = ([x, y]: [number, number]): [number, number] => { const X = (x - ax) * p.scale, Y = (y - ay) * p.scale, c = Math.cos(p.rot), s = Math.sin(p.rot); return [p.x + X * c - Y * s, p.y + X * s + Y * c]; };
    const nose = this.cut?.nose ? map(this.cut.nose) : FRAME.nose, mouth = this.cut?.mouth ? map([ax, this.cut.mouth])[1] : FRAME.mouth;
    this.box.close();
    this.done({ image, nose, mouth: clamp(mouth, 400, 680), faceW: clamp((this.cut?.faceW ?? 0) * p.scale || FRAME.faceW, 200, 560), hair: this.cut?.hair ?? null }, this.again);
  }
}
