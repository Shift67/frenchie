// 聲音。沒有內建音檔：玩家自己錄、自己匯入，存在這台裝置。沒匯入的就安靜
import type { Ball } from '../ball/ball';
import { CONFIG } from '../config';
import { clamp } from '../core/util';
import type { Dog } from '../dog';
import { run } from '../face/store';

export const SLOTS = [
  { id: 'bark', name: '汪汪叫', tip: '叫一聲就好' },
  { id: 'howl', name: '嚎叫', tip: '兩三秒' },
  { id: 'whine', name: '撒嬌', tip: '等你丟球時' },
  { id: 'growl', name: '低吼', tip: '玩追逐時' },
  { id: 'eat', name: '吃東西', tip: '咬一口就好' },
  { id: 'poop', name: '拉屎', tip: '噗一聲，兩三秒' },
  { id: 'pee', name: '尿尿', tip: '兩三秒' },
  { id: 'snore', name: '打呼', tip: '錄幾秒，會重複播' },
  { id: 'step', name: '腳步', tip: '踩一下就好' },
  { id: 'pant', name: '喘氣', tip: '錄幾秒，會重複播' },
  { id: 'bounce', name: '球彈地', tip: '彈一下就好' },
  { id: 'bell', name: '鈴鐺', tip: '搖一下就好' },
  { id: 'shake', name: '甩頭', tip: '一到兩秒' },
  { id: 'sniff', name: '聞草', tip: '錄幾秒，會重複播' },
] as const;
export type SlotId = (typeof SLOTS)[number]['id'];

/** 一次播完的音最長幾秒，超過就淡出 */
const LONGEST: Record<string, number> = { step: 0.45, bounce: 1, bell: 1.4, shake: 2, bark: 1.2, howl: 4, whine: 2.5, growl: 2, eat: 0.6, pee: 2.6, poop: 3 };
const MAX_BYTES = 20e6;
const key = (id: SlotId) => `sound:${id}`;

export class Sounds {
  private ctx: AudioContext | null = null; private out!: GainNode;
  private raw = new Map<SlotId, ArrayBuffer>();
  private clips = new Map<SlotId, AudioBuffer>();
  private loops = new Map<SlotId, { gain: GainNode; src: AudioBufferSourceNode }>();
  private bellWait = 0; private whineWait = 6; private test: AudioBufferSourceNode | null = null;
  constructor(public on: boolean) {
    // 瀏覽器規定要先碰過畫面才能出聲
    for (const n of ['pointerup', 'keydown']) addEventListener(n, () => { if (this.on) void this.wake(); }, true);
  }
  has(id: SlotId) { return this.raw.has(id); }

