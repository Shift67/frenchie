// 聲音視窗：開關，還有每個聲音的錄音、匯入、試聽、刪除
import { SLOTS, type SlotId, type Sounds } from '../audio';
import { Recorder } from '../audio/record';
import { $ } from './dom';

export function soundPanel(sounds: Sounds, onSwitch: (on: boolean) => void) {
  const box = $<HTMLDialogElement>('sounds'), file = $<HTMLInputElement>('sound-file'), list = $('sound-list'), say = $('sound-say'), sw = $<HTMLInputElement>('s-sound');
  const rec = new Recorder(); let slot: SlotId = 'bark', taping: SlotId | null = null, secs = 0;
  const flip = (on: boolean) => { sounds.on = sw.checked = on; onSwitch(on); };
  sw.onchange = () => flip(sw.checked);
  const button = (text: string, label: string, f: () => void, red = false) => { const b = document.createElement('button'); b.type = 'button'; b.className = red ? 'btn red' : 'btn'; b.textContent = text; b.setAttribute('aria-label', label); b.onclick = f; return b; };
  const put = async (id: SlotId, b: Blob) => {
    say.textContent = '讀取中';
    const bad = await sounds.put(id, b);
    say.textContent = bad ?? `${SLOTS.find((s) => s.id === id)!.name}換好了。`;
    if (!bad && box.open) { flip(true); void sounds.preview(id); }
    draw();
  };
  const tape = async (id: SlotId) => {
    if (taping) { rec.stop(); return; }
    taping = id; secs = 0; say.textContent = '正在打開麥克風'; sounds.hush(true); draw();
    const end = () => { taping = null; sounds.hush(false); };
    const bad = await rec.start((s) => { secs = s; say.textContent = '錄音中，按停止就存起來。'; draw(); }, (b) => { end(); if (b) void put(id, b); else { say.textContent = ''; draw(); } });
    if (bad) { end(); say.textContent = bad; draw(); } else if (!rec.busy) end();
  };
  const draw = () => {
    sw.checked = sounds.on;
    list.replaceChildren(...SLOTS.map((s) => {
      const li = document.createElement('li'), name = document.createElement('div'), tip = document.createElement('small'), has = sounds.has(s.id), me = taping === s.id;
      name.textContent = s.name; tip.textContent = has ? '已放進來' : s.tip; name.append(tip); li.append(name); li.classList.toggle('has', has && !taping);
      if (me) { li.append(button(`停止 ${secs} 秒`, '停止錄音', () => rec.stop(), true)); return li; }
      if (taping) return li;
      if (has) li.append(button('聽', `試聽${s.name}`, () => void sounds.preview(s.id)));
      if (Recorder.able) li.append(button('錄音', `錄${s.name}`, () => void tape(s.id)));
      li.append(button('匯入', `匯入${s.name}`, () => { slot = s.id; file.value = ''; file.click(); }));
      if (has) li.append(button('刪', `刪掉${s.name}`, async () => { say.textContent = (await sounds.remove(s.id)) ? `${s.name}刪掉了。` : '刪不掉，再試一次。'; draw(); }));
      return li;
    }));
  };
  file.onchange = () => { const f = file.files?.[0]; if (f) void put(slot, f); };
  box.addEventListener('close', () => { rec.cancel(); taping = null; sounds.hush(false); });
  $('sounds-close').onclick = () => box.close();
  return () => { say.textContent = ''; draw(); box.showModal(); };
}
