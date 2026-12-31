// 直接在網頁錄音。按了才問麥克風權限，錄完就放開麥克風
export const LONGEST = 10;
export class Recorder {
  private rec: MediaRecorder | null = null; private stream: MediaStream | null = null; private timer = 0;
  private wanted = 0;
  get busy() { return !!this.rec; }
  static get able() { return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia; }

  /** 開始錄。tick 每秒叫一次，done 給錄好的聲音 */
  async start(tick: (seconds: number) => void, done: (b: Blob | null) => void): Promise<string | null> {
    this.cancel(); const mine = ++this.wanted;
    let stream: MediaStream;
    // 關掉通話用的降噪，狗叫和腳步聲才不會被當成雜音
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { console.warn('麥克風打不開', e); return (e as Error).name === 'NotAllowedError' ? '沒有麥克風權限。到瀏覽器設定允許這個網站用麥克風，再試一次。' : '找不到可以用的麥克風。'; }
    if (mine !== this.wanted) { stream.getTracks().forEach((t) => t.stop()); return null; }
    try {
      const rec = new MediaRecorder(stream), bits: Blob[] = []; let s = 0;
      this.rec = rec; this.stream = stream;
      rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
      rec.onstop = () => { const keep = this.rec === rec; if (keep) this.free(); done(keep && bits.length ? new Blob(bits, { type: rec.mimeType }) : null); };
      rec.start(); tick(0);
      this.timer = window.setInterval(() => { tick(++s); if (s >= LONGEST) this.stop(); }, 1000);
      return null;
    } catch (e) { console.warn('錄音失敗', e); stream.getTracks().forEach((t) => t.stop()); this.rec = null; return '這個瀏覽器不能錄音，改用匯入。'; }
  }
  stop() { clearInterval(this.timer); if (this.rec?.state === 'recording') this.rec.stop(); }
  /** 關掉視窗：丟掉錄到一半的 */
  cancel() { this.wanted++; const r = this.rec; if (!r) return; this.free(); if (r.state !== 'inactive') r.stop(); }
  private free() { clearInterval(this.timer); this.stream?.getTracks().forEach((t) => t.stop()); this.rec = null; this.stream = null; }
}