  /** 打開網頁時把存過的讀回來 */
  async load() {
    for (const s of SLOTS) try { const b = (await run('readonly', (o) => o.get(key(s.id)))) as ArrayBuffer | undefined; if (b) this.raw.set(s.id, b); } catch (e) { console.warn('聲音讀不出來', e); return; }
    if (this.ctx) await this.decodeAll();
  }
  private async wake() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch (e) { console.warn('這個瀏覽器不能出聲', e); return; }
      this.out = this.ctx.createGain(); this.out.gain.value = CONFIG.sound.volume; this.out.connect(this.ctx.destination);
      void this.decodeAll();
    }
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
  }
  private async decodeAll() {
    for (const [id, b] of [...this.raw]) if (!this.clips.has(id)) try { this.clips.set(id, await this.decode(b)); } catch (e) { console.warn('聲音解不開', id, e); }
  }
  /** 解開、剪掉頭尾沒聲音的地方、調到一樣大聲 */
  private async decode(bytes: ArrayBuffer) {
    const a = await this.ctx!.decodeAudioData(bytes.slice(0)), ch = Array.from({ length: a.numberOfChannels }, (_, i) => a.getChannelData(i));
    let peak = 0; for (const c of ch) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
    if (peak < 0.002) throw new Error('沒有聲音');
    const loud = (i: number) => ch.some((c) => Math.abs(c[i]) > peak * 0.06);
    let s = 0, e = a.length - 1; while (s < e && !loud(s)) s++; while (e > s && !loud(e)) e--;
    s = Math.max(0, s - Math.round(a.sampleRate * 0.008)); e = Math.min(a.length, e + Math.round(a.sampleRate * 0.06), s + a.sampleRate * 15);
    const o = this.ctx!.createBuffer(ch.length, e - s, a.sampleRate), fade = Math.min(200, (e - s) >> 2);
    ch.forEach((c, k) => {
      const d = o.getChannelData(k); d.set(c.subarray(s, e));
      for (let i = 0; i < d.length; i++) d[i] *= (0.9 / peak) * Math.min(1, i / fade, (d.length - i) / fade);
    });
    return o;
  }

  /** 匯入一個檔案。成功回傳 null，失敗回傳給玩家看的話 */
  async put(id: SlotId, file: Blob): Promise<string | null> {
    if (file.size > MAX_BYTES) return '檔案太大，剪短一點再匯入。';
    await this.wake();
    if (!this.ctx) return '這個瀏覽器不能播聲音。';
    let bytes: ArrayBuffer, clip: AudioBuffer;
    try { bytes = await file.arrayBuffer(); clip = await this.decode(bytes); } catch (e) { return e instanceof Error && e.message === '沒有聲音' ? '這個檔案聽不到聲音，重錄一次。' : '這個檔案讀不了，換成 m4a、mp3 或 wav。'; }
    this.quiet(id); this.raw.set(id, bytes); this.clips.set(id, clip);
    try { await run('readwrite', (o) => o.put(bytes, key(id))); } catch (e) { console.warn('聲音存不起來', e); return '可以用了，但這台裝置存不起來，重新整理就會不見。'; }
    return null;
  }
  async remove(id: SlotId) {
    try { await run('readwrite', (o) => o.delete(key(id))); } catch (e) { console.warn('聲音刪不掉', e); return false; }
    this.quiet(id); this.raw.delete(id); this.clips.delete(id); return true;
  }
  /** 設定裡的試聽，就算聲音關著也會播 */
  async preview(id: SlotId) {
    await this.wake(); await this.decodeAll();
    try { this.test?.stop(); } catch { /* 已經停了 */ }
    this.test = this.play(id, 1, 1, 4, true);
  }

  /** 錄音時把遊戲的聲音關掉，才不會錄進去 */
  hush(on: boolean) { if (this.ctx) this.out.gain.value = on ? 0 : CONFIG.sound.volume; }

  private play(id: SlotId, gain: number, rate = 1, longest = LONGEST[id] ?? 2, force = false) {
    const c = this.ctx, b = this.clips.get(id);
    if (!c || !b || c.state !== 'running' || (!this.on && !force)) return null;
    const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime, len = Math.min(longest, b.duration / rate);
    s.buffer = b; s.playbackRate.value = rate;
    g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + len * 0.7); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(g).connect(this.out); s.start(); s.stop(t + len + 0.02);
    return s;
  }
  private loop(id: SlotId, level: number) {
    const c = this.ctx, b = this.clips.get(id); let l = this.loops.get(id);
    if (!this.on) level = 0;
    if (!l) {
      if (level < 0.05 || !c || !b || c.state !== 'running') return;
      l = { gain: c.createGain(), src: c.createBufferSource() }; l.gain.gain.value = 0;
      l.src.buffer = b; l.src.loop = true; l.src.connect(l.gain).connect(this.out); l.src.start(); this.loops.set(id, l);
    }
    l.gain.gain.setTargetAtTime(level, c!.currentTime, 0.15);
    if (level < 0.02) { l.src.stop(c!.currentTime + 0.8); this.loops.delete(id); }
  }
  private quiet(id: SlotId) { const l = this.loops.get(id); if (l) { l.src.stop(); this.loops.delete(id); } }
  /** 切到別的分頁 */
  pause(off: boolean) { if (this.ctx) void (off ? this.ctx.suspend() : this.on ? this.ctx.resume() : null)?.catch(() => {}); }

  /** 每格看狗和球發生了什麼 */
  update(dt: number, dogs: Dog[], ball: Ball) {
    const V = CONFIG.sound; let pant = 0, sniff = 0, snore = 0, jingle = 0;
    for (const dog of dogs) {
      const { walk, machine } = dog, vary = (dog.female ? 1.12 : 1) * (0.94 + Math.random() * 0.12); // 母狗的聲音高一點
      if (walk.landed) { this.play('step', V.step * clamp(0.35 + walk.speed * 0.2, 0, 1), vary); walk.landed = 0; }
      for (const s of dog.said) this.play(s as SlotId, V[s as SlotId] ?? 0.6, vary);
      dog.said.length = 0;
      jingle = Math.max(jingle, dog.jingle); pant = Math.max(pant, dog.tired); snore = Math.max(snore, dog.lying.sleepy);
      if (machine.current.name === 'sniff') sniff = 1;
    }
    if (ball.knock > 0.9) this.play('bounce', V.bounce * clamp(ball.knock / 7, 0.12, 1), 0.94 + Math.random() * 0.12);
    ball.knock = 0;
    this.bellWait -= dt;
    if (jingle > 1.6 && this.bellWait < 0) { this.play('bell', V.bell * clamp(jingle / 6, 0.2, 1), 0.95 + Math.random() * 0.1); this.bellWait = 0.28; }
    if (ball.hold === 'hand') { if ((this.whineWait -= dt) < 0) { this.play('whine', V.whine); this.whineWait = 7 + Math.random() * 6; } } else this.whineWait = 5;
    this.loop('pant', V.pant * clamp(pant * 1.3, 0, 1)); this.loop('sniff', V.sniff * sniff); this.loop('snore', snore > 0.6 ? V.snore : 0);
  }
}
