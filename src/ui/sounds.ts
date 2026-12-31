// 設定裡的聲音：開關，還有每個聲音的匯入、試聽、刪除
import { SLOTS, type SlotId, type Sounds } from '../audio';
import { $ } from './dom';

export function soundPanel(sounds: Sounds, onSwitch: (on: boolean) => void) {
  const file = $<HTMLInputElement>('sound-file'), list = $('sound-list'), say = $('sound-say'), sw = $<HTMLInputElement>('s-sound');
  let slot: SlotId = 'step';
  const flip = (on: boolean) => { sounds.on = sw.checked = on; onSwitch(on); };
  sw.onchange = () => flip(sw.checked);
  const button = (text: string, label: string, f: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = text; b.setAttribute('aria-label', label); b.onclick = f; return b; };
  const draw = () => {
    sw.checked = sounds.on;
    list.replaceChildren(...SLOTS.map((s) => {
      const li = document.createElement('li'), name = document.createElement('div'), tip = document.createElement('small'), has = sounds.has(s.id);
      name.textContent = s.name; tip.textContent = has ? '已匯入' : s.tip; name.append(tip); li.append(name);
      if (has) li.append(button('聽', `試聽${s.name}`, () => void sounds.preview(s.id)), button('刪', `刪掉${s.name}`, async () => { say.textContent = (await sounds.remove(s.id)) ? `${s.name}刪掉了。` : '刪不掉，再試一次。'; draw(); }));
      li.append(button(has ? '換' : '匯入', `匯入${s.name}`, () => { slot = s.id; file.value = ''; file.click(); }));
      return li;
    }));
  };
  file.onchange = async () => {
    const f = file.files?.[0], id = slot; if (!f) return;
    say.textContent = '讀取中';
    const bad = await sounds.put(id, f);
    say.textContent = bad ?? `${SLOTS.find((s) => s.id === id)!.name}換好了。`;
    if (sounds.has(id) && !bad) { flip(true); void sounds.preview(id); }
    draw();
  };
  return () => { say.textContent = ''; draw(); };
}
